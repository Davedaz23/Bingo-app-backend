const mongoose = require('mongoose');

const gameSchema = new mongoose.Schema({
  gameNumber: { type: Number, required: true },
  status: {
    type: String,
    enum: ['waiting', 'live', 'ended'],
    default: 'waiting',
  },
  calledNumbers: { type: [Number], default: [] },
  currentCall: { type: Number, default: null },
  entryFee: { type: Number, required: true },
  prizePool: { type: Number, default: 0 },
  houseFeePercent: { type: Number, default: 10 },
  maxPlayers: { type: Number, default: 400 },
  winner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  winnerCard: { type: mongoose.Schema.Types.ObjectId, ref: 'BingoCard', default: null },
  winningPattern: { type: String, default: null },
  prizeAmount: { type: Number, default: 0 },
  startedAt: { type: Date, default: null },
  endedAt: { type: Date, default: null },
  callIntervalSeconds: { type: Number, default: 5 },
  autoCall: { type: Boolean, default: true },
  players: [{
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    card: { type: mongoose.Schema.Types.ObjectId, ref: 'BingoCard' },
    joinedAt: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

gameSchema.index({ status: 1 });
gameSchema.index({ gameNumber: -1 });

module.exports = mongoose.model('Game', gameSchema);
