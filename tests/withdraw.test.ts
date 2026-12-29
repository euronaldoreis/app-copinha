import { rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { computeElo } from "@/lib/elo";
import {
  addLateEntry,
  clearMatchResult,
  createEdition,
  createPlayer,
  editionView,
  loadAll,
  regenerateMatches,
  resetEdition,
  saveMatchResult,
  setKnockoutPhases,
  setKnockoutSlots,
  startEdition,
  undoWithdrawal,
  withdrawEntries,
  withdrawEntry,
} from "@/lib/services";
import { computeRanking } from "@/lib/stats";
import {
  advancingEntries,
  computeStandings,
  planMatches,
  planWithdrawals,
  resolveKnockout,
  computeResults,
  pastWalkovers,
  playOrder,
  standingsByGroup,
  vacancies,
  withdrawalPlan,
  type EntryLike,
  type FormatConfig,
  type MatchLike,
} from "@/lib/tournament";

const dir = mkdtempSync(join(tmpdir(), "copinha-saida-"));
const db = createDb(`file:${join(dir, "t.db")}`);
const ids: number[] = [];
let number = 0;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (const n of ["Ana", "Bia", "Caio", "Davi", "Edu", "Fabi", "Gil", "Hugo"])
    ids.push((await createPlayer(db, n)).id);
});
afterAll(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const view = async (id: number) => editionView(await loadAll(db), id)!;

async function edition(config: Partial<FormatConfig>, players = 8) {
  const ed = await createEdition(db, {
    name: `Copinha ${++number}`,
    number,
    game: "Bomba Patch",
    playedOn: "2026-12-25",
    useTeams: false,
    config: {
      format: "grupos",
      groupsCount: 2,
      legs: 1,
      pairing: "interno",
      crossGames: 0,
      qualifiers: 4,
      thirdPlace: false,
      ...config,
    },
    playerIds: ids.slice(0, players),
  });
  await startEdition(db, ed.id);
  return ed.id;
}

/** Joga os jogos prontos da fase (ou `limit` deles): vence sempre o menor id de participante. */
async function play(id: number, stage?: string, limit = Infinity) {
  for (let n = 0; n < limit; n++) {
    const next = (await view(id)).matches.find(
      (m) =>
        m.homeScore == null &&
        m.homeEntryId != null &&
        m.awayEntryId != null &&
        (!stage || m.stage === stage),
    );
    if (!next) return;
    const home = next.homeEntryId! < next.awayEntryId!;
    await saveMatchResult(db, next.id, { homeScore: home ? 2 : 1, awayScore: home ? 1 : 2 });
  }
}
const has = (m: { homeEntryId: number | null; awayEntryId: number | null }, id: number) =>
  m.homeEntryId === id || m.awayEntryId === id;
const table = async (id: number, label: string) => {
  const v = await view(id);
  return standingsByGroup(v.entries, v.matches).find((t) => t.label === label)!.rows;
};
const knockoutOf = async (id: number) =>
  (await view(id)).matches.filter((m) => m.stage !== "grupo");

describe("saída de jogador na fase de grupos", () => {
  it("mantém os placares, dá W.O. no que falta e passa a vaga ao próximo", async () => {
    const id = await edition({});
    await play(id, "grupo", 4);
    // Sai quem está liderando o grupo A.
    const leader = (await table(id, "A"))[0].entryId;
    const before = (await view(id)).matches.filter((m) => has(m, leader));
    const done = before.filter((m) => m.homeScore != null);
    expect(done.length).toBeGreaterThan(0);
    expect(done.length).toBeLessThan(before.length);

    await withdrawEntry(db, leader);
    const mine = (await view(id)).matches.filter((m) => has(m, leader) && m.stage === "grupo");
    for (const m of mine) {
      const old = done.find((d) => d.id === m.id);
      if (old) {
        expect([m.homeScore, m.awayScore, m.walkover]).toEqual([old.homeScore, old.awayScore, false]);
      } else {
        expect(m.walkover).toBe(true);
        expect([m.homeScore, m.awayScore]).toEqual(m.homeEntryId === leader ? [0, 1] : [1, 0]);
      }
    }
    // Fim da tabela, mesmo com mais pontos.
    expect((await table(id, "A")).at(-1)!.entryId).toBe(leader);

    await play(id, "grupo");
    const rows = await table(id, "A");
    const ko = await knockoutOf(id);
    expect(ko.some((m) => has(m, leader))).toBe(false);
    // Os dois primeiros que ficaram ocupam as duas vagas do grupo.
    for (const r of rows.slice(0, 2)) expect(ko.some((m) => has(m, r.entryId))).toBe(true);
    await play(id);
    const end = await view(id);
    expect(end.edition.status).toBe("encerrada");
    expect(end.entries.find((e) => e.id === leader)!.result).toBe("grupos");
  });

  it("o último jogo em W.O. já encerra a fase e monta o mata-mata", async () => {
    const id = await edition({});
    const last = (await view(id)).matches.filter((m) => m.stage === "grupo").length - 1;
    await play(id, "grupo", last);
    const open = (await view(id)).matches.find((m) => m.stage === "grupo" && m.homeScore == null)!;
    await withdrawEntry(db, open.homeEntryId!);
    const first = (await knockoutOf(id)).filter((m) => m.round === 1);
    expect(first.every((m) => m.homeEntryId != null && m.awayEntryId != null)).toBe(true);
    expect(first.some((m) => has(m, open.homeEntryId!))).toBe(false);
  });

  it("desfazer devolve os jogos por jogar", async () => {
    const id = await edition({});
    await play(id, "grupo", 3);
    const snap = async () =>
      (await view(id)).matches.map((m) => [m.id, m.homeEntryId, m.awayEntryId, m.homeScore, m.walkover]);
    const before = await snap();
    const entry = (await view(id)).entries[0].id;
    await withdrawEntry(db, entry);
    expect(await snap()).not.toEqual(before);
    await expect(withdrawEntry(db, entry)).rejects.toThrow(/já saiu/);
    await undoWithdrawal(db, entry);
    expect(await snap()).toEqual(before);
    await expect(undoWithdrawal(db, entry)).rejects.toThrow(/não saiu/);
  });

  it("nos pontos corridos, quem saiu fica fora do pódio", async () => {
    const id = await edition({ format: "liga", groupsCount: 0, qualifiers: 0 }, 3);
    const entries = (await view(id)).entries.map((e) => e.id);
    await withdrawEntry(db, entries[0]);
    await play(id);
    const end = await view(id);
    expect(end.edition.status).toBe("encerrada");
    expect(end.entries.find((e) => e.id === entries[0])!.result).toBe("liga");
    expect(end.entries.map((e) => e.result).sort()).toEqual(["campeao", "liga", "vice"]);
  });

  it("W.O. não conta na força nem nas estatísticas, e não aceita placar", async () => {
    const id = await edition({});
    const entry = (await view(id)).entries[0];
    const stats = async () => computeRanking(await loadAll(db)).map((r) => [r.player.id, r.played, r.wins, r.gf, r.ga]);
    const elo = async () => computeElo(await loadAll(db)).rating(entry.playerId);
    const [s0, e0] = [await stats(), await elo()];
    await withdrawEntry(db, entry.id);
    expect(await stats()).toEqual(s0);
    expect(await elo()).toEqual(e0);
    const wo = (await view(id)).matches.find((m) => m.walkover)!;
    await expect(saveMatchResult(db, wo.id, { homeScore: 1, awayScore: 0 })).rejects.toThrow(/W\.O\./);
    await expect(clearMatchResult(db, wo.id)).rejects.toThrow(/W\.O\./);
  });
});

describe("saída de jogador já classificado", () => {
  it("o próximo da classificação entra na vaga e os outros confrontos não mudam", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const rows = await table(id, "A");
    const [first, , third] = rows.map((r) => r.entryId);
    const before = (await knockoutOf(id)).filter((m) => m.round === 1);
    const slot = before.find((m) => has(m, first))!;
    const v = await view(id);
    const plan = withdrawalPlan(v.entries, v.matches, first);
    expect(plan).toMatchObject({ problem: null, stage: "mata", substituteId: third });

    await withdrawEntry(db, first, { substitute: true });
    const after = (await knockoutOf(id)).filter((m) => m.round === 1);
    const swap = (x: number | null) => (x === first ? third : x);
    expect(after.map((m) => [m.id, m.homeEntryId, m.awayEntryId])).toEqual(
      before.map((m) => [m.id, swap(m.homeEntryId), swap(m.awayEntryId)]),
    );
    expect(after.every((m) => m.homeScore == null)).toBe(true);
    // A tabela dos grupos continua como terminou.
    expect((await table(id, "A")).map((r) => r.entryId)).toEqual(rows.map((r) => r.entryId));

    // Não volta pela edição manual da chave.
    await expect(
      setKnockoutSlots(db, id, [{ matchId: slot.id, side: "home", entryId: first }]),
    ).rejects.toThrow(/saiu da competição/);

    // Antes de alguém jogar, dá para desfazer...
    await undoWithdrawal(db, first);
    expect((await knockoutOf(id)).find((m) => m.id === slot.id)).toMatchObject({
      homeEntryId: slot.homeEntryId,
      awayEntryId: slot.awayEntryId,
    });
    // ...depois do jogo do substituto, não.
    await withdrawEntry(db, first, { substitute: true });
    await play(id, "mata", 2);
    await expect(undoWithdrawal(db, first)).rejects.toThrow(/apagaria o placar/);
    await play(id);
    expect((await view(id)).edition.status).toBe("encerrada");
  });

  it("sem substituto, o adversário avança por W.O.", async () => {
    const id = await edition({ thirdPlace: true });
    await play(id, "grupo");
    const first = (await table(id, "A"))[0].entryId;
    const slot = (await knockoutOf(id)).find((m) => has(m, first))!;
    const rival = slot.homeEntryId === first ? slot.awayEntryId! : slot.homeEntryId!;
    await withdrawEntry(db, first);
    const ko = await knockoutOf(id);
    expect(ko.find((m) => m.id === slot.id)).toMatchObject({ walkover: true });
    expect(ko.find((m) => m.stage === "mata" && m.round === 2 && has(m, rival))).toBeTruthy();
    await play(id);
    // A disputa de 3º lugar dele também é W.O.
    const end = await view(id);
    expect(end.matches.find((m) => m.stage === "terceiro")).toMatchObject({ walkover: true });
    expect(end.edition.status).toBe("encerrada");
    expect(end.entries.find((e) => e.id === first)!.result).toBe("quarto");
  });

  it("no meio do mata-mata só cabe W.O.; na final, o outro é campeão", async () => {
    const id = await edition({});
    await play(id, "grupo");
    await play(id, "mata", 2);
    const final = (await knockoutOf(id)).find((m) => m.round === 2)!;
    const gone = final.homeEntryId!;
    await expect(withdrawEntry(db, gone, { substitute: true })).rejects.toThrow(/W\.O\./);
    await withdrawEntry(db, gone);
    let v = await view(id);
    expect(v.edition.status).toBe("encerrada");
    expect(v.entries.find((e) => e.id === final.awayEntryId)!.result).toBe("campeao");
    // Saída lançada por engano: a final volta a ficar em aberto.
    await undoWithdrawal(db, gone);
    v = await view(id);
    expect(v.edition.status).toBe("andamento");
    expect(v.entries.every((e) => e.result == null)).toBe(true);
  });

  it("o substituto também pode sair; as saídas se desfazem na ordem inversa", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const [first, , third, fourth] = (await table(id, "A")).map((r) => r.entryId);
    await withdrawEntry(db, first, { substitute: true });
    await withdrawEntry(db, third, { substitute: true });
    expect((await knockoutOf(id)).some((m) => has(m, fourth))).toBe(true);
    await expect(undoWithdrawal(db, first)).rejects.toThrow(/Desfaça primeiro/);
    await undoWithdrawal(db, third);
    await undoWithdrawal(db, first);
    expect((await knockoutOf(id)).some((m) => has(m, first))).toBe(true);
  });

  it("na tabela, avança quem ficou com a vaga, mesmo se ela mudou de mãos duas vezes", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const [first, second, third, fourth] = (await table(id, "A")).map((r) => r.entryId);
    const inA = async () => {
      const v = await view(id);
      const tables = standingsByGroup(v.entries, v.matches).filter((t) => t.label === "A");
      const swaps = [...vacancies(v.entries)].map(([into, out]) => [out.id, into]);
      return { up: [...advancingEntries(tables, v.entries, 2)].sort(), swaps };
    };
    expect(await inA()).toEqual({ up: [first, second].sort(), swaps: [] });
    await withdrawEntry(db, first, { substitute: true });
    expect(await inA()).toEqual({ up: [second, third].sort(), swaps: [[first, third]] });
    await withdrawEntry(db, third, { substitute: true });
    const { up, swaps } = await inA();
    expect(up).toEqual([second, fourth].sort());
    expect(swaps).toHaveLength(2);
    // Sem substituto, a vaga continua sendo de quem se classificou.
    await withdrawEntry(db, second);
    expect((await inA()).up).toEqual([second, fourth].sort());
  });

  it("quem já foi eliminado não tem do que sair", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const last = (await table(id, "A")).at(-1)!.entryId;
    await expect(withdrawEntry(db, last)).rejects.toThrow(/já foi eliminado/);
  });

  it("no mata-mata puro é W.O.", async () => {
    const id = await edition({ format: "mata", groupsCount: 0, qualifiers: 0 }, 4);
    const m = (await view(id)).matches[0];
    await withdrawEntry(db, m.homeEntryId!);
    expect((await view(id)).matches.find((x) => x.id === m.id)).toMatchObject({ homeScore: 0, awayScore: 1, walkover: true });
  });

  it("refazer fases ou rodadas deixa quem saiu fora das vagas; desfazer a tabela limpa tudo", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const first = (await table(id, "A"))[0].entryId;
    await withdrawEntry(db, first);
    await setKnockoutPhases(db, id, { qualifiers: 2, thirdPlace: false });
    expect((await knockoutOf(id)).some((m) => has(m, first))).toBe(false);
    await regenerateMatches(db, id);
    const v = await view(id);
    expect(v.matches.filter((m) => has(m, first)).every((m) => m.walkover)).toBe(true);
    await resetEdition(db, id);
    expect((await view(id)).entries.every((e) => e.withdrawnStage == null)).toBe(true);
    // Fora do andamento não se registra saída.
    await expect(withdrawEntry(db, first)).rejects.toThrow(/em andamento/);
  });

  it("quem entra depois ganha por W.O. de quem já saiu", async () => {
    const id = await edition({}, 7);
    const gone = (await view(id)).entries.find((e) => e.groupLabel === "B")!.id;
    await withdrawEntry(db, gone);
    await addLateEntry(db, id, { playerId: ids[7], groupLabel: "B" });
    const v = await view(id);
    const newId = v.entries.find((e) => e.playerId === ids[7])!.id;
    expect(v.matches.find((m) => has(m, newId) && has(m, gone))).toMatchObject({ walkover: true });
  });
});

describe("vários jogadores saem de uma vez", () => {
  it("na fase de grupos: W.O. nos jogos que faltam, 0 a 0 entre eles e fim da tabela", async () => {
    const id = await edition({});
    await play(id, "grupo", 2);
    const [a, b] = (await view(id)).entries.filter((e) => e.groupLabel === "A").map((e) => e.id);
    const c = (await view(id)).entries.find((e) => e.groupLabel === "B")!.id;
    const open = (await view(id)).matches.filter((m) => m.stage === "grupo" && m.homeScore == null);
    await withdrawEntries(db, id, [{ entryId: a }, { entryId: b }, { entryId: c }]);
    const v = await view(id);
    const gone = [a, b, c];
    for (const m of open.map((o) => v.matches.find((x) => x.id === o.id)!)) {
      const home = gone.includes(m.homeEntryId!);
      const away = gone.includes(m.awayEntryId!);
      expect(m.walkover).toBe(home || away);
      if (home && away) expect([m.homeScore, m.awayScore]).toEqual([0, 0]);
      else if (home || away) expect([m.homeScore, m.awayScore]).toEqual(home ? [0, 1] : [1, 0]);
    }
    expect((await table(id, "A")).slice(-2).map((r) => r.entryId).sort()).toEqual([a, b].sort());
    await play(id);
    const end = await view(id);
    expect(end.edition.status).toBe("encerrada");
    expect((await knockoutOf(id)).some((m) => gone.some((x) => has(m, x)))).toBe(false);
  });

  it("todos saem na mesma fase, mesmo se os W.O. encerram os grupos", async () => {
    const id = await edition({});
    const all = (await view(id)).matches.filter((m) => m.stage === "grupo").length;
    await play(id, "grupo", all - 2);
    const open = (await view(id)).matches.filter((m) => m.stage === "grupo" && m.homeScore == null);
    const gone = [...new Set(open.map((m) => m.homeEntryId!))];
    expect(gone).toHaveLength(2);
    await withdrawEntries(db, id, gone.map((entryId) => ({ entryId })));
    const v = await view(id);
    for (const x of gone) expect(v.entries.find((e) => e.id === x)!.withdrawnStage).toBe("grupo");
    const first = (await knockoutOf(id)).filter((m) => m.round === 1);
    expect(first.every((m) => m.homeEntryId != null && m.awayEntryId != null && !m.walkover)).toBe(true);
    expect(first.some((m) => gone.some((x) => has(m, x)))).toBe(false);
    // Desfazer uma das saídas não mexe na outra.
    await undoWithdrawal(db, gone[0]);
    const after = await view(id);
    expect(after.entries.filter((e) => e.withdrawnStage).map((e) => e.id)).toEqual([gone[1]]);
  });

  it("classificados do mesmo grupo: o 3º e o 4º entram, na ordem da tabela", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const [first, second, third, fourth] = (await table(id, "A")).map((r) => r.entryId);
    const before = (await knockoutOf(id)).filter((m) => m.round === 1);
    await withdrawEntries(db, id, [
      { entryId: second, substitute: true },
      { entryId: first, substitute: true },
    ]);
    const swap = (x: number | null) => (x === first ? third : x === second ? fourth : x);
    expect(
      (await knockoutOf(id)).filter((m) => m.round === 1).map((m) => [m.homeEntryId, m.awayEntryId]),
    ).toEqual(before.map((m) => [swap(m.homeEntryId), swap(m.awayEntryId)]));
    // Cada saída se desfaz sozinha, em qualquer ordem.
    await undoWithdrawal(db, first);
    await undoWithdrawal(db, second);
    expect(
      (await knockoutOf(id)).filter((m) => m.round === 1).map((m) => [m.homeEntryId, m.awayEntryId]),
    ).toEqual(before.map((m) => [m.homeEntryId, m.awayEntryId]));
  });

  it("um passa a vaga e o outro dá W.O.: quem entrou já avança", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const m = (await knockoutOf(id)).find((x) => x.round === 1)!;
    const [out, wo] = [m.homeEntryId!, m.awayEntryId!];
    const v = await view(id);
    const picks = [{ entryId: out, substitute: true }, { entryId: wo }];
    const { steps } = planWithdrawals(v.entries, v.matches, picks);
    const enters = steps.find((s) => s.entryId === out)!.replacedBy!;
    expect(steps.find((s) => s.entryId === wo)!.opponentId).toBe(enters);
    await withdrawEntries(db, id, picks);
    const ko = await knockoutOf(id);
    expect(ko.find((x) => x.id === m.id)).toMatchObject({ walkover: true });
    expect(ko.some((x) => x.round === 2 && has(x, enters))).toBe(true);
  });

  it("os dois de um confronto saem: quem vem da outra semifinal é campeão", async () => {
    const id = await edition({});
    await play(id, "grupo");
    const [semi] = (await knockoutOf(id)).filter((m) => m.round === 1);
    await withdrawEntries(db, id, [{ entryId: semi.homeEntryId! }, { entryId: semi.awayEntryId! }]);
    await play(id);
    const end = await view(id);
    expect(end.edition.status).toBe("encerrada");
    const champion = end.entries.find((e) => e.result === "campeao")!;
    expect(champion.withdrawnStage).toBeNull();
  });

  it("não deixa a copinha sem campeão, nem registra pela metade", async () => {
    const id = await edition({});
    const everyone = (await view(id)).entries.map((e) => ({ entryId: e.id }));
    await expect(withdrawEntries(db, id, everyone)).rejects.toThrow(/sem campeão/);
    await play(id, "grupo");
    await play(id, "mata", 2);
    const final = (await knockoutOf(id)).find((m) => m.round === 2)!;
    const before = await view(id);
    const one = (entryId: number) => planWithdrawals(before.entries, before.matches, [{ entryId }]);
    expect(one(final.homeEntryId!)).toMatchObject({ problem: null, championId: final.awayEntryId });
    await expect(
      withdrawEntries(db, id, [{ entryId: final.homeEntryId! }, { entryId: final.awayEntryId! }]),
    ).rejects.toThrow(/sem campeão/);
    const loser = before.entries.find((e) => !has(final, e.id))!.id;
    await expect(
      withdrawEntries(db, id, [{ entryId: final.homeEntryId! }, { entryId: loser }]),
    ).rejects.toThrow(/já foi eliminado/);
    await expect(withdrawEntries(db, id, [])).rejects.toThrow(/Escolha quem saiu/);
    await expect(withdrawEntries(db, id, [{ entryId: 99999 }])).rejects.toThrow(/não encontrado/);
    expect(await view(id)).toEqual(before);
  });
});

describe("saída registrada com a edição encerrada", () => {
  /** Como na Copinha 18: o 2º do grupo desistiu, os de trás subiram e o 5º entrou. */
  async function shifted() {
    const id = await edition({ groupsCount: 1, format: "liga" });
    await play(id, "grupo");
    const rows = (await table(id, "A")).map((r) => r.entryId);
    const [first, quitter, third, fourth, fifth] = rows;
    const sf = (await knockoutOf(id)).filter((m) => m.stage === "mata" && m.round === 1);
    const up = new Map([[quitter, third], [third, fourth], [fourth, fifth], [first, first]]);
    await setKnockoutSlots(
      db,
      id,
      sf.flatMap((m) => [
        { matchId: m.id, side: "home" as const, entryId: up.get(m.homeEntryId!)! },
        { matchId: m.id, side: "away" as const, entryId: up.get(m.awayEntryId!)! },
      ]),
    );
    await play(id);
    return { id, quitter, fifth, others: rows.filter((r) => r !== quitter) };
  }

  it("só marca a desistência: jogos, placares, colocações e horários ficam iguais", async () => {
    const { id, quitter, fifth, others } = await shifted();
    const before = await view(id);
    expect(before.edition.status).toBe("encerrada");
    // Só quem ficou de fora tendo a vaga pode ser marcado.
    for (const other of others) await expect(withdrawEntry(db, other)).rejects.toThrow(/encerrada/);

    await withdrawEntry(db, quitter);
    const after = await view(id);
    expect(after.matches).toEqual(before.matches);
    expect(after.edition).toEqual(before.edition);
    expect(after.entries.map((e) => [e.id, e.result])).toEqual(before.entries.map((e) => [e.id, e.result]));
    expect(after.entries.find((e) => e.id === quitter)).toMatchObject({
      withdrawnStage: "mata",
      replacedBy: fifth,
    });
    await expect(withdrawEntry(db, quitter)).rejects.toThrow(/encerrada/);

    // Marcado por engano: volta exatamente ao que era.
    await undoWithdrawal(db, quitter);
    expect(await view(id)).toEqual(before);
  });

  it("marca dois desistentes de uma vez, cada um com quem entrou", async () => {
    const id = await edition({ groupsCount: 1, format: "liga" });
    await play(id, "grupo");
    const [, second, third, , fifth, sixth] = (await table(id, "A")).map((r) => r.entryId);
    const sf = (await knockoutOf(id)).filter((m) => m.stage === "mata" && m.round === 1);
    const swap = (x: number | null) => (x === second ? fifth : x === third ? sixth : x!);
    await setKnockoutSlots(
      db,
      id,
      sf.flatMap((m) => [
        { matchId: m.id, side: "home" as const, entryId: swap(m.homeEntryId) },
        { matchId: m.id, side: "away" as const, entryId: swap(m.awayEntryId) },
      ]),
    );
    await play(id);
    const before = await view(id);
    await withdrawEntries(db, id, [{ entryId: third }, { entryId: second }]);
    const after = await view(id);
    expect(after.matches).toEqual(before.matches);
    expect(after.entries.find((e) => e.id === second)!.replacedBy).toBe(fifth);
    expect(after.entries.find((e) => e.id === third)!.replacedBy).toBe(sixth);
  });

  it("depois de encerrar, desfazer um W.O. ainda reabre o jogo", async () => {
    const id = await edition({});
    await play(id, "grupo");
    await play(id, "mata", 2);
    const final = (await knockoutOf(id)).find((m) => m.round === 2)!;
    await withdrawEntry(db, final.homeEntryId!);
    expect((await view(id)).edition.status).toBe("encerrada");
    await undoWithdrawal(db, final.homeEntryId!);
    expect((await view(id)).edition.status).toBe("andamento");
  });
});

describe("saída nos grupos registrada com a edição encerrada", () => {
  /**
   * Como o Taka na Copinha 18: não fez o fim da fase de grupos e o adversário
   * levou por 1 a 0, lançado como placar comum. Sai quem perde todas.
   */
  async function finished(missed: number, config: Partial<FormatConfig> = {}, players = 8) {
    const id = await edition({ pairing: "cruzado", ...config }, players);
    const quitter = Math.max(...(await view(id)).entries.map((e) => e.id));
    const mine = playOrder("grupos", (await view(id)).matches)
      .map((p) => p.match)
      .filter((m) => m.stage === "grupo" && has(m, quitter));
    const lost = mine.slice(mine.length - missed).reverse();
    for (const m of lost) {
      const home = m.homeEntryId === quitter;
      await saveMatchResult(db, m.id, { homeScore: home ? 0 : 1, awayScore: home ? 1 : 0 });
    }
    await play(id);
    const v = await view(id);
    expect(v.edition.status).toBe("encerrada");
    return { id, quitter, lost: lost.map((m) => m.id), v };
  }
  const missable = (v: Awaited<ReturnType<typeof view>>, entryId: number) =>
    pastWalkovers(v.entries, v.matches, entryId);

  it("o último jogo vira W.O. sem mudar placar, tabela nem colocação", async () => {
    const { id, quitter, lost, v: before } = await finished(1);
    expect(missable(before, quitter)).toEqual(lost);
    const tables = standingsByGroup(before.entries, before.matches);
    const rival = before.matches.find((m) => m.id === lost[0])!;
    const rivalId = rival.homeEntryId === quitter ? rival.awayEntryId! : rival.homeEntryId!;
    const played = async (entryId: number) => {
      const playerId = before.entries.find((e) => e.id === entryId)!.playerId;
      return computeRanking(await loadAll(db)).find((r) => r.player.id === playerId)!.played;
    };
    const [q0, r0] = [await played(quitter), await played(rivalId)];

    await withdrawEntry(db, quitter);
    const after = await view(id);
    expect(after.matches).toEqual(
      before.matches.map((m) => (m.id === lost[0] ? { ...m, walkover: true } : m)),
    );
    expect(after.edition).toEqual(before.edition);
    expect(after.entries).toEqual(
      before.entries.map((e) => (e.id === quitter ? { ...e, withdrawnStage: "grupo" } : e)),
    );
    expect(standingsByGroup(after.entries, after.matches)).toEqual(tables);
    // O jogo não aconteceu: sai das estatísticas dos dois.
    expect([await played(quitter), await played(rivalId)]).toEqual([q0 - 1, r0 - 1]);
    // Recalcular a edição não mexe em mais nada.
    expect(resolveKnockout(after.entries, after.matches).changes).toEqual([]);

    await undoWithdrawal(db, quitter);
    expect(await view(id)).toEqual(before);
  });

  it("dá para dizer que foram os dois últimos", async () => {
    const { id, quitter, lost, v } = await finished(2);
    expect(missable(v, quitter)).toEqual(lost);
    await withdrawEntries(db, id, [{ entryId: quitter, missed: 2 }]);
    const wo = (await view(id)).matches.filter((m) => m.walkover).map((m) => m.id);
    expect(wo.sort()).toEqual([...lost].sort());
    await undoWithdrawal(db, quitter);
    expect(await view(id)).toEqual(v);
  });

  it("só vale para derrota por 1 a 0 no fim dos grupos, de quem não jogou o mata-mata", async () => {
    const { id, quitter, lost, v } = await finished(1);
    for (const e of v.entries) if (e.id !== quitter) expect(missable(v, e.id)).toEqual([]);
    // Partida marcada ao vivo foi disputada.
    const live = v.matches.map((m) => (m.id === lost[0] ? { ...m, startedAt: "2026-12-25T23:00:00Z" } : m));
    expect(pastWalkovers(v.entries, live, quitter)).toEqual([]);
    const other = await finished(0);
    await expect(withdrawEntry(db, other.quitter)).rejects.toThrow(/encerrada/);
    expect((await view(id)).matches.some((m) => m.walkover)).toBe(false);
  });

  it("nos pontos corridos, só fora do pódio", async () => {
    const liga = { format: "liga" as const, pairing: "interno" as const, groupsCount: 0, qualifiers: 0 };
    const four = await finished(1, liga, 4);
    expect(missable(four.v, four.quitter)).toEqual(four.lost);
    const three = await finished(1, liga, 3);
    expect(missable(three.v, three.quitter)).toEqual([]);
  });
});

describe("saídas aleatórias", () => {
  it("a chave nunca trava e quem saiu nunca é campeão", () => {
    // Gerador fixo, para o teste ser sempre o mesmo.
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
    let left = 0;
    let swaps = 0;
    let together = 0;
    for (let run = 0; run < 400; run++) {
      const config: FormatConfig = pick<FormatConfig>([
        { format: "grupos", groupsCount: 2, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 4, thirdPlace: true },
        { format: "grupos", groupsCount: 3, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 4, thirdPlace: false },
        { format: "grupos", groupsCount: 2, legs: 1, pairing: "misto", crossGames: 0, qualifiers: 8, thirdPlace: true },
        { format: "liga", groupsCount: 1, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 4, thirdPlace: true },
        { format: "mata", groupsCount: 0, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 0, thirdPlace: true },
      ]);
      const entries: EntryLike[] = Array.from({ length: 9 }, (_, i) => ({
        id: i + 1,
        seed: i,
        groupLabel: config.format === "mata" ? null : config.format === "liga" ? "A" : "ABC"[i % config.groupsCount],
        withdrawnStage: null,
      }));
      let matches: MatchLike[] = planMatches(config, entries).map((m, i) => ({
        ...m, id: i + 1, homeScore: null, awayScore: null, homePens: null, awayPens: null, walkover: false,
      }));
      const sync = () => (matches = resolveKnockout(entries, matches).matches);
      sync();
      for (let guard = 0; guard < 300; guard++) {
        const open = matches.filter((m) => m.homeScore == null && m.homeEntryId != null && m.awayEntryId != null);
        if (open.length === 0) break;
        if (rnd() < (open[0].stage === "grupo" ? 0.08 : 0.4)) {
          if (rnd() < 0.4) {
            // Dois ou três de uma vez.
            const picks = Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => ({
              entryId: pick(entries).id,
              substitute: rnd() < 0.6,
            }));
            const { problem, steps } = planWithdrawals(entries, matches, picks);
            if (problem) continue;
            for (const s of steps) {
              if (s.replacedBy != null) {
                expect(picks.some((p) => p.entryId === s.replacedBy)).toBe(false);
                const m = matches.find((x) => x.id === s.slot!.matchId)!;
                if (s.slot!.side === "home") Object.assign(m, { homeEntryId: s.replacedBy, homeSource: null });
                else Object.assign(m, { awayEntryId: s.replacedBy, awaySource: null });
              }
              entries.find((x) => x.id === s.entryId)!.withdrawnStage = s.stage;
            }
            if (steps.length > 1) together++;
            sync();
            continue;
          }
          const e = pick(entries);
          const plan = withdrawalPlan(entries, matches, e.id);
          if (!plan.problem) {
            if (plan.slot && plan.substituteId != null && rnd() < 0.6) {
              const m = matches.find((x) => x.id === plan.slot!.matchId)!;
              if (plan.slot.side === "home") Object.assign(m, { homeEntryId: plan.substituteId, homeSource: null });
              else Object.assign(m, { awayEntryId: plan.substituteId, awaySource: null });
              swaps++;
            }
            e.withdrawnStage = plan.stage;
            left++;
            sync();
          }
          continue;
        }
        const real = matches.filter((m) => m.homeScore != null && !m.walkover).length;
        const m = open[0];
        m.homeScore = Math.floor(rnd() * 5);
        m.awayScore = Math.floor(rnd() * 5);
        if (m.stage !== "grupo" && m.homeScore === m.awayScore) m.homeScore++;
        sync();
        // Nenhum placar disputado se perde no caminho.
        expect(matches.filter((x) => x.homeScore != null && !x.walkover).length).toBe(real + 1);
        for (const r of [1, 2, 3]) {
          const inRound = matches
            .filter((x) => x.stage === "mata" && x.round === r)
            .flatMap((x) => [x.homeEntryId, x.awayEntryId])
            .filter((x) => x != null);
          expect(new Set(inRound).size).toBe(inRound.length);
        }
      }
      const { finished, results } = computeResults(config, entries, matches);
      expect(finished).toBe(true);
      const stay = entries.filter((e) => !e.withdrawnStage);
      const champion = [...results].find(([, r]) => r === "campeao")![0];
      if (stay.length) expect(stay.map((e) => e.id)).toContain(champion);
      // Sincronizar de novo não muda mais nada.
      expect(resolveKnockout(entries, matches).changes).toEqual([]);
      expect(computeStandings(entries, matches)).toHaveLength(9);
    }
    expect(left).toBeGreaterThan(300);
    expect(swaps).toBeGreaterThan(20);
    expect(together).toBeGreaterThan(50);
  });
});
