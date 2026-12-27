"use client";

import { useEffect, useRef, useState } from "react";
import { stadiumSfx } from "@/lib/sfx";

export interface FlashSide {
  name: string;
  team: string | null;
  score: number;
  pens: number | null;
}

export interface FlashResult {
  /** Muda quando sai um placar novo (jogo e placar). */
  id: string;
  label: string;
  home: FlashSide;
  away: FlashSide;
  /** Zebra: de que lado venceu e a chance (%) que tinha antes do jogo. */
  upset: { side: "home" | "away"; chance: number } | null;
}

/** Quanto tempo a vinheta fica na tela (ms); bate com a animação do CSS. */
export const FLASH_MS = 4200;

/**
 * Vinheta de "fim de jogo" da TV: quando um placar novo chega com a TV
 * aberta, aparece por alguns segundos com o placar grande e o apito. Ao abrir
 * a TV não aparece (só conta o que mudar dali em diante).
 */
export function TvResultFlash({ result }: { result: FlashResult | null }) {
  const seen = useRef(result?.id ?? null);
  const timers = useRef<number[]>([]);
  const [shown, setShown] = useState<FlashResult | null>(null);

  // Os timers sobrevivem às atualizações da TV (a cada poucos segundos) e só
  // são limpos ao sair da página ou quando chega outro placar.
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (!result || result.id === seen.current) return;
    seen.current = result.id;
    timers.current.forEach(clearTimeout);
    setShown(result);
    stadiumSfx.whistle();
    timers.current = [
      window.setTimeout(() => stadiumSfx.roar(0.8), 900),
      window.setTimeout(() => setShown(null), FLASH_MS),
    ];
  }, [result]);

  if (!shown) return null;
  const { home, away, upset } = shown;
  const diff = home.score - away.score || (home.pens ?? 0) - (away.pens ?? 0);
  const side = (s: FlashSide, win: boolean, lose: boolean, align: "left" | "right") => (
    <div className={`tv-flash-side is-${align} ${win ? "is-win" : ""} ${lose ? "is-lose" : ""}`}>
      <span className="tv-flash-name">{s.name}</span>
      {s.team && <span className="tv-flash-team">{s.team}</span>}
    </div>
  );

  return (
    <div className={`tv-flash ${upset ? "is-upset" : ""}`} role="status" aria-live="assertive">
      <div className="tv-flash-card">
        <p className="tv-flash-kicker">{upset ? "Deu zebra!" : "Fim de jogo"}</p>
        <div className="tv-flash-row">
          {side(home, diff > 0, diff < 0, "left")}
          <div className="tv-flash-score num">
            <span>{home.score}</span>
            <span className="tv-flash-x">x</span>
            <span>{away.score}</span>
          </div>
          {side(away, diff < 0, diff > 0, "right")}
        </div>
        {home.pens != null && away.pens != null && (
          <p className="tv-flash-pens">
            Pênaltis {home.pens} x {away.pens}
          </p>
        )}
        {upset && (
          <p className="tv-flash-pens">
            {(upset.side === "home" ? home : away).name} tinha {upset.chance}% de chance
          </p>
        )}
        <p className="tv-flash-label">{shown.label}</p>
      </div>
    </div>
  );
}
