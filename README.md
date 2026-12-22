# Yetkazib berish xizmati — v2

Uch qismdan iborat:

| Kim | Qayerda ishlaydi |
|---|---|
| **Mijoz** | Telegram bot — ro'yxatdan o'tadi, menyudan buyurtma beradi, haydovchini xaritada kuzatadi |
| **Restoran** | O'z **Telegram guruhi** — zakazlar shu yerga keladi, guruhdagi har kim qabul qiladi |
| **Haydovchi** | **Android ilova** (`driver-app/`) — smena, fonda GPS, zakaz taklifi, navigatsiya |
| **Admin** | **Web panel** (telefonda ham) — hammasini ko'radi va boshqaradi |

## Buyurtma jarayoni
1. Mijoz botda restoran va taomlarni tanlaydi, joylashuvini yuboradi.
2. Yo'l haqi masofaga qarab **avtomatik** hisoblanadi (admin tasdig'i shart emas).
3. Naqd bo'lsa — darhol restoran guruhiga. Onlayn (Click/Payme) bo'lsa — to'lovdan keyin.
4. Guruhda kimdir **✅ Qabul qilish** ni bosadi → zakaz **eng yaqin bo'sh haydovchi** ilovasiga keladi (signal + titrash).
5. Haydovchi 60 soniyada olmasa yoki rad etsa — keyingi eng yaqiniga. Hech kim olmasa — hammaga ochiq.
6. Haydovchi: **Oldim, yo'lga chiqdim** → mijozga jonli xarita → **Yetkazdim**.
7. Har bosqichda mijoz, guruh va admin xabar oladi.

---

## 1. Serverni ishga tushirish (kompyuterda)
```
npm install
```
`.env.example` dan nusxa olib `.env` yarating, kamida: `BOT_TOKEN`, `ADMIN_IDS`, `PANEL_PASSWORD`.
```
npm start
```
Panel: http://localhost:3000

## 2. Telefondan ochish uchun tunnel (bepul)
Haydovchi ilovasi va telefondagi panel internetdagi **https** manzilga ulanadi.
1. Bir marta o'rnating: `winget install Cloudflare.cloudflared`
2. Ikkinchi terminalda: `npm run tunnel`
3. Chiqqan `https://....trycloudflare.com` manzilni `.env` dagi `PUBLIC_URL` ga yozing va botni qayta ishga tushiring.

⚠️ Bepul tunnel manzili har ishga tushganda **o'zgaradi** va kompyuter yoniq turishi kerak. Doimiy manzil uchun serverga joylang: **[deploy/README.md](deploy/README.md)** (VPS + domen, bitta buyruq bilan o'rnatiladi).

## 3. Restoranni ulash
1. Panel → **Restoranlar** → nom yozib qo'shing, **Xaritada belgilash** bilan joylashuvini qo'ying, menyuni kiriting.
2. Restoran xodimlari uchun Telegram guruh oching, botni guruhga qo'shing.
3. Guruhga panelda ko'rsatilgan buyruqni yozing: `/ulash KOD`

## 4. Haydovchi qo'shish
1. Panel → **Haydovchilar** → ism va telefon → **6 xonali kod** chiqadi.
2. Haydovchi ilovani o'rnatadi, server manzili (`PUBLIC_URL`) va kodni kiritadi.
3. **Yangi kod** bosilsa — eski kirishlar bekor bo'ladi (telefon yo'qolsa).

Ilovasiz sinash: brauzerda `PUBLIC_URL/driver/` (ekran o'chsa GPS to'xtaydi).

## 5. Haydovchi ilovasini (APK) olish
APK GitHub'da avtomatik yig'iladi:
1. Kodni GitHub'ga push qiling.
2. GitHub → repo → **Actions** → "Haydovchi ilovasi (APK)" → oxirgi muvaffaqiyatli ishga tushish → pastda **Artifacts** → `olot-driver-apk` ni yuklab oling.
3. Zip ichidagi `.apk` ni telefonga o'tkazib o'rnating ("Noma'lum manbalardan o'rnatish"ga ruxsat bering).
4. Birinchi ochilganda joylashuv ("Har doim ruxsat") va bildirishnomaga ruxsat bering.

**Play Market'ga chiqarish** (keyingi bosqich): Google Play Console hisobi (bir martalik $25), imzolangan release build (`.aab`), maxfiylik siyosati sahifasi va fonda joylashuvdan foydalanish sababi tushuntirilishi kerak.

## 6. Onlayn to'lov (ixtiyoriy)
@BotFather → `/mybots` → bot → **Payments** → Click yoki Payme → avval **test** token → `.env` dagi `PAYMENT_PROVIDER_TOKEN`. Haqiqiy to'lov uchun provayder bilan shartnoma.

---

## Tuzilma
```
src/index.js                 — bot + web server
src/config.js                — .env sozlamalari
src/db.js                    — ma'lumotlar (data/db.json)
src/handlers/customer.js     — mijoz: ro'yxat, buyurtma
src/handlers/group.js        — restoran guruhi: /ulash, qabul, tayyor
src/handlers/admin.js        — admin Telegram'da: tezkor ko'rinish, xabarlar
src/handlers/payments.js     — onlayn to'lov
src/services/dispatch.js     — eng yaqin haydovchini tanlash
src/services/driverOps.js    — haydovchi amallari, jonli xarita
src/services/fees.js         — yo'l haqi hisobi
src/services/orders.js       — zakaz yaratish, guruh/mijozga xabar
src/server/adminApi.js       — panel API
src/server/driverApi.js      — haydovchi ilovasi API
src/panel/index.html         — admin panel (telefon + kompyuter)
driver-app/                  — haydovchi ilovasi (Capacitor, Android)
.github/workflows/           — APK'ni avtomatik yig'ish
```

## Keyingi qadamlar
- [x] VPS'ga o'rnatish to'plami (`deploy/`) va kundalik zaxira nusxa
- [x] Takroriy buyurtma va saqlangan manzillar
- [ ] Tayyor bo'lish vaqti, qishloq zonalari, baholash, kechikish ogohlantirishi
- [ ] Play Market uchun imzolangan release
- [ ] Haydovchiga push-bildirishnoma (Firebase)
- [ ] JSON o'rniga PostgreSQL
