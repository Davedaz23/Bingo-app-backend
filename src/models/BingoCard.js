const mongoose = require('mongoose');

// Card grid: 5 columns (B,I,N,G,O) × 5 rows
// columns[0] = B column (1–15), columns[2][2] = FREE
const bingoCardSchema = new mongoose.Schema({
  cardNumber: { type: Number, required: true, unique: true, min: 1, max: 400 },
  // columns[col][row] — columns is 5×5, center is FREE (null)
  columns: {
    type: [[mongoose.Schema.Types.Mixed]],
    required: true,
  },
  takenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  takenAt: { type: Date, default: null },
  gameId: { type: mongoose.Schema.Types.ObjectId, ref: 'Game', default: null },
}, { timestamps: true });

bingoCardSchema.index({ cardNumber: 1 });
bingoCardSchema.index({ takenBy: 1 });
bingoCardSchema.index({ gameId: 1 });

bingoCardSchema.virtual('isTaken').get(function () {
  return this.takenBy !== null;
});

bingoCardSchema.methods.toPublic = function (userId) {
  return {
    id: this._id,
    cardNumber: this.cardNumber,
    columns: this.columns,
    taken: !!this.takenBy,
    mine: userId && this.takenBy && this.takenBy.toString() === userId.toString(),
  };
};

module.exports = mongoose.model('BingoCard', bingoCardSchema);
