"use client";

import { boardMinute } from "@/lib/gameTime";
import { clockText, isPaused, minuteAt, minuteText, pausedMs, playedMs, type Segment } from "@/lib/live";
import { useLiveRefresh, useNow } from "./betHooks";
import { useWakeLock } from "./drawHooks";

/**
 * Relógio da partida: bola rolando ("4:07") ou, com `short`, só o minuto
 * ("5'"). No intervalo, `paused` escolhe entre o tempo de jogo parado e há
 * quanto tempo a bola parou. Com `half`, mostra o minuto do placar do jogo
 * ("32'", "45+2'").
 */
export function LiveClock({
  segments,
  short = false,
  paused = false,
  half = null,
}: {
  segments: Segment[];
  short?: boolean;
  paused?: boolean;
  /** Quanto deve durar um tempo (ver halfTimes); null: relógio de verdade. */
  half?: number | null;
}) {
  const now = useNow();
  if (now == null) return null;
  return (
    <span className="num">
      {paused
        ? clockText(pausedMs(segments, now))
        : half != null
          ? minuteText(boardMinute({ segments, half, over: false }, now))
          : short
            ? minuteText({ minute: minuteAt(segments, now) })
            : clockText(playedMs(segments, now))}
    </span>
  );
}

/** Selo vermelho com a bolinha piscando e o relógio; no intervalo, amarelo e parado. */
export function LiveTag({
  segments,
  short = false,
  half = null,
}: {
  segments: Segment[];
  short?: boolean;
  half?: number | null;
}) {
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
      <LiveClock segments={segments} short={short} half={half} />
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
