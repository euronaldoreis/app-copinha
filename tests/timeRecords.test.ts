import { describe, expect, it } from "vitest";
import type { Edition, Entry, Goal, Match, Player } from "@/db/schema";
import { timeRecordItems } from "@/lib/recordItems";
import type { AllData } from "@/lib/stats";
import { goalClock } from "@/lib/live";
import { computeTimeRecords } from "@/lib/timeRecords";

const T0 = Date.parse("2026-12-28T23:00:00Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

const players = ["Ana", "Beto", "Caio"].map(
  (name, i) => ({ id: i + 1, name, photoUrl: null, avatar: null }) as unknown as Player,
);
const editions = [{ id: 1, number: 1, name: "Copinha #1" } as Edition];
const entries = players.map((p) => ({ id: p.id, editionId: 1, playerId: p.id }) as Entry);

let ids = 0;
/** Partida marcada ao vivo; `end` em minutos. Sem `end`, só tem o placar. */
const match = (home: number, away: number, hs: number | null, as: number | null, end?: number) =>
  ({
    id: ++ids,
    editionId: 1,
    homeEntryId: home,
    awayEntryId: away,
    homeScore: hs,
    awayScore: as,
    walkover: false,
    playedAt: at(ids * 60),
    startedAt: end == null ? null : at(0),
    endedAt: end == null ? null : at(end),
    periods: end == null ? null : [{ period: 1, start: at(0), end: at(end) }],
  }) as unknown as Match;
/** Gol aos `min` minutos de bola rolando, marcado na hora. */
const goal = (m: Match, side: "home" | "away", min: number, extra: Partial<Goal> = {}) =>
  ({
    id: ++ids,
    editionId: 1,
    matchId: m.id,
    side,
    minute: Math.floor(min) + 1,
    period: 1,
    createdAt: at(min),
    ...extra,
  }) as Goal;
const data = (matches: Match[]): AllData => ({ players, teams: [], editions, entries, matches });

describe("segundo exato do gol", () => {
  const m = match(1, 2, 1, 0, 10);

  it("desconta o intervalo", () => {
    const periods = [
      { period: 1, start: at(0), end: at(5) },
      { period: 2, start: at(8), end: at(13) },
    ];
    const g = goal(m, "home", 0, { minute: 7, period: 2, createdAt: at(9.5) });
    expect(goalClock(g, { periods, endedAt: at(13) })).toBe(6.5 * 60_000);
  });

  it("não existe se o minuto foi corrigido ou informado depois", () => {
    expect(goalClock(goal(m, "home", 2.5), m)).toBe(2.5 * 60_000);
    expect(goalClock(goal(m, "home", 2.5, { minute: 5 }), m)).toBeNull();
    expect(goalClock(goal(m, "home", 2.5, { minute: 10, createdAt: at(30) }), m)).toBeNull();
    expect(goalClock(goal(m, "home", 2.5), { periods: null, endedAt: null })).toBeNull();
  });

  it("entende o formato de data do banco", () => {
    expect(goalClock(goal(m, "home", 1.5, { createdAt: "2026-12-28 23:01:30" }), m)).toBe(90_000);
  });
});

describe("recordes de tempo", () => {
  it("sem partidas ao vivo, não há recordes nem cartões", () => {
    const records = computeTimeRecords(data([match(1, 2, 3, 0)]), []);
    expect(Object.values(records).every((r) => r === null)).toBe(true);
    expect(timeRecordItems(records)).toEqual([]);
  });

  it("gol mais rápido e mais tarde, com desempate nos segundos", () => {
    const a = match(1, 2, 1, 1, 12);
    const b = match(3, 1, 1, 1, 12);
    const r = computeTimeRecords(data([a, b]), [
      goal(a, "home", 0.9),
      goal(a, "away", 11.2),
      goal(b, "home", 0.5),
      goal(b, "away", 11.8),
    ]);
    expect(r.fastestGoal).toMatchObject({ player: { name: "Caio" }, clock: 30_000, matchId: b.id });
    expect(r.latestGoal).toMatchObject({ player: { name: "Ana" }, rival: { name: "Caio" } });
    const [fast, late] = timeRecordItems(r);
    expect(fast.layout).toMatchObject({ value: 30, clock: true });
    expect(fast.share).toContain("com 0:30 de jogo");
    expect(fast.href).toBe(`/edicoes/1/jogos/${b.id}`);
    expect(late.layout).toMatchObject({ value: 708, clock: true });
  });

  it("empate mantém o recorde mais antigo, e só o minuto não passa o segundo exato", () => {
    const a = match(1, 2, 1, 0, 12);
    const b = match(3, 1, 1, 0, 12);
    const c = match(2, 3, 1, 0, 12);
    const r = computeTimeRecords(data([c, b, a]), [
      goal(a, "home", 1.5),
      goal(b, "home", 1.5),
      goal(c, "home", 1.5, { createdAt: at(40) }),
    ]);
    expect(r.fastestGoal?.player.name).toBe("Ana");
    expect(r.latestGoal?.player.name).toBe("Ana");
  });

  it("minuto informado à mão aparece em minutos", () => {
    const a = match(1, 2, 1, 0);
    const r = computeTimeRecords(data([a]), [goal(a, "home", 2, { createdAt: at(99) })]);
    const [fast] = timeRecordItems(r);
    expect(fast.layout).toMatchObject({ value: 3, suffix: "'" });
    expect(fast.share).toContain("no minuto 3");
    // um gol só não é o mais rápido e o mais tarde ao mesmo tempo
    expect(r.latestGoal).toBeNull();
  });

  it("gols de partida em andamento e de W.O. não contam", () => {
    const live = match(1, 2, null, null, 12);
    const wo = { ...match(1, 3, 1, 0, 12), walkover: true } as Match;
    const r = computeTimeRecords(data([live, wo]), [goal(live, "home", 0.2), goal(wo, "home", 0.3)]);
    expect(r.fastestGoal).toBeNull();
    expect(r.longestMatch).toBeNull();
  });

  it("maior virada: de quem esteve mais gols atrás e venceu", () => {
    const small = match(1, 2, 2, 1, 12); // Ana virou de 0 a 1
    const big = match(3, 1, 3, 4, 12); // Ana virou de 1 a 3
    const draw = match(2, 3, 3, 3, 12); // buscou 0 a 3, mas empatou
    const r = computeTimeRecords(data([small, big, draw]), [
      goal(small, "away", 1),
      goal(small, "home", 2),
      goal(small, "home", 3),
      ...(["home", "away", "home", "home", "away", "away", "away"] as const).map((s, i) =>
        goal(big, s, i + 1),
      ),
      ...(["home", "home", "home", "away", "away", "away"] as const).map((s, i) =>
        goal(draw, s, i + 1),
      ),
    ]);
    expect(r.comeback).toMatchObject({
      winner: { name: "Ana" },
      loser: { name: "Caio" },
      winnerScore: 4,
      loserScore: 3,
      worst: { own: 1, rival: 3 },
    });
    const card = timeRecordItems(r).find((i) => i.id === "virada")!;
    expect(card.tagline).toBe("Ana perdia de 3 a 1 e ganhou");
  });

  it("sem o minuto de todos os gols, não dá para saber se houve virada", () => {
    const a = match(1, 2, 3, 1, 12);
    const r = computeTimeRecords(data([a]), [
      goal(a, "away", 1),
      goal(a, "home", 2),
      goal(a, "home", 3),
    ]);
    expect(r.comeback).toBeNull();
  });

  it("partida mais longa: só com duas ou mais cronometradas", () => {
    const a = match(1, 2, 0, 0, 12);
    const b = match(2, 3, 0, 1, 19.5);
    expect(computeTimeRecords(data([a]), []).longestMatch).toBeNull();
    const r = computeTimeRecords(data([a, b]), []);
    expect(r.longestMatch).toMatchObject({ matchId: b.id, ms: 19.5 * 60_000 });
    expect(timeRecordItems(r)[0].share).toContain("19:30 de bola rolando");
  });
});
