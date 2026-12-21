// Telegram API'ga hamma joydan (web server, taymerlar) murojaat qilish uchun
let api = null;
module.exports = {
  setApi: (a) => { api = a; },
  getApi: () => api,
};
