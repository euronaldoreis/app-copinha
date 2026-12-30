"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { stadiumSfx } from "@/lib/sfx";
import type { AvatarLook } from "@/lib/sprite";
import { Avatar } from "./Avatar";

export interface TvGoal {
  /** Id do gol: só cresce, então um id maior é gol novo. */
  id: number;
  /** "32'" */
  minute: string;
  scorer: { name: string; photoUrl: string | null; avatar: AvatarLook | null; team: string | null };
  home: { name: string; score: number };
  away: { name: string; score: number };
}

/** Quanto tempo a vinheta fica na tela (ms); bate com a animação do CSS. */
const GOAL_MS = 4000;

/**
 * Vinheta de gol da TV. Ao abrir a tela não aparece (só conta o gol que sair
 * dali em diante), nem quando um gol é desfeito.
 */
export function TvGoalFlash({ goal }: { goal: TvGoal | null }) {
  const seen = useRef(goal?.id ?? 0);
  const timer = useRef(0);
  const [shown, setShown] = useState<TvGoal | null>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!goal || goal.id <= seen.current) return;
    seen.current = goal.id;
    clearTimeout(timer.current);
    setShown(goal);
    stadiumSfx.roar(1);
    stadiumSfx.horn();
    timer.current = window.setTimeout(() => setShown(null), GOAL_MS);
  }, [goal]);

  if (!shown) return null;
  const { scorer, home, away } = shown;
  return (
    <div key={shown.id} className="tv-goal" role="status" aria-live="assertive">
      <p className="tv-goal-word" aria-label="Gol!">
        {[..."GOOOL!"].map((c, i) => (
          <span key={i} style={{ "--i": i } as CSSProperties} aria-hidden="true">
            {c}
          </span>
        ))}
      </p>
      <div className="tv-goal-who">
        <span className="tv-goal-face">
          <Avatar name={scorer.name} photoUrl={scorer.photoUrl} avatar={scorer.avatar} size={150} />
        </span>
        <span className="tv-goal-text">
          <b>{scorer.name}</b>
          {scorer.team && <i>{scorer.team}</i>}
          <span className="num">{shown.minute}</span>
        </span>
      </div>
      <p className="tv-goal-score num">
        {home.name} <b>{home.score}</b> x <b>{away.score}</b> {away.name}
      </p>
    </div>
  );
}
