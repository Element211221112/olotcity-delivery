// MVP uchun oddiy JSON-fayl ombori (data/db.json).
// Keyinchalik PostgreSQL'ga almashtirish mumkin — faqat shu fayl o'zgaradi.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'db.json');

const empty = () => ({
  lastId: { order: 0, restaurant: 0, driver: 0, dish: 0, customer: 0 },
  orders: [],
  restaurants: [],
  drivers: [],
  customers: [],
});

let db;
try {
  db = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch {
  db = empty();
}

// Eski versiyadan qolgan ma'lumotlarni moslashtirish
for (const d of db.drivers) d.tokens = d.tokens || [];
for (const r of db.restaurants) r.menu = r.menu || [];

let timer = null;
function save() {
  // Ko'p yozuvni bitta diskka yozishga birlashtiramiz
  if (timer) return;
  timer = setTimeout(flush, 50);
}
function flush() {
  clearTimeout(timer);
  timer = null;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}
process.on('exit', () => timer && flush());

function nextId(kind) {
  db.lastId[kind] = (db.lastId[kind] || 0) + 1;
  return db.lastId[kind];
}

module.exports = {
  db,
  save,
  flush,
  nextId,
  order: (id) => db.orders.find((o) => o.id === id),
  restaurant: (id) => db.restaurants.find((r) => r.id === id),
  restaurantByChat: (chatId) => db.restaurants.find((r) => r.chatId === chatId),
  driver: (id) => db.drivers.find((d) => d.id === id),
  driverByToken: (token) => token && db.drivers.find((d) => !d.disabled && d.tokens.includes(token)),
  customer: (id) => db.customers.find((c) => c.id === id),
  customerByUser: (userId) => db.customers.find((c) => c.userId === userId),
};
