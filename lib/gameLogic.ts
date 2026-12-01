/**
 * Pure, deterministic game logic helpers shared between UI and unit tests.
 * No Firebase or React dependencies.
 */

export const SNAKES_LADDERS_MAP: Record<number, number> = {
  // Ladders (Climb up)
  4: 14,
  9: 31,
  20: 38,
  28: 84,
  40: 59,
  51: 67,
  63: 81,
  71: 91,
  // Snakes (Slide down)
  17: 7,
  54: 34,
  62: 19,
  64: 60,
  87: 24,
  93: 73,
  95: 75,
  99: 78,
};

/**
 * Deterministically assigns Player 1 and Player 2 by sorting Firebase UIDs.
 */
export function getSortedPlayerUids(
  userIds?: string[],
  fallbackUid?: string,
  partnerUid?: string
): { player1Uid: string; player2Uid: string } {
  const sorted = userIds ? [...userIds].sort() : [];
  return {
    player1Uid: sorted[0] || fallbackUid || "",
    player2Uid: sorted[1] || partnerUid || "",
  };
}

/**
 * Returns the other player's UID given the current turn UID.
 */
export function getOtherPlayerUid(
  currentUid: string,
  player1Uid: string,
  player2Uid: string
): string {
  return currentUid === player1Uid ? player2Uid : player1Uid;
}

// --- TIC TAC TOE ---

export const TTT_WIN_LINES: readonly [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/**
 * Checks a 9-cell Tic Tac Toe board for a winner UID, "draw", or null.
 */
export function checkTttWinner(board: (string | null)[]): string | null {
  for (const [a, b, c] of TTT_WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  if (board.every((cell) => cell !== null)) return "draw";
  return null;
}

/**
 * Validates and applies a Tic Tac Toe move. Returns null if illegal.
 */
export function applyTttMove(
  board: (string | null)[],
  cellIdx: number,
  uid: string,
  player1Uid: string,
  player2Uid: string
): { board: (string | null)[]; winner: string | null; nextTurnUid: string } | null {
  if (cellIdx < 0 || cellIdx >= 9 || board[cellIdx] !== null) return null;
  const nextBoard = [...board];
  nextBoard[cellIdx] = uid;
  const winner = checkTttWinner(nextBoard);
  const nextTurnUid = winner ? uid : getOtherPlayerUid(uid, player1Uid, player2Uid);
  return { board: nextBoard, winner, nextTurnUid };
}

// --- CONNECT FOUR ---

export const C4_ROWS = 6;
export const C4_COLS = 7;

/**
 * Finds the lowest empty flat index in a Connect Four column (0..6), or -1 if full/invalid.
 */
export function findC4DropIndex(board: (string | null)[], colIdx: number): number {
  if (colIdx < 0 || colIdx >= C4_COLS) return -1;
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    const idx = r * C4_COLS + colIdx;
    if (!board[idx]) return idx;
  }
  return -1;
}

/**
 * Checks a flat 42-cell Connect Four board for a winner UID, "draw", or null.
 */
export function checkC4Winner(board: (string | null)[]): string | null {
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const val = board[r * C4_COLS + c];
      if (!val) continue;

      // Horizontal (right)
      if (
        c + 3 < C4_COLS &&
        val === board[r * C4_COLS + c + 1] &&
        val === board[r * C4_COLS + c + 2] &&
        val === board[r * C4_COLS + c + 3]
      ) {
        return val;
      }
      // Vertical (down)
      if (
        r + 3 < C4_ROWS &&
        val === board[(r + 1) * C4_COLS + c] &&
        val === board[(r + 2) * C4_COLS + c] &&
        val === board[(r + 3) * C4_COLS + c]
      ) {
        return val;
      }
      // Diagonal Down-Right
      if (
        r + 3 < C4_ROWS &&
        c + 3 < C4_COLS &&
        val === board[(r + 1) * C4_COLS + c + 1] &&
        val === board[(r + 2) * C4_COLS + c + 2] &&
        val === board[(r + 3) * C4_COLS + c + 3]
      ) {
        return val;
      }
      // Diagonal Up-Right
      if (
        r - 3 >= 0 &&
        c + 3 < C4_COLS &&
        val === board[(r - 1) * C4_COLS + c + 1] &&
        val === board[(r - 2) * C4_COLS + c + 2] &&
        val === board[(r - 3) * C4_COLS + c + 3]
      ) {
        return val;
      }
    }
  }

  if (board.every((cell) => cell !== null && cell !== undefined)) return "draw";
  return null;
}

/**
 * Validates and applies a Connect Four disc drop. Returns null if the column is full or invalid.
 */
export function applyC4Move(
  board: (string | null)[],
  colIdx: number,
  uid: string,
  player1Uid: string,
  player2Uid: string
): { grid: (string | null)[]; winner: string | null; nextTurnUid: string } | null {
  const normalized =
    Array.isArray(board) && board.length === C4_ROWS * C4_COLS
      ? [...board]
      : Array(C4_ROWS * C4_COLS).fill(null);

  const targetIdx = findC4DropIndex(normalized, colIdx);
  if (targetIdx === -1) return null;

  normalized[targetIdx] = uid;
  const winner = checkC4Winner(normalized);
  const nextTurnUid = winner ? uid : getOtherPlayerUid(uid, player1Uid, player2Uid);
  return { grid: normalized, winner, nextTurnUid };
}

// --- SNAKES & LADDERS ---

/**
 * Computes the next position on a 1..100 Snakes & Ladders board.
 * Rolls exceeding 100 leave the player on their current square (exact-100 rule).
 */
export function computeSnakesNextPosition(currentPos: number, roll: number): number {
  let nextPos = currentPos + roll;
  if (nextPos > 100) {
    nextPos = currentPos;
  }
  if (SNAKES_LADDERS_MAP[nextPos] !== undefined) {
    nextPos = SNAKES_LADDERS_MAP[nextPos];
  }
  return nextPos;
}

/**
 * Applies a dice roll for `uid` and returns updated positions, winner, and next turn UID.
 */
export function applySnakesMove(
  positions: Record<string, number>,
  uid: string,
  roll: number,
  player1Uid: string,
  player2Uid: string
): { positions: Record<string, number>; winner: string | null; nextTurnUid: string } {
  const currentPos = positions[uid] || 1;
  const nextPos = computeSnakesNextPosition(currentPos, roll);
  const winner = nextPos === 100 ? uid : null;
  const nextTurnUid = winner ? uid : getOtherPlayerUid(uid, player1Uid, player2Uid);

  return {
    positions: { ...positions, [uid]: nextPos },
    winner,
    nextTurnUid,
  };
}

// --- COMPATIBILITY QUIZ ---

/**
 * Computes integer percentage (0..100) of matching answers across all questions.
 */
export function computeQuizCompatibilityScore(
  myAnswers: Record<number, number>,
  partnerAnswers: Record<number, number>,
  questionIds: number[]
): number {
  if (questionIds.length === 0) return 0;
  let matchCount = 0;
  for (const id of questionIds) {
    if (myAnswers[id] !== undefined && myAnswers[id] === partnerAnswers[id]) {
      matchCount += 1;
    }
  }
  return Math.round((matchCount / questionIds.length) * 100);
}
