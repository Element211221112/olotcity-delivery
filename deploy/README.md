# Serverga (VPS) joylash

Natija: tizim **https://sizning-domen.uz** manzilida 24/7 ishlaydi, kompyuteringiz o'chsa ham. Manzil doimiy bo'lgani uchun haydovchilar ilovaga uni bir marta yozadi.

## 1. Sotib olinadigan narsalar

| Nima | Talab | Izoh |
|---|---|---|
| **VPS server** | Ubuntu 24.04, 1 vCPU, 1 GB RAM, 20 GB disk | Eng arzon tarif yetadi. Xorijiy (Hetzner, DigitalOcean) yoki mahalliy provayder |
| **Domen** | masalan `olotcity.uz` | `.uz` domenni mahalliy registratorlardan olasiz |

Sotib olgach, sizda bo'ladi: serverning **IP manzili** (masalan `95.46.10.20`) va **root paroli** (yoki SSH kaliti).

## 2. Domenni serverga ulash
Domen sotib olgan saytning boshqaruv panelida **DNS** bo'limiga kiring va yozuv qo'shing:

| Turi | Nomi | Qiymati |
|---|---|---|
| A | `@` | serverning IP manzili |

10–30 daqiqada domen serverga ulanadi.

## 3. Serverga o'rnatish
Kompyuterdagi VS Code terminalida (PowerShell):
```
ssh root@SERVER_IP
```
Parolni yozing (yozilayotganda ko'rinmaydi). Serverga kirgach:
```
curl -fsSL https://raw.githubusercontent.com/Element211221112/olotcity-delivery/main/deploy/setup.sh -o setup.sh
bash setup.sh olotcity.uz
```
(`olotcity.uz` o'rniga o'z domeningiz.) O'rnatish 3–5 daqiqa.

## 4. Sozlamalar
```
nano /opt/olotcity/.env
```
Kompyuteringizdagi `.env` dagi qiymatlarni yozing: `BOT_TOKEN`, `ADMIN_IDS`, `PANEL_PASSWORD` (kerak bo'lsa `PAYMENT_PROVIDER_TOKEN`). `PUBLIC_URL` o'zi yozilgan. Saqlash: **Ctrl+O**, **Enter**, chiqish: **Ctrl+X**.

## 5. Eski ma'lumotlarni ko'chirish (ixtiyoriy)
Kompyuterdagi restoranlar, haydovchilar va zakazlar kerak bo'lsa — **kompyuterda** (serverda emas) yangi terminal:
```
scp D:\Projects\yetkazib-berish\data\db.json root@SERVER_IP:/opt/olotcity/data/db.json
```
Keyin serverda:
```
chown olotcity:olotcity /opt/olotcity/data/db.json
```

## 6. Ishga tushirish
⚠️ Avval **kompyuterdagi** `npm start` ni to'xtating (Ctrl+C). Bitta bot ikki joyda ishlay olmaydi.
```
systemctl start olotcity
journalctl -u olotcity -f
```
`Bot ishga tushdi` va `Web server` qatorlari chiqsa — tayyor. Loglardan chiqish: **Ctrl+C** (bot ishlashda davom etadi).

Tekshiring:
- Panel: `https://olotcity.uz`
- Haydovchi: `https://olotcity.uz/driver/` — ilovada server manzili endi shu.

## Kundalik ishlar

| Vazifa | Buyruq (serverda) |
|---|---|
| Yangi versiyani o'rnatish (GitHub'ga push qilgandan keyin) | `bash /opt/olotcity/deploy/update.sh` |
| Holatni ko'rish | `systemctl status olotcity` |
| Loglar | `journalctl -u olotcity -f` |
| Qayta ishga tushirish | `systemctl restart olotcity` |
| `.env` o'zgartirgandan keyin | `systemctl restart olotcity` |

## Zaxira nusxa
- Har kuni avtomatik: `/opt/olotcity/data/backups/` (oxirgi 14 kun).
- Paneldan istalgan payt: **Bosh** sahifa → **Bazani yuklab olish** (haftasiga bir marta kompyuterga saqlab qo'yish tavsiya etiladi).
- Tiklash: faylni `/opt/olotcity/data/db.json` o'rniga qo'yib, `systemctl restart olotcity`.
