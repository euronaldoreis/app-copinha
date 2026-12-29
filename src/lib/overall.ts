// Classificação geral de uma edição: todos os jogadores numa tabela só.
import { resultRank } from "./labels";
import {
  computeStandings,
  groupStageComplete,
  knockoutExits,
  knockoutRounds,
  type EntryLike,
  type MatchLike,
  type ResultCode,
  type StandingRow,
} from "./tournament";

export interface OverallRow extends StandingRow {
  /** Até onde chegou, ou null enquanto não se sabe (ainda na disputa). */
  stage: string | null;
}

type OverallEntry = EntryLike & { result?: string | null };

/**
 * Até onde chegou cada um com a edição em andamento. Null: ainda joga, ou a
 * fase de grupos (ou a lista da repescagem) não fechou.
 */
function stagesSoFar(entries: OverallEntry[], matches: MatchLike[]) {
  const stages = new Map<number, ResultCode | null>(entries.map((e) => [e.id, null]));
  if (knockoutRounds(matches) === 0 || !groupStageComplete(matches)) return stages;
  const knockout = matches.filter((m) => m.stage !== "grupo");
  const openPlayoff = knockout.some(
    (m) => m.stage === "repescagem" && (m.homeEntryId == null || m.awayEntryId == null),
  );
  const exits = knockoutExits(matches);
  const league = new Set(entries.map((e) => e.groupLabel)).size <= 1;
  for (const e of entries) {
    const mine = knockout.filter((m) => m.homeEntryId === e.id || m.awayEntryId === e.id);
    const playing = mine.some((m) => m.stage === "mata" || m.homeScore == null);
    if (exits.has(e.id)) stages.set(e.id, exits.get(e.id)!);
    else if (!playing && (!openPlayoff || e.withdrawnStage))
      stages.set(e.id, league ? "liga" : "grupos");
  }
  return stages;
}

/**
 * Todos os participantes, do primeiro ao último: primeiro quem ainda está na
 * disputa, depois até onde cada um chegou e, na mesma fase, a campanha em todos
 * os jogos da edição (mesmos critérios da tabela dos grupos). É também a ordem
 * da escolha dos times na edição seguinte.
 */
export function overallStandings(entries: OverallEntry[], matches: MatchLike[]): OverallRow[] {
  const finished = entries.some((e) => e.result);
  const soFar = finished ? null : stagesSoFar(entries, matches);
  const stage = new Map(
    entries.map((e) => [e.id, soFar ? (soFar.get(e.id) ?? null) : (e.result ?? null)]),
  );
  // Sem colocação: na frente durante a edição, no fim depois dela.
  const rank = (id: number) => {
    const code = stage.get(id);
    return code == null && !finished ? -1 : resultRank(code);
  };
  return computeStandings(entries, matches)
    .map((row) => ({ ...row, stage: stage.get(row.entryId) ?? null }))
    // sort é estável: na mesma fase fica a ordem da campanha
    .sort((a, b) => rank(a.entryId) - rank(b.entryId));
}
