import { describe, expect, it } from "vitest";
import { knownPlaces, samePlace, suggestPlaces } from "@/lib/places";

const PLACES = ["Casa do Brando", "Salão do Condomínio", "Arena Tarumã"];

describe("locais das edições", () => {
  it("lista cada local uma vez, na ordem das edições", () => {
    const editions = ["Casa do Brando", null, "Salão do Condomínio", "casa do brando", "Arena Tarumã"];
    expect(knownPlaces(editions.map((place) => ({ place })))).toEqual(PLACES);
  });

  it("sugere pelo que foi digitado, sem ligar para acento", () => {
    expect(suggestPlaces(PLACES, "")).toEqual(PLACES);
    expect(suggestPlaces(PLACES, "taruma")).toEqual(["Arena Tarumã"]);
    // quem começa com o texto vem antes
    expect(suggestPlaces(PLACES, "do")).toEqual(["Casa do Brando", "Salão do Condomínio"]);
    expect(suggestPlaces(["Nova Arena", ...PLACES], "arena")).toEqual(["Arena Tarumã", "Nova Arena"]);
    // com um local já escolhido, oferece os outros para trocar
    expect(suggestPlaces(PLACES, "Arena Tarumã")).toEqual(["Casa do Brando", "Salão do Condomínio"]);
  });

  it("aproveita a grafia que já existe", () => {
    expect(samePlace(PLACES, "arena taruma")).toBe("Arena Tarumã");
    expect(samePlace(PLACES, "Praia")).toBe("Praia");
  });
});
