// Haydovchi ilovasi: Android (Capacitor) va brauzerda bir xil ishlaydi

// Kutilmagan xato bo'lsa — oq ekran o'rniga xabar ko'rsatamiz
window.addEventListener('error', (e) => {
  const f = document.getElementById('fatal');
  if (f) { f.hidden = false; f.textContent = 'Xato: ' + (e.message || e) + '\nIlovani qayta oching. Takrorlansa, shu yozuvni adminga yuboring.'; }
});

(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const som = (n) => Number(n || 0).toLocaleString('ru-RU').replace(/\s/g, ' ') + " so'm";
  const navUrl = (l) => `https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lon}&travelmode=driving`;

  const Cap = window.Capacitor;
  const native = Boolean(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  // Plaginlar capacitor.js (registerPlugin) orqali ulanadi; ulanmasa — oddiy brauzer GPS
  function plugin(name) {
    try {
      const reg = (window.capacitorExports && window.capacitorExports.registerPlugin) || (Cap && Cap.registerPlugin);
      return reg ? reg(name) : null;
    } catch (e) {
      console.error('Plagin ulanmadi:', name, e);
      return null;
    }
  }
  const BgGeo = native ? plugin('BackgroundGeolocation') : null;
  const Notif = native ? plugin('LocalNotifications') : null;

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
  };

  let server = store.get('server') || (!native && /^https?:/.test(location.protocol) ? location.origin : '');
  let token = store.get('token');
  let st = null; // serverdan kelgan holat
  let pollTimer = null;
  let lastPoll = 0;
  let lastLocSent = 0;
  let watcherId = null;
  let geoWatch = null;
  let gpsErr = '';
  let seenOffer = null;
  let eta = 30;
  let busy = false;

  function toast(t) {
    const e = $('toast');
    e.textContent = t;
    e.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (e.hidden = true), 3200);
  }

  async function api(path, body) {
    const res = await fetch(server + '/api/driver' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/login') { logout(true); throw new Error('Qaytadan kiring'); }
    if (j.state) { st = j.state; render(); }
    if (!res.ok) throw new Error(j.error || 'Xato');
    return j;
  }

  // ---- Kirish ----
  function showLogin() {
    $('main').hidden = true;
    $('login').hidden = false;
    $('srv').value = server;
  }

  $('lform').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('lerr').textContent = '';
    server = $('srv').value.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(server)) server = 'https://' + server;
    try {
      const j = await api('/login', { code: $('code').value.trim() });
      token = j.token;
      store.set('server', server);
      store.set('token', token);
      $('code').value = '';
      start();
    } catch (err) {
      $('lerr').textContent = err.message === 'Failed to fetch' ? 'Serverga ulanib bo\'lmadi. Manzilni tekshiring.' : err.message;
    }
  });

  async function logout(silent) {
    if (!silent) {
      try { await api('/logout', {}); } catch {}
    }
    stopGps();
    clearInterval(pollTimer);
    token = null;
    store.set('token', null);
    showLogin();
  }

  // ---- Holatni olish ----
  async function poll() {
    if (!token) return;
    lastPoll = Date.now();
    try {
      st = await api('/state');
      $('conn').textContent = '';
      render();
    } catch (e) {
      $('conn').textContent = '⚠️ Server bilan aloqa yo\'q';
    }
  }

  function schedule() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      const every = st && st.driver.online ? 4000 : 15000;
      if (Date.now() - lastPoll >= every - 200) poll();
    }, 1000);
  }

  // ---- GPS ----
  async function sendLoc(lat, lon, acc) {
    if (!token || !st || !st.driver.online) return;
    const now = Date.now();
    if (now - lastLocSent < 8000) return;
    lastLocSent = now;
    try { await api('/location', { lat, lon, accuracy: acc }); } catch {}
    // Fonda ham yangi takliflarni tekshiramiz
    if (now - lastPoll > 4000) poll();
  }

  async function startGps() {
    gpsErr = '';
    if (BgGeo) {
      if (watcherId) return;
      try {
        if (Notif) await Notif.requestPermissions().catch(() => {});
        watcherId = await BgGeo.addWatcher(
          {
            backgroundTitle: 'Smenadasiz',
            backgroundMessage: 'Joylashuvingiz zakazlar uchun yuborilmoqda',
            requestPermissions: true,
            stale: false,
            distanceFilter: 20,
          },
          (loc, err) => {
            if (err) {
              gpsErr = err.code === 'NOT_AUTHORIZED' ? 'Joylashuvga ruxsat berilmadi — sozlamalardan yoqing' : 'GPS xatosi';
              if (err.code === 'NOT_AUTHORIZED') BgGeo.openSettings().catch(() => {});
              render();
              return;
            }
            sendLoc(loc.latitude, loc.longitude, loc.accuracy);
          },
        );
      } catch (e) {
        gpsErr = 'GPS ishga tushmadi';
      }
    } else if (navigator.geolocation) {
      if (geoWatch !== null) return;
      geoWatch = navigator.geolocation.watchPosition(
        (p) => { gpsErr = ''; sendLoc(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },
        (e) => { gpsErr = e.code === 1 ? 'Joylashuvga ruxsat berilmadi' : 'GPS signal yo\'q'; render(); },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 },
      );
    } else {
      gpsErr = 'Bu qurilma joylashuvni bermaydi';
    }
    render();
  }

  function stopGps() {
    if (BgGeo && watcherId) { BgGeo.removeWatcher({ id: watcherId }).catch(() => {}); watcherId = null; }
    if (geoWatch !== null) { navigator.geolocation.clearWatch(geoWatch); geoWatch = null; }
  }

  // ---- Yangi taklif signali ----
  function alertOffer(o) {
    try { navigator.vibrate && navigator.vibrate([400, 200, 400, 200, 400]); } catch {}
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach((t) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = 880;
        g.gain.setValueAtTime(0.25, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
        osc.connect(g).connect(ctx.destination);
        osc.start(ctx.currentTime + t);
        osc.stop(ctx.currentTime + t + 0.3);
      });
    } catch {}
    if (Notif && document.hidden) {
      Notif.schedule({
        notifications: [{ id: o.id, title: '🆕 Yangi zakaz!', body: `${o.restaurant ? o.restaurant.name : ''} · ${som(o.fee)} yo'l haqi`}],
      }).catch(() => {});
    }
  }

  // ---- Amallar ----
  async function act(path, body, okText) {
    if (busy) return;
    busy = true;
    render();
    try {
      st = await api(path, body);
      if (okText) toast(okText);
    } catch (e) {
      toast(e.message);
    } finally {
      busy = false;
      render();
    }
  }

  function sheet(html) {
    $('sbox').innerHTML = html;
    $('sheet').hidden = false;
  }
  function closeSheet() { $('sheet').hidden = true; }
  $('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    const id = Number(b.dataset.id);
    if (a === 'online') {
      const on = !st.driver.online;
      if (on) startGps(); else stopGps();
      act('/online', { online: on }, on ? 'Smenaga chiqdingiz' : 'Smena tugadi');
    }
    if (a === 'accept') act('/accept', { orderId: id }, 'Zakaz sizniki! Restoranga boring');
    if (a === 'decline') act('/decline', { orderId: id });
    if (a === 'eta') { eta = Number(b.dataset.m); render(); }
    if (a === 'pickup') act('/pickup', { orderId: id, minutes: eta }, 'Mijozga xabar yuborildi');
    if (a === 'deliver') {
      const o = st.active;
      sheet(`<b style="font-size:18px">Zakaz #${o.id} ni yetkazdingizmi?</b>
        <div class="collect ${o.paid ? 'paid' : ''}">${o.paid ? '✅ To\'langan — pul olmang' : `💵 Mijozdan ${som(o.total)} oling`}</div>
        <button class="btn ok big" data-a="deliver-yes" data-id="${o.id}">🏁 Ha, yetkazdim</button>
        <button class="btn sec" data-a="close">Yo'q</button>`);
    }
    if (a === 'deliver-yes') { closeSheet(); act('/delivered', { orderId: id }, 'Rahmat! Zakaz yopildi'); }
    if (a === 'close') closeSheet();
    if (a === 'logout') { closeSheet(); logout(); }
  });

  $('menu').addEventListener('click', () => {
    sheet(`<b style="font-size:18px">${esc(st ? st.driver.name : '')}</b>
      <div class="mut small">Server: ${esc(server)}</div>
      <button class="btn sec" data-a="close">Yopish</button>
      <button class="btn bad" data-a="logout">Chiqish</button>`);
  });

  // ---- Ekran ----
  function orderInfo(o, full) {
    return `<div class="kv">
      <span>🍽</span><div><b>${esc(o.restaurant ? o.restaurant.name : '-')}</b>${o.kmToRestaurant != null ? ` · ${o.kmToRestaurant} km` : ''}${o.ready ? ' · <span class="pill ok">🍱 tayyor</span>' : ''}</div>
      <span>📍</span><div>${esc(o.address)}${o.distanceKm ? ` <span class="mut">(${o.distanceKm} km yo'l)</span>` : ''}</div>
      <span>📝</span><div>${esc(o.items)}</div>
      ${full && o.phone ? `<span>👤</span><div>${esc(o.customerName || 'Mijoz')} · <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a></div>` : ''}
      <span>💳</span><div>${o.paid ? '<span class="pill ok">To\'langan</span>' : `<span class="pill warn">Naqd: ${som(o.total)}</span>`}</div>
    </div>`;
  }

  function render() {
    if (!st) return;
    const d = st.driver;
    $('dname').textContent = d.name;

    // Smena
    const locAgo = d.locAt ? Math.round((Date.now() - d.locAt) / 1000) : null;
    const gps = !d.online ? '' : gpsErr ? `⚠️ ${gpsErr}` : locAgo == null ? '📡 GPS qidirilmoqda…' : `📡 GPS ✓ ${locAgo < 60 ? `${locAgo} s` : `${Math.round(locAgo / 60)} daq`} oldin`;
    $('shift').className = 'card shift' + (d.online ? ' on' : '');
    $('shift').innerHTML = `<div class="st"><span class="dot"></span><div><b>${d.online ? (d.busy ? 'Zakazdasiz' : 'Smenadasiz — zakaz kutilmoqda') : 'Smenada emassiz'}</b><span class="mut small">${d.online ? gps : 'Zakaz olish uchun ishga chiqing'}</span></div></div>
      ${d.busy ? '' : `<button class="btn ${d.online ? 'sec' : 'ok big'}" data-a="online" ${busy ? 'disabled' : ''}>${d.online ? '🔴 Ishni tugatish' : '🟢 Ishga chiqish'}</button>`}`;

    // Taklif
    const o = st.offer;
    if (o && seenOffer !== o.id) { seenOffer = o.id; alertOffer(o); }
    if (!o) seenOffer = null;
    $('offer').innerHTML = o ? `<div class="card offer">
        <h2>🆕 Yangi zakaz!</h2>
        <div class="row" style="align-items:baseline"><div><span class="mut small">Yo'l haqi</span><div class="big-num">${som(o.fee)}</div></div><div style="text-align:right"><span class="mut small">Restorangacha</span><div class="big-num">${o.km != null ? o.km + ' km' : '—'}</div></div></div>
        <div class="timer"><i id="tbar"></i></div>
        ${orderInfo(o, false)}
        <div class="row"><button class="btn sec" data-a="decline" data-id="${o.id}" ${busy ? 'disabled' : ''}>Ololmayman</button><button class="btn ok big" data-a="accept" data-id="${o.id}" ${busy ? 'disabled' : ''}>✅ Qabul qilish</button></div>
      </div>` : '';
    tick();

    // Faol zakaz
    const a = st.active;
    if (a) {
      const picked = a.status === 'yolda';
      $('active').innerHTML = `<div class="card">
        <div class="row" style="align-items:center"><b style="font-size:19px">Zakaz #${a.id}</b><span class="pill" style="flex:none">${esc(a.statusText)}</span></div>
        <div class="step ${picked ? 'done' : ''}"><h3><i>${picked ? '✓' : '1'}</i>Restorandan olish</h3>
          <div><b>${esc(a.restaurant ? a.restaurant.name : '')}</b> ${a.ready ? '<span class="pill ok">🍱 tayyor</span>' : '<span class="pill">tayyorlanmoqda…</span>'}</div>
          <div class="mut">📝 ${esc(a.items)}</div>
          ${!picked ? `${a.restaurant && a.restaurant.loc ? `<a class="btn sec" href="${navUrl(a.restaurant.loc)}" target="_blank" rel="noopener">🧭 Restoranga yo'l</a>` : ''}
          <div class="mut small">Mijozga yetib borish taxminan:</div>
          <div class="chips">${[15, 20, 30, 45].map((m) => `<button class="${m === eta ? 'on' : ''}" data-a="eta" data-m="${m}">${m} daq</button>`).join('')}</div>
          <button class="btn big" data-a="pickup" data-id="${a.id}" ${busy ? 'disabled' : ''}>📦 Oldim, yo'lga chiqdim</button>` : ''}
        </div>
        <div class="step"><h3><i>2</i>Mijozga yetkazish</h3>
          <div class="kv">
            <span>📍</span><div>${esc(a.address)}${a.distanceKm ? ` <span class="mut">(${a.distanceKm} km)</span>` : ''}</div>
            ${a.phone ? `<span>👤</span><div>${esc(a.customerName || 'Mijoz')} · <a href="tel:${esc(a.phone)}">${esc(a.phone)}</a></div>` : ''}
          </div>
          ${picked ? `<div class="row">${a.customerLoc ? `<a class="btn sec" href="${navUrl(a.customerLoc)}" target="_blank" rel="noopener">🧭 Yo'l</a>` : ''}${a.phone ? `<a class="btn sec" href="tel:${esc(a.phone)}">📞 Qo'ng'iroq</a>` : ''}</div>
          <div class="collect ${a.paid ? 'paid' : ''}">${a.paid ? '✅ To\'langan — pul olmang' : `💵 Mijozdan ${som(a.total)} oling`}</div>
          <button class="btn ok big" data-a="deliver" data-id="${a.id}" ${busy ? 'disabled' : ''}>🏁 Yetkazdim</button>` : '<div class="mut small">Avval restorandan oling</div>'}
        </div>
      </div>`;
    } else $('active').innerHTML = '';

    // Hammaga ochiq zakazlar
    $('open').innerHTML = !a && st.open.length ? `<h3 style="margin:6px 4px 10px">📢 Ochiq zakazlar</h3>${st.open.map((x) => `<div class="card">
        <div class="row" style="align-items:baseline"><b style="font-size:18px">${som(x.fee)}</b><span class="mut" style="text-align:right">#${x.id}</span></div>
        ${orderInfo(x, false)}
        <button class="btn ok" data-a="accept" data-id="${x.id}" ${busy ? 'disabled' : ''}>✅ Olaman</button></div>`).join('')}` : '';

    // Bugun
    const t = st.today;
    $('today').innerHTML = `<div><b>${t.count}</b><small>bugun zakaz</small></div><div><b>${som(t.earnings)}</b><small>yo'l haqi</small></div><div><b>${som(t.cash)}</b><small>qo'lda naqd</small></div>`;
    $('gpsnote').textContent = native ? 'Ilova yopilsa ham smenada joylashuv yuborilib turadi.' : 'Brauzer versiyasi: ekran o\'chsa joylashuv to\'xtaydi. To\'liq ishlash uchun Android ilovadan foydalaning.';
  }

  // Taklif taymeri
  function tick() {
    const o = st && st.offer;
    const bar = $('tbar');
    if (!o || !bar) return;
    const skew = st.serverTime - Date.now();
    const left = Math.max(0, o.expiresAt - (Date.now() + skew));
    const total = o.totalMs || 60000;
    bar.style.width = Math.min(100, (left / total) * 100) + '%';
  }
  setInterval(tick, 1000);

  // Ilova qayta ochilganda darhol yangilash
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  function start() {
    $('login').hidden = true;
    $('main').hidden = false;
    poll().then(() => { if (st && st.driver.online) startGps(); });
    schedule();
  }

  if (server && token) start(); else showLogin();
})();
