"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { plural } from "@/lib/labels";
import { sideColors } from "@/lib/matchIntro";
import { stadiumSfx } from "@/lib/sfx";
import type { AvatarLook } from "@/lib/sprite";
import { teamColor } from "@/lib/teamBadge";
import { Avatar } from "./Avatar";
import { Trophy3D } from "./icons3d";
import { TeamShield } from "./TeamShield";
import { FLASH_MS } from "./TvResultFlash";

export interface IntroSide {
  name: string;
  photoUrl: string | null;
  avatar: AvatarLook | null;
  team: string | null;
  titles: number;
}

export interface IntroMatch {
  /** Jogo e adversários: se mudarem, é outra abertura. */
  key: string;
  phase: string;
  /** Ex.: "Jogo 12 · Copinha 20". */
  detail: string;
  final: boolean;
  home: IntroSide;
  away: IntroSide;
  record: { played: number; home: number; draws: number; away: number };
  /** Curiosidade do retrospecto (ver src/lib/matchIntro.ts). */
  fact: string;
}

/** Linha do tempo (ms); as animações do CSS usam os mesmos valores. */
const AT = { home: 1500, away: 2350, clash: 3300, record: 4200 };
/** Quando a tela se abre de novo; quem nunca se enfrentou tem menos para ler. */
const outAt = (m: IntroMatch) => (m.record.played ? 9400 : 7800);
const OUT_MS = 650;

/** Respiro entre a vinheta do resultado e a abertura do jogo seguinte. */
const REST_MS = 700;

const STORAGE_KEY = "copinha:aberturas";
/** Vale quando não há armazenamento (aba anônima). */
const seenHere = new Set<string>();

function wasShown(key: string) {
  if (seenHere.has(key)) return true;
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as string[]).includes(key);
  } catch {
    return false;
  }
}

/** Guarda as últimas, para a TV recarregada no meio do jogo não repetir. */
function remember(key: string) {
  seenHere.add(key);
  try {
    const old = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as string[];
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...old, key].slice(-60)));
  } catch {
    // sem armazenamento: vale só enquanto a página estiver aberta
  }
}

/** Faíscas do choque: posições fixas, espalhadas em volta do VS. */
const SPARKS = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.12;
  const r = 15 + ((i * 7) % 12);
  return {
    "--x": `${(Math.cos(a) * r).toFixed(1)}em`,
    "--y": `${(Math.sin(a) * r).toFixed(1)}em`,
    "--r": `${((i * 97) % 540) - 270}deg`,
  } as CSSProperties;
});

/** Papel picado, só na final; espalhado sem formar fileiras. */
const scatter = (i: number, k: number) => {
  const v = Math.sin(i * k) * 43758.5453;
  return v - Math.floor(v);
};
const CONFETTI = Array.from({ length: 30 }, (_, i) => ({
  left: `${(((i + scatter(i, 12.9898)) / 30) * 100).toFixed(1)}%`,
  "--d": `${Math.round(scatter(i, 78.233) * 2200)}ms`,
  "--r": `${Math.round(scatter(i, 39.425) * 900) - 450}deg`,
  "--c": ["#ffc83d", "#ffffff", "#ff8a7a", "#6ee7a0"][i % 4],
})) as CSSProperties[];

function Half({ side, at, color }: { side: "home" | "away"; at: IntroSide; color: string }) {
  return (
    <div
      className={`mi-half is-${side}`}
      style={{ "--team": color } as CSSProperties}
    >
      <div className="mi-panel" />
      <div className="mi-player">
        <span className="mi-face">
          <Avatar name={at.name} photoUrl={at.photoUrl} avatar={at.avatar} size={240} />
        </span>
        <span className="mi-name">{at.name}</span>
        {at.team && (
          <span className="mi-team">
            <TeamShield team={at.team} size={48} />
            <span className="truncate">{at.team}</span>
          </span>
        )}
        <span className="mi-titles">
          {at.titles > 0 ? plural(at.titles, "título", "títulos") : "Em busca do 1º título"}
        </span>
      </div>
    </div>
  );
}

function Intro({ match: m, onDone }: { match: IntroMatch; onDone: () => void }) {
  const { home, away, record } = m;
  const out = outAt(m);
  const colorOf = (s: IntroSide) => (s.team ? teamColor(s.team) : null);
  const [homeColor, awayColor] = sideColors(colorOf(home), colorOf(away));

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    stadiumSfx.riser(1.2);
    at(120, () => (m.final ? stadiumSfx.horn() : stadiumSfx.thud()));
    at(AT.home + 180, () => stadiumSfx.thud());
    at(AT.away + 180, () => stadiumSfx.thud());
    at(AT.clash, () => {
      stadiumSfx.slam();
      stadiumSfx.roar(m.final ? 1.2 : 0.8);
    });
    if (m.record.played)
      for (let i = 0; i < 3; i++) at(AT.record + 250 + i * 300, () => stadiumSfx.tick(i / 2));
    at(out + OUT_MS, onDone);
    return () => timers.forEach(clearTimeout);
    // montada uma vez por jogo (key no pai)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const score = (n: number, rival: number, order: number) => (
    <span
      className={`mi-score ${n > rival ? "is-lead" : ""}`}
      style={{ "--i": order } as CSSProperties}
    >
      <b className="num">{n}</b>
      <span>{n === 1 ? "vitória" : "vitórias"}</span>
    </span>
  );

  return (
    <div
      className={`mi ${m.final ? "is-final" : ""}`}
      role="status"
      onPointerDown={onDone}
      style={
        {
          "--t-home": `${AT.home}ms`,
          "--t-away": `${AT.away}ms`,
          "--t-clash": `${AT.clash}ms`,
          "--t-record": `${AT.record}ms`,
          "--t-out": `${out}ms`,
        } as CSSProperties
      }
    >
      <p className="sr-only">
        {`${m.phase}: ${home.name} contra ${away.name}. ${m.fact}.`}
      </p>
      <div className="mi-scene" aria-hidden="true">
        <div className="mi-back" />
        <Half side="home" at={home} color={homeColor} />
        <Half side="away" at={away} color={awayColor} />
        <div className="mi-slash" />
        <div className="mi-sparks">
          {SPARKS.map((s, i) => (
            <i key={i} style={s} />
          ))}
        </div>
        {m.final && (
          <div className="mi-confetti">
            {CONFETTI.map((c, i) => (
              <i key={i} style={c} />
            ))}
          </div>
        )}
        <div className="mi-vs">
          <span>VS</span>
        </div>
        <div className="mi-title">
          <span className="mi-phase">
            {m.final && <Trophy3D width={64} height={64} />}
            {m.phase}
          </span>
          <span className="mi-detail">{m.detail}</span>
        </div>
        <div className="mi-record">
          {record.played > 0 && (
            <div className="mi-scores">
              {score(record.home, record.away, 0)}
              <span className="mi-draws" style={{ "--i": 1 } as CSSProperties}>
                <b>Retrospecto</b>
                <span>{plural(record.draws, "empate", "empates")}</span>
              </span>
              {score(record.away, record.home, 2)}
            </div>
          )}
          {/* o caractere invisível impede "mata-mata" de quebrar no hífen */}
          <p className="mi-fact">{m.fact.replaceAll("mata-mata", "mata-\u2060mata")}</p>
        </div>
        <div className="mi-flash" />
      </div>
    </div>
  );
}

/**
 * Abertura de confronto na TV: antes de cada jogo do mata-mata, os dois entram
 * um de cada lado, se chocam no "VS" e o retrospecto aparece; no fim, a tela
 * se abre e volta para a edição. Toca uma vez por jogo em cada TV e espera a
 * vinheta do resultado anterior. Um toque na tela pula.
 */
export function TvMatchIntro({
  match,
  resultId,
}: {
  /** Jogo da vez (null = fase de grupos ou nada na fila). */
  match: IntroMatch | null;
  /** Último resultado: quando muda, a vinheta dele passa primeiro. */
  resultId: string | null;
}) {
  const [shown, setShown] = useState<IntroMatch | null>(null);
  const latest = useRef(match);
  const lastResult = useRef(resultId);
  const freeAt = useRef(0);
  const key = match?.key ?? null;

  useEffect(() => {
    latest.current = match;
  }, [match]);

  useEffect(() => {
    if (resultId !== lastResult.current) {
      lastResult.current = resultId;
      if (resultId) freeAt.current = Date.now() + FLASH_MS;
    }
    if (!key || wasShown(key)) return;
    const wait = Math.max(freeAt.current - Date.now(), 0) + REST_MS;
    const go = setTimeout(() => {
      remember(key);
      setShown(latest.current);
    }, wait);
    return () => clearTimeout(go);
  }, [key, resultId]);

  // O placar saiu (ou o jogo mudou) com a abertura na tela: ela dá lugar.
  if (!shown || shown.key !== key) return null;
  return <Intro key={shown.key} match={shown} onDone={() => setShown(null)} />;
}
