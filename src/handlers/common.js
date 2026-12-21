const { isAdmin } = require('../config');
const store = require('../db');
const { BTN, menuFor } = require('../keyboards');

const HELP = {
  admin: [
    'Siz adminsiz. Hamma boshqaruv — web panelda:',
    '• zakazlar, restoranlar va menyular, haydovchilar, xarita.',
    'Bu yerga muhim xabarlar keladi (yangi zakaz, haydovchi topilmadi va h.k.).',
  ].join('\n'),
  mijoz: 'Buyurtma berish uchun "🛒 Buyurtma berish" tugmasini bosing.',
  mehmon: 'Assalomu alaykum! Ovqat buyurtma qilish uchun avval ro\'yxatdan o\'ting 👇',
};

function roleOf(userId) {
  if (isAdmin(userId)) return 'admin';
  if (store.customerByUser(userId)) return 'mijoz';
  return 'mehmon';
}

function sendHelp(ctx) {
  const role = roleOf(ctx.from.id);
  const id = role === 'admin' ? `\nSizning ID: <code>${ctx.from.id}</code>` : '';
  return ctx.reply(`${HELP[role]}${id}`, { parse_mode: 'HTML', reply_markup: menuFor(role) });
}

module.exports = (bot) => {
  const priv = bot.chatType('private');
  priv.command(['start', 'help'], (ctx) => {
    // Admin bo'lmaganlarga ham ID kerak bo'lishi mumkin (.env uchun)
    if (!isAdmin(ctx.from.id) && ctx.match === 'id') return ctx.reply(`ID: ${ctx.from.id}`);
    return sendHelp(ctx);
  });
  priv.hears(BTN.HELP, sendHelp);
};

module.exports.roleOf = roleOf;
