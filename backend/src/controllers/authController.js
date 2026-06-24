const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getConfig } = require('../models/Config');
const { validateTelegramWebAppData, upsertTelegramUser } = require('../services/telegramService');
const logger = require('../utils/logger');

function signTokens(userId) {
  const access = jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
  });
  const refresh = jwt.sign({ id: userId }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  });
  return { access, refresh };
}

// PRIMARY: Telegram Mini App auth (no registration needed)
exports.telegramAuth = async (req, res, next) => {
  try {
    const { initData } = req.body;
    if (!initData) {
      return res.status(400).json({ success: false, message: 'Telegram initData required' });
    }

    const tgUser = validateTelegramWebAppData(initData);
    if (!tgUser) {
      return res.status(401).json({ success: false, message: 'Invalid Telegram session' });
    }

    const user = await upsertTelegramUser(tgUser);
    if (user.banned) {
      return res.status(403).json({ success: false, message: 'Account suspended' });
    }

    const wasNew = (Date.now() - new Date(user.createdAt).getTime()) < 8000;
    user.lastSeen = new Date();
    const tokens = signTokens(user._id);
    user.refreshToken = tokens.refresh;
    await user.save({ validateBeforeSave: false });

    res.json({
      success: true,
      isNew: wasNew,
      user: user.toPublic(),
      tokens,
      ...(wasNew && { welcomeBonus: user.balance }),
    });
  } catch (err) {
    next(err);
  }
};

// FALLBACK: dev/admin login
exports.login = async (req, res, next) => {
  try {
    const { phone, password } = req.body;
    if (!phone || !password) {
      return res.status(400).json({ success: false, message: 'Phone and password required' });
    }
    const user = await User.findOne({ phone }).select('+password +refreshToken');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    if (user.banned) {
      return res.status(403).json({ success: false, message: 'Account suspended' });
    }
    user.lastSeen = new Date();
    const tokens = signTokens(user._id);
    user.refreshToken = tokens.refresh;
    await user.save({ validateBeforeSave: false });
    res.json({ success: true, user: user.toPublic(), tokens });
  } catch (err) {
    next(err);
  }
};

exports.refreshToken = async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ success: false, message: 'Refresh token required' });
    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(decoded.id).select('+refreshToken');
    if (!user || user.refreshToken !== refreshToken) {
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }
    const tokens = signTokens(user._id);
    user.refreshToken = tokens.refresh;
    await user.save({ validateBeforeSave: false });
    res.json({ success: true, tokens });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Session expired', code: 'SESSION_EXPIRED' });
    }
    next(err);
  }
};

exports.me = async (req, res) => {
  res.json({ success: true, user: req.user.toPublic() });
};

exports.logout = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { refreshToken: null });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
