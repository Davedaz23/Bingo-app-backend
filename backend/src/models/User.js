const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  phone: { type: String, required: true, unique: true, trim: true },
  password: { type: String, required: true, minlength: 6, select: false },
  role: { type: String, enum: ['player', 'admin'], default: 'player' },
  balance: { type: Number, default: 0, min: 0 },
  bonusClaimed: { type: Boolean, default: false },
  banned: { type: Boolean, default: false },
  refreshToken: { type: String, select: false },

  // Telegram fields
  telegramId: { type: String, sparse: true, unique: true },
  telegramUsername: { type: String, default: null },
  telegramPhotoUrl: { type: String, default: null },

  lastSeen: { type: Date, default: Date.now },
  totalWon: { type: Number, default: 0 },
  totalPlayed: { type: Number, default: 0 },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toPublic = function () {
  return {
    id: this._id,
    name: this.name,
    phone: this.phone.startsWith('tg_') ? null : this.phone.replace(/(\+\d{4})\d+(\d{3})/, '$1****$2'),
    balance: this.balance,
    role: this.role,
    telegramId: this.telegramId,
    telegramUsername: this.telegramUsername,
    telegramPhotoUrl: this.telegramPhotoUrl,
    totalWon: this.totalWon,
    totalPlayed: this.totalPlayed,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
