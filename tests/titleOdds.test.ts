import { describe, expect, it } from "vitest";
import { expected, toChance } from "@/lib/elo";
import { titleChances } from "@/lib/titleOdds";
import {
  planMatches,
  resolveKnockout,
  type EntryLike,
  type FormatConfig,
  type MatchLike,
} from "@/lib/tournament";

const config = (over: Partial<FormatConfig>): FormatConfig => ({
  format: "grupos",
  groupsCount: 2,
  legs: 1,
  pairing: "interno",
  crossGames: 0,
  qualifiers: 4,
  thirdPlace: true,
  playoffs: 0,
  ...over,
});

function setup(n: number, over: Partial<FormatConfig> = {}) {
  const c = config(over);
  const entries: EntryLike[] = Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    seed: i,
    groupLabel: c.format === "grupos" ? "ABCD"[i % c.groupsCount] : c.format === "liga" ? "A" : null,
  }));
  const matches: MatchLike[] = planMatches(c, entries).map((m, i) => ({
    ...m,
    id: i + 1,
    homeScore: null,
    awayScore: null,
    homePens: null,
    awayPens: null,
  }));
  return { entries, matches };
}

/** Quanto menor o id, mais forte. */
const byStrength = (home: number, away: number, knockout: boolean) =>
  toChance(expected((away - home) * 60), 0.2, knockout);
const total = (r: Map<number, number>) => [...r.values()].reduce((a, b) => a + b, 0);

describe("chance de título", () => {
  it("soma 1, favorece os mais fortes e é sempre a mesma para a mesma situação", () => {
    const { entries, matches } = setup(8);
    const r = titleChances(entries, matches, byStrength);
    expect(total(r)).toBeCloseTo(1, 6);
    expect(r.get(1)!).toBeGreaterThan(r.get(4)!);
    expect(r.get(4)!).toBeGreaterThan(r.get(8)!);
    expect([...titleChances(entries, [...matches].reverse(), byStrength)]).toEqual([...r]);
  });

  it("vale para todos os formatos, inclusive repescagem sem confronto escolhido", () => {
    const formats: [number, Partial<FormatConfig>][] = [
      [12, { qualifiers: 8, playoffs: 2 }],
      [6, { format: "liga", groupsCount: 0, qualifiers: 0, thirdPlace: false }],
      [6, { format: "liga", groupsCount: 0, qualifiers: 2, thirdPlace: false }],
      [7, { format: "mata", groupsCount: 0, qualifiers: 0 }],
    ];
    for (const [n, over] of formats) {
      const { entries, matches } = setup(n, over);
      const r = titleChances(entries, matches, byStrength, 400);
      expect(total(r)).toBeCloseTo(1, 6);
      expect(r.get(1)!).toBeGreaterThan(r.get(n)!);
    }
  });

  it("quem saiu ou já perdeu no mata-mata não tem chance", () => {
    const { entries, matches } = setup(8);
    const left = entries.map((e) => (e.id === 1 ? { ...e, withdrawnStage: "grupo" } : e));
    expect(titleChances(left, matches, byStrength).get(1)).toBe(0);

    for (const m of matches)
      if (m.stage === "grupo")
        Object.assign(m, m.homeEntryId! < m.awayEntryId! ? { homeScore: 1, awayScore: 0 } : { homeScore: 0, awayScore: 1 });
    const bracket = resolveKnockout(entries, matches).matches;
    const semi = bracket.find((m) => m.stage === "mata" && m.round === 1)!;
    const [winner, loser] = [semi.awayEntryId!, semi.homeEntryId!];
    Object.assign(semi, { homeScore: 0, awayScore: 1 });
    const after = titleChances(entries, resolveKnockout(entries, bracket).matches, byStrength);
    expect(after.get(loser)).toBe(0);
    expect(after.get(winner)!).toBeGreaterThan(0);
    // só os três que ainda estão na chave
    expect([...after.values()].filter((p) => p > 0)).toHaveLength(3);
    expect(total(after)).toBeCloseTo(1, 6);
  });
});
