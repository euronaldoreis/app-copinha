// Tempo de cada jogo: quanto dura a partida combinada, quanto ela leva de
// verdade e o minuto do placar. Só funções puras.
import type { Goal, Match } from "@/db/schema";
import {
  EXTRA_FIRST,
  EXTRA_SECOND,
  SECOND_HALF,
  currentPeriod,
  isPaused,
  parseTime,
  playedMs,
  segmentsOf,
  type GoalMark,
  type GoalSide,
  type Segment,
} from "./live";
import type { AllData } from "./stats";
import { knockoutRounds } from "./tournament";

const MIN = 60_000;

type Family = "fifa" | "bomba" | "outro";

/** O que muda o tempo de um jogo é a família dele, não a versão. */
function familyOf(game: string): Family {
  if (/fifa|\bfc ?\d*\b/i.test(game)) return "fifa";
  return /bomba|\bpatch\b|\bpes\b|pro evolution|winning eleven/i.test(game) ? "bomba" : "outro";
}

/**
 * Jogos em que o placar vai sempre de 0 a 90, com o relógio acelerado para caber
 * na duração escolhida: FIFA (EA FC) e Bomba Patch, um mod do Pro Evolution
 * Soccer. Com 5 minutos escolhidos, um minuto do placar passa em uns 7 segundos
 * no FIFA e em uns 3 no Bomba Patch (ver matchMinutes).
 */
export const hasBoard = (game: string) => familyOf(game) !== "outro";

// ---------------------------------------------------------------------------
// Duração

/**
 * Minutos da partida inteira, pelo que é combinado na copinha: escolhe-se 5, com
 * final de 10 e, no FIFA, semifinais de 7. No Bomba Patch o número escolhido é o
 * da partida; no FIFA, o de cada tempo, e ela dura o dobro.
 */
export function matchMinutes(
  game: string,
  match: Pick<Match, "stage" | "round">,
  totalRounds: number,
): number {
  const fifa = familyOf(game) === "fifa";
  const toEnd = match.stage === "mata" ? totalRounds - match.round : null;
  const chosen = toEnd === 0 ? 10 : toEnd === 1 && fifa ? 7 : 5;
  return fifa ? chosen * 2 : chosen;
}

/**
 * Quanto a partida real dura a mais que o combinado (replays, comemorações,
 * acréscimos), sem histórico. Uma de 10 minutos no Bomba Patch leva de 12 a 15.
 */
const USUAL_PACE: Record<Family, number> = { fifa: 1.25, bomba: 1.35, outro: 1.35 };
/** Partidas recentes que contam para o ritmo. */
const PACE_GAMES = 10;

/** Bola rolando entre dois tempos da partida, em ms. */
export const inPeriods = (segments: Segment[], from: number, to: number, now: number) =>
  playedMs(
    segments.filter((s) => s.period >= from && s.period <= to),
    now,
  );

const roundsOf = (data: AllData) =>
  new Map(
    data.editions.map((e) => [e.id, knockoutRounds(data.matches.filter((m) => m.editionId === e.id))]),
  );

/**
 * Ritmo de cada jogo (Bomba Patch, FIFA): duração real, com a bola rolando,
 * sobre a combinada. Aprende com as últimas partidas cronometradas.
 */
export function paceOf(data: AllData): (game: string) => number {
  const editions = new Map(data.editions.map((e) => [e.id, e]));
  const rounds = roundsOf(data);
  type Timed = { at: string; ratio: number };
  const seen: Record<Family, Timed[]> = { fifa: [], bomba: [], outro: [] };
  for (const m of data.matches) {
    const edition = editions.get(m.editionId);
    // Nos pênaltis o relógio segue rolando: não serve de medida.
    if (!edition || !m.endedAt || !m.periods?.length || m.walkover || m.homePens != null) continue;
    const real = inPeriods(m.periods, 1, SECOND_HALF, Date.parse(m.endedAt));
    const ratio = real / (matchMinutes(edition.game, m, rounds.get(m.editionId)!) * MIN);
    if (ratio < 0.5 || ratio > 4) continue; // esqueceram o relógio, ou foi um teste
    seen[familyOf(edition.game)].push({ at: m.endedAt, ratio });
  }
  const average = (kind: Family) => {
    const last = seen[kind].sort((a, b) => b.at.localeCompare(a.at)).slice(0, PACE_GAMES);
    return (USUAL_PACE[kind] + last.reduce((sum, g) => sum + g.ratio, 0)) / (last.length + 1);
  };
  const pace = { fifa: average("fifa"), bomba: average("bomba"), outro: average("outro") };
  return (game) => pace[familyOf(game)];
}

type TimedMatch = Pick<Match, "editionId" | "stage" | "round">;

/** Quanto a partida deve durar, com a bola rolando, em ms reais. */
export function estimates(data: AllData): (match: TimedMatch) => number {
  const games = new Map(data.editions.map((e) => [e.id, e.game]));
  const rounds = roundsOf(data);
  const pace = paceOf(data);
  return (m) => {
    const game = games.get(m.editionId) ?? "";
    return matchMinutes(game, m, rounds.get(m.editionId) ?? 0) * MIN * pace(game);
  };
}

/**
 * Quanto deve durar cada tempo, em ms reais, para os jogos com o minuto do
 * placar. Null: vale o relógio de verdade.
 */
export function halfTimes(data: AllData): (match: TimedMatch) => number | null {
  const boards = new Set(data.editions.filter((e) => hasBoard(e.game)).map((e) => e.id));
  const estimate = estimates(data);
  return (m) => (boards.has(m.editionId) ? estimate(m) / 2 : null);
}

// ---------------------------------------------------------------------------
// Minuto do placar

/** Minuto do placar em que cada tempo acaba: 45, 90 e, na prorrogação, 105 e 120. */
const LIMITS = [0, 45, 90, 105, 120];
/** Até onde vão os acréscimos ("45+5"). */
const MAX_ADDED = 5;

export interface Board {
  segments: Segment[];
  /** Estimativa de um tempo, em ms reais. */
  half: number;
  /** Partida encerrada. */
  over: boolean;
}

export interface BoardMinute {
  minute: number;
  added: number;
}

/** Tempo da partida que já acabou: o último trecho dele fechou. */
const isDone = (segments: Segment[], period: number) =>
  segments.filter((s) => s.period === period).at(-1)?.end != null;

/**
 * Ninguém marcou o intervalo: um trecho só vale pelo tempo normal inteiro. É o
 * que resta quando ele passa bastante do que duraria o primeiro tempo.
 */
function isWhole({ segments, half, over }: Board, now: number) {
  const normal = new Set(segments.map((s) => s.period).filter((p) => p <= SECOND_HALF));
  if (normal.size !== 1) return false;
  if (normal.has(SECOND_HALF)) return true;
  if (isPaused(segments) && !over) return false; // no intervalo
  return inPeriods(segments, 1, 1, now) > (half * 4) / 3;
}

/** Duração de um tempo: a real, se já acabou, ou a que se espera dele. */
function periodLength(segments: Segment[], period: number, half: number): number {
  const first = (p: number, guess: number) => {
    const own = isDone(segments, p) ? inPeriods(segments, p, p, 0) : 0;
    // curto demais é toque errado no botão
    return own >= guess / 4 ? own : guess;
  };
  if (period === 1) return first(1, half);
  // os dois tempos são iguais: o primeiro diz quanto dura o segundo
  if (period === SECOND_HALF) return first(SECOND_HALF, first(1, half));
  const extra = first(1, half) / 3;
  return period === EXTRA_FIRST ? first(EXTRA_FIRST, extra) : first(EXTRA_SECOND, first(EXTRA_FIRST, extra));
}

/**
 * O que o placar do jogo marca num instante. É uma estimativa enquanto o tempo
 * corre; quando ele acaba, a duração real acerta os minutos dele.
 */
export function boardMinute(board: Board, at: number, now = at): BoardMinute {
  const { segments, half } = board;
  const inside = segments.filter((s) => Date.parse(s.start) <= at).at(-1) ?? segments[0];
  if (!inside) return { minute: 1, added: 0 };
  const { period } = inside;
  const whole = period <= SECOND_HALF && isWhole(board, now);
  const start = whole ? 0 : LIMITS[period - 1];
  const limit = whole ? LIMITS[SECOND_HALF] : LIMITS[period];
  const done = isDone(segments, period);
  const length = !whole
    ? periodLength(segments, period, half)
    : done
      ? inPeriods(segments, period, period, now)
      : half * 2;
  const played = playedMs(
    segments
      .filter((s) => s.period === period && Date.parse(s.start) <= at)
      .map((s) => ({ ...s, end: s.end && Date.parse(s.end) <= at ? s.end : null })),
    at,
  );
  const minute = start + Math.floor((played * (limit - start)) / length) + 1;
  if (minute <= limit) return { minute, added: 0 };
  return { minute: limit, added: done ? 0 : Math.min(minute - limit, MAX_ADDED) };
}

/**
 * Até que minuto do placar um gol pode ir: 120 só com prorrogação. No mata-mata
 * em que só o placar foi lançado, não dá para saber se ela teve.
 */
export const lastMinute = (segments: Segment[], knockout: boolean) => {
  const extra = segments.length > 0 ? currentPeriod(segments) > SECOND_HALF : knockout;
  return LIMITS[extra ? EXTRA_SECOND : SECOND_HALF];
};

/** Em que tempo cai um minuto do placar informado à mão. */
export function boardPeriod(segments: Segment[], minute: number): number {
  const wanted = LIMITS.findIndex((limit, i) => i > 0 && minute <= limit);
  const played = [...new Set(segments.map((s) => s.period))].sort((a, b) => a - b);
  // só o placar foi lançado: vale o minuto
  if (played.length === 0) return wanted;
  return played.find((p) => p >= wanted) ?? currentPeriod(segments);
}

type ClockedMatch = Pick<Match, "id" | "periods" | "startedAt" | "endedAt" | "homeScore">;

/**
 * Instante do gol dentro da partida. Se o horário dela foi corrigido depois (ou
 * o gol, informado), sai do minuto de tempo real que ficou guardado.
 */
function instantOf(goal: Pick<Goal, "minute" | "createdAt">, segments: Segment[], end: number) {
  const at = parseTime(goal.createdAt);
  if (at >= Date.parse(segments[0].start) && at <= end) return at;
  let left = (goal.minute - 0.5) * MIN;
  for (const s of segments) {
    const start = Date.parse(s.start);
    const length = (s.end ? Date.parse(s.end) : end) - start;
    if (left <= length) return start + left;
    left -= length;
  }
  return end;
}

/**
 * Minuto de um gol como aparece no app. No placar, sai do instante em que foi
 * marcado; corrigido ou informado à mão, vale o que foi escrito.
 */
export function goalMinute(
  goal: Pick<Goal, "minute" | "createdAt" | "manual">,
  match: ClockedMatch,
  half: number | null,
  now: number,
): BoardMinute {
  if (half == null || goal.manual || !match.periods?.length) return { minute: goal.minute, added: 0 };
  const segments = segmentsOf(match);
  const end = match.endedAt ? Date.parse(match.endedAt) : now;
  return boardMinute(
    { segments, half, over: match.homeScore != null },
    instantOf(goal, segments, end),
    end,
  );
}

/** Gols por jogo, com o minuto que aparece no app. */
export function goalMarks(rows: Goal[], data: AllData, now: number): Map<number, GoalMark[]> {
  const matches = new Map(data.matches.map((m) => [m.id, m]));
  const halfOf = halfTimes(data);
  const map = new Map<number, GoalMark[]>();
  for (const g of rows) {
    const match = matches.get(g.matchId);
    if (!match) continue;
    const list = map.get(g.matchId) ?? [];
    list.push({
      id: g.id,
      side: g.side as GoalSide,
      period: g.period,
      ...goalMinute(g, match, halfOf(match), now),
    });
    map.set(g.matchId, list);
  }
  return map;
}
