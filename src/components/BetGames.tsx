"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  cancelBetAction,
  collectCansAction,
  placeBetAction,
  setBetsOpenAction,
  type ActionState,
} from "@/app/actions";
import { HANDOUT_CANS, formatOdds, payout, type BetPick, type Odds } from "@/lib/bets";
import { plural } from "@/lib/labels";
import { Avatar } from "./Avatar";
import { useDialog, useNow } from "./betHooks";
import { CanIcon, ClockIcon } from "./icons";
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
  count: number;
  total: number;
  mine: { id: number; pick: BetPick; stake: number; odds: number } | null;
  /** Em quem este jogador pode apostar. */
  allowed: BetPick[];
  myGame: boolean;
}

const cans = (n: number) => plural(n, "latinha", "latinhas");
const nameOf = (g: BetGame, pick: BetPick) =>
  pick === "draw" ? "Empate" : pick === "home" ? g.home.name : g.away.name;

/** Quantos jogos aparecem antes do "Mostrar todos". */
const FIRST = 5;
const CHIPS = [5, 10, 25, 50];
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
  const isOpen = (g: BetGame) =>
    g.closeAt == null || now == null ? g.open : Date.parse(g.closeAt) > now;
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
          game={current}
          pick={slip.pick}
          open={isOpen(current)}
          balance={balance}
          editionId={editionId}
          canCollect={canCollect}
          close={close}
        />
      )}
    </>
  );
}

function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function GameStatus({ game, open, now }: { game: BetGame; open: boolean; now: number | null }) {
  if (!open) return <span className="is-closed">Apostas fechadas</span>;
  if (game.closeAt)
    return (
      <span className="is-hot" role="timer">
        <ClockIcon width={13} height={13} />
        {now == null ? "Fecha já" : `Fecha em ${countdown(Date.parse(game.closeAt) - now)}`}
      </span>
    );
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
      {admin && <AdminSwitch matchId={game.matchId} open={open} />}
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

/** Botão de quem zerou: cata latinhas e volta ao jogo. */
export function CollectButton({ editionId, onDone }: { editionId: number; onDone?: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn btn-primary w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const state = await collectCansAction(editionId);
            if (state?.error) setError(state.error);
            else onDone?.();
          })
        }
      >
        Catar {HANDOUT_CANS} latinhas
      </button>
      {error && (
        <p role="alert" className="mt-2 text-center text-body text-danger">
          {error}
        </p>
      )}
    </>
  );
}

/** Bilhete: quantas latinhas apostar e quanto volta. */
function BetSlip({
  game,
  pick,
  open,
  balance,
  editionId,
  canCollect,
  close,
}: {
  game: BetGame;
  pick: BetPick;
  open: boolean;
  balance: number;
  editionId: number;
  canCollect: boolean;
  close: () => void;
}) {
  const router = useRouter();
  const ref = useDialog(close);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { mine } = game;
  // Trocar a aposta deste jogo libera as latinhas dela.
  const available = Math.max(0, balance + (mine?.stake ?? 0));
  const [choice, setChoice] = useState<number | "tudo">(() => {
    if (mine) return CHIPS.includes(mine.stake) ? mine.stake : "tudo";
    return available >= 10 ? 10 : available >= 5 ? 5 : "tudo";
  });
  const stake = choice === "tudo" ? available : Math.min(choice, available);
  const odds = game.odds[pick]!;
  const side = pick === "home" ? game.home : pick === "away" ? game.away : null;

  const send = (action: () => Promise<ActionState>) =>
    start(async () => {
      const state = await action();
      if (state?.error) {
        setError(state.error);
        router.refresh(); // a cotação ou o fechamento podem ter mudado
      } else close();
    });

  return createPortal(
    <div
      className="modal-backdrop bet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pending) close();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Aposta: ${nameOf(game, pick)}`}
        className="bet-slip"
      >
        <button type="button" className="bet-slip-close" aria-label="Fechar" onClick={close}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </button>
        <div className="bet-slip-pick">
          {side && <Avatar name={side.name} photoUrl={side.photoUrl} avatar={side.avatar} size={46} />}
          <span className="min-w-0 flex-1">
            <i>
              Jogo {game.number} · {side ? (game.odds.draw == null ? "passa" : "vence") : `${game.home.name} x ${game.away.name}`}
            </i>
            <b>{nameOf(game, pick)}</b>
          </span>
          <span className="num bet-slip-odd">{formatOdds(odds)}</span>
        </div>

        {!open ? (
          <p className="bet-slip-empty">As apostas deste jogo já fecharam.</p>
        ) : available === 0 ? (
          <>
            <p className="bet-slip-empty">
              {canCollect
                ? "Suas latinhas acabaram. Cate algumas e volte para o jogo."
                : "Suas latinhas estão todas em jogo. Espere um resultado ou desfaça uma aposta."}
            </p>
            {canCollect && <CollectButton editionId={editionId} onDone={() => setChoice(10)} />}
          </>
        ) : (
          <>
            <p className="bet-slip-label">
              Quantas latinhas?
              <span>
                Você tem <b className="num">{available}</b>
              </span>
            </p>
            <div className="bet-chips">
              {[...CHIPS, "tudo" as const].map((c) => (
                <button
                  key={`${c}:${choice === c}`}
                  type="button"
                  className="num"
                  aria-pressed={choice === c}
                  aria-label={c === "tudo" ? `Tudo: ${cans(available)}` : cans(c)}
                  disabled={c !== "tudo" && c > available}
                  onClick={() => {
                    setChoice(c);
                    setError(null);
                  }}
                >
                  {c === "tudo" ? "Tudo" : c}
                </button>
              ))}
            </div>
            <p className="bet-slip-back">
              Se der certo, volta
              <b className="num">
                <CanIcon width={20} height={25} />
                {payout(stake, odds)}
              </b>
            </p>
            <button
              type="button"
              className="btn btn-primary w-full"
              disabled={pending || stake < 1}
              onClick={() => send(() => placeBetAction({ matchId: game.matchId, pick, stake, odds }))}
            >
              {mine ? `Trocar para ${cans(stake)}` : `Apostar ${cans(stake)}`}
            </button>
            {mine && (
              <button
                type="button"
                className="bet-link mx-auto mt-3 block"
                disabled={pending}
                onClick={() => send(() => cancelBetAction(mine.id))}
              >
                Desfazer aposta
              </button>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="mt-3 text-center text-body font-bold text-danger">
            {error}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
