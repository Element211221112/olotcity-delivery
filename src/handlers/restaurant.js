const { InlineKeyboard } = require('grammy');
const store = require('../db');
const { orderText, notifyAdmins } = require('../utils');

module.exports = (bot) => {
  // Restoran zakazni qabul qiladi -> bo'sh haydovchilarga taklif ketadi
  bot.callbackQuery(/^r:(ok|no|ready):(\d+)$/, async (ctx) => {
    const [, action, idStr] = ctx.match;
    const order = store.order(Number(idStr));
    const r = order && store.restaurant(order.restaurantId);
    if (!order || !r || r.userId !== ctx.from.id) return ctx.answerCallbackQuery('Bu zakaz sizniki emas.');

    if (action === 'no') {
      if (order.status !== 'yangi') return ctx.answerCallbackQuery('Zakaz allaqachon ko\'rib chiqilgan.');
      order.status = 'rad_etildi';
      store.save();
      await ctx.answerCallbackQuery('Rad etildi');
      await ctx.editMessageText(orderText(order, r.name), { parse_mode: 'HTML' });
      return notifyAdmins(ctx.api, `❌ Restoran zakazni rad etdi.\n\n${orderText(order, r.name)}`);
    }

    if (action === 'ok') {
      if (order.status !== 'yangi') return ctx.answerCallbackQuery('Zakaz allaqachon ko\'rib chiqilgan.');
      order.status = 'tasdiqlandi';
      store.save();
      await ctx.answerCallbackQuery('Qabul qilindi');
      await ctx.editMessageText(orderText(order, r.name), {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text('🍱 Tayyor bo\'ldi', `r:ready:${order.id}`),
      });
      await notifyAdmins(ctx.api, `✅ Restoran qabul qildi.\n\n${orderText(order, r.name)}`);
      return offerToDrivers(ctx.api, order, r);
    }

    // ready
    if (order.readyAt) return ctx.answerCallbackQuery('Belgilangan.');
    order.readyAt = new Date().toISOString();
    store.save();
    await ctx.answerCallbackQuery('Belgilandi');
    await ctx.editMessageText(`${orderText(order, r.name)}\n🍱 Tayyor`, { parse_mode: 'HTML' });
    const d = order.driverId && store.driver(order.driverId);
    if (d) await ctx.api.sendMessage(d.chatId, `🍱 Zakaz #${order.id} tayyor, "${r.name}" dan olib keting.`);
    return notifyAdmins(ctx.api, `🍱 Zakaz #${order.id} tayyor.${d ? '' : ' Hali haydovchi yo\'q!'}`);
  });
};

// MVP: hamma bo'sh haydovchiga yuboriladi, birinchi bosgan oladi.
// Keyingi qadam: haydovchi joylashuvi bo'yicha eng yaqinini tanlash.
async function offerToDrivers(api, order, r) {
  const free = store.db.drivers.filter((d) => !d.busy);
  if (!free.length) {
    return notifyAdmins(api, `⚠️ Zakaz #${order.id} uchun bo'sh haydovchi yo'q!`);
  }
  const kb = new InlineKeyboard().text('🚗 Olaman', `d:take:${order.id}`);
  for (const d of free) {
    try {
      const msg = await api.sendMessage(d.chatId, `🆕 Bo'sh zakaz\n\n${orderText(order, r.name)}`, {
        parse_mode: 'HTML',
        reply_markup: kb,
      });
      order.offers.push({ chatId: d.chatId, messageId: msg.message_id });
    } catch (e) {
      console.error(`Haydovchi ${d.name} ga yuborilmadi:`, e.description || e.message);
    }
  }
  store.save();
}
