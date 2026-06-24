const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Game = require('../models/Game');
const { Config, getConfig, setConfig } = require('../models/Config');
const { startGame, resetGame, callNumber } = require('../services/socketService');

exports.getConfig = async (req, res, next) => {
  try {
    const configs = await Config.find().lean();
    const map = {};
    configs.forEach(c => { map[c.key] = c.value; });
    res.json({ success: true, config: map });
  } catch (err) { next(err); }
};

exports.updateConfig = async (req, res, next) => {
  try {
    const updates = req.body; // { key: value, ... }
    for (const [key, value] of Object.entries(updates)) {
      await setConfig(key, value, req.user._id);
    }
    res.json({ success: true, message: 'Config updated' });
  } catch (err) { next(err); }
};

exports.getPlayers = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 50);
    const users = await User.find({ role: 'player' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-password -refreshToken')
      .lean();
    const total = await User.countDocuments({ role: 'player' });
    res.json({ success: true, players: users, total, page });
  } catch (err) { next(err); }
};

exports.banPlayer = async (req, res, next) => {
  try {
    const { userId, ban } = req.body;
    await User.findByIdAndUpdate(userId, { banned: ban });
    res.json({ success: true, message: `Player ${ban ? 'banned' : 'unbanned'}` });
  } catch (err) { next(err); }
};

exports.adjustBalance = async (req, res, next) => {
  try {
    const { userId, amount, reason } = req.body;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const before = user.balance;
    user.balance = Math.max(0, user.balance + Number(amount));
    await user.save({ validateBeforeSave: false });
    await Transaction.create({
      user: user._id,
      type: amount > 0 ? 'bonus' : 'withdrawal',
      amount: Math.abs(amount),
      balanceBefore: before,
      balanceAfter: user.balance,
      description: reason || 'Admin adjustment',
      reference: `admin_adj_${Date.now()}`,
    });
    res.json({ success: true, balance: user.balance });
  } catch (err) { next(err); }
};

exports.getStats = async (req, res, next) => {
  try {
    const [players, games, txTotal] = await Promise.all([
      User.countDocuments({ role: 'player' }),
      Game.countDocuments({ status: 'ended' }),
      Transaction.aggregate([
        { $match: { type: 'deposit', status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ]);
    res.json({
      success: true,
      stats: {
        totalPlayers: players,
        gamesPlayed: games,
        totalDeposits: txTotal[0]?.total || 0,
      },
    });
  } catch (err) { next(err); }
};

exports.startGame = async (req, res, next) => {
  try {
    await startGame();
    res.json({ success: true, message: 'Game started' });
  } catch (err) { next(err); }
};

exports.resetGame = async (req, res, next) => {
  try {
    await resetGame();
    res.json({ success: true, message: 'Game reset' });
  } catch (err) { next(err); }
};

exports.callNumber = async (req, res, next) => {
  try {
    const { number } = req.body;
    if (!number || number < 1 || number > 75) {
      return res.status(400).json({ success: false, message: 'Number must be 1–75' });
    }
    await callNumber(number, 'manual');
    res.json({ success: true });
  } catch (err) { next(err); }
};
