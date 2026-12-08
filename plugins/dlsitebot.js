
// const fs = require('fs');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, PermissionFlagsBits, ButtonStyle } = require('discord.js');
const request = require('../modules/undici-request.js');
const cheerio = require("cheerio");

const [EMOJI_RECYCLE, EMOJI_ENVELOPE_WITH_ARROW] = ['♻️', '📩'];
const dlsiteIcon = 'https://media.discordapp.net/attachments/947064593329557524/1156438574997184562/RBIlIWRJ2HEHkWiTV4ng_gt_icon020.png';

const indexReg = /([RBV]J\d{6,})/i;

// web crawler
const debugGet = async (args) => {
    let res = await utilGet(args);
    console.log(`[Dls]`, res?.statusCode, !!res?.body, args.url);
    return res;
}
const utilGet = request.get;
let get = utilGet;

async function getDLsiteAjax(index) {

    let res, url;
    try {
        // request
        url = `https://www.dlsite.com/home/product/info/ajax?product_id=${index}`;
        res = await get({ url });
        if (res?.statusCode == 200 && !!res?.body?.[index]) { return res; }

        // retry for proxy
        url = `https://dl-api.xn--4qs.club/home/product/info/ajax?product_id=${index}`;
        res = await get({ url });
        if (res?.statusCode == 200 && !!res?.body?.[index]) { return res; }

        // retry for proxy
        url = `https://dl.xn--4qs.club/home/product/info/ajax?product_id=${index}`;
        res = await get({ url });
        if (res?.statusCode == 200 && !!res?.body?.[index]) { return res; }

    } catch (e) { console.log(`[Dls]`, e); }

    return null;
}
async function getDLsiteMakerPage(makerUrl) {

    try {
        // request
        const url = makerUrl.replace('=/', '=/per_page/100/');
        let res = await get({ url });

        if (res?.statusCode == 200 && !!res?.body) {
            // let [, mIndex] = url.match(/(RG\d{5})/);
            // fs.writeFileSync(`./${mIndex}.html`, req.body);  // save data

            // load html body
            let html = res.body;
            let $ = cheerio.load(html);
            let result = {};

            let ele = $(`.search_result_img_box_inner > div[data-product_id=${index}]`).eq(0).prev();
            result.price = ele.find('.work_price_wrap .work_price').eq(0).text().trim();
            result.strike = ele.find('.work_price_wrap .strike').eq(0).text().trim();
            result.point = ele.find('.work_price_wrap .work_point').eq(0).text().trim();
            result.deals = ele.children('.work_deals').eq(0).text().trim();

            return result;
        }

    } catch (e) { }

    return null;
}

async function getDLsitePage(index) {
    // get ajax
    let ajax = await getDLsiteAjax(index);
    if (!ajax) { return null; }
    let host = ajax.req.host;
    let siteID = ajax.body[index].site_id || 'work';

    // set url
    let urls = [];
    urls.push(`https://${host}/${siteID}/announce/=/product_id/${index}.html`);
    urls.push(`https://${host}/${siteID}/work/=/product_id/${index}.html`);
    if (host != 'dl-api.xn--4qs.club' && host != 'dl.xn--4qs.club') {
        urls.push(`https://dl-api.xn--4qs.club/${siteID}/announce/=/product_id/${index}.html`);
        urls.push(`https://dl-api.xn--4qs.club/${siteID}/work/=/product_id/${index}.html`);
        urls.push(`https://dl.xn--4qs.club/${siteID}/announce/=/product_id/${index}.html`);
        urls.push(`https://dl.xn--4qs.club/${siteID}/work/=/product_id/${index}.html`);
    }

    // get html
    for (let url of urls) {
        let res = await get({ url });
        if (res?.statusCode != 200 || !res?.body) { continue; }

        res.req = { path: new URL(url).pathname };
        let result = await getDLsiteResultHtml(res, index);
        if (!result || result.table.length == 0) { continue; }

        return result;
    }

    let result = await getDLsiteResultJson(siteID, index);
    if (result) { return result; }

    return null;
}

async function getDLsiteResultJson(siteID, index) {
    const url = `https://www.dlsite.com/maniax/api/=/product.json?workno=${index}&locale=ja_JP`;
    let res = await get({ url });
    if (res?.statusCode != 200 || !res?.body?.[0]) { return null; }

    const raw = res.body[0];

    // result object
    let result = { index };
    result.url = `https://www.dlsite.com/${siteID}/work/=/product_id/${index}`;
    result.price = raw.price;

    // images
    result.thumb = [];
    originThumb = null;
    for (let i = 0; i < raw.image_samples.length; i++) {
        const ele = raw.image_samples[i];

        let temp = ele.url;
        if (!temp) { continue; }

        if (!originThumb) { [, originThumb] = temp.match(/(RJ[\d]+\/RJ[\d]+_)/) || [, null]; }
        else { temp = temp.replace(/(RJ[\d]+\/RJ[\d]+_)/, originThumb); }

        result.thumb.push(`https:${temp}`);
    }

    // title
    result.title = raw.work_name;

    // maker
    result.table = [];
    if (raw.maker_name) { result.table.push(['サークル名', [`[${raw.maker_name}](https://www.dlsite.com/maniax/circle/profile/=/maker_id/${raw.maker_id}.html)`]]); }
    if (raw.regist_date) { result.table.push(['販売日', [raw.regist_date.replace(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}).*$/g, "$1年$2月$3日 $4時")]]); }
    if (raw.creaters?.created_by?.[0]?.name) { result.table.push(['作者', [`[${raw.creaters.created_by[0].name}](https://www.dlsite.com/maniax/fsr/=/keyword_creater/"${raw.creaters.created_by[0].name}")`]]); }
    if (raw.creaters?.scenario_by?.[0]?.name) { result.table.push(['シナリオ', [raw.creaters.scenario_by[0].name]]); }
    if (raw.creaters?.illust_by?.[0]?.name) { result.table.push(['イラスト', [raw.creaters.illust_by[0].name]]); }

    if (raw.work_type_string) { result.table.push(['作品形式', [raw.work_type_string]]); }
    if (raw.file_type_string) { result.table.push(['ファイル形式', [raw.file_type_string]]); }
    if (raw.contents?.[0]?.file_size_unit) { result.table.push(['ファイル容量', [raw.contents[0].file_size_unit]]); }

    if (raw.maker_id) { result.makerUrl = `https://www.dlsite.com/maniax/circle/profile/=/maker_id/${raw.maker_id}.html`; }

    if (raw.genres?.[0]?.name) {
        let body = [];
        for (let { name } of raw.genres) {
            body.push(name);
        }
        result.table.push(['ジャンル', body]);
    }

    if (result.table == []) { return null; }

    // check price again from maker page
    let makerPage = await getDLsiteMakerPage(result.makerUrl);
    if (makerPage) {
        result.price = makerPage.price || result.price;
        result.strike = makerPage.strike || result.strike;
        result.point = makerPage.point || result.point;
        result.deals = makerPage.deals || result.deals;
    }

    return result;
}

async function getDLsiteResultHtml(raw, index) {

    // result object
    let result = { index };
    result.url = `https://www.dlsite.com${raw.req.path}`;

    // load html body
    let html = raw.body;
    // require('fs').writeFileSync(`tmp.html`, html, 'utf8');
    let $ = cheerio.load(html);
    // DOM
    let elements;

    // price
    elements = $('.c-purchaseBox__item .app-price');
    for (let i = 0; i < elements.length; i++) {
        const ele = elements.eq(i);

        let temp = ele.text().trim();
        if (!temp || temp[0] == '{') { continue; }
        result.price = temp;
    }
    elements = $(".c-purchaseBox__item");
    for (let i = 0; i < elements.length; i++) {
        const ele = elements.eq(i);

        let infoKey = ele.find(".c-purchaseBox__key")?.text()?.trim() || null;
        let infoValue = ele.find(".c-purchaseBox__value")?.text()?.trim() ||
            ele.find(".c-purchaseBox__undetermined")?.text()?.trim() || null;

        if (['発売予定日'].includes(infoKey)) { result.schedule = infoValue; }
        else if (['予定価格'].includes(infoKey)) { result.price = infoValue; }
    }

    // schedule
    elements = $('.c-purchaseBox__item:not(:has(span))');
    for (let i = 0; i < elements.length; i++) {
        const ele = elements.eq(i);

        let temp = ele.text().trim();
        if (!temp || temp[0] == '{') { continue; }
        result.schedule = result.schedule || temp;
    }

    // images
    result.thumb = [];
    originThumb = null;
    elements = $(".slider_body .keen-slider__slide img");
    for (let i = 0; i < elements.length; i++) {
        const ele = elements.eq(i);

        let temp = ele.attr('src');
        if (!temp) { continue; }

        if (!originThumb) { [, originThumb] = temp.match(/(RJ[\d]+\/RJ[\d]+_)/) || [, null]; }
        else { temp = temp.replace(/(RJ[\d]+\/RJ[\d]+_)/, originThumb); }

        result.thumb.push(`https:${temp}`);
    }
    if (result.thumb.length == 0) {
        elements = $("script");
        for (let i = 0; i < elements.length; i++) {
            const ele = elements.eq(i);

            let temp = ele.html();
            if (!temp?.includes('"image": [')) { continue; }

            try { eval(`temp = ${temp}`); } catch (error) { temp = null; }
            if (!temp?.image?.[0]) { continue; }

            [, temp] = temp.image[0].match(/([RBV]J\d{6,})_img/) || [, null];
            if (!temp || temp == index) { continue; }

            temp = await getDLsitePage(temp);
            if (!temp) { continue; }

            result.thumb = temp.thumb;
            break;
        }
    }

    // title
    elements = $("#work_name");
    for (let i = 0; i < elements.length; i++) {
        const ele = elements.eq(i);

        let temp = ele.text();
        if (!temp) { continue; }
        result.title = temp;
    }

    // maker
    result.table = [];
    elements = $(".c-productInfo__item");
    for (let i = 0; i < elements.length; i++) {
        const ele = elements.eq(i);

        let infoKey = ele.find(".c-productInfo__key")?.text()?.trim() || null;
        let infoValue = ele.find(".c-productInfo__value")?.text()?.trim() || null;
        let infoHref = ele.find(".c-productInfo__value a")?.attr("href") || null;

        // [ 'サークル名', 'ぼっちえっちLAB' ]
        // [ '予告開始日', '2026年12月7日' ]
        // [ '声優', '宮内りるる' ]
        // [ '年齢指定', 'R18' ]
        // [ '作品形式', 'ボイス・ASMR' ]
        // [ 'ファイル形式', 'MP3' ]
        // [ 'ジャンル', 'お尻/ヒップおっぱい女性視点連続絶頂オナニーオホ声放尿/おしっこ巨乳/爆乳' ]

        let body = [];
        if (['サークル名', 'ブランド名', '作者', 'シリーズ名'].includes(infoKey)) {
            let href = infoHref.replace(/^\/+(dlsite\.com\/)?/, '');
            href = (new URL(href, 'https://dlsite.com/').href);

            result.makerUrl = href;
            body.push(`[${infoValue}](${href})`);
        }
        else if (['ジャンル'].includes(infoKey)) {
            ele.find(".c-productInfo__value a").each((index, a) => {
                let tag = $(a).text().trim();
                body.push(tag);
            });
        }
        else if (['予告開始日'].includes(infoKey)) {
            body.push(infoValue.replace(/^.*?(\d{4})年(\d{1,2})月(\d{1,2})日(?!中旬)/g, "$1年$2月$3日"));
        }
        else { body.push(infoValue); }

        result.table.push([infoKey, body]);
    }
    if (result.table == []) { return null; }

    // check price again from maker page
    let makerPage = await getDLsiteMakerPage(result.makerUrl);
    if (makerPage) {
        result.price = makerPage.price || result.price;
        result.strike = makerPage.strike || result.strike;
        result.point = makerPage.point || result.point;
        result.deals = makerPage.deals || result.deals;
    }

    return result;
}

function createDLsitePageMessage(result, imageIndex = 0, rich = true) {

    // build result embed
    // let description = '';
    let field0 = [];
    let field1 = [];
    let field2 = [];
    let field3 = 'null';

    if (result.schedule) {
        // field0.push(`発売予定日：\n-# ${result.schedule.replace(/^.*?(\d{4})年(\d{1,2})月(\d{1,2})日(?!中旬)/g, "$1年$2月$3日")}`);
        field0.push(`発売予定日：\n-# ${result.schedule}`);
        field0.push(`予定価格：\n-# ${result.price}`);
    } else if (result.price) {
        field0.push(`価格：\n-# ${result.price}`);
    }
    if (result.strike) { field0.push(`　　~~${result.strike}~~`); } // 原価
    if (result.deals || result.point) {
        let des = '```css '
        if (result.deals) { des += ` [${result.deals}]`; }
        if (result.point) { des += ` ${result.point}還元`; }
        des += '```';
        field0.push(des);
    }

    for (let [head, body] of result.table) {
        let des = `${head}：\n-# ${body.join(', ')}`;
        if (/\d{4}年\d{2}月\d{2}日/.test(des)) {
            des = des.replace(/(\d{4})年(\d{2})月(\d{2})日(?!中旬)/g, "$1年$2月$3日");
        }

        if ([`予告開始日`, `販売日`, `ブランド名`, `サークル名`, `作者`].includes(head)) {
            field0.push(des);

        } else if ([`シナリオ`, `イラスト`, `声優`, `音楽`, `シリーズ名`].includes(head)) {
            field1.push(des);

        } else if (head == `ジャンル`) {
            field3 = `-# ${body.join(', ')}`;

        } else {
            field2.push(des);
        }
    }

    imageIndex = Math.min(Math.max(imageIndex, 0), result.thumb.length - 1);

    const embed0 = new EmbedBuilder()
        .setColor('#010d85')
        .setTitle(`${result.title} [${result.index}]`)
        .setURL(result.url)
        // .setDescription(description)
        // .setThumbnail(dlsiteIcon)
        .setImage(result.thumb[imageIndex] || null);
    // embed0.data.type = 'rich';
    // embed0.data.url = result.url;

    for (let field of [
        { name: '　', value: field0.join('\n'), inline: true },
        { name: '　', value: field1.join('\n'), inline: true },
        { name: '　', value: field2.join('\n'), inline: true },
        { name: 'ジャンル', value: field3, inline: false }
    ]) {
        try { embed0.addFields(field); }
        catch (e) { if (field.name != '　') { console.log(`[Dls] addFields error`, result.index, (e.message || e)); } }
    }

    let embeds = [embed0];
    if (imageIndex != 0) {
        for (let i = 1; i < 9; ++i) {
            let ii = imageIndex + i;
            if (ii >= result.thumb.length) { break; }

            const embed = new EmbedBuilder().setImage(result.thumb[ii]);

            // embed0.data.type = 'rich';
            // embed0.data.url = result.url;
            embed.setColor('#010d85')
            if (rich) { embed.setURL(result.url); }

            embeds.push(embed);
        }
    }

    // image switch button
    // get last img tag
    let isLastImage = (imageIndex + (imageIndex == 0 ? 1 : 9) >= result.thumb.length);
    const btnStylePrimary = (disabled = false) => new ButtonBuilder().setStyle(ButtonStyle.Primary).setDisabled(disabled);
    const btnStyleSecondary = (disabled = false) => new ButtonBuilder().setStyle(ButtonStyle.Secondary).setDisabled(disabled);
    const centerStyle = (result.schedule ? btnStylePrimary : btnStyleSecondary);

    let actionRow =
        new ActionRowBuilder()
            .addComponents(btnStylePrimary(imageIndex == 0).setCustomId("dlThumbMain").setLabel("⏮️"))
            .addComponents(btnStylePrimary(imageIndex == 0).setCustomId("dlThumbPrve").setLabel("⏪️"))
            .addComponents(centerStyle().setCustomId("dlThumbNumb").setLabel(`${imageIndex + 1}/${result.thumb.length}`))
            .addComponents(btnStylePrimary(isLastImage).setCustomId("dlThumbNext").setLabel("⏩️"))
    // .addComponents(btnStylePrimary.setDisabled(disabled).setCustomId("dlThumbLast").setLabel(">|"));

    return { content: ' ', embeds, components: [actionRow] };
}


module.exports = {
    name: 'DLsiteBot',
    description: "get dl page data",

    async execute(message, pluginConfig, command, args, lines) {

        // check index code
        if (!command) { return false; }
        if (!indexReg.test(command)) { return false; }
        let [, index] = command.match(indexReg);

        // get permissions
        let permissions = message.channel.permissionsFor(message.member.guild.members.me);
        // check permissions
        if (!permissions.has(PermissionFlagsBits.SendMessages)) {
            console.log('[Dls] Missing Permissions: SEND_MESSAGES');
            return false;
        }
        if (!permissions.has(PermissionFlagsBits.EmbedLinks)) {
            console.log('[Dls] Missing Permissions: EMBED_LINKS');
            message.channel.send({ content: 'Missing Permissions: EMBED_LINKS' });
            return false;
        }

        // keep message space
        let embed = new EmbedBuilder().setDescription(`Loading ${index.toUpperCase()}...`);
        let replyMsg = await message.channel.send({ embeds: [embed] }).catch(e => console.log(`[Dls]`, e.message));

        // download dlsite page
        let result = await getDLsitePage(index.toUpperCase());
        if (!result) {
            embed = new EmbedBuilder().setColor('#FF0000').setDescription('Data Error!');
            await replyMsg.edit({ embeds: [embed] }).catch(e => console.log(`[Dls]`, e.message));
            setTimeout(() => replyMsg.delete().catch(() => { }), 30000);
            return false;
        }

        // create Message Payload
        let messagePayload = createDLsitePageMessage(result);
        await replyMsg.edit(messagePayload).catch(e => console.log(`[Dls]`, e.message));

        if (message.author.bot) {
            replyMsg.react(EMOJI_RECYCLE).catch(() => { });

        } else {
            // check manager permissions
            if (!permissions.has(PermissionFlagsBits.ManageMessages)) {
                console.log(`[Dls] Missing Permissions: MANAGE_MESSAGES ${message.channel.toString()} <@${message.client.user.id}>`);
                return true;
            } else {
                message.suppressEmbeds(true).catch(() => { });
            }
        }

        return true;
    },

    async messageReactionAdd(reaction, user, pluginConfig) {
        // skip bot reaction
        if (user.bot) { return; }

        // skip other emoji
        if (![EMOJI_ENVELOPE_WITH_ARROW].includes(reaction.emoji.toString())) { return; }

        // get msg data
        const { message } = reaction;

        // EMOJI_ENVELOPE_WITH_ARROW
        if (reaction.emoji.name == EMOJI_ENVELOPE_WITH_ARROW) {

            let [embed] = message.embeds || [{ fields: [] }];
            if (!indexReg.test(embed?.footer?.text || '')) { return; }

            let productID = embed.footer.text;

            const _msg = {
                channel: message.channel,
                member: message.member,
                author: message.author,
                suppressEmbeds: () => { }
            }

            module.exports.execute(_msg, pluginConfig, productID, [], [])
            return;
        }

        return;
    },

    async interactionCreate(interaction, pluginConfig) {
        // command type
        if (!interaction.isButton()) { return false; }
        if (!interaction.customId.startsWith("dlThumb")) { return false; }

        // get button parameter
        const { message } = interaction;

        // mute reply
        // interaction.reply({ content: ' ' }).catch(() => { });
        interaction.deferReply({ ephemeral: true }).then(({ interaction }) => interaction.deleteReply()).catch(() => { });


        // get RJ index
        const embed = message.embeds[0];
        let [, index] = embed.url.match(indexReg);
        // download dlsite page
        let result = await getDLsitePage(index.toUpperCase());
        if (!result) { return false; }


        // get image index
        const btn = message.components[0].components.find(btn => btn.customId.startsWith('dlThumbNum'));
        let [, imageIndex, imageLength] = btn.label.match(/(\d+)\/(\d+)/);
        imageIndex -= 1; imageLength = Number(imageLength);
        switch (interaction.customId) {
            case "dlThumbMain": { imageIndex = 0; } break;
            case "dlThumbPrve": { imageIndex -= (imageIndex == 1 ? 1 : 9); } break;
            case "dlThumbNext": {
                if (imageIndex == 0 && imageLength > 1) { imageIndex += 1; }
                else if (imageIndex + 9 < imageLength) { imageIndex += 9; }
            } break;
            // case "dlThumbLast": { imageIndex += 4; } break;
        }

        const rich = !(message.reactions.cache.get(EMOJI_ENVELOPE_WITH_ARROW)?.count);

        // create Message Payload
        let messagePayload = createDLsitePageMessage(result, imageIndex, rich);
        // edit message
        message.edit(messagePayload).catch(e => console.log(`[Dls]`, e.message));
        return true;
    },

    debug() {
        get = (get == debugGet ? utilGet : debugGet);
    }
}