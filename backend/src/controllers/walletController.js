const { v4: uuidv4 } = require('uuid');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { getConfig } = require('../models/Config');

exports.getBalance = async (req, res) => {
  res.json({ success: true, balance: req.user.balance });
};

exports.getTransactions = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 20);
    const txs = await Transaction.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('relatedUser', 'name phone')
      .lean();
    const total = await Transaction.countDocuments({ user: req.user._id });
    res.json({ success: true, transactions: txs, total, page, pages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
};

exports.deposit = async (req, res, next) => {
  try {
    const { amount, method, externalRef } = req.body;
    const minDeposit = (await getConfig('min_deposit')) ?? 20;
    const depositsEnabled = (await getConfig('deposits_enabled')) ?? true;

    if (!depositsEnabled) return res.status(403).json({ success: false, message: 'Deposits temporarily disabled' });
    if (!amount || amount < minDeposit) {
      return res.status(400).json({ success: false, message: `Minimum deposit is ${minDeposit} ብር` });
    }

    const VALID_METHODS = ['telebirr', 'cbe_birr', 'awash', 'dashen'];
    if (!VALID_METHODS.includes(method)) {
      return res.status(400).json({ success: false, message: 'Invalid payment method' });
    }

    // In production: verify payment with payment provider here
    // For now, direct credit (mock)
    const user = await User.findById(req.user._id);
    const before = user.balance;
    user.balance += Number(amount);
    await user.save({ validateBeforeSave: false });

    const tx = await Transaction.create({
      user: user._id,
      type: 'deposit',
      amount: Number(amount),
      balanceBefore: before,
      balanceAfter: user.balance,
      description: `Deposit via ${method}`,
      reference: externalRef || `dep_${uuidv4()}`,
      paymentMethod: method,
      status: 'completed',
    });

    res.json({
      success: true,
      message: `${amount} ብር deposited successfully`,
      balance: user.balance,
      transaction: tx,
    });
  } catch (err) { next(err); }
};

exports.withdraw = async (req, res, next) => {
  try {
    const { amount, method } = req.body;
    const minWithdraw = (await getConfig('min_withdrawal')) ?? 50;
    const withdrawEnabled = (await getConfig('withdrawals_enabled')) ?? true;

    if (!withdrawEnabled) return res.status(403).json({ success: false, message: 'Withdrawals temporarily disabled' });
    if (!amount || amount < minWithdraw) {
      return res.status(400).json({ success: false, message: `Minimum withdrawal is ${minWithdraw} ብር` });
    }

    const user = await User.findById(req.user._id);
    if (user.balance < amount) {
      return res.status(400).json({ success: false, message: 'Insufficient balance' });
    }

    const before = user.balance;
    user.balance -= Number(amount);
    await user.save({ validateBeforeSave: false });

    const tx = await Transaction.create({
      user: user._id,
      type: 'withdrawal',
      amount: Number(amount),
      balanceBefore: before,
      balanceAfter: user.balance,
      description: `Withdrawal via ${method || 'telebirr'}`,
      reference: `wit_${uuidv4()}`,
      paymentMethod: method || 'telebirr',
      status: 'completed', // In production: 'pending' until bank confirms
    });

    res.json({
      success: true,
      message: `${amount} ብር withdrawal initiated`,
      balance: user.balance,
      transaction: tx,
    });
  } catch (err) { next(err); }
};

exports.transfer = async (req, res, next) => {
  try {
    const { toPhone, amount } = req.body;
    if (!toPhone || !amount || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Recipient phone and amount required' });
    }
    if (toPhone === req.user.phone) {
      return res.status(400).json({ success: false, message: 'Cannot transfer to yourself' });
    }

    const sender = await User.findById(req.user._id);
    if (sender.balance < amount) {
      return res.status(400).json({ success: false, message: 'Insufficient balance' });
    }

    const recipient = await User.findOne({ phone: toPhone });
    if (!recipient) {
      return res.status(404).json({ success: false, message: 'Recipient not found' });
    }

    const ref = `tf_${uuidv4()}`;
    const senderBefore = sender.balance;
    const recipientBefore = recipient.balance;

    sender.balance -= Number(amount);
    recipient.balance += Number(amount);
    await Promise.all([
      sender.save({ validateBeforeSave: false }),
      recipient.save({ validateBeforeSave: false }),
    ]);

    await Promise.all([
      Transaction.create({
        user: sender._id,
        type: 'transfer_out',
        amount: Number(amount),
        balanceBefore: senderBefore,
        balanceAfter: sender.balance,
        description: `Transfer to ${recipient.name}`,
        reference: `${ref}_out`,
        relatedUser: recipient._id,
      }),
      Transaction.create({
        user: recipient._id,
        type: 'transfer_in',
        amount: Number(amount),
        balanceBefore: recipientBefore,
        balanceAfter: recipient.balance,
        description: `Transfer from ${sender.name}`,
        reference: `${ref}_in`,
        relatedUser: sender._id,
      }),
    ]);

    res.json({
      success: true,
      message: `${amount} ብር sent to ${recipient.name}`,
      balance: sender.balance,
    });
  } catch (err) { next(err); }
};
