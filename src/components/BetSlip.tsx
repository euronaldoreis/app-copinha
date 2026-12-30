"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { collectCansAction, type ActionState } from "@/app/actions";
import { HANDOUT_CANS, formatOdds, payout } from "@/lib/bets";
import { plural } from "@/lib/labels";
import { Avatar } from "./Avatar";
import { useDialog } from "./betHooks";
import { CanIcon } from "./icons";
import type { MatchSide } from "./TeamShield";

const CHIPS = [5, 10, 25, 50];
const cans = (n: number) => plural(n, "latinha", "latinhas");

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

/** Bilhete: quantas latinhas apostar e quanto volta. Serve para jogo e para campeão. */
export function BetSlip({
  kicker,
  name,
  side,
  odds,
  closed,
  mine,
  balance,
  editionId,
  canCollect,
  allInNote,
  note,
  place,
  cancel,
  close,
}: {
  kicker: string;
  name: string;
  /** Null no empate. */
  side: MatchSide | null;
  /** Null: resultado quase certo, sem aposta. */
  odds: number | null;
  /** Por que não dá mais para apostar, ou null. */
  closed: string | null;
  /** Aposta que esta substitui. */
  mine: { id: number; stake: number } | null;
  balance: number;
  editionId: number;
  canCollect: boolean;
  /** Aviso para quem vai apostar tudo. */
  allInNote?: string;
  /** Aviso antes de confirmar. */
  note?: string;
  place: (stake: number, odds: number) => Promise<ActionState>;
  cancel: (betId: number) => Promise<ActionState>;
  close: () => void;
}) {
  const router = useRouter();
  const ref = useDialog(close);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Trocar a aposta libera as latinhas dela.
  const available = Math.max(0, balance + (mine?.stake ?? 0));
  const [choice, setChoice] = useState<number | "tudo">(() => {
    if (mine) return CHIPS.includes(mine.stake) ? mine.stake : "tudo";
    return available >= 10 ? 10 : available >= 5 ? 5 : "tudo";
  });
  const stake = choice === "tudo" ? available : Math.min(choice, available);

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
        aria-label={`Aposta: ${name}`}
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
            <i>{kicker}</i>
            <b>{name}</b>
          </span>
          <span className="num bet-slip-odd">{odds == null ? "–" : formatOdds(odds)}</span>
        </div>

        {closed || odds == null ? (
          <p className="bet-slip-empty">
            {closed ?? "Esse resultado já está quase certo: não dá mais para apostar nele."}
          </p>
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
            {note && <p className="bet-slip-note">{note}</p>}
            {allInNote && stake === available && <p className="bet-slip-note">{allInNote}</p>}
            <button
              type="button"
              className="btn btn-primary w-full"
              disabled={pending || stake < 1}
              onClick={() => send(() => place(stake, odds))}
            >
              {mine ? `Trocar para ${cans(stake)}` : `Apostar ${cans(stake)}`}
            </button>
            {mine && (
              <button
                type="button"
                className="bet-link mx-auto mt-3 block"
                disabled={pending}
                onClick={() => send(() => cancel(mine.id))}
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
