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
  /** Com a bola rolando: a cotação desta hora e se dá para apostar. */
  market: LiveMarket | null;
  /** Aberto quando a página foi montada; no navegador vale o relógio. */
  open: boolean;
  closeAt: string | null;
  /** Partida em andamento: placar parcial e o relógio. */
  live: { segments: Segment[]; home: number; away: number } | null;
  count: number;
  total: number;
  /** A aposta deste jogador feita antes do jogo, e a feita ao vivo. */
  mine: PlacedBet | null;
  mineLive: PlacedBet | null;
  /** Latinhas que voltaram da aposta ao vivo, porque o placar mudou logo depois dela. */
  returned: number | null;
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
            onPick={(pick) => setSlip({ matchId: g.matchId, pick, live: g.live != null })}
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
        <LiveTag segments={game.live.segments} short />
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
  // Com a bola rolando, a escolha em destaque é a da aposta ao vivo.
  const chosen = game.live ? mineLive : mine;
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
      {market && !mineLive && (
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
          const isMine = chosen?.pick === pick;
          return (
            <button
              // Recria o botão ao mudar de escolhido (repintura no Safari do iPhone).
              key={`${pick}:${isMine}`}
              type="button"
              className={isMine ? "is-mine" : (canBet && !allowed) || odds == null ? "is-off" : ""}
              aria-pressed={canBet ? isMine : undefined}
              disabled={!open || !canBet || !allowed || odds == null || mineLive != null}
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
          bet={mine}
          label={game.live ? `Antes, em ${nameOf(game, mine.pick)}:` : "Você pôs"}
        />
      )}
      {mineLive && <PlacedNote bet={mineLive} label={`Ao vivo, em ${nameOf(game, mineLive.pick)}:`} />}
      {mineLive && <Hold at={mineLive.at!} now={now} />}
      {!mineLive && game.returned != null && (
        <p className="bet-hold" role="status">
          <CanIcon width={12} height={15} />
          Placar mudou: {game.returned === 1 ? "voltou 1 latinha" : `voltaram ${game.returned} latinhas`}
        </p>
      )}
      {game.myGame && game.live ? (
        <p className="bet-note">Você está jogando: sem aposta ao vivo.</p>
      ) : (
        game.myGame && !mine && open && <p className="bet-note">No seu jogo, só vale apostar em você.</p>
      )}
      {admin && !game.live && <AdminSwitch matchId={game.matchId} open={open} />}
    </article>
  );
}

/** Uma aposta já feita: quanto foi, a que cotação e quanto volta. */
function PlacedNote({ bet, label }: { bet: PlacedBet; label: string }) {
  return (
    <p className="bet-note">
      <span className="min-w-0">
        <span className="truncate">{label}</span> <b className="num">{bet.stake}</b> a{" "}
        <b className="num">{formatOdds(bet.odds)}</b>
      </span>
      <span>
        volta <CanIcon width={11} height={14} />{" "}
        <b className="num text-accent">{payout(bet.stake, bet.odds)}</b>
      </span>
    </p>
  );
}

/** Aposta ao vivo recém-feita: só vale se não sair gol em seguida. */
function Hold({ at, now }: { at: string; now: number | null }) {
  const until = new Date(Date.parse(at) + HOLD_MS).toISOString();
  if (now == null || Date.parse(until) <= now) return null;
  return (
    <p className="bet-hold" role="status">
      <ClockIcon width={14} height={14} />
      Valendo em {countdown(until, now)}, se não sair gol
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
