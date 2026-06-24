/**
 * Generates 400 unique, valid bingo cards.
 * Each card is a 5×5 grid stored as columns[col][row].
 * B: 1–15, I: 16–30, N: 31–45 (FREE at row 2), G: 46–60, O: 61–75
 */

const RANGES = [
  [1, 15],   // B
  [16, 30],  // I
  [31, 45],  // N
  [46, 60],  // G
  [61, 75],  // O
];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateColumn(min, max, colIndex) {
  const nums = [];
  for (let n = min; n <= max; n++) nums.push(n);
  const col = shuffle(nums).slice(0, 5);
  // N column (index 2): set middle cell to null (FREE)
  if (colIndex === 2) col[2] = null;
  return col;
}

function generateCard() {
  return RANGES.map((range, i) => generateColumn(range[0], range[1], i));
}

function cardFingerprint(columns) {
  // Flat array of all non-null numbers as sorted string for uniqueness check
  return columns.flat().filter(n => n !== null).sort((a, b) => a - b).join(',');
}

function generate400Cards() {
  const cards = [];
  const seen = new Set();
  const MAX_ATTEMPTS = 100000;
  let attempts = 0;

  while (cards.length < 400 && attempts < MAX_ATTEMPTS) {
    attempts++;
    const columns = generateCard();
    const fp = cardFingerprint(columns);
    if (!seen.has(fp)) {
      seen.add(fp);
      cards.push({ cardNumber: cards.length + 1, columns });
    }
  }

  if (cards.length < 400) {
    throw new Error(`Only generated ${cards.length} unique cards after ${attempts} attempts`);
  }

  return cards;
}

module.exports = { generate400Cards, generateCard };
