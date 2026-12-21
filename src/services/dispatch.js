// Zakazni eng yaqin bo'sh haydovchiga (ilova orqali) navbat bilan taklif qilish.
// 1) Smenadagi, bo'sh haydovchilar restorangacha masofa bo'yicha saralanadi.
// 2) Taklif bittadan: haydovchi ilovasida taymer bilan chiqadi. Javob bo'lmasa — keyingisiga.
// 3) Navbat tugasa — zakaz "ochiq" bo'ladi: smenadagi har qanday bo'sh haydovchi oladi.
// 4) Umuman haydovchi bo'lmasa — adminga xabar (panelda "Qayta qidirish").
const { InlineKeyboard } = require('grammy');
const { offerSeconds, locationMaxAgeMin } = require('../config');
const store = require('../db');
const { distanceKm, notifyAdmins } = require('../utils');

const timers = new Map(); // orderId -> timeout

function isFresh(loc) {
  return Boolean(loc && Date.now() - loc.at <= locationMaxAgeMin * 60 * 1000);
}

function kmToRestaurant(order, d) {
  const r = store.restaurant(order.restaurantId);
  return r && r.loc && isFresh(d.loc) ? Math.round(distanceKm(r.loc, d.loc) * 10) / 10 : null;
}

function rankDrivers(order) {
  const declined = order.declined || [];
  return store.db.drivers
    .filter((d) => !d.disabled && d.online && !d.busy && !declined.includes(d.id))
    .map((d) => ({ d, km: kmToRestaurant(order, d) }))
    .sort((a, b) => {
      if (a.km === null && b.km === null) return 0;
      if (a.km === null) return 1;
      if (b.km === null) return -1;
      return a.km - b.km;
    });
}

function clearOffer(orderId) {
  clearTimeout(timers.get(orderId));
  timers.delete(orderId);
  const o = store.order(orderId);
  if (o) o.offer = null;
}

function needsDriver(o) {
  return o && !o.driverId && o.status === 'tasdiqlandi';
}

async function dispatch(order) {
  if (!needsDriver(order)) return;
  if (timers.has(order.id)) return; // hozir kimdadir taklif turibdi
  order.tried = order.tried || [];

  const next = rankDrivers(order).filter((c) => !order.tried.includes(c.d.id));
  if (next.length) {
    const { d, km } = next[0];
    order.tried.push(d.id);
    order.offer = { driverId: d.id, km, expiresAt: Date.now() + offerSeconds * 1000 };
    store.save();
    timers.set(order.id, setTimeout(() => expire(order.id, d.id), offerSeconds * 1000));
    return;
  }

  const anyone = rankDrivers(order);
  if (anyone.length && !order.broadcast) {
    order.broadcast = true;
    order.offer = null;
    store.save();
    return notifyAdmins(`⚠️ Zakaz #${order.id}: navbatdagi haydovchilar olmadi — endi hamma bo'sh haydovchilarga ochiq.`);
  }

  if (!anyone.length && !order.noDriverAlerted) {
    order.noDriverAlerted = true;
    store.save();
    const kb = new InlineKeyboard().text('🔄 Qayta qidirish', `x:retry:${order.id}`);
    return notifyAdmins(`⚠️ Zakaz #${order.id} uchun smenada bo'sh haydovchi yo'q!`, { reply_markup: kb });
  }
}

function expire(orderId, driverId) {
  timers.delete(orderId);
  const order = store.order(orderId);
  if (!order || !order.offer || order.offer.driverId !== driverId) return;
  order.offer = null;
  store.save();
  return dispatch(order);
}

function decline(order, driver) {
  if (order.offer && order.offer.driverId === driver.id) clearOffer(order.id);
  order.declined = [...new Set([...(order.declined || []), driver.id])];
  store.save();
  return dispatch(order);
}

// Admin "Qayta qidirish" — navbat boshidan
function retry(order) {
  clearOffer(order.id);
  order.tried = [];
  order.declined = [];
  order.broadcast = false;
  order.noDriverAlerted = false;
  store.save();
  return dispatch(order);
}

// Haydovchi smenaga chiqsa yoki bo'shasa — kutayotgan zakazlarni qayta ko'rib chiqamiz
async function dispatchWaiting() {
  for (const o of store.db.orders) {
    if (!needsDriver(o) || timers.has(o.id)) continue;
    o.noDriverAlerted = false;
    if (!o.broadcast) await dispatch(o);
  }
}

// Haydovchi ilovasi uchun: unga hozir nima taklif qilingan
function offerFor(d) {
  const o = store.db.orders.find((x) => needsDriver(x) && x.offer && x.offer.driverId === d.id);
  return o || null;
}

function openOrdersFor(d) {
  if (!d.online || d.busy) return [];
  return store.db.orders.filter((o) => needsDriver(o) && o.broadcast && !(o.declined || []).includes(d.id));
}

// Server qayta ishga tushganda tugallanmagan takliflarni tiklash
function resume() {
  for (const o of store.db.orders) {
    if (!needsDriver(o)) continue;
    o.offer = null;
    if (!o.broadcast) {
      o.tried = o.tried || [];
      dispatch(o);
    }
  }
}

module.exports = { dispatch, decline, retry, clearOffer, dispatchWaiting, offerFor, openOrdersFor, isFresh, kmToRestaurant, resume };
