// Leitura e escrita da Lixos Bet. As regras ficam em bets.ts.
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { betHandouts, bets, editions, matches } from "@/db/schema";
import {
  CLOSE_MS,
  HANDOUT_CANS,
  allowedPicks,
  betStatus,
  betsOpen,
  canCollect,
  formatOdds,
  oddsOf,
  settle,
  walletOf,
  type BetPick,
} from "./bets";
import { computeElo } from "./elo";
import { UserError, loadAll } from "./services";

const CLOSED = "As apostas deste jogo já fecharam.";

/** Apostas e latinhas catadas: de uma edição ou, sem ela, de todas. */
export async function listBets(db: Db, editionId?: number) {
  const [rows, handouts] = await Promise.all([
    db
      .select()
      .from(bets)
      .where(editionId != null ? eq(bets.editionId, editionId) : undefined)
      .orderBy(bets.id),
    db
      .select()
      .from(betHandouts)
      .where(editionId != null ? eq(betHandouts.editionId, editionId) : undefined),
  ]);
  return { bets: rows, handouts };
}

/** Edição mais recente em que alguém apostou (null = nenhuma). */
export async function lastEditionWithBets(db: Db): Promise<number | null> {
  const [row] = await db
    .select({ id: bets.editionId })
    .from(bets)
    .innerJoin(editions, eq(bets.editionId, editions.id))
    .orderBy(sql`${editions.number} desc, ${editions.id} desc`)
    .limit(1);
  return row?.id ?? null;
}

export async function editionHasBets(db: Db, editionId: number): Promise<boolean> {
  const rows = await db
    .select({ id: bets.id })
    .from(bets)
    .where(eq(bets.editionId, editionId))
    .limit(1);
  return rows.length > 0;
}

/** Saldo de um jogador na edição, com as apostas dele. */
async function playerWallet(tx: Db, editionId: number, playerId: number) {
  const [mine, handouts, games] = await Promise.all([
    tx.select().from(bets).where(and(eq(bets.editionId, editionId), eq(bets.playerId, playerId))),
    tx
      .select()
      .from(betHandouts)
      .where(and(eq(betHandouts.editionId, editionId), eq(betHandouts.playerId, playerId))),
    tx.select().from(matches).where(eq(matches.editionId, editionId)),
  ]);
  const settled = settle(mine, games);
  return { settled, games, wallet: walletOf(settled, handouts) };
}

export async function getWallet(db: Db, editionId: number, playerId: number) {
  return (await playerWallet(db, editionId, playerId)).wallet;
}

async function getEditionStatus(tx: Db, editionId: number) {
  const [row] = await tx
    .select({ status: editions.status })
    .from(editions)
    .where(eq(editions.id, editionId));
  if (!row) throw new UserError("Edição não encontrada.");
  return row.status;
}

export interface BetInput {
  matchId: number;
  pick: unknown;
  stake: unknown;
  /** Cotação que apareceu na tela, em centésimos: se mudou, a pessoa confere antes. */
  odds: unknown;
}

/** Aposta no jogo. Uma por jogo: apostar de novo troca a anterior. */
export async function placeBet(db: Db, playerId: number, input: BetInput) {
  const data = await loadAll(db);
  const target = data.matches.find((m) => m.id === input.matchId);
  if (!target) throw new UserError("Jogo não encontrado.");
  const { editionId } = target;
  const stake = Number(input.stake);
  if (!Number.isInteger(stake) || stake < 1) throw new UserError("Escolha quantas latinhas apostar.");
  const playerOf = new Map(data.entries.map((e) => [e.id, e.playerId]));
  const home = playerOf.get(target.homeEntryId ?? -1);
  const away = playerOf.get(target.awayEntryId ?? -1);
  if (home == null || away == null) throw new UserError("Este confronto ainda não está definido.");

  const pick = input.pick as BetPick;
  const knockout = target.stage !== "grupo";
  const odds = oddsOf(computeElo(data).chance(home, away, knockout), knockout);
  const price = pick === "home" || pick === "draw" || pick === "away" ? odds[pick] : null;
  if (price == null) throw new UserError("Escolha em quem apostar.");
  const mine = data.entries.find((e) => e.editionId === editionId && e.playerId === playerId);
  if (!allowedPicks(target, mine?.id ?? null).includes(pick))
    throw new UserError("No seu próprio jogo, só dá para apostar em você.");
  if (price !== Number(input.odds))
    throw new UserError(`A cotação mudou para ${formatOdds(price)}. Confira e aposte de novo.`);

  await db.transaction(async (tx) => {
    // De novo aqui dentro: o placar ou o fechamento podem ter chegado antes.
    const { settled, games, wallet } = await playerWallet(tx, editionId, playerId);
    const status = await getEditionStatus(tx, editionId);
    const match = games.find((m) => m.id === target.id);
    if (
      !match ||
      !betsOpen(match, status, Date.now()) ||
      match.homeEntryId !== target.homeEntryId ||
      match.awayEntryId !== target.awayEntryId
    )
      throw new UserError(CLOSED);
    const previous = settled.find((s) => s.bet.matchId === match.id);
    const available = wallet.balance + (previous?.status === "aberta" ? previous.bet.stake : 0);
    if (stake > available)
      throw new UserError(
        available > 0
          ? `Você só tem ${available} ${available === 1 ? "latinha" : "latinhas"}.`
          : "Suas latinhas acabaram.",
      );
    if (previous) await tx.delete(bets).where(eq(bets.id, previous.bet.id));
    await tx.insert(bets).values({
      editionId,
      playerId,
      matchId: match.id,
      homeEntryId: match.homeEntryId!,
      awayEntryId: match.awayEntryId!,
      pick,
      stake,
      odds: price,
    });
  });
}

/** Desfaz uma aposta enquanto o jogo dela ainda aceita apostas. */
export async function cancelBet(db: Db, playerId: number, betId: number) {
  await db.transaction(async (tx) => {
    const [bet] = await tx
      .select()
      .from(bets)
      .where(and(eq(bets.id, betId), eq(bets.playerId, playerId)));
    if (!bet) throw new UserError("Aposta não encontrada.");
    const [match] =
      bet.matchId != null ? await tx.select().from(matches).where(eq(matches.id, bet.matchId)) : [];
    const status = await getEditionStatus(tx, bet.editionId);
    if (betStatus(bet, match) !== "aberta" || !betsOpen(match, status, Date.now()))
      throw new UserError("As apostas deste jogo já fecharam: não dá mais para desfazer.");
    await tx.delete(bets).where(eq(bets.id, bet.id));
  });
}

/** Quem zerou cata latinhas para continuar brincando. */
export async function collectCans(db: Db, playerId: number, editionId: number) {
  await db.transaction(async (tx) => {
    if ((await getEditionStatus(tx, editionId)) !== "andamento")
      throw new UserError("Esta edição não está em andamento.");
    const { wallet } = await playerWallet(tx, editionId, playerId);
    if (!canCollect(wallet)) throw new UserError("Você ainda tem latinhas.");
    await tx
      .insert(betHandouts)
      .values({ editionId, playerId, amount: HANDOUT_CANS - wallet.balance });
  });
}

/** Organizador: fecha as apostas de um jogo agora ou reabre por mais um tempo. */
export async function setBetsOpen(db: Db, matchId: number, open: boolean) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
  if (!match) throw new UserError("Jogo não encontrado.");
  if (match.homeScore != null) throw new UserError("Esse jogo já tem placar.");
  const at = new Date(Date.now() + (open ? CLOSE_MS : 0)).toISOString();
  await db.update(matches).set({ betsCloseAt: at }).where(eq(matches.id, matchId));
}
