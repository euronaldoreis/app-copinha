import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { betHandouts, bets, canExchanges, players, purchases, type Edition } from "@/db/schema";
import { settle, walletOf } from "./bets";
import { accountOf, canProfit, coinsText, earnings, type Account } from "./coins";
import { listGoals } from "./liveServices";
import { UserError, loadAll } from "./services";
import { findItem, itemId, type ShopItem, type ShopSlot } from "./shop";
import type { AllData } from "./stats";

export const listExchanges = (db: Db) =>
  db.select().from(canExchanges).orderBy(desc(canExchanges.id));
export const listPurchases = (db: Db) => db.select().from(purchases).orderBy(desc(purchases.id));

const exchangesOf = (db: Db, playerId: number) =>
  db
    .select()
    .from(canExchanges)
    .where(eq(canExchanges.playerId, playerId))
    .orderBy(desc(canExchanges.id));
const purchasesOf = (db: Db, playerId: number) =>
  db
    .select()
    .from(purchases)
    .where(eq(purchases.playerId, playerId))
    .orderBy(desc(purchases.id));

/** Saldo de um jogador, com o que entrou e o que saiu. */
export async function getAccount(db: Db, data: AllData, playerId: number) {
  const [exchanges, bought] = await Promise.all([
    exchangesOf(db, playerId),
    purchasesOf(db, playerId),
  ]);
  const earned = earnings(data).get(playerId) ?? [];
  return { ...accountOf(earned, exchanges, bought), earned, exchanges, bought };
}

/** Todos que já ganharam alguma coisa, do que mais juntou para o que menos. */
export async function richest(db: Db, data: AllData): Promise<(Account & { playerId: number })[]> {
  const [exchanges, bought] = await Promise.all([listExchanges(db), listPurchases(db)]);
  const earned = earnings(data);
  return data.players
    .map(({ id }) => ({
      playerId: id,
      ...accountOf(
        earned.get(id) ?? [],
        exchanges.filter((x) => x.playerId === id),
        bought.filter((p) => p.playerId === id),
      ),
    }))
    .filter((a) => a.total > 0)
    .sort((a, b) => b.total - a.total || b.balance - a.balance || a.playerId - b.playerId);
}

export interface PendingExchange {
  editionId: number;
  editionNumber: number;
  /** Latinhas com que terminou a copinha. */
  cans: number;
  coins: number;
}

/** Copinhas encerradas em que o jogador lucrou na Lixos Bet e ainda não trocou. */
export async function pendingExchanges(
  db: Db,
  data: AllData,
  playerId: number,
): Promise<PendingExchange[]> {
  const [mine, handouts, done] = await Promise.all([
    db.select().from(bets).where(eq(bets.playerId, playerId)),
    db.select().from(betHandouts).where(eq(betHandouts.playerId, playerId)),
    exchangesOf(db, playerId),
  ]);
  if (mine.length === 0) return [];
  const goals = await listGoals(db);
  const exchanged = new Set(done.map((x) => x.editionId));
  const profitIn = (edition: Edition): PendingExchange | null => {
    const placed = mine.filter((b) => b.editionId === edition.id);
    if (edition.status !== "encerrada" || exchanged.has(edition.id) || !placed.length) return null;
    const settled = settle(
      placed,
      data.matches.filter((m) => m.editionId === edition.id),
      data.entries.filter((e) => e.editionId === edition.id),
      goals.filter((g) => g.editionId === edition.id),
    );
    const { balance } = walletOf(
      settled,
      handouts.filter((h) => h.editionId === edition.id),
    );
    const coins = canProfit(balance);
    return coins > 0
      ? { editionId: edition.id, editionNumber: edition.number, cans: balance, coins }
      : null;
  };
  return data.editions
    .map(profitIn)
    .filter((x) => x != null)
    .sort((a, b) => b.editionId - a.editionId);
}

/** Troca o lucro da Lixos Bet de uma copinha encerrada por lixocoins. */
export async function exchangeCans(db: Db, playerId: number, editionId: number) {
  return db.transaction(async (tx) => {
    const pending = await pendingExchanges(tx, await loadAll(tx), playerId);
    const found = pending.find((x) => x.editionId === editionId);
    if (!found)
      throw new UserError("Não há latinhas para trocar: a copinha não acabou, não deu lucro ou já foi trocada.");
    await tx.insert(canExchanges).values({
      playerId,
      editionId,
      coins: found.coins,
      createdAt: new Date().toISOString(),
    });
    return found.coins;
  });
}

const COLUMN = { moldura: "frame", efeito: "effect" } as const satisfies Record<ShopSlot, string>;

const wear = (tx: Db, playerId: number, slot: ShopSlot, key: string | null) =>
  tx
    .update(players)
    .set({ [COLUMN[slot]]: key })
    .where(eq(players.id, playerId));

/** Compra um item e já o coloca em uso. */
export async function buyItem(db: Db, playerId: number, id: unknown): Promise<ShopItem> {
  const item = findItem(id);
  if (!item) throw new UserError("Esse item não está na loja.");
  return db.transaction(async (tx) => {
    const { balance, bought } = await getAccount(tx, await loadAll(tx), playerId);
    if (bought.some((p) => p.item === itemId(item)))
      throw new UserError(`${item.name} já é seu.`);
    if (balance < item.price)
      throw new UserError(`Faltam ${coinsText(item.price - balance)} para ${item.name}.`);
    await tx.insert(purchases).values({
      playerId,
      item: itemId(item),
      price: item.price,
      createdAt: new Date().toISOString(),
    });
    await wear(tx, playerId, item.slot, item.key);
    return item;
  });
}

/** Põe em uso um item comprado. */
export async function wearItem(db: Db, playerId: number, id: unknown) {
  const item = findItem(id);
  if (!item) throw new UserError("Esse item não está na loja.");
  const [owned] = await db
    .select({ id: purchases.id })
    .from(purchases)
    .where(and(eq(purchases.playerId, playerId), eq(purchases.item, itemId(item))));
  if (!owned) throw new UserError(`${item.name} ainda não é seu.`);
  await wear(db, playerId, item.slot, item.key);
}

/** Tira a moldura ou o efeito: volta a valer o da categoria do jogador. */
export async function removeItem(db: Db, playerId: number, slot: unknown) {
  if (slot !== "moldura" && slot !== "efeito") throw new UserError("Esse item não está na loja.");
  await wear(db, playerId, slot, null);
}
