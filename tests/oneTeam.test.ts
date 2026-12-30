import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import {
  addLateEntry,
  addTeamPick,
  banTeam,
  createEdition,
  createPlayer,
  drawChoiceTeams,
  drawSharedTeam,
  drawTeams,
  editionView,
  listTeamChoices,
  loadAll,
  redoTeamDraw,
  redrawEntryTeam,
  redrawFromBans,
  redrawSharedTeam,
  resetTeamDraw,
  saveMatchResult,
  setEntryTeam,
  setOneTeam,
  setParticipants,
  setSharedTeam,
  startEdition,
} from "@/lib/services";
import { computeTeamRanking } from "@/lib/stats";
import { choiceState, revealsOf } from "@/lib/teamChoice";
import { playOrder } from "@/lib/tournament";

const dir = mkdtempSync(join(tmpdir(), "copinha-time-unico-"));
const db = createDb(`file:${join(dir, "t.db")}`);
const POOL = ["Íbis", "Tabajara", "San Marino", "Bangu", "Gama", "Olaria"];
const ids: number[] = [];
let number = 0;
let id = 0;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (const n of ["Ana", "Bia", "Caio", "Davi", "Edu"]) ids.push((await createPlayer(db, n)).id);
});
afterAll(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
beforeEach(async () => {
  const edition = await createEdition(db, {
    name: `Copinha ${++number}`,
    number,
    game: "Bomba Patch",
    playedOn: "2026-12-30",
    useTeams: true,
    teamPool: POOL,
    config: { format: "liga", groupsCount: 0, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 2, thirdPlace: false },
    playerIds: ids.slice(0, 4),
  } as Parameters<typeof createEdition>[1]);
  id = edition.id;
});

const view = async () => editionView(await loadAll(db), id)!;
const teamsNow = async () => [...new Set((await view()).entries.map((e) => e.team?.name ?? null))];
const state = async () => {
  const v = await view();
  return choiceState(v.entries.map((e) => e.playerId), await listTeamChoices(db, id));
};

describe("um time para todos", () => {
  it("o sorteio tira um da lista, e todos jogam com ele", async () => {
    await setOneTeam(db, id, true);
    await expect(drawTeams(db, id)).rejects.toThrow(/mesmo time/);
    const draw = await drawSharedTeam(db, id);
    expect(POOL).toContain(draw.team);
    expect(draw).toMatchObject({ drawnFrom: POOL, onTv: false });
    expect(await teamsNow()).toEqual([draw.team]);
    // basta um time na lista: não precisa de um por jogador
    await startEdition(db, id);
    expect((await view()).edition.status).toBe("andamento");
  });

  it("mudar o modo apaga o sorteio, e só antes da tabela", async () => {
    await drawTeams(db, id);
    expect(await teamsNow()).toHaveLength(4);
    await setOneTeam(db, id, true);
    expect(await teamsNow()).toEqual([null]);
    await drawSharedTeam(db, id);
    await setOneTeam(db, id, false);
    expect(await teamsNow()).toEqual([null]);
    await drawTeams(db, id);
    await startEdition(db, id);
    await expect(setOneTeam(db, id, true)).rejects.toThrow(/antes de gerar/);
    await expect(redrawSharedTeam(db, id)).rejects.toThrow(/cada um/);
  });

  it("quem chega depois do sorteio, antes ou depois da tabela, joga com o mesmo", async () => {
    await setOneTeam(db, id, true);
    const { team } = await drawSharedTeam(db, id);
    await setParticipants(db, id, [...ids.slice(0, 3), ids[4]]);
    expect(await teamsNow()).toEqual([team]);
    await startEdition(db, id);
    const late = await addLateEntry(db, id, { playerId: ids[3], team: "Outro", drawTeam: true });
    expect(late).toMatchObject({ team, drawnFrom: null });
    expect(await teamsNow()).toEqual([team]);
  });

  it("à mão, vale para todos", async () => {
    await setOneTeam(db, id, true);
    await setSharedTeam(db, id, "Flamengo");
    expect(await teamsNow()).toEqual(["Flamengo"]);
    await setEntryTeam(db, (await view()).entries[0].id, "Bangu");
    expect(await teamsNow()).toEqual(["Bangu"]);
    await expect(setSharedTeam(db, id, " ")).rejects.toThrow(/Informe/);
  });

  it("o que não tem no jogo sai da lista, mesmo com placares", async () => {
    await setOneTeam(db, id, true);
    const { team } = await drawSharedTeam(db, id);
    await startEdition(db, id);
    const v = await view();
    await saveMatchResult(db, playOrder("liga", v.matches)[0].match.id, { homeScore: 2, awayScore: 1 });
    await expect(redrawEntryTeam(db, v.entries[0].id)).rejects.toThrow(/mesmo time/);
    const next = await redrawSharedTeam(db, id);
    expect(next.team).not.toBe(team);
    expect(next.drawnFrom).not.toContain(team);
    expect(await teamsNow()).toEqual([next.team]);
    expect((await view()).edition.teamPool).not.toContain(team);
    expect((await view()).matches.filter((m) => m.homeScore != null)).toHaveLength(1);
  });

  it("refazer com a tabela pronta tira outro da lista", async () => {
    await setOneTeam(db, id, true);
    const { team } = await drawSharedTeam(db, id);
    await startEdition(db, id);
    const again = await redoTeamDraw(db, id);
    expect(again.draw).toBeUndefined();
    expect(again.shared!.team).not.toBe(team);
    expect(await teamsNow()).toEqual([again.shared!.team]);
    expect((await view()).edition.teamPool).toEqual(POOL);
  });

  it("no ranking de times, conta uma vez, pelo campeão", async () => {
    await setOneTeam(db, id, true);
    await setSharedTeam(db, id, "Time da Turma");
    await startEdition(db, id);
    for (;;) {
      const v = await view();
      const next = playOrder("liga", v.matches).find((p) => p.match.homeScore == null && p.match.homeEntryId != null);
      if (!next) break;
      await saveMatchResult(db, next.match.id, { homeScore: 2, awayScore: 1 });
    }
    const stats = computeTeamRanking(await loadAll(db)).find((s) => s.team.name === "Time da Turma")!;
    expect(stats).toMatchObject({ uses: 1, titles: 1, finals: 1 });
  });
});

describe("um time para todos, depois de citar e banir", () => {
  beforeEach(async () => {
    const cite = [["A1", "A2"], ["B1", "B2"], ["C1", "C2"], ["D1", "D2"]];
    for (const [i, list] of cite.entries())
      for (const t of list) await addTeamPick(db, id, ids[i], t, { anyOrder: true });
    for (const [i, t] of ["A1", "B1", "C1", "D1"].entries())
      await banTeam(db, id, ids[i], t, { anyOrder: true });
    await setOneTeam(db, id, true);
  });

  it("sai um dos que sobraram, e a TV revela uma vez só", async () => {
    await drawChoiceTeams(db, id);
    const s = await state();
    expect(s.phase).toBe("concluida");
    const [team] = await teamsNow();
    expect(["A2", "B2", "C2", "D2"]).toContain(team);
    const reveals = revealsOf(s, true);
    expect(reveals).toHaveLength(1);
    expect(reveals[0].map((r) => r.team)).toEqual([team, team, team, team]);
    expect(revealsOf(s, false)).toHaveLength(4);

    // não tem no jogo: sai outro dos que sobraram, e a TV revela de novo
    await expect(redrawFromBans(db, id, [ids[0]])).rejects.toThrow(/mesmo time/);
    const next = await redrawSharedTeam(db, id);
    expect(next.onTv).toBe(true);
    expect(["A2", "B2", "C2", "D2"]).toContain(next.team);
    expect(next.team).not.toBe(team);
    expect(revealsOf(await state(), true).map((r) => [r[0].kind, r[0].team])).toEqual([
      ["sorteio", team],
      ["resorteio", next.team],
    ]);
  });

  it("sem nenhum dos que sobraram, entra o último banido", async () => {
    await drawChoiceTeams(db, id);
    for (let i = 0; i < 3; i++) await redrawSharedTeam(db, id);
    expect((await redrawSharedTeam(db, id)).team).toBe("D1");
    expect((await redrawSharedTeam(db, id)).team).toBe("C1");
  });

  it("refazer volta para a urna; mudar o modo também", async () => {
    await drawChoiceTeams(db, id);
    await resetTeamDraw(db, id);
    expect((await state()).phase).toBe("sorteio");
    expect(await teamsNow()).toEqual([null]);
    await drawChoiceTeams(db, id);
    await setOneTeam(db, id, false);
    expect((await state()).phase).toBe("sorteio");
    await drawChoiceTeams(db, id);
    expect(await teamsNow()).toHaveLength(4);
  });
});
