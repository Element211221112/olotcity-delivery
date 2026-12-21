const store = require('../db');
const { money, notifyAdmins } = require('../utils');
const { checkPreCheckout } = require('../services/payments');
const { sendToRestaurant } = require('../services/orders');

module.exports = (bot) => {
  // Telegram to'lovdan oldin tekshiradi (10 soniya ichida javob kerak)
  bot.on('pre_checkout_query', (ctx) => {
    const err = checkPreCheckout(ctx.preCheckoutQuery);
    if (err) return ctx.answerPreCheckoutQuery(false, err);
    return ctx.answerPreCheckoutQuery(true);
  });

  // To'lov muvaffaqiyatli o'tdi -> zakaz restoran guruhiga ketadi
  bot.on('message:successful_payment', async (ctx) => {
    const sp = ctx.message.successful_payment;
    const m = /^order:(\d+)$/.exec(sp.invoice_payload || '');
    const order = m && store.order(Number(m[1]));
    if (!order) return;

    order.paid = true;
    order.paidAt = new Date().toISOString();
    order.payment = {
      amount: sp.total_amount / 100,
      providerChargeId: sp.provider_payment_charge_id,
      telegramChargeId: sp.telegram_payment_charge_id,
    };
    if (order.status === 'tolov_kutilmoqda') order.status = 'yangi';
    store.save();

    const delivered = await sendToRestaurant(order);
    await ctx.reply(`✅ To'lov qabul qilindi: ${money(order.payment.amount)}\nBuyurtma #${order.id} restoranga yuborildi.`);
    return notifyAdmins(`💳 Zakaz #${order.id} onlayn to'landi: ${money(order.payment.amount)}${delivered ? ' — restoranga yuborildi.' : ' ⚠️ restoranga yetmadi!'}`);
  });
};
