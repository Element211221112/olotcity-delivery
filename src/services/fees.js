// Yo'l haqini masofaga qarab avtomatik hisoblash
const { fee } = require('../config');
const { distanceKm } = require('../utils');

// rLoc: restoran {lat, lon}; cLoc: mijoz {lat, lon}
function calcFee(rLoc, cLoc) {
  if (!rLoc || !cLoc) return { fee: fee.fallback, km: null };
  const km = distanceKm(rLoc, cLoc) * fee.roadFactor;
  const raw = fee.base + km * fee.perKm;
  const rounded = Math.ceil(raw / 1000) * 1000;
  return { fee: Math.max(fee.min, rounded), km: Math.round(km * 10) / 10 };
}

module.exports = { calcFee };
