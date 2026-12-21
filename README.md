# Yetkazib berish — Telegram bot (MVP)

## Ishga tushirish
1. Node.js 18+ o'rnatilgan bo'lsin (`node -v`).
2. VS Code'da shu papkani oching, terminalda:
   ```
   npm install
   ```
3. `.env.example` dan nusxa olib `.env` yarating, `BOT_TOKEN` ni yozing (@BotFather'dan).
4. `npm start` — botga `/start` yozing, chiqqan ID'ni `.env` dagi `ADMIN_IDS` ga yozing, botni qayta ishga tushiring.

## Jarayon
1. Admin: `/restoran_qosh Rayhon`, `/haydovchi_qosh Ali` — kod beriladi, ular botga `/join KOD` yozadi.
2. Admin: `/yangi` — telefon, manzil, buyurtma, restoran, yo'l haqi.
3. Restoran: Qabul qilish / Rad etish, keyin "Tayyor bo'ldi".
4. Bo'sh haydovchilarga taklif boradi, birinchi "Olaman" bosgan oladi.
5. Haydovchi vaqtni tanlaydi — mijozga SMS (hozircha konsolga chiqadi).
6. Haydovchi "Yetkazdim" — yo'l haqi qayd etiladi.

## Tuzilma
```
src/index.js              — botni ishga tushirish
src/config.js             — .env sozlamalari
src/db.js                 — ma'lumotlar (data/db.json)
src/handlers/admin.js     — zakaz kiritish, ro'yxatlar
src/handlers/restaurant.js
src/handlers/driver.js
src/services/sms.js       — SMS (keyin Eskiz.uz ulanadi)
```

## Keyingi qadamlar
- [ ] Eng yaqin haydovchini joylashuv bo'yicha tanlash
- [ ] Haqiqiy SMS (Eskiz.uz) va kuzatish linki
- [ ] Yo'l haqini masofa bo'yicha hisoblash
- [ ] JSON o'rniga ma'lumotlar bazasi
