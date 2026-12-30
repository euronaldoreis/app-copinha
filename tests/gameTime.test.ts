import { describe, expect, it } from "vitest";
import type { Edition, Entry, Goal, Match, Player } from "@/db/schema";
import {
  boardMinute,
  boardPeriod,
  goalMarks,
  halfTimes,
  hasBoard,
  lastMinute,
  type Board,
} from "@/lib/gameTime";
import { minuteText, timeline, type Segment } from "@/lib/live";
import { timeRecordItems } from "@/lib/recordItems";
import type { AllData } from "@/lib/stats";
import { computeTimeRecords } from "@/lib/timeRecords";

const T0 = Date.parse("2026-12-30T23:00:00Z");
/** Segundos depois do começo. */
const at = (s: number) => T0 + s * 1000;
const iso = (s: number) => new Date(at(s)).toISOString();
const seg = (period: number, start: number, end: number | null): Segment => ({
  period,
  start: iso(start),
  end: end == null ? null : iso(end),
});
/** Partida de 5 minutos sem nenhuma parada: cada tempo tem 2min30. */
const HALF = 150_000;
const board = (segments: Segment[], over = false): Board => ({ segments, half: HALF, over });
const text = (b: Board, s: number, now = s) => minuteText(boardMinute(b, at(s), at(now)));

it("FIFA e Bomba Patch (que é um PES) têm o minuto do placar", () => {
  for (const game of ["FIFA 23", "EA FC 25", "Bomba Patch", "bomba patch 2026", "PES 2021", "Pro Evolution Soccer 6"])
    expect(hasBoard(game)).toBe(true);
  for (const game of ["Copinha", "Rocket League", ""]) expect(hasBoard(game)).toBe(false);
});

describe("minuto do placar", () => {
  it("em 5 minutos, um minuto do placar passa em 3 segundos e pouco", () => {
    const rolling = board([seg(1, 0, null)]);
    expect([0, 3, 4, 75, 149].map((s) => text(rolling, s))).toEqual(["1'", "1'", "2'", "23'", "45'"]);
    // relógio do aparelho atrasado
    expect(text(rolling, -5)).toBe("1'");
  });

  it("em 10 minutos, passa em 7 segundos", () => {
    const final = { segments: [seg(1, 0, null)], half: 300_000, over: false };
    expect([6, 7, 150].map((s) => text(final, s))).toEqual(["1'", "2'", "23'"]);
  });

  it("acréscimos vão até 45+5, e o segundo tempo recomeça do 46", () => {
    const rolling = board([seg(1, 0, null)]);
    expect([150, 155, 190].map((s) => text(rolling, s))).toEqual(["45+1'", "45+2'", "45+5'"]);
    const second = board([seg(1, 0, 150), seg(2, 200, null)]);
    expect([200, 349, 351].map((s) => text(second, s))).toEqual(["46'", "90'", "90+1'"]);
  });

  it("o tempo que acabou acerta os minutos dele e o tamanho do seguinte", () => {
    // o primeiro tempo levou 3 minutos, não 2min30
    const paused = board([seg(1, 0, 180)]);
    expect(text(paused, 90, 200)).toBe("23'");
    expect(text(paused, 179, 200)).toBe("45'");
    // gol marcado já no intervalo
    expect(text(paused, 195, 200)).toBe("45'");
    const second = board([seg(1, 0, 180), seg(2, 240, null)]);
    expect(text(second, 240 + 90)).toBe("68'");
  });

  it("intervalo tocado por engano não estica o relógio", () => {
    const oops = board([seg(1, 0, 10), seg(1, 15, null)]);
    expect(text(oops, 20)).toBe("5'");
    expect(text(board([seg(1, 0, 10)]), 5, 12)).toBe("2'");
  });

  it("prorrogação: dois tempos de 15, no mesmo ritmo", () => {
    const normal = [seg(1, 0, 150), seg(2, 200, 350)];
    const first = board([...normal, seg(3, 400, null)]);
    expect([400, 425, 449, 460].map((s) => text(first, s))).toEqual(["91'", "98'", "105'", "105+4'"]);
    const second = board([...normal, seg(3, 400, 450), seg(4, 460, null)]);
    expect([460, 509].map((s) => text(second, s))).toEqual(["106'", "120'"]);
  });

  it("sem marcar o intervalo, o trecho único vale os 90", () => {
    const rolling = board([seg(1, 0, null)]);
    // passou muito dos 45: o segundo tempo já está rolando
    expect(text(rolling, 210)).toBe("64'");
    expect(text(rolling, 310)).toBe("90+4'");
    const over = board([seg(1, 0, 360)], true);
    expect(text(over, 180, 360)).toBe("46'");
    expect(text(over, 359, 360)).toBe("90'");
    // no intervalo de um primeiro tempo arrastado, ainda são os 45
    expect(text(board([seg(1, 0, 240)]), 120, 250)).toBe("23'");
  });
});

it("o tempo de um minuto escrito à mão", () => {
  const normal = [seg(1, 0, 150), seg(2, 200, 350)];
  expect([1, 45, 46, 90].map((m) => boardPeriod(normal, m))).toEqual([1, 1, 2, 2]);
  const extra = [...normal, seg(3, 400, 450), seg(4, 460, 510)];
  expect([90, 91, 105, 106, 120].map((m) => boardPeriod(extra, m))).toEqual([2, 3, 3, 4, 4]);
  expect([30, 80].map((m) => boardPeriod([seg(1, 0, 360)], m))).toEqual([1, 1]);
  // direto para a prorrogação: o tempo normal inteiro ficou no 2
  expect(boardPeriod([seg(2, 0, 360), seg(3, 400, 450)], 20)).toBe(2);
  expect([30, 80].map((m) => boardPeriod([], m))).toEqual([1, 2]);
  expect([lastMinute(normal, true), lastMinute(extra, true)]).toEqual([90, 120]);
  expect([lastMinute([], false), lastMinute([], true)]).toEqual([90, 120]);
});

describe("gols no app", () => {
  const players = ["Ana", "Beto"].map((name, i) => ({ id: i + 1, name }) as unknown as Player);
  const entries = [1, 2, 3].flatMap((editionId) =>
    players.map((p) => ({ id: editionId * 10 + p.id, editionId, playerId: p.id }) as Entry),
  );
  const editions = [
    { id: 1, number: 1, name: "Copinha #1", game: "Bomba Patch" },
    { id: 2, number: 2, name: "Copinha #2", game: "Outro jogo" },
    { id: 3, number: 3, name: "Copinha #3", game: "FIFA 23" },
  ] as Edition[];
  const match = (editionId: number, extra: Partial<Match> = {}) =>
    ({
      id: editionId, editionId, stage: "grupo", round: 1, walkover: false, homePens: null,
      homeEntryId: editionId * 10 + 1, awayEntryId: editionId * 10 + 2, homeScore: 2, awayScore: 1,
      playedAt: iso(editionId * 1000), startedAt: iso(0), endedAt: iso(460),
      periods: [seg(1, 0, 200), seg(2, 260, 460)], ...extra,
    }) as unknown as Match;
  const data = (matches: Match[]): AllData => ({ players, teams: [], editions, entries, matches });
  let id = 0;
  const goal = (matchId: number, side: string, s: number, minute: number, extra: Partial<Goal> = {}) =>
    ({
      id: ++id, editionId: matchId, matchId, side, minute, period: s >= 260 ? 2 : 1,
      createdAt: iso(s), manual: false, ...extra,
    }) as Goal;
  const list = (matchId: number) => [
    goal(matchId, "home", 100, 2),
    goal(matchId, "away", 199, 4),
    goal(matchId, "home", 360, 6),
  ];

  it("saem no placar; em outro jogo, em tempo real", () => {
    const marks = goalMarks([...list(1), ...list(2)], data([match(1), match(2)]), at(9999));
    expect(marks.get(1)!.map(minuteText)).toEqual(["23'", "45'", "68'"]);
    expect(marks.get(2)!.map(minuteText)).toEqual(["2'", "4'", "6'"]);
  });

  it("no FIFA os minutos são por tempo: a partida leva o dobro da de Bomba Patch", () => {
    const live = (editionId: number) =>
      match(editionId, { homeScore: null, awayScore: null, endedAt: null, periods: [seg(1, 0, null)] });
    const all = data([live(1), live(3)]);
    const halfOf = halfTimes(all);
    // 5 por tempo, mais as paradas
    expect(halfOf(all.matches[1])).toBe(5 * 1.25 * 60_000);
    expect(halfOf({ editionId: 3, stage: "mata", round: 0 })).toBe(10 * 1.25 * 60_000);
    // o mesmo gol, aos 2 minutos de verdade
    const marks = goalMarks([goal(1, "home", 120, 3), goal(3, "home", 120, 3)], all, at(130));
    expect([marks.get(1)!, marks.get(3)!].map(([g]) => minuteText(g))).toEqual(["27'", "15'"]);
  });

  it("minuto escrito à mão fica como foi escrito", () => {
    const rows = [goal(1, "home", 100, 1, { manual: true }), goal(1, "away", 100, 31, { manual: true })];
    expect(goalMarks(rows, data([match(1)]), at(9999)).get(1)!.map((g) => g.minute)).toEqual([1, 31]);
  });

  it("horário corrigido depois não tira os gols do placar", () => {
    // o começo foi atrasado em 150 s: o gol dos 100 s ficou antes dele
    const late = match(1, { startedAt: iso(150), periods: [seg(1, 150, 350), seg(2, 410, 610)], endedAt: iso(610) });
    const [first] = goalMarks([goal(1, "home", 100, 2)], data([late]), at(9999)).get(1)!;
    expect(first.minute).toBe(21); // 1min30 de 3min20
  });

  it("acréscimos ficam na ordem", () => {
    const order = timeline([
      { id: 3, side: "home", minute: 45, added: 2, period: 1 },
      { id: 4, side: "home", minute: 45, period: 1 },
      { id: 5, side: "home", minute: 46, period: 2 },
    ]);
    expect(order.map(minuteText)).toEqual(["45'", "45+2'", "46'"]);
  });

  it("um tempo dura metade da partida combinada, no ritmo do jogo", () => {
    const fresh = data([match(1, { periods: null, endedAt: null }), match(2)]);
    const halfOf = halfTimes(fresh);
    expect(halfOf(fresh.matches[0])).toBe(2.5 * 1.35 * 60_000);
    expect(halfOf(fresh.matches[1])).toBeNull();
    // a final tem 10 minutos
    expect(halfOf({ editionId: 1, stage: "mata", round: 0 })).toBe(5 * 1.35 * 60_000);
  });

  it("recordes: comparam o tempo de verdade e mostram o minuto do placar", () => {
    const rows = [
      goal(1, "home", 20, 1),
      goal(1, "away", 300, 70, { manual: true }),
      goal(2, "home", 30, 1),
      goal(2, "away", 400, 6),
    ];
    const r = computeTimeRecords(data([match(1), match(2)]), rows);
    expect(r.fastestGoal).toMatchObject({ matchId: 1, clock: 20_000, minute: 5, board: true });
    // 70 do placar são uns 5 minutos de verdade, não 70
    expect(r.latestGoal).toMatchObject({ matchId: 2, minute: 6, board: false });
    const [fastest] = timeRecordItems(r);
    expect(fastest.detail).toBe("Aos 5' do placar · Contra Beto · Copinha #1");
    expect(fastest.share).toContain("com 0:20 de jogo (5' no placar)");
  });
});
