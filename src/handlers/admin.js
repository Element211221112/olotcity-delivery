// Admin Telegram'da: tezkor ko'rinish va xabarlar. Asosiy boshqaruv — web panelda.
const { isAdmin, publicUrl, port } = require('../config');
const store = require('../db');
const { STATUS, ACTIVE, esc, money, orderTotal } = require('../utils');
const { BTN, adminMenu } = require('../keyboards');
const dispatch = require('../services/dispatch');

module.exports = (bot) => {
  const admin = bot.filter((ctx) => ctx.from && isAdmin(ctx.from.id));

  admin.hears(BTN.PANEL, (ctx) => {
    const url = publicUrl || `http://localhost:${port}`;
    return ctx.reply(`🖥 Admin panel: ${url}\n\nTelefondan ochish uchun .env ga PUBLIC_URL (tunnel manzili) yozing.`, { reply_markup: adminMenu });
  });

  admin.hears(BTN.ORDERS, (ctx) => {
    const list = store.db.orders.filter((o) => ACTIVE.includes(o.status)).slice(-15).reverse();
    if (!list.length) return ctx.reply('Hozir faol zakaz yo\'q.', { reply_markup: adminMenu });
    const lines = list.map((o) => {
      const r = store.restaurant(o.restaurantId);
      const d = o.driverId && store.driver(o.driverId);
      return `#${o.id} · ${esc(r ? r.name : '-')} · ${money(orderTotal(o))}\n${STATUS[o.status]}${d ? ` · 🚗 ${esc(d.name)}` : ''}`;
    });
    return ctx.reply(lines.join('\n\n'), { parse_mode: 'HTML', reply_markup: adminMenu });
  });

  // Haydovchi topilmasa — qayta qidirish
  admin.callbackQuery(/^x:retry:(\d+)$/, async (ctx) => {
    const order = store.order(Number(ctx.match[1]));
    if (!order || order.driverId || order.status !== 'tasdiqlandi') return ctx.answerCallbackQuery('Bu zakazga haydovchi kerak emas.');
    await ctx.answerCallbackQuery('Qidirilmoqda…');
    await ctx.editMessageText(`🔄 Zakaz #${order.id} uchun haydovchi qayta qidirilmoqda…`);
    return dispatch.retry(order);
  });
};
