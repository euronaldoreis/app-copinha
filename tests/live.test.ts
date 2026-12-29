import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { betsOpen } from "@/lib/bets";
import { setBetsOpen } from "@/lib/betServices";
import {
  clockText,
  isLive,
  matchDuration,
  minuteAt,
  minutesText,
  pausedMs,
  periodAt,
  periodName,
  periodViews,
  playedMs,
  segmentsOf,
  timeline,
} from "@/lib/live";
import {
  addGoal,
  cancelStart,
  endMatch,
  goalsByMatch,
  listGoals,
  pauseMatch,
  removeGoal,
  reopenMatch,
  resumeMatch,
  setGoalMinute,
  setMatchTimes,
  startMatch,
  undoGoal,
} from "@/lib/liveServices";
import {
  clearMatchResult,
  createEdition,
  createPlayer,
  editionView,
  loadAll,
  regenerateMatches,
  saveMatchResult,
  startEdition,
  withdrawEntry,
} from "@/lib/services";
import { computeTimeRecords } from "@/lib/timeRecords";
import { playOrder } from "@/lib/tournament";

const dir = mkdtempSync(join(tmpdir(), "copinha-live-"));
const db = createDb(`file:${join(dir, "t.db")}`);
const ids: number[] = [];
let number = 0;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (const n of ["Ana", "Bia", "Caio", "Davi"]) ids.push((await createPlayer(db, n)).id);
});
afterAll(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-12-28T23:00:00Z");
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

async function start() {
  const ed = await createEdition(db, {
    name: `Copinha ${++number}`,
    number,
    game: "Bomba Patch",
    playedOn: "2026-12-28",
    useTeams: false,
    config: {
      format: "liga",
      groupsCount: 0,
      legs: 1,
      pairing: "interno",
      crossGames: 0,
      qualifiers: 2,
      thirdPlace: false,
    },
    playerIds: ids,
  });
  await startEdition(db, ed.id);
  return ed.id;
}

const all = async (id: number) => {
  const view = editionView(await loadAll(db), id)!;
  return playOrder(view.edition.format, view.matches).map((p) => p.match);
};
const get = async (id: number, matchId: number) => (await all(id)).find((m) => m.id === matchId)!;
const goalsOf = async (id: number, matchId: number) =>
  ((await goalsByMatch(db, id)).get(matchId) ?? []).map((g) => [g.side, g.minute]);

describe("relógio e linha do tempo", () => {
  const t0 = "2026-12-28T23:00:00.000Z";
  const at = (s: number) => Date.parse(t0) + s * 1000;

  it("conta o minuto como no futebol", () => {
    const rolling = [{ period: 1, start: t0, end: null }];
    expect([0, 59, 60, 179, 180].map((s) => minuteAt(rolling, at(s)))).toEqual([1, 1, 2, 3, 4]);
    expect(minuteAt(rolling, at(-5))).toBe(1); // relógio do aparelho atrasado
    expect(clockText(247_000)).toBe("4:07");
    expect(clockText(4_530_000)).toBe("75:30");
  });

  it("para no intervalo e continua de onde parou", () => {
    const iso = (s: number) => new Date(at(s)).toISOString();
    const first = { period: 1, start: iso(0), end: iso(390) }; // 6:30
    expect(playedMs([first], at(500))).toBe(390_000);
    expect(pausedMs([first], at(500))).toBe(110_000);
    expect(minuteAt([first], at(500))).toBe(7); // gol lançado no intervalo
    const both = [first, { period: 2, start: iso(600), end: null }];
    expect(playedMs(both, at(660))).toBe(450_000);
    expect(pausedMs(both, at(660))).toBe(0);
    // o minuto 7 vale para os dois tempos: fica no que já estava
    expect([periodAt(both, 7, 1), periodAt(both, 7, 2), periodAt(both, 3, 2), periodAt(both, 9, 1)]).toEqual([1, 2, 1, 2]);
    expect(periodAt([], 9)).toBe(1);
    const goals = [
      { id: 2, side: "away" as const, minute: 7, period: 2 },
      { id: 1, side: "home" as const, minute: 7, period: 1 },
    ];
    expect(periodViews(both, goals).map((v) => [v.period, v.goals.map((g) => g.id), v.breakMs])).toEqual([
      [1, [1], 210_000],
      [2, [2], null],
    ]);
    expect([1, 2, 3, 4].map(periodName)).toEqual([
      "1º tempo",
      "2º tempo",
      "1º tempo da prorrogação",
      "2º tempo da prorrogação",
    ]);
  });

  it("ordena os gols e mostra o placar de cada momento", () => {
    const goals = [
      { id: 3, side: "home" as const, minute: 9, period: 1 },
      { id: 1, side: "home" as const, minute: 2, period: 1 },
      { id: 2, side: "away" as const, minute: 9, period: 1 },
    ];
    expect(timeline(goals).map((g) => [g.id, g.home, g.away])).toEqual([[1, 1, 0], [2, 1, 1], [3, 2, 1]]);
    expect(minutesText(goals, "home")).toBe("2' e 9'");
    expect(minutesText(goals, "away")).toBe("9'");
    expect(minutesText([], "away")).toBe("");
  });
});

describe("partida ao vivo", () => {
  it("do apito inicial ao final: gols com minuto, placar, começo, fim e duração", async () => {
    const id = await start();
    const [m] = await all(id);
    await startMatch(db, m.id);
    expect(isLive(await get(id, m.id))).toBe(true);
    wait(2.5);
    await addGoal(db, m.id, "home");
    wait(4);
    await addGoal(db, m.id, "away");
    wait(1);
    await addGoal(db, m.id, "home");
    // durante o jogo a tabela não muda
    expect((await get(id, m.id)).homeScore).toBeNull();
    wait(3);
    await endMatch(db, m.id);
    const done = await get(id, m.id);
    expect(done).toMatchObject({
      homeScore: 2,
      awayScore: 1,
      startedAt: "2026-12-28T23:00:00.000Z",
      endedAt: "2026-12-28T23:10:30.000Z",
    });
    expect(isLive(done)).toBe(false);
    expect(matchDuration(done)).toBe(10.5 * 60_000);
    expect(await goalsOf(id, m.id)).toEqual([["home", 3], ["away", 7], ["home", 8]]);
    await expect(endMatch(db, m.id)).rejects.toThrow("não está em andamento");
  });

  it("o gol marcado ao vivo guarda os segundos para os recordes de tempo", async () => {
    const id = await start();
    const [m] = await all(id);
    await startMatch(db, m.id);
    wait(0.25);
    await addGoal(db, m.id, "home");
    wait(4);
    await pauseMatch(db, m.id);
    wait(3);
    await resumeMatch(db, m.id);
    wait(2);
    await addGoal(db, m.id, "away");
    wait(1);
    await endMatch(db, m.id);
    const clocks = async () => {
      const goals = (await listGoals(db)).filter((g) => g.matchId === m.id);
      const r = computeTimeRecords(await loadAll(db), goals);
      return [r.fastestGoal?.clock, r.latestGoal?.clock];
    };
    expect(await clocks()).toEqual([15_000, 6.25 * 60_000]);
    // corrigido à mão, o segundo exato se perde
    const [first] = (await listGoals(db)).filter((g) => g.matchId === m.id);
    await setGoalMinute(db, first.id, 2);
    expect(await clocks()).toEqual([null, 6.25 * 60_000]);
  });

  it("desfaz o último gol, cancela o início e ignora o toque repetido em começar", async () => {
    const id = await start();
    const [m] = await all(id);
    await expect(addGoal(db, m.id, "home")).rejects.toThrow("Comece a partida");
    await startMatch(db, m.id);
    const { startedAt } = await get(id, m.id);
    wait(1);
    await startMatch(db, m.id);
    expect((await get(id, m.id)).startedAt).toBe(startedAt);
    await expect(undoGoal(db, m.id)).rejects.toThrow("Ainda não saiu nenhum gol");
    await addGoal(db, m.id, "home");
    await addGoal(db, m.id, "away");
    await undoGoal(db, m.id);
    expect(await goalsOf(id, m.id)).toEqual([["home", 2]]);
    await expect(addGoal(db, m.id, "contra")).rejects.toThrow("de quem foi o gol");
    await cancelStart(db, m.id);
    expect(await get(id, m.id)).toMatchObject({ startedAt: null, homeScore: null });
    expect(await goalsOf(id, m.id)).toEqual([]);
  });

  it("no mata-mata empatado, pede os pênaltis para encerrar", async () => {
    const id = await start();
    for (const m of (await all(id)).filter((x) => x.stage === "grupo"))
      await saveMatchResult(db, m.id, { homeScore: 1, awayScore: 0 });
    const final = (await all(id)).find((m) => m.stage === "mata")!;
    await startMatch(db, final.id);
    await addGoal(db, final.id, "home");
    await addGoal(db, final.id, "away");
    await expect(endMatch(db, final.id)).rejects.toThrow("pênaltis");
    expect(isLive(await get(id, final.id))).toBe(true);
    await endMatch(db, final.id, { homePens: 3, awayPens: 4 });
    expect(await get(id, final.id)).toMatchObject({ homeScore: 1, awayScore: 1, awayPens: 4 });
    expect(editionView(await loadAll(db), id)!.edition.status).toBe("encerrada");
    await reopenMatch(db, final.id);
    expect(isLive(await get(id, final.id))).toBe(true);
    expect(editionView(await loadAll(db), id)!.edition.status).toBe("andamento");
  });

  const segs = async (id: number, matchId: number) => segmentsOf(await get(id, matchId));
  const played = async (id: number, matchId: number) =>
    playedMs(await segs(id, matchId), Date.now()) / 60_000;

  it("intervalo: o relógio para, volta no 2º tempo e a duração é só de bola rolando", async () => {
    const id = await start();
    const [m] = await all(id);
    await startMatch(db, m.id);
    wait(5.5);
    await addGoal(db, m.id, "home");
    await pauseMatch(db, m.id);
    wait(3);
    await pauseMatch(db, m.id); // toque repetido
    expect(await played(id, m.id)).toBe(5.5);
    await addGoal(db, m.id, "home"); // lembrou no intervalo: vale o último minuto
    await resumeMatch(db, m.id);
    await resumeMatch(db, m.id);
    expect((await segs(id, m.id)).map((s) => s.period)).toEqual([1, 2]);
    wait(1);
    await addGoal(db, m.id, "away");
    await expect(pauseMatch(db, m.id)).rejects.toThrow("não tem intervalo");
    wait(4);
    await endMatch(db, m.id);
    const done = await get(id, m.id);
    expect(done).toMatchObject({ homeScore: 2, awayScore: 1, endedAt: "2026-12-28T23:13:30.000Z" });
    expect(matchDuration(done)).toBe(10.5 * 60_000);
    const list = (await goalsByMatch(db, id)).get(m.id)!;
    expect(list.map((g) => [g.side, g.minute, g.period])).toEqual([
      ["home", 6, 1],
      ["home", 6, 1],
      ["away", 7, 2],
    ]);
  });

  it("parou por engano: volta ao mesmo tempo sem contar a parada", async () => {
    const id = await start();
    const [m] = await all(id);
    await startMatch(db, m.id);
    wait(2);
    await pauseMatch(db, m.id);
    wait(1);
    await resumeMatch(db, m.id, true);
    wait(2);
    expect(await played(id, m.id)).toBe(4);
    expect((await segs(id, m.id)).map((s) => s.period)).toEqual([1, 1]);
    await pauseMatch(db, m.id);
    wait(5);
    await endMatch(db, m.id); // encerrada no intervalo: acabou quando a bola parou
    expect((await get(id, m.id)).endedAt).toBe("2026-12-28T23:05:00.000Z");
    wait(10);
    await reopenMatch(db, m.id);
    wait(1);
    expect(await played(id, m.id)).toBe(5);
  });

  it("prorrogação: só no mata-mata empatado, com dois tempos e intervalo", async () => {
    const id = await start();
    const [group] = await all(id);
    await startMatch(db, group.id);
    await expect(pauseMatch(db, group.id, true)).rejects.toThrow("Só o mata-mata");
    await cancelStart(db, group.id);
    for (const m of (await all(id)).filter((x) => x.stage === "grupo"))
      await saveMatchResult(db, m.id, { homeScore: 1, awayScore: 0 });
    const final = (await all(id)).find((m) => m.stage === "mata")!;
    await startMatch(db, final.id);
    wait(5);
    await addGoal(db, final.id, "home");
    await pauseMatch(db, final.id);
    await resumeMatch(db, final.id);
    wait(5);
    await expect(pauseMatch(db, final.id, true)).rejects.toThrow("não está empatado");
    await addGoal(db, final.id, "away");
    await pauseMatch(db, final.id, true);
    wait(2);
    await resumeMatch(db, final.id);
    wait(3);
    await pauseMatch(db, final.id);
    wait(1);
    await resumeMatch(db, final.id);
    await expect(pauseMatch(db, final.id, true)).rejects.toThrow("já começou");
    wait(2);
    await addGoal(db, final.id, "away");
    await endMatch(db, final.id);
    const done = await get(id, final.id);
    expect(done).toMatchObject({ homeScore: 1, awayScore: 2, homePens: null });
    expect(segmentsOf(done).map((s) => s.period)).toEqual([1, 2, 3, 4]);
    expect(matchDuration(done)).toBe(15 * 60_000);
    expect((await goalsByMatch(db, id)).get(final.id)!.map((g) => [g.minute, g.period])).toEqual([[6, 1], [11, 2], [16, 4]]);
  });

  it("sem marcar o intervalo, dá para ir direto à prorrogação", async () => {
    const id = await start();
    for (const m of (await all(id)).filter((x) => x.stage === "grupo"))
      await saveMatchResult(db, m.id, { homeScore: 1, awayScore: 0 });
    const final = (await all(id)).find((m) => m.stage === "mata")!;
    await startMatch(db, final.id);
    await addGoal(db, final.id, "home");
    await addGoal(db, final.id, "away");
    wait(10);
    await pauseMatch(db, final.id); // apertou intervalo, mas já era o fim
    await pauseMatch(db, final.id, true);
    await resumeMatch(db, final.id);
    expect((await segs(id, final.id)).map((s) => s.period)).toEqual([2, 3]);
    expect((await goalsByMatch(db, id)).get(final.id)!.map((g) => g.period)).toEqual([2, 2]);
  });

  it("começar fecha as apostas do jogo, e cancelar o início as devolve", async () => {
    const id = await start();
    const [m] = await all(id);
    const open = async () => betsOpen(await get(id, m.id), "andamento", Date.now());
    expect(await open()).toBe(true);
    await startMatch(db, m.id);
    expect(await open()).toBe(false);
    await expect(setBetsOpen(db, m.id, true)).rejects.toThrow("já começou");
    await cancelStart(db, m.id);
    expect(await open()).toBe(true);
  });
});

describe("correções", () => {
  async function played() {
    const id = await start();
    const [m] = await all(id);
    await startMatch(db, m.id);
    for (const side of ["home", "home", "away"]) {
      wait(2);
      await addGoal(db, m.id, side);
    }
    await endMatch(db, m.id);
    return { id, m };
  }

  it("placar editado para menos tira os últimos gols; para mais, falta o minuto", async () => {
    const { id, m } = await played();
    const { endedAt } = await get(id, m.id);
    wait(5);
    await saveMatchResult(db, m.id, { homeScore: 1, awayScore: 2 });
    expect(await goalsOf(id, m.id)).toEqual([["home", 3], ["away", 7]]);
    expect((await get(id, m.id)).endedAt).toBe(endedAt); // corrigir não muda o fim
    await expect(reopenMatch(db, m.id)).rejects.toThrow("gols sem minuto");
    await expect(addGoal(db, m.id, "home", 4)).rejects.toThrow("já têm minuto");
    await expect(addGoal(db, m.id, "away")).rejects.toThrow("Informe o minuto");
    await addGoal(db, m.id, "away", 5);
    expect(await goalsOf(id, m.id)).toEqual([["home", 3], ["away", 5], ["away", 7]]);
    expect((await get(id, m.id)).awayScore).toBe(2);
  });

  it("muda o minuto e tira um gol da linha do tempo sem mexer no placar final", async () => {
    const { id, m } = await played();
    const [first, second] = (await goalsByMatch(db, id)).get(m.id)!;
    await setGoalMinute(db, first.id, "9");
    await expect(setGoalMinute(db, first.id, "0")).rejects.toThrow("Informe o minuto");
    await removeGoal(db, second.id);
    expect(await goalsOf(id, m.id)).toEqual([["away", 7], ["home", 9]]);
    expect(await get(id, m.id)).toMatchObject({ homeScore: 2, awayScore: 1 });
  });

  it("corrige os horários no fuso de Manaus", async () => {
    const { id, m } = await played();
    await setMatchTimes(db, m.id, "2026-12-28T19:05", "2026-12-28T19:18");
    expect(await get(id, m.id)).toMatchObject({
      startedAt: "2026-12-28T23:05:00.000Z",
      endedAt: "2026-12-28T23:18:00.000Z",
    });
    await expect(setMatchTimes(db, m.id, "2026-12-28T19:05", "2026-12-28T19:04")).rejects.toThrow("antes do começo");
    expect(matchDuration(await get(id, m.id))).toBe(13 * 60_000);
    await expect(setMatchTimes(db, m.id, "2026-12-28T19:05", "")).rejects.toThrow("começo e o término");
  });

  it("apagar o placar, o W.O. e refazer a tabela apagam o que foi marcado", async () => {
    const { id, m } = await played();
    await clearMatchResult(db, m.id);
    expect(await get(id, m.id)).toMatchObject({ startedAt: null, endedAt: null, homeScore: null });
    expect(await goalsOf(id, m.id)).toEqual([]);

    await startMatch(db, m.id);
    await addGoal(db, m.id, "home");
    await withdrawEntry(db, m.homeEntryId!);
    expect(await get(id, m.id)).toMatchObject({ walkover: true, startedAt: null });
    expect(await goalsOf(id, m.id)).toEqual([]);

    const other = await played();
    await regenerateMatches(db, other.id);
    expect((await goalsByMatch(db, other.id)).size).toBe(0);
  });

  it("se o finalista muda, a final ao vivo recomeça", async () => {
    const id = await start();
    const group = (await all(id)).filter((m) => m.stage === "grupo");
    for (const m of group) {
      const home = m.homeEntryId! < m.awayEntryId!;
      await saveMatchResult(db, m.id, { homeScore: home ? 1 : 0, awayScore: home ? 0 : 1 });
    }
    const final = (await all(id)).find((m) => m.stage === "mata")!;
    await startMatch(db, final.id);
    await addGoal(db, final.id, "home");
    const out = final.awayEntryId!;
    for (const m of group.filter((x) => [x.homeEntryId, x.awayEntryId].includes(out)))
      await saveMatchResult(db, m.id, {
        homeScore: m.homeEntryId === out ? 0 : 5,
        awayScore: m.awayEntryId === out ? 0 : 5,
      });
    expect(await get(id, final.id)).toMatchObject({ startedAt: null });
    expect(await goalsOf(id, final.id)).toEqual([]);
  });
});
