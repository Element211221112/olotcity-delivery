const { Bot } = require('grammy');
const config = require('./config');
const tg = require('./services/tg');

const bot = new Bot(config.botToken);
tg.setApi(bot.api);

require('./handlers/group')(bot); // restoran guruhlari
require('./handlers/common')(bot);
require('./handlers/customer')(bot);
require('./handlers/admin')(bot);
require('./handlers/payments')(bot);

bot.catch((err) => {
  console.error('Bot xatosi:', err.error || err);
});

require('./server').startServer();
require('./services/dispatch').resume();
require('./services/backup').startBackups();

bot.start({
  allowed_updates: ['message', 'edited_message', 'callback_query', 'pre_checkout_query', 'my_chat_member'],
  onStart: (me) => console.log(`Bot ishga tushdi: @${me.username}`),
});

const stop = () => {
  require('./db').flush();
  bot.stop();
  process.exit(0);
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
