const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const ctrl = require('../controllers/authController');
const { protect } = require('../middleware/auth');

const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

// Telegram Mini App auth (primary — auto register/login)
router.post('/telegram', authLimit, ctrl.telegramAuth);

// Fallback dev/admin login
router.post('/login', authLimit, ctrl.login);

router.post('/refresh', ctrl.refreshToken);
router.get('/me', protect, ctrl.me);
router.post('/logout', protect, ctrl.logout);

module.exports = router;
