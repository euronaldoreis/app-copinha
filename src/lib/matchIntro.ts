// Abertura de confronto da TV: o que ela conta sobre os dois antes do jogo.
import type { Rivalry } from "./stats";

/** Nome da fase no letreiro: a final ganha o tratamento que merece. */
export function introPhase(label: string) {
  return label === "Final" ? "Grande final" : label;
}

const times = (n: number) => (n === 1 ? "uma vez" : `${n} vezes`);

/**
 * A frase mais interessante do retrospecto entre `a` e `b`: finais (se o jogo
 * é uma), sequência longa, eliminações no mata-mata, sequência curta ou o
 * último placar.
 */
export function introFact(r: Rivalry, a: string, b: string, final = false): string {
  if (r.games.length === 0) return "É a primeira vez que os dois se enfrentam";

  const { finals, knockouts, streak } = r;
  if (final && finals.a + finals.b > 0) {
    if (finals.a && finals.b)
      return `Já decidiram ${finals.a + finals.b} finais: ${a} ${finals.a} x ${finals.b} ${b}`;
    const [winner, loser, n] = finals.a ? [a, b, finals.a] : [b, a, finals.b];
    return `${winner} já venceu ${loser} em ${n === 1 ? "uma final" : `${n} finais`}`;
  }

  const run =
    streak && streak.count >= 2
      ? streak.who === "empate"
        ? `Os últimos ${streak.count} jogos entre eles terminaram empatados`
        : `${streak.who === "a" ? a : b} venceu os últimos ${streak.count} jogos entre eles`
      : null;
  if (run && streak!.count >= 3) return run;

  if (knockouts.a && knockouts.b)
    return `Já se eliminaram no mata-mata: ${a} ${knockouts.a} x ${knockouts.b} ${b}`;
  if (knockouts.a) return `${a} já eliminou ${b} ${times(knockouts.a)} no mata-mata`;
  if (knockouts.b) return `${b} já eliminou ${a} ${times(knockouts.b)} no mata-mata`;

  if (run) return run;

  const g = r.games[0];
  const pens = g.aPens != null && g.bPens != null ? `, ${g.aPens} a ${g.bPens} nos pênaltis` : "";
  return `Último jogo: ${a} ${g.aScore} x ${g.bScore} ${b}${pens} · ${g.edition.name}`;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const distance = (x: string, y: string) => {
  const [a, b] = [rgb(x), rgb(y)];
  return Math.hypot(...a.map((v, i) => v - b[i]));
};
/** Lados sem time, ou o visitante de cor parecida com a do mandante. */
const BLUE = "#2468dd";
const RED = "#c62f3b";

/** Cor de cada lado: a do time, desde que dê para distinguir um do outro. */
export function sideColors(home: string | null, away: string | null): [string, string] {
  const h = home ?? BLUE;
  const a = away ?? RED;
  if (distance(h, a) >= 110) return [h, a];
  return [h, distance(h, BLUE) > distance(h, RED) ? BLUE : RED];
}
