"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { plural } from "@/lib/labels";
import { Arcade } from "./Arcade";
import { SwapIcon } from "./icons";
import { PlayerCardBody, searchPlayers, type PlayerItem } from "./PlayersList";

/**
 * Troca de um dos lados do confronto: o botão ao lado do jogador abre a lista
 * de cartas com pesquisa; tocar numa carta leva ao novo confronto.
 */
export function RivalrySwap({
  side,
  current,
  other,
  players,
}: {
  side: "a" | "b";
  current: number;
  other: number;
  players: PlayerItem[];
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const currentName = players.find((p) => p.id === current)?.name ?? "";
  return (
    <>
      <button
        type="button"
        className={`rivalry-swap is-${side}`}
        onClick={() => setOpen(true)}
        aria-label={`Trocar ${currentName}`}
        title={`Trocar ${currentName}`}
      >
        <SwapIcon width={18} height={18} />
      </button>
      {open && (
        <SwapDialog
          side={side}
          current={current}
          other={other}
          players={players}
          currentName={currentName}
          close={close}
        />
      )}
    </>
  );
}

function SwapDialog({
  side,
  current,
  other,
  players,
  currentName,
  close,
}: {
  side: "a" | "b";
  current: number;
  other: number;
  players: PlayerItem[];
  currentName: string;
  close: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { words, shown } = searchPlayers(players, query);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    // a página de trás não rola com a janela aberta
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [close]);

  const choose = (id: number) => {
    router.push(side === "a" ? `/confronto/${id}/${other}` : `/confronto/${other}/${id}`);
    close();
  };

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="swap-title"
        className="card modal-window swap-window"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="swap-title" className="heading">
            <Arcade>{`Trocar ${currentName}`}</Arcade>
          </h2>
          <button type="button" className="btn-hud shrink-0" onClick={close} aria-label="Fechar">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <label className="mt-4 block">
          <span className="sr-only">Pesquisar jogador</span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar jogador"
            autoComplete="off"
            className="field"
          />
        </label>
        <p className="mt-2 text-[13px] font-bold text-muted" aria-live="polite">
          {words.length === 0
            ? `${plural(players.length, "jogador", "jogadores")} · escolha quem entra no lugar`
            : shown.length === 0
              ? "Nenhum jogador encontrado."
              : `${shown.length} de ${plural(players.length, "jogador", "jogadores")}`}
        </p>

        <div className="swap-grid">
          {shown.map((p) => {
            const tag = p.id === current ? "Atual" : p.id === other ? "Adversário" : null;
            return (
              <button
                key={p.id}
                type="button"
                className={`player-card tier-${p.tier} ${tag ? "is-locked" : ""}`}
                disabled={tag != null}
                onClick={() => choose(p.id)}
                title={tag ? `${p.name} (${tag.toLowerCase()})` : p.detail}
              >
                <PlayerCardBody p={p} compact />
                {tag && <span className="swap-tag">{tag}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
