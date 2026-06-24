/**
 * Checks all standard bingo win patterns.
 * columns: 5×5 array — columns[col][row], null = FREE
 * calledSet: Set of called numbers
 */

function isMarked(val, calledSet) {
  return val === null || calledSet.has(val); // null = FREE
}

// Get row array: row across all 5 columns
function getRow(columns, row) {
  return columns.map(col => col[row]);
}

function checkWin(columns, calledNumbers) {
  const calledSet = new Set(calledNumbers);

  // Check 5 rows
  for (let r = 0; r < 5; r++) {
    const row = getRow(columns, r);
    if (row.every(v => isMarked(v, calledSet))) {
      return { win: true, pattern: `row_${r}` };
    }
  }

  // Check 5 columns
  for (let c = 0; c < 5; c++) {
    if (columns[c].every(v => isMarked(v, calledSet))) {
      return { win: true, pattern: `col_${c}` };
    }
  }

  // Diagonal top-left → bottom-right
  if ([0,1,2,3,4].every(i => isMarked(columns[i][i], calledSet))) {
    return { win: true, pattern: 'diag_tlbr' };
  }

  // Diagonal top-right → bottom-left
  if ([0,1,2,3,4].every(i => isMarked(columns[i][4-i], calledSet))) {
    return { win: true, pattern: 'diag_trbl' };
  }

  return { win: false, pattern: null };
}

// Check all player cards against called numbers — return first winner
function findWinner(players, calledNumbers) {
  for (const { userId, cardId, columns } of players) {
    const result = checkWin(columns, calledNumbers);
    if (result.win) return { userId, cardId, pattern: result.pattern };
  }
  return null;
}

module.exports = { checkWin, findWinner };
