const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { decryptPayload, encryptResponse } = require('./middleware/encryption');

const authRoutes = require('./routes/auth');
const walletRoutes = require('./routes/wallet');
const gameRoutes = require('./routes/game');
const adminRoutes = require('./routes/admin');
const telegramRoutes = require('./routes/telegram');

const app = express();

app.use(helmet());

app.use(cors({
  origin: [
    process.env.FRONTEND_URL,
    'https://web.telegram.org',
    /\.telegram\.org$/,
    /\.ngrok\.io$/, // for local dev tunnels
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
}));

app.use(compression());

// Telegram webhook needs raw body for signature check
app.use('/telegram/webhook', express.json());
app.use('/telegram/webhook', telegramRoutes);

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

app.use('/api/', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: { success: false, message: 'Too many requests' },
  standardHeaders: true,
  legacyHeaders: false,
}));

// Decrypt incoming encrypted payloads
app.use('/api/', decryptPayload);

app.get('/health', (_req, res) => res.json({ status: 'ok', timestamp: Date.now() }));

app.use('/api/auth', authRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/game', gameRoutes);
app.use('/api/admin', adminRoutes);

// Encrypt all API responses
app.use(encryptResponse);

app.use((_req, res) => res.status(404).json({ success: false, message: 'Route not found' }));

app.use((err, _req, res, _next) => {
  const status = err.statusCode || 500;
  const message = process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message;
  res.status(status).json({ success: false, message });
});

module.exports = app;
