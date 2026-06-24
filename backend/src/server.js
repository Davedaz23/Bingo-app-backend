require('dotenv').config();
const http = require('http');
const app = require('./app');
const { initSocket } = require('./services/socketService');
const { connectDB } = require('./config/database');
const { initConfigs } = require('./models/Config');
const { registerWebhook } = require('./services/telegramService');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 4000;

async function start() {
  await connectDB();
  await initConfigs();

  // Auto-seed 400 cards on first run
  const BingoCard = require('./models/BingoCard');
  const cardCount = await BingoCard.countDocuments();
  if (cardCount < 400) {
    logger.info('Seeding 400 bingo cards...');
    const { generate400Cards } = require('./utils/cardGenerator');
    const cards = generate400Cards();
    await BingoCard.deleteMany({});
    await BingoCard.insertMany(cards);
    logger.info('400 cards seeded.');
  }

  // Seed dev users for non-production environments
  const User = require('./models/User');
  const devUsers = [
    { phone: '+251912345678', password: 'admin123', name: 'Dev Player', role: 'player', balance: 5000 },
    { phone: '+251911111111', password: 'admin123', name: 'Dev Admin', role: 'admin', balance: 10000 },
  ];
  for (const u of devUsers) {
    const exists = await User.findOne({ phone: u.phone });
    if (!exists) {
      await User.create(u);
      logger.info(`Dev user created: ${u.phone} (${u.role})`);
    }
  }

  const server = http.createServer(app);
  initSocket(server);

  server.listen(PORT, async () => {
    logger.info(`🎱 Bingo server running on port ${PORT} (${process.env.NODE_ENV})`);

    // Auto-start game in dev mode for testing
    if (process.env.NODE_ENV === 'development') {
      const { startGame: autoStart } = require('./services/socketService');
      setTimeout(async () => {
        try {
          await autoStart();
          logger.info('🎯 Dev game auto-started');
        } catch (err) {
          logger.warn('Auto-start skipped (game may already be running):', err.message);
        }
      }, 1000);
    }

    // Register Telegram webhook in production
    if (process.env.NODE_ENV === 'production' && process.env.MINI_APP_URL) {
      const webhookUrl = `${process.env.MINI_APP_URL.replace(/\/$/, '')}/telegram/webhook`;
      await registerWebhook(webhookUrl);
    }
  });

  process.on('unhandledRejection', (err) => {
    logger.error('Unhandled rejection:', err);
    server.close(() => process.exit(1));
  });
  process.on('SIGTERM', () => {
    logger.info('SIGTERM received — closing');
    server.close(() => process.exit(0));
  });
}

start();
