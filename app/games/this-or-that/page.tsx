"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import thisOrThatPrompts from "@/data/thisOrThat.json";
import { ThisOrThatState } from "@/lib/gameSchemas";
import { isOfflineOrNetworkError, OFFLINE_MOVE_ERROR, subscribeToGameDoc } from "@/lib/gameFirestore";
import WaitingForPartner from "@/components/WaitingForPartner";
import { Heart, Sparkles, CheckCircle2, RefreshCw, ArrowLeft } from "lucide-react";
import Link from "next/link";

// Note: Trust-based model — picks are stored in the shared couple game doc rather than private per-player subdocuments.
export default function ThisOrThatPage() {
  const { user, couple, userProfile, partnerProfile, loading } = useAuth();
  const [gameState, setGameState] = useState<ThisOrThatState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const versionRef = useRef<number>(0);

  const myName = userProfile?.displayName || userProfile?.email?.split("@")[0] || "You";
  const partnerName = partnerProfile?.displayName || partnerProfile?.email?.split("@")[0] || "Partner";
  const coupleId = couple?.id;

  useEffect(() => {
    if (!coupleId) return;

    const gameDocRef = doc(db, "couples", coupleId, "games", "thisOrThat");
    const unsubscribe = subscribeToGameDoc<ThisOrThatState>(
      gameDocRef,
      versionRef,
      () => ({
        promptIndex: 0,
        picks: {},
        revealed: false,
        scoreMatches: 0,
        totalPlayed: 0,
        version: 1,
      }),
      (data) => {
        setErrorMsg(null);
        setGameState(data);
      },
      setErrorMsg
    );

    return () => unsubscribe();
  }, [coupleId]);

  const prompt = gameState ? thisOrThatPrompts[gameState.promptIndex % thisOrThatPrompts.length] : thisOrThatPrompts[0];
  const myPick = user?.uid && gameState?.picks ? gameState.picks[user.uid] : null;

  const partnerUid = couple?.userIds.find((id) => id !== user?.uid);
  const partnerPick = partnerUid && gameState?.picks ? gameState.picks[partnerUid] : null;

  const bothPicked = Boolean(myPick && partnerPick);
  const isMatch = bothPicked && myPick === partnerPick;

  const handlePick = async (option: "optionA" | "optionB") => {
    if (!coupleId || !user?.uid || !gameState || myPick || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    const gameDocRef = doc(db, "couples", coupleId, "games", "thisOrThat");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameDocRef);
        if (!snap.exists()) return;
        const data = snap.data() as ThisOrThatState;

        if (data.picks?.[user.uid]) return;

        const newPicks = { ...(data.picks || {}), [user.uid]: option };
        const willBothBePicked = Object.keys(newPicks).length >= 2;

        let newMatches = data.scoreMatches || 0;
        let newTotal = data.totalPlayed || 0;

        if (willBothBePicked && !data.revealed) {
          newTotal += 1;
          const pickValues = Object.values(newPicks);
          if (pickValues[0] === pickValues[1]) {
            newMatches += 1;
          }
        }

        tx.set(gameDocRef, {
          ...data,
          picks: newPicks,
          revealed: willBothBePicked,
          scoreMatches: newMatches,
          totalPlayed: newTotal,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("ThisOrThat handlePick error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not save pick, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextPrompt = async () => {
    if (!coupleId || !gameState || isSubmitting) return;

    const expectedVersion = gameState.version ?? 0;
    setIsSubmitting(true);
    setErrorMsg(null);
    const gameDocRef = doc(db, "couples", coupleId, "games", "thisOrThat");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameDocRef);
        if (!snap.exists()) return;
        const data = snap.data() as ThisOrThatState;

        // Idempotent guard: if partner already advanced the prompt, do not advance twice.
        if ((data.version ?? 0) !== expectedVersion) return;

        tx.set(gameDocRef, {
          ...data,
          promptIndex: (data.promptIndex + 1) % thisOrThatPrompts.length,
          picks: {},
          revealed: false,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("ThisOrThat handleNextPrompt error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not advance prompt, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || !user || !couple) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-rose-300">
        <p className="font-medium animate-pulse">Loading This or That...</p>
      </div>
    );
  }

  return (
    <WaitingForPartner>
      <div className="space-y-8 relative z-10 max-w-3xl mx-auto">
        {/* Navigation & Header */}
        <div className="flex items-center justify-between">
          <Link
            href="/games"
            className="inline-flex items-center space-x-2 text-xs font-semibold text-rose-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Games</span>
          </Link>

          <div className="px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-200">
            Matches: {gameState?.scoreMatches || 0} / {gameState?.totalPlayed || 0}
          </div>
        </div>

        {/* Card */}
        <div className="moi-card p-8 md:p-12 relative overflow-hidden bg-gradient-to-br from-[#2F0B1E]/95 via-[#3F112B]/95 to-[#1D0612]/95 border border-rose-500/40 text-center space-y-8 shadow-2xl">
          <div className="space-y-2">
            <span className="text-xs uppercase font-bold text-rose-400 tracking-wider flex items-center justify-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>Prompt #{((gameState?.promptIndex || 0) % thisOrThatPrompts.length) + 1}</span>
            </span>
            <h2 className="text-2xl md:text-3xl font-extrabold text-white">This or That?</h2>
          </div>

          {/* Options Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              onClick={() => handlePick("optionA")}
              disabled={Boolean(myPick) || isSubmitting}
              className={`p-6 rounded-3xl border text-base font-bold transition-all disabled:opacity-70 ${
                myPick === "optionA"
                  ? "bg-gradient-to-r from-rose-600 to-wine-700 border-rose-400 text-white shadow-glow scale-105"
                  : "bg-wine-950/60 border-rose-500/20 text-rose-100 hover:border-rose-400/50 hover:bg-wine-900/60"
              }`}
            >
              {prompt.optionA}
            </button>

            <button
              onClick={() => handlePick("optionB")}
              disabled={Boolean(myPick) || isSubmitting}
              className={`p-6 rounded-3xl border text-base font-bold transition-all disabled:opacity-70 ${
                myPick === "optionB"
                  ? "bg-gradient-to-r from-rose-600 to-wine-700 border-rose-400 text-white shadow-glow scale-105"
                  : "bg-wine-950/60 border-rose-500/20 text-rose-100 hover:border-rose-400/50 hover:bg-wine-900/60"
              }`}
            >
              {prompt.optionB}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-950/90 border border-rose-400/40 text-xs font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Reveal & Status Section */}
          {bothPicked ? (
            <div className="p-6 rounded-3xl bg-wine-950/80 border border-rose-500/40 space-y-4">
              {isMatch ? (
                <div className="space-y-1 text-emerald-300">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/20 mx-auto flex items-center justify-center text-emerald-400 shadow-glow">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <h3 className="text-xl font-extrabold text-white">You Matched! ♥</h3>
                  <p className="text-xs text-emerald-200/80">Both of you picked the exact same option!</p>
                </div>
              ) : (
                <div className="space-y-1 text-amber-300">
                  <div className="w-12 h-12 rounded-full bg-amber-500/20 mx-auto flex items-center justify-center text-amber-300 shadow-glow">
                    <Heart className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-extrabold text-white">You're Different — Tell Me Why!</h3>
                  <p className="text-xs text-rose-200/80">
                    {myName} picked: <span className="font-bold text-white">{myPick === "optionA" ? prompt.optionA : prompt.optionB}</span>
                    <br />
                    {partnerName} picked: <span className="font-bold text-white">{partnerPick === "optionA" ? prompt.optionA : prompt.optionB}</span>
                  </p>
                </div>
              )}

              <button
                onClick={handleNextPrompt}
                disabled={isSubmitting}
                className="moi-button-primary inline-flex items-center space-x-2 text-xs py-3 px-6 disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Next Prompt</span>
              </button>
            </div>
          ) : myPick ? (
            <div className="p-4 rounded-2xl bg-wine-950/60 border border-rose-500/20 text-xs font-semibold text-amber-200 animate-pulse">
              You picked! Waiting for {partnerName} to make their choice...
            </div>
          ) : (
            <p className="text-xs text-rose-300/60">Pick privately — answers are revealed when both of you have chosen.</p>
          )}
        </div>
      </div>
    </WaitingForPartner>
  );
}
