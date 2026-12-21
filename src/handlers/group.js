// Restoranning Telegram guruhi: zakazlar shu yerga keladi, guruhdagi har kim tugmani bosa oladi
const store = require('../db');
const { notifyAdmins, esc } = require('../utils');
const { refreshGroup, notifyCustomer } = require('../services/orders');
const dispatch = require('../services/dispatch');

const who = (from) => (from.username ? `@${from.username}` : [from.first_name, from.last_name].filter(Boolean).join(' '));

module.exports = (bot) => {
  const group = bot.chatType(['group', 'supergroup']);

  group.command('start', (ctx) =>
    ctx.reply('Salom! Bu guruhni restoranga ulash uchun admin bergan kodni yuboring:\n/ulash KOD'));

  // /ulash ABC123 — guruhni restoranga bog'lash
  group.command('ulash', async (ctx) => {
    const code = (ctx.match || '').trim().toUpperCase();
    if (!code) return ctx.reply('Kodni ham yozing: /ulash KOD');
    const r = store.db.restaurants.find((x) => x.inviteCode && x.inviteCode === code);
    if (!r) return ctx.reply('Kod noto\'g\'ri yoki eskirgan. Admin paneldan yangi kod oling.');
    const old = store.restaurantByChat(ctx.chat.id);
    if (old && old !== r) return ctx.reply(`Bu guruh allaqachon "${old.name}" ga ulangan.`);
    r.chatId = ctx.chat.id;
    r.chatTitle = ctx.chat.title || '';
    r.inviteCode = null; // kod bir martalik
    r.connectedAt = new Date().toISOString();
    store.save();
    await notifyAdmins(`✅ "${esc(r.name)}" Telegram guruhiga ulandi: ${esc(r.chatTitle)}`);
    return ctx.reply(`✅ Guruh "${r.name}" restoraniga ulandi!\n\nYangi zakazlar shu yerga keladi. Guruhdagi har kim "✅ Qabul qilish", "❌ Rad etish" va "🍱 Tayyor bo'ldi" tugmalarini bosa oladi.`);
  });

  // Guruh superguruhga aylansa, ID o'zgaradi
  bot.on('message:migrate_to_chat_id', (ctx) => {
    const r = store.restaurantByChat(ctx.chat.id);
    if (!r) return;
    r.chatId = ctx.message.migrate_to_chat_id;
    store.save();
  });

  // Bot guruhdan chiqarilsa
  bot.on('my_chat_member', async (ctx) => {
    const st = ctx.myChatMember.new_chat_member.status;
    if (!['left', 'kicked'].includes(st)) return;
    const r = store.restaurantByChat(ctx.chat.id);
    if (!r) return;
    r.chatId = null;
    store.save();
    await notifyAdmins(`⚠️ Bot "${esc(r.name)}" guruhidan chiqarildi! Zakazlar endi restoranga bormaydi. Panelda yangi kod oling.`);
  });

  // Qabul / Rad / Tayyor
  bot.callbackQuery(/^r:(ok|no|ready):(\d+)$/, async (ctx) => {
    const [, action, idStr] = ctx.match;
    const order = store.order(Number(idStr));
    const r = order && store.restaurant(order.restaurantId);
    const chatId = ctx.callbackQuery.message && ctx.callbackQuery.message.chat.id;
    if (!order || !r || r.chatId !== chatId) return ctx.answerCallbackQuery('Bu zakaz bu guruhga tegishli emas.');
    const by = who(ctx.from);

    if (action === 'no') {
      if (order.status !== 'yangi') return ctx.answerCallbackQuery('Zakaz allaqachon ko\'rib chiqilgan.');
      order.status = 'rad_etildi';
      order.rejectedBy = by;
      store.save();
      await ctx.answerCallbackQuery('Rad etildi');
      await refreshGroup(order);
      await notifyCustomer(order, `❌ Kechirasiz, "${esc(r.name)}" buyurtma #${order.id} ni qabul qila olmadi.${order.paid ? '\nTo\'langan pul qaytariladi — operator siz bilan bog\'lanadi.' : ''}`);
      return notifyAdmins(`❌ "${esc(r.name)}" zakaz #${order.id} ni rad etdi (${esc(by)}).${order.paid ? ' ⚠️ Mijoz onlayn to\'lagan — pulni qaytarish kerak!' : ''}`);
    }

    if (action === 'ok') {
      if (order.status !== 'yangi') return ctx.answerCallbackQuery('Zakaz allaqachon ko\'rib chiqilgan.');
      order.status = 'tasdiqlandi';
      order.acceptedBy = by;
      order.acceptedAt = new Date().toISOString();
      store.save();
      await ctx.answerCallbackQuery('Qabul qilindi');
      await refreshGroup(order);
      await notifyCustomer(order, `👨‍🍳 "${esc(r.name)}" buyurtma #${order.id} ni tayyorlamoqda.`);
      await notifyAdmins(`✅ "${esc(r.name)}" zakaz #${order.id} ni qabul qildi. Haydovchi qidirilmoqda…`);
      return dispatch.dispatch(order);
    }

    // ready
    if (order.readyAt) return ctx.answerCallbackQuery('Belgilangan.');
    if (!['tasdiqlandi', 'haydovchi_bor'].includes(order.status)) return ctx.answerCallbackQuery('Bu zakaz uchun endi kerak emas.');
    order.readyAt = new Date().toISOString();
    order.readyBy = by;
    store.save();
    await ctx.answerCallbackQuery('Belgilandi');
    await refreshGroup(order);
    return notifyAdmins(`🍱 Zakaz #${order.id} tayyor.${order.driverId ? '' : ' Hali haydovchi yo\'q!'}`);
  });
};
