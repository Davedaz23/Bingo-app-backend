require('dotenv').config();
const mongoose = require('mongoose');
const { generate400Cards } = require('./cardGenerator');
const BingoCard = require('../models/BingoCard');
const { connectDB } = require('../config/database');

async function seed() {
  await connectDB();

  const existing = await BingoCard.countDocuments();
  if (existing >= 400) {
    console.log(`✅ Cards already seeded (${existing} cards found)`);
    process.exit(0);
  }

  console.log('🎱 Generating 400 unique bingo cards...');
  const cards = generate400Cards();

  await BingoCard.deleteMany({});
  await BingoCard.insertMany(cards);
  console.log('✅ 400 bingo cards seeded successfully!');
  process.exit(0);
}

seed().catch(err => { console.error(err); process.exit(1); });
