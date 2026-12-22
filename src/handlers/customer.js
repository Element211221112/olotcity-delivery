// Mijoz: ro'yxatdan o'tish va bot orqali buyurtma berish
const { InlineKeyboard } = require('grammy');
const store = require('../db');
const { esc, money, STATUS, orderTotal } = require('../utils');
const { BTN, ALL_BUTTONS, guestMenu, customerMenu, contactMenu, locationMenu, cancelMenu } = require('../keyboards');
const { roleOf } = require('./common');
const { onlineEnabled, sendInvoice } = require('../services/payments');
const { calcFee } = require('../services/fees');
const { createOrder, cancelOrder } = require('../services/orders');

// userId -> { step, data }
const state = new Map();

function normalizePhone(text) {
  const digits = String(text).replace(/[^\d]/g, '');
  if (digits.length < 9) return null;
  return digits.length === 9 ? `+998${digits}` : `+${digits}`;
}

const openRestaurants = () => store.db.restaurants.filter((r) => !r.disabled && r.chatId && (r.menu || []).length);

function cartSummary(r, cart) {
  let total = 0;
  const lines = [];
  for (const d of r.menu || []) {
    const q = cart[d.id];
    if (!q) continue;
    total += q * d.price;
    lines.push(`${q}× ${d.name} — ${money(q * d.price)}`);
  }
  return { lines, total };
}

function pickerView(r, cart) {
  const { lines, total } = cartSummary(r, cart);
  const text = lines.length
    ? `🍽 <b>${esc(r.name)}</b>\n\n🛒 Savat:\n${esc(lines.join('\n'))}\n\n<b>Taomlar: ${money(total)}</b>\n\nYana qo'shish uchun bosing:`
    : `🍽 <b>${esc(r.name)}</b>\n\nTaomlarni tanlang (har bosish +1 dona):`;
  const kb = new InlineKeyboard();
  (r.menu || []).filter((d) => !d.hidden).forEach((d, i) => {
    const q = cart[d.id] ? ` (${cart[d.id]})` : '';
    kb.text(`${d.name} · ${money(d.price)}${q}`, `c:dish:${d.id}`);
    if (i % 2 === 1) kb.row();
  });
  kb.row().text('🧹 Tozalash', 'c:clear').text('⬅️ Restoranlar', 'c:back').row();
  if (lines.length) kb.text('✅ Davom etish', 'c:done');
  return { text, kb };
}

function restaurantsKeyboard() {
  const kb = new InlineKeyboard();
  openRestaurants().forEach((r, i) => {
    kb.text(r.name, `c:rest:${r.id}`);
    if (i % 2 === 1) kb.row();
  });
  return kb;
}

const short = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
const ADDR_LABELS = { uy: '🏠 Uy', ish: '🏢 Ish', boshqa: '📍 Boshqa' };

// Buyurtmani takrorlab bo'ladimi: savat bor va restoran hozir ishlayapti
function repeatable(o) {
  const r = o && o.cart && store.restaurant(o.restaurantId);
  return Boolean(r && openRestaurants().includes(r) && Object.keys(o.cart).some((id) => r.menu.some((m) => m.id === Number(id))));
}
function lastRepeatable(c) {
  if (!c) return null;
  const mine = store.db.orders.filter((o) => o.customerId === c.id && o.status !== 'tolov_kutilmoqda');
  for (let i = mine.length - 1; i >= 0; i--) if (repeatable(mine[i])) return mine[i];
  return null;
}

// Manzil so'rash: saqlangan manzillar (bir bosishda) + joylashuv yoki matn
async function askAddress(ctx, c) {
  const saved = (c && c.addresses) || [];
  if (saved.length) {
    const kb = new InlineKeyboard();
    saved.forEach((a, i) => kb.text(`${ADDR_LABELS[a.label] || a.label}: ${short(a.address.split('\n')[0], 24)}`, `c:addr:${i}`).row());
    await ctx.reply('📍 Qayerga yetkazamiz? Saqlangan manzil:', { reply_markup: kb });
  }
  return ctx.reply(
    saved.length
      ? 'Yoki yangi manzil: joylashuvni yuboring yoki yozing 👇'
      : '📍 Joylashuvingizni yuboring — yo\'l haqi aniq hisoblanadi va haydovchi sizni oson topadi.\n\nYoki manzilni yozing (qishloq, ko\'cha, mo\'ljal):',
    { reply_markup: locationMenu },
  );
}

function offerSave(ctx, c, order) {
  if (!order.address) return;
  const kb = new InlineKeyboard()
    .text(ADDR_LABELS.uy, `c:sv:${order.id}:uy`).text(ADDR_LABELS.ish, `c:sv:${order.id}:ish`).row()
    .text(ADDR_LABELS.boshqa, `c:sv:${order.id}:boshqa`).text('Kerak emas', `c:sv:${order.id}:no`);
  return ctx.reply('💾 Bu manzilni saqlaysizmi? Keyingi safar bir bosishda tanlaysiz.', { reply_markup: kb }).catch(() => {});
}

module.exports = (bot) => {
  const priv = bot.chatType('private');

  // ---- Takroriy buyurtma ----
  bot.callbackQuery(/^c:rep:(\d+)$/, async (ctx) => {
    const c = store.customerByUser(ctx.from.id);
    const o = store.order(Number(ctx.match[1]));
    if (!c || !o || o.customerId !== c.id) return ctx.answerCallbackQuery('Topilmadi.');
    if (!repeatable(o)) return ctx.answerCallbackQuery('Bu restoran yoki taomlar hozir mavjud emas.');
    const r = store.restaurant(o.restaurantId);
    const cart = {};
    let missing = 0;
    for (const [id, q] of Object.entries(o.cart)) {
      if (r.menu.some((m) => m.id === Number(id))) cart[id] = q;
      else missing++;
    }
    const { lines, total } = cartSummary(r, cart);
    const data = { restaurantId: r.id, cart, items: lines.map((l) => l.split(' — ')[0]).join(', '), foodTotal: total, repeatOf: o.id };
    state.set(ctx.from.id, { step: 'address', data });
    await ctx.answerCallbackQuery();
    await ctx.reply(`🔁 ${esc(r.name)}\n🛒 ${esc(lines.join('\n'))}\nTaomlar: ${money(total)} (bugungi narxlarda)${missing ? '\n⚠️ Ba\'zi taomlar endi menyuda yo\'q — olib tashlandi.' : ''}`, { parse_mode: 'HTML' });
    return askAddress(ctx, c);
  });

  // ---- Saqlangan manzilni tanlash ----
  bot.callbackQuery(/^c:addr:(\d+)$/, async (ctx) => {
    const c = store.customerByUser(ctx.from.id);
    const st = state.get(ctx.from.id);
    const a = c && (c.addresses || [])[Number(ctx.match[1])];
    if (!st || st.step !== 'address' || !a) return ctx.answerCallbackQuery('Bu tanlov eskirgan.');
    st.data.address = a.address;
    st.data.location = a.location || null;
    st.data.savedAddr = true;
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(`📍 ${ADDR_LABELS[a.label] || a.label}: ${esc(a.address)}`, { parse_mode: 'HTML' });
    return askConfirm(ctx, st);
  });

  // ---- Manzilni saqlash ----
  bot.callbackQuery(/^c:sv:(\d+):(uy|ish|boshqa|no)$/, async (ctx) => {
    const c = store.customerByUser(ctx.from.id);
    const o = store.order(Number(ctx.match[1]));
    if (!c || !o || o.customerId !== c.id) return ctx.answerCallbackQuery('Topilmadi.');
    const label = ctx.match[2];
    await ctx.answerCallbackQuery();
    if (label === 'no') return ctx.editMessageText('Yaxshi, saqlanmadi.');
    c.addresses = (c.addresses || []).filter((a) => a.label !== label || label === 'boshqa');
    c.addresses.unshift({ label, address: o.address, location: o.location || null });
    c.addresses = c.addresses.slice(0, 5);
    store.save();
    return ctx.editMessageText(`✅ Saqlandi: ${ADDR_LABELS[label]} — ${esc(o.address.split('\n')[0])}`, { parse_mode: 'HTML' });
  });

  // ---- Ro'yxatdan o'tish ----
  priv.hears(BTN.I_AM_CUSTOMER, (ctx) => {
    if (roleOf(ctx.from.id) !== 'mehmon') return ctx.reply('Siz allaqachon ro\'yxatdasiz.');
    state.set(ctx.from.id, { step: 'reg_name', data: {} });
    return ctx.reply('Ismingizni yozing:', { reply_markup: cancelMenu });
  });

  priv.on('message:contact', async (ctx, next) => {
    const st = state.get(ctx.from.id);
    if (!st || st.step !== 'reg_phone') return next();
    if (ctx.message.contact.user_id && ctx.message.contact.user_id !== ctx.from.id) {
      return ctx.reply('Iltimos, o\'zingizning raqamingizni yuboring.');
    }
    return finishRegistration(ctx, st, normalizePhone(ctx.message.contact.phone_number));
  });

  async function finishRegistration(ctx, st, phone) {
    if (!phone) return ctx.reply('Raqam noto\'g\'ri. Tugmani bosing yoki raqamni yozing:');
    state.delete(ctx.from.id);
    const c = {
      id: store.nextId('customer'),
      userId: ctx.from.id,
      chatId: ctx.chat.id,
      name: st.data.name,
      phone,
      createdAt: new Date().toISOString(),
    };
    store.db.customers.push(c);
    store.save();
    return ctx.reply(`✅ Ro'yxatdan o'tdingiz, ${c.name}!\n\nBuyurtma berish uchun "${BTN.ORDER}" tugmasini bosing.`, {
      reply_markup: customerMenu,
    });
  }

  // ---- Buyurtma berish ----
  priv.hears(BTN.ORDER, (ctx) => {
    if (!store.customerByUser(ctx.from.id)) return ctx.reply('Avval ro\'yxatdan o\'ting.', { reply_markup: guestMenu });
    if (!openRestaurants().length) return ctx.reply('Hozircha buyurtma qabul qiladigan restoran yo\'q.');
    state.set(ctx.from.id, { step: 'pick', data: { cart: {} } });
    const c = store.customerByUser(ctx.from.id);
    const last = lastRepeatable(c);
    const kb = new InlineKeyboard();
    if (last) kb.text(`🔁 Takrorlash: ${short(last.items, 38)}`, `c:rep:${last.id}`).row();
    openRestaurants().forEach((r, i) => {
      kb.text(r.name, `c:rest:${r.id}`);
      if (i % 2 === 1) kb.row();
    });
    return ctx.reply(last ? '🔁 Oxirgi buyurtmani takrorlang yoki restoranni tanlang:' : '🍽 Restoranni tanlang:', { reply_markup: kb });
  });

  priv.hears(BTN.MY_ORDERS, (ctx) => {
    const c = store.customerByUser(ctx.from.id);
    if (!c) return;
    const mine = store.db.orders.filter((o) => o.customerId === c.id).slice(-5).reverse();
    if (!mine.length) return ctx.reply('Sizda hali buyurtma yo\'q.');
    return Promise.all(mine.map((o) => {
      const r = store.restaurant(o.restaurantId);
      const canCancel = ['yangi', 'tolov_kutilmoqda'].includes(o.status);
      const kb = new InlineKeyboard();
      if (canCancel) kb.text('🚫 Bekor qilish', `c:cx:${o.id}`);
      else if (repeatable(o)) kb.text('🔁 Takrorlash', `c:rep:${o.id}`);
      return ctx.reply(`#${o.id} · ${esc(r ? r.name : '-')}\n${esc(o.items)}\n💰 ${money(orderTotal(o))}\n${STATUS[o.status]}`, {
        parse_mode: 'HTML',
        reply_markup: kb.inline_keyboard.flat().length ? kb : undefined,
      });
    }));
  });

  bot.callbackQuery(/^c:cx:(\d+)$/, async (ctx) => {
    const c = store.customerByUser(ctx.from.id);
    const o = store.order(Number(ctx.match[1]));
    if (!c || !o || o.customerId !== c.id) return ctx.answerCallbackQuery('Topilmadi.');
    if (!['yangi', 'tolov_kutilmoqda'].includes(o.status)) return ctx.answerCallbackQuery('Restoran tayyorlashni boshlagan — endi bekor qilib bo\'lmaydi. Operatorga qo\'ng\'iroq qiling.');
    await cancelOrder(o, 'mijoz bekor qildi');
    await ctx.answerCallbackQuery('Bekor qilindi');
    return ctx.editMessageText(`#${o.id} — 🚫 bekor qilindi.`);
  });

  bot.callbackQuery(/^c:(rest|dish|clear|back|done|ok|okon|cancel)(?::(\d+))?$/, async (ctx) => {
    const c = store.customerByUser(ctx.from.id);
    const st = state.get(ctx.from.id);
    const action = ctx.match[1];
    const id = Number(ctx.match[2]);
    if (!c || !st) return ctx.answerCallbackQuery('Bu buyurtma eskirgan. Qaytadan boshlang.');

    if (action === 'cancel') {
      state.delete(ctx.from.id);
      await ctx.answerCallbackQuery();
      return ctx.editMessageText('🚫 Buyurtma bekor qilindi.');
    }

    if (action === 'ok' || action === 'okon') {
      if (st.step !== 'confirm') return ctx.answerCallbackQuery('Bu buyurtma eskirgan.');
      state.delete(ctx.from.id);
      await ctx.answerCallbackQuery('Yuborildi');
      const online = action === 'okon' && onlineEnabled();
      const order = await createOrder({
        source: 'bot',
        customerId: c.id,
        phone: c.phone,
        address: st.data.address,
        location: st.data.location,
        restaurantId: st.data.restaurantId,
        items: st.data.items,
        cart: st.data.cart,
        foodTotal: st.data.foodTotal,
        fee: st.data.fee,
        distanceKm: st.data.km,
        payMethod: online ? 'online' : 'cash',
      });
      if (!st.data.savedAddr) offerSave(ctx, c, order);
      if (online) {
        await ctx.editMessageText(`✅ Buyurtma #${order.id} qabul qilindi!\n\n💳 To'lov qiling 👇 — to'lovdan keyin restoran tayyorlashni boshlaydi.`);
        const sent = await sendInvoice(order);
        if (!sent) {
          order.payMethod = 'cash';
          order.status = 'yangi';
          store.save();
          await require('../services/orders').sendToRestaurant(order);
          return ctx.reply('⚠️ Onlayn to\'lov hozir ishlamayapti. Haydovchiga naqd to\'laysiz. Buyurtma restoranga yuborildi.');
        }
        return;
      }
      return ctx.editMessageText(`✅ Buyurtma #${order.id} restoranga yuborildi!\n\nRestoran qabul qilganda xabar beramiz. To'lov: ${money(orderTotal(order))} — haydovchiga naqd.`);
    }

    if (st.step !== 'pick') return ctx.answerCallbackQuery('Bu buyurtma eskirgan.');

    if (action === 'back') {
      st.data = { cart: {} };
      await ctx.answerCallbackQuery();
      return ctx.editMessageText('🍽 Restoranni tanlang:', { reply_markup: restaurantsKeyboard() });
    }

    if (action === 'rest') {
      const r = store.restaurant(id);
      if (!r || !openRestaurants().includes(r)) return ctx.answerCallbackQuery('Bu restoran hozir ishlamayapti.');
      st.data = { restaurantId: r.id, cart: {} };
      await ctx.answerCallbackQuery();
      const v = pickerView(r, st.data.cart);
      return ctx.editMessageText(v.text, { parse_mode: 'HTML', reply_markup: v.kb });
    }

    const r = store.restaurant(st.data.restaurantId);
    if (!r) return ctx.answerCallbackQuery('Restoran topilmadi.');

    if (action === 'done') {
      const { lines, total } = cartSummary(r, st.data.cart);
      if (!lines.length) return ctx.answerCallbackQuery('Savat bo\'sh.');
      st.data.items = lines.map((l) => l.split(' — ')[0]).join(', ');
      st.data.foodTotal = total;
      st.step = 'address';
      await ctx.answerCallbackQuery();
      await ctx.editMessageText(`🛒 ${esc(st.data.items)}\nTaomlar: ${money(total)}`, { parse_mode: 'HTML' });
      return askAddress(ctx, c);
    }

    if (action === 'clear') st.data.cart = {};
    if (action === 'dish') {
      if (!(r.menu || []).some((d) => d.id === id)) return ctx.answerCallbackQuery('Taom topilmadi.');
      st.data.cart[id] = (st.data.cart[id] || 0) + 1;
    }
    await ctx.answerCallbackQuery(action === 'clear' ? 'Tozalandi' : '+1');
    const v = pickerView(r, st.data.cart);
    return ctx.editMessageText(v.text, { parse_mode: 'HTML', reply_markup: v.kb }).catch(() => {});
  });

  priv.on('message:location', async (ctx, next) => {
    const st = state.get(ctx.from.id);
    if (!st || st.step !== 'address') return next();
    const { latitude, longitude } = ctx.message.location;
    st.data.location = { lat: latitude, lon: longitude };
    st.step = 'address_note';
    return ctx.reply('Mo\'ljal yoki qo\'shimcha izoh yozing (masalan: "maktab yonida, 2-uy, 3-qavat"):', {
      reply_markup: cancelMenu,
    });
  });

  // ---- Matnli javoblar ----
  priv.on('message:text', async (ctx, next) => {
    const st = state.get(ctx.from.id);
    if (!st) return next();
    const text = ctx.message.text.trim();

    if (text === BTN.CANCEL) {
      state.delete(ctx.from.id);
      const role = roleOf(ctx.from.id);
      return ctx.reply('Bekor qilindi.', { reply_markup: role === 'mijoz' ? customerMenu : guestMenu });
    }
    if (ALL_BUTTONS.has(text)) {
      state.delete(ctx.from.id);
      return next();
    }

    switch (st.step) {
      case 'reg_name':
        st.data.name = text.slice(0, 40);
        st.step = 'reg_phone';
        return ctx.reply('📱 Telefon raqamingizni yuboring (tugmani bosing yoki yozing):', { reply_markup: contactMenu });
      case 'reg_phone':
        return finishRegistration(ctx, st, normalizePhone(text));
      case 'address':
        st.data.address = text.slice(0, 200);
        return askConfirm(ctx, st);
      case 'address_note':
        st.data.address = text.slice(0, 200);
        return askConfirm(ctx, st);
      default:
        return next();
    }
  });

  async function askConfirm(ctx, st) {
    st.step = 'confirm';
    const r = store.restaurant(st.data.restaurantId);
    const { fee, km } = calcFee(r && r.loc, st.data.location);
    st.data.fee = fee;
    st.data.km = km;
    const total = st.data.foodTotal + fee;
    await ctx.reply('Deyarli tayyor!', { reply_markup: customerMenu });
    const kb = onlineEnabled()
      ? new InlineKeyboard().text('💵 Naqd to\'layman', 'c:ok').text('💳 Click / Payme', 'c:okon').row().text('🚫 Bekor', 'c:cancel')
      : new InlineKeyboard().text('✅ Buyurtma berish', 'c:ok').text('🚫 Bekor', 'c:cancel');
    const feeLine = km ? `${money(fee)} (~${km} km)` : `${money(fee)}${st.data.location ? '' : ' (taxminiy — joylashuv yuborilmadi)'}`;
    return ctx.reply(
      `Tekshiring:\n\n🍽 ${esc(r ? r.name : '-')}\n📝 ${esc(st.data.items)}\n🧾 Taomlar: ${money(st.data.foodTotal)}\n🚗 Yo'l haqi: ${feeLine}\n💰 <b>Jami: ${money(total)}</b>\n📍 ${esc(st.data.address)}${onlineEnabled() ? '\n\nQanday to\'laysiz?' : ''}`,
      { parse_mode: 'HTML', reply_markup: kb },
    );
  }
};
