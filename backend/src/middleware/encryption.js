const crypto = require('crypto');
const logger = require('../utils/logger');

const ALGORITHM = 'aes-256-gcm';
const KEY = Buffer.from(process.env.ENCRYPTION_KEY || '0'.repeat(64), 'hex');
const IV_LENGTH = 12; // 96-bit IV for GCM

// Encrypt arbitrary data → { iv, ciphertext, tag }
function encrypt(plaintext) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
  const data = typeof plaintext === 'string' ? plaintext : JSON.stringify(plaintext);
  const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('hex'),
    ciphertext: encrypted.toString('hex'),
    tag: tag.toString('hex'),
  };
}

// Decrypt { iv, ciphertext, tag } → parsed object or string
function decrypt(payload) {
  const { iv, ciphertext, tag } = payload;
  const decipher = crypto.createDecipheriv(ALGORITHM, KEY, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'hex')),
    decipher.final(),
  ]);
  const text = decrypted.toString('utf8');
  try { return JSON.parse(text); } catch { return text; }
}

// Express middleware — decrypt incoming { data: { iv, ciphertext, tag } }
function decryptPayload(req, _res, next) {
  if (!req.body || !req.body.data) return next();
  if (process.env.NODE_ENV === 'test') return next(); // skip in tests

  try {
    req.body = decrypt(req.body.data);
    next();
  } catch (err) {
    logger.warn('Payload decryption failed:'+err.message, err);
    return _res.status(400).json({ success: false, message: 'Invalid payload' });
  }
}

// Express middleware — encrypt outgoing responses
function encryptResponse(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (process.env.NODE_ENV === 'test' || req.path === '/health') {
      return originalJson(body);
    }
    return originalJson({ data: encrypt(body) });
  };
  next();
}

module.exports = { encrypt, decrypt, decryptPayload, encryptResponse };
