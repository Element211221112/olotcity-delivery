const { isAdmin } = require('../config');
const store = require('../db');
const { esc, notifyAdmins } = require('../utils');

const HELP = {
  admin: [
    '/yangi — yangi zakaz kiritish',
    '/zakazlar — oxirgi zakazlar',
    '/restoran_qosh Nomi — restoran qo\'shish (taklif kodi beriladi)',
    '/haydovchi_qosh Ism — haydovchi qo\'shish (taklif kodi beriladi)',
    '/restoranlar, /haydovchilar — ro\'yxatlar',
    '/bekor — joriy amalni bekor qilish',
  ],
  restoran: ['Yangi zakazlar shu chatga keladi. Tugmalar orqali tasdiqlang.'],
  haydovchi: ['Bo\'sh zakazlar shu chatga keladi. "Olaman" tugmasini bosing.'],
  mehmon: ['Admin bergan kodni yuboring: /join KOD'],
};

function roleOf(userId) {
  if (isAdmin(userId)) return 'admin';
  if (store.restaurantByUser(userId)) return 'restoran';
  if (store.driverByUser(userId)) return 'haydovchi';
  return 'mehmon';
}

module.exports = (bot) => {
  bot.command(['start', 'help'], (ctx) => {
    const role = roleOf(ctx.from.id);
    return ctx.reply(
      `Assalomu alaykum!\nSizning ID: <code>${ctx.from.id}</code>\nRol: <b>${role}</b>\n\n${HELP[role].join('\n')}`,
      { parse_mode: 'HTML' },
    );
  });

  bot.command('join', async (ctx) => {
    const code = (ctx.match || '').trim().toUpperCase();
    const { db, save, nextId } = store;
    const inv = db.invites.find((i) => i.code === code);
    if (!inv) return ctx.reply('Kod noto\'g\'ri yoki ishlatilgan.');
    if (roleOf(ctx.from.id) !== 'mehmon') return ctx.reply('Siz allaqachon ro\'yxatdasiz.');

    const who = ctx.from.username ? `@${ctx.from.username}` : ctx.from.first_name;
    if (inv.type === 'restaurant') {
      db.restaurants.push({ id: nextId('restaurant'), name: inv.name, userId: ctx.from.id, chatId: ctx.chat.id });
    } else {
      db.drivers.push({ id: nextId('driver'), name: inv.name, userId: ctx.from.id, chatId: ctx.chat.id, busy: false });
    }
    db.invites = db.invites.filter((i) => i !== inv);
    save();

    const label = inv.type === 'restaurant' ? 'Restoran' : 'Haydovchi';
    await notifyAdmins(ctx.api, `✅ ${label} ulandi: <b>${esc(inv.name)}</b> (${esc(who)})`);
    return ctx.reply(`Xush kelibsiz! Siz "${inv.name}" sifatida ro'yxatdan o'tdingiz.`);
  });
};

module.exports.roleOf = roleOf;
