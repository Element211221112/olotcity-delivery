const { InlineKeyboard } = require('grammy');
const store = require('../db');
const { orderText, notifyAdmins, money } = require('../utils');
const { sendSms } = require('../services/sms');

module.exports = (bot) => {
  // Haydovchi zakazni oladi
  bot.callbackQuery(/^d:take:(\d+)$/, async (ctx) => {
    const d = store.driverByUser(ctx.from.id);
    const order = store.order(Number(ctx.match[1]));
    if (!d || !order) return ctx.answerCallbackQuery('Topilmadi.');
    if (order.driverId) return ctx.answerCallbackQuery('Bu zakazni boshqa haydovchi oldi.');
    if (order.status !== 'tasdiqlandi') return ctx.answerCallbackQuery('Zakaz endi mavjud emas.');
    if (d.busy) return ctx.answerCallbackQuery('Avval joriy zakazni yetkazing.');

    order.driverId = d.id;
    order.status = 'haydovchi_bor';
    d.busy = true;
    store.save();
    await ctx.answerCallbackQuery('Zakaz sizniki!');

    // Boshqa haydovchilardagi taklifni yopamiz
    for (const off of order.offers) {
      if (off.chatId === d.chatId) continue;
      ctx.api.editMessageText(off.chatId, off.messageId, `Zakaz #${order.id} — boshqa haydovchi oldi.`).catch(() => {});
    }

    const r = store.restaurant(order.restaurantId);
    const kb = new InlineKeyboard()
      .text('20 daq', `d:eta:${order.id}:20`).text('30 daq', `d:eta:${order.id}:30`).row()
      .text('45 daq', `d:eta:${order.id}:45`).text('60 daq', `d:eta:${order.id}:60`);
    await ctx.editMessageText(
      `${orderText(order, r && r.name)}\n\nRestorandan oling. Mijozga yetib borish taxminan qancha vaqt?`,
      { parse_mode: 'HTML', reply_markup: kb },
    );
    return notifyAdmins(ctx.api, `🚗 Zakaz #${order.id} ni ${d.name} oldi.`);
  });

  // Haydovchi vaqtni tanlaydi -> mijozga SMS
  bot.callbackQuery(/^d:eta:(\d+):(\d+)$/, async (ctx) => {
    const d = store.driverByUser(ctx.from.id);
    const order = store.order(Number(ctx.match[1]));
    if (!d || !order || order.driverId !== d.id) return ctx.answerCallbackQuery('Bu zakaz sizniki emas.');
    if (order.status !== 'haydovchi_bor') return ctx.answerCallbackQuery('Vaqt allaqachon belgilangan.');

    const minutes = Number(ctx.match[2]);
    order.status = 'yolda';
    order.etaMinutes = minutes;
    order.pickedAt = new Date().toISOString();
    store.save();

    const sms = `Buyurtmangiz #${order.id} yo'lda. Taxminan ${minutes} daqiqada yetkaziladi. Yo'l haqi: ${money(order.fee)}.`;
    try {
      await sendSms(order.phone, sms);
    } catch (e) {
      await notifyAdmins(ctx.api, `⚠️ #${order.id}: mijozga SMS ketmadi (${e.message}). Qo'ng'iroq qiling: ${order.phone}`);
    }

    await ctx.answerCallbackQuery('Mijozga xabar yuborildi');
    const r = store.restaurant(order.restaurantId);
    await ctx.editMessageText(orderText(order, r && r.name), {
      parse_mode: 'HTML',
      reply_markup: new InlineKeyboard().text('🏁 Yetkazdim', `d:done:${order.id}`),
    });
    return notifyAdmins(ctx.api, `📦 Zakaz #${order.id} yo'lda, ~${minutes} daqiqa.`);
  });

  // Yetkazildi -> yo'l haqi qayd etiladi, haydovchi bo'shaydi
  bot.callbackQuery(/^d:done:(\d+)$/, async (ctx) => {
    const d = store.driverByUser(ctx.from.id);
    const order = store.order(Number(ctx.match[1]));
    if (!d || !order || order.driverId !== d.id) return ctx.answerCallbackQuery('Bu zakaz sizniki emas.');
    if (order.status === 'yetkazildi') return ctx.answerCallbackQuery('Allaqachon yopilgan.');

    order.status = 'yetkazildi';
    order.deliveredAt = new Date().toISOString();
    d.busy = false;
    store.save();

    await ctx.answerCallbackQuery('Rahmat!');
    const r = store.restaurant(order.restaurantId);
    await ctx.editMessageText(`${orderText(order, r && r.name)}\n\nMijozdan ${money(order.fee)} oling.`, {
      parse_mode: 'HTML',
    });
    return notifyAdmins(ctx.api, `🏁 Zakaz #${order.id} yetkazildi (${d.name}). Yo'l haqi: ${money(order.fee)}`);
  });
};
