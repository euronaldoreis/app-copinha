import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, expect, it } from "vitest";
import { createDb } from "@/db";
import { oddsOf, settle } from "@/lib/bets";
import { listBets, placeBet } from "@/lib/betServices";
import { computeElo } from "@/lib/elo";
import { LIVE_BETS } from "@/lib/features";
import { liveDesk } from "@/lib/liveBets";
import { addGoal, endMatch, startMatch } from "@/lib/liveServices";
import {
  createEdition,
  createPlayer,
  editionView,
  loadAll,
  startEdition,
} from "@/lib/services";
import { playOrder } from "@/lib/tournament";

const dir = mkdtempSync(join(tmpdir(), "copinha-sem-ao-vivo-"));
const db = createDb(`file:${join(dir, "t.db")}`);
afterAll(() => {
  db.$client.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// Ao religar o recurso, este arquivo deixa de valer.
it.skipIf(LIVE_BETS)("sem aposta ao vivo: começou o jogo, fechou; a de antes é paga", async () => {
  await migrate(db, { migrationsFolder: "./drizzle" });
  const ids: number[] = [];
  for (const n of ["Ana", "Bia", "Caio"]) ids.push((await createPlayer(db, n)).id);
  const fan = (await createPlayer(db, "Torcedor")).id;
  const { id } = await createEdition(db, {
    name: "Copinha 1",
    number: 1,
    game: "FIFA",
    playedOn: "2027-01-01",
    useTeams: false,
    config: {
      format: "liga", groupsCount: 0, legs: 1, pairing: "interno", crossGames: 0, qualifiers: 2, thirdPlace: false,
    },
    playerIds: ids,
  } as Parameters<typeof createEdition>[1]);
  await startEdition(db, id);
  const view = editionView(await loadAll(db), id)!;
  const game = playOrder(view.edition.format, view.matches)[0].match;
  const data = await loadAll(db);
  const player = (entry: number | null) => data.entries.find((e) => e.id === entry)!.playerId;
  const chance = computeElo(data).chance(player(game.homeEntryId), player(game.awayEntryId), false);
  const odds = oddsOf(chance, false).home;
  const bet = (live: boolean) => placeBet(db, fan, { matchId: game.id, pick: "home", stake: 10, odds, live });

  await bet(false);
  await startMatch(db, game.id);
  const playing = (await loadAll(db)).matches.find((m) => m.id === game.id)!;
  expect(liveDesk(data)(playing, [], chance, Date.now())).toBeNull();
  await expect(bet(true)).rejects.toThrow("As apostas deste jogo já fecharam.");
  await expect(bet(false)).rejects.toThrow("As apostas deste jogo já fecharam.");

  await addGoal(db, game.id, "home");
  await endMatch(db, game.id);
  const after = await loadAll(db);
  const { bets } = await listBets(db, id);
  expect(settle(bets, after.matches, after.entries, []).map((s) => s.status)).toEqual(["ganhou"]);
});
