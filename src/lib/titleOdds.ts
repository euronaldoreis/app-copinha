// Chance de cada um ser campeão, para a aposta no campeão da Lixos Bet: joga o
// resto da edição milhares de vezes com as chances da previsão e conta quem
// levanta a taça em cada uma.
import type { Chance } from "./elo";
import { toChance } from "./elo";
import {
  computeStandings,
  hasScore,
  knockoutRounds,
  matchLoser,
  matchWinner,
  resolveGroupSeeds,
  type EntryLike,
  type MatchLike,
} from "./tournament";

/** Edições simuladas. Mais que isso muda pouco a cotação e pesa na página. */
export const TITLE_RUNS = 2000;

/** Chance de `home` e `away` (participantes) se jogassem agora. */
export type ChanceOf = (home: number, away: number, knockout: boolean) => Chance | null;

/** Sorteio com semente (mulberry32): a mesma situação dá sempre a mesma cotação. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** De 0 a 1, por participante. Quem saiu ou nunca vence nas simulações fica com 0. */
export function titleChances(
  entries: EntryLike[],
  matches: MatchLike[],
  chanceOf: ChanceOf,
  runs = TITLE_RUNS,
): Map<number, number> {
  const wins = new Map(entries.map((e) => [e.id, 0]));
  const gone = new Set(entries.filter((e) => e.withdrawnStage).map((e) => e.id));
  // em ordem fixa, para a semente valer sempre a mesma coisa
  const list = [...matches].sort((a, b) => a.id - b.id);
  const group = list.filter((m) => m.stage === "grupo");
  const totalRounds = knockoutRounds(list);
  const knockout = list
    .filter((m) => m.stage === "repescagem" || m.stage === "mata")
    .sort(
      (a, b) =>
        (a.stage === "mata" ? a.round : 0) - (b.stage === "mata" ? b.round : 0) || a.slot - b.slot,
    );
  if (group.length === 0 && knockout.length === 0) return wins;

  const cache = new Map<string, Chance>();
  const chance = (home: number, away: number, ko: boolean) => {
    const key = `${home}:${away}:${ko}`;
    let c = cache.get(key);
    if (!c) cache.set(key, (c = chanceOf(home, away, ko) ?? toChance(0.5, 0.2, ko)));
    return c;
  };
  const random = seeded(list.length * 7919 + (list[0]?.id ?? 0));

  const groupDone = group.every(hasScore);
  const fixedSeeds = groupDone && group.length ? resolveGroupSeeds(entries, list) : null;

  /** Placar simulado: o saldo também decide vaga. */
  const play = (m: MatchLike): MatchLike => {
    const home = m.homeEntryId!;
    const away = m.awayEntryId!;
    if (gone.has(home) || gone.has(away))
      return { ...m, homeScore: gone.has(home) ? 0 : 1, awayScore: gone.has(away) ? 0 : 1 };
    const c = chance(home, away, false);
    const r = random() * 100;
    const low = random() < 0.55 ? 0 : 1;
    if (r >= c.home && r < c.home + c.draw) return { ...m, homeScore: low, awayScore: low };
    const x = random();
    const high = low + (x < 0.55 ? 1 : x < 0.85 ? 2 : 3);
    return r < c.home
      ? { ...m, homeScore: high, awayScore: low }
      : { ...m, homeScore: low, awayScore: high };
  };

  for (let run = 0; run < runs; run++) {
    const table = groupDone ? group : group.map((m) => (hasScore(m) ? m : play(m)));
    let champion: number | null | undefined;
    if (totalRounds === 0) {
      champion = computeStandings(entries, table).find((r) => !gone.has(r.entryId))?.entryId;
    } else {
      const seeds = fixedSeeds ?? (group.length ? resolveGroupSeeds(entries, table) : null);
      const winner = new Map<string, number | null>();
      const loser = new Map<string, number | null>();
      // Repescagem sem confronto escolhido: supõe os melhores que ficaram de fora.
      let spare: number[] | null = null;
      const nextSpare = () => {
        if (!spare) {
          const direct = new Set(
            knockout
              .filter((m) => m.stage === "mata" && m.round === 1)
              .flatMap((m) => [
                m.homeSource ? seeds?.get(m.homeSource) : m.homeEntryId,
                m.awaySource ? seeds?.get(m.awaySource) : m.awayEntryId,
              ]),
          );
          for (const m of knockout)
            if (m.stage === "repescagem") direct.add(m.homeEntryId!).add(m.awayEntryId!);
          const order: number[] = [];
          for (let pos = 1; seeds?.has(`B:${pos}:1`); pos++)
            for (let i = 1; seeds.has(`B:${pos}:${i}`); i++) order.push(seeds.get(`B:${pos}:${i}`)!);
          spare = order.filter((id) => !direct.has(id) && !gone.has(id));
        }
        return spare.shift() ?? null;
      };
      const resolve = (source: string | null, entryId: number | null, playoff: boolean) => {
        if (!source) return entryId ?? (playoff ? nextSpare() : null);
        const [kind, a, b] = source.split(":");
        if (kind === "G" || kind === "B") return seeds?.get(source) ?? null;
        if (kind === "P") return winner.get(`P:${a}`) ?? null;
        return (kind === "W" ? winner : loser).get(`${a}:${b}`) ?? null;
      };
      for (const m of knockout) {
        const key = m.stage === "repescagem" ? `P:${m.slot}` : `${m.round}:${m.slot}`;
        const done = matchWinner(m);
        if (done != null) {
          winner.set(key, done);
          loser.set(key, matchLoser(m));
          continue;
        }
        const home = resolve(m.homeSource, m.homeEntryId, m.stage === "repescagem");
        const away = resolve(m.awaySource, m.awayEntryId, m.stage === "repescagem");
        const homeOut = home == null || gone.has(home);
        const awayOut = away == null || gone.has(away);
        const homeWins =
          homeOut || awayOut ? !homeOut || awayOut : random() * 100 < chance(home, away, true).home;
        winner.set(key, homeWins ? home : away);
        loser.set(key, homeWins ? away : home);
        if (m.stage === "mata" && m.round === totalRounds) champion = homeWins ? home : away;
      }
      // Final já disputada, mas a edição ainda espera a disputa de 3º lugar.
      champion ??= winner.get(`${totalRounds}:0`);
    }
    if (champion != null) wins.set(champion, (wins.get(champion) ?? 0) + 1);
  }
  return new Map([...wins].map(([id, n]) => [id, n / runs]));
}

// A mesma situação é pedida por todo mundo a cada atualização da página.
const memo = new Map<string, Map<number, number>>();
const MEMO_MAX = 6;

/** titleChances guardado enquanto nada muda. `state` identifica a situação da edição. */
export function cachedTitleChances(state: string, compute: () => Map<number, number>) {
  const found = memo.get(state);
  if (found) return found;
  const fresh = compute();
  memo.set(state, fresh);
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value!);
  return fresh;
}
