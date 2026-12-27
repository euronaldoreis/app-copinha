import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import clubs from "../scripts/times.json";
import { COUNTRIES, countryOf, flagPath } from "@/lib/countries";
import { teamColor } from "@/lib/teamBadge";

describe("bandeiras das seleções", () => {
  it("reconhece o país pelo nome, com ou sem acento, e pelos apelidos", () => {
    expect(flagPath("Brasil")).toBe("/bandeiras/br.svg");
    expect(flagPath("  africa do sul ")).toBe("/bandeiras/za.svg");
    expect(flagPath("EUA")).toBe(flagPath("Estados Unidos"));
    expect(flagPath("Países Baixos")).toBe(flagPath("Holanda"));
    expect(flagPath("Guiné Bissau")).toBe(flagPath("Guiné-Bissau"));
    expect(flagPath("Inglaterra")).toBe("/bandeiras/gb-eng.svg");
  });

  it("aceita as variações da mesma seleção", () => {
    for (const t of ["Brasil 2002", "Brasil 70", "Brasil Sub-20", "Brasil Olímpico", "Brasil (Feminino)", "Seleção do Brasil", "Seleção Brasileira"])
      expect(countryOf(t)?.code, t).toBe("br");
  });

  it("não confunde clube com país", () => {
    for (const t of Object.values(clubs).flat()) expect(countryOf(t), t).toBeNull();
    for (const t of ["Brasil de Pelotas", "Monaco", "Granada", "Íbis", ""]) expect(countryOf(t), t).toBeNull();
    expect(flagPath(null)).toBeUndefined();
  });

  it("todo país tem bandeira, cor e nome só dele", () => {
    const names = new Set<string>();
    for (const c of COUNTRIES) {
      expect(existsSync(`public/bandeiras/${c.code}.svg`), c.name).toBe(true);
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/);
      for (const n of [c.name, ...(c.aliases ?? [])]) {
        expect(names.has(n.toLowerCase()), n).toBe(false);
        names.add(n.toLowerCase());
        expect(countryOf(n)?.code, n).toBe(c.code);
      }
    }
  });

  it("usa a cor da seleção, e a dos clubes não muda", () => {
    expect(teamColor("Brasil")).toBe("#1f9a3e");
    expect(teamColor("Brasil 2002")).toBe("#1f9a3e");
    expect(teamColor("Países Baixos")).toBe(teamColor("Holanda"));
    expect(teamColor("Flamengo")).toBe("#c8262e");
  });
});
