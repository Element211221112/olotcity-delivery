// Haydovchi amallari (ilova API'si chaqiradi)
const store = require('../db');
const tg = require('./tg');
const { notifyAdmins, money, orderTotal, esc } = require('../utils');
const { sendSms } = require('./sms');
const { notifyCustomer, refreshGroup, notifyGroup } = require('./orders');
const dispatch = require('./dispatch');

class OpError extends Error {}
const fail = (msg) => { throw new OpError(msg); };

// ---- Mijozga jonli xarita (Telegram live location) ----
async function startLive(order, d) {
  const api = tg.getApi();
  if (!api || !order.customerId || order.live || !dispatch.isFresh(d.loc)) return;
  const c = store.customer(order.customerId);
  if (!c) return;
  try {
    await api.sendMessage(c.chatId, '🗺 Haydovchini xaritada kuzatib boring 👇');
    const msg = await api.sendLocation(c.chatId, d.loc.lat, d.loc.lon, { live_period: 3 * 60 * 60 });
    order.live = { chatId: c.chatId, messageId: msg.message_id };
    store.save();
  } catch (e) {
    console.error('Jonli xarita yuborilmadi:', e.description || e.message);
  }
}

function stopLive(order) {
  const api = tg.getApi();
  if (!api || !order.live) return;
  api.stopMessageLiveLocation(order.live.chatId, order.live.messageId).catch(() => {});
}

// ---- Amallar ----
async function setOnline(d, online) {
  d.online = Boolean(online);
  store.save();
  await notifyAdmins(`${d.online ? '🟢' : '🔴'} ${esc(d.name)} ${d.online ? 'ishga chiqdi' : 'ishni tugatdi'}.`);
  if (d.online) await dispatch.dispatchWaiting();
}

async function setLocation(d, lat, lon, accuracy) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) fail('Joylashuv noto\'g\'ri');
  d.loc = { lat, lon, at: Date.now(), acc: Number.isFinite(accuracy) ? Math.round(accuracy) : null };
  store.save();
  const api = tg.getApi();
  for (const o of store.db.orders) {
    if (o.driverId !== d.id || o.status !== 'yolda') continue;
    if (!o.live) await startLive(o, d);
    else if (api) api.editMessageLiveLocation(o.live.chatId, o.live.messageId, lat, lon).catch(() => {});
  }
}

function getOrder(id) {
  return store.order(Number(id)) || fail('Zakaz topilmadi');
}

async function accept(d, orderId) {
  const o = getOrder(orderId);
  if (o.driverId) fail(o.driverId === d.id ? 'Zakaz allaqachon sizda' : 'Bu zakazni boshqa haydovchi oldi');
  if (o.status !== 'tasdiqlandi') fail('Zakaz endi mavjud emas');
  if (d.busy) fail('Avval joriy zakazni yetkazing');
  const mine = o.offer && o.offer.driverId === d.id;
  if (!mine && !o.broadcast) fail('Bu zakaz sizga taklif qilinmagan');

  dispatch.clearOffer(o.id);
  o.driverId = d.id;
  o.status = 'haydovchi_bor';
  o.takenAt = new Date().toISOString();
  d.busy = true;
  store.save();

  await refreshGroup(o);
  await notifyGroup(o, `🚗 Zakaz #${o.id} ni haydovchi oldi: ${d.name}${d.phone ? `, ${d.phone}` : ''}`);
  await notifyCustomer(o, `🚗 Buyurtma #${o.id} uchun haydovchi topildi: ${esc(d.name)}. Restorandan olib, yo'lga chiqadi.`);
  await notifyAdmins(`🚗 Zakaz #${o.id} ni ${esc(d.name)} oldi.`);
  return o;
}

async function decline(d, orderId) {
  const o = getOrder(orderId);
  if (o.driverId) fail('Zakaz allaqachon olingan');
  await dispatch.decline(o, d);
  return o;
}

// Restorandan oldi, yo'lga chiqdi
async function pickup(d, orderId, minutes) {
  const o = getOrder(orderId);
  if (o.driverId !== d.id) fail('Bu zakaz sizniki emas');
  if (o.status !== 'haydovchi_bor') fail('Zakaz allaqachon yo\'lda');
  const min = [10, 15, 20, 30, 45, 60].includes(Number(minutes)) ? Number(minutes) : 30;
  o.status = 'yolda';
  o.etaMinutes = min;
  o.pickedAt = new Date().toISOString();
  store.save();

  const pay = o.paid ? 'To\'langan ✅' : `To'lov: ${money(orderTotal(o))} (naqd)`;
  await refreshGroup(o);
  await notifyCustomer(o, `🚗 Buyurtma #${o.id} yo'lda!\nHaydovchi: ${esc(d.name)}${d.phone ? `, ${esc(d.phone)}` : ''}\nTaxminan ${min} daqiqada yetib keladi.\n${pay}`);
  await startLive(o, d);
  if (!o.customerId) {
    try {
      await sendSms(o.phone, `Buyurtmangiz #${o.id} yo'lda. Taxminan ${min} daqiqada yetkaziladi. ${pay}.`);
    } catch (e) {
      await notifyAdmins(`⚠️ #${o.id}: mijozga SMS ketmadi. Qo'ng'iroq qiling: ${esc(o.phone)}`);
    }
  }
  await notifyAdmins(`📦 Zakaz #${o.id} yo'lda, ~${min} daqiqa (${esc(d.name)}).`);
  return o;
}

async function delivered(d, orderId) {
  const o = getOrder(orderId);
  if (o.driverId !== d.id) fail('Bu zakaz sizniki emas');
  if (o.status !== 'yolda') fail(o.status === 'yetkazildi' ? 'Allaqachon yopilgan' : 'Avval "Yo\'lga chiqdim" ni bosing');
  o.status = 'yetkazildi';
  o.deliveredAt = new Date().toISOString();
  d.busy = false;
  store.save();
  stopLive(o);

  await refreshGroup(o);
  await notifyCustomer(o, `🏁 Buyurtma #${o.id} yetkazildi. Yoqimli ishtaha! 😊`);
  await notifyAdmins(`🏁 Zakaz #${o.id} yetkazildi (${esc(d.name)}). Jami: ${money(orderTotal(o))}, yo'l haqi: ${money(o.fee)}${o.paid ? ' · onlayn to\'langan' : ''}`);
  await dispatch.dispatchWaiting();
  return o;
}

module.exports = { OpError, setOnline, setLocation, accept, decline, pickup, delivered, startLive, stopLive };
