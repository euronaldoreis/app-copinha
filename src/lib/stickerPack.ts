// Pacote de figurinhas do sorteio dos times: quais figurinhas são passadas
// antes da sorteada e em que ritmo.
import { foldTeam } from "./teamChoice";

/** Máximo de figurinhas passadas antes da sorteada. */
export const MAX_PASSING = 6;

/** Tempo de cada figurinha na pilha (ms): as últimas demoram mais. */
const PACE = [140, 180, 230, 300, 390, 510];

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Times que estavam na urna e passam pela mão antes da figurinha sorteada, que
 * nunca entra na lista. A ordem é embaralhada por `seed`, sempre a mesma para
 * o mesmo sorteio, para não mudar no meio da animação.
 */
export function passingTeams(team: string, candidates: string[], seed: string): string[] {
  const drawn = foldTeam(team);
  const order = (t: string) => hash(`${seed}|${foldTeam(t)}`);
  return candidates
    .filter((t) => foldTeam(t) !== drawn)
    .sort((a, b) => order(a) - order(b))
    .slice(0, MAX_PASSING);
}

/** Quando cada uma das `n` figurinhas sai da pilha e quando a pilha acaba (ms). */
export function passingTimes(n: number): { at: number[]; total: number } {
  const pace = n > 0 ? PACE.slice(-n) : [];
  let total = 0;
  const at = pace.map((ms) => (total += ms));
  return { at, total };
}
