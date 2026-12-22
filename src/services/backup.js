// Kundalik zaxira nusxa: data/backups/db-YYYY-MM-DD.json (oxirgi 14 kun saqlanadi)
const fs = require('fs');
const path = require('path');
const store = require('../db');

const DATA = path.join(__dirname, '..', '..', 'data');
const DIR = path.join(DATA, 'backups');
const KEEP = Number(process.env.BACKUP_KEEP_DAYS) || 14;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function backupNow() {
  try {
    store.flush(); // xotiradagi o'zgarishlarni avval diskka yozamiz
    const src = path.join(DATA, 'db.json');
    if (!fs.existsSync(src)) return null;
    fs.mkdirSync(DIR, { recursive: true });
    const file = path.join(DIR, `db-${today()}.json`);
    fs.copyFileSync(src, file);
    const old = fs.readdirSync(DIR).filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().slice(KEEP);
    for (const f of old) fs.unlinkSync(path.join(DIR, f));
    return file;
  } catch (e) {
    console.error('Zaxira nusxa olinmadi:', e.message);
    return null;
  }
}

function listBackups() {
  try {
    return fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().reverse()
      .map((f) => ({ name: f, size: fs.statSync(path.join(DIR, f)).size }));
  } catch {
    return [];
  }
}

// Ishga tushganda bir marta, keyin har soatda tekshiradi: bugungi nusxa yo'q bo'lsa — oladi
function startBackups() {
  const tick = () => {
    if (!fs.existsSync(path.join(DIR, `db-${today()}.json`))) {
      const f = backupNow();
      if (f) console.log('Zaxira nusxa:', path.basename(f));
    }
  };
  tick();
  setInterval(tick, 60 * 60 * 1000).unref();
}

module.exports = { backupNow, listBackups, startBackups, DIR };
