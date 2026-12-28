"use client";

import { useCallback, useState, useTransition } from "react";
import { cancelBetAction, placeBetAction, setBetsOpenAction } from "@/app/actions";
import { formatOdds, payout, type BetPick, type Odds } from "@/lib/bets";
import { plural } from "@/lib/labels";
import type { Segment } from "@/lib/live";
import { Avatar } from "./Avatar";
import { BetClock, isStillOpen, useNow } from "./betHooks";
import { BetSlip } from "./BetSlip";
import { CanIcon } from "./icons";
import { LiveTag } from "./LiveParts";
import { TeamShield, type MatchSide } from "./TeamShield";

export interface BetGame {
  matchId: number;
  number: number;
  label: string;
  /** Quantos jogos faltam até ele: 0 é o da vez. */
  queue: number;
  home: MatchSide;
  away: MatchSide;
  odds: Odds;
  /** Aberto quando a página foi montada; no navegador vale o relógio. */
  open: boolean;
  closeAt: string | null;
  /** Partida em andamento: placar parcial e o relógio. */
  live: { segments: Segment[]; home: number; away: number } | null;
  count: number;
  total: number;
  mine: { id: number; pick: BetPick; stake: number; odds: number } | null;
  /** Em quem este jogador pode apostar. */
  allowed: BetPick[];
  myGame: boolean;
}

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
  const [slip, setSlip] = useState<{ matchId: number; pick: BetPick } | null>(null);
  const close = useCallback(() => setSlip(null), []);
  const now = useNow();
  const isOpen = (g: BetGame) => isStillOpen(g.open, g.closeAt, now);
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
            onPick={(pick) => setSlip({ matchId: g.matchId, pick })}
          />
        ))}
      </div>
      {shown.length < games.length && (
        <button type="button" className="btn mt-5 w-full" onClick={() => setAll(true)}>
          Mostrar todos os {games.length} jogos
        </button>
      )}
      {current && slip && balance != null && (
        <BetSlip
          key={`${slip.matchId}:${slip.pick}`}
          kicker={
            slip.pick === "draw"
              ? `Jogo ${current.number} · ${current.home.name} x ${current.away.name}`
              : `Jogo ${current.number} · ${current.odds.draw == null ? "passa" : "vence"}`
          }
          name={nameOf(current, slip.pick)}
          side={slip.pick === "draw" ? null : current[slip.pick]}
          odds={current.odds[slip.pick]!}
          closed={isOpen(current) ? null : "As apostas deste jogo já fecharam."}
          mine={current.mine}
          balance={balance}
          editionId={editionId}
          canCollect={canCollect}
          place={(stake, odds) =>
            placeBetAction({ matchId: slip.matchId, pick: slip.pick, stake, odds })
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
  const picks: BetPick[] = game.odds.draw == null ? ["home", "away"] : ["home", "draw", "away"];
  const { mine } = game;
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
      <div className={`bet-odds ${open ? "" : "is-closed"}`} style={{ "--n": picks.length } as React.CSSProperties}>
        {picks.map((pick) => {
          const allowed = game.allowed.includes(pick);
          return (
            <button
              // Recria o botão ao mudar de escolhido (repintura no Safari do iPhone).
              key={`${pick}:${mine?.pick === pick}`}
              type="button"
              className={mine?.pick === pick ? "is-mine" : canBet && !allowed ? "is-off" : ""}
              aria-pressed={canBet ? mine?.pick === pick : undefined}
              disabled={!open || !canBet || !allowed}
              onClick={() => onPick(pick)}
            >
              <span>{nameOf(game, pick)}</span>
              <b className="num">{formatOdds(game.odds[pick]!)}</b>
            </button>
          );
        })}
      </div>
      {mine ? (
        <p className="bet-note">
          <span>
            Você pôs <b className="num">{mine.stake}</b> a{" "}
            <b className="num">{formatOdds(mine.odds)}</b>
          </span>
          <span>
            volta <CanIcon width={11} height={14} />{" "}
            <b className="num text-accent">{payout(mine.stake, mine.odds)}</b>
          </span>
        </p>
      ) : (
        game.myGame && open && <p className="bet-note">No seu jogo, só vale apostar em você.</p>
      )}
      {admin && !game.live && <AdminSwitch matchId={game.matchId} open={open} />}
    </article>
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
