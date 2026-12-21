const { smsEnabled } = require('../config');

// Hozircha SMS faqat konsolga chiqadi.
// Keyingi qadam: Eskiz.uz yoki Playmobile API'ni shu yerga ulash.
async function sendSms(phone, text) {
  if (!smsEnabled) {
    console.log(`[SMS -> ${phone}] ${text}`);
    return { ok: true, simulated: true };
  }
  // TODO: haqiqiy SMS provayder
  throw new Error('SMS provayder hali ulanmagan');
}

module.exports = { sendSms };
