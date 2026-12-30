import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import { LATEST, RELEASES, releaseSummary, type Release } from "@/lib/changelog";

const parts = (v: string) => v.split(".").map(Number);

describe("atualizações", () => {
  it("da mais nova para a mais antiga, sem repetir versão", () => {
    for (const [i, r] of RELEASES.entries()) {
      expect(r.version).toMatch(/^\d+\.\d+$/);
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const older = RELEASES[i + 1];
      if (!older) continue;
      const [a, b] = [parts(r.version), parts(older.version)];
      expect(a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]), `${r.version} > ${older.version}`).toBe(true);
      expect(r.date >= older.date, `${r.date} >= ${older.date}`).toBe(true);
    }
  });

  it("toda mudança tem título e texto, sem repetir título na versão", () => {
    for (const r of RELEASES) {
      expect(r.title).not.toBe("");
      expect(r.changes.length).toBeGreaterThan(0);
      expect(new Set(r.changes.map((c) => c.title)).size).toBe(r.changes.length);
      for (const c of r.changes) expect(c.title && /[.!?]$/.test(c.text), c.title).toBeTruthy();
    }
  });

  it("a versão do app é a mais nova da lista", () => {
    expect(pkg.version).toBe(`${LATEST.version}.0`);
  });

  it("resumo conta cada tipo", () => {
    const release = (...kinds: Release["changes"][number]["kind"][]): Release => ({
      version: "1.0",
      date: "2026-01-01",
      title: "x",
      changes: kinds.map((kind, i) => ({ kind, title: String(i), text: "x." })),
    });
    expect(releaseSummary(release("novidade"))).toBe("1 novidade");
    expect(releaseSummary(release("visual", "correcao", "novidade", "novidade", "correcao"))).toBe(
      "2 novidades, 2 correções e 1 ajuste visual",
    );
  });
});
