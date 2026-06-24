const mongoose = require('mongoose');

const txSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: ['deposit', 'withdrawal', 'transfer_in', 'transfer_out', 'prize', 'entry_fee', 'bonus', 'refund'],
    required: true,
  },
  amount: { type: Number, required: true }, // always positive
  balanceBefore: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  reference: { type: String, unique: true }, // external ref or UUID
  description: { type: String },
  status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'completed' },
  relatedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  relatedGame: { type: mongoose.Schema.Types.ObjectId, ref: 'Game', default: null },
  paymentMethod: { type: String, enum: ['telebirr', 'cbe_birr', 'awash', 'dashen', 'system'], default: 'system' },
  externalRef: { type: String, default: null },
}, { timestamps: true });

txSchema.index({ user: 1, createdAt: -1 });
txSchema.index({ reference: 1 });
txSchema.index({ type: 1 });

module.exports = mongoose.model('Transaction', txSchema);
