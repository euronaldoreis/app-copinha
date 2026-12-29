import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { migrate } from "drizzle-orm/libsql/migrator";
import { overallStandings } from "@/lib/overall";
import {
  choiceTurnOrder,
  createEdition,
  createPlayer,
  editionView,
  loadAll,
  saveMatchResult,
  startEdition,
  withdrawEntry,
} from "@/lib/services";
import { playOrder, type FormatConfig } from "@/lib/tournament";

let db: ReturnType<typeof createDb>;
beforeEach(async () => {
  db = createDb(":memory:");
  await migrate(db, { migrationsFolder: "./drizzle" });
});

const GROUPS: FormatConfig = {
  format: "grupos",
  groupsCount: 2,
  legs: 1,
  pairing: "interno",
  crossGames: 0,
  qualifiers: 4,
  thirdPlace: true,
  playoffs: 0,
};
let number = 0;

async function start(config: Partial<FormatConfig> = {}, players = 8) {
  const playerIds: number[] = [];
  for (let i = 1; i <= players; i++)
    playerIds.push((await createPlayer(db, `J${++number}-${i}`)).id);
  const { id } = await createEdition(db, {
    name: "Copinha",
    number: ++number,
    game: "Bomba Patch",
    playedOn: "2026-12-29",
    useTeams: false,
    config: { ...GROUPS, ...config },
    playerIds,
  } as Parameters<typeof createEdition>[1]);
  await startEdition(db, id);
  return id;
}
const view = async (id: number) => editionView(await loadAll(db), id)!;

/** Joga os próximos `count` jogos prontos; ganha sempre o de menor id, por 2 a 1. */
async function play(id: number, count = Infinity, stage?: string) {
  for (let n = 0; n < count; n++) {
    const v = await view(id);
    const next = playOrder(v.edition.format, v.matches)
      .map((p) => p.match)
      .find(
        (m) =>
          m.homeScore == null &&
          m.homeEntryId != null &&
          m.awayEntryId != null &&
          (!stage || m.stage === stage),
      );
    if (!next) return;
    const home = next.homeEntryId! < next.awayEntryId!;
    await saveMatchResult(db, next.id, { homeScore: home ? 2 : 1, awayScore: home ? 1 : 2 });
  }
}
const overall = async (id: number) => {
  const v = await view(id);
  return overallStandings(v.entries, v.matches);
};
const stages = async (id: number) => (await overall(id)).map((r) => r.stage);

describe("classificação geral", () => {
  it("na fase de grupos, junta todos pela campanha", async () => {
    const id = await start();
    await play(id, 7);
    const rows = await overall(id);
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.stage === null)).toBe(true);
    const points = rows.map((r) => r.points);
    expect(points).toEqual([...points].sort((a, b) => b - a));
    expect(rows.reduce((sum, r) => sum + r.played, 0)).toBe(14);
  });

  it("no mata-mata, quem segue vivo fica na frente de quem já saiu", async () => {
    const id = await start();
    await play(id, Infinity, "grupo");
    expect(await stages(id)).toEqual([null, null, null, null, "grupos", "grupos", "grupos", "grupos"]);
    await play(id, 1);
    expect(await stages(id)).toEqual([null, null, null, "semifinal", "grupos", "grupos", "grupos", "grupos"]);
    await play(id, 1);
    await play(id, 1, "terceiro");
    expect((await stages(id)).slice(0, 5)).toEqual([null, null, "terceiro", "quarto", "grupos"]);
  });

  it("encerrada: colocação final primeiro, campanha depois, com o mata-mata na conta", async () => {
    const id = await start({ qualifiers: 8, thirdPlace: false });
    await play(id);
    const v = await view(id);
    const rows = overallStandings(v.entries, v.matches);
    expect(rows.map((r) => r.stage)).toEqual([
      "campeao",
      "vice",
      "semifinal",
      "semifinal",
      ...Array(4).fill("quartas"),
    ]);
    const [champion] = rows;
    expect(champion).toMatchObject({ played: 6, wins: 6, points: 18 });
    for (const [a, b] of [[2, 3], [4, 5], [5, 6], [6, 7]])
      expect(rows[a].points).toBeGreaterThanOrEqual(rows[b].points);
  });

  it("quem desistiu nos grupos fica em último; classificado que deu a vaga, entre os eliminados nos grupos", async () => {
    const id = await start();
    await play(id, 4);
    const quitter = Math.min(...(await view(id)).entries.map((e) => e.id));
    await withdrawEntry(db, quitter);
    await play(id, Infinity, "grupo");
    const semi = (await view(id)).matches.find((m) => m.stage === "mata" && m.round === 1)!;
    await withdrawEntry(db, semi.homeEntryId!, { substitute: true });
    const rows = await overall(id);
    expect(rows.at(-1)!.entryId).toBe(quitter);
    expect(rows.find((r) => r.entryId === semi.homeEntryId)!.stage).toBe("grupos");
    expect(rows.slice(0, 4).every((r) => r.stage === null)).toBe(true);
  });

  it("vale para mata-mata puro e para liga com final", async () => {
    const cup = await start({ format: "mata", groupsCount: 0, qualifiers: 0, thirdPlace: false }, 5);
    expect(await stages(cup)).toEqual([null, null, null, null, null]);
    await play(cup);
    expect((await stages(cup)).slice(0, 3)).toEqual(["campeao", "vice", "semifinal"]);
    const league = await start({ format: "liga", groupsCount: 1, qualifiers: 2, thirdPlace: false }, 5);
    await play(league, Infinity, "grupo");
    expect(await stages(league)).toEqual([null, null, "liga", "liga", "liga"]);
  });

  it("é a ordem da escolha dos times na edição seguinte", async () => {
    const id = await start();
    await play(id);
    const v = await view(id);
    const rows = overallStandings(v.entries, v.matches);
    const playerOf = new Map(v.entries.map((e) => [e.id, e.playerId]));
    const next = await createEdition(db, {
      name: "Próxima",
      number: ++number,
      game: "Bomba Patch",
      playedOn: "2026-12-30",
      useTeams: true,
      config: GROUPS,
      playerIds: v.entries.map((e) => e.playerId),
    } as Parameters<typeof createEdition>[1]);
    expect(choiceTurnOrder(await loadAll(db), next.id).order).toEqual(
      rows.map((r) => playerOf.get(r.entryId)),
    );
  });
});
