// Leitura e escrita da Lixos Bet. As regras ficam em bets.ts.
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { betHandouts, bets, editions, entries, goals, matches, type Bet, type Match } from "@/db/schema";
import {
  CLOSE_MS,
  HANDOUT_CANS,
  TITLE_PICK,
  allowedPicks,
  betStatus,
  betsOpen,
  canCollect,
  formatOdds,
  isTitleBet,
  oddsOf,
  settle,
  titleOddsOf,
  titleOpen,
  walletOf,
  type BetPick,
} from "./bets";
import { computeElo, type Chance } from "./elo";
import { goalCount, isLive, type GoalMark } from "./live";
import { liveDesk } from "./liveBets";
import { listGoals } from "./liveServices";
import { UserError, loadAll } from "./services";
import type { AllData } from "./stats";
import { cachedTitleChances, titleChances } from "./titleOdds";

const CLOSED = "As apostas deste jogo já fecharam.";
const LIVE_CLOSED = "As apostas ao vivo deste jogo estão fechadas.";
/** A cotação que a pessoa viu ainda vale por este tempo, se o placar não mudou. */
const GRACE_MS = 12_000;
const TITLE_CLOSED = "As apostas no campeão já fecharam.";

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
  const [mine, handouts, games, contenders, scored] = await Promise.all([
    tx.select().from(bets).where(and(eq(bets.editionId, editionId), eq(bets.playerId, playerId))),
    tx
      .select()
      .from(betHandouts)
      .where(and(eq(betHandouts.editionId, editionId), eq(betHandouts.playerId, playerId))),
    tx.select().from(matches).where(eq(matches.editionId, editionId)),
    tx.select().from(entries).where(eq(entries.editionId, editionId)),
    listGoals(tx, editionId),
  ]);
  const settled = settle(mine, games, contenders, scored);
  return { settled, games, contenders, wallet: walletOf(settled, handouts) };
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

function parseStake(value: unknown) {
  const stake = Number(value);
  if (!Number.isInteger(stake) || stake < 1) throw new UserError("Escolha quantas latinhas apostar.");
  return stake;
}

function checkOdds(price: number, shown: unknown) {
  if (price !== Number(shown))
    throw new UserError(`A cotação mudou para ${formatOdds(price)}. Confira e aposte de novo.`);
}

/**
 * Grava a aposta, no lugar da anterior se houver uma (as latinhas dela entram
 * no que dá para apostar).
 */
async function saveBet(
  tx: Db,
  bet: Omit<typeof bets.$inferInsert, "id">,
  balance: number,
  previous: { bet: Bet; status: string } | undefined,
) {
  const available = balance + (previous?.status === "aberta" ? previous.bet.stake : 0);
  if (bet.stake > available)
    throw new UserError(
      available > 0
        ? `Você só tem ${available} ${available === 1 ? "latinha" : "latinhas"}.`
        : "Suas latinhas acabaram.",
    );
  if (previous) await tx.delete(bets).where(eq(bets.id, previous.bet.id));
  await tx.insert(bets).values(bet);
}

export interface BetInput {
  matchId: number;
  pick: unknown;
  stake: unknown;
  /** Cotação que apareceu na tela, em centésimos: se mudou, a pessoa confere antes. */
  odds: unknown;
  /** Com a bola rolando. */
  live?: boolean;
}

/**
 * Aposta no jogo. Antes dele é uma, e apostar de novo troca a anterior; com a
 * bola rolando dá para fazer mais uma, que não se troca nem se desfaz.
 */
export async function placeBet(db: Db, playerId: number, input: BetInput) {
  const data = await loadAll(db);
  const target = data.matches.find((m) => m.id === input.matchId);
  if (!target) throw new UserError("Jogo não encontrado.");
  const { editionId } = target;
  const stake = parseStake(input.stake);
  const playerOf = new Map(data.entries.map((e) => [e.id, e.playerId]));
  const home = playerOf.get(target.homeEntryId ?? -1);
  const away = playerOf.get(target.awayEntryId ?? -1);
  if (home == null || away == null) throw new UserError("Este confronto ainda não está definido.");

  const pick = input.pick as BetPick;
  const knockout = target.stage !== "grupo";
  const chance = computeElo(data).chance(home, away, knockout);
  // A partida começou (ou voltou para a fila) enquanto o bilhete estava aberto.
  if (!input.live !== !isLive(target)) throw new UserError(CLOSED);
  if (input.live) return placeLiveBet(db, playerId, data, target, chance, pick, stake, input.odds);
  const odds = oddsOf(chance, knockout);
  const price = pick === "home" || pick === "draw" || pick === "away" ? odds[pick] : null;
  if (price == null) throw new UserError("Escolha em quem apostar.");
  const mine = data.entries.find((e) => e.editionId === editionId && e.playerId === playerId);
  if (!allowedPicks(target, mine?.id ?? null).includes(pick))
    throw new UserError("No seu próprio jogo, só dá para apostar em você.");
  checkOdds(price, input.odds);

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
    await saveBet(
      tx,
      {
        editionId,
        playerId,
        matchId: match.id,
        homeEntryId: match.homeEntryId!,
        awayEntryId: match.awayEntryId!,
        pick,
        stake,
        odds: price,
      },
      wallet.balance,
      settled.find((s) => s.bet.matchId === match.id && !s.bet.live),
    );
  });
}

/** Aposta com a bola rolando: a cotação sai do placar e do relógio desta hora. */
async function placeLiveBet(
  db: Db,
  playerId: number,
  data: AllData,
  target: Match,
  chance: Chance | null,
  pick: BetPick,
  stake: number,
  shown: unknown,
) {
  if (!["home", "draw", "away"].includes(pick)) throw new UserError("Escolha em quem apostar.");
  const { editionId } = target;
  const mine = data.entries.find((e) => e.editionId === editionId && e.playerId === playerId);
  if (!allowedPicks(target, mine?.id ?? null, true).includes(pick))
    throw new UserError("Quem está jogando não aposta ao vivo.");
  const desk = liveDesk(data);
  await db.transaction(async (tx) => {
    // De novo aqui dentro: pode ter saído um gol, ou o jogo pode ter acabado.
    const { settled, games, wallet } = await playerWallet(tx, editionId, playerId);
    const match = games.find((m) => m.id === target.id);
    if (
      !match ||
      match.homeEntryId !== target.homeEntryId ||
      match.awayEntryId !== target.awayEntryId
    )
      throw new UserError(LIVE_CLOSED);
    const scored = await tx.select().from(goals).where(eq(goals.matchId, match.id));
    const now = Date.now();
    const market = desk(match, scored, chance, now);
    if (!market?.open)
      throw new UserError(
        market?.why === "gol" ? "Acabou de sair um gol. Espere as apostas reabrirem." : LIVE_CLOSED,
      );
    const before = desk(match, scored, chance, now - GRACE_MS);
    const odds = Number(shown);
    const price = before?.odds[pick] === odds ? odds : market.odds[pick];
    if (price == null)
      throw new UserError("Esse resultado já está quase certo: não dá mais para apostar nele.");
    checkOdds(price, shown);
    const previous = settled.find((s) => s.bet.matchId === match.id && s.bet.live);
    if (previous?.status === "aberta")
      throw new UserError("Você já fez a sua aposta ao vivo neste jogo.");
    const score = goalCount(scored as GoalMark[]);
    await saveBet(
      tx,
      {
        editionId,
        playerId,
        matchId: match.id,
        homeEntryId: match.homeEntryId!,
        awayEntryId: match.awayEntryId!,
        pick,
        stake,
        odds: price,
        live: true,
        homeGoals: score.home,
        awayGoals: score.away,
        createdAt: new Date(now).toISOString(),
      },
      wallet.balance,
      previous,
    );
  });
}

/** Cotação de cada participante para campeão (null = não dá para apostar nele). */
export function titlePrices(data: AllData, editionId: number): Map<number, number | null> {
  const list = data.entries.filter((e) => e.editionId === editionId);
  const games = data.matches.filter((m) => m.editionId === editionId);
  // A força sai de todos os jogos já feitos: qualquer placar novo muda a conta.
  const state = createHash("sha1")
    .update(
      JSON.stringify([
        editionId,
        list.map((e) => [e.id, e.playerId, e.groupLabel, e.seed, e.withdrawnStage]),
        data.matches.map((m) => [
          m.id,
          m.homeEntryId,
          m.awayEntryId,
          m.homeScore,
          m.awayScore,
          m.homePens,
          m.awayPens,
          m.walkover,
        ]),
      ]),
    )
    .digest("hex");
  const chances = cachedTitleChances(state, () => {
    const elo = computeElo(data);
    const playerOf = new Map(list.map((e) => [e.id, e.playerId]));
    return titleChances(list, games, (home, away, knockout) =>
      elo.chance(playerOf.get(home)!, playerOf.get(away)!, knockout),
    );
  });
  return new Map(list.map((e) => [e.id, titleOddsOf(chances.get(e.id) ?? 0)]));
}

export interface TitleBetInput {
  editionId: number;
  entryId: number;
  stake: unknown;
  odds: unknown;
}

/** Aposta no campeão. Uma por copinha: apostar de novo troca a anterior. */
export async function placeTitleBet(db: Db, playerId: number, input: TitleBetInput) {
  const { editionId, entryId } = input;
  const stake = parseStake(input.stake);
  const price = titlePrices(await loadAll(db), editionId).get(entryId);
  if (price == null) throw new UserError("Não dá para apostar nesse jogador para campeão.");
  checkOdds(price, input.odds);
  await db.transaction(async (tx) => {
    const { settled, games, contenders, wallet } = await playerWallet(tx, editionId, playerId);
    const status = await getEditionStatus(tx, editionId);
    if (!titleOpen(games, status, Date.now())) throw new UserError(TITLE_CLOSED);
    if (contenders.find((e) => e.id === entryId)?.withdrawnStage)
      throw new UserError("Esse jogador saiu da competição.");
    await saveBet(
      tx,
      {
        editionId,
        playerId,
        matchId: null,
        homeEntryId: entryId,
        awayEntryId: entryId,
        pick: TITLE_PICK,
        stake,
        odds: price,
      },
      wallet.balance,
      settled.find((s) => isTitleBet(s.bet)),
    );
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
    if (bet.live) throw new UserError("Aposta ao vivo não dá para desfazer.");
    if (isTitleBet(bet)) {
      const { settled, games } = await playerWallet(tx, bet.editionId, playerId);
      const open = titleOpen(games, await getEditionStatus(tx, bet.editionId), Date.now());
      if (!open || settled.find((s) => s.bet.id === bet.id)?.status !== "aberta")
        throw new UserError(`${TITLE_CLOSED.slice(0, -1)}: não dá mais para desfazer.`);
      await tx.delete(bets).where(eq(bets.id, bet.id));
      return;
    }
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
  if (match.startedAt != null) throw new UserError("A partida já começou.");
  const at = new Date(Date.now() + (open ? CLOSE_MS : 0)).toISOString();
  await db.update(matches).set({ betsCloseAt: at }).where(eq(matches.id, matchId));
}
