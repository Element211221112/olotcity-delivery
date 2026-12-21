// Web server: admin panel (/), haydovchi ilovasining brauzer versiyasi (/driver), API (/api)
const path = require('path');
const express = require('express');
const config = require('../config');

function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback'); // Cloudflare tunnel localhost orqali keladi
  app.use(express.json({ limit: '50kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });

  app.use('/api/driver', require('./driverApi'));
  if (config.panelPassword) {
    app.use('/api', require('./adminApi'));
    app.get('/', (req, res) => {
      res.set('X-Frame-Options', 'DENY');
      res.sendFile(path.join(__dirname, '..', 'panel', 'index.html'));
    });
  } else {
    console.log('⚠️ Admin panel o\'chiq: .env da PANEL_PASSWORD yozilmagan.');
    app.get('/', (req, res) => res.send('Admin panel o\'chiq: .env da PANEL_PASSWORD yozing.'));
  }
  // Haydovchi ilovasi brauzerda ham ochiladi (sinov uchun yoki Android'siz)
  app.use('/driver', express.static(path.join(__dirname, '..', '..', 'driver-app', 'www')));

  app.use((err, req, res, next) => {
    console.error('Server xatosi:', err.message);
    res.status(err.status || 500).json({ error: err.status === 400 ? 'Noto\'g\'ri so\'rov' : 'Server xatosi' });
  });

  return app.listen(config.port, config.host, () => {
    console.log(`Web server: http://localhost:${config.port}  (panel: /, haydovchi: /driver)`);
    if (config.publicUrl) console.log(`Tashqi manzil: ${config.publicUrl}`);
  });
}

module.exports = { startServer };
