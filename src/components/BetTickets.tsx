"use client";

import { useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { formatOdds, payout, signed, type BetStatus } from "@/lib/bets";
import { plural } from "@/lib/labels";
import type { AvatarLook } from "@/lib/sprite";
import { Avatar } from "./Avatar";
import { useDialog } from "./betHooks";
import { CanIcon } from "./icons";

export interface Ticket {
  id: number;
  status: BetStatus;
  /** Aposta no campeão. */
  title: boolean;
  /** Em quem apostou (null = empate). */
  pick: { name: string; photoUrl: string | null; avatar: AvatarLook | null } | null;
  /** "Jogo 24 · contra Nascimento" */
  about: string;
  /** Placar, se já saiu: "2 x 1". */
  score: string | null;
  /** Por que foi devolvida (só nas apostas ao vivo). */
  why?: string;
  stake: number;
  odds: number;
}

const LABEL: Record<BetStatus, string> = {
  aberta: "Em jogo",
  ganhou: "Ganhou",
  perdeu: "Perdeu",
  devolvida: "Devolvida",
};

/** Bilhetes do jogador: os que estão em jogo primeiro, depois os mais novos. */
export function BetTickets({ tickets }: { tickets: Ticket[] }) {
  return (
    <ul className="bet-tickets">
      {tickets.map((t) => (
        <li key={t.id} className={`bet-ticket is-${t.status}`}>
          {t.pick ? (
            <Avatar name={t.pick.name} photoUrl={t.pick.photoUrl} avatar={t.pick.avatar} size={42} />
          ) : (
            <span className="bet-ticket-draw" aria-hidden="true">
              =
            </span>
          )}
          <span className="min-w-0 flex-1">
            <b>{t.pick?.name ?? "Empate"}</b>
            <i>
              {t.about}
              {t.score && <span className="num"> · {t.score}</span>}
            </i>
            <i>
              <span className="num">{t.stake}</span> a{" "}
              <span className="num">{formatOdds(t.odds)}</span>
            </i>
            {t.why && <i>{t.why}</i>}
          </span>
          <span className="bet-ticket-end">
            <span className="bet-ticket-tag">{LABEL[t.status]}</span>
            <b className="num">
              <CanIcon width={13} height={16} />
              {t.status === "perdeu"
                ? signed(-t.stake)
                : t.status === "devolvida"
                  ? t.stake
                  : payout(t.stake, t.odds)}
            </b>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Aviso do resultado: aparece uma vez por aposta decidida, neste aparelho.

const EVENT = "lixos-bet-visto";
/** Sem armazenamento no navegador, vale só até sair da página. */
const memory = new Map<string, string>();

function read(key: string) {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // segue só na memória
  }
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (tick: () => void) => {
  window.addEventListener(EVENT, tick);
  return () => window.removeEventListener(EVENT, tick);
};

/** Janela com o que saiu desde a última visita: bilhete premiado ou prejuízo. */
export function BetResult({ tickets, storageKey }: { tickets: Ticket[]; storageKey: string }) {
  const seen = useSyncExternalStore(
    subscribe,
    () => read(storageKey),
    () => null,
  );
  const decided = tickets.filter((t) => t.status === "ganhou" || t.status === "perdeu");
  const keys = decided.map((t) => `${t.id}:${t.status}`);
  const known = new Set(seen?.split(",") ?? []);
  const fresh = decided.filter((t) => !known.has(`${t.id}:${t.status}`));
  const all = keys.join(",");
  const close = useCallback(() => write(storageKey, all), [storageKey, all]);
  if (seen == null || fresh.length === 0) return null;
  return <ResultDialog fresh={fresh} close={close} />;
}

function ResultDialog({ fresh, close }: { fresh: Ticket[]; close: () => void }) {
  const ref = useDialog(close);
  const won = fresh.filter((t) => t.status === "ganhou");
  const lost = fresh.filter((t) => t.status === "perdeu");
  const back = won.reduce((sum, t) => sum + payout(t.stake, t.odds), 0);
  const gone = lost.reduce((sum, t) => sum + t.stake, 0);
  const win = won.length > 0;
  const who = (t: Ticket) => (t.title ? `${t.pick?.name} campeão` : (t.pick?.name ?? "empate"));
  const detail = win
    ? won.length === 1
      ? `Você tinha ${plural(won[0].stake, "latinha", "latinhas")} em ${who(won[0])}, a ${formatOdds(won[0].odds)}.`
      : `Você acertou ${won.length} apostas.`
    : lost.length === 1
      ? `Você tinha apostado em ${who(lost[0])}, a ${formatOdds(lost[0].odds)}.`
      : `Você errou ${lost.length} apostas.`;

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="bet-result-title"
        aria-describedby="bet-result-text"
        className={`bet-result ${win ? "is-win" : ""}`}
      >
        {win && (
          <span className="bet-rain" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <CanIcon
                key={i}
                // espalha as quedas no tempo sem sorteio, igual no servidor e no navegador
                style={{ left: `${4 + i * 8}%`, animationDelay: `${150 + ((i * 397) % 1300)}ms` }}
              />
            ))}
          </span>
        )}
        <h2 id="bet-result-title">
          {won.some((t) => t.title) ? "Cravou o campeão" : win ? "Bilhete premiado" : "Foi pro lixo"}
        </h2>
        <p className="num bet-result-value">
          <CanIcon width={34} height={42} />
          {signed(win ? back : -gone)}
        </p>
        <p id="bet-result-text" className="bet-result-text">
          {detail}
          {win && lost.length > 0 && ` Perdeu ${plural(gone, "latinha", "latinhas")} em outras.`}
        </p>
        <button type="button" className="btn btn-primary mt-5 w-full" onClick={close}>
          {win ? "Boa" : "Segue o jogo"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
