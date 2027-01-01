import type { Metadata } from "next";
import Link from "next/link";
import { BetHeader } from "@/components/BetBrand";
import { BetGames, type BetGame } from "@/components/BetGames";
import { BetRanking } from "@/components/BetRanking";
import { BetRules } from "@/components/BetRules";
import { CollectButton } from "@/components/BetSlip";
import { BetTabs, type BetTab } from "@/components/BetTabs";
import { BetResult, BetTickets, type Ticket } from "@/components/BetTickets";
import { CanExchange } from "@/components/CanExchange";
import { TitleBoard, TitleTeaser, type Contender } from "@/components/BetTitle";
import { LeaderRow, PlayerMedia } from "@/components/Leaderboard";
import type { MatchSide } from "@/components/TeamShield";
import { CanIcon } from "@/components/icons";
import { Empty } from "@/components/ui";
import { getDb } from "@/db";
import { currentPlayerId, isAdmin } from "@/lib/auth";
import {
  START_CANS,
  allowedPicks,
  betsOpen,
  canCollect,
  careers,
  isTitleBet,
  lastReturned,
  magnateLine,
  magnates,
  oddsOf,
  outOfTitle,
  payout,
  settle,
  signed,
  titleCloseAt,
  titleOpen,
  walletOf,
  type BetPick,
} from "@/lib/bets";
import { lastEditionWithBets, listBets, titlePrices } from "@/lib/betServices";
import { pendingExchanges } from "@/lib/coinServices";
import { getData } from "@/lib/data";
import { computeElo } from "@/lib/elo";
import { plural } from "@/lib/labels";
import { halfTimes } from "@/lib/gameTime";
import { goalCount, isLive, segmentsOf } from "@/lib/live";
import { liveDesk, type Refund } from "@/lib/liveBets";
import { groupGoals, listGoals } from "@/lib/liveServices";
import { allEditionViews, type EditionView } from "@/lib/services";
import { computeRanking } from "@/lib/stats";
import { tierOf } from "@/lib/tier";
import { hasScore, playOrder } from "@/lib/tournament";

/** Por que uma aposta ao vivo foi devolvida. */
const REFUND: Record<Refund, string> = {
  gol: "Saiu um gol logo depois da aposta",
  fim: "O jogo acabou logo depois da aposta",
  placar: "O placar da hora da aposta foi corrigido",
};

export const metadata: Metadata = {
  title: "Lixos Bet",
  description: "Aposte latinhas nos jogos da Copinha. Brincadeira, sem dinheiro.",
};
export const dynamic = "force-dynamic";

/** A edição pedida no link, a que está rolando ou a última que teve apostas. */
async function pickView(views: EditionView[], asked: unknown) {
  const playable = views.filter(
    (v) => v.edition.format !== "manual" && v.edition.status !== "inscricoes",
  );
  const wanted = playable.find((v) => String(v.edition.id) === asked);
  const live = playable.find((v) => v.edition.status === "andamento");
  if (wanted ?? live) return wanted ?? live!;
  const last = await lastEditionWithBets(getDb());
  return playable.find((v) => v.edition.id === last) ?? null;
}

export default async function LixosBetPage(props: PageProps<"/lixos-bet">) {
  const [data, admin, myId, search] = await Promise.all([
    getData(),
    isAdmin(),
    currentPlayerId(),
    props.searchParams,
  ]);
  const [view, exchangeable] = await Promise.all([
    pickView(allEditionViews(data), search.edicao),
    myId != null ? pendingExchanges(getDb(), data, myId) : [],
  ]);
  if (!view)
    return (
      <>
        <BetHeader balance={null} />
        <Empty>As apostas abrem assim que a tabela da próxima copinha for sorteada.</Empty>
      </>
    );

  const { edition, entries, matches } = view;
  const [all, scored] = await Promise.all([listBets(getDb()), listGoals(getDb())]);
  const goals = groupGoals(scored);
  const ofEdition = <T extends { editionId: number }>(list: T[], id: number) =>
    list.filter((x) => x.editionId === id);
  const bets = ofEdition(all.bets, edition.id);
  const handouts = ofEdition(all.handouts, edition.id);
  const live = edition.status === "andamento";
  // eslint-disable-next-line react-hooks/purity -- página montada a cada visita, no servidor
  const now = Date.now();
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const settled = settle(bets, matches, entries, scored);
  const mine = settled.filter((s) => s.bet.playerId === myId);
  const wallet =
    myId != null ? walletOf(mine, handouts.filter((h) => h.playerId === myId)) : null;
  const myEntry = entries.find((e) => e.playerId === myId)?.id ?? null;

  const order = playOrder(edition.format, matches);
  const numbers = new Map(order.map((p) => [p.match.id, p.number]));
  const elo = computeElo(data);
  const side = (entryId: number): MatchSide => {
    const e = entryById.get(entryId)!;
    return {
      playerId: e.playerId,
      name: e.player.name,
      team: edition.useTeams ? (e.team?.name ?? null) : null,
      photoUrl: e.player.photoUrl,
      avatar: e.player.avatar,
    };
  };
  const desk = liveDesk(data);
  const halfOf = halfTimes(data);
  const games: BetGame[] = order
    .filter(({ match: m }) => !hasScore(m) && m.homeEntryId != null && m.awayEntryId != null)
    .sort((a, b) => Number(isLive(b.match)) - Number(isLive(a.match)))
    .map(({ match: m, number, label }, queue) => {
      const home = side(m.homeEntryId!);
      const away = side(m.awayEntryId!);
      const knockout = m.stage !== "grupo";
      const chance = elo.chance(home.playerId, away.playerId, knockout);
      const market = desk(m, scored.filter((g) => g.matchId === m.id), chance, now);
      const placed = settled.filter((s) => s.bet.matchId === m.id && s.status === "aberta");
      const own = (atLive: boolean) =>
        placed
          .filter((s) => s.bet.playerId === myId && s.bet.live === atLive)
          .map(({ bet: b }) => ({
            id: b.id,
            pick: b.pick as BetPick,
            stake: b.stake,
            odds: b.odds,
            at: atLive ? b.createdAt : null,
          }));
      return {
        matchId: m.id,
        number,
        label,
        queue,
        home,
        away,
        knockout,
        odds: oddsOf(chance, knockout),
        market,
        open: betsOpen(m, edition.status, now),
        closeAt: m.betsCloseAt,
        live: isLive(m)
          ? { segments: segmentsOf(m), half: halfOf(m), ...goalCount(goals.get(m.id) ?? []) }
          : null,
        count: placed.length,
        total: placed.reduce((sum, s) => sum + s.bet.stake, 0),
        mine: own(false)[0] ?? null,
        mineLive: own(true),
        returned: isLive(m) ? lastReturned(mine.filter((s) => s.bet.matchId === m.id)) : 0,
        allowed: allowedPicks(m, myEntry, market != null),
        myGame: myEntry != null && (m.homeEntryId === myEntry || m.awayEntryId === myEntry),
      };
    });

  // Aposta no campeão: do favorito à zebra; quem caiu vai para o fim.
  const titleBets = settled.filter((s) => isTitleBet(s.bet));
  const myTitle = mine.find((s) => isTitleBet(s.bet) && s.status !== "devolvida")?.bet;
  const market = {
    open: titleOpen(matches, edition.status, now),
    closeAt: titleCloseAt(matches, edition.status, now),
    until: edition.format === "grupos" ? "dos grupos" : "da 1ª fase",
  };
  const prices = live ? titlePrices(data, edition.id) : new Map<number, number | null>();
  const contenders: Contender[] = entries
    .map((e) => {
      const out = e.withdrawnStage
        ? "Saiu"
        : outOfTitle(e.id, matches)
          ? "Eliminado"
          : market.open && prices.get(e.id) == null
            ? "Sem chance"
            : null;
      return {
        entryId: e.id,
        side: side(e.id),
        odds: out ? null : (prices.get(e.id) ?? null),
        out,
        count: titleBets.filter((s) => s.bet.homeEntryId === e.id && s.status !== "devolvida").length,
      };
    })
    .sort(
      (a, b) =>
        Number(a.out != null) - Number(b.out != null) ||
        (a.odds ?? 0) - (b.odds ?? 0) ||
        a.side.name.localeCompare(b.side.name, "pt-BR"),
    );
  const favorite = contenders[0]?.odds != null ? contenders[0] : null;

  const matchById = new Map(matches.map((m) => [m.id, m]));
  const tickets: Ticket[] = mine
    .map(({ bet, status, refund }) => {
      if (isTitleBet(bet)) {
        const p = entryById.get(bet.homeEntryId)?.player;
        return {
          id: bet.id,
          status,
          title: true,
          pick: p ? { name: p.name, photoUrl: p.photoUrl, avatar: p.avatar } : null,
          about: `Campeão da copinha #${edition.number}`,
          score: null,
          stake: bet.stake,
          odds: bet.odds,
        };
      }
      const m = bet.matchId != null ? matchById.get(bet.matchId) : undefined;
      const home = entryById.get(bet.homeEntryId)?.player;
      const away = entryById.get(bet.awayEntryId)?.player;
      const pick = bet.pick === "home" ? home : bet.pick === "away" ? away : null;
      const rival = bet.pick === "home" ? away : home;
      const number = m && numbers.get(m.id);
      // placar do lado de quem ele apostou: "2 x 1" é o apostado na frente
      const versus = (h: number | null, a: number | null) =>
        bet.pick === "away" ? `${a}\u00a0x\u00a0${h}` : `${h}\u00a0x\u00a0${a}`;
      const pens = m?.homePens != null ? ` (${versus(m.homePens, m.awayPens)} nos pênaltis)` : "";
      return {
        id: bet.id,
        status,
        title: false,
        pick: pick ? { name: pick.name, photoUrl: pick.photoUrl, avatar: pick.avatar } : null,
        about: [
          number ? `Jogo ${number}` : "",
          pick ? `contra ${rival?.name ?? "?"}` : `${home?.name ?? "?"} x ${away?.name ?? "?"}`,
          bet.live && refund !== "placar" ? `ao vivo, no ${versus(bet.homeGoals, bet.awayGoals)}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        score:
          m && hasScore(m) && status !== "devolvida"
            ? `${bet.live ? "final " : ""}${versus(m.homeScore, m.awayScore)}${pens}`
            : null,
        why: refund && REFUND[refund],
        stake: bet.stake,
        odds: bet.odds,
      };
    })
    .sort((a, b) => Number(b.status === "aberta") - Number(a.status === "aberta") || b.id - a.id);

  const playerById = new Map(data.players.map((p) => [p.id, p]));
  const tiers = new Map(
    computeRanking(data).map((r) => [r.player.id, tierOf(r.bestResult, r.titles)]),
  );
  const rows = magnates(settled, handouts);
  const pickName = (bet: (typeof bets)[number]) =>
    bet.pick === "draw"
      ? null
      : (entryById.get(bet.pick === "home" ? bet.homeEntryId : bet.awayEntryId)?.player.name ??
        null);
  const general = careers(
    data.editions.map((e) => ({
      ended: e.status === "encerrada",
      settled: settle(
        ofEdition(all.bets, e.id),
        ofEdition(data.matches, e.id),
        ofEdition(data.entries, e.id),
        scored,
      ),
      handouts: ofEdition(all.handouts, e.id),
    })),
  );
  const openCount = tickets.filter((t) => t.status === "aberta").length;

  const tabs: BetTab[] = [];
  if (live)
    tabs.push({
      id: "jogos",
      label: "Jogos",
      content: (
        <section>
          <TitleTeaser
            {...market}
            number={edition.number}
            favorite={favorite && { name: favorite.side.name, odds: favorite.odds! }}
            mine={
              myTitle && !outOfTitle(myTitle.homeEntryId, matches)
                ? {
                    name: side(myTitle.homeEntryId).name,
                    back: payout(myTitle.stake, myTitle.odds),
                  }
                : null
            }
          />
          <div className="bet-heading">
            <h2>{games.some((g) => g.live) ? "Jogos" : "Próximos jogos"}</h2>
            <BetRules />
          </div>
          {games.length > 0 ? (
            <BetGames
              games={games}
              editionId={edition.id}
              balance={wallet?.balance ?? null}
              canCollect={wallet != null && canCollect(wallet)}
              admin={admin}
            />
          ) : (
            <Empty>O próximo confronto ainda não está definido.</Empty>
          )}
        </section>
      ),
    });
  if (live)
    tabs.push({
      id: "campeao",
      label: "Campeão",
      content: (
        <TitleBoard
          {...market}
          number={edition.number}
          contenders={contenders}
          mine={
            myTitle
              ? {
                  id: myTitle.id,
                  entryId: myTitle.homeEntryId,
                  stake: myTitle.stake,
                  odds: myTitle.odds,
                }
              : null
          }
          balance={wallet?.balance ?? null}
          canCollect={wallet != null && canCollect(wallet)}
          editionId={edition.id}
        />
      ),
    });
  if (myId != null)
    tabs.push({
      id: "bilhetes",
      label: "Bilhetes",
      count: openCount,
      content: (
        <section>
          <div className="bet-heading">
            <h2>Seus bilhetes</h2>
          </div>
          {tickets.length > 0 ? (
            <BetTickets tickets={tickets} />
          ) : (
            <Empty>
              {live
                ? "Você ainda não apostou. Toque numa cotação em Jogos."
                : "Você não apostou nesta copinha."}
            </Empty>
          )}
        </section>
      ),
    });
  const rankRow = (
    r: { playerId: number; place: number },
    index: number,
    sub: string,
    value: string,
  ) => {
    const p = playerById.get(r.playerId);
    if (!p) return null;
    return (
      <LeaderRow
        key={r.playerId}
        index={index}
        place={r.place}
        href={`/jogadores/${r.playerId}`}
        me={r.playerId === myId}
        media={
          <PlayerMedia
            name={p.name}
            photoUrl={p.photoUrl}
            avatar={p.avatar}
            tier={tiers.get(p.id) ?? ""}
          />
        }
        name={p.name}
        sub={sub}
        value={
          <span className="num flex items-center gap-1.5">
            <CanIcon width={15} height={19} />
            {value}
          </span>
        }
      />
    );
  };
  const ranking: BetTab = {
    id: "magnatas",
    label: "Magnatas",
    content: (
      <BetRanking
        editionName={edition.name}
        edition={
          rows.length > 0 ? (
            <>
              <div className="lb-list bet-rank">
                {rows.map((r, i) => rankRow(r, i, magnateLine(r, pickName), String(r.total)))}
              </div>
              {rows.some((r) => r.staked > 0) && (
                <p className="bet-rank-note">O total conta também as latinhas em jogo.</p>
              )}
            </>
          ) : (
            <Empty>Ninguém apostou ainda. Todo mundo começa com {START_CANS} latinhas.</Empty>
          )
        }
        general={
          general.length > 0 ? (
            <>
              <div className="lb-list bet-rank">
                {general.map((r, i) =>
                  rankRow(
                    r,
                    i,
                    r.titles > 0
                      ? `Magnata ${plural(r.titles, "vez", "vezes")}`
                      : `Acertou ${r.wins} de ${r.settled}`,
                    signed(r.profit),
                  ),
                )}
              </div>
              <p className="bet-rank-note">
                Quanto cada um ganhou ou perdeu em todas as copinhas. Latinha catada não conta.
              </p>
            </>
          ) : (
            <Empty>O ranking geral aparece quando sair o resultado da primeira aposta.</Empty>
          )
        }
      />
    ),
  };
  // Com a copinha encerrada, o que interessa é quem ficou com mais latinhas.
  if (live) tabs.push(ranking);
  else tabs.unshift(ranking);

  return (
    <>
      <BetHeader balance={wallet?.balance ?? null} />
      {live && wallet && canCollect(wallet) && (
        <div className="bet-broke">
          <p>
            <b>Foi à falência</b>
            Suas latinhas acabaram. Cate algumas e volte para o jogo.
          </p>
          <CollectButton editionId={edition.id} />
        </div>
      )}
      {live && myId == null && (
        <p className="bet-guest">
          {admin ? (
            <>
              Você está como organizador. Para apostar também, crie o seu link em{" "}
              <Link href="/jogadores">Lixos</Link>, no seu perfil, em &quot;Acesso do jogador&quot;.
            </>
          ) : (
            "Para apostar, abra o seu link de jogador. Se não tem, peça ao organizador."
          )}
        </p>
      )}
      {!live && (
        <p className="bet-guest">
          {rows.length > 0
            ? `A copinha acabou, com ${plural(bets.length, "aposta", "apostas")}. As próximas abrem no sorteio da tabela.`
            : "Esta copinha já acabou. As próximas apostas abrem no sorteio da tabela."}
        </p>
      )}
      <CanExchange pending={exchangeable} />
      <BetTabs tabs={tabs} live={live} playing={games.some((g) => g.live)} />
      <BetResult tickets={tickets} storageKey={`lixos-bet:${edition.id}:${myId}`} />
    </>
  );
}
