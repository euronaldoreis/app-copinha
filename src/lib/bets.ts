// Regras da Lixos Bet: apostas de brincadeira, em latinhas. Cotação, situação
// de cada aposta e saldo saem dos jogos; nada disso fica gravado.
import type { Bet, BetHandout, Entry, Match } from "@/db/schema";
import { toChance, type Chance } from "./elo";
import { liveRefund, type GoalStamp, type Refund } from "./liveBets";
import { hasScore, matchLoser } from "./tournament";

/** Latinhas com que cada um começa a copinha. */
export const START_CANS = 100;
/** Quem zera cata latinha até ficar com este tanto. */
export const HANDOUT_CANS = 10;
/** Tempo para apostar no próximo jogo depois do placar anterior (e ao reabrir). */
export const CLOSE_MS = 2 * 60_000;
/** O primeiro jogo tem mais folga: a tabela acabou de ser sorteada. */
export const FIRST_CLOSE_MS = 10 * 60_000;
/** Zebra: acertou a vitória de quem pagava isto ou mais (25% de chance ou menos). */
export const UPSET_ODDS = 400;

const MIN_ODDS = 105;
// Teto baixo: um empate raro não pode decidir o ranking sozinho.
const MAX_ODDS = 1000;
/** No campeão são muitos concorrentes: o teto é um pouco maior. */
const MAX_TITLE_ODDS = 1500;
/** Título quase garantido não entra em aposta. */
const SURE_TITLE = 0.95;

/**
 * Aposta no campeão: fica na mesma tabela das outras, sem jogo, com o
 * participante escolhido em homeEntryId (e repetido em awayEntryId).
 */
export const TITLE_PICK = "campeao";
export const isTitleBet = (bet: Pick<Bet, "pick">) => bet.pick === TITLE_PICK;

export type BetPick = "home" | "draw" | "away";
const PICKS: BetPick[] = ["home", "draw", "away"];

export type BetStatus = "aberta" | "ganhou" | "perdeu" | "devolvida";

/** Cotações em centésimos (1,85 = 185). Sem empate no mata-mata. */
export interface Odds {
  home: number;
  draw: number | null;
  away: number;
}

/**
 * Cotação justa: 50% de chance paga 2,00 e a casa não fica com nada. Sem jogos
 * para calcular a chance (dois estreantes), os dois valem o mesmo.
 */
export function oddsOf(chance: Chance | null, knockout: boolean): Odds {
  const c = chance ?? toChance(0.5, 0.2, knockout);
  const price = (pct: number) =>
    Math.max(MIN_ODDS, Math.min(MAX_ODDS, Math.round(10_000 / Math.max(pct, 1))));
  return { home: price(c.home), draw: knockout ? null : price(c.draw), away: price(c.away) };
}

/** Cotação do título pela chance (0 a 1). Null: sem chance ou já praticamente campeão. */
export function titleOddsOf(chance: number): number | null {
  if (chance <= 0 || chance >= SURE_TITLE) return null;
  return Math.max(MIN_ODDS, Math.min(MAX_TITLE_ODDS, Math.round(100 / chance)));
}

/** 185 -> "1,85" */
export const formatOdds = (odds: number) => (odds / 100).toFixed(2).replace(".", ",");

/** Quanto volta para quem acerta, já com o que foi apostado. */
export const payout = (stake: number, odds: number) => Math.round((stake * odds) / 100);

type Game = Pick<
  Match,
  | "homeEntryId"
  | "awayEntryId"
  | "homeScore"
  | "awayScore"
  | "homePens"
  | "awayPens"
  | "walkover"
>;

/** Quem levou o jogo: no mata-mata empatado, quem venceu nos pênaltis. */
function outcome(m: Game): BetPick | null {
  if (m.homeScore == null || m.awayScore == null) return null;
  const diff = m.homeScore - m.awayScore || (m.homePens ?? 0) - (m.awayPens ?? 0);
  return diff > 0 ? "home" : diff < 0 ? "away" : "draw";
}

/**
 * Situação da aposta. As latinhas voltam se o jogo foi refeito, se o confronto
 * mudou depois da aposta ou se acabou em W.O.
 */
export function betStatus(
  bet: Pick<Bet, "homeEntryId" | "awayEntryId" | "pick">,
  match: Game | undefined,
): BetStatus {
  if (
    !match ||
    match.walkover ||
    match.homeEntryId !== bet.homeEntryId ||
    match.awayEntryId !== bet.awayEntryId
  )
    return "devolvida";
  const result = outcome(match);
  if (result == null) return "aberta";
  return result === bet.pick ? "ganhou" : "perdeu";
}

/** Aceita aposta agora? */
export function betsOpen(
  match: Game & Pick<Match, "betsCloseAt" | "startedAt">,
  editionStatus: string,
  now: number,
): boolean {
  return (
    editionStatus === "andamento" &&
    match.homeEntryId != null &&
    match.awayEntryId != null &&
    match.homeScore == null &&
    !match.walkover &&
    // a bola rolou, fechou
    match.startedAt == null &&
    (match.betsCloseAt == null || Date.parse(match.betsCloseAt) > now)
  );
}

/** Jogos que ainda aceitam aposta na fase que abre a edição (grupos ou 1ª fase da chave). */
function openingGames(matches: Match[], editionStatus: string, now: number): Match[] {
  const group = matches.filter((m) => m.stage === "grupo");
  const opening = group.length
    ? group
    : matches.filter((m) => m.stage === "repescagem" || (m.stage === "mata" && m.round === 1));
  return opening.filter((m) => betsOpen(m, editionStatus, now));
}

/** Dá para apostar no campeão? Só enquanto a fase de grupos ainda aceita apostas. */
export const titleOpen = (matches: Match[], editionStatus: string, now: number) =>
  openingGames(matches, editionStatus, now).length > 0;

/** Quando fecha, se só faltam jogos com hora marcada. Null = ainda sem hora. */
export function titleCloseAt(matches: Match[], editionStatus: string, now: number): string | null {
  const times = openingGames(matches, editionStatus, now).map((m) => m.betsCloseAt);
  return times.length > 0 && times.every((t) => t != null) ? times.sort().at(-1)! : null;
}

/** Já não pode ser campeão: perdeu no mata-mata ou ficou de fora dele. */
export function outOfTitle(entryId: number, matches: Match[]): boolean {
  const knockout = matches.filter((m) => m.stage === "mata" || m.stage === "repescagem");
  if (knockout.some((m) => matchLoser(m) === entryId)) return true;
  if (knockout.length === 0 || !matches.every((m) => m.stage !== "grupo" || hasScore(m)))
    return false;
  // Vaga que o organizador ainda vai preencher (repescagem): pode ser dele.
  const vacant = (id: number | null, source: string | null) =>
    id == null && !source?.startsWith("P:");
  const undecided = knockout.some(
    (m) =>
      (m.stage === "repescagem" || m.round === 1) &&
      (vacant(m.homeEntryId, m.homeSource) || vacant(m.awayEntryId, m.awaySource)),
  );
  return !undecided && !knockout.some((m) => m.homeEntryId === entryId || m.awayEntryId === entryId);
}

type Contender = Pick<Entry, "id" | "editionId" | "result" | "withdrawnStage">;

/** Situação da aposta no campeão. Se o escolhido desistiu da copinha, volta. */
function titleStatus(bet: Bet, matches: Match[], entries: Contender[]): BetStatus {
  const chosen = entries.find((e) => e.id === bet.homeEntryId);
  if (!chosen || chosen.withdrawnStage) return "devolvida";
  if (entries.some((e) => e.editionId === bet.editionId && e.result === "campeao"))
    return chosen.result === "campeao" ? "ganhou" : "perdeu";
  const games = matches.filter((m) => m.editionId === bet.editionId);
  return outOfTitle(chosen.id, games) ? "perdeu" : "aberta";
}

/** Quem joga só pode apostar na própria vitória e, com a bola rolando, em nada. */
export function allowedPicks(
  match: Pick<Match, "homeEntryId" | "awayEntryId">,
  myEntryId: number | null,
  live = false,
): BetPick[] {
  if (live && myEntryId != null && [match.homeEntryId, match.awayEntryId].includes(myEntryId))
    return [];
  if (myEntryId != null && myEntryId === match.homeEntryId) return ["home"];
  if (myEntryId != null && myEntryId === match.awayEntryId) return ["away"];
  return PICKS;
}

export interface Wallet {
  /** Latinhas livres para apostar. Pode ficar negativo se um placar for corrigido. */
  balance: number;
  /** Latinhas em apostas ainda abertas. */
  staked: number;
}

export interface Settled {
  bet: Bet;
  status: BetStatus;
  /** Aposta ao vivo devolvida: o motivo. */
  refund?: Refund;
}

/** Situação de cada aposta, pelos jogos, participantes e gols marcados ao vivo. */
export function settle(
  bets: Bet[],
  matches: Match[],
  entries: Contender[],
  goals: GoalStamp[],
): Settled[] {
  const byId = new Map(matches.map((m) => [m.id, m]));
  return bets.map((bet) => {
    if (isTitleBet(bet)) return { bet, status: titleStatus(bet, matches, entries) };
    const match = bet.matchId != null ? byId.get(bet.matchId) : undefined;
    const status = betStatus(bet, match);
    if (!bet.live || !match || status === "devolvida") return { bet, status };
    const refund = liveRefund(bet, match, goals.filter((g) => g.matchId === match.id));
    return refund ? { bet, status: "devolvida", refund } : { bet, status };
  });
}

/**
 * Latinhas ao vivo que voltaram na última mudança de placar. Zero quando não
 * houve, ou quando a pessoa já apostou de novo depois. `mine` é de um jogo só.
 */
export function lastReturned(mine: Settled[]): number {
  const live = mine.filter((s) => s.bet.live).sort((a, b) => b.bet.id - a.bet.id);
  const last = live[0];
  if (!last?.refund) return 0;
  let total = 0;
  for (const { bet, refund } of live) {
    if (!refund || bet.homeGoals !== last.bet.homeGoals || bet.awayGoals !== last.bet.awayGoals) break;
    total += bet.stake;
  }
  return total;
}

/** Saldo de um jogador: `mine` e `handouts` já são só dele, na mesma edição. */
export function walletOf(mine: Settled[], handouts: Pick<BetHandout, "amount">[]): Wallet {
  let balance = START_CANS + handouts.reduce((sum, h) => sum + h.amount, 0);
  let staked = 0;
  for (const { bet, status } of mine) {
    if (status === "devolvida") continue;
    balance -= bet.stake;
    if (status === "aberta") staked += bet.stake;
    if (status === "ganhou") balance += payout(bet.stake, bet.odds);
  }
  return { balance, staked };
}

/** Só cata latinha quem não tem nenhuma, nem em jogo. */
export const canCollect = (w: Wallet) => w.balance <= 0 && w.staked === 0;

export interface Magnate extends Wallet {
  playerId: number;
  place: number;
  /** O que tem mais o que está em jogo: é o que vale no ranking. */
  total: number;
  wins: number;
  settled: number;
  open: Bet[];
  /** Maior cotação que acertou numa vitória (empate e campeão não são zebra). */
  bestOdds: number;
  /** Acertou o campeão. */
  title: boolean;
  busts: number;
}

/** Ranking de latinhas de quem já apostou na edição. */
export function magnates(settled: Settled[], handouts: BetHandout[]): Magnate[] {
  const ids = [...new Set([...settled.map((s) => s.bet.playerId), ...handouts.map((h) => h.playerId)])];
  const rows = ids
    .map((playerId) => {
      const mine = settled.filter((s) => s.bet.playerId === playerId);
      const given = handouts.filter((h) => h.playerId === playerId);
      const wallet = walletOf(mine, given);
      const won = mine.filter((s) => s.status === "ganhou");
      return {
        ...wallet,
        playerId,
        place: 0,
        total: wallet.balance + wallet.staked,
        wins: won.length,
        settled: won.length + mine.filter((s) => s.status === "perdeu").length,
        open: mine.filter((s) => s.status === "aberta").map((s) => s.bet),
        bestOdds: Math.max(
          0,
          ...won
            .filter((s) => s.bet.pick !== "draw" && !isTitleBet(s.bet))
            .map((s) => s.bet.odds),
        ),
        title: won.some((s) => isTitleBet(s.bet)),
        busts: given.length,
      };
    })
    .sort((a, b) => b.total - a.total || b.wins - a.wins || a.playerId - b.playerId);
  for (const [i, row] of rows.entries())
    row.place = i > 0 && rows[i - 1].total === row.total ? rows[i - 1].place : i + 1;
  return rows;
}

/** A zoeira embaixo do nome no ranking. `nameOf` diz o nome de quem é a aposta. */
export function magnateLine(m: Magnate, nameOf: (bet: Bet) => string | null): string {
  if (m.total <= 0) return "Faliu e está catando latinha";
  if (m.balance <= 0 && m.open.length === 1) {
    const name = nameOf(m.open[0]);
    return name ? `Apostou tudo em ${name}` : "Apostou tudo no empate";
  }
  if (m.title) return "Cravou o campeão";
  if (m.bestOdds >= UPSET_ODDS) return `Pegou zebra a ${formatOdds(m.bestOdds)}`;
  if (m.settled > 0) return `Acertou ${m.wins} de ${m.settled}`;
  return m.open.length === 1 ? "1 aposta em jogo" : `${m.open.length} apostas em jogo`;
}

/** O jogador no ranking geral: a soma de todas as edições em que apostou. */
export interface Career {
  playerId: number;
  place: number;
  /** Quanto ganhou menos quanto perdeu. Latinha catada e aposta em jogo não contam. */
  profit: number;
  wins: number;
  settled: number;
  /** Edições encerradas em que terminou com mais latinhas. */
  titles: number;
}

/**
 * Ranking geral. Cada edição começa com o mesmo saldo, então o que se soma é o
 * lucro, e não o saldo: senão bastaria aparecer em mais copinhas para subir.
 */
export function careers(
  editions: { ended: boolean; settled: Settled[]; handouts: BetHandout[] }[],
): Career[] {
  const rows = new Map<number, Career>();
  const row = (playerId: number) => {
    const found = rows.get(playerId);
    if (found) return found;
    const fresh = { playerId, place: 0, profit: 0, wins: 0, settled: 0, titles: 0 };
    rows.set(playerId, fresh);
    return fresh;
  };
  for (const { ended, settled, handouts } of editions) {
    for (const { bet, status } of settled) {
      if (status !== "ganhou" && status !== "perdeu") continue;
      const r = row(bet.playerId);
      r.settled++;
      r.profit -= bet.stake;
      if (status === "ganhou") {
        r.wins++;
        r.profit += payout(bet.stake, bet.odds);
      }
    }
    if (!ended) continue;
    for (const m of magnates(settled, handouts))
      if (m.place === 1 && m.settled > 0) row(m.playerId).titles++;
  }
  const list = [...rows.values()].sort(
    (a, b) => b.profit - a.profit || b.titles - a.titles || b.wins - a.wins || a.playerId - b.playerId,
  );
  for (const [i, r] of list.entries())
    r.place = i > 0 && list[i - 1].profit === r.profit ? list[i - 1].place : i + 1;
  return list;
}

/** +74, −40 ou 0. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
