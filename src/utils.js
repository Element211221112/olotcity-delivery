const { adminIds } = require('./config');

const STATUS = {
  yangi: '🆕 Restoran tasdig\'ini kutyapti',
  tasdiqlandi: '✅ Restoran tasdiqladi, haydovchi qidirilmoqda',
  rad_etildi: '❌ Restoran rad etdi',
  haydovchi_bor: '🚗 Haydovchi biriktirildi',
  yolda: '📦 Yo\'lda',
  yetkazildi: '🏁 Yetkazildi',
  bekor: '🚫 Bekor qilindi',
};

function money(n) {
  return Number(n).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') + " so'm";
}

function orderText(o, restaurantName) {
  return [
    `<b>Zakaz #${o.id}</b>`,
    `🍽 Restoran: ${esc(restaurantName || '-')}`,
    `📝 Buyurtma: ${esc(o.items)}`,
    `📞 Mijoz: ${esc(o.phone)}`,
    `📍 Manzil: ${esc(o.address)}`,
    `💵 Yo'l haqi: ${money(o.fee)}`,
    `Holat: ${STATUS[o.status] || o.status}`,
  ].join('\n');
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function notifyAdmins(api, text, extra = {}) {
  for (const id of adminIds) {
    try {
      await api.sendMessage(id, text, { parse_mode: 'HTML', ...extra });
    } catch (e) {
      console.error(`Admin ${id} ga yuborib bo'lmadi:`, e.description || e.message);
    }
  }
}

function inviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

module.exports = { STATUS, money, orderText, esc, notifyAdmins, inviteCode };
