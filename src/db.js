// MVP uchun oddiy JSON-fayl ombori (data/db.json).
// Keyinchalik PostgreSQL yoki SQLite'ga almashtirish mumkin — faqat shu fayl o'zgaradi.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'db.json');

const empty = () => ({
  lastId: { order: 0, restaurant: 0, driver: 0 },
  orders: [],
  restaurants: [],
  drivers: [],
  invites: [],
});

let db;
try {
  db = { ...empty(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
} catch {
  db = empty();
}

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

function nextId(kind) {
  db.lastId[kind] = (db.lastId[kind] || 0) + 1;
  return db.lastId[kind];
}

module.exports = {
  db,
  save,
  nextId,
  order: (id) => db.orders.find((o) => o.id === id),
  restaurant: (id) => db.restaurants.find((r) => r.id === id),
  restaurantByUser: (userId) => db.restaurants.find((r) => r.userId === userId),
  driver: (id) => db.drivers.find((d) => d.id === id),
  driverByUser: (userId) => db.drivers.find((d) => d.userId === userId),
};
