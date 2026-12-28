// Recordes de tempo: saem das partidas marcadas ao vivo (minuto de cada gol e
// tempo de bola rolando). Só funções puras.
import type { Edition, Goal, Match, Player } from "@/db/schema";
import { goalCount, matchDuration, timeline, type GoalMark } from "./live";
import type { AllData } from "./stats";

export interface GoalRecord {
  player: Player;
  rival: Player;
  edition: Edition;
  matchId: number;
  minute: number;
  period: number;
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

/** O banco grava "2026-12-28 23:00:00" (UTC) por conta própria; o app grava em ISO. */
const parseTime = (value: string) =>
  Date.parse(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);

/**
 * Bola rolando no instante em que o gol foi marcado. Só vale para gol marcado
 * durante a partida e com o minuto original: corrigido ou informado depois, o
 * segundo exato se perde.
 */
export function goalClock(
  goal: Pick<Goal, "minute" | "createdAt">,
  match: Pick<Match, "periods" | "endedAt">,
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
  const soonest = (g: Pick<GoalRecord, "clock" | "minute">) => g.clock ?? g.minute * 60_000 - 1;
  const latest = (g: Pick<GoalRecord, "clock" | "minute">) => g.clock ?? (g.minute - 1) * 60_000;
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

    for (const g of list) {
      const [player, rival] = g.side === "home" ? [home, away] : [away, home];
      const { minute, period } = g;
      const goal = {
        player,
        rival,
        edition,
        matchId: m.id,
        minute,
        period,
        clock: goalClock(g, m),
      };
      scored++;
      if (!records.fastestGoal || soonest(goal) < soonest(records.fastestGoal))
        records.fastestGoal = goal;
      if (!records.latestGoal || latest(goal) > latest(records.latestGoal))
        records.latestGoal = goal;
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

  // Com uma partida (ou um gol) só, não há o que comparar.
  if (timed < 2) records.longestMatch = null;
  if (scored < 2) records.latestGoal = null;
  return records;
}
