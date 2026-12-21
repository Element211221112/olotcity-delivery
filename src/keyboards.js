const { Keyboard } = require('grammy');

// Pastdagi doimiy menyu tugmalari matni
const BTN = {
  I_AM_CUSTOMER: '🙋 Ro\'yxatdan o\'tish',
  ORDER: '🛒 Buyurtma berish',
  MY_ORDERS: '📦 Buyurtmalarim',
  HELP: 'ℹ️ Yordam',
  CANCEL: '❌ Bekor qilish',
  ORDERS: '📋 Faol zakazlar',
  PANEL: '🖥 Admin panel',
};

const adminMenu = new Keyboard().text(BTN.ORDERS).text(BTN.PANEL).resized().persistent();

const cancelMenu = new Keyboard().text(BTN.CANCEL).resized();

const guestMenu = new Keyboard().text(BTN.I_AM_CUSTOMER).resized().persistent();

const customerMenu = new Keyboard().text(BTN.ORDER).row().text(BTN.MY_ORDERS).text(BTN.HELP).resized().persistent();

const contactMenu = new Keyboard().requestContact('📱 Raqamni yuborish').row().text(BTN.CANCEL).resized().oneTime();

const locationMenu = new Keyboard().requestLocation('📍 Joylashuvni yuborish').row().text(BTN.CANCEL).resized().oneTime();

function menuFor(role) {
  if (role === 'admin') return adminMenu;
  if (role === 'mijoz') return customerMenu;
  return guestMenu;
}

const ALL_BUTTONS = new Set(Object.values(BTN));

module.exports = { BTN, ALL_BUTTONS, adminMenu, cancelMenu, guestMenu, customerMenu, contactMenu, locationMenu, menuFor };
