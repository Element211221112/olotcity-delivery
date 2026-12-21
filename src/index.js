const { Bot } = require('grammy');
const config = require('./config');

const bot = new Bot(config.botToken);

require('./handlers/common')(bot);
require('./handlers/admin')(bot);
require('./handlers/restaurant')(bot);
require('./handlers/driver')(bot);

bot.catch((err) => {
  console.error('Xato:', err.error || err);
});

bot.start({
  onStart: (me) => console.log(`Bot ishga tushdi: @${me.username}`),
});

process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());
