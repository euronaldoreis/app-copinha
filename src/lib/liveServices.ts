// Partida ao vivo no banco: começar, marcar gol, desfazer, encerrar e corrigir.
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { editions, goals, matches, type Goal, type Match } from "@/db/schema";
import { fromLocalInput } from "./duration";
import { boardPeriod, hasBoard, lastMinute } from "./gameTime";
import {
  EXTRA_FIRST,
  EXTRA_SECOND,
  SECOND_HALF,
  currentPeriod,
  goalCount,
  isLive,
  isPaused,
  minuteAt,
  periodAt,
  segmentsOf,
  type GoalMark,
  type GoalSide,
  type Segment,
} from "./live";
import { UserError, dropGoals, saveMatchResult, settleStart, syncEdition, type ScoreInput } from "./services";

const MAX_MINUTE = 300;
const MAX_GOALS = 99;

/** Gols já marcados: de uma edição ou, sem ela, de todas. */
export const listGoals = (db: Db, editionId?: number) =>
  db
    .select()
    .from(goals)
    .where(editionId != null ? eq(goals.editionId, editionId) : undefined)
    .orderBy(goals.period, goals.minute, goals.id);

/** Gols por jogo, na ordem em que saíram. */
export function groupGoals(rows: Goal[]): Map<number, GoalMark[]> {
  const map = new Map<number, GoalMark[]>();
  for (const g of rows) {
    const list = map.get(g.matchId) ?? [];
    list.push({ id: g.id, side: g.side as GoalSide, minute: g.minute, period: g.period });
    map.set(g.matchId, list);
  }
  return map;
}

/** Gols de uma edição, por jogo. */
export const goalsByMatch = async (db: Db, editionId: number) =>
  groupGoals(await listGoals(db, editionId));

async function getMatch(tx: Db, matchId: number): Promise<Match> {
  const [match] = await tx.select().from(matches).where(eq(matches.id, matchId));
  if (!match) throw new UserError("Jogo não encontrado.");
  return match;
}

const goalsOf = (tx: Db, matchId: number) =>
  tx.select().from(goals).where(eq(goals.matchId, matchId));

/** Minuto escrito à mão e o tempo em que ele cai: no placar do jogo ou no relógio. */
async function parseMinute(tx: Db, match: Match, value: unknown, current?: number) {
  const [edition] = await tx
    .select({ game: editions.game })
    .from(editions)
    .where(eq(editions.id, match.editionId));
  const segments = segmentsOf(match);
  const board = hasBoard(edition?.game ?? "");
  const max = board ? lastMinute(segments, match.stage !== "grupo") : MAX_MINUTE;
  const minute = Number(String(value ?? "").trim() || NaN);
  if (!Number.isInteger(minute) || minute < 1 || minute > max)
    throw new UserError(`Informe o minuto, de 1 a ${max}.`);
  return {
    minute,
    period: board ? boardPeriod(segments, minute) : periodAt(segments, minute, current),
    manual: true,
  };
}

/** Bola rolando. As apostas de antes do jogo fecham junto e, se estiverem ligadas, abrem as ao vivo. */
export async function startMatch(db: Db, matchId: number) {
  await db.transaction(async (tx) => {
    const match = await getMatch(tx, matchId);
    if (match.homeEntryId == null || match.awayEntryId == null)
      throw new UserError("Este confronto ainda não está definido.");
    if (match.homeScore != null) throw new UserError("Esse jogo já tem placar.");
    if (match.startedAt) return; // toque repetido
    const [edition] = await tx
      .select({ status: editions.status })
      .from(editions)
      .where(eq(editions.id, match.editionId));
    if (edition?.status !== "andamento") throw new UserError("Esta edição não está em andamento.");
    await settleStart(tx, match.editionId);
    const start = new Date().toISOString();
    await tx
      .update(matches)
      .set({ startedAt: start, endedAt: null, periods: [{ period: 1, start, end: null }] })
      .where(eq(matches.id, matchId));
  });
}

const savePeriods = (tx: Db, matchId: number, periods: Segment[]) =>
  tx.update(matches).set({ periods }).where(eq(matches.id, matchId));

/** Prorrogação só existe no mata-mata que terminou empatado. */
async function checkExtraTime(tx: Db, match: Match) {
  if (match.stage === "grupo") throw new UserError("Só o mata-mata tem prorrogação.");
  const count = goalCount((await goalsOf(tx, match.id)) as GoalMark[]);
  if (count.home !== count.away)
    throw new UserError("O jogo não está empatado: encerre a partida.");
}

/**
 * Bola parada: o intervalo entre os dois tempos ou, com `extraTime`, a pausa
 * depois do tempo normal, antes da prorrogação.
 */
export async function pauseMatch(db: Db, matchId: number, extraTime = false) {
  await db.transaction(async (tx) => {
    const match = await getMatch(tx, matchId);
    if (!isLive(match)) throw new UserError("Essa partida não está em andamento.");
    const segments = segmentsOf(match);
    const last = segments.at(-1)!;
    // Toque repetido. No intervalo ainda dá para decidir ir direto à prorrogação.
    if (last.end && !(extraTime && last.period < SECOND_HALF)) return;
    if (extraTime) {
      if (last.period > SECOND_HALF) throw new UserError("A prorrogação já começou.");
      await checkExtraTime(tx, match);
    } else if (last.period === SECOND_HALF || last.period === EXTRA_SECOND)
      throw new UserError("Depois do segundo tempo não tem intervalo: encerre a partida.");
    // sem intervalo marcado, o que já rolou passa a ser o tempo normal inteiro
    if (extraTime && last.period < SECOND_HALF)
      await tx.update(goals).set({ period: SECOND_HALF }).where(eq(goals.matchId, matchId));
    await savePeriods(tx, matchId, [
      ...segments.slice(0, -1),
      {
        ...last,
        // quem não marcou o intervalo também pode ir direto para a prorrogação
        period: extraTime ? SECOND_HALF : last.period,
        end: last.end ?? new Date().toISOString(),
      },
    ]);
  });
}

/** Volta do intervalo para o tempo seguinte ou, com `same`, para o mesmo (parou por engano). */
export async function resumeMatch(db: Db, matchId: number, same = false) {
  await db.transaction(async (tx) => {
    const match = await getMatch(tx, matchId);
    if (!isLive(match)) throw new UserError("Essa partida não está em andamento.");
    const segments = segmentsOf(match);
    if (!isPaused(segments)) return; // toque repetido
    const period = currentPeriod(segments) + (same ? 0 : 1);
    if (period > EXTRA_SECOND) throw new UserError("A prorrogação já acabou: encerre a partida.");
    if (period === EXTRA_FIRST && !same) await checkExtraTime(tx, match);
    await savePeriods(tx, matchId, [
      ...segments,
      { period, start: new Date().toISOString(), end: null },
    ]);
  });
}

/** Começou por engano: o jogo volta para a fila, sem gols nem apostas ao vivo. */
export async function cancelStart(db: Db, matchId: number) {
  await db.transaction(async (tx) => {
    const match = await getMatch(tx, matchId);
    if (!isLive(match)) throw new UserError("Essa partida não está em andamento.");
    await dropGoals(tx, matchId);
    await tx
      .update(matches)
      .set({ startedAt: null, endedAt: null, periods: null })
      .where(eq(matches.id, matchId));
  });
}

/**
 * Gol. Durante a partida, o minuto sai do relógio (no intervalo, vale o último
 * minuto jogado). Depois de encerrada, só completa o minuto de um gol que já
 * está no placar.
 */
export async function addGoal(db: Db, matchId: number, side: unknown, minute?: unknown) {
  if (side !== "home" && side !== "away") throw new UserError("Escolha de quem foi o gol.");
  await db.transaction(async (tx) => {
    const match = await getMatch(tx, matchId);
    const count = goalCount((await goalsOf(tx, matchId)) as GoalMark[]);
    const segments = segmentsOf(match);
    const now = Date.now();
    let at: { minute: number; period: number; manual?: boolean };
    if (isLive(match)) {
      if (count[side] >= MAX_GOALS) throw new UserError("Gols demais para uma partida só.");
      at = { minute: minuteAt(segments, now), period: currentPeriod(segments) };
    } else if (match.homeScore != null && !match.walkover) {
      const score = side === "home" ? match.homeScore : match.awayScore!;
      if (count[side] >= score)
        throw new UserError("Todos os gols do placar já têm minuto. Para mudar o placar, edite-o.");
      at = await parseMinute(tx, match, minute);
    } else throw new UserError("Comece a partida antes de marcar os gols.");
    await tx.insert(goals).values({
      editionId: match.editionId,
      matchId,
      side,
      ...at,
      // o instante exato, de onde saem os segundos dos recordes de tempo
      createdAt: new Date(now).toISOString(),
    });
  });
}

/** Desfaz o último gol marcado, com a bola rolando. */
export async function undoGoal(db: Db, matchId: number) {
  await db.transaction(async (tx) => {
    if (!isLive(await getMatch(tx, matchId)))
      throw new UserError("Essa partida não está em andamento.");
    const [last] = await tx
      .select()
      .from(goals)
      .where(eq(goals.matchId, matchId))
      .orderBy(desc(goals.id))
      .limit(1);
    if (!last) throw new UserError("Ainda não saiu nenhum gol.");
    await tx.delete(goals).where(eq(goals.id, last.id));
  });
}

/** Tira um gol da linha do tempo. Só muda o placar se a bola estiver rolando. */
export async function removeGoal(db: Db, goalId: number) {
  const gone = await db.delete(goals).where(eq(goals.id, goalId)).returning({ id: goals.id });
  if (gone.length === 0) throw new UserError("Gol não encontrado.");
}

export async function setGoalMinute(db: Db, goalId: number, minute: unknown) {
  const [goal] = await db.select().from(goals).where(eq(goals.id, goalId));
  if (!goal) throw new UserError("Gol não encontrado.");
  const at = await parseMinute(db, await getMatch(db, goal.matchId), minute, goal.period);
  await db.update(goals).set(at).where(eq(goals.id, goalId));
}

/** Apito final: a contagem dos gols vira o placar do jogo. */
export async function endMatch(
  db: Db,
  matchId: number,
  pens: Pick<ScoreInput, "homePens" | "awayPens"> = {},
) {
  if (!isLive(await getMatch(db, matchId)))
    throw new UserError("Essa partida não está em andamento.");
  const count = goalCount((await goalsOf(db, matchId)) as GoalMark[]);
  await saveMatchResult(db, matchId, { homeScore: count.home, awayScore: count.away, ...pens });
}

/** Encerrou cedo demais: volta a rolar no mesmo tempo, com os gols e o relógio de onde parou. */
export async function reopenMatch(db: Db, matchId: number) {
  await db.transaction(async (tx) => {
    const match = await getMatch(tx, matchId);
    if (match.homeScore == null || !match.startedAt || match.walkover)
      throw new UserError("Só dá para reabrir uma partida acompanhada ao vivo.");
    const segments = segmentsOf(match);
    const count = goalCount((await goalsOf(tx, matchId)) as GoalMark[]);
    if (count.home !== match.homeScore || count.away !== match.awayScore)
      throw new UserError(
        "O placar tem gols sem minuto. Complete os minutos ou corrija o placar antes de reabrir.",
      );
    await tx
      .update(matches)
      .set({
        homeScore: null,
        awayScore: null,
        homePens: null,
        awayPens: null,
        playedAt: null,
        endedAt: null,
        periods: [
          ...segments,
          { period: currentPeriod(segments), start: new Date().toISOString(), end: null },
        ],
      })
      .where(eq(matches.id, matchId));
    await syncEdition(tx, match.editionId);
  });
}

/** Corrige começo e fim, no horário de Manaus. Os dois vazios apagam. */
export async function setMatchTimes(db: Db, matchId: number, start: string, end: string) {
  const match = await getMatch(db, matchId);
  if (match.homeScore == null || match.walkover)
    throw new UserError("Os horários só podem ser corrigidos depois do fim da partida.");
  if (!start && !end) {
    await db
      .update(matches)
      .set({ startedAt: null, endedAt: null, periods: null })
      .where(eq(matches.id, matchId));
    return;
  }
  const startedAt = fromLocalInput(start);
  const endedAt = fromLocalInput(end);
  if (!startedAt || !endedAt) throw new UserError("Informe o começo e o término.");
  if (Date.parse(endedAt) < Date.parse(startedAt))
    throw new UserError("O término não pode ser antes do começo.");
  if (Date.parse(endedAt) - Date.parse(startedAt) > MAX_MINUTE * 60_000)
    throw new UserError(`Uma partida não pode durar mais de ${MAX_MINUTE / 60} horas.`);
  // Com intervalo marcado, só as pontas mudam, e elas têm que caber nos trechos.
  const periods =
    match.periods?.map((s, i, all) => ({
      ...s,
      start: i === 0 ? startedAt : s.start,
      end: i === all.length - 1 ? endedAt : s.end,
    })) ?? null;
  if (periods?.some((s) => Date.parse(s.end ?? endedAt) < Date.parse(s.start)))
    throw new UserError("Esses horários não batem com o intervalo marcado na partida.");
  await db.update(matches).set({ startedAt, endedAt, periods }).where(eq(matches.id, matchId));
}
