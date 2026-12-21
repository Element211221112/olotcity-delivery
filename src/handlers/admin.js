const { InlineKeyboard } = require('grammy');
const { isAdmin, defaultFee } = require('../config');
const store = require('../db');
const { orderText, esc, money, inviteCode, STATUS } = require('../utils');

// Zakaz kiritish jarayoni: telefon -> manzil -> buyurtma -> restoran -> yo'l haqi -> tasdiq
const drafts = new Map(); // adminId -> { step, data }

function restaurantKeyboard() {
  const kb = new InlineKeyboard();
  store.db.restaurants.forEach((r, i) => {
    kb.text(r.name, `new:rest:${r.id}`);
    if (i % 2 === 1) kb.row();
  });
  return kb;
}

module.exports = (bot) => {
  const admin = bot.filter((ctx) => ctx.from && isAdmin(ctx.from.id));

  admin.command('bekor', (ctx) => {
    drafts.delete(ctx.from.id);
    return ctx.reply('Bekor qilindi.');
  });

  admin.command('restoran_qosh', (ctx) => addInvite(ctx, 'restaurant'));
  admin.command('haydovchi_qosh', (ctx) => addInvite(ctx, 'driver'));

  admin.command('restoranlar', (ctx) => {
    const list = store.db.restaurants.map((r) => `#${r.id} ${esc(r.name)}`);
    return ctx.reply(list.length ? list.join('\n') : 'Restoranlar yo\'q. /restoran_qosh Nomi', { parse_mode: 'HTML' });
  });

  admin.command('haydovchilar', (ctx) => {
    const list = store.db.drivers.map((d) => `#${d.id} ${esc(d.name)} — ${d.busy ? '🚗 band' : '🟢 bo\'sh'}`);
    return ctx.reply(list.length ? list.join('\n') : 'Haydovchilar yo\'q. /haydovchi_qosh Ism', { parse_mode: 'HTML' });
  });

  admin.command('zakazlar', (ctx) => {
    const last = store.db.orders.slice(-10).reverse();
    if (!last.length) return ctx.reply('Hali zakaz yo\'q. /yangi');
    const lines = last.map((o) => {
      const r = store.restaurant(o.restaurantId);
      return `#${o.id} · ${esc(r ? r.name : '-')} · ${esc(o.phone)}\n   ${STATUS[o.status]}`;
    });
    return ctx.reply(lines.join('\n'), { parse_mode: 'HTML' });
  });

  admin.command('yangi', (ctx) => {
    if (!store.db.restaurants.length) {
      return ctx.reply('Avval restoran qo\'shing: /restoran_qosh Nomi');
    }
    drafts.set(ctx.from.id, { step: 'phone', data: {} });
    return ctx.reply('📞 Mijozning telefon raqami? (masalan: +998901234567)\nBekor qilish: /bekor');
  });

  admin.on('message:text', async (ctx, next) => {
    const draft = drafts.get(ctx.from.id);
    if (!draft || ctx.message.text.startsWith('/')) return next();
    const text = ctx.message.text.trim();

    switch (draft.step) {
      case 'phone': {
        const digits = text.replace(/[^\d]/g, '');
        if (digits.length < 9) return ctx.reply('Raqam noto\'g\'ri. Qaytadan yozing:');
        draft.data.phone = digits.length === 9 ? `+998${digits}` : `+${digits}`;
        draft.step = 'address';
        return ctx.reply('📍 Manzil (qishloq, ko\'cha, mo\'ljal):');
      }
      case 'address':
        draft.data.address = text;
        draft.step = 'items';
        return ctx.reply('📝 Mijoz nima buyurtma qildi?');
      case 'items':
        draft.data.items = text;
        draft.step = 'restaurant';
        return ctx.reply('🍽 Qaysi restorandan?', { reply_markup: restaurantKeyboard() });
      case 'fee': {
        const fee = Number(text.replace(/[^\d]/g, ''));
        if (!fee) return ctx.reply('Summani raqamda yozing:');
        draft.data.fee = fee;
        return showConfirm(ctx, draft);
      }
      default:
        return next();
    }
  });

  admin.callbackQuery(/^new:rest:(\d+)$/, async (ctx) => {
    const draft = drafts.get(ctx.from.id);
    if (!draft || draft.step !== 'restaurant') return ctx.answerCallbackQuery('Bu zakaz eskirgan.');
    draft.data.restaurantId = Number(ctx.match[1]);
    draft.step = 'fee';
    await ctx.answerCallbackQuery();
    const kb = new InlineKeyboard().text(`${money(defaultFee)} (standart)`, 'new:fee:default');
    return ctx.reply(`💵 Yo'l haqi qancha? Summani yozing yoki standartni tanlang:`, { reply_markup: kb });
  });

  admin.callbackQuery('new:fee:default', async (ctx) => {
    const draft = drafts.get(ctx.from.id);
    if (!draft || draft.step !== 'fee') return ctx.answerCallbackQuery('Bu zakaz eskirgan.');
    draft.data.fee = defaultFee;
    await ctx.answerCallbackQuery();
    return showConfirm(ctx, draft);
  });

  admin.callbackQuery('new:cancel', async (ctx) => {
    drafts.delete(ctx.from.id);
    await ctx.answerCallbackQuery();
    return ctx.editMessageText('🚫 Zakaz bekor qilindi.');
  });

  admin.callbackQuery('new:ok', async (ctx) => {
    const draft = drafts.get(ctx.from.id);
    if (!draft || draft.step !== 'confirm') return ctx.answerCallbackQuery('Bu zakaz eskirgan.');
    drafts.delete(ctx.from.id);

    const r = store.restaurant(draft.data.restaurantId);
    if (!r) return ctx.answerCallbackQuery('Restoran topilmadi.');
    const order = {
      id: store.nextId('order'),
      ...draft.data,
      status: 'yangi',
      driverId: null,
      offers: [],
      createdBy: ctx.from.id,
      createdAt: new Date().toISOString(),
    };
    store.db.orders.push(order);
    store.save();

    const kb = new InlineKeyboard().text('✅ Qabul qilish', `r:ok:${order.id}`).text('❌ Rad etish', `r:no:${order.id}`);
    try {
      await ctx.api.sendMessage(r.chatId, `🔔 Yangi zakaz!\n\n${orderText(order, r.name)}`, {
        parse_mode: 'HTML',
        reply_markup: kb,
      });
    } catch (e) {
      console.error('Restoranga yuborilmadi:', e.description || e.message);
      await ctx.reply(`⚠️ "${r.name}" ga xabar yetmadi. Restoran botni bloklagan bo'lishi mumkin.`);
    }
    await ctx.answerCallbackQuery('Yuborildi');
    return ctx.editMessageText(`📤 Restoranga yuborildi.\n\n${orderText(order, r.name)}`, { parse_mode: 'HTML' });
  });
};

function showConfirm(ctx, draft) {
  draft.step = 'confirm';
  const r = store.restaurant(draft.data.restaurantId);
  const preview = orderText({ id: '—', status: 'yangi', ...draft.data }, r && r.name);
  const kb = new InlineKeyboard().text('✅ Yuborish', 'new:ok').text('🚫 Bekor', 'new:cancel');
  return ctx.reply(`Tekshiring:\n\n${preview}`, { parse_mode: 'HTML', reply_markup: kb });
}

function addInvite(ctx, type) {
  const name = (ctx.match || '').trim();
  if (!name) {
    const cmd = type === 'restaurant' ? '/restoran_qosh Nomi' : '/haydovchi_qosh Ism';
    return ctx.reply(`Nomini ham yozing: ${cmd}`);
  }
  const code = inviteCode();
  store.db.invites.push({ code, type, name });
  store.save();
  const who = type === 'restaurant' ? 'Restoran egasi' : 'Haydovchi';
  return ctx.reply(
    `Kod tayyor: <code>${code}</code>\n\n${who} botga quyidagini yozsin:\n<code>/join ${code}</code>`,
    { parse_mode: 'HTML' },
  );
}
