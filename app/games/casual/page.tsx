"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import {
  TicTacToeState,
  ConnectFourState,
  SnakesLaddersState,
} from "@/lib/gameSchemas";
import {
  SNAKES_LADDERS_MAP,
  applyC4Move,
  applySnakesMove,
  applyTttMove,
  getSortedPlayerUids,
} from "@/lib/gameLogic";
import {
  isOfflineOrNetworkError,
  OFFLINE_MOVE_ERROR,
  subscribeToGameDoc,
} from "@/lib/gameFirestore";
import WaitingForPartner from "@/components/WaitingForPartner";
import { Grid, Heart, Sparkles, RefreshCw, ArrowLeft, Dices } from "lucide-react";
import Link from "next/link";

type SubGame = "tictactoe" | "connectfour" | "snakesladders";

export default function CasualGamesPage() {
  const { user, couple, userProfile, partnerProfile, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<SubGame>("tictactoe");

  const [tttState, setTttState] = useState<TicTacToeState | null>(null);
  const [c4State, setC4State] = useState<ConnectFourState | null>(null);
  const [snakesState, setSnakesState] = useState<SnakesLaddersState | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tttVersionRef = useRef<number>(0);
  const c4VersionRef = useRef<number>(0);
  const snakesVersionRef = useRef<number>(0);

  const myName = userProfile?.displayName || userProfile?.email?.split("@")[0] || "You";
  const partnerName = partnerProfile?.displayName || partnerProfile?.email?.split("@")[0] || "Partner";
  const coupleId = couple?.id;
  const userUid = user?.uid;
  const partnerUid = couple?.userIds.find((id) => id !== userUid);

  // Deterministic Player 1 & Player 2 sorting across both clients
  const { player1Uid, player2Uid } = getSortedPlayerUids(couple?.userIds, userUid, partnerUid);

  const player1Name = userUid === player1Uid ? myName : partnerName;
  const player2Name = userUid === player2Uid ? myName : partnerName;

  // Subscribe to Tic Tac Toe State
  useEffect(() => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid) return;
    const ref = doc(db, "couples", coupleId, "games", "ticTacToe");
    return subscribeToGameDoc<TicTacToeState>(
      ref,
      tttVersionRef,
      () => ({
        board: Array(9).fill(null),
        currentTurnUid: player1Uid,
        winner: null,
        scores: { [player1Uid]: 0, [player2Uid]: 0 },
        version: 1,
      }),
      (data) => {
        setErrorMsg(null);
        setTttState(data);
      },
      setErrorMsg
    );
  }, [coupleId, userUid, player1Uid, player2Uid]);

  // Subscribe to Connect Four State
  useEffect(() => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid) return;
    const ref = doc(db, "couples", coupleId, "games", "connectFour");
    return subscribeToGameDoc<ConnectFourState>(
      ref,
      c4VersionRef,
      () => ({
        grid: Array(42).fill(null),
        currentTurnUid: player1Uid,
        winner: null,
        scores: { [player1Uid]: 0, [player2Uid]: 0 },
        version: 1,
      }),
      (data) => {
        setErrorMsg(null);
        setC4State({
          ...data,
          grid: Array.isArray(data.grid) && data.grid.length === 42 ? data.grid : Array(42).fill(null),
        });
      },
      setErrorMsg
    );
  }, [coupleId, userUid, player1Uid, player2Uid]);

  // Subscribe to Snakes & Ladders State
  useEffect(() => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid) return;
    const ref = doc(db, "couples", coupleId, "games", "snakesLadders");
    return subscribeToGameDoc<SnakesLaddersState>(
      ref,
      snakesVersionRef,
      () => ({
        positions: { [player1Uid]: 1, [player2Uid]: 1 },
        currentTurnUid: player1Uid,
        lastDiceRoll: null,
        winner: null,
        version: 1,
      }),
      (data) => {
        setErrorMsg(null);
        setSnakesState(data);
      },
      setErrorMsg
    );
  }, [coupleId, userUid, player1Uid, player2Uid]);

  // --- TIC TAC TOE LOGIC ---
  const handleTttCellClick = async (cellIdx: number) => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid || !tttState || tttState.winner || tttState.board[cellIdx] || isSubmitting) return;
    if (tttState.currentTurnUid !== userUid) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    const ref = doc(db, "couples", coupleId, "games", "ticTacToe");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as TicTacToeState;

        if (data.winner || data.currentTurnUid !== userUid) return;

        const move = applyTttMove(data.board, cellIdx, userUid, player1Uid, player2Uid);
        if (!move) return;

        const newScores = { ...(data.scores || {}) };
        if (move.winner && move.winner !== "draw") {
          newScores[move.winner] = (newScores[move.winner] || 0) + 1;
        }

        tx.set(ref, {
          board: move.board,
          currentTurnUid: move.nextTurnUid,
          winner: move.winner,
          scores: newScores,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("TicTacToe handleTttCellClick error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not make move, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetTtt = async () => {
    if (!coupleId || !player1Uid || !player2Uid || !tttState || isSubmitting) return;

    const expectedVersion = tttState.version ?? 0;
    setIsSubmitting(true);
    setErrorMsg(null);
    const ref = doc(db, "couples", coupleId, "games", "ticTacToe");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as TicTacToeState;

        // Idempotent guard if both players tap Reset/Play Again at once.
        if ((data.version ?? 0) !== expectedVersion) return;

        tx.set(ref, {
          board: Array(9).fill(null),
          currentTurnUid: player1Uid,
          winner: null,
          scores: data.scores || { [player1Uid]: 0, [player2Uid]: 0 },
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("TicTacToe handleResetTtt error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not reset game, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- CONNECT FOUR LOGIC (Flat 42-Element Matrix) ---
  const handleC4ColumnClick = async (colIdx: number) => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid || !c4State || c4State.winner || isSubmitting) return;
    if (c4State.currentTurnUid !== userUid) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    const ref = doc(db, "couples", coupleId, "games", "connectFour");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as ConnectFourState;

        if (data.winner || data.currentTurnUid !== userUid) return;

        const move = applyC4Move(data.grid, colIdx, userUid, player1Uid, player2Uid);
        if (!move) return;

        const newScores = { ...(data.scores || {}) };
        if (move.winner && move.winner !== "draw") {
          newScores[move.winner] = (newScores[move.winner] || 0) + 1;
        }

        tx.set(ref, {
          grid: move.grid,
          currentTurnUid: move.nextTurnUid,
          winner: move.winner,
          scores: newScores,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("ConnectFour handleC4ColumnClick error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not drop disc, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetC4 = async () => {
    if (!coupleId || !player1Uid || !player2Uid || !c4State || isSubmitting) return;

    const expectedVersion = c4State.version ?? 0;
    setIsSubmitting(true);
    setErrorMsg(null);
    const ref = doc(db, "couples", coupleId, "games", "connectFour");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as ConnectFourState;

        if ((data.version ?? 0) !== expectedVersion) return;

        tx.set(ref, {
          grid: Array(42).fill(null),
          currentTurnUid: player1Uid,
          winner: null,
          scores: data.scores || { [player1Uid]: 0, [player2Uid]: 0 },
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("ConnectFour handleResetC4 error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not reset board, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- SNAKES & LADDERS LOGIC ---
  const handleRollDice = async () => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid || !snakesState || snakesState.winner || isSubmitting) return;
    if (snakesState.currentTurnUid !== userUid) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    const ref = doc(db, "couples", coupleId, "games", "snakesLadders");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as SnakesLaddersState;

        if (data.winner || data.currentTurnUid !== userUid) return;

        const roll = Math.floor(Math.random() * 6) + 1;
        const move = applySnakesMove(data.positions || {}, userUid, roll, player1Uid, player2Uid);

        tx.set(ref, {
          positions: move.positions,
          currentTurnUid: move.nextTurnUid,
          lastDiceRoll: roll,
          winner: move.winner,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("SnakesLadders handleRollDice error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not roll dice, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSnakes = async () => {
    if (!coupleId || !player1Uid || !player2Uid || !snakesState || isSubmitting) return;

    const expectedVersion = snakesState.version ?? 0;
    setIsSubmitting(true);
    setErrorMsg(null);
    const ref = doc(db, "couples", coupleId, "games", "snakesLadders");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data() as SnakesLaddersState;

        if ((data.version ?? 0) !== expectedVersion) return;

        tx.set(ref, {
          positions: { [player1Uid]: 1, [player2Uid]: 1 },
          currentTurnUid: player1Uid,
          lastDiceRoll: null,
          winner: null,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("SnakesLadders handleResetSnakes error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not reset game, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || !user || !couple) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-rose-300">
        <p className="font-medium animate-pulse">Loading Arcade Games...</p>
      </div>
    );
  }

  // Turn status indicators
  const isMyTttTurn = tttState?.currentTurnUid === user.uid;
  const tttTurnName = tttState?.currentTurnUid === player1Uid ? player1Name : player2Name;

  const isMyC4Turn = c4State?.currentTurnUid === user.uid;
  const c4TurnName = c4State?.currentTurnUid === player1Uid ? player1Name : player2Name;

  const isMySnakesTurn = snakesState?.currentTurnUid === user.uid;
  const snakesTurnName = snakesState?.currentTurnUid === player1Uid ? player1Name : player2Name;

  return (
    <WaitingForPartner>
      <div className="space-y-8 relative z-10 max-w-4xl mx-auto">
        <div className="flex items-center justify-between">
          <Link
            href="/games"
            className="inline-flex items-center space-x-2 text-xs font-semibold text-rose-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Games</span>
          </Link>

          <div className="px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-200">
            Arcade Hub
          </div>
        </div>

        {/* Sub-Game Selector Tabs */}
        <div className="flex bg-wine-950/80 p-1.5 rounded-2xl border border-rose-500/20">
          <button
            onClick={() => setActiveTab("tictactoe")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "tictactoe"
                ? "bg-gradient-to-r from-rose-600 to-wine-700 text-white shadow-glow"
                : "text-rose-300/70 hover:text-white"
            }`}
          >
            Tic Tac Toe
          </button>
          <button
            onClick={() => setActiveTab("connectfour")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "connectfour"
                ? "bg-gradient-to-r from-rose-600 to-wine-700 text-white shadow-glow"
                : "text-rose-300/70 hover:text-white"
            }`}
          >
            Connect Four
          </button>
          <button
            onClick={() => setActiveTab("snakesladders")}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "snakesladders"
                ? "bg-gradient-to-r from-rose-600 to-wine-700 text-white shadow-glow"
                : "text-rose-300/70 hover:text-white"
            }`}
          >
            Snakes & Ladders
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-950/90 border border-rose-400/40 text-xs font-semibold text-rose-200 text-center">
            {errorMsg}
          </div>
        )}

        {/* 1. TIC TAC TOE */}
        {activeTab === "tictactoe" && (
          <div className="moi-card p-8 text-center space-y-6 max-w-lg mx-auto bg-wine-950/90 border border-rose-500/30 shadow-2xl">
            <div className="flex items-center justify-between text-xs font-bold text-rose-300 border-b border-rose-900/40 pb-3">
              <span>{player1Name} (♥): {tttState?.scores?.[player1Uid] || 0}</span>
              
              <div className={`px-3 py-1 rounded-full text-xs font-extrabold flex items-center space-x-1.5 ${
                isMyTttTurn
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shadow-glow animate-pulse"
                  : "bg-rose-500/20 text-rose-300 border border-rose-400/30"
              }`}>
                <span>{isMyTttTurn ? "Your Turn! 🎯" : `${tttTurnName}'s Turn`}</span>
              </div>

              <span>{player2Name} (★): {tttState?.scores?.[player2Uid] || 0}</span>
            </div>

            {tttState?.winner ? (
              <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-extrabold text-sm space-y-2">
                <p>{tttState.winner === "draw" ? "It's a Draw!" : `${tttState.winner === player1Uid ? player1Name : player2Name} Wins! 🎉`}</p>
                <button onClick={handleResetTtt} disabled={isSubmitting} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-glow disabled:opacity-50">Play Again</button>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3 w-64 h-64 mx-auto">
              {tttState?.board.map((cell, idx) => {
                const isP1 = cell === player1Uid;
                const isP2 = cell === player2Uid;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isSubmitting || Boolean(tttState?.winner) || Boolean(cell) || !isMyTttTurn}
                    onClick={() => handleTttCellClick(idx)}
                    className={`w-full h-full border rounded-2xl flex items-center justify-center text-3xl font-bold transition-all ${
                      isP1
                        ? "bg-rose-600/80 border-rose-400 text-white shadow-glow"
                        : isP2
                        ? "bg-amber-500/80 border-amber-300 text-black shadow-glow"
                        : isMyTttTurn
                        ? "bg-wine-900/60 border-rose-500/30 hover:bg-rose-950/80 cursor-pointer active:scale-95"
                        : "bg-wine-950/60 border-rose-900/20 opacity-70 cursor-not-allowed"
                    }`}
                  >
                    {isP1 ? "♥" : isP2 ? "★" : ""}
                  </button>
                );
              })}
            </div>

            <button onClick={handleResetTtt} disabled={isSubmitting} className="text-xs text-rose-400 underline font-semibold hover:text-white transition-colors disabled:opacity-50">Reset Game</button>
          </div>
        )}

        {/* 2. CONNECT FOUR (Flat 42-Element Matrix) */}
        {activeTab === "connectfour" && (
          <div className="moi-card p-8 text-center space-y-6 max-w-xl mx-auto bg-wine-950/90 border border-rose-500/30 shadow-2xl">
            <div className="flex items-center justify-between text-xs font-bold text-rose-300 border-b border-rose-900/40 pb-3">
              <span className="flex items-center space-x-1">
                <span>{player1Name}</span>
                <span className="text-rose-400 font-extrabold">(🔴):</span>
                <span>{c4State?.scores?.[player1Uid] || 0}</span>
              </span>

              <div className={`px-3 py-1 rounded-full text-xs font-extrabold flex items-center space-x-1.5 ${
                isMyC4Turn
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shadow-glow animate-pulse"
                  : "bg-rose-500/20 text-rose-300 border border-rose-400/30"
              }`}>
                <span>{isMyC4Turn ? "Your Turn! 🎯" : `${c4TurnName}'s Turn`}</span>
              </div>

              <span className="flex items-center space-x-1">
                <span>{player2Name}</span>
                <span className="text-amber-300 font-extrabold">(🟡):</span>
                <span>{c4State?.scores?.[player2Uid] || 0}</span>
              </span>
            </div>

            {c4State?.winner && (
              <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-extrabold text-sm space-y-2">
                <p>
                  {c4State.winner === "draw"
                    ? "It's a Draw!"
                    : `${c4State.winner === player1Uid ? player1Name : player2Name} Wins Connect Four! 🎉`}
                </p>
                <button onClick={handleResetC4} disabled={isSubmitting} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-glow disabled:opacity-50">Play Again</button>
              </div>
            )}

            <div className="grid grid-cols-7 gap-2 p-4 bg-wine-900/80 rounded-3xl border border-rose-500/30">
              {Array.from({ length: 7 }).map((_, colIdx) => (
                <button
                  key={colIdx}
                  type="button"
                  disabled={isSubmitting || Boolean(c4State?.winner) || !isMyC4Turn}
                  onClick={() => handleC4ColumnClick(colIdx)}
                  className={`flex flex-col space-y-2 p-1.5 rounded-2xl transition-all ${
                    isMyC4Turn && !c4State?.winner && !isSubmitting
                      ? "hover:bg-rose-500/20 cursor-pointer active:scale-95"
                      : "cursor-not-allowed opacity-90"
                  }`}
                >
                  {Array.from({ length: 6 }).map((_, rowIdx) => {
                    const idx = rowIdx * 7 + colIdx;
                    const cellOwner = Array.isArray(c4State?.grid) ? c4State.grid[idx] : null;
                    const isP1 = cellOwner === player1Uid;
                    const isP2 = cellOwner === player2Uid;

                    return (
                      <div
                        key={rowIdx}
                        className={`w-9 h-9 md:w-11 md:h-11 rounded-full border border-rose-950 flex items-center justify-center text-base transition-all ${
                          isP1
                            ? "bg-rose-500 shadow-glow text-white font-extrabold"
                            : isP2
                            ? "bg-amber-400 shadow-glow text-black font-extrabold"
                            : "bg-wine-950/80 pointer-events-none"
                        }`}
                      >
                        {isP1 ? "🔴" : isP2 ? "🟡" : ""}
                      </div>
                    );
                  })}
                </button>
              ))}
            </div>

            <button onClick={handleResetC4} disabled={isSubmitting} className="text-xs text-rose-400 underline font-semibold hover:text-white transition-colors disabled:opacity-50">Reset Board</button>
          </div>
        )}

        {/* 3. SNAKES & LADDERS */}
        {activeTab === "snakesladders" && (
          <div className="moi-card p-8 text-center space-y-6 bg-wine-950/90 border border-rose-500/30 shadow-2xl">
            <div className="flex items-center justify-between text-xs font-bold text-rose-300 border-b border-rose-900/40 pb-3">
              <span>{player1Name} (🔴) Pos: {snakesState?.positions?.[player1Uid] || 1}</span>

              <div className={`px-3 py-1 rounded-full text-xs font-extrabold flex items-center space-x-1.5 ${
                isMySnakesTurn
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shadow-glow animate-pulse"
                  : "bg-rose-500/20 text-rose-300 border border-rose-400/30"
              }`}>
                <span>{isMySnakesTurn ? "Your Turn! 🎯" : `${snakesTurnName}'s Turn`}</span>
              </div>

              <span>{player2Name} (🟡) Pos: {snakesState?.positions?.[player2Uid] || 1}</span>
            </div>

            {snakesState?.winner && (
              <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-extrabold text-sm space-y-2">
                <p>{`${snakesState.winner === player1Uid ? player1Name : player2Name} Reached 100 First & Wins! 🎉`}</p>
                <button onClick={handleResetSnakes} disabled={isSubmitting} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-glow disabled:opacity-50">Play Again</button>
              </div>
            )}

            {/* Roll Control */}
            <div className="flex flex-col items-center space-y-3">
              {snakesState?.lastDiceRoll && (
                <div className="text-sm font-bold text-amber-300">
                  Last Dice Roll: 🎲 <span className="text-xl">{snakesState.lastDiceRoll}</span>
                </div>
              )}

              <button
                onClick={handleRollDice}
                disabled={!isMySnakesTurn || Boolean(snakesState?.winner) || isSubmitting}
                className="moi-button-primary inline-flex items-center space-x-2 py-3 px-6 text-xs font-bold disabled:opacity-50"
              >
                <Dices className="w-4 h-4" />
                <span>{isMySnakesTurn ? "Roll Dice 🎲" : `Waiting for ${snakesTurnName}...`}</span>
              </button>
            </div>

            {/* 100 Cell Grid Preview */}
            <div className="grid grid-cols-10 gap-1 p-3 bg-wine-900/60 rounded-2xl border border-rose-500/20 text-[10px] font-mono">
              {Array.from({ length: 100 }).map((_, idx) => {
                const cellNum = 100 - idx;
                const isP1Pos = snakesState?.positions?.[player1Uid] === cellNum;
                const isP2Pos = snakesState?.positions?.[player2Uid] === cellNum;
                const isSnakeOrLadder = SNAKES_LADDERS_MAP[cellNum];

                return (
                  <div
                    key={cellNum}
                    className={`h-8 rounded flex items-center justify-center relative font-bold ${
                      isP1Pos && isP2Pos
                        ? "bg-amber-400 text-black shadow-glow"
                        : isP1Pos
                        ? "bg-rose-500 text-white shadow-glow"
                        : isP2Pos
                        ? "bg-amber-300 text-black shadow-glow"
                        : isSnakeOrLadder
                        ? "bg-wine-800 text-amber-200"
                        : "bg-wine-950/60 text-rose-300/60"
                    }`}
                  >
                    <span>{cellNum}</span>
                    {isP1Pos && <span className="absolute -top-1 left-0 text-[9px]">🔴</span>}
                    {isP2Pos && <span className="absolute -top-1 right-0 text-[9px]">🟡</span>}
                  </div>
                );
              })}
            </div>

            <button onClick={handleResetSnakes} disabled={isSubmitting} className="text-xs text-rose-400 underline font-semibold hover:text-white transition-colors disabled:opacity-50">Reset Game</button>
          </div>
        )}
      </div>
    </WaitingForPartner>
  );
}
