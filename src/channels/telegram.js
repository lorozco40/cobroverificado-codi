// Adaptador de Telegram (grammY). Traduce updates a eventos del motor y mensajes del motor a la API de Telegram.
import { Bot, InlineKeyboard, InputFile } from 'grammy';

export function createTelegram({ token, onEvent }) {
  const bot = new Bot(token);

  const evtBase = (ctx) => ({ id: `tg:${ctx.update.update_id}`, chatId: `tg:${ctx.chat.id}`, channel: 'tg' });

  bot.on('message:text', (ctx) => onEvent({ ...evtBase(ctx), type: 'text', text: ctx.message.text }));
  bot.on('message:photo', (ctx) => onEvent({
    ...evtBase(ctx), type: 'image',
    getImage: async () => {
      const file = await ctx.getFile();
      if (file.file_size && file.file_size > 8 * 1024 * 1024) throw new Error('La foto es muy pesada');
      const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
      return { base64: Buffer.from(await res.arrayBuffer()).toString('base64'), mime: 'image/jpeg' };
    },
  }));
  bot.on('callback_query:data', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    return onEvent({ ...evtBase(ctx), type: 'button', buttonId: ctx.callbackQuery.data });
  });
  bot.catch((err) => console.error('[telegram]', err.error?.message || err));

  const keyboard = (buttons) => {
    if (!buttons?.length) return undefined;
    const kb = new InlineKeyboard();
    buttons.forEach((b, i) => { kb.text(b.title, b.id); if (i % 2 === 1) kb.row(); });
    return kb;
  };

  async function send(chatId, msg) {
    const to = String(chatId).replace(/^tg:/, '');
    const opts = { parse_mode: 'Markdown', reply_markup: keyboard(msg.buttons) };
    try {
      if (msg.image) return await bot.api.sendPhoto(to, new InputFile(msg.image.buffer, msg.image.filename), { caption: msg.text, ...opts });
      return await bot.api.sendMessage(to, msg.text, opts);
    } catch (e) {
      // Si el Markdown no se puede interpretar, reintenta como texto plano.
      if (/parse entities/i.test(e.message)) {
        delete opts.parse_mode;
        if (msg.image) return bot.api.sendPhoto(to, new InputFile(msg.image.buffer, msg.image.filename), { caption: msg.text, ...opts });
        return bot.api.sendMessage(to, msg.text, opts);
      }
      throw e;
    }
  }

  async function start(commands) {
    if (commands) await bot.api.setMyCommands(commands);
    const me = await bot.api.getMe();
    bot.start({ drop_pending_updates: true });
    return me.username;
  }

  return { name: 'tg', send, start, bot };
}
