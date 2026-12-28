import { describe, expect, it } from "vitest";
import { editionTimes, formatDuration, formatTime, fromLocalInput, toLocalInput } from "@/lib/duration";

const MIN = 60_000;

describe("duração das copinhas", () => {
  it("escreve a duração como a gente fala", () => {
    expect(formatDuration(20_000)).toBe("menos de 1 min");
    expect(formatDuration(45 * MIN)).toBe("45 min");
    expect(formatDuration(4 * 60 * MIN)).toBe("4h");
    expect(formatDuration(245 * MIN)).toBe("4h05");
    expect(formatDuration(27 * 60 * MIN)).toBe("1 dia e 3h");
    expect(formatDuration(48 * 60 * MIN)).toBe("2 dias");
  });

  it("mostra e lê no horário de Manaus, mesmo virando o dia", () => {
    const iso = "2026-03-15T03:05:00.000Z";
    expect(toLocalInput(iso)).toBe("2026-03-14T23:05");
    expect(formatTime(iso)).toBe("23h05");
    expect(fromLocalInput("2026-03-14T23:05")).toBe(iso);
    expect(toLocalInput(null)).toBe("");
    expect(fromLocalInput("14/03/2026")).toBeNull();
    expect(fromLocalInput("2026-13-40T99:99")).toBeNull();
  });

  it("só tem fim e duração depois de encerrada", () => {
    const e = { startedAt: "2026-03-14T23:00:00.000Z", finishedAt: "2026-03-15T03:00:00.000Z" };
    expect(editionTimes({ ...e, status: "encerrada" }).ms).toBe(240 * MIN);
    expect(editionTimes({ ...e, status: "andamento" })).toEqual({ start: e.startedAt, end: null, ms: null });
    expect(editionTimes({ ...e, status: "inscricoes" }).start).toBeNull();
  });
});
