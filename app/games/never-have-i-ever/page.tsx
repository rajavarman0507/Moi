"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import statementsData from "@/data/neverHaveIEver.json";
import { NeverHaveIEverState } from "@/lib/gameSchemas";
import { isOfflineOrNetworkError, OFFLINE_MOVE_ERROR, subscribeToGameDoc } from "@/lib/gameFirestore";
import WaitingForPartner from "@/components/WaitingForPartner";
import { PartyPopper, Sparkles, RefreshCw, ArrowLeft, Hand } from "lucide-react";
import Link from "next/link";

export default function NeverHaveIEverPage() {
  const { user, couple, userProfile, partnerProfile, loading } = useAuth();
  const [gameState, setGameState] = useState<NeverHaveIEverState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const versionRef = useRef<number>(0);

  const myName = userProfile?.displayName || userProfile?.email?.split("@")[0] || "You";
  const partnerName = partnerProfile?.displayName || partnerProfile?.email?.split("@")[0] || "Partner";
  const coupleId = couple?.id;
  const userUid = user?.uid;
  const partnerUid = couple?.userIds.find((id) => id !== userUid);

  useEffect(() => {
    if (!coupleId || !userUid) return;

    const gameDocRef = doc(db, "couples", coupleId, "games", "neverHaveIEver");
    const unsubscribe = subscribeToGameDoc<NeverHaveIEverState>(
      gameDocRef,
      versionRef,
      () => ({
        statementIndex: 0,
        raisedHands: {},
        bothRaisedCount: 0,
        bothRaisedRecorded: false,
        version: 1,
      }),
      (data) => {
        setErrorMsg(null);
        setGameState(data);
      },
      setErrorMsg
    );

    return () => unsubscribe();
  }, [coupleId, userUid]);

  const statement = gameState ? statementsData[gameState.statementIndex % statementsData.length] : statementsData[0];
  const myRaised = userUid && gameState?.raisedHands ? Boolean(gameState.raisedHands[userUid]) : false;
  const partnerRaised = partnerUid && gameState?.raisedHands ? Boolean(gameState.raisedHands[partnerUid]) : false;
  const bothRaised = myRaised && partnerRaised;

  const handleToggleRaise = async () => {
    if (!coupleId || !userUid || !gameState || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    const gameDocRef = doc(db, "couples", coupleId, "games", "neverHaveIEver");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameDocRef);
        if (!snap.exists()) return;
        const data = snap.data() as NeverHaveIEverState;

        const currentMyRaised = Boolean(data.raisedHands?.[userUid]);
        const updatedRaised = { ...(data.raisedHands || {}), [userUid]: !currentMyRaised };
        const willBothBeRaised = partnerUid ? Boolean(updatedRaised[userUid] && updatedRaised[partnerUid]) : false;

        let newBothCount = data.bothRaisedCount || 0;
        let recorded = Boolean(data.bothRaisedRecorded);

        // Count each statement at most once even if a player toggles their hand.
        if (willBothBeRaised && !recorded) {
          newBothCount += 1;
          recorded = true;
        }

        tx.set(gameDocRef, {
          ...data,
          raisedHands: updatedRaised,
          bothRaisedCount: newBothCount,
          bothRaisedRecorded: recorded,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("NeverHaveIEver handleToggleRaise error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not update hand, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextStatement = async () => {
    if (!coupleId || !gameState || isSubmitting) return;

    const expectedVersion = gameState.version ?? 0;
    setIsSubmitting(true);
    setErrorMsg(null);
    const gameDocRef = doc(db, "couples", coupleId, "games", "neverHaveIEver");

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(gameDocRef);
        if (!snap.exists()) return;
        const data = snap.data() as NeverHaveIEverState;

        // Idempotent guard if both players tap Flip Next Card simultaneously.
        if ((data.version ?? 0) !== expectedVersion) return;

        tx.set(gameDocRef, {
          ...data,
          statementIndex: (data.statementIndex + 1) % statementsData.length,
          raisedHands: {},
          bothRaisedRecorded: false,
          version: (data.version ?? 0) + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      console.error("NeverHaveIEver handleNextStatement error:", err);
      setErrorMsg(isOfflineOrNetworkError(err) ? OFFLINE_MOVE_ERROR : "Could not flip card, try again");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading || !user || !couple) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-rose-300">
        <p className="font-medium animate-pulse">Loading Never Have I Ever...</p>
      </div>
    );
  }

  return (
    <WaitingForPartner>
      <div className="space-y-8 relative z-10 max-w-3xl mx-auto">
        <div className="flex items-center justify-between">
          <Link
            href="/games"
            className="inline-flex items-center space-x-2 text-xs font-semibold text-rose-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Games</span>
          </Link>

          <div className="px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-200">
            Both Raised Hands: {gameState?.bothRaisedCount || 0} 🙌
          </div>
        </div>

        <div className="moi-card p-8 md:p-12 relative overflow-hidden bg-gradient-to-br from-[#2F0B1E]/95 via-[#3F112B]/95 to-[#1D0612]/95 border border-rose-500/40 text-center space-y-8 shadow-2xl">
          <div className="space-y-2">
            <span className="text-xs uppercase font-bold text-rose-400 tracking-wider flex items-center justify-center gap-2">
              <PartyPopper className="w-4 h-4 text-amber-300 animate-pulse" />
              <span>Card #{((gameState?.statementIndex || 0) % statementsData.length) + 1} of {statementsData.length}</span>
            </span>
            <h2 className="text-2xl md:text-3xl font-extrabold text-white">Never Have I Ever...</h2>
          </div>

          <p className="text-xl md:text-2xl font-bold text-white leading-relaxed px-4">
            "{statement}"
          </p>

          {/* Partner Hand State Indicator */}
          <div className="flex justify-center items-center space-x-6 pt-2">
            <div className={`p-3 rounded-2xl border text-xs font-bold transition-all ${myRaised ? "bg-rose-500/30 border-rose-400 text-rose-200 shadow-glow" : "bg-wine-950/60 border-rose-500/20 text-rose-300/60"}`}>
              {myName}: {myRaised ? "Hand Raised ✋" : "Haven't Done This"}
            </div>

            <div className={`p-3 rounded-2xl border text-xs font-bold transition-all ${partnerRaised ? "bg-amber-500/30 border-amber-400 text-amber-200 shadow-glow" : "bg-wine-950/60 border-rose-500/20 text-rose-300/60"}`}>
              {partnerName}: {partnerRaised ? "Hand Raised ✋" : "Haven't Done This"}
            </div>
          </div>

          {bothRaised && (
            <div className="p-4 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-200 font-extrabold text-sm animate-bounce">
              Both of you have done this! 🙌 Tell the story!
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-950/90 border border-rose-400/40 text-xs font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <button
              onClick={handleToggleRaise}
              disabled={isSubmitting}
              className={`w-full sm:w-auto px-6 py-3.5 rounded-2xl text-xs font-extrabold transition-all disabled:opacity-50 ${
                myRaised
                  ? "bg-amber-500 text-black shadow-glow"
                  : "moi-button-primary"
              }`}
            >
              <Hand className="w-4 h-4 inline mr-2" />
              <span>{myRaised ? "Lower My Hand" : "I Have Done This! ✋"}</span>
            </button>

            <button
              onClick={handleNextStatement}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl moi-button-secondary text-xs font-bold flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Flip Next Card</span>
            </button>
          </div>
        </div>
      </div>
    </WaitingForPartner>
  );
}
