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

const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : d);

module.exports = {
  botToken,
  adminIds,
  isAdmin: (id) => adminIds.includes(id),
  smsEnabled: process.env.SMS_ENABLED === 'true',

  // Yo'l haqi: masofaga qarab avtomatik
  fee: {
    base: num(process.env.FEE_BASE, 8000), // boshlang'ich narx
    perKm: num(process.env.FEE_PER_KM, 2000), // har km uchun
    min: num(process.env.FEE_MIN, 10000), // eng kam yo'l haqi
    fallback: num(process.env.DEFAULT_DELIVERY_FEE, 15000), // joylashuv bo'lmasa
    roadFactor: 1.3, // to'g'ri chiziq -> yo'l masofasi
  },

  // Haydovchiga taklif
  offerSeconds: num(process.env.DRIVER_OFFER_SECONDS, 60),
  locationMaxAgeMin: num(process.env.LOCATION_MAX_AGE_MIN, 15),

  // Onlayn to'lov (Click/Payme — BotFather > Payments)
  paymentToken: process.env.PAYMENT_PROVIDER_TOKEN || '',

  // Web server: admin panel + haydovchi ilovasi API
  port: num(process.env.PORT || process.env.PANEL_PORT, 3000),
  host: process.env.HOST || process.env.PANEL_HOST || '0.0.0.0',
  panelPassword: process.env.PANEL_PASSWORD || '',
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/$/, ''),
};
