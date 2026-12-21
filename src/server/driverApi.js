// Haydovchi ilovasi uchun API: /api/driver/*
// Kirish: admin panelda bergan 6 xonali kod -> token (Authorization: Bearer ...)
const express = require('express');
const crypto = require('crypto');
const store = require('../db');
const { orderTotal, STATUS } = require('../utils');
const ops = require('../services/driverOps');
const dispatch = require('../services/dispatch');
const { offerSeconds } = require('../config');

const router = express.Router();

// Ilova boshqa manzildan (Android WebView) murojaat qiladi — CORS ochiq, cookie ishlatilmaydi
router.use((req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Kod tanlashdan himoya: IP bo'yicha 10 daqiqada 10 urinish
const attempts = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  attempts.set(ip, list);
  return list.length > 10;
}

router.post('/login', (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ error: 'Juda ko\'p urinish. 10 daqiqadan keyin qayta urinib ko\'ring.' });
  const code = String((req.body || {}).code || '').replace(/\D/g, '');
  const d = code.length === 6 && store.db.drivers.find((x) => !x.disabled && x.code === code);
  if (!d) return res.status(401).json({ error: 'Kod noto\'g\'ri. Admindan yangi kod so\'rang.' });
  const token = crypto.randomBytes(32).toString('hex');
  d.tokens = [...(d.tokens || []).slice(-2), token]; // eng ko'pi 3 ta qurilma
  store.save();
  res.json({ token, name: d.name });
});

function auth(req, res, next) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.get('Authorization') || '');
  const d = m && store.driverByToken(m[1]);
  if (!d) return res.status(401).json({ error: 'Qaytadan kiring' });
  req.driver = d;
  d.lastSeen = Date.now();
  next();
}

function orderView(o, d) {
  const r = store.restaurant(o.restaurantId);
  const showCustomer = o.driverId === d.id; // telefon va aniq manzil faqat olgandan keyin
  return {
    id: o.id,
    status: o.status,
    statusText: STATUS[o.status],
    restaurant: r ? { name: r.name, loc: r.loc || null } : null,
    items: o.items,
    foodTotal: o.foodTotal || 0,
    fee: o.fee || 0,
    total: orderTotal(o),
    paid: Boolean(o.paid),
    payMethod: o.payMethod === 'online' ? 'online' : 'cash',
    distanceKm: o.distanceKm || null,
    kmToRestaurant: dispatch.kmToRestaurant(o, d),
    ready: Boolean(o.readyAt),
    address: showCustomer ? o.address : (o.address || '').split('\n')[0].slice(0, 40),
    customerLoc: showCustomer && o.location ? o.location : null,
    phone: showCustomer ? o.phone : null,
    customerName: showCustomer && o.customerId ? (store.customer(o.customerId) || {}).name || '' : '',
    etaMinutes: o.etaMinutes || null,
  };
}

function today(d) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const list = store.db.orders.filter((o) => o.driverId === d.id && o.status === 'yetkazildi' && new Date(o.deliveredAt) >= start);
  return { count: list.length, earnings: list.reduce((s, o) => s + (o.fee || 0), 0), cash: list.filter((o) => !o.paid).reduce((s, o) => s + orderTotal(o), 0) };
}

function state(d) {
  const offer = dispatch.offerFor(d);
  const active = store.db.orders.find((o) => o.driverId === d.id && ['haydovchi_bor', 'yolda'].includes(o.status));
  return {
    driver: { name: d.name, online: Boolean(d.online), busy: Boolean(d.busy), locAt: d.loc ? d.loc.at : null },
    offer: offer ? { ...orderView(offer, d), expiresAt: offer.offer.expiresAt, km: offer.offer.km, totalMs: offerSeconds * 1000 } : null,
    open: dispatch.openOrdersFor(d).map((o) => orderView(o, d)),
    active: active ? orderView(active, d) : null,
    today: today(d),
    serverTime: Date.now(),
  };
}

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof ops.OpError) return res.status(400).json({ error: e.message, state: state(req.driver) });
    console.error('Haydovchi API xatosi:', e);
    res.status(500).json({ error: 'Server xatosi' });
  }
};

router.get('/state', auth, (req, res) => res.json(state(req.driver)));

router.post('/online', auth, wrap(async (req, res) => {
  await ops.setOnline(req.driver, Boolean((req.body || {}).online));
  res.json(state(req.driver));
}));

router.post('/location', auth, wrap(async (req, res) => {
  const { lat, lon, accuracy } = req.body || {};
  await ops.setLocation(req.driver, Number(lat), Number(lon), Number(accuracy));
  res.json(state(req.driver));
}));

router.post('/accept', auth, wrap(async (req, res) => {
  await ops.accept(req.driver, (req.body || {}).orderId);
  res.json(state(req.driver));
}));

router.post('/decline', auth, wrap(async (req, res) => {
  await ops.decline(req.driver, (req.body || {}).orderId);
  res.json(state(req.driver));
}));

router.post('/pickup', auth, wrap(async (req, res) => {
  await ops.pickup(req.driver, (req.body || {}).orderId, (req.body || {}).minutes);
  res.json(state(req.driver));
}));

router.post('/delivered', auth, wrap(async (req, res) => {
  await ops.delivered(req.driver, (req.body || {}).orderId);
  res.json(state(req.driver));
}));

router.post('/logout', auth, (req, res) => {
  const token = (req.get('Authorization') || '').slice(7);
  req.driver.tokens = req.driver.tokens.filter((t) => t !== token);
  if (req.driver.online && !req.driver.busy) req.driver.online = false;
  store.save();
  res.json({ ok: true });
});

module.exports = router;
