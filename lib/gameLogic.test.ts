import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyC4Move,
  applySnakesMove,
  applyTttMove,
  checkC4Winner,
  checkTttWinner,
  computeSnakesNextPosition,
  findC4DropIndex,
  SNAKES_LADDERS_MAP,
  TTT_WIN_LINES,
} from "./gameLogic.ts";

const P1 = "uid-aaa";
const P2 = "uid-bbb";

describe("Tic Tac Toe", () => {
  it("detects all 8 win lines", () => {
    for (const [a, b, c] of TTT_WIN_LINES) {
      const board: (string | null)[] = Array(9).fill(null);
      board[a] = P1;
      board[b] = P1;
      board[c] = P1;
      assert.equal(checkTttWinner(board), P1);
    }
  });

  it("detects a draw when board is full with no winner", () => {
    const drawBoard: (string | null)[] = [
      P1, P2, P1,
      P1, P2, P2,
      P2, P1, P1,
    ];
    assert.equal(checkTttWinner(drawBoard), "draw");
  });

  it("returns null while game is in progress", () => {
    const board: (string | null)[] = [P1, P2, null, null, P1, null, null, null, null];
    assert.equal(checkTttWinner(board), null);
  });

  it("rejects moves on occupied or out-of-bounds cells and toggles turn", () => {
    const board: (string | null)[] = Array(9).fill(null);
    const m1 = applyTttMove(board, 4, P1, P1, P2);
    assert.ok(m1);
    assert.equal(m1.nextTurnUid, P2);
    assert.equal(applyTttMove(m1.board, 4, P2, P1, P2), null);
    assert.equal(applyTttMove(m1.board, -1, P2, P1, P2), null);
    assert.equal(applyTttMove(m1.board, 9, P2, P1, P2), null);
  });
});

describe("Connect Four", () => {
  it("detects horizontal win", () => {
    const grid: (string | null)[] = Array(42).fill(null);
    for (let c = 2; c <= 5; c++) grid[5 * 7 + c] = P1;
    assert.equal(checkC4Winner(grid), P1);
  });

  it("detects vertical win", () => {
    const grid: (string | null)[] = Array(42).fill(null);
    for (let r = 2; r <= 5; r++) grid[r * 7 + 3] = P2;
    assert.equal(checkC4Winner(grid), P2);
  });

  it("detects diagonal down-right win", () => {
    const grid: (string | null)[] = Array(42).fill(null);
    grid[1 * 7 + 1] = P1;
    grid[2 * 7 + 2] = P1;
    grid[3 * 7 + 3] = P1;
    grid[4 * 7 + 4] = P1;
    assert.equal(checkC4Winner(grid), P1);
  });

  it("detects diagonal up-right win", () => {
    const grid: (string | null)[] = Array(42).fill(null);
    grid[5 * 7 + 0] = P2;
    grid[4 * 7 + 1] = P2;
    grid[3 * 7 + 2] = P2;
    grid[2 * 7 + 3] = P2;
    assert.equal(checkC4Winner(grid), P2);
  });

  it("detects draw when all 42 cells are filled without 4-in-a-row", () => {
    const drawGrid: (string | null)[] = [];
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        const useP1 = (r % 2 === 0) !== (Math.floor(c / 2) % 2 === 1);
        drawGrid.push(useP1 ? P1 : P2);
      }
    }
    assert.equal(drawGrid.length, 42);
    assert.equal(checkC4Winner(drawGrid), "draw");
  });

  it("drops to lowest empty row and rejects full columns", () => {
    let grid: (string | null)[] = Array(42).fill(null);
    for (let i = 0; i < 6; i++) {
      const uid = i % 2 === 0 ? P1 : P2;
      const move = applyC4Move(grid, 0, uid, P1, P2);
      assert.ok(move);
      grid = move.grid;
      assert.equal(grid[(5 - i) * 7], uid);
    }
    assert.equal(findC4DropIndex(grid, 0), -1);
    assert.equal(applyC4Move(grid, 0, P1, P1, P2), null);
  });
});

describe("Snakes & Ladders", () => {
  it("climbs ladders and slides down snakes", () => {
    for (const [start, dest] of Object.entries(SNAKES_LADDERS_MAP)) {
      const startNum = Number(start);
      // Roll 1 from startNum - 1 lands on startNum and triggers the jump
      assert.equal(computeSnakesNextPosition(startNum - 1, 1), dest);
    }
  });

  it("requires exact 100 to win and bounces/stays on overshoot", () => {
    assert.equal(computeSnakesNextPosition(97, 5), 97);
    assert.equal(computeSnakesNextPosition(97, 3), 100);
  });

  it("declares winner at 100 and switches turn otherwise", () => {
    const ongoing = applySnakesMove({ [P1]: 1, [P2]: 1 }, P1, 2, P1, P2);
    assert.equal(ongoing.positions[P1], 3);
    assert.equal(ongoing.winner, null);
    assert.equal(ongoing.nextTurnUid, P2);

    const won = applySnakesMove({ [P1]: 96, [P2]: 50 }, P1, 4, P1, P2);
    assert.equal(won.positions[P1], 100);
    assert.equal(won.winner, P1);
    assert.equal(won.nextTurnUid, P1);
  });
});
