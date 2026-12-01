"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import sketchWords from "@/data/sketchWords.json";
import { SketchAndGuessState } from "@/lib/gameSchemas";
import { getOtherPlayerUid, getSortedPlayerUids } from "@/lib/gameLogic";
import { isOfflineOrNetworkError, OFFLINE_MOVE_ERROR, subscribeToGameDoc } from "@/lib/gameFirestore";
import CanvasBoard from "@/components/CanvasBoard";
import WaitingForPartner from "@/components/WaitingForPartner";
import { Pencil, Send, Sparkles, CheckCircle2, ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";

// Note: Trust-based model — secretWord is stored in the shared couple game doc rather than a drawer-only subdocument.
export default function SketchAndGuessPage() {
  const { user, couple, userProfile, partnerProfile, loading } = useAuth();
  const [gameState, setGameState] = useState<SketchAndGuessState | null>(null);
  const [guessInput, setGuessInput] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const versionRef = useRef<number>(0);

  const myName = userProfile?.displayName || userProfile?.email?.split("@")[0] || "You";
  const partnerName = partnerProfile?.displayName || partnerProfile?.email?.split("@")[0] || "Partner";

  const coupleId = couple?.id;
  const userUid = user?.uid;
  const partnerUid = couple?.userIds.find((id) => id !== userUid);
  const { player1Uid, player2Uid } = getSortedPlayerUids(couple?.userIds, userUid, partnerUid);

  useEffect(() => {
    if (!coupleId || !userUid || !player1Uid || !player2Uid) return;

    const gameDocRef = doc(db, "couples", coupleId, "games", "sketchAndGuess");
    const unsubscribe = subscribeToGameDoc<SketchAndGuessState>(
      gameDocRef,
      versionRef,
      () => ({
        drawerUid: player1Uid,
        guesserUid: player2Uid,
        secretWord: sketchWords[0],
        wordIndex: 0,
        guesses: [],
        isSolved: false,
        score: 0,
        version: 1,
      }),
      (data) => {
        setErrorMsg(null);
        setGameState(data);
      },
      setErrorMsg
    );

    return () => unsubscribe();
  }, [coupleId, userUid, player1Uid, player2Uid]);

  const isDrawer = Boolean(userUid && gameState?.drawerUid === userUid);

  const handleSendGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coupleId || !userUid || !gameState || isDrawer || !guessInput.trim() || gameState.isSolved || isSubmitting) return;

    const cleanInput = guessInput.trim();
    setIsSubmitting(true);
    setErrorMsg(null);
    const gameDocRef = doc(db, "couples", coupleId, "games", "sketchAndGuess");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameDocRef);
        if (!snap.exists()) return;
        const data = snap.data() as SketchAndGuessState;

        if (data.drawerUid === userUid || data.isSolved) return;

        const isCorrect = cleanInput.toLowerCase() === data.secretWord.toLowerCase();
        const newGuesses = [
          ...(data.guesses || []),
          {
            userId: userUid,
            text: cleanInput,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            isCorrect,
          },
        ];

        tx.set(gameDocRef, {
          ...data,
          guesses: newGuesses,
          isSolved: isCorrect,
          score: isCorrect ? (data.score || 0) + 1 : data.score || 0,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });

      setGuessInput("");
    } catch (err) {
      console.error("SketchAndGuess handleSendGuess error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not send guess, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextRound = async () => {
    if (!coupleId || !gameState || !player1Uid || !player2Uid || isSubmitting) return;

    const expectedVersion = gameState.version ?? 0;
    setIsSubmitting(true);
    setErrorMsg(null);
    const gameDocRef = doc(db, "couples", coupleId, "games", "sketchAndGuess");
    const strokesDocRef = doc(db, "couples", coupleId, "sketchStrokes", "current");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameDocRef);
        if (!snap.exists()) return;
        const data = snap.data() as SketchAndGuessState;

        // Idempotent guard if both players tap Next Round simultaneously.
        if ((data.version ?? 0) !== expectedVersion) return;

        const nextIndex = (data.wordIndex + 1) % sketchWords.length;
        const nextWord = sketchWords[nextIndex];
        const newDrawer = getOtherPlayerUid(data.drawerUid, player1Uid, player2Uid);
        const newGuesser = getOtherPlayerUid(newDrawer, player1Uid, player2Uid);

        tx.set(gameDocRef, {
          drawerUid: newDrawer,
          guesserUid: newGuesser,
          secretWord: nextWord,
          wordIndex: nextIndex,
          guesses: [],
          isSolved: false,
          score: data.score || 0,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });

        tx.set(strokesDocRef, {
          points: [],
          wordIndex: nextIndex,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("SketchAndGuess handleNextRound error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not start next round, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || !user || !couple) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-rose-300">
        <p className="font-medium animate-pulse">Loading Sketch & Guess...</p>
      </div>
    );
  }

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
            Round #{((gameState?.wordIndex || 0) % sketchWords.length) + 1} • Score: {gameState?.score || 0}
          </div>
        </div>

        {/* Role & Secret Word Banner */}
        <div className="moi-card p-6 bg-gradient-to-r from-[#2F0B1E]/90 via-[#3F112B]/90 to-[#1D0612]/90 border border-rose-500/30 flex items-center justify-between">
          <div>
            <span className="text-xs uppercase font-bold text-rose-400 tracking-wider flex items-center gap-1.5">
              <Pencil className="w-3.5 h-3.5 text-rose-400" />
              <span>Your Role: {isDrawer ? "Artist (Drawing)" : "Guesser"}</span>
            </span>

            {isDrawer ? (
              <h2 className="text-xl font-extrabold text-amber-200 mt-1">
                Secret Word: <span className="underline decoration-amber-400">{gameState?.secretWord}</span>
              </h2>
            ) : (
              <h2 className="text-xl font-extrabold text-white mt-1">
                Guess what {partnerName} is drawing!
              </h2>
            )}
          </div>

          <button
            onClick={handleNextRound}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl bg-wine-950/80 hover:bg-wine-900 border border-rose-500/30 text-xs font-bold text-rose-300 flex items-center space-x-1.5 disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Next Round</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-950/90 border border-rose-400/40 text-xs font-semibold text-rose-200 text-center">
            {errorMsg}
          </div>
        )}

        {/* Canvas & Live Guess Chat Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Canvas Area */}
          <div className="lg:col-span-2 space-y-4">
            <CanvasBoard coupleId={couple.id} isDrawer={isDrawer} wordIndex={gameState?.wordIndex ?? 0} />
          </div>

          {/* Guesses Panel */}
          <div className="moi-card p-6 flex flex-col justify-between h-[420px] bg-wine-950/80 border border-rose-500/30">
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 border-b border-rose-900/40 pb-2">
                Live Guesses
              </h3>

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {gameState?.guesses.length === 0 ? (
                  <p className="text-xs text-rose-300/40 italic">No guesses submitted yet...</p>
                ) : (
                  gameState?.guesses.map((g, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl text-xs flex items-center justify-between ${
                        g.isCorrect
                          ? "bg-emerald-950/90 border border-emerald-500/50 text-emerald-200 font-bold"
                          : "bg-[#2A0A19] border border-rose-500/20 text-rose-100 font-medium"
                      }`}
                    >
                      <span>{g.text}</span>
                      <span className="text-[10px] text-rose-300/60 ml-2">{g.time}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Solved Celebration / Guess Input Form */}
            {gameState?.isSolved ? (
              <div className="p-4 rounded-2xl bg-emerald-950/90 border border-emerald-500/40 text-center space-y-2 animate-bounce">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto" />
                <p className="text-xs font-extrabold text-emerald-200">Correct! The word was "{gameState.secretWord}"!</p>
                <button
                  onClick={handleNextRound}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold w-full transition-colors disabled:opacity-50"
                >
                  Swap Roles for Next Round! 🎨
                </button>
              </div>
            ) : !isDrawer ? (
              <form onSubmit={handleSendGuess} className="relative mt-2">
                <input
                  type="text"
                  required
                  disabled={isSubmitting}
                  value={guessInput}
                  onChange={(e) => setGuessInput(e.target.value)}
                  placeholder="Type your guess here..."
                  className="w-full pl-4 pr-11 py-3.5 rounded-2xl bg-[#1B0710] border border-rose-500/40 text-white font-semibold text-xs placeholder:text-rose-300/50 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-400 shadow-inner disabled:opacity-60"
                  style={{ color: "#FFFFFF", backgroundColor: "#1B0710" }}
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="absolute right-2 top-2 p-2 rounded-xl bg-gradient-to-r from-rose-600 to-wine-700 text-white hover:from-rose-500 hover:to-wine-600 transition-all shadow-glow disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <p className="text-xs text-rose-300/70 text-center italic mt-2 font-medium">
                Draw clearly on the canvas so {partnerName} can guess!
              </p>
            )}
          </div>
        </div>
      </div>
    </WaitingForPartner>
  );
}
