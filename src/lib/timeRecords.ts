// Recordes de tempo: saem das partidas marcadas ao vivo (minuto de cada gol e
// tempo de bola rolando). Só funções puras.
import type { Edition, Goal, Player } from "@/db/schema";
import { goalMarks, halfTimes } from "./gameTime";
import { goalClock, goalCount, matchDuration, timeline, type GoalMark } from "./live";
import type { AllData } from "./stats";

export interface GoalRecord {
  player: Player;
  rival: Player;
  edition: Edition;
  matchId: number;
  minute: number;
  added?: number;
  period: number;
  /** O minuto é o do placar do jogo, de 0 a 90. */
  board: boolean;
  /** Bola rolando até o gol, em ms. Null: só se sabe o minuto, informado à mão. */
  clock: number | null;
}

export interface TimeRecords {
  fastestGoal: GoalRecord | null;
  latestGoal: GoalRecord | null;
  /** Vitória de quem esteve mais gols atrás. */
  comeback: {
    winner: Player;
    loser: Player;
    edition: Edition;
    matchId: number;
    winnerScore: number;
    loserScore: number;
    /** O pior momento de quem virou. */
    worst: { own: number; rival: number };
  } | null;
  longestMatch: {
    home: Player;
    away: Player;
    edition: Edition;
    matchId: number;
    homeScore: number;
    awayScore: number;
    ms: number;
  } | null;
}

/**
 * Recordes de tempo de todas as partidas encerradas. Empate mantém o mais
 * antigo: recorde só cai se for batido.
 */
export function computeTimeRecords(data: AllData, goals: Goal[]): TimeRecords {
  const playerById = new Map(data.players.map((p) => [p.id, p]));
  const editionById = new Map(data.editions.map((e) => [e.id, e]));
  const playerOf = new Map(data.entries.map((e) => [e.id, playerById.get(e.playerId)]));
  const byMatch = new Map<number, Goal[]>();
  for (const g of goals) byMatch.set(g.matchId, [...(byMatch.get(g.matchId) ?? []), g]);

  const records: TimeRecords = {
    fastestGoal: null,
    latestGoal: null,
    comeback: null,
    longestMatch: null,
  };
  // Sem o segundo exato, conta a favor do recorde que já existe.
  type Timed = GoalRecord & { minuteMs: number };
  const soonest = (g: Timed) => g.clock ?? g.minute * g.minuteMs - 1;
  const latest = (g: Timed) => g.clock ?? (g.minute - 1) * g.minuteMs;
  let first: Timed | null = null;
  let last: Timed | null = null;
  // encerradas: a hora de agora não entra na conta
  const marks = goalMarks(goals, data, 0);
  const halfOf = halfTimes(data);
  let timed = 0;
  let scored = 0;

  const played = data.matches
    .filter((m) => m.homeScore != null && m.awayScore != null && !m.walkover)
    .sort((a, b) => (a.playedAt ?? "").localeCompare(b.playedAt ?? "") || a.id - b.id);

  for (const m of played) {
    const home = playerOf.get(m.homeEntryId ?? -1);
    const away = playerOf.get(m.awayEntryId ?? -1);
    const edition = editionById.get(m.editionId);
    if (!home || !away || !edition) continue;
    const list = byMatch.get(m.id) ?? [];

    const half = halfOf(m);
    const shown = marks.get(m.id) ?? [];
    for (const [i, g] of list.entries()) {
      const [player, rival] = g.side === "home" ? [home, away] : [away, home];
      const { minute, added, period } = shown[i];
      const goal: Timed = {
        player,
        rival,
        edition,
        matchId: m.id,
        minute,
        added,
        period,
        board: half != null,
        // no placar, o minuto escrito à mão não se compara com o do relógio
        clock: half != null && g.manual ? null : goalClock(g, m),
        // quanto dura, de verdade, um minuto dos que aparecem no app
        minuteMs: half != null ? half / 45 : 60_000,
      };
      scored++;
      if (!first || soonest(goal) < soonest(first)) first = goal;
      if (!last || latest(goal) > latest(last)) last = goal;
    }

    // Duração só de partida com o relógio marcado: horário informado à mão
    // inclui o intervalo.
    const ms = m.periods?.length ? matchDuration(m) : null;
    if (ms != null) {
      timed++;
      if (ms > (records.longestMatch?.ms ?? 0))
        records.longestMatch = {
          home,
          away,
          edition,
          matchId: m.id,
          homeScore: m.homeScore!,
          awayScore: m.awayScore!,
          ms,
        };
    }

    // Virada: precisa da história completa do placar.
    const count = goalCount(list as GoalMark[]);
    if (count.home !== m.homeScore || count.away !== m.awayScore || count.home === count.away)
      continue;
    const homeWon = count.home > count.away;
    let worst = { own: 0, rival: 0 };
    for (const t of timeline(list as GoalMark[])) {
      const now = homeWon ? { own: t.home, rival: t.away } : { own: t.away, rival: t.home };
      if (now.rival - now.own > worst.rival - worst.own) worst = now;
    }
    const down = worst.rival - worst.own;
    const best = records.comeback;
    if (down > 0 && (!best || down > best.worst.rival - best.worst.own))
      records.comeback = {
        winner: homeWon ? home : away,
        loser: homeWon ? away : home,
        edition,
        matchId: m.id,
        winnerScore: Math.max(count.home, count.away),
        loserScore: Math.min(count.home, count.away),
        worst,
      };
  }

  records.fastestGoal = first;
  records.latestGoal = last;
  // Com uma partida (ou um gol) só, não há o que comparar.
  if (timed < 2) records.longestMatch = null;
  if (scored < 2) records.latestGoal = null;
  return records;
}
