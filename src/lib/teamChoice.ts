// Escolha dos times de uma edição: cada jogador cita times, depois cada um
// bane um dos citados. Sobra exatamente um time por jogador, e aí os times
// são sorteados entre os jogadores, um por vez.

export const PICKS_PER_PLAYER = 2;
export const BANS_PER_PLAYER = 1;

/**
 * escolha = time citado; veto = time banido; sorteio = time sorteado para o
 * jogador; resorteio = time trocado depois do sorteio (o sorteado não tem no
 * jogo), sorteado entre os últimos banidos.
 */
export type ChoiceKind = "escolha" | "veto" | "sorteio" | "resorteio";
export type ChoicePhase = "escolha" | "banimento" | "sorteio" | "concluida";

export interface ChoiceRow {
  id: number;
  playerId: number;
  kind: string;
  team: string;
}

/** Sem acento e em minúsculas: "Ibis" e "Íbis" são o mesmo time. */
export const foldTeam = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

/**
 * Times livres com a edição em andamento: os da lista do sorteio que ninguém
 * pegou (`free`) e os banidos que não estão com ninguém (`banned`). Quem já
 * saiu num sorteio e não está com ninguém foi trocado por não ter no jogo:
 * não volta.
 */
export function leftoverTeams(
  teamPool: string[],
  taken: string[],
  state: Pick<ChoiceState, "draws" | "redraws" | "redrawPool">,
): { free: string[]; banned: string[] } {
  const drawn = [...state.draws, ...state.redraws].map((r) => r.team);
  const seen = new Set([...taken, ...drawn].map(foldTeam));
  const unseen = (t: string) => {
    if (seen.has(foldTeam(t))) return false;
    seen.add(foldTeam(t));
    return true;
  };
  return { free: teamPool.filter(unseen), banned: state.redrawPool.filter(unseen) };
}

/**
 * Ordem de quem escolhe e bane: a colocação na edição anterior (`previous`,
 * do campeão para baixo). Quem não jogou a anterior ou é estreante vai por
 * último, na ordem de inscrição.
 */
export function turnOrder(
  participants: { playerId: number; seed: number }[],
  previous: number[],
): number[] {
  const place = new Map(previous.map((id, i) => [id, i]));
  return [...participants]
    .sort(
      (a, b) =>
        (place.get(a.playerId) ?? Infinity) - (place.get(b.playerId) ?? Infinity) ||
        a.seed - b.seed,
    )
    .map((p) => p.playerId);
}

export interface ChoiceState {
  phase: ChoicePhase;
  /**
   * De quem é a vez (na escolha e no banimento): o primeiro da ordem que ainda
   * não terminou. Na escolha, cada um cita os seus times seguidos.
   */
  turn: number | null;
  /** Escolhas dos participantes atuais, na ordem em que foram feitas. */
  picks: ChoiceRow[];
  bans: ChoiceRow[];
  /** Times já sorteados, na ordem do sorteio. */
  draws: ChoiceRow[];
  /** Trocas depois do sorteio (time que não tem no jogo), na ordem. */
  redraws: ChoiceRow[];
  /** Time de cada jogador agora: o do último sorteio ou troca dele. */
  teamOf: Map<number, string>;
  /**
   * Banidos que ainda podem ir para uma troca, do último banido para o
   * primeiro (sem os que já foram para alguém).
   */
  redrawPool: string[];
  picksTotal: number;
  bansTotal: number;
  /** Times citados e não banidos, na ordem em que foram citados. */
  remaining: string[];
  /** Dos que sobraram, os que ainda não saíram no sorteio. */
  undrawn: string[];
  /** Quem baniu cada time (pelo nome normalizado). */
  bannedBy: Map<string, number>;
}

/**
 * Sorteios (e trocas de time que não tem no jogo) na ordem em que a TV revela:
 * um por jogador. Com um time para todos, os registros da turma são um só.
 */
export function revealsOf(state: Pick<ChoiceState, "draws" | "redraws">, oneTeam: boolean): ChoiceRow[][] {
  const rows = [...state.draws, ...state.redraws].sort((a, b) => a.id - b.id);
  const out: ChoiceRow[][] = [];
  for (const row of rows) {
    const last = out.at(-1);
    if (oneTeam && last && last[0].kind === row.kind && last[0].team === row.team) last.push(row);
    else out.push([row]);
  }
  return out;
}

/**
 * Em que fase está a escolha, a partir dos participantes (`playerIds`, já na
 * ordem de jogada, ver turnOrder) e do que já foi lançado. Escolhas de quem
 * saiu da edição não contam.
 */
export function choiceState(playerIds: number[], rows: ChoiceRow[]): ChoiceState {
  const inEdition = new Set(playerIds);
  const mine = rows
    .filter((r) => inEdition.has(r.playerId))
    .sort((a, b) => a.id - b.id);
  const picks = mine.filter((r) => r.kind === "escolha");
  const bans = mine.filter((r) => r.kind === "veto");
  const draws = mine.filter((r) => r.kind === "sorteio");
  const redraws = mine.filter((r) => r.kind === "resorteio");
  const teamOf = new Map<number, string>();
  for (const r of [...draws, ...redraws].sort((a, b) => a.id - b.id))
    teamOf.set(r.playerId, r.team);
  // Banido que já foi para alguém, numa troca ou num sorteio refeito depois dela.
  const usedBans = new Set([...draws, ...redraws].map((r) => foldTeam(r.team)));
  const picksTotal = playerIds.length * PICKS_PER_PLAYER;
  const bansTotal = playerIds.length * BANS_PER_PLAYER;
  const bannedBy = new Map(bans.map((b) => [foldTeam(b.team), b.playerId]));
  const remaining = picks
    .filter((p) => !bannedBy.has(foldTeam(p.team)))
    .map((p) => p.team);
  const drawn = new Set(draws.map((d) => foldTeam(d.team)));
  const phase: ChoicePhase =
    playerIds.length === 0 || picks.length < picksTotal
      ? "escolha"
      : bans.length < bansTotal
        ? "banimento"
        : draws.length < playerIds.length
          ? "sorteio"
          : "concluida";
  const count = (list: ChoiceRow[], id: number) =>
    list.filter((r) => r.playerId === id).length;
  const turn =
    phase === "escolha"
      ? (playerIds.find((id) => count(picks, id) < PICKS_PER_PLAYER) ?? null)
      : phase === "banimento"
        ? (playerIds.find((id) => count(bans, id) < BANS_PER_PLAYER) ?? null)
        : null;
  return {
    phase,
    turn,
    picks,
    bans,
    draws,
    redraws,
    teamOf,
    redrawPool: [...bans]
      .reverse()
      .map((b) => b.team)
      .filter((t) => !usedBans.has(foldTeam(t))),
    picksTotal,
    bansTotal,
    remaining,
    undrawn: remaining.filter((t) => !drawn.has(foldTeam(t))),
    bannedBy,
  };
}
