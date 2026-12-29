import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { migrate } from "drizzle-orm/libsql/migrator";
import {
  createEdition,
  createPlayer,
  editionView,
  loadAll,
  saveMatchResult,
  startEdition,
  withdrawEntry,
} from "@/lib/services";
import {
  overallStandings,
  playOrder,
  standingsByGroup,
  type FormatConfig,
} from "@/lib/tournament";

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

describe("classificação geral", () => {
  it("junta os grupos numa tabela só, com os números de cada grupo", async () => {
    const id = await start();
    await play(id, Infinity, "grupo");
    const rows = await overall(id);
    const v = await view(id);
    const byGroup = standingsByGroup(v.entries, v.matches).flatMap((t) => t.rows);
    const byId = (list: typeof rows) => [...list].sort((a, b) => a.entryId - b.entryId);
    expect(byId(rows)).toEqual(byId(byGroup));
    const points = rows.map((r) => r.points);
    expect(points).toEqual([...points].sort((a, b) => b - a));
  });

  it("o mata-mata não soma nada", async () => {
    const id = await start();
    await play(id, Infinity, "grupo");
    const before = await overall(id);
    await play(id);
    expect((await view(id)).edition.status).toBe("encerrada");
    expect(await overall(id)).toEqual(before);
  });

  it("quem desistiu nos grupos fica em último; quem desistiu classificado mantém a campanha", async () => {
    const id = await start();
    await play(id, 4);
    const quitter = Math.min(...(await view(id)).entries.map((e) => e.id));
    await withdrawEntry(db, quitter);
    await play(id, Infinity, "grupo");
    const before = await overall(id);
    expect(before.at(-1)!.entryId).toBe(quitter);
    const semi = (await view(id)).matches.find((m) => m.stage === "mata" && m.round === 1)!;
    await withdrawEntry(db, semi.homeEntryId!, { substitute: true });
    expect(await overall(id)).toEqual(before);
  });
});
