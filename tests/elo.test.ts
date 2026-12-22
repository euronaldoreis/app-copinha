import { describe, expect, it } from "vitest";
import { computeElo, toChance } from "@/lib/elo";
import type { AllData } from "@/lib/stats";

// Jogos entre os jogadores 1, 2 e 3, um por rodada, numa edição só.
type Game = [home: number, away: number, hs: number | null, as: number | null, opts?: { stage?: string; pens?: [number, number] }];
function make(games: Game[]): AllData {
  return {
    players: [1, 2, 3].map((id) => ({ id, name: `J${id}` })),
    teams: [],
    editions: [{ id: 1, number: 1, name: "Copinha 1", format: "liga" }],
    entries: [1, 2, 3].map((id) => ({ id: 100 + id, editionId: 1, playerId: id, teamId: null })),
    matches: games.map(([h, a, hs, as, o], i) => ({
      id: i + 1,
      editionId: 1,
      stage: o?.stage ?? "grupo",
      round: i + 1,
      slot: 0,
      groupLabel: "A",
      homeEntryId: 100 + h,
      awayEntryId: 100 + a,
      homeScore: hs,
      awayScore: as,
      homePens: o?.pens?.[0] ?? null,
      awayPens: o?.pens?.[1] ?? null,
    })),
  } as unknown as AllData;
}
const wins = (n: number): Game[] => Array.from({ length: n }, () => [1, 2, 2, 0] as Game);

describe("força (Elo)", () => {
  it("todos começam com 1000 e o que um ganha o outro perde", () => {
    const elo = computeElo(make([[1, 2, 1, 0]]));
    expect(elo.rating(3)).toBe(1000);
    expect(elo.rating(1)).toBe(1012);
    expect(elo.rating(1) + elo.rating(2)).toBe(2000);
    expect(elo.history(1)).toHaveLength(1);
    expect(elo.history(1)[0]).toMatchObject({ opponentId: 2, myScore: 1, oppScore: 0 });
  });

  it("goleada vale mais, e ganhar do mais fraco vale menos", () => {
    const one = computeElo(make([[1, 2, 1, 0]])).rating(1);
    const five = computeElo(make([[1, 2, 5, 0]])).rating(1);
    expect(five).toBeGreaterThan(one);
    const h = computeElo(make(wins(6))).history(1);
    expect(h[5].delta).toBeLessThan(h[0].delta);
  });

  it("vencer nos pênaltis vale mais que empatar e menos que vencer no jogo", () => {
    const pens = computeElo(make([[1, 2, 1, 1, { stage: "mata", pens: [4, 3] }]])).rating(1);
    const win = computeElo(make([[1, 2, 2, 1, { stage: "mata" }]])).rating(1);
    expect(pens).toBeGreaterThan(1000);
    expect(pens).toBeLessThan(win);
  });

  it("a ordem é a dos jogos, não a do cadastro, e jogo sem placar não conta", () => {
    const data = make([[1, 2, 2, 0], [2, 1, 1, 0], [1, 3, null, null]]);
    const shuffled = { ...data, matches: [...data.matches].reverse() };
    expect(computeElo(shuffled).rating(1)).toBe(computeElo(data).rating(1));
    expect(computeElo(data).history(3)).toHaveLength(0);
  });
});

describe("chance de vitória", () => {
  it("soma 100, tem empate só fora do mata-mata e nunca chega a 0 ou 100", () => {
    for (const e of [0.001, 0.2, 0.37, 0.5, 0.81, 0.999])
      for (const ko of [false, true]) {
        const c = toChance(e, 0.3, ko);
        expect(c.home + c.draw + c.away).toBe(100);
        expect(Math.min(c.home, c.away)).toBeGreaterThanOrEqual(1);
        expect(c.draw).toBeGreaterThanOrEqual(0);
        if (ko) expect(c.draw).toBe(0);
      }
  });

  it("sem nenhum jogo dos dois não há previsão; depois, o mais forte é favorito", () => {
    expect(computeElo(make([])).chance(1, 2, false)).toBeNull();
    const elo = computeElo(make(wins(6)));
    const c = elo.chance(1, 2, true)!;
    expect(c.home).toBeGreaterThan(60);
    // dos dois lados, a mesma conta
    expect(elo.chance(2, 1, true)).toMatchObject({ home: c.away, draw: 0, away: c.home });
  });

  it("diz de onde saiu: a força de cada um e o peso do retrospecto", () => {
    const elo = computeElo(make([...wins(6), [1, 3, 1, 1]]));
    const { basis } = elo.chance(1, 2, false)!;
    expect(basis).toMatchObject({ home: elo.rating(1), away: elo.rating(2) });
    expect(basis.h2h).toBeGreaterThan(0); // 6 vitórias seguidas ajudam
    // dois que nunca se enfrentaram: só a força conta
    expect(elo.chance(2, 3, false)!.basis.h2h).toBe(0);
  });

  it("zebra: só quando o azarão vence e os dois já têm jogos suficientes", () => {
    const elo = computeElo(make([...wins(8), [1, 2, 0, 1], [1, 2, 1, 1], [1, 2, 3, 0]]));
    const upset = elo.forecast(9)!.upset!;
    expect(upset.side).toBe("away");
    expect(upset.chance).toBe(elo.forecast(9)!.chance!.away);
    expect(upset.chance).toBeLessThanOrEqual(35);
    expect(elo.forecast(10)!.upset).toBeNull(); // empate
    expect(elo.forecast(11)!.upset).toBeNull(); // o favorito venceu
    expect(computeElo(make([...wins(3), [1, 2, 0, 1]])).forecast(4)!.upset).toBeNull(); // poucos jogos
  });
});
