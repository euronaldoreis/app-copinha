// Força dos jogadores (Elo) e chance de vitória, calculadas dos placares.
//
// Cada um começa com 1000. A cada jogo o vencedor tira pontos do perdedor:
// ganhar de alguém mais forte vale mais, ganhar de alguém mais fraco vale
// menos, e goleada pesa um pouco mais. Nada é gravado: tudo sai dos jogos.
import type { Edition } from "@/db/schema";
import { matchOrder, stageName, type AllData } from "./stats";
import { knockoutRounds } from "./tournament";

export const ELO_START = 1000;
/** Quanto um jogo mexe na força (no máximo, sem contar a goleada). */
const K = 24;
/** Jogos até a força valer para ranking e zebra. */
export const ELO_MIN_GAMES = 5;
/** "Fase": a variação da força nos últimos jogos. */
export const FORM_GAMES = 10;
/** Zebra: quem venceu tinha até esta chance (sem contar o empate). */
export const UPSET_MAX = 0.35;
/** O retrospecto entre os dois desloca a diferença de força até este tanto. */
const H2H_MAX = 100;

/** Chances em %, inteiras e somando 100. No mata-mata não há empate. */
export interface Chance {
  home: number;
  draw: number;
  away: number;
}

/** A previsão de um jogo e do que ela saiu, para explicar a conta. */
export interface Forecast extends Chance {
  basis: {
    /** Força de cada lado antes do jogo. */
    home: number;
    away: number;
    /** Ajuste do retrospecto entre os dois: positivo ajuda o mandante. */
    h2h: number;
  };
}

export interface EloPoint {
  matchId: number;
  edition: Edition;
  label: string;
  opponentId: number;
  myScore: number;
  oppScore: number;
  /** Força depois do jogo e quanto mudou com ele. */
  rating: number;
  delta: number;
}

export interface MatchForecast {
  /** Chances antes do jogo. */
  chance: Forecast | null;
  /** Zebra: de que lado venceu e a chance que tinha antes. */
  upset: { side: "home" | "away"; chance: number } | null;
}

export interface Elo {
  /** Força atual (1000 para quem ainda não jogou). */
  rating: (playerId: number) => number;
  /** Jogo a jogo, do mais antigo ao mais recente. */
  history: (playerId: number) => EloPoint[];
  /** Variação da força nos últimos jogos. */
  form: (playerId: number) => number;
  /** Como estava a previsão de um jogo já disputado. */
  forecast: (matchId: number) => MatchForecast | undefined;
  /** Chance de cada um se jogassem agora (null se nenhum dos dois já jogou). */
  chance: (homeId: number, awayId: number, knockout: boolean) => Forecast | null;
}

/** Resultado esperado (0 a 1) de quem está `diff` pontos na frente. */
export const expected = (diff: number) => 1 / (1 + 10 ** (-diff / 400));

/** 1 entre iguais, caindo a 0 quanto mais desigual o jogo. */
const evenness = (e: number) => 4 * e * (1 - e);

/** Goleada pesa mais: 1 gol = 1, 2 = 1,5, 3 = 1,75, 4 = 1,875... */
function marginWeight(goals: number) {
  if (goals <= 1) return 1;
  if (goals === 2) return 1.5;
  return (11 + goals) / 8;
}

/**
 * Divide o resultado esperado em vitória, empate e derrota. O empate é mais
 * provável entre iguais e some quando um é muito mais forte.
 */
export function toChance(e: number, drawRate: number, knockout: boolean): Chance {
  const draw = knockout ? 0 : drawRate * evenness(e);
  // ninguém tem 0% nem 100%
  const pct = (p: number) => Math.max(1, Math.min(99, Math.round(p * 100)));
  if (knockout) {
    const home = pct(e);
    return { home, draw: 0, away: 100 - home };
  }
  const home = pct(e - draw / 2);
  const away = pct(1 - e - draw / 2);
  return { home, draw: Math.max(0, 100 - home - away), away };
}

export function computeElo(data: AllData): Elo {
  const playerOf = new Map(data.entries.map((e) => [e.id, e.playerId]));
  const editionById = new Map(data.editions.map((e) => [e.id, e]));
  const byEdition = new Map<number, AllData["matches"]>();
  for (const m of data.matches) {
    const list = byEdition.get(m.editionId);
    if (list) list.push(m);
    else byEdition.set(m.editionId, [m]);
  }
  const rounds = new Map([...byEdition].map(([id, list]) => [id, knockoutRounds(list)]));

  const games = data.matches
    .flatMap((m) => {
      const edition = editionById.get(m.editionId);
      const homeId = playerOf.get(m.homeEntryId ?? -1);
      const awayId = playerOf.get(m.awayEntryId ?? -1);
      if (!edition || homeId == null || awayId == null) return [];
      // W.O. não diz nada sobre a força de ninguém.
      if (m.homeScore == null || m.awayScore == null || m.walkover) return [];
      const totalRounds = rounds.get(edition.id) ?? 0;
      return [
        { m, edition, homeId, awayId, totalRounds, order: matchOrder(m, totalRounds) },
      ];
    })
    .sort(
      (x, y) =>
        x.edition.number - y.edition.number ||
        x.edition.id - y.edition.id ||
        x.order - y.order ||
        x.m.id - y.m.id,
    );

  const ratings = new Map<number, number>();
  const history = new Map<number, EloPoint[]>();
  const forecasts = new Map<number, MatchForecast>();
  const rating = (id: number) => ratings.get(id) ?? ELO_START;
  const played = (id: number) => history.get(id)?.length ?? 0;

  // Retrospecto do par: quanto o de menor id rendeu além do esperado.
  const pairs = new Map<string, { over: number; games: number }>();
  const pairKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const pairShift = (a: number, b: number) => {
    const p = pairs.get(pairKey(a, b));
    if (!p) return 0;
    // com poucos jogos entre os dois, o retrospecto quase não pesa
    const shift = (p.over / (p.games + 8)) * 400 * (a < b ? 1 : -1);
    return Math.max(-H2H_MAX, Math.min(H2H_MAX, shift));
  };

  // Empates da fase de grupos sobre os esperados se todo jogo fosse entre
  // iguais, partindo de 20% (para os primeiros jogos não decidirem sozinhos).
  let draws = 4;
  let evenGames = 20;

  const expectedFor = (a: number, b: number) =>
    expected(rating(a) - rating(b) + pairShift(a, b));
  const chance = (a: number, b: number, knockout: boolean): Forecast | null =>
    played(a) + played(b) === 0
      ? null
      : {
          ...toChance(expectedFor(a, b), Math.min(0.5, draws / evenGames), knockout),
          basis: {
            home: Math.round(rating(a)),
            away: Math.round(rating(b)),
            h2h: Math.round(pairShift(a, b)),
          },
        };

  for (const { m, edition, homeId, awayId, totalRounds } of games) {
    const knockout = m.stage !== "grupo";
    const goals = m.homeScore! - m.awayScore!;
    const pens = knockout ? (m.homePens ?? 0) - (m.awayPens ?? 0) : 0;
    const win = Math.sign(goals || pens);

    // A previsão é a de antes do jogo.
    const e = expectedFor(homeId, awayId);
    const before = chance(homeId, awayId, knockout);
    const settled = Math.min(played(homeId), played(awayId)) >= ELO_MIN_GAMES;
    const winnerE = win > 0 ? e : 1 - e;
    forecasts.set(m.id, {
      chance: before,
      upset:
        before && settled && win !== 0 && winnerE <= UPSET_MAX
          ? win > 0
            ? { side: "home", chance: before.home }
            : { side: "away", chance: before.away }
          : null,
    });

    // Vencer nos pênaltis vale mais que empatar e menos que vencer no jogo.
    const score = goals !== 0 ? (goals > 0 ? 1 : 0) : 0.5 + 0.25 * win;
    const base = expected(rating(homeId) - rating(awayId));
    const delta = K * marginWeight(Math.abs(goals)) * (score - base);

    const pair = pairs.get(pairKey(homeId, awayId)) ?? { over: 0, games: 0 };
    pair.over += (score - base) * (homeId < awayId ? 1 : -1);
    pair.games++;
    pairs.set(pairKey(homeId, awayId), pair);
    if (!knockout) {
      evenGames += evenness(e);
      if (goals === 0) draws++;
    }

    const label = stageName(m, edition, totalRounds);
    const add = (id: number, opponentId: number, d: number, mine: number, theirs: number) => {
      const next = rating(id) + d;
      ratings.set(id, next);
      const list = history.get(id) ?? [];
      list.push({
        matchId: m.id,
        edition,
        label,
        opponentId,
        myScore: mine,
        oppScore: theirs,
        rating: next,
        delta: d,
      });
      history.set(id, list);
    };
    add(homeId, awayId, delta, m.homeScore!, m.awayScore!);
    add(awayId, homeId, -delta, m.awayScore!, m.homeScore!);
  }

  return {
    rating: (id) => Math.round(rating(id)),
    history: (id) => history.get(id) ?? [],
    form: (id) =>
      Math.round((history.get(id) ?? []).slice(-FORM_GAMES).reduce((sum, p) => sum + p.delta, 0)),
    forecast: (matchId) => forecasts.get(matchId),
    chance,
  };
}
