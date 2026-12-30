// Partida ao vivo: relógio com intervalo e prorrogação, placar pela contagem de
// gols e linha do tempo. Só funções puras; o banco fica em liveServices.ts.

export type GoalSide = "home" | "away";

export interface GoalMark {
  id: number;
  side: GoalSide;
  minute: number;
  /** Acréscimos: 2 em "45+2'". Só no minuto do placar (ver gameTime.ts). */
  added?: number;
  /** Tempo da partida em que saiu (ver Segment). */
  period: number;
}

/**
 * Trecho com a bola rolando. `period`: 1 e 2 são o tempo normal; 3 e 4, a
 * prorrogação. O que fica entre um trecho e outro é intervalo e não conta no
 * relógio. Dois trechos do mesmo tempo são uma partida que foi reaberta.
 */
export interface Segment {
  period: number;
  start: string;
  /** Null: bola rolando agora. */
  end: string | null;
}

export const SECOND_HALF = 2;
export const EXTRA_FIRST = 3;
export const EXTRA_SECOND = 4;

/** "1º tempo", "2º tempo", "1º tempo da prorrogação"... */
export function periodName(period: number): string {
  const half = period % 2 === 1 ? "1º tempo" : "2º tempo";
  return period >= EXTRA_FIRST ? `${half} da prorrogação` : half;
}
/** O mesmo, para cantos apertados. */
export const periodShort = (period: number) =>
  period >= EXTRA_FIRST ? "Prorrogação" : periodName(period);

/** Estado de um jogo, do ponto de vista do relógio. */
interface Clock {
  startedAt: string | null;
  endedAt: string | null;
  periods: Segment[] | null;
  homeScore: number | null;
  walkover: boolean;
}

/** Partida em andamento (rolando ou no intervalo): começou e não tem placar final. */
export const isLive = (m: Pick<Clock, "startedAt" | "homeScore" | "walkover">) =>
  m.startedAt != null && m.homeScore == null && !m.walkover;

/** Trechos da partida. Horário informado à mão, sem intervalo, vira um trecho só. */
export const segmentsOf = (m: Pick<Clock, "startedAt" | "endedAt" | "periods">): Segment[] =>
  m.periods?.length
    ? m.periods
    : m.startedAt
      ? [{ period: 1, start: m.startedAt, end: m.endedAt }]
      : [];

export const currentPeriod = (segments: Segment[]) => segments.at(-1)?.period ?? 1;
/** No intervalo: o último trecho acabou e a partida ainda não. */
export const isPaused = (segments: Segment[]) => segments.at(-1)?.end != null;

const span = (s: Segment, now: number) =>
  Math.max(0, (s.end ? Date.parse(s.end) : now) - Date.parse(s.start));
/** Bola rolando, em ms, sem os intervalos. */
export const playedMs = (segments: Segment[], now: number) =>
  segments.reduce((sum, s) => sum + span(s, now), 0);
/** Há quanto tempo está no intervalo, em ms. */
export const pausedMs = (segments: Segment[], now: number) => {
  const end = segments.at(-1)?.end;
  return end ? Math.max(0, now - Date.parse(end)) : 0;
};

/** Minuto do gol, como no futebol: até 0:59 é o minuto 1. */
export const minuteAt = (segments: Segment[], now: number) =>
  Math.floor(playedMs(segments, now) / 60_000) + 1;

/** O banco grava "2026-12-28 23:00:00" (UTC) por conta própria; o app grava em ISO. */
export const parseTime = (value: string) =>
  Date.parse(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);

/**
 * Bola rolando no instante em que o gol foi marcado. Só vale para gol marcado
 * durante a partida e com o minuto original: corrigido ou informado depois, o
 * segundo exato se perde.
 */
export function goalClock(
  goal: { minute: number; createdAt: string },
  match: Pick<Clock, "periods" | "endedAt">,
): number | null {
  const at = parseTime(goal.createdAt);
  if (!match.periods?.length || !Number.isFinite(at)) return null;
  if (match.endedAt && at > Date.parse(match.endedAt)) return null;
  const ms = match.periods.reduce((sum, s) => {
    const end = Math.min(s.end ? Date.parse(s.end) : at, at);
    return sum + Math.max(0, end - Date.parse(s.start));
  }, 0);
  return Math.floor(ms / 60_000) + 1 === goal.minute ? ms : null;
}

/** "4:07", "75:30" */
export function clockText(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Em que tempo caiu um minuto corrigido à mão. O minuto da virada vale para os
 * dois: fica em `current` se ele servir.
 */
export function periodAt(segments: Segment[], minute: number, current = 1): number {
  const ranges = new Map<number, { from: number; to: number }>();
  let before = 0;
  for (const s of segments) {
    // trecho ainda aberto conta como vazio: só o começo dele importa aqui
    const after = before + span(s, Date.parse(s.start));
    const range = ranges.get(s.period);
    ranges.set(s.period, {
      from: range?.from ?? Math.floor(before / 60_000) + 1,
      to: Math.floor(after / 60_000) + 1,
    });
    before = after;
  }
  const own = ranges.get(current);
  const last = currentPeriod(segments);
  if (own && minute >= own.from && (minute <= own.to || current === last)) return current;
  for (const [period, range] of ranges) if (minute <= range.to) return period;
  return last;
}

export function goalCount(goals: Pick<GoalMark, "side">[]) {
  const home = goals.filter((g) => g.side === "home").length;
  return { home, away: goals.length - home };
}

export interface TimelineGoal extends GoalMark {
  /** Placar logo depois deste gol. */
  home: number;
  away: number;
}

/** Gols na ordem em que saíram, com o placar de cada momento. */
export function timeline(goals: GoalMark[]): TimelineGoal[] {
  let home = 0;
  let away = 0;
  return [...goals]
    .sort(
      (a, b) =>
        a.period - b.period ||
        a.minute - b.minute ||
        (a.added ?? 0) - (b.added ?? 0) ||
        a.id - b.id,
    )
    .map((g) => {
      if (g.side === "home") home++;
      else away++;
      return { ...g, home, away };
    });
}

/** "12'", "45+2'" */
export const minuteText = (g: { minute: number; added?: number }) =>
  `${g.minute}${g.added ? `+${g.added}` : ""}'`;

/** "3', 7' e 12'" */
export function minutesText(goals: GoalMark[], side: GoalSide): string {
  const list = timeline(goals)
    .filter((g) => g.side === side)
    .map(minuteText);
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list.at(-1)}` : (list[0] ?? "");
}

export interface PeriodView {
  period: number;
  goals: TimelineGoal[];
  /** Intervalo depois deste tempo, em ms. Null: ainda no intervalo, ou não teve. */
  breakMs: number | null;
}

/** A partida dividida nos tempos, cada um com os seus gols e o intervalo depois. */
export function periodViews(segments: Segment[], goals: GoalMark[]): PeriodView[] {
  const events = timeline(goals);
  const periods = [
    ...new Set([...segments.map((s) => s.period), ...events.map((g) => g.period)]),
  ].sort((a, b) => a - b);
  return periods.map((period, i) => {
    const end = segments.filter((s) => s.period === period).at(-1)?.end;
    const next = segments.find((s) => s.period === periods[i + 1])?.start;
    return {
      period,
      goals: events.filter((g) => g.period === period),
      breakMs: end && next ? Date.parse(next) - Date.parse(end) : null,
    };
  });
}

/** Tempo de bola rolando de uma partida encerrada, em ms. Null se não tem horários. */
export const matchDuration = (m: Pick<Clock, "startedAt" | "endedAt" | "periods">) =>
  m.startedAt && m.endedAt ? playedMs(segmentsOf(m), Date.parse(m.endedAt)) : null;

/** Placar parcial dos jogos em andamento, pelo id do jogo. */
export function liveScores(
  matches: (Pick<Clock, "startedAt" | "homeScore" | "walkover"> & { id: number })[],
  goals: Map<number, GoalMark[]>,
): Map<number, { home: number; away: number }> {
  return new Map(matches.filter(isLive).map((m) => [m.id, goalCount(goals.get(m.id) ?? [])]));
}
