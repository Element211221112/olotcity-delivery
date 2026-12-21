// Onlayn to'lov: Telegram Payments orqali Click yoki Payme.
// Token: BotFather > /mybots > bot > Payments > Click (yoki Payme) > test yoki live token.
const { paymentToken } = require('../config');
const store = require('../db');
const { money } = require('../utils');
const tg = require('./tg');

const onlineEnabled = () => Boolean(paymentToken);

// UZS da summa tiyinda beriladi (1 so'm = 100 tiyin)
function prices(order) {
  const list = [];
  if (order.foodTotal) list.push({ label: 'Taomlar', amount: order.foodTotal * 100 });
  list.push({ label: 'Yo\'l haqi', amount: order.fee * 100 });
  return list;
}

async function sendInvoice(order) {
  const api = tg.getApi();
  const c = store.customer(order.customerId);
  if (!c) return false;
  const r = store.restaurant(order.restaurantId);
  try {
    const msg = await api.sendInvoice(
      c.chatId,
      `Buyurtma #${order.id}`,
      `${r ? r.name : ''}: ${order.items}`.slice(0, 255),
      `order:${order.id}`,
      'UZS',
      prices(order),
      { provider_token: paymentToken, need_name: false, need_phone_number: false },
    );
    order.invoiceMessageId = msg.message_id;
    store.save();
    return true;
  } catch (e) {
    console.error('Invoice yuborilmadi:', e.description || e.message);
    return false;
  }
}

// To'lovdan oldin Telegram so'raydi: zakaz hali to'lanishi mumkinmi?
function checkPreCheckout(q) {
  const m = /^order:(\d+)$/.exec(q.invoice_payload || '');
  const order = m && store.order(Number(m[1]));
  if (!order) return 'Buyurtma topilmadi.';
  if (order.paid) return 'Bu buyurtma allaqachon to\'langan.';
  if (order.status !== 'tolov_kutilmoqda') return 'Bu buyurtma endi to\'lov kutmayapti.';
  const total = prices(order).reduce((s, p) => s + p.amount, 0);
  if (q.total_amount !== total || q.currency !== 'UZS') return 'Summa o\'zgargan. Qaytadan urinib ko\'ring.';
  return null;
}

module.exports = { onlineEnabled, sendInvoice, checkPreCheckout, money };
