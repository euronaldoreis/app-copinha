import { describe, expect, it } from "vitest";
import { MAX_PASSING, passingTeams, passingTimes } from "@/lib/stickerPack";

const URN = ["Ajax", "Bangu", "Flamengo", "Íbis", "Milan", "Olaria", "Porto", "Santos", "Vasco"];

describe("pacote de figurinhas", () => {
  it("nunca mostra o time sorteado antes da hora", () => {
    for (const team of URN) expect(passingTeams(team, URN, "Ronaldo")).not.toContain(team);
    // mesmo escrito de outro jeito
    expect(passingTeams("ibis", URN, "Ronaldo")).not.toContain("Íbis");
  });

  it("passa só times da urna, sem repetir e até o limite", () => {
    const passing = passingTeams("Ajax", URN, "Ronaldo");
    expect(passing).toHaveLength(MAX_PASSING);
    expect(new Set(passing).size).toBe(MAX_PASSING);
    for (const t of passing) expect(URN).toContain(t);
  });

  it("mantém a ordem no mesmo sorteio e varia entre jogadores", () => {
    const a = passingTeams("Ajax", URN, "Ronaldo");
    expect(passingTeams("Ajax", [...URN].reverse(), "Ronaldo")).toEqual(a);
    expect(passingTeams("Ajax", URN, "Brando")).not.toEqual(a);
  });

  it("com um time só na urna, vai direto para a sorteada", () => {
    expect(passingTeams("Ajax", ["Ajax"], "Ronaldo")).toEqual([]);
    expect(passingTimes(0)).toEqual({ at: [], total: 0 });
  });

  it("vai ficando mais devagar", () => {
    const { at, total } = passingTimes(6);
    const gaps = at.map((t, i) => t - (at[i - 1] ?? 0));
    expect([...gaps].sort((a, b) => a - b)).toEqual(gaps);
    expect(at.at(-1)).toBe(total);
  });
});
