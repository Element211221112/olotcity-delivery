// Zakaz yaratish, restoran guruhiga yuborish, mijoz va guruhga xabar
const { InlineKeyboard } = require('grammy');
const store = require('../db');
const tg = require('./tg');
const { orderText, notifyAdmins, money, orderTotal, esc } = require('../utils');

function groupKeyboard(order) {
  if (order.status === 'yangi') {
    return new InlineKeyboard().text('✅ Qabul qilish', `r:ok:${order.id}`).text('❌ Rad etish', `r:no:${order.id}`);
  }
  if (['tasdiqlandi', 'haydovchi_bor'].includes(order.status) && !order.readyAt) {
    return new InlineKeyboard().text('🍱 Tayyor bo\'ldi', `r:ready:${order.id}`);
  }
  return undefined;
}

function groupText(order) {
  const r = store.restaurant(order.restaurantId);
  const d = order.driverId && store.driver(order.driverId);
  const head = order.status === 'yangi' ? '🔔 Yangi zakaz!\n\n' : '';
  const tail = [];
  if (order.acceptedBy) tail.push(`✅ Qabul qildi: ${esc(order.acceptedBy)}`);
  if (order.readyAt) tail.push(`🍱 Tayyor${order.readyBy ? ` (${esc(order.readyBy)})` : ''}`);
  return `${head}${orderText(order, r && r.name, {
    driver: d ? `${d.name}${d.phone ? `, ${d.phone}` : ''}` : null,
    hideAddress: false,
  })}${tail.length ? `\n\n${tail.join('\n')}` : ''}`;
}

// Restoran guruhiga yangi xabar
async function sendToRestaurant(order) {
  const api = tg.getApi();
  const r = store.restaurant(order.restaurantId);
  if (!api || !r) return false;
  if (!r.chatId) {
    await notifyAdmins(`⚠️ Zakaz #${order.id}: "${esc(r.name)}" hali Telegram guruhiga ulanmagan! Panelda kodni ko'ring.`);
    return false;
  }
  try {
    const msg = await api.sendMessage(r.chatId, groupText(order), {
      parse_mode: 'HTML',
      reply_markup: groupKeyboard(order),
    });
    order.groupMsg = { chatId: r.chatId, messageId: msg.message_id };
    store.save();
    return true;
  } catch (e) {
    console.error('Restoran guruhiga yuborilmadi:', e.description || e.message);
    await notifyAdmins(`⚠️ Zakaz #${order.id}: "${esc(r.name)}" guruhiga yuborib bo'lmadi (${esc(e.description || e.message)}).`);
    return false;
  }
}

// Guruhdagi zakaz xabarini joriy holatga yangilash
async function refreshGroup(order) {
  const api = tg.getApi();
  if (!api || !order.groupMsg) return;
  await api
    .editMessageText(order.groupMsg.chatId, order.groupMsg.messageId, groupText(order), {
      parse_mode: 'HTML',
      reply_markup: groupKeyboard(order),
    })
    .catch(() => {});
}

async function notifyGroup(order, text) {
  const api = tg.getApi();
  if (!api || !order.groupMsg) return;
  await api
    .sendMessage(order.groupMsg.chatId, text, { reply_parameters: { message_id: order.groupMsg.messageId, allow_sending_without_reply: true } })
    .catch(() => {});
}

async function notifyCustomer(order, text, extra = {}) {
  if (!order.customerId) return;
  const c = store.customer(order.customerId);
  const api = tg.getApi();
  if (!c || !api) return;
  try {
    await api.sendMessage(c.chatId, text, { parse_mode: 'HTML', ...extra });
  } catch (e) {
    console.error('Mijozga yuborilmadi:', e.description || e.message);
  }
}

// Bot yoki paneldan yangi zakaz
async function createOrder(data) {
  const order = {
    id: store.nextId('order'),
    source: data.source || 'bot',
    customerId: data.customerId || null,
    phone: data.phone,
    address: data.address,
    location: data.location || null, // {lat, lon}
    restaurantId: data.restaurantId,
    items: data.items,
    cart: data.cart || null,
    foodTotal: data.foodTotal || 0,
    fee: data.fee,
    distanceKm: data.distanceKm || null,
    payMethod: data.payMethod === 'online' ? 'online' : 'cash',
    paid: false,
    status: data.payMethod === 'online' ? 'tolov_kutilmoqda' : 'yangi',
    driverId: null,
    tried: [],
    declined: [],
    createdAt: new Date().toISOString(),
  };
  store.db.orders.push(order);
  store.save();

  const r = store.restaurant(order.restaurantId);
  const who = order.customerId ? (store.customer(order.customerId) || {}).name : 'telefon orqali';
  await notifyAdmins(`🆕 Zakaz #${order.id} (${esc(who)}) — ${esc(r ? r.name : '-')}, ${money(orderTotal(order))}${order.payMethod === 'online' ? ', onlayn to\'lov kutilmoqda' : ''}`);

  if (order.status === 'yangi') await sendToRestaurant(order);
  return order;
}

// Admin yoki tizim bekor qiladi
async function cancelOrder(order, reason) {
  const dispatch = require('./dispatch');
  dispatch.clearOffer(order.id);
  order.status = 'bekor';
  order.cancelReason = reason || '';
  order.cancelledAt = new Date().toISOString();
  const d = order.driverId && store.driver(order.driverId);
  if (d) d.busy = false;
  store.save();
  await refreshGroup(order);
  await notifyGroup(order, `🚫 Zakaz #${order.id} bekor qilindi.${reason ? ` Sabab: ${reason}` : ''}`);
  await notifyCustomer(order, `🚫 Buyurtma #${order.id} bekor qilindi.${reason ? `\nSabab: ${esc(reason)}` : ''}${order.paid ? '\nTo\'langan pul qaytariladi — operator siz bilan bog\'lanadi.' : ''}`);
  require('./driverOps').stopLive(order);
}

module.exports = { sendToRestaurant, refreshGroup, notifyGroup, notifyCustomer, createOrder, cancelOrder, groupText };
