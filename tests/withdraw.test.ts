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
  withdrawEntry,
} from "@/lib/services";
import { computeRanking } from "@/lib/stats";
import {
  computeStandings,
  planMatches,
  resolveKnockout,
  computeResults,
  standingsByGroup,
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

describe("saídas aleatórias", () => {
  it("a chave nunca trava e quem saiu nunca é campeão", () => {
    // Gerador fixo, para o teste ser sempre o mesmo.
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
    let left = 0;
    let swaps = 0;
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
  });
});
