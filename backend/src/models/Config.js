const mongoose = require('mongoose');

const configSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  description: { type: String },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

const Config = mongoose.model('Config', configSchema);

// Default configs
const DEFAULTS = [
  { key: 'entry_fee', value: 50, description: 'Entry fee per game in Birr' },
  { key: 'registration_bonus', value: 50, description: 'Bonus given on first registration' },
  { key: 'house_fee_percent', value: 10, description: 'House fee percentage of prize pool' },
  { key: 'max_players', value: 400, description: 'Maximum players per game' },
  { key: 'call_interval_seconds', value: 5, description: 'Seconds between auto number calls' },
  { key: 'auto_call', value: true, description: 'Auto call numbers' },
  { key: 'allow_card_change', value: false, description: 'Allow card change after game starts' },
  { key: 'min_deposit', value: 20, description: 'Minimum deposit in Birr' },
  { key: 'min_withdrawal', value: 50, description: 'Minimum withdrawal in Birr' },
  { key: 'deposits_enabled', value: true, description: 'Enable deposits' },
  { key: 'withdrawals_enabled', value: true, description: 'Enable withdrawals' },
];

async function initConfigs() {
  for (const cfg of DEFAULTS) {
    await Config.findOneAndUpdate({ key: cfg.key }, { $setOnInsert: cfg }, { upsert: true });
  }
}

async function getConfig(key) {
  const doc = await Config.findOne({ key });
  return doc ? doc.value : null;
}

async function setConfig(key, value, userId) {
  return Config.findOneAndUpdate(
    { key },
    { value, updatedBy: userId },
    { upsert: true, new: true }
  );
}

module.exports = { Config, initConfigs, getConfig, setConfig };
