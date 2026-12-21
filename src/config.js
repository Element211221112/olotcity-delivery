require('dotenv').config();

const botToken = process.env.BOT_TOKEN;
if (!botToken) {
  console.error("BOT_TOKEN topilmadi. .env.example faylidan nusxa olib .env yarating va tokenni yozing.");
  process.exit(1);
}

const adminIds = (process.env.ADMIN_IDS || '')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter(Boolean);

if (adminIds.length === 0) {
  console.warn("Diqqat: ADMIN_IDS bo'sh. Botga /start yozib ID'ingizni oling va .env ga qo'shing.");
}

module.exports = {
  botToken,
  adminIds,
  defaultFee: Number(process.env.DEFAULT_DELIVERY_FEE) || 15000,
  smsEnabled: process.env.SMS_ENABLED === 'true',
  isAdmin: (id) => adminIds.includes(id),
};
