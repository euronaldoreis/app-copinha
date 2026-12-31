import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { betHandouts, bets, canExchanges, purchases } from "@/db/schema";
import { accountOf, canProfit, coinsText, earnings, formatCoins } from "@/lib/coins";
import {
  buyItem,
  exchangeCans,
  getAccount,
  pendingExchanges,
  removeItem,
  richest,
  wearItem,
} from "@/lib/coinServices";
import {
  clearMatchResult,
  createEdition,
  createPlayer,
  deleteEdition,
  editionView,
  loadAll,
  saveMatchResult,
  startEdition,
} from "@/lib/services";
import { SHOP, findItem, itemId, skinOf } from "@/lib/shop";
import { computeRanking } from "@/lib/stats";
import { playOrder } from "@/lib/tournament";

const dir = mkdtempSync(join(tmpdir(), "copinha-moedas-"));
const db = createDb(`file:${join(dir, "t.db")}`);
const ids: number[] = [];
let fan = 0;
let number = 0;
let edition = 0;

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
  for (const e of (await loadAll(db)).editions) await deleteEdition(db, e.id);
  await db.delete(purchases);
  edition = (
    await createEdition(db, {
      name: `Copinha ${++number}`,
      number,
      game: "FIFA",
      playedOn: "2026-12-30",
      useTeams: false,
      config: {
        format: "liga", groupsCount: 0, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 2, thirdPlace: false,
      },
      playerIds: ids,
    } as Parameters<typeof createEdition>[1])
  ).id;
  await startEdition(db, edition);
});

const view = async () => editionView(await loadAll(db), edition)!;
const open = async () => {
  const v = await view();
  return playOrder(v.edition.format, v.matches)
    .map((p) => p.match)
    .filter((m) => m.homeScore == null && m.homeEntryId != null && m.awayEntryId != null);
};
/** Quem foi inscrito antes sempre vence por 2 a 0: Ana campeã, Bia vice. */
async function finish() {
  for (let m = (await open())[0]; m; m = (await open())[0])
    await saveMatchResult(db, m.id, {
      homeScore: m.homeEntryId! < m.awayEntryId! ? 2 : 0,
      awayScore: m.homeEntryId! < m.awayEntryId! ? 0 : 2,
    });
}
const account = async (playerId: number) => getAccount(db, await loadAll(db), playerId);
const pending = async (playerId: number) => pendingExchanges(db, await loadAll(db), playerId);
/** Aposta já paga (ou perdida) no primeiro jogo da edição. */
async function bet(playerId: number, stake: number, odds: number, right = true) {
  const m = (await view()).matches.find((x) => x.stage === "grupo")!;
  const homeWins = m.homeEntryId! < m.awayEntryId!;
  await db.insert(bets).values({
    editionId: edition, matchId: m.id, playerId, homeEntryId: m.homeEntryId!, awayEntryId: m.awayEntryId!,
    pick: homeWins === right ? "home" : "away", stake, odds, createdAt: new Date().toISOString(),
  });
}

describe("ganhos em campo", () => {
  it("cada ponto vale 10, e o pódio dá bônus quando a copinha acaba", async () => {
    const first = (await open())[0];
    await saveMatchResult(db, first.id, { homeScore: 1, awayScore: 1 });
    const data = await loadAll(db);
    const player = data.entries.find((e) => e.id === first.homeEntryId)!.playerId;
    // com a copinha rolando, as moedas estão a caminho
    expect(await account(player)).toMatchObject({ total: 0, balance: 0, coming: 10 });

    await clearMatchResult(db, first.id);
    await finish();
    const done = await loadAll(db);
    const points = new Map(computeRanking(done).map((r) => [r.player.id, r.points]));
    // Ana venceu os 3 da liga e a final; Bia venceu 2
    expect(await account(ids[0])).toMatchObject({ total: 12 * 10 + 100, balance: 220, coming: 0 });
    expect(await account(ids[1])).toMatchObject({ total: 6 * 10 + 50, coming: 0 });
    expect(await account(fan)).toMatchObject({ total: 0, balance: 0, coming: 0 });
    // são os mesmos pontos do ranking
    for (const [playerId, list] of earnings(done))
      expect(list.reduce((sum, e) => sum + e.points, 0)).toBe(points.get(playerId));
  });

  it("W.O. e copinha que não começou não contam", async () => {
    const base = await loadAll(db);
    const [m] = base.matches;
    const wo = { ...base, matches: [{ ...m, homeScore: 1, awayScore: 0, walkover: true }] };
    expect([...earnings(wo).values()].flat().every((e) => e.coins === 0)).toBe(true);
    const waiting = { ...base, editions: base.editions.map((e) => ({ ...e, status: "inscricoes" })) };
    expect(earnings(waiting as typeof base).size).toBe(0);
  });

  it("saldo é o que entrou menos o que foi gasto", () => {
    const won = { editionId: 1, points: 6, podium: 50, coins: 110, result: "vice", ended: true };
    expect(accountOf([won, { ...won, coins: 30, ended: false }], [{ coins: 40 }], [{ price: 80 }])).toEqual({
      total: 150,
      balance: 70,
      coming: 30,
    });
    expect([formatCoins(2980), coinsText(1), coinsText(1200)]).toEqual(["2.980", "1 lixocoin", "1.200 lixocoins"]);
  });
});

describe("troca das latinhas", () => {
  it("só o que passa de 100, uma vez, depois que a copinha acaba", async () => {
    await bet(fan, 50, 220);
    await expect(exchangeCans(db, fan, edition)).rejects.toThrow(/Não há latinhas/);
    expect(await pending(fan)).toEqual([]);
    await finish();
    // 100 − 50 + 110
    expect(await pending(fan)).toMatchObject([{ editionId: edition, cans: 160, coins: 60 }]);
    expect(await exchangeCans(db, fan, edition)).toBe(60);
    expect(await account(fan)).toMatchObject({ total: 60, balance: 60 });
    expect(await pending(fan)).toEqual([]);
    await expect(exchangeCans(db, fan, edition)).rejects.toThrow(/já foi trocada/);
  });

  it("quem não lucrou ou não apostou não troca nada", async () => {
    await bet(fan, 50, 220, false);
    await finish();
    expect(await pending(fan)).toEqual([]);
    expect(await pending(ids[0])).toEqual([]);
    await expect(exchangeCans(db, fan, edition)).rejects.toThrow();
    expect([canProfit(100), canProfit(40), canProfit(101)]).toEqual([0, 0, 1]);
  });

  it("apagar a copinha leva os ganhos e a troca dela", async () => {
    await bet(fan, 50, 220);
    await db.insert(betHandouts).values({ editionId: edition, playerId: fan, amount: 10 });
    await finish();
    expect(await exchangeCans(db, fan, edition)).toBe(70);
    await deleteEdition(db, edition);
    expect(await db.select().from(canExchanges)).toEqual([]);
    expect(await account(fan)).toMatchObject({ total: 0 });
  });
});

describe("loja", () => {
  it("compra com saldo, usa na hora, troca e tira", async () => {
    await finish();
    await expect(buyItem(db, ids[0], "moldura:neon")).rejects.toThrow("Faltam 180 lixocoins para Neon.");
    await expect(buyItem(db, ids[0], "moldura:nada")).rejects.toThrow(/não está na loja/);
    await buyItem(db, ids[0], "moldura:lata");
    await buyItem(db, ids[0], "moldura:papelao");
    await buyItem(db, ids[0], "efeito:moscas");
    expect(await account(ids[0])).toMatchObject({ total: 220, balance: 50 });
    const me = async () => (await loadAll(db)).players.find((p) => p.id === ids[0])!;
    expect(await me()).toMatchObject({ frame: "papelao", effect: "moscas" });
    await expect(buyItem(db, ids[0], "moldura:lata")).rejects.toThrow(/já é seu/);
    await wearItem(db, ids[0], "moldura:lata");
    await removeItem(db, ids[0], "efeito");
    expect(await me()).toMatchObject({ frame: "lata", effect: null });
    await expect(wearItem(db, ids[0], "moldura:neon")).rejects.toThrow(/ainda não é seu/);
    await expect(removeItem(db, ids[0], "chapeu")).rejects.toThrow();
  });

  it("ricaços: pela soma de tudo o que ganhou, mesmo gastando", async () => {
    await finish();
    await buyItem(db, ids[0], "moldura:faixa");
    const list = await richest(db, await loadAll(db));
    expect(list[0]).toMatchObject({ playerId: ids[0], total: 220, balance: 40 });
    expect(list.some((r) => r.playerId === fan)).toBe(false);
  });

  it("catálogo: chaves únicas, preços crescentes em cada tipo", () => {
    expect(new Set(SHOP.map(itemId)).size).toBe(SHOP.length);
    for (const slot of ["moldura", "efeito"] as const) {
      const prices = SHOP.filter((i) => i.slot === slot).map((i) => i.price);
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
    }
    expect(findItem("moldura:neon")?.price).toBe(400);
    expect(skinOf({ frame: "neon", effect: "sumiu" })).toEqual({ frame: "neon", effect: null });
  });
});
