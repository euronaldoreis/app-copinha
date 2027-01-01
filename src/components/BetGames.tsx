"use client";

import { useCallback, useState, useTransition } from "react";
import { cancelBetAction, placeBetAction, setBetsOpenAction } from "@/app/actions";
import { formatOdds, payout, type BetPick, type Odds } from "@/lib/bets";
import { HOLD_MS, type LiveMarket } from "@/lib/liveBets";
import { plural } from "@/lib/labels";
import type { Segment } from "@/lib/live";
import { Avatar } from "./Avatar";
import { BetClock, countdown, isStillOpen, useNow } from "./betHooks";
import { BetSlip } from "./BetSlip";
import { CanIcon, ClockIcon } from "./icons";
import { LiveTag } from "./LiveParts";
import { TeamShield, type MatchSide } from "./TeamShield";

interface PlacedBet {
  id: number;
  pick: BetPick;
  stake: number;
  odds: number;
  /** Ao vivo: a hora da aposta, que só vale depois de um tempo sem gol. */
  at: string | null;
}

export interface BetGame {
  matchId: number;
  number: number;
  label: string;
  /** Quantos jogos faltam até ele: 0 é o da vez. */
  queue: number;
  home: MatchSide;
  away: MatchSide;
  knockout: boolean;
  /** Cotação de antes do jogo. */
  odds: Odds;
  /** Aposta com a bola rolando: a cotação desta hora e se dá para apostar. Null sem ela. */
  market: LiveMarket | null;
  /** Aberto quando a página foi montada; no navegador vale o relógio. */
  open: boolean;
  closeAt: string | null;
  /** Partida em andamento: placar parcial e o relógio. */
  live: { segments: Segment[]; half: number | null; home: number; away: number } | null;
  count: number;
  total: number;
  /** A aposta deste jogador feita antes do jogo, e as feitas ao vivo. */
  mine: PlacedBet | null;
  mineLive: PlacedBet[];
  /** Latinhas que voltaram, porque o placar mudou logo depois da aposta ao vivo. */
  returned: number;
  /** Em quem este jogador pode apostar. */
  allowed: BetPick[];
  myGame: boolean;
}

/** O que vale agora: a cotação ao vivo ou, antes do jogo, a de sempre. */
const oddsNow = (g: BetGame, pick: BetPick) => (g.market?.odds ?? g.odds)[pick];

const CLOSED_LIVE = {
  gol: "Saiu um gol. As apostas reabrem em instantes, com cotação nova.",
  fim: "O jogo está no fim: as apostas ao vivo fecharam.",
};
const holdSeconds = HOLD_MS / 1000;

const nameOf = (g: BetGame, pick: BetPick) =>
  pick === "draw" ? "Empate" : pick === "home" ? g.home.name : g.away.name;

const onPickOf = (g: BetGame, pick: BetPick) =>
  pick === "draw" ? "no empate" : `em ${nameOf(g, pick)}`;

/** Quantos jogos aparecem antes do "Mostrar todos". */
const FIRST = 5;
const QUEUE = ["Agora", "Próximo", "Em seguida"];

export function BetGames({
  games,
  editionId,
  balance,
  canCollect,
  admin,
}: {
  games: BetGame[];
  editionId: number;
  /** Null: sem link de jogador, só olha. */
  balance: number | null;
  canCollect: boolean;
  admin: boolean;
}) {
  const [all, setAll] = useState(false);
  const [slip, setSlip] = useState<{ matchId: number; pick: BetPick; live: boolean } | null>(null);
  const close = useCallback(() => setSlip(null), []);
  const now = useNow();
  const isOpen = (g: BetGame) => g.market?.open ?? isStillOpen(g.open, g.closeAt, now);
  const shown = all ? games : games.slice(0, FIRST);
  const current = slip && games.find((g) => g.matchId === slip.matchId);

  return (
    <>
      <div className="bet-games">
        {shown.map((g) => (
          <GameCard
            key={g.matchId}
            game={g}
            open={isOpen(g)}
            now={now}
            canBet={balance != null}
            admin={admin}
            onPick={(pick) => setSlip({ matchId: g.matchId, pick, live: g.market != null })}
          />
        ))}
      </div>
      {shown.length < games.length && (
        <button type="button" className="btn mt-5 w-full" onClick={() => setAll(true)}>
          Mostrar todos os {games.length} jogos
        </button>
      )}
      {current && slip && balance != null && (slip.live || !current.live) && (
        <BetSlip
          key={`${slip.matchId}:${slip.pick}`}
          kicker={
            slip.pick === "draw"
              ? `Jogo ${current.number} · ${current.home.name} x ${current.away.name}`
              : `${slip.live ? "Ao vivo" : `Jogo ${current.number}`} · ${current.knockout ? "passa" : "vence"}`
          }
          name={nameOf(current, slip.pick)}
          side={slip.pick === "draw" ? null : current[slip.pick]}
          odds={oddsNow(current, slip.pick)}
          closed={
            isOpen(current)
              ? null
              : current.market?.why
                ? CLOSED_LIVE[current.market.why]
                : "As apostas deste jogo já fecharam."
          }
          mine={slip.live ? null : current.mine}
          note={
            slip.live
              ? `Se sair um gol nos próximos ${holdSeconds} segundos, as latinhas voltam. Depois disso está valendo, e não dá para desfazer.`
              : undefined
          }
          balance={balance}
          editionId={editionId}
          canCollect={canCollect}
          place={(stake, odds) =>
            placeBetAction({ matchId: slip.matchId, pick: slip.pick, stake, odds, live: slip.live })
          }
          cancel={cancelBetAction}
          close={close}
        />
      )}
    </>
  );
}

function GameStatus({ game, open, now }: { game: BetGame; open: boolean; now: number | null }) {
  if (game.live)
    return (
      <span className="bet-live">
        <LiveTag segments={game.live.segments} half={game.live.half} short />
        <b className="num">
          {game.live.home} x {game.live.away}
        </b>
      </span>
    );
  if (!open) return <span className="is-closed">Apostas fechadas</span>;
  if (game.closeAt) return <BetClock closeAt={game.closeAt} now={now} />;
  return <span>{QUEUE[game.queue] ?? game.label}</span>;
}

function Side({ side, right = false }: { side: MatchSide; right?: boolean }) {
  return (
    <span className={`bet-side ${right ? "is-right" : ""}`}>
      <Avatar name={side.name} photoUrl={side.photoUrl} avatar={side.avatar} size={40} />
      <span className="min-w-0">
        <b>{side.name}</b>
        {side.team && (
          <i>
            <TeamShield team={side.team} size={15} />
            <span className="truncate">{side.team}</span>
          </i>
        )}
      </span>
    </span>
  );
}

function GameCard({
  game,
  open,
  now,
  canBet,
  admin,
  onPick,
}: {
  game: BetGame;
  open: boolean;
  now: number | null;
  canBet: boolean;
  admin: boolean;
  onPick: (pick: BetPick) => void;
}) {
  const picks: BetPick[] = game.knockout ? ["home", "away"] : ["home", "draw", "away"];
  const { mine, mineLive, market } = game;
  return (
    <article className="bet-game" aria-label={`${game.home.name} contra ${game.away.name}`}>
      <div className="bet-game-top">
        <GameStatus game={game} open={open} now={now} />
        <span>
          Jogo {game.number}
          {game.count > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <CanIcon width={10} height={13} />
              {plural(game.count, "aposta", "apostas")}
              <span className="num">({game.total})</span>
            </>
          )}
        </span>
      </div>
      <div className="bet-duel">
        <Side side={game.home} />
        <em aria-hidden="true">x</em>
        <Side side={game.away} right />
      </div>
      {game.live && !market && <p className="bet-live-bar">Bola rolando: apostas fechadas</p>}
      {market && (
        <p className={`bet-live-bar ${market.open ? "is-open" : ""}`}>
          {market.open ? (
            "Apostas ao vivo abertas"
          ) : market.why === "gol" ? (
            <>Gol! Reabre em {countdown(market.until!, now)}</>
          ) : (
            "Fim de jogo: apostas fechadas"
          )}
        </p>
      )}
      <div className={`bet-odds ${open ? "" : "is-closed"}`} style={{ "--n": picks.length } as React.CSSProperties}>
        {picks.map((pick) => {
          const allowed = game.allowed.includes(pick);
          const odds = oddsNow(game, pick);
          // Ao vivo dá para apostar de novo: o botão só ganha um contorno.
          const isMine = !market && mine?.pick === pick;
          const again = mineLive.some((b) => b.pick === pick);
          return (
            <button
              // Recria o botão ao mudar de escolhido (repintura no Safari do iPhone).
              key={`${pick}:${isMine}`}
              type="button"
              className={
                isMine ? "is-mine" : (canBet && !allowed) || odds == null ? "is-off" : again ? "is-again" : ""
              }
              aria-pressed={canBet && !market ? isMine : undefined}
              disabled={!open || !canBet || !allowed || odds == null}
              onClick={() => onPick(pick)}
            >
              <span>{nameOf(game, pick)}</span>
              <b className="num">{odds == null ? "–" : formatOdds(odds)}</b>
            </button>
          );
        })}
      </div>
      {mine && (
        <PlacedNote
          bets={[mine]}
          label={market ? `Antes, ${onPickOf(game, mine.pick)}:` : "Você pôs"}
        />
      )}
      {picks.map((pick) => {
        const placed = mineLive.filter((b) => b.pick === pick);
        return (
          placed.length > 0 && (
            <PlacedNote key={pick} bets={placed} label={`Ao vivo, ${onPickOf(game, pick)}:`} />
          )
        );
      })}
      <Hold bets={mineLive} now={now} />
      {game.returned > 0 && (
        <p className="bet-hold" role="status">
          <CanIcon width={12} height={15} />
          Placar mudou: {game.returned === 1 ? "voltou 1 latinha" : `voltaram ${game.returned} latinhas`}
        </p>
      )}
      {game.myGame && market ? (
        <p className="bet-note">Você está jogando: sem aposta ao vivo.</p>
      ) : (
        game.myGame && !mine && open && <p className="bet-note">No seu jogo, só vale apostar em você.</p>
      )}
      {admin && !game.live && <AdminSwitch matchId={game.matchId} open={open} />}
    </article>
  );
}

/** Apostas já feitas no mesmo resultado: quanto foi, a que cotação e quanto volta. */
function PlacedNote({ bets, label }: { bets: PlacedBet[]; label: string }) {
  return (
    <p className="bet-note">
      <span className="min-w-0">
        <span className="truncate">{label}</span>{" "}
        <b className="num">{bets.reduce((sum, b) => sum + b.stake, 0)}</b>{" "}
        {bets.length === 1 ? (
          <>
            a <b className="num">{formatOdds(bets[0].odds)}</b>
          </>
        ) : (
          <span className="whitespace-nowrap">
            em {bets.length}
            <span className="max-[359px]:hidden"> apostas</span>
          </span>
        )}
      </span>
      <span>
        volta <CanIcon width={11} height={14} />{" "}
        <b className="num text-accent">{bets.reduce((sum, b) => sum + payout(b.stake, b.odds), 0)}</b>
      </span>
    </p>
  );
}

/** Apostas ao vivo recém-feitas: só valem se não sair gol em seguida. */
function Hold({ bets, now }: { bets: PlacedBet[]; now: number | null }) {
  if (now == null) return null;
  const waiting = bets.map((b) => Date.parse(b.at!) + HOLD_MS).filter((until) => until > now);
  if (waiting.length === 0) return null;
  const left = countdown(new Date(Math.max(...waiting)).toISOString(), now);
  return (
    <p className="bet-hold" role="status">
      <ClockIcon width={14} height={14} />
      {bets.length === 1
        ? `Valendo em ${left}, se não sair gol`
        : waiting.length === 1
          ? `A última vale em ${left} sem gol`
          : `As últimas ${waiting.length} valem em ${left} sem gol`}
    </p>
  );
}

/** Organizador: fecha as apostas quando a bola rola ou dá mais 2 minutos. */
function AdminSwitch({ matchId, open }: { matchId: number; open: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <p className="bet-admin">
      <button
        type="button"
        className="bet-link"
        disabled={pending}
        onClick={() =>
          start(async () => setError((await setBetsOpenAction(matchId, !open))?.error ?? null))
        }
      >
        {open ? "Fechar apostas agora" : "Reabrir por 2 minutos"}
      </button>
      {error && (
        <span role="alert" className="text-danger">
          {error}
        </span>
      )}
    </p>
  );
}
