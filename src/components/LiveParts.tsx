"use client";

import { clockText, isPaused, minuteAt, pausedMs, playedMs, type Segment } from "@/lib/live";
import { useLiveRefresh, useNow } from "./betHooks";
import { useWakeLock } from "./drawHooks";

/**
 * Relógio da partida: bola rolando ("4:07") ou, com `short`, só o minuto
 * ("5'"). No intervalo, `paused` escolhe entre o tempo de jogo parado e há
 * quanto tempo a bola parou.
 */
export function LiveClock({
  segments,
  short = false,
  paused = false,
}: {
  segments: Segment[];
  short?: boolean;
  paused?: boolean;
}) {
  const now = useNow();
  if (now == null) return null;
  return (
    <span className="num">
      {short
        ? `${minuteAt(segments, now)}'`
        : clockText(paused ? pausedMs(segments, now) : playedMs(segments, now))}
    </span>
  );
}

/** Selo vermelho com a bolinha piscando e o relógio; no intervalo, amarelo e parado. */
export function LiveTag({ segments, short = false }: { segments: Segment[]; short?: boolean }) {
  if (isPaused(segments))
    return (
      <span className="live-tag is-paused">
        Intervalo
        {!short && <LiveClock segments={segments} paused />}
      </span>
    );
  return (
    <span className="live-tag">
      <span className="live-dot" aria-hidden="true" />
      Ao vivo
      <LiveClock segments={segments} short={short} />
    </span>
  );
}

/** Busca os gols novos: rápido com a bola rolando, devagar no resto do tempo. */
export function LiveRefresh({ playing }: { playing: boolean }) {
  useLiveRefresh(true, playing ? 4000 : 20_000);
  return null;
}

/** Tela sempre acesa para quem está marcando os gols. */
export function KeepAwake() {
  useWakeLock();
  return null;
}
