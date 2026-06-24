/**
 * Telegram Bot Service
 * - Handles /start command → auto-creates user → launches Mini App
 * - Validates Telegram WebApp init data (HMAC-SHA256)
 * - No separate registration needed
 */
const crypto = require('crypto');
const https = require('https');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { getConfig } = require('../models/Config');
const logger = require('../utils/logger');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const MINI_APP_URL = process.env.MINI_APP_URL; // e.g. https://yourdomain.com

// ── Validate Telegram WebApp initData ──────────────────────────────────────
function validateTelegramWebAppData(initData) {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    params.delete('hash');

    // Sort keys alphabetically and build data-check-string
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    // HMAC-SHA256 with key = HMAC-SHA256("WebAppData", BOT_TOKEN)
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
    const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    if (expectedHash !== hash) return null;

    // Parse user object
    const userParam = params.get('user');
    if (!userParam) return null;
    return JSON.parse(userParam);
  } catch (err) {
    logger.warn('Telegram initData validation failed:', err.message);
    return null;
  }
}

// ── Auto-create or fetch user from Telegram data ───────────────────────────
async function upsertTelegramUser(tgUser) {
  const { id: telegramId, first_name, last_name, username } = tgUser;
  const name = [first_name, last_name].filter(Boolean).join(' ') || username || `Player${telegramId}`;

  let user = await User.findOne({ telegramId: String(telegramId) });

  if (!user) {
    const bonus = (await getConfig('registration_bonus')) ?? 50;

    user = await User.create({
      name,
      phone: `tg_${telegramId}`, // synthetic phone for Telegram users
      password: crypto.randomBytes(32).toString('hex'), // random, never used
      telegramId: String(telegramId),
      telegramUsername: username || null,
      balance: bonus,
      bonusClaimed: true,
    });

    await Transaction.create({
      user: user._id,
      type: 'bonus',
      amount: bonus,
      balanceBefore: 0,
      balanceAfter: bonus,
      description: 'Telegram registration bonus',
      reference: `bonus_tg_${user._id}`,
    });

    logger.info(`New Telegram user: ${name} (tgId: ${telegramId})`);
  } else {
    // Update name in case it changed
    if (user.name !== name) { user.name = name; await user.save({ validateBeforeSave: false }); }
  }

  return user;
}

// ── Send message via Telegram Bot API ─────────────────────────────────────
function sendTelegramMessage(chatId, text, replyMarkup) {
  if (!BOT_TOKEN) return;
  const body = JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup: replyMarkup });
  const options = {
    hostname: 'api.telegram.org',
    path: `/bot${BOT_TOKEN}/sendMessage`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  };
  const req = https.request(options, (res) => {
    if (res.statusCode !== 200) logger.warn(`Telegram API status: ${res.statusCode}`);
  });
  req.on('error', (e) => logger.warn('Telegram send error:', e.message));
  req.write(body);
  req.end();
}

// ── Handle /start command ──────────────────────────────────────────────────
function handleStartCommand(chatId, fromUser) {
  const name = fromUser?.first_name || 'Player';
  sendTelegramMessage(
    chatId,
    `🎱 <b>Welcome to Ethiopian Bingo Hall, ${name}!</b>\n\n` +
    `🎁 You'll receive <b>50 ብር</b> free bonus on registration.\n\n` +
    `Tap the button below to open the Bingo Hall:`,
    {
      inline_keyboard: [[{
        text: '🎱 Open Bingo Hall',
        web_app: { url: MINI_APP_URL },
      }]],
    }
  );
}

// ── Webhook handler — called by Express route ──────────────────────────────
function handleWebhookUpdate(update) {
  const message = update?.message;
  if (!message) return;

  const text = message.text || '';
  const chatId = message.chat.id;
  const from = message.from;

  if (text.startsWith('/start')) {
    handleStartCommand(chatId, from);
  }
}

// ── Register webhook with Telegram ────────────────────────────────────────
async function registerWebhook(webhookUrl) {
  if (!BOT_TOKEN) { logger.warn('No TELEGRAM_BOT_TOKEN set, skipping webhook registration'); return; }
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`;
  const body = JSON.stringify({ url: webhookUrl, allowed_updates: ['message'] });
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.telegram.org',
      path: `/bot${BOT_TOKEN}/setWebhook`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => { logger.info('Telegram webhook registered:', data); resolve(data); });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

module.exports = { validateTelegramWebAppData, upsertTelegramUser, handleWebhookUpdate, registerWebhook };
