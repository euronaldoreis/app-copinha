import { describe, expect, it } from "vitest";
import { introFact, introPhase, sideColors } from "@/lib/matchIntro";
import type { Rivalry, RivalryGame } from "@/lib/stats";

const game = (over: Partial<RivalryGame> = {}) =>
  ({
    aScore: 2,
    bScore: 1,
    aPens: null,
    bPens: null,
    winner: "a",
    edition: { name: "Copinha 4" },
    ...over,
  }) as RivalryGame;
const rivalry = (over: Partial<Rivalry> = {}) =>
  ({
    games: [game()],
    knockouts: { a: 0, b: 0 },
    finals: { a: 0, b: 0 },
    streak: { who: "a", count: 1 },
    ...over,
  }) as Rivalry;
const fact = (r: Rivalry, final = false) => introFact(r, "Ana", "Beto", final);

describe("abertura de confronto", () => {
  it("avisa quando os dois nunca jogaram", () => {
    expect(fact(rivalry({ games: [], streak: null }))).toBe("É a primeira vez que os dois se enfrentam");
  });

  it("na final, lembra as finais; nos outros jogos, não", () => {
    const r = rivalry({ finals: { a: 0, b: 1 }, knockouts: { a: 0, b: 1 } });
    expect(fact(r, true)).toBe("Beto já venceu Ana em uma final");
    expect(fact(r)).toBe("Beto já eliminou Ana uma vez no mata-mata");
    expect(fact(rivalry({ finals: { a: 2, b: 0 } }), true)).toBe("Ana já venceu Beto em 2 finais");
    expect(fact(rivalry({ finals: { a: 2, b: 1 } }), true)).toBe("Já decidiram 3 finais: Ana 2 x 1 Beto");
  });

  it("sequência longa vale mais que eliminação, e a curta vale menos", () => {
    const knockouts = { a: 1, b: 2 };
    expect(fact(rivalry({ knockouts, streak: { who: "b", count: 3 } }))).toBe(
      "Beto venceu os últimos 3 jogos entre eles",
    );
    expect(fact(rivalry({ knockouts, streak: { who: "b", count: 2 } }))).toBe(
      "Já se eliminaram no mata-mata: Ana 1 x 2 Beto",
    );
    expect(fact(rivalry({ streak: { who: "empate", count: 2 } }))).toBe(
      "Os últimos 2 jogos entre eles terminaram empatados",
    );
  });

  it("sem nada de especial, conta o último jogo", () => {
    expect(fact(rivalry())).toBe("Último jogo: Ana 2 x 1 Beto · Copinha 4");
    expect(fact(rivalry({ games: [game({ bScore: 2, aPens: 4, bPens: 3 })] }))).toBe(
      "Último jogo: Ana 2 x 2 Beto, 4 a 3 nos pênaltis · Copinha 4",
    );
  });

  it("chama a final de grande final", () => {
    expect(introPhase("Final")).toBe("Grande final");
    expect(introPhase("Semifinal")).toBe("Semifinal");
  });

  it("os dois lados nunca ficam da mesma cor", () => {
    expect(sideColors("#c8202f", "#17804a")).toEqual(["#c8202f", "#17804a"]);
    for (const home of ["#c8202f", "#2468dd", "#17804a", "#2a2f3a", "#f2c230"]) {
      const [h, a] = sideColors(home, home);
      expect(h).toBe(home);
      expect(a).not.toBe(home);
    }
    const [h, a] = sideColors(null, null);
    expect(h).not.toBe(a);
  });
});
