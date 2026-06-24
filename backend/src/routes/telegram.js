const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { handleWebhookUpdate } = require('../services/telegramService');
const logger = require('../utils/logger');

// Verify webhook came from Telegram using secret token
function verifyTelegramWebhook(req, res, next) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return next(); // skip check if not set
  const header = req.headers['x-telegram-bot-api-secret-token'];
  if (!header || header !== secret) {
    logger.warn('Telegram webhook verification failed');
    return res.status(403).json({ ok: false });
  }
  next();
}

router.post('/', verifyTelegramWebhook, (req, res) => {
  try {
    handleWebhookUpdate(req.body);
    res.json({ ok: true });
  } catch (err) {
    logger.error('Webhook error:', err);
    res.json({ ok: true }); // always 200 to Telegram
  }
});

module.exports = router;
