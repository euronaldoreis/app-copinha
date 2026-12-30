import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import type { Bet, Match } from "@/db/schema";
import {
  CLOSE_MS,
  FIRST_CLOSE_MS,
  allowedPicks,
  betsOpen,
  careers,
  formatOdds,
  magnateLine,
  magnates,
  oddsOf,
  payout,
  settle,
  signed,
  titleOddsOf,
} from "@/lib/bets";
import {
  cancelBet,
  collectCans,
  editionHasBets,
  getWallet,
  lastEditionWithBets,
  listBets,
  placeBet,
  placeTitleBet,
  setBetsOpen,
  titlePrices,
} from "@/lib/betServices";
import { computeElo } from "@/lib/elo";
import { listGoals } from "@/lib/liveServices";
import {
  clearMatchResult,
  createEdition,
  createPlayer,
  deleteEdition,
  deletePlayer,
  editionView,
  loadAll,
  regenerateMatches,
  saveMatchResult,
  startEdition,
  withdrawEntry,
} from "@/lib/services";
import { playOrder } from "@/lib/tournament";

const dir = mkdtempSync(join(tmpdir(), "copinha-bet-"));
const db = createDb(`file:${join(dir, "t.db")}`);
const ids: number[] = [];
let fan = 0;
let number = 0;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  for (const n of ["Ana", "Bia", "Caio", "Davi"]) ids.push((await createPlayer(db, n)).id);
  fan = (await createPlayer(db, "Torcedor")).id;
});
afterAll(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-12-28T00:00:00Z");
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function start() {
  const ed = await createEdition(db, {
    name: `Copinha ${++number}`,
    number,
    game: "Bomba Patch",
    playedOn: "2026-12-27",
    useTeams: false,
    config: {
      format: "liga",
      groupsCount: 0,
      legs: 1,
      pairing: "interno",
      crossGames: 0,
      qualifiers: 2,
      thirdPlace: false,
    },
    playerIds: ids,
  });
  await startEdition(db, ed.id);
  return ed.id;
}

/** Jogos com os dois lados definidos e sem placar, na ordem. */
async function games(id: number) {
  const view = editionView(await loadAll(db), id)!;
  return playOrder(view.edition.format, view.matches)
    .map((p) => p.match)
    .filter((m) => m.homeScore == null && m.homeEntryId != null && m.awayEntryId != null);
}

async function price(matchId: number, pick: "home" | "draw" | "away") {
  const data = await loadAll(db);
  const m = data.matches.find((x) => x.id === matchId)!;
  const player = (entryId: number | null) => data.entries.find((e) => e.id === entryId)!.playerId;
  const knockout = m.stage !== "grupo";
  const chance = computeElo(data).chance(player(m.homeEntryId), player(m.awayEntryId), knockout);
  return oddsOf(chance, knockout)[pick]!;
}

const bet = async (playerId: number, matchId: number, pick: "home" | "draw" | "away", stake: number) =>
  placeBet(db, playerId, { matchId, pick, stake, odds: await price(matchId, pick) });

const statuses = async (id: number, playerId = fan) => {
  const [{ bets }, data] = await Promise.all([listBets(db, id), loadAll(db)]);
  return settle(
    bets.filter((b) => b.playerId === playerId),
    data.matches,
    data.entries,
    await listGoals(db, id),
  ).map((s) => s.status);
};

describe("cotação", () => {
  it("é justa: 50% paga 2,00 e zebra paga mais", () => {
    expect(oddsOf({ home: 50, draw: 0, away: 50 }, true)).toEqual({ home: 200, draw: null, away: 200 });
    const o = oddsOf({ home: 54, draw: 21, away: 25 }, false);
    expect(o).toEqual({ home: 185, draw: 476, away: 400 });
    expect(formatOdds(o.home)).toBe("1,85");
    expect(payout(40, 185)).toBe(74);
  });

  it("tem piso e teto, e dois estreantes valem o mesmo", () => {
    expect(oddsOf({ home: 99, draw: 0, away: 1 }, true)).toEqual({ home: 105, draw: null, away: 1000 });
    const o = oddsOf(null, false);
    expect(o.home).toBe(o.away);
    expect(o.draw).toBeGreaterThan(o.home);
  });
});

describe("apostar", () => {
  it("todos começam com 100 latinhas e a aposta sai do saldo", async () => {
    const id = await start();
    const [first] = await games(id);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 100, staked: 0 });
    await bet(fan, first.id, "home", 40);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 60, staked: 40 });
    expect(await editionHasBets(db, id)).toBe(true);
    expect(await lastEditionWithBets(db)).toBe(id);
  });

  it("apostar de novo no mesmo jogo troca a aposta e usa as latinhas dela", async () => {
    const id = await start();
    const [first] = await games(id);
    await bet(fan, first.id, "home", 80);
    await bet(fan, first.id, "away", 100);
    const { bets } = await listBets(db, id);
    expect(bets).toHaveLength(1);
    expect(bets[0]).toMatchObject({ pick: "away", stake: 100 });
    expect(await getWallet(db, id, fan)).toEqual({ balance: 0, staked: 100 });
  });

  it("recusa mais latinhas do que tem, valor quebrado e cotação antiga", async () => {
    const id = await start();
    const [first, second] = await games(id);
    await bet(fan, first.id, "home", 70);
    await expect(bet(fan, second.id, "home", 31)).rejects.toThrow("Você só tem 30 latinhas");
    await expect(bet(fan, second.id, "home", 0)).rejects.toThrow("quantas latinhas");
    await expect(bet(fan, second.id, "home", 2.5)).rejects.toThrow("quantas latinhas");
    await expect(
      placeBet(db, fan, { matchId: second.id, pick: "home", stake: 5, odds: 9999 }),
    ).rejects.toThrow("A cotação mudou");
    await expect(
      placeBet(db, fan, { matchId: second.id, pick: "gol", stake: 5, odds: 200 }),
    ).rejects.toThrow("em quem apostar");
  });

  it("no próprio jogo, só em si mesmo", async () => {
    const id = await start();
    const [first] = await games(id);
    const data = await loadAll(db);
    const me = data.entries.find((e) => e.id === first.homeEntryId)!;
    expect(allowedPicks(first, me.id)).toEqual(["home"]);
    await expect(bet(me.playerId, first.id, "away", 10)).rejects.toThrow("só dá para apostar em você");
    await expect(bet(me.playerId, first.id, "draw", 10)).rejects.toThrow("só dá para apostar em você");
    await bet(me.playerId, first.id, "home", 10);
    expect((await getWallet(db, id, me.playerId)).staked).toBe(10);
  });

  it("dá para desfazer enquanto está aberta, e só a própria", async () => {
    const id = await start();
    const [first] = await games(id);
    await bet(fan, first.id, "home", 40);
    const [mine] = (await listBets(db, id)).bets;
    await expect(cancelBet(db, ids[0], mine.id)).rejects.toThrow("não encontrada");
    await cancelBet(db, fan, mine.id);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 100, staked: 0 });
    await bet(fan, first.id, "home", 40);
    wait(FIRST_CLOSE_MS);
    const [again] = (await listBets(db, id)).bets;
    await expect(cancelBet(db, fan, again.id)).rejects.toThrow("já fecharam");
  });
});

describe("fechamento", () => {
  it("o primeiro jogo tem 10 minutos; os outros, 2 depois do placar anterior", async () => {
    const id = await start();
    const [first, second, third] = await games(id);
    expect(Date.parse(first.betsCloseAt!) - Date.now()).toBe(FIRST_CLOSE_MS);
    expect(second.betsCloseAt).toBeNull();
    wait(FIRST_CLOSE_MS - 1);
    await bet(fan, first.id, "home", 5);
    wait(1);
    await expect(bet(fan, first.id, "home", 5)).rejects.toThrow("já fecharam");
    await bet(fan, second.id, "home", 5); // o seguinte continua aberto

    await saveMatchResult(db, first.id, { homeScore: 1, awayScore: 0 });
    const next = (await games(id))[0];
    expect(next.id).toBe(second.id);
    expect(Date.parse(next.betsCloseAt!) - Date.now()).toBe(CLOSE_MS);
    wait(CLOSE_MS);
    await expect(bet(fan, second.id, "home", 5)).rejects.toThrow("já fecharam");
    expect((await games(id)).find((m) => m.id === third.id)!.betsCloseAt).toBeNull();
  });

  it("corrigir o placar anterior não reabre as apostas do jogo que está rolando", async () => {
    const id = await start();
    const [first, second] = await games(id);
    await saveMatchResult(db, first.id, { homeScore: 1, awayScore: 0 });
    wait(5 * 60_000);
    await saveMatchResult(db, first.id, { homeScore: 2, awayScore: 0 });
    await expect(bet(fan, second.id, "home", 5)).rejects.toThrow("já fecharam");
  });

  it("o organizador reabre por mais 2 minutos ou fecha na hora", async () => {
    const id = await start();
    const [first, second] = await games(id);
    wait(FIRST_CLOSE_MS);
    await setBetsOpen(db, first.id, true);
    wait(CLOSE_MS - 1);
    await bet(fan, first.id, "home", 5);
    wait(1);
    await expect(bet(fan, first.id, "home", 5)).rejects.toThrow("já fecharam");
    await setBetsOpen(db, second.id, false);
    await expect(bet(fan, second.id, "home", 5)).rejects.toThrow("já fecharam");
    await saveMatchResult(db, first.id, { homeScore: 1, awayScore: 0 });
    await expect(setBetsOpen(db, first.id, true)).rejects.toThrow("já tem placar");
    // o que foi fechado à mão continua fechado quando chega a vez dele
    expect(betsOpen((await games(id))[0], "andamento", Date.now())).toBe(false);
  });
});

describe("pagamento", () => {
  it("quem acerta recebe pela cotação da hora da aposta", async () => {
    const id = await start();
    const [first] = await games(id);
    const odds = await price(first.id, "home");
    await bet(fan, first.id, "home", 40);
    await saveMatchResult(db, first.id, { homeScore: 2, awayScore: 1 });
    expect(await statuses(id)).toEqual(["ganhou"]);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 60 + payout(40, odds), staked: 0 });
  });

  it("placar corrigido refaz o pagamento, e apagado devolve a aposta para aberta", async () => {
    const id = await start();
    const [first] = await games(id);
    const odds = await price(first.id, "draw");
    await bet(fan, first.id, "draw", 40);
    await saveMatchResult(db, first.id, { homeScore: 2, awayScore: 1 });
    expect(await getWallet(db, id, fan)).toEqual({ balance: 60, staked: 0 });
    await saveMatchResult(db, first.id, { homeScore: 1, awayScore: 1 });
    expect(await getWallet(db, id, fan)).toEqual({ balance: 60 + payout(40, odds), staked: 0 });
    await clearMatchResult(db, first.id);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 60, staked: 40 });
  });

  it("W.O. e tabela refeita devolvem as latinhas", async () => {
    const id = await start();
    const [first] = await games(id);
    await bet(fan, first.id, "home", 40);
    await withdrawEntry(db, first.homeEntryId!);
    expect(await statuses(id)).toEqual(["devolvida"]);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 100, staked: 0 });

    const other = await start();
    const [game] = await games(other);
    await bet(fan, game.id, "home", 40);
    await regenerateMatches(db, other);
    expect((await listBets(db, other)).bets).toEqual([]);
    expect(await getWallet(db, other, fan)).toEqual({ balance: 100, staked: 0 });
  });

  it("na final: vale quem passou nos pênaltis; se o finalista muda, devolve", async () => {
    const id = await start();
    const before = new Map((await games(id)).map((m) => [m.id, m]));
    for (const m of before.values()) {
      const home = m.homeEntryId! < m.awayEntryId!;
      await saveMatchResult(db, m.id, { homeScore: home ? 1 : 0, awayScore: home ? 0 : 1 });
    }
    const [final] = await games(id);
    expect(final.stage).toBe("mata");
    await expect(
      placeBet(db, fan, { matchId: final.id, pick: "draw", stake: 5, odds: 500 }),
    ).rejects.toThrow("em quem apostar");
    await bet(fan, final.id, "away", 30);

    // Virada na fase de grupos: o segundo colocado passa a ser outro.
    const runnerUp = final.awayEntryId!;
    const fix = [...before.values()].filter((m) =>
      [m.homeEntryId, m.awayEntryId].includes(runnerUp),
    );
    for (const m of fix)
      await saveMatchResult(db, m.id, {
        homeScore: m.homeEntryId === runnerUp ? 0 : 5,
        awayScore: m.awayEntryId === runnerUp ? 0 : 5,
      });
    const [changed] = await games(id);
    expect([changed.homeEntryId, changed.awayEntryId]).not.toContain(runnerUp);
    expect(await statuses(id)).toEqual(["devolvida"]);
    expect(betsOpen(changed, "andamento", Date.now())).toBe(true);

    await bet(fan, changed.id, "away", 30); // troca a devolvida por uma nova
    await saveMatchResult(db, changed.id, { homeScore: 1, awayScore: 1, homePens: 2, awayPens: 4 });
    expect(await statuses(id)).toEqual(["ganhou"]);
  });

  it("quem zera cata 10 latinhas, mas não com aposta em jogo", async () => {
    const id = await start();
    const [first] = await games(id);
    await expect(collectCans(db, fan, id)).rejects.toThrow("ainda tem latinhas");
    await bet(fan, first.id, "home", 100);
    await expect(collectCans(db, fan, id)).rejects.toThrow("ainda tem latinhas");
    await saveMatchResult(db, first.id, { homeScore: 0, awayScore: 1 });
    await collectCans(db, fan, id);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 10, staked: 0 });
    await expect(collectCans(db, fan, id)).rejects.toThrow("ainda tem latinhas");
  });
});

describe("campeão", () => {
  const prices = async (id: number) => titlePrices(await loadAll(db), id);
  const onTitle = async (playerId: number, id: number, entryId: number, stake: number) =>
    placeTitleBet(db, playerId, {
      editionId: id,
      entryId,
      stake,
      odds: (await prices(id)).get(entryId),
    });
  const winAll = async (id: number, keep = 0) => {
    for (;;) {
      const left = (await games(id)).filter((m) => m.stage === "grupo");
      if (left.length <= keep) return;
      const m = left[0];
      const home = m.homeEntryId! < m.awayEntryId!;
      await saveMatchResult(db, m.id, { homeScore: home ? 1 : 0, awayScore: home ? 0 : 1 });
    }
  };

  it("cotação pela chance, com teto, e sem aposta em quem não tem chance ou já levou", () => {
    expect(titleOddsOf(0.25)).toBe(400);
    expect(titleOddsOf(0.01)).toBe(1500);
    expect(titleOddsOf(0)).toBeNull();
    expect(titleOddsOf(0.97)).toBeNull();
  });

  it("uma por copinha: trocar libera as latinhas, e dá para desfazer", async () => {
    const id = await start();
    const entries = [...(await prices(id)).keys()];
    await onTitle(fan, id, entries[0], 60);
    await onTitle(fan, id, entries[1], 100);
    const { bets } = await listBets(db, id);
    expect(bets).toHaveLength(1);
    expect(bets[0]).toMatchObject({ pick: "campeao", matchId: null, homeEntryId: entries[1] });
    expect(await getWallet(db, id, fan)).toEqual({ balance: 0, staked: 100 });
    await expect(
      placeTitleBet(db, fan, { editionId: id, entryId: entries[0], stake: 5, odds: 1 }),
    ).rejects.toThrow("A cotação mudou");
    await expect(
      placeTitleBet(db, fan, { editionId: id, entryId: 999_999, stake: 5, odds: 200 }),
    ).rejects.toThrow("Não dá para apostar");
    await cancelBet(db, fan, bets[0].id);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 100, staked: 0 });
  });

  it("fecha junto com o último jogo da fase de grupos", async () => {
    const id = await start();
    const [entry] = [...(await prices(id)).keys()].sort((a, b) => a - b);
    await winAll(id, 1);
    await onTitle(fan, id, entry, 10);
    wait(CLOSE_MS);
    await expect(onTitle(fan, id, entry, 20)).rejects.toThrow("no campeão já fecharam");
    const [mine] = (await listBets(db, id)).bets;
    await expect(cancelBet(db, fan, mine.id)).rejects.toThrow("não dá mais para desfazer");
  });

  it("perde quando o escolhido cai, ganha na final e devolve se ele desiste", async () => {
    const id = await start();
    const entries = [...(await prices(id)).keys()].sort((a, b) => a - b);
    const [first, second, third] = entries;
    const odds = (await prices(id)).get(first)!;
    await onTitle(fan, id, first, 40); // vai ser campeão
    await onTitle(ids[0], id, third, 40); // fica fora da final
    await onTitle(ids[1], id, second, 40); // desiste antes da final
    expect(await statuses(id)).toEqual(["aberta"]);
    await winAll(id);
    expect(await statuses(id, ids[0])).toEqual(["perdeu"]);
    expect(await statuses(id)).toEqual(["aberta"]);
    await withdrawEntry(db, second);
    expect(await statuses(id, ids[1])).toEqual(["devolvida"]);
    const final = (await loadAll(db)).matches.find((m) => m.editionId === id && m.stage === "mata")!;
    if (final.homeScore == null) await saveMatchResult(db, final.id, { homeScore: 1, awayScore: 0 });
    expect(await statuses(id)).toEqual(["ganhou"]);
    expect(await getWallet(db, id, fan)).toEqual({ balance: 60 + payout(40, odds), staked: 0 });

    const [{ bets, handouts }, data] = await Promise.all([listBets(db, id), loadAll(db)]);
    const rows = magnates(settle(bets, data.matches, data.entries, []), handouts);
    expect(rows[0]).toMatchObject({ playerId: fan, title: true, bestOdds: 0 });
    expect(magnateLine(rows[0], () => null)).toBe("Cravou o campeão");
  });
});

describe("magnatas", () => {
  it("ordena pelo total, contando o que está em jogo, com a zoeira de cada um", async () => {
    const id = await start();
    const [first, second] = await games(id);
    const players = (await loadAll(db)).entries.filter((e) => e.editionId === id);
    const [a, b] = players
      .filter((e) => e.id !== first.homeEntryId && e.id !== first.awayEntryId)
      .map((e) => e.playerId);
    await bet(fan, first.id, "home", 50);
    await bet(a, first.id, "away", 100);
    await bet(b, first.id, "home", 10);
    await saveMatchResult(db, first.id, { homeScore: 3, awayScore: 0 });
    const left = (await getWallet(db, id, fan)).balance;
    await bet(fan, second.id, "draw", left);

    const [{ bets, handouts }, data] = await Promise.all([listBets(db, id), loadAll(db)]);
    const rows = magnates(settle(bets, data.matches, data.entries, []), handouts);
    expect(rows.map((r) => [r.playerId, r.place])).toEqual([[fan, 1], [b, 2], [a, 3]]);
    expect(rows[0]).toMatchObject({ total: left, balance: 0, staked: left, wins: 1, settled: 1 });
    const line = (i: number) => magnateLine(rows[i], () => null);
    expect(line(0)).toBe("Apostou tudo no empate");
    // as cotações dependem do sorteio: a de 4,00 para cima vira zebra
    const odds = bets.find((x) => x.playerId === b)!.odds;
    expect(line(1)).toBe(odds >= 400 ? `Pegou zebra a ${formatOdds(odds)}` : "Acertou 1 de 1");
    expect(line(2)).toBe("Faliu e está catando latinha");
  });

  it("zebra é vitória de quem pagava 4,00 ou mais; empate não conta", () => {
    const row = {
      playerId: 1, place: 1, total: 120, balance: 120, staked: 0,
      wins: 1, settled: 2, open: [], busts: 0, title: false,
    };
    expect(magnateLine({ ...row, bestOdds: 440 }, () => null)).toBe("Pegou zebra a 4,40");
    expect(magnateLine({ ...row, bestOdds: 399 }, () => null)).toBe("Acertou 1 de 2");
    const match = {
      id: 1, homeEntryId: 1, awayEntryId: 2, homeScore: 1, awayScore: 1,
      homePens: null, awayPens: null, walkover: false,
    } as Match;
    const draw = {
      id: 1, editionId: 1, playerId: 1, matchId: 1, homeEntryId: 1, awayEntryId: 2,
      pick: "draw", stake: 10, odds: 500, live: false, homeGoals: null, awayGoals: null, createdAt: "",
    };
    expect(magnates(settle([draw], [match], [], []), [])[0]).toMatchObject({ wins: 1, bestOdds: 0 });
  });

  it("cada edição recomeça com 100 e o geral soma o lucro, sem latinha catada", async () => {
    const match = (id: number, homeScore: number | null): Match =>
      ({
        id, homeEntryId: 1, awayEntryId: 2, homeScore, awayScore: homeScore == null ? null : 1,
        homePens: null, awayPens: null, walkover: false,
      }) as Match;
    const row = (id: number, playerId: number, matchId: number, stake: number, odds: number): Bet => ({
      id, playerId, matchId, stake, odds, editionId: 1, homeEntryId: 1, awayEntryId: 2,
      pick: "home", createdAt: "", live: false, homeGoals: null, awayGoals: null,
    });
    const handout = { id: 1, editionId: 1, playerId: 2, amount: 10, createdAt: "" };
    // jogo 1: mandante venceu; jogo 2: perdeu; jogo 3: por jogar
    const list = [match(1, 3), match(2, 0), match(3, null)];
    const general = careers([
      {
        ended: true,
        settled: settle([row(1, 1, 1, 40, 200), row(2, 2, 2, 100, 200)], list, [], []),
        handouts: [handout],
      },
      {
        ended: false,
        settled: settle([row(3, 1, 2, 10, 200), row(4, 1, 3, 50, 200), row(5, 3, 3, 5, 200)], list, [], []),
        handouts: [],
      },
    ]);
    // 1: +40 na primeira e −10 na segunda (a aposta em jogo não conta); 3: sem resultado ainda
    expect(general).toEqual([
      { playerId: 1, place: 1, profit: 30, wins: 1, settled: 2, titles: 1 },
      { playerId: 2, place: 2, profit: -100, wins: 0, settled: 1, titles: 0 },
    ]);
    expect(general.map((r) => signed(r.profit))).toEqual(["+30", "−100"]);

    const first = await start();
    await bet(fan, (await games(first))[0].id, "home", 100);
    const second = await start();
    expect(await getWallet(db, second, fan)).toEqual({ balance: 100, staked: 0 });
  });

  it("excluir a edição ou o jogador leva as apostas junto", async () => {
    const id = await start();
    const [first] = await games(id);
    const guest = (await createPlayer(db, "Visita")).id;
    await bet(guest, first.id, "home", 10);
    await deletePlayer(db, guest);
    expect((await listBets(db, id)).bets).toEqual([]);
    await bet(fan, first.id, "home", 10);
    await deleteEdition(db, id);
    expect(await editionHasBets(db, id)).toBe(false);
  });
});
