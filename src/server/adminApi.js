// Admin panel API: /api/* (cookie sessiya, parol .env dagi PANEL_PASSWORD)
const express = require('express');
const crypto = require('crypto');
const store = require('../db');
const config = require('../config');
const { STATUS, ACTIVE, orderTotal, randomCode, notifyAdmins, esc } = require('../utils');
const { calcFee } = require('../services/fees');
const { createOrder, cancelOrder } = require('../services/orders');
const dispatch = require('../services/dispatch');

const router = express.Router();
const sessions = new Map(); // token -> muddati
const SESSION_MS = 12 * 60 * 60 * 1000;

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function tokenOf(req) {
  const m = /(?:^|;\s*)panel=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!m) return null;
  const exp = sessions.get(m[1]);
  if (!exp || exp < Date.now()) {
    sessions.delete(m[1]);
    return null;
  }
  return m[1];
}

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/login', async (req, res) => {
  const { password } = req.body || {};
  if (!config.panelPassword || !safeEqual(password || '', config.panelPassword)) {
    await new Promise((r) => setTimeout(r, 800));
    return res.status(401).json({ error: 'Parol noto\'g\'ri' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_MS);
  const secure = req.secure || req.get('x-forwarded-proto') === 'https' ? '; Secure' : '';
  res.set('Set-Cookie', `panel=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`);
  res.json({ ok: true });
});

router.post('/logout', (req, res) => {
  const t = tokenOf(req);
  if (t) sessions.delete(t);
  res.set('Set-Cookie', 'panel=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

// Quyidagilarning hammasi kirishni talab qiladi
router.use((req, res, next) => {
  if (!tokenOf(req)) return res.status(401).json({ error: 'Kirish kerak' });
  // CSRF himoyasi: o'zgartiruvchi so'rovlar faqat JSON bilan
  if (req.method !== 'GET' && !req.is('application/json')) return res.status(415).json({ error: 'JSON kerak' });
  next();
});

const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function snapshot() {
  const { orders, drivers, restaurants, customers } = store.db;
  const today = dayKey(Date.now());
  const todays = orders.filter((o) => o.createdAt && dayKey(o.createdAt) === today);
  const delivered = todays.filter((o) => o.status === 'yetkazildi');
  const mins = delivered.filter((o) => o.deliveredAt).map((o) => (new Date(o.deliveredAt) - new Date(o.createdAt)) / 60000);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    const list = orders.filter((o) => o.createdAt && dayKey(o.createdAt) === k);
    days.push({ day: k, orders: list.length, delivered: list.filter((o) => o.status === 'yetkazildi').length });
  }

  return {
    now: Date.now(),
    publicUrl: config.publicUrl,
    backups: require('../services/backup').listBackups().slice(0, 5),
    paymentsEnabled: Boolean(config.paymentToken),
    fee: config.fee,
    statusLabels: STATUS,
    stats: {
      today: todays.length,
      delivered: delivered.length,
      active: orders.filter((o) => ACTIVE.includes(o.status)).length,
      food: delivered.reduce((s, o) => s + (o.foodTotal || 0), 0),
      fees: delivered.reduce((s, o) => s + (o.fee || 0), 0),
      online: delivered.filter((o) => o.paid).reduce((s, o) => s + orderTotal(o), 0),
      avgMin: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
      driversOnline: drivers.filter((d) => !d.disabled && d.online).length,
      driversTotal: drivers.filter((d) => !d.disabled).length,
      customers: customers.length,
    },
    days,
    orders: orders.slice(-300).reverse().map((o) => {
      const r = store.restaurant(o.restaurantId);
      const d = o.driverId && store.driver(o.driverId);
      const c = o.customerId && store.customer(o.customerId);
      const offerTo = o.offer && store.driver(o.offer.driverId);
      return {
        id: o.id,
        createdAt: o.createdAt,
        deliveredAt: o.deliveredAt || null,
        status: o.status,
        restaurant: r ? r.name : '-',
        restaurantId: o.restaurantId,
        driver: d ? d.name : '',
        customer: c ? c.name : '',
        source: o.source === 'bot' ? 'bot' : 'telefon',
        phone: o.phone,
        address: o.address,
        location: o.location || null,
        items: o.items,
        foodTotal: o.foodTotal || 0,
        fee: o.fee || 0,
        distanceKm: o.distanceKm || null,
        total: orderTotal(o),
        payMethod: o.payMethod === 'online' ? 'online' : 'cash',
        paid: Boolean(o.paid),
        ready: Boolean(o.readyAt),
        offerTo: offerTo ? offerTo.name : '',
        open: Boolean(o.broadcast && !o.driverId),
        cancelReason: o.cancelReason || '',
      };
    }),
    drivers: drivers.filter((d) => !d.disabled).map((d) => ({
      id: d.id,
      name: d.name,
      phone: d.phone || '',
      code: d.code || '',
      online: Boolean(d.online),
      busy: Boolean(d.busy),
      devices: (d.tokens || []).length,
      lastSeen: d.lastSeen || null,
      loc: d.loc ? { lat: d.loc.lat, lon: d.loc.lon, at: d.loc.at, fresh: dispatch.isFresh(d.loc) } : null,
      deliveredToday: orders.filter((o) => o.driverId === d.id && o.status === 'yetkazildi' && o.deliveredAt && dayKey(o.deliveredAt) === today).length,
      delivered: orders.filter((o) => o.driverId === d.id && o.status === 'yetkazildi').length,
    })),
    restaurants: restaurants.filter((r) => !r.disabled).map((r) => ({
      id: r.id,
      name: r.name,
      connected: Boolean(r.chatId),
      chatTitle: r.chatTitle || '',
      inviteCode: r.inviteCode || '',
      loc: r.loc ? { lat: r.loc.lat, lon: r.loc.lon } : null,
      menu: (r.menu || []).map((m) => ({ id: m.id, name: m.name, price: m.price })),
      orders: orders.filter((o) => o.restaurantId === r.id).length,
    })),
    customers: customers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      createdAt: c.createdAt,
      orders: orders.filter((o) => o.customerId === c.id).length,
    })).reverse(),
  };
}

const str = (v, max = 80) => String(v ?? '').trim().slice(0, max);
const bad = (res, msg) => res.status(400).json({ error: msg });
const ok = (res) => res.json(snapshot());

function validLoc(l) {
  return l && Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lon)) && Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180
    ? { lat: Number(l.lat), lon: Number(l.lon) } : null;
}

router.get('/data', (req, res) => ok(res));

// ---- Zaxira nusxa ----
// Joriy bazani yuklab olish (panel: "Zaxira nusxani yuklab olish")
router.get('/backup', (req, res) => {
  store.flush();
  const d = new Date();
  const name = `olotcity-db-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  res.set('Content-Disposition', `attachment; filename="${name}"`);
  res.type('application/json').send(JSON.stringify(store.db, null, 2));
});

// ---- Restoranlar ----
router.post('/restaurants', (req, res) => {
  const name = str(req.body.name, 60);
  if (!name) return bad(res, 'Nomini yozing');
  store.db.restaurants.push({ id: store.nextId('restaurant'), name, chatId: null, inviteCode: randomCode(6), menu: [], loc: validLoc(req.body.loc), createdAt: new Date().toISOString() });
  store.save();
  ok(res);
});

function getR(req, res) {
  const r = store.restaurant(Number(req.params.id));
  if (!r || r.disabled) { bad(res, 'Restoran topilmadi'); return null; }
  return r;
}

router.post('/restaurants/:id', (req, res) => {
  const r = getR(req, res); if (!r) return;
  if (req.body.name !== undefined) r.name = str(req.body.name, 60) || r.name;
  if (req.body.loc !== undefined) r.loc = validLoc(req.body.loc);
  store.save();
  ok(res);
});

router.post('/restaurants/:id/code', (req, res) => {
  const r = getR(req, res); if (!r) return;
  r.inviteCode = randomCode(6);
  store.save();
  ok(res);
});

router.post('/restaurants/:id/delete', (req, res) => {
  const r = getR(req, res); if (!r) return;
  r.disabled = true;
  store.save();
  ok(res);
});

router.post('/restaurants/:id/menu', (req, res) => {
  const r = getR(req, res); if (!r) return;
  const name = str(req.body.name, 40);
  const price = Math.round(Number(req.body.price));
  if (!name || !(price > 0)) return bad(res, 'Taom nomi va narxini yozing');
  r.menu.push({ id: store.nextId('dish'), name, price });
  store.save();
  ok(res);
});

router.post('/restaurants/:id/menu/:dish/delete', (req, res) => {
  const r = getR(req, res); if (!r) return;
  r.menu = r.menu.filter((m) => m.id !== Number(req.params.dish));
  store.save();
  ok(res);
});

// ---- Haydovchilar ----
function newDriverCode() {
  let c;
  do c = randomCode(6, true); while (store.db.drivers.some((d) => d.code === c));
  return c;
}

router.post('/drivers', (req, res) => {
  const name = str(req.body.name, 60);
  if (!name) return bad(res, 'Ismini yozing');
  store.db.drivers.push({ id: store.nextId('driver'), name, phone: str(req.body.phone, 20), code: newDriverCode(), tokens: [], online: false, busy: false, createdAt: new Date().toISOString() });
  store.save();
  ok(res);
});

function getD(req, res) {
  const d = store.driver(Number(req.params.id));
  if (!d || d.disabled) { bad(res, 'Haydovchi topilmadi'); return null; }
  return d;
}

// Yangi kod: eski kirishlar bekor bo'ladi
router.post('/drivers/:id/code', (req, res) => {
  const d = getD(req, res); if (!d) return;
  d.code = newDriverCode();
  d.tokens = [];
  d.online = false;
  store.save();
  ok(res);
});

router.post('/drivers/:id/delete', (req, res) => {
  const d = getD(req, res); if (!d) return;
  if (d.busy) return bad(res, 'Haydovchida faol zakaz bor');
  d.disabled = true;
  d.tokens = [];
  d.online = false;
  store.save();
  ok(res);
});

// ---- Zakazlar ----
router.post('/quote', (req, res) => {
  const r = store.restaurant(Number(req.body.restaurantId));
  res.json(calcFee(r && r.loc, validLoc(req.body.loc)));
});

// Telefon orqali kelgan zakaz
router.post('/orders', async (req, res) => {
  const b = req.body || {};
  const r = store.restaurant(Number(b.restaurantId));
  if (!r || r.disabled) return bad(res, 'Restoranni tanlang');
  const digits = str(b.phone, 20).replace(/\D/g, '');
  if (digits.length < 9) return bad(res, 'Telefon raqam noto\'g\'ri');
  const phone = digits.length === 9 ? `+998${digits}` : `+${digits}`;
  const address = str(b.address, 200);
  if (!address) return bad(res, 'Manzilni yozing');
  const cart = b.cart && typeof b.cart === 'object' ? b.cart : {};
  let foodTotal = 0;
  const parts = [];
  for (const m of r.menu) {
    const q = Math.min(50, Math.max(0, Math.round(Number(cart[m.id]) || 0)));
    if (!q) continue;
    foodTotal += q * m.price;
    parts.push(`${q}× ${m.name}`);
  }
  const extra = str(b.itemsText, 200);
  if (extra) parts.push(extra);
  if (!parts.length) return bad(res, 'Buyurtmani tanlang yoki yozing');
  const loc = validLoc(b.loc);
  const auto = calcFee(r.loc, loc);
  const fee = Math.round(Number(b.fee)) > 0 ? Math.round(Number(b.fee)) : auto.fee;
  const order = await createOrder({
    source: 'telefon', phone, address, location: loc, restaurantId: r.id,
    items: parts.join(', '), foodTotal: foodTotal + Math.max(0, Math.round(Number(b.extraTotal) || 0)), fee, distanceKm: auto.km, payMethod: 'cash',
  });
  res.json({ ...snapshot(), createdId: order.id });
});

function getO(req, res) {
  const o = store.order(Number(req.params.id));
  if (!o) { bad(res, 'Zakaz topilmadi'); return null; }
  return o;
}

router.post('/orders/:id/cancel', async (req, res) => {
  const o = getO(req, res); if (!o) return;
  if (!ACTIVE.includes(o.status)) return bad(res, 'Bu zakaz allaqachon yopilgan');
  await cancelOrder(o, str(req.body.reason, 100) || 'admin bekor qildi');
  await notifyAdmins(`🚫 Zakaz #${o.id} paneldan bekor qilindi.${o.paid ? ' ⚠️ Mijoz onlayn to\'lagan — pulni qaytarish kerak!' : ''}`);
  ok(res);
});

router.post('/orders/:id/redispatch', async (req, res) => {
  const o = getO(req, res); if (!o) return;
  if (o.driverId || o.status !== 'tasdiqlandi') return bad(res, 'Bu zakazga haydovchi kerak emas');
  await dispatch.retry(o);
  ok(res);
});

module.exports = router;
module.exports.snapshot = snapshot;
module.exports.esc = esc;
