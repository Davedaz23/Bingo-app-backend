const BingoCard = require('../models/BingoCard');
const Game = require('../models/Game');

exports.getCards = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 100);
    const skip = (page - 1) * limit;

    const cards = await BingoCard.find()
      .select('cardNumber takenBy')
      .sort({ cardNumber: 1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const userId = req.user._id.toString();
    const result = cards.map(c => ({
      cardNumber: c.cardNumber,
      taken: !!c.takenBy,
      mine: c.takenBy && c.takenBy.toString() === userId,
    }));

    res.json({ success: true, cards: result, page, total: 400 });
  } catch (err) { next(err); }
};

exports.getCard = async (req, res, next) => {
  try {
    const { cardNumber } = req.params;
    const card = await BingoCard.findOne({ cardNumber: parseInt(cardNumber) });
    if (!card) return res.status(404).json({ success: false, message: 'Card not found' });
    res.json({ success: true, card: card.toPublic(req.user._id) });
  } catch (err) { next(err); }
};

exports.selectCard = async (req, res, next) => {
  try {
    const { cardNumber } = req.body;
    const userId = req.user._id;

    const card = await BingoCard.findOne({ cardNumber: parseInt(cardNumber) });
    if (!card) return res.status(404).json({ success: false, message: 'Card not found' });
    if (card.takenBy && card.takenBy.toString() !== userId.toString()) {
      return res.status(409).json({ success: false, message: 'Card is already taken by another player' });
    }

    // Release previous card
    await BingoCard.updateOne(
      { takenBy: userId },
      { $set: { takenBy: null, takenAt: null, gameId: null } }
    );

    const game = await Game.findOne({ status: { $in: ['waiting', 'live'] } });

    // Check config: allow card change mid-game?
    if (game?.status === 'live') {
      const { getConfig } = require('../models/Config');
      const allowed = await getConfig('allow_card_change');
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'Card changes not allowed during live game' });
      }
    }

    card.takenBy = userId;
    card.takenAt = new Date();
    card.gameId = game?._id || null;
    await card.save();

    res.json({ success: true, message: `Card #${cardNumber} selected`, cardNumber });
  } catch (err) { next(err); }
};

exports.releaseCard = async (req, res, next) => {
  try {
    const { cardNumber } = req.body;
    const result = await BingoCard.findOneAndUpdate(
      { cardNumber: parseInt(cardNumber), takenBy: req.user._id },
      { $set: { takenBy: null, takenAt: null, gameId: null } }
    );
    if (!result) return res.status(404).json({ success: false, message: 'Card not yours or not found' });
    res.json({ success: true, message: `Card #${cardNumber} released` });
  } catch (err) { next(err); }
};

exports.getCurrentGame = async (req, res, next) => {
  try {
    const game = await Game.findOne({ status: { $in: ['waiting', 'live'] } })
      .select('gameNumber status calledNumbers currentCall entryFee prizePool players startedAt callIntervalSeconds autoCall')
      .lean();
    res.json({ success: true, game: game || null });
  } catch (err) { next(err); }
};
