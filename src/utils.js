const { adminIds } = require('./config');
const tg = require('./services/tg');

const STATUS = {
  tolov_kutilmoqda: '💳 Onlayn to\'lov kutilmoqda',
  yangi: '🆕 Restoran tasdig\'ini kutyapti',
  tasdiqlandi: '👨‍🍳 Tayyorlanmoqda, haydovchi qidirilmoqda',
  haydovchi_bor: '🚗 Haydovchi biriktirildi',
  yolda: '📦 Yo\'lda',
  yetkazildi: '🏁 Yetkazildi',
  rad_etildi: '❌ Restoran rad etdi',
  bekor: '🚫 Bekor qilindi',
  admin_kutmoqda: '⏳ Admin tasdig\'ini kutyapti', // eski zakazlar uchun
};

const ACTIVE = ['tolov_kutilmoqda', 'yangi', 'tasdiqlandi', 'haydovchi_bor', 'yolda', 'admin_kutmoqda'];

function money(n) {
  return Number(n || 0).toLocaleString('ru-RU').replace(/\s/g, ' ') + " so'm";
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function orderTotal(o) {
  return (o.foodTotal || 0) + (o.fee || 0);
}

function payText(o) {
  if (o.payMethod !== 'online') return 'naqd (haydovchiga)';
  return o.paid ? 'onlayn ✅ to\'langan' : 'onlayn ⏳ kutilmoqda';
}

function orderText(o, restaurantName, extra = {}) {
  return [
    `<b>Zakaz #${o.id}</b>`,
    `🍽 Restoran: ${esc(restaurantName || '-')}`,
    `📝 Buyurtma: ${esc(o.items)}`,
    ...(o.foodTotal ? [`🧾 Taomlar: ${money(o.foodTotal)}`] : []),
    ...(extra.hidePhone ? [] : [`📞 Mijoz: ${esc(o.phone)}`]),
    ...(extra.hideAddress ? [] : [`📍 Manzil: ${esc(o.address)}`]),
    `💵 Yo'l haqi: ${money(o.fee)}${o.distanceKm ? ` (~${o.distanceKm} km)` : ''}`,
    `💰 Jami: ${money(orderTotal(o))}`,
    `💳 To'lov: ${payText(o)}`,
    ...(extra.driver ? [`🚗 Haydovchi: ${esc(extra.driver)}`] : []),
    `Holat: ${STATUS[o.status] || o.status}`,
  ].join('\n');
}

// Ikki nuqta orasidagi masofa (km)
function distanceKm(a, b) {
  const R = 6371;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function mapLink(loc) {
  return `https://maps.google.com/?q=${loc.lat},${loc.lon}`;
}

async function notifyAdmins(text, extra = {}) {
  const api = tg.getApi();
  if (!api) return;
  for (const id of adminIds) {
    try {
      await api.sendMessage(id, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
    } catch (e) {
      console.error(`Admin ${id} ga yuborib bo'lmadi:`, e.description || e.message);
    }
  }
}

function randomCode(len = 6, digits = false) {
  const abc = digits ? '0123456789' : 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = require('crypto').randomBytes(len);
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

module.exports = {
  STATUS, ACTIVE, money, esc, orderTotal, payText, orderText, distanceKm, mapLink, notifyAdmins, randomCode,
};
