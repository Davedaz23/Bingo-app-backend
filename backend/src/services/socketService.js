const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Game = require('../models/Game');
const BingoCard = require('../models/BingoCard');
const { checkWin } = require('./bingoEngine');
const logger = require('../utils/logger');

let io;
const onlinePlayers = new Map(); // userId → { socketId, name, cardId }

function initSocket(server) {
  io = new Server(server, {
    cors: {
      origin: [process.env.FRONTEND_URL, 'https://web.telegram.org', /\.telegram\.org$/],
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 10000,
  });

  // Auth middleware for socket
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('name role banned');
      if (!user || user.banned) return next(new Error('Unauthorized'));
      socket.userId = decoded.id;
      socket.userName = user.name;
      socket.userRole = user.role;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const uid = socket.userId;
    onlinePlayers.set(uid, { socketId: socket.id, name: socket.userName, cardId: null });
    logger.info(`🟢 ${socket.userName} connected (${socket.id})`);

    // Join game room
    socket.join('game_room');

    // Broadcast updated presence
    broadcastPresence();

    // Send current game state to the new joiner
    emitCurrentState(socket);

    // Player selects a card
    socket.on('select_card', async ({ cardId }, cb) => {
      try {
        const result = await handleCardSelect(uid, cardId);
        if (result.success) {
          onlinePlayers.get(uid).cardId = cardId;
          // Broadcast updated card status to all
          io.to('game_room').emit('card_updated', {
            cardId,
            taken: true,
            takenByName: socket.userName,
          });
          broadcastPresence();
        }
        cb?.(result);
      } catch (err) {
        cb?.({ success: false, message: err.message });
      }
    });

    // Player releases card
    socket.on('release_card', async ({ cardId }, cb) => {
      try {
        const result = await handleCardRelease(uid, cardId);
        if (result.success) {
          if (onlinePlayers.get(uid)) onlinePlayers.get(uid).cardId = null;
          io.to('game_room').emit('card_updated', { cardId, taken: false });
          broadcastPresence();
        }
        cb?.(result);
      } catch (err) {
        cb?.({ success: false, message: err.message });
      }
    });

    // Admin: manually call a number
    socket.on('admin_call_number', async ({ number }, cb) => {
      if (socket.userRole !== 'admin') return cb?.({ success: false, message: 'Unauthorized' });
      try {
        await callNumber(number, 'manual');
        cb?.({ success: true });
      } catch (err) {
        cb?.({ success: false, message: err.message });
      }
    });

    // Admin: start game
    socket.on('admin_start_game', async (_data, cb) => {
      if (socket.userRole !== 'admin') return cb?.({ success: false });
      try {
        await startGame();
        cb?.({ success: true });
      } catch (err) {
        cb?.({ success: false, message: err.message });
      }
    });

    // Admin: reset game
    socket.on('admin_reset_game', async (_data, cb) => {
      if (socket.userRole !== 'admin') return cb?.({ success: false });
      try {
        await resetGame();
        cb?.({ success: true });
      } catch (err) {
        cb?.({ success: false, message: err.message });
      }
    });

    socket.on('disconnect', () => {
      onlinePlayers.delete(uid);
      logger.info(`🔴 ${socket.userName} disconnected`);
      broadcastPresence();
    });
  });

  return io;
}

function broadcastPresence() {
  const players = Array.from(onlinePlayers.entries()).map(([uid, info]) => ({
    userId: uid,
    name: info.name,
    cardId: info.cardId,
    online: true,
  }));
  io.to('game_room').emit('presence_update', { players, count: players.length });
}

async function emitCurrentState(socket) {
  const game = await Game.findOne({ status: { $in: ['waiting', 'live'] } }).lean();
  if (game) {
    socket.emit('game_state', {
      gameId: game._id,
      gameNumber: game.gameNumber,
      status: game.status,
      calledNumbers: game.calledNumbers,
      currentCall: game.currentCall,
      entryFee: game.entryFee,
      prizePool: game.prizePool,
      playerCount: game.players.length,
    });
  }
}

let callTimer = null;

async function startGame() {
  // Don't start if a game is already live
  const active = await Game.findOne({ status: 'live' });
  if (active) throw new Error('A game is already in progress');

  const { getConfig } = require('../models/Config');
  const entryFee = await getConfig('entry_fee') || 50;
  const callInterval = await getConfig('call_interval_seconds') || 5;
  const autoCall = await getConfig('auto_call') ?? true;

  const lastGame = await Game.findOne().sort({ gameNumber: -1 });
  const gameNumber = (lastGame?.gameNumber || 0) + 1;

  const game = await Game.create({
    gameNumber,
    status: 'live',
    entryFee,
    callIntervalSeconds: callInterval,
    autoCall,
    startedAt: new Date(),
    calledNumbers: [],
  });

  const numbers = shuffle75();
  let idx = 0;

  io.to('game_room').emit('game_started', {
    gameId: game._id,
    gameNumber,
    entryFee,
    callIntervalSeconds: callInterval,
  });

  if (autoCall) {
    clearInterval(callTimer);
    callTimer = setInterval(async () => {
      if (idx >= numbers.length) { clearInterval(callTimer); return; }
      await callNumber(numbers[idx], 'auto', game._id);
      idx++;
    }, callInterval * 1000);
  }
}

async function callNumber(number, source = 'auto', gameId) {
  const game = gameId
    ? await Game.findById(gameId)
    : await Game.findOne({ status: 'live' });

  if (!game) return;
  if (game.calledNumbers.includes(number)) return;

  game.calledNumbers.push(number);
  game.currentCall = number;
  await game.save();

  io.to('game_room').emit('number_called', {
    number,
    calledNumbers: game.calledNumbers,
    source,
    gameId: game._id,
  });

  // Check for winners among all players with cards
  await checkAllWinners(game);
}

async function checkAllWinners(game) {
  if (game.status !== 'live') return;

  const cards = await BingoCard.find({ gameId: game._id, takenBy: { $ne: null } }).lean();
  for (const card of cards) {
    const { win, pattern } = require('./bingoEngine').checkWin(card.columns, game.calledNumbers);
    if (win) {
      game.status = 'ended';
      game.winner = card.takenBy;
      game.winnerCard = card._id;
      game.winningPattern = pattern;
      const prize = Math.floor(game.prizePool * (1 - game.houseFeePercent / 100));
      game.prizeAmount = prize;
      game.endedAt = new Date();
      await game.save();

      clearInterval(callTimer);

      const winner = await User.findById(card.takenBy);
      if (winner) {
        winner.balance += prize;
        winner.totalWon += prize;
        await winner.save();

        const Transaction = require('../models/Transaction');
        await Transaction.create({
          user: winner._id,
          type: 'prize',
          amount: prize,
          balanceBefore: winner.balance - prize,
          balanceAfter: winner.balance,
          description: `Prize: Game #${game.gameNumber}`,
          reference: `prize_${game._id}`,
          relatedGame: game._id,
        });
      }

      io.to('game_room').emit('game_won', {
        winnerId: card.takenBy,
        winnerName: winner?.name || 'Unknown',
        cardNumber: card.cardNumber,
        pattern,
        prizeAmount: prize,
        calledNumbers: game.calledNumbers,
      });

      break;
    }
  }
}

async function resetGame() {
  clearInterval(callTimer);
  await Game.updateMany({ status: { $in: ['waiting', 'live'] } }, { status: 'ended', endedAt: new Date() });
  await BingoCard.updateMany({}, { takenBy: null, takenAt: null, gameId: null });
  onlinePlayers.forEach(p => { p.cardId = null; });
  io.to('game_room').emit('game_reset', {});
  broadcastPresence();
}

async function handleCardSelect(userId, cardId) {
  const card = await BingoCard.findOne({ cardNumber: cardId });
  if (!card) return { success: false, message: 'Card not found' };
  if (card.takenBy && card.takenBy.toString() !== userId.toString()) {
    return { success: false, message: 'Card already taken' };
  }
  // Release any previously held card
  await BingoCard.updateOne({ takenBy: userId }, { takenBy: null, takenAt: null, gameId: null });

  const game = await Game.findOne({ status: { $in: ['waiting', 'live'] } });
  card.takenBy = userId;
  card.takenAt = new Date();
  card.gameId = game?._id || null;
  await card.save();

  if (game && !game.players.find(p => p.user.toString() === userId.toString())) {
    game.players.push({ user: userId, card: card._id });
    game.prizePool = game.players.length * game.entryFee;
    await game.save();
    io.to('game_room').emit('prize_pool_updated', { prizePool: game.prizePool, playerCount: game.players.length });
  }

  return { success: true, cardNumber: cardId };
}

async function handleCardRelease(userId, cardId) {
  const card = await BingoCard.findOne({ cardNumber: cardId, takenBy: userId });
  if (!card) return { success: false, message: 'Card not yours' };
  card.takenBy = null;
  card.takenAt = null;
  card.gameId = null;
  await card.save();
  return { success: true };
}

function shuffle75() {
  const nums = Array.from({ length: 75 }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  return nums;
}

function getIO() { return io; }

module.exports = { initSocket, getIO, callNumber, startGame, resetGame };
