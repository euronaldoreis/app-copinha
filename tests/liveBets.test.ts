import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { bets, type Edition, type Match } from "@/db/schema";
import { allowedPicks, lastReturned, settle, type BetPick } from "@/lib/bets";
import { cancelBet, getWallet, listBets, placeBet } from "@/lib/betServices";
import { computeElo } from "@/lib/elo";
import { estimates, matchMinutes, paceOf } from "@/lib/gameTime";
import type { Segment } from "@/lib/live";
import {
  HOLD_MS,
  liveChance,
  liveDesk,
  timeLeft,
  type LiveState,
} from "@/lib/liveBets";
import {
  addGoal,
  cancelStart,
  endMatch,
  listGoals,
  pauseMatch,
  resumeMatch,
  startMatch,
  undoGoal,
} from "@/lib/liveServices";
import {
  clearMatchResult,
  createEdition,
  createPlayer,
  editionView,
  loadAll,
  saveMatchResult,
  startEdition,
} from "@/lib/services";
import type { AllData } from "@/lib/stats";
import { playOrder } from "@/lib/tournament";

// O recurso está desligado no app (ver features.ts): aqui ele é testado ligado.
vi.mock("@/lib/features", () => ({ LIVE_BETS: true }));

const MIN = 60_000;
const T0 = Date.parse("2026-12-30T23:00:00Z");
const at = (min: number) => new Date(T0 + min * MIN).toISOString();
const seg = (period: number, start: number, end: number | null): Segment => ({
  period,
  start: at(start),
  end: end == null ? null : at(end),
});

describe("duração combinada", () => {
  const mata = (round: number) => ({ stage: "mata", round }) as Match;
  it("Bomba Patch: 5 minutos a partida, final de 10; FIFA: 5 por tempo, semifinal de 7", () => {
    const group = { stage: "grupo", round: 1 } as Match;
    // a partida inteira: grupo, quartas, semifinal e final
    const whole = (game: string) => [group, mata(1), mata(2), mata(3)].map((m) => matchMinutes(game, m, 3));
    expect(whole("Bomba Patch")).toEqual([5, 5, 5, 10]);
    for (const game of ["FIFA 23", "EA FC 25", "FC26"]) expect(whole(game)).toEqual([10, 10, 14, 20]);
    // o 3º lugar não é semifinal nem final
    expect(matchMinutes("FIFA", { stage: "terceiro", round: 3 } as Match, 3)).toBe(10);
  });

  it("o ritmo aprende com as partidas cronometradas, cada jogo no seu", () => {
    const edition = (id: number, game: string) => ({ id, number: id, game, status: "encerrada" }) as Edition;
    const played = (id: number, editionId: number, minutes: number, extra: Partial<Match> = {}) =>
      ({
        id, editionId, stage: "grupo", round: 1, homeScore: 1, awayScore: 0, walkover: false, homePens: null,
        startedAt: at(0), endedAt: at(minutes), periods: [seg(1, 0, minutes)], ...extra,
      }) as unknown as Match;
    const data = (matches: Match[]) =>
      ({ players: [], teams: [], entries: [], matches, editions: [edition(1, "Bomba Patch"), edition(2, "FIFA 23")] }) as AllData;
    expect(paceOf(data([]))("Bomba Patch")).toBe(1.35);
    expect(paceOf(data([]))("FIFA 23")).toBe(1.25);
    const pace = paceOf(
      data([
        ...Array.from({ length: 9 }, (_, i) => played(i + 1, 1, 10)),
        played(20, 1, 60), // esqueceram o relógio
        played(21, 1, 12, { homePens: 3 }), // pênaltis
        played(22, 2, 12),
      ]),
    );
    expect(pace("Bomba Patch")).toBeCloseTo((1.35 + 9 * 2) / 10);
    expect(pace("FIFA 23")).toBeCloseTo((1.25 + 1.2) / 2);
  });
});

describe("quanto falta", () => {
  const left = (segments: Segment[], now: number, estimate = 6) => {
    const t = timeLeft(segments, estimate * MIN, T0 + now * MIN);
    return [t.left / MIN, t.length / MIN, t.extra];
  };
  it("no primeiro tempo vale a estimativa; depois, o dobro dele", () => {
    expect(left([seg(1, 0, null)], 2)).toEqual([4, 6, false]);
    expect(left([seg(1, 0, null)], 9)).toEqual([0, 6, false]);
    expect(left([seg(1, 0, 5)], 7)).toEqual([5, 10, false]);
    expect(left([seg(1, 0, 5), seg(2, 7, null)], 9)).toEqual([3, 10, false]);
  });
  it("intervalo tocado por engano não encurta o jogo", () => {
    expect(left([seg(1, 0, 0.25)], 1)[1]).toBe(6);
  });
  it("prorrogação: um terço do jogo, também em dois tempos", () => {
    const normal = [seg(1, 0, 3), seg(2, 4, 7)];
    expect(left(normal, 8)).toEqual([2, 2, true]);
    expect(left([...normal, seg(3, 8, null)], 8.5)).toEqual([1.5, 2, true]);
    expect(left([...normal, seg(3, 8, 9.5), seg(4, 10, null)], 10.5)).toEqual([1, 3, true]);
  });
});

describe("cotação ao vivo", () => {
  const state = (extra: Partial<LiveState>): LiveState => ({
    before: { home: 50, draw: 22, away: 28 },
    knockout: false,
    average: 2.4,
    home: 0,
    away: 0,
    time: { left: 1, length: 1, extra: false },
    ...extra,
  });
  const time = (left: number, extra = false) => ({ left, length: 1, extra });

  it("no apito inicial bate com a previsão de antes", () => {
    const c = liveChance(state({}));
    expect(c.home).toBeCloseTo(0.5, 1);
    expect(c.draw).toBeCloseTo(0.22, 2);
    const k = liveChance(state({ knockout: true, before: { home: 63, draw: 0, away: 37 } }));
    expect(k.home).toBeCloseTo(0.63, 2);
    expect(k.draw).toBe(0);
  });
  it("gol favorece quem fez, e o tempo favorece quem está na frente", () => {
    const early = liveChance(state({ home: 1, time: time(0.8) }));
    const late = liveChance(state({ home: 1, time: time(0.3) }));
    expect(early.home).toBeGreaterThan(liveChance(state({ time: time(0.8) })).home);
    expect(late.home).toBeGreaterThan(early.home);
    expect(late.away).toBeLessThan(early.away);
    expect(liveChance(state({ time: time(0.2) })).draw).toBeGreaterThan(0.5);
  });
  it("soma sempre 100%, em qualquer placar e tempo", () => {
    for (const knockout of [true, false])
      for (const [home, away] of [[0, 0], [3, 0], [1, 4], [6, 6]])
        for (const left of [1, 0.5, 0.05, 0])
          for (const extra of [true, false]) {
            const c = liveChance(state({ knockout, home, away, time: time(left, extra) }));
            expect(c.home + c.draw + c.away).toBeCloseTo(1, 6);
            for (const p of [c.home, c.draw, c.away]) expect(p).toBeGreaterThanOrEqual(0);
          }
  });
});

describe("apostar com a bola rolando", () => {
  const dir = mkdtempSync(join(tmpdir(), "copinha-ao-vivo-"));
  const db = createDb(`file:${join(dir, "t.db")}`);
  const ids: number[] = [];
  let fan = 0;
  let number = 0;
  let edition = 0;
  let game: Match;

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "./drizzle" });
    for (const n of ["Ana", "Bia", "Caio", "Davi"]) ids.push((await createPlayer(db, n)).id);
    fan = (await createPlayer(db, "Torcedor")).id;
  });
  afterAll(() => {
    db.$client.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0 + ++number * 24 * 60 * MIN);
    edition = (
      await createEdition(db, {
        name: `Copinha ${number}`,
        number,
        game: "Bomba Patch",
        playedOn: "2026-12-30",
        useTeams: false,
        config: {
          format: "liga", groupsCount: 0, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 2, thirdPlace: false,
        },
        playerIds: ids,
      } as Parameters<typeof createEdition>[1])
    ).id;
    await startEdition(db, edition);
    game = await next();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const wait = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
  async function next() {
    const v = editionView(await loadAll(db), edition)!;
    return playOrder(v.edition.format, v.matches)
      .map((p) => p.match)
      .find((m) => m.homeScore == null && m.homeEntryId != null && m.awayEntryId != null)!;
  }
  async function market(matchId = game.id) {
    const data = await loadAll(db);
    const m = data.matches.find((x) => x.id === matchId)!;
    const player = (id: number | null) => data.entries.find((e) => e.id === id)!.playerId;
    const before = computeElo(data).chance(player(m.homeEntryId), player(m.awayEntryId), m.stage !== "grupo");
    const goals = (await listGoals(db, edition)).filter((g) => g.matchId === matchId);
    return liveDesk(data)(m, goals, before, Date.now());
  }
  const bet = async (pick: BetPick, stake: number, playerId = fan, odds?: number) =>
    placeBet(db, playerId, {
      matchId: game.id, pick, stake, live: true, odds: odds ?? (await market())!.odds[pick],
    });
  const mine = async (playerId = fan) => {
    const [{ bets }, data, goals] = await Promise.all([listBets(db, edition), loadAll(db), listGoals(db)]);
    return settle(bets.filter((b) => b.playerId === playerId), data.matches, data.entries, goals);
  };
  const status = async () => (await mine()).filter((s) => s.bet.live).map((s) => s.refund ?? s.status);
  const balance = async () => (await getWallet(db, edition, fan)).balance;

  it("abre no apito, soma com a de antes do jogo e paga pela cotação da hora", async () => {
    expect(await market()).toBeNull();
    await expect(bet("home", 10, fan, 200)).rejects.toThrow(/fecharam/);
    const data = await loadAll(db);
    const player = (id: number | null) => data.entries.find((e) => e.id === id)!.playerId;
    const chance = computeElo(data).chance(player(game.homeEntryId), player(game.awayEntryId), false);
    const { oddsOf } = await import("@/lib/bets");
    await placeBet(db, fan, { matchId: game.id, pick: "home", stake: 20, odds: oddsOf(chance, false).home });
    await startMatch(db, game.id);
    wait(30);
    await addGoal(db, game.id, "away");
    wait(60);
    const odds = (await market())!.odds.home!;
    expect(odds).toBeGreaterThan(300);
    await bet("home", 10);
    expect(await mine()).toHaveLength(2);
    expect(await balance()).toBe(70);
    // ao vivo não dá para desfazer
    const live = (await mine()).find((s) => s.bet.live)!.bet;
    expect(live).toMatchObject({ homeGoals: 0, awayGoals: 1, odds });
    await expect(cancelBet(db, fan, live.id)).rejects.toThrow(/desfazer/);
    wait(40);
    await addGoal(db, game.id, "home");
    wait(30);
    await addGoal(db, game.id, "home");
    wait(60);
    await endMatch(db, game.id);
    expect((await mine()).map((s) => s.status)).toEqual(["ganhou", "ganhou"]);
    expect(await balance()).toBe(70 + Math.round((20 * oddsOf(chance, false).home) / 100) + Math.round((10 * odds) / 100));
  });

  it("gol em até 20 segundos devolve as latinhas; aí dá para apostar de novo", async () => {
    await startMatch(db, game.id);
    wait(40);
    await bet("home", 30);
    wait(HOLD_MS / 1000);
    await addGoal(db, game.id, "home");
    expect(await status()).toEqual(["gol"]);
    expect(await balance()).toBe(100);
    // o mercado espera 20 segundos depois do gol
    expect(await market()).toMatchObject({ open: false, why: "gol" });
    await expect(bet("away", 5)).rejects.toThrow(/Acabou de sair um gol/);
    wait(21);
    expect(await market()).toMatchObject({ open: true, why: null });
    await bet("away", 5);
    expect(await status()).toEqual(["gol", "aberta"]);
    wait(21);
    await addGoal(db, game.id, "home");
    expect(await status()).toEqual(["gol", "aberta"]);
  });

  it("várias no mesmo jogo: cada uma com a sua cotação e a sua espera", async () => {
    await startMatch(db, game.id);
    wait(30);
    await bet("home", 10);
    const first = (await mine())[0].bet.odds;
    wait(60);
    await bet("home", 20);
    await bet("draw", 30);
    // o saldo conta tudo o que está em jogo
    expect(await balance()).toBe(40);
    await expect(bet("away", 41)).rejects.toThrow(/só tem 40/);
    wait(5);
    await addGoal(db, game.id, "home");
    // só as duas dos últimos 20 segundos voltam
    expect(await status()).toEqual(["aberta", "gol", "gol"]);
    expect(lastReturned(await mine())).toBe(50);
    expect(await balance()).toBe(90);
    wait(21);
    await bet("home", 40);
    expect(lastReturned(await mine())).toBe(0);
    const last = (await mine()).at(-1)!.bet.odds;
    expect(last).toBeLessThan(first);
    wait(60);
    await endMatch(db, game.id);
    expect(await status()).toEqual(["ganhou", "gol", "gol", "ganhou"]);
    expect(await balance()).toBe(50 + Math.round((10 * first) / 100) + Math.round((40 * last) / 100));
  });

  it("antes do jogo continua sendo uma, e apostar de novo troca", async () => {
    const { oddsOf } = await import("@/lib/bets");
    const data = await loadAll(db);
    const player = (id: number | null) => data.entries.find((e) => e.id === id)!.playerId;
    const odds = oddsOf(computeElo(data).chance(player(game.homeEntryId), player(game.awayEntryId), false), false);
    await placeBet(db, fan, { matchId: game.id, pick: "home", stake: 20, odds: odds.home });
    await placeBet(db, fan, { matchId: game.id, pick: "away", stake: 5, odds: odds.away });
    expect((await mine()).map((s) => [s.bet.pick, s.bet.stake])).toEqual([["away", 5]]);
    // o banco também garante
    const copy = { ...(await mine())[0].bet, id: undefined };
    await expect(db.insert(bets).values(copy)).rejects.toThrow();
    await db.insert(bets).values({ ...copy, live: true });
    await db.insert(bets).values({ ...copy, live: true });
  });

  it("gol marcado por engano: a aposta feita naquele placar volta", async () => {
    await startMatch(db, game.id);
    wait(30);
    await addGoal(db, game.id, "away");
    wait(25);
    await bet("home", 10);
    wait(30);
    await undoGoal(db, game.id);
    expect(await status()).toEqual(["placar"]);
    expect(await balance()).toBe(100);
  });

  it("fecha no fim do jogo, e a feita logo antes do apito volta", async () => {
    await startMatch(db, game.id);
    wait(60);
    await bet("draw", 10);
    wait(10);
    await endMatch(db, game.id);
    expect(await status()).toEqual(["fim"]);
    expect(await balance()).toBe(100);

    game = await next();
    await startMatch(db, game.id);
    // no Bomba Patch, aos 80 do placar
    const at80 = (estimates(await loadAll(db))(game) * 80) / 90 / 1000;
    wait(at80 - 3);
    expect(await market()).toMatchObject({ open: true });
    wait(4);
    expect(await market()).toMatchObject({ open: false, why: "fim" });
    await expect(bet("draw", 10)).rejects.toThrow(/fechadas/);
    // passou do previsto e veio o intervalo: ainda falta um tempo inteiro
    await pauseMatch(db, game.id);
    expect(await market()).toMatchObject({ open: true });
    await resumeMatch(db, game.id);
    wait(60);
    expect(await market()).toMatchObject({ open: true });
  });

  it("quem joga não aposta ao vivo, e cotação velha é recusada", async () => {
    await startMatch(db, game.id);
    const data = await loadAll(db);
    const home = data.entries.find((e) => e.id === game.homeEntryId)!;
    expect(allowedPicks(game, home.id, true)).toEqual([]);
    await expect(bet("home", 5, home.playerId)).rejects.toThrow(/está jogando/);
    wait(10);
    const seen = (await market())!.odds.home!;
    // vale por alguns segundos, mesmo que o relógio tenha andado
    wait(8);
    await bet("home", 5, fan, seen);
    expect((await mine())[0].bet.odds).toBe(seen);
    await expect(bet("home", 5, ids.find((p) => p !== home.playerId && !isIn(data, p))!, seen + 40)).rejects.toThrow(/mudou/);
  });
  const isIn = (data: AllData, playerId: number) =>
    [game.homeEntryId, game.awayEntryId].some((id) => data.entries.find((e) => e.id === id)?.playerId === playerId);

  it("resultado quase certo sai do mercado", async () => {
    await startMatch(db, game.id);
    for (let i = 0; i < 4; i++) await addGoal(db, game.id, "home");
    wait(120);
    const m = (await market())!;
    expect(m.open).toBe(true);
    expect(m.odds.home).toBeNull();
    expect(m.odds.away).toBe(1000);
    await expect(bet("home", 5, fan, 105)).rejects.toThrow(/quase certo/);
  });

  it("cancelar o começo ou apagar o placar tira as apostas ao vivo e deixa a de antes", async () => {
    await startMatch(db, game.id);
    wait(30);
    await bet("home", 10);
    await cancelStart(db, game.id);
    expect(await mine()).toEqual([]);
    await startMatch(db, game.id);
    wait(30);
    await bet("home", 10);
    wait(60);
    await endMatch(db, game.id);
    await clearMatchResult(db, game.id);
    expect(await mine()).toEqual([]);
    expect(await balance()).toBe(100);
  });

  it("na final, vale quem passa, com cotação também na prorrogação", async () => {
    for (let m = await next(); m.stage === "grupo"; m = await next())
      await saveMatchResult(db, m.id, m.homeEntryId! < m.awayEntryId! ? { homeScore: 2, awayScore: 0 } : { homeScore: 0, awayScore: 2 });
    game = await next();
    expect(game.stage).toBe("mata");
    await startMatch(db, game.id);
    wait(4 * 60);
    expect((await market())!.odds.draw).toBeNull();
    await pauseMatch(db, game.id);
    await resumeMatch(db, game.id);
    wait(4 * 60 - 10);
    expect(await market()).toMatchObject({ open: false, why: "fim" });
    await pauseMatch(db, game.id, true);
    expect(await market()).toMatchObject({ open: true });
    await bet("away", 10);
    await resumeMatch(db, game.id);
    wait(100);
    await endMatch(db, game.id, { homePens: 2, awayPens: 3 });
    expect((await mine()).filter((s) => s.bet.live).map((s) => s.status)).toEqual(["ganhou"]);
  });
});
