// Aposta com a bola rolando: quanto falta para o jogo acabar, a cotação que muda
// com o placar e o relógio, e quando a aposta trava ou volta. Só funções puras.
import type { Bet, Goal, Match } from "@/db/schema";
import { toChance, type Chance } from "./elo";
import {
  EXTRA_FIRST,
  EXTRA_SECOND,
  SECOND_HALF,
  currentPeriod,
  goalCount,
  isLive,
  isPaused,
  parseTime,
  playedMs,
  segmentsOf,
  type GoalSide,
  type Segment,
} from "./live";
import type { AllData } from "./stats";
import { knockoutRounds } from "./tournament";

const MIN = 60_000;

/**
 * Quem está na sala vê o gol antes de ele ser marcado. Por isso a aposta só vale
 * se nenhum gol for marcado (e o jogo não acabar) neste tempo depois dela. É
 * também quanto o mercado fica fechado depois de cada gol.
 */
export const HOLD_MS = 20_000;
/** Fecha quando falta isto para acabar (na prorrogação, que é curta, um quarto dela). */
const LAST_MS = MIN;
/** A cotação anda de tanto em tanto tempo, para não mudar entre ler e tocar. */
const STEP_MS = 15_000;
/** Resultado praticamente certo não entra em aposta. */
const SURE = 0.95;
const MIN_ODDS = 105;
const MAX_ODDS = 1000;

// ---------------------------------------------------------------------------
// Duração

const isFifa = (game: string) => /fifa|\bfc ?\d*\b/i.test(game);

/**
 * Minutos de jogo combinados na copinha: 5, com final de 10. No FIFA, as
 * semifinais têm 7.
 */
export function matchMinutes(
  game: string,
  match: Pick<Match, "stage" | "round">,
  totalRounds: number,
): number {
  if (match.stage !== "mata") return 5;
  if (match.round === totalRounds) return 10;
  return match.round === totalRounds - 1 && isFifa(game) ? 7 : 5;
}

/** Quanto a partida real dura a mais que o combinado (faltas, replays), sem histórico. */
const USUAL_PACE = 1.25;
/** Partidas recentes que contam para o ritmo. */
const PACE_GAMES = 10;

const inPeriods = (segments: Segment[], from: number, to: number, now: number) =>
  playedMs(
    segments.filter((s) => s.period >= from && s.period <= to),
    now,
  );

/**
 * Ritmo de cada jogo (Bomba Patch, FIFA): duração real, com a bola rolando,
 * sobre a combinada. Aprende com as últimas partidas cronometradas.
 */
export function paceOf(data: AllData): (game: string) => number {
  const editions = new Map(data.editions.map((e) => [e.id, e]));
  const rounds = new Map(
    data.editions.map((e) => [e.id, knockoutRounds(data.matches.filter((m) => m.editionId === e.id))]),
  );
  const seen = { fifa: [] as { at: string; ratio: number }[], outros: [] as { at: string; ratio: number }[] };
  for (const m of data.matches) {
    const edition = editions.get(m.editionId);
    // Nos pênaltis o relógio segue rolando: não serve de medida.
    if (!edition || !m.endedAt || !m.periods?.length || m.walkover || m.homePens != null) continue;
    const real = inPeriods(m.periods, 1, SECOND_HALF, Date.parse(m.endedAt));
    const ratio = real / (matchMinutes(edition.game, m, rounds.get(m.editionId)!) * MIN);
    if (ratio < 0.5 || ratio > 4) continue; // esqueceram o relógio, ou foi um teste
    seen[isFifa(edition.game) ? "fifa" : "outros"].push({ at: m.endedAt, ratio });
  }
  const average = (list: { at: string; ratio: number }[]) => {
    const last = list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, PACE_GAMES);
    return (USUAL_PACE + last.reduce((sum, g) => sum + g.ratio, 0)) / (last.length + 1);
  };
  const pace = { fifa: average(seen.fifa), outros: average(seen.outros) };
  return (game) => pace[isFifa(game) ? "fifa" : "outros"];
}

export interface TimeLeft {
  /** Quanto falta da etapa (tempo normal ou prorrogação), em ms. */
  left: number;
  /** Duração estimada da etapa. */
  length: number;
  extra: boolean;
}

/**
 * Quanto falta. Antes do intervalo vale a estimativa; depois, os dois tempos
 * são iguais, então o primeiro diz quanto dura o segundo.
 */
export function timeLeft(segments: Segment[], estimate: number, now: number): TimeLeft {
  const period = currentPeriod(segments);
  const paused = isPaused(segments);
  const normal = inPeriods(segments, 1, SECOND_HALF, now);
  const twoHalves = (first: number, done: boolean, guess: number) =>
    // primeiro tempo curto demais é toque errado no Intervalo
    done && first >= guess / 8 ? first * 2 : guess;

  if (period > SECOND_HALF || (period === SECOND_HALF && paused)) {
    const first = inPeriods(segments, EXTRA_FIRST, EXTRA_FIRST, now);
    const done = period > EXTRA_FIRST || (period === EXTRA_FIRST && paused);
    // a prorrogação é um terço do tempo normal
    const length = twoHalves(first, done, normal / 3);
    const played = inPeriods(segments, EXTRA_FIRST, EXTRA_SECOND, now);
    return { left: Math.max(0, length - played), length, extra: true };
  }
  const first = inPeriods(segments, 1, 1, now);
  const length = twoHalves(first, period > 1 || paused, estimate);
  return { left: Math.max(0, length - normal), length, extra: false };
}

// ---------------------------------------------------------------------------
// Cotação

/** Chance de sair 0, 1, 2... gols com esta média. */
function poisson(mean: number): number[] {
  const out = [Math.exp(-mean)];
  for (let k = 1; k <= 14; k++) out.push((out[k - 1] * mean) / k);
  return out;
}

/** Como acaba um jogo com `diff` de saldo e estas médias de gols por sair. */
function finish(homeMean: number, awayMean: number, diff: number) {
  const h = poisson(homeMean);
  const a = poisson(awayMean);
  let home = 0;
  let draw = 0;
  let away = 0;
  for (let i = 0; i < h.length; i++)
    for (let j = 0; j < a.length; j++) {
      const p = h[i] * a[j];
      const end = diff + i - j;
      if (end > 0) home += p;
      else if (end < 0) away += p;
      else draw += p;
    }
  return { home, draw, away };
}

/** Gols por jogo no histórico, puxado para 2,5 enquanto há poucos jogos. */
export function goalAverage(matches: AllData["matches"]): number {
  const played = matches.filter((m) => m.homeScore != null && m.awayScore != null && !m.walkover);
  const goals = played.reduce((sum, m) => sum + m.homeScore! + m.awayScore!, 0);
  return (goals + 25) / (played.length + 10);
}

export interface LiveState {
  /** Previsão de antes do jogo. */
  before: Chance | null;
  knockout: boolean;
  /** Gols por jogo. */
  average: number;
  home: number;
  away: number;
  time: TimeLeft;
}

/**
 * Chance (0 a 1) de cada resultado daqui para a frente. Os gols que faltam sair
 * seguem a média do app, repartida para que, com 0 a 0 e o jogo inteiro pela
 * frente, dê a previsão de antes. No mata-mata, `home` e `away` são quem passa.
 */
export function liveChance(s: LiveState): { home: number; draw: number; away: number } {
  const before = s.before ?? toChance(0.5, 0.2, s.knockout);
  const strength = before.home / 100 + before.draw / 200;
  // Empate no mata-mata: prorrogação e pênaltis encurtam a vantagem do mais forte.
  const tie = s.knockout ? 0.5 + (strength - 0.5) / 2 : 0.5;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (low + high) / 2;
    const r = finish(s.average * mid, s.average * (1 - mid), 0);
    if (r.home + r.draw * tie < strength) low = mid;
    else high = mid;
  }
  const share = (low + high) / 2;

  const rest = s.time.length > 0 ? Math.min(1, s.time.left / s.time.length) : 0;
  const mean = s.average * rest * (s.time.extra ? 1 / 3 : 1);
  const r = finish(mean * share, mean * (1 - share), s.home - s.away);
  if (s.knockout) {
    const home = r.home + r.draw * (s.time.extra ? 0.5 : tie);
    return { home, draw: 0, away: 1 - home };
  }
  // O app prevê os empates pelo histórico: o ajuste some conforme o jogo anda.
  const start = finish(s.average * share, s.average * (1 - share), 0);
  const odds = (p: number) => Math.max(p, 0.01) / Math.max(1 - p, 0.01);
  const draw = r.draw * (odds(before.draw / 100) / odds(start.draw)) ** rest;
  const total = r.home + draw + r.away;
  return { home: r.home / total, draw: draw / total, away: r.away / total };
}

/** Cotação ao vivo, em centésimos. Null: resultado quase certo, sem aposta. */
export interface LiveOdds {
  home: number | null;
  draw: number | null;
  away: number | null;
}

const price = (chance: number) =>
  chance >= SURE
    ? null
    : Math.max(MIN_ODDS, Math.min(MAX_ODDS, Math.round(100 / Math.max(chance, 0.001))));

export type GoalStamp = Pick<Goal, "matchId" | "side" | "createdAt">;

const countAt = (goals: GoalStamp[], at: number) =>
  goalCount(goals.filter((g) => parseTime(g.createdAt) <= at) as { side: GoalSide }[]);

export interface LiveMarket {
  odds: LiveOdds;
  open: boolean;
  /** Por que está fechado: acabou de sair gol, ou o jogo está no fim. */
  why: "gol" | "fim" | null;
  /** Depois de um gol, quando reabre. */
  until: string | null;
}

type LiveMatch = Pick<
  Match,
  "editionId" | "stage" | "round" | "startedAt" | "endedAt" | "periods" | "homeScore" | "walkover"
>;

/**
 * Banca ao vivo: o que vale agora numa partida em andamento, com os gols dela.
 * Junta o que só depende do histórico (ritmo e média de gols) uma vez só.
 */
export function liveDesk(data: AllData) {
  const editions = new Map(data.editions.map((e) => [e.id, e]));
  const pace = paceOf(data);
  const average = goalAverage(data.matches);
  return (match: LiveMatch, goals: GoalStamp[], before: Chance | null, now: number): LiveMarket | null => {
    const edition = editions.get(match.editionId);
    if (!edition || edition.status !== "andamento" || !isLive(match)) return null;
    const rounds = knockoutRounds(data.matches.filter((m) => m.editionId === edition.id));
    const minutes = matchMinutes(edition.game, match, rounds);
    const time = timeLeft(segmentsOf(match), minutes * MIN * pace(edition.game), now);
    const knockout = match.stage !== "grupo";
    const chance = liveChance({
      before,
      knockout,
      average,
      ...countAt(goals, now),
      time: { ...time, left: Math.ceil(time.left / STEP_MS) * STEP_MS },
    });
    const last = Math.max(0, ...goals.map((g) => parseTime(g.createdAt)).filter((t) => t <= now));
    const why =
      time.left <= Math.min(LAST_MS, time.length / 4) ? "fim" : last + HOLD_MS > now ? "gol" : null;
    return {
      odds: {
        home: price(chance.home),
        draw: knockout ? null : price(chance.draw),
        away: price(chance.away),
      },
      open: why == null,
      why,
      until: why === "gol" ? new Date(last + HOLD_MS).toISOString() : null,
    };
  };
}

// ---------------------------------------------------------------------------
// Devolução

/** Por que a aposta ao vivo voltou: gol logo depois, fim do jogo, ou placar errado na hora. */
export type Refund = "gol" | "fim" | "placar";

/** A aposta ao vivo vale? `goals` são os da partida. */
export function liveRefund(
  bet: Pick<Bet, "createdAt" | "homeGoals" | "awayGoals">,
  match: Pick<Match, "endedAt">,
  goals: GoalStamp[],
): Refund | null {
  const at = parseTime(bet.createdAt);
  // Gol desfeito ou tirado depois: a cotação era de um placar que não existiu.
  const then = countAt(goals, at);
  if (then.home !== bet.homeGoals || then.away !== bet.awayGoals) return "placar";
  const inHold = (t: number) => t > at && t <= at + HOLD_MS;
  if (goals.some((g) => inHold(parseTime(g.createdAt)))) return "gol";
  if (match.endedAt && at + HOLD_MS >= Date.parse(match.endedAt)) return "fim";
  return null;
}
