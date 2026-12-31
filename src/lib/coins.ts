// Lixocoins, a moeda do app. O que cada um ganhou em campo sai sempre dos jogos
// e da colocação final; só a troca de latinhas e as compras ficam gravadas.
import type { CanExchange, Purchase } from "@/db/schema";
import { START_CANS } from "./bets";
import { isPlayed, type AllData } from "./stats";

/** Cada ponto em campo (vitória 3, empate 1) vale isto. */
export const COINS_PER_POINT = 10;
/** Bônus de quem termina no pódio. */
export const PODIUM_COINS = { campeao: 100, vice: 50, terceiro: 25 } as const;

/** O que um jogador ganhou numa copinha. */
export interface EditionCoins {
  editionId: number;
  points: number;
  podium: number;
  coins: number;
  result: string | null;
  /** Copinha encerrada: as moedas já estão no saldo. Antes disso, estão a caminho. */
  ended: boolean;
}

/** Ganhos de cada jogador, por copinha. W.O. não dá pontos, como no ranking. */
export function earnings(data: AllData): Map<number, EditionCoins[]> {
  const points = new Map<number, number>();
  const add = (entryId: number, n: number) => points.set(entryId, (points.get(entryId) ?? 0) + n);
  for (const m of data.matches) {
    if (!isPlayed(m)) continue;
    const diff = m.homeScore! - m.awayScore!;
    add(m.homeEntryId!, diff > 0 ? 3 : diff === 0 ? 1 : 0);
    add(m.awayEntryId!, diff < 0 ? 3 : diff === 0 ? 1 : 0);
  }
  const status = new Map(data.editions.map((e) => [e.id, e.status]));
  const map = new Map<number, EditionCoins[]>();
  for (const e of data.entries) {
    const now = status.get(e.editionId);
    if (!now || now === "inscricoes") continue;
    const ended = now === "encerrada";
    const won = points.get(e.id) ?? 0;
    const podium = (ended && PODIUM_COINS[e.result as keyof typeof PODIUM_COINS]) || 0;
    const list = map.get(e.playerId) ?? [];
    list.push({
      editionId: e.editionId,
      points: won,
      podium,
      coins: won * COINS_PER_POINT + podium,
      result: e.result,
      ended,
    });
    map.set(e.playerId, list);
  }
  return map;
}

export interface Account {
  /** Tudo o que já entrou: campo, pódio e latinhas trocadas. */
  total: number;
  /** O que dá para gastar. Pode ficar negativo se um placar antigo for corrigido. */
  balance: number;
  /** Da copinha em andamento: entra no saldo quando ela acabar. */
  coming: number;
}

export function accountOf(
  earned: EditionCoins[],
  exchanges: Pick<CanExchange, "coins">[],
  bought: Pick<Purchase, "price">[],
): Account {
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const total =
    sum(earned.filter((e) => e.ended).map((e) => e.coins)) + sum(exchanges.map((x) => x.coins));
  return {
    total,
    balance: total - sum(bought.map((p) => p.price)),
    coming: sum(earned.filter((e) => !e.ended).map((e) => e.coins)),
  };
}

/** Latinhas que viram lixocoins no fim da copinha: só o lucro, uma por uma. */
export const canProfit = (cans: number) => Math.max(0, cans - START_CANS);

/** 2980 -> "2.980" */
export const formatCoins = (n: number) => n.toLocaleString("pt-BR");

/** "1 lixocoin", "2.980 lixocoins" */
export const coinsText = (n: number) => `${formatCoins(n)} ${n === 1 ? "lixocoin" : "lixocoins"}`;
