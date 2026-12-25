"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { redrawEntryTeamAction } from "@/app/actions";
import type { EntryRedraw } from "@/lib/services";
import { useConfirm } from "./ConfirmDialog";
import { ShuffleIcon } from "./icons";
import { TeamDrawReveal } from "./TeamDrawReveal";

/**
 * Time que não tem no jogo: sorteia outro só para este participante, com a
 * roleta na tela. O servidor já grava o resultado; a roleta é o espetáculo.
 */
export function RedrawTeamButton({
  entryId,
  playerName,
  team,
}: {
  entryId: number;
  playerName: string;
  team: string;
}) {
  const [redraw, setRedraw] = useState<EntryRedraw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [ask, dialog] = useConfirm();

  const start = async () => {
    const ok = await ask({
      title: "Sortear outro time",
      message: `${team} não tem no jogo? ${playerName} ganha outro time por sorteio, e ${team} sai da lista desta edição. Jogos e placares continuam.`,
      confirmLabel: "Sortear",
    });
    if (!ok) return;
    setError(null);
    startTransition(async () => {
      const result = await redrawEntryTeamAction(entryId);
      if (result.redraw) setRedraw(result.redraw);
      else setError(result.error ?? "Não foi possível sortear.");
    });
  };

  return (
    <>
      {dialog}
      <button
        type="button"
        className="btn btn-icon"
        onClick={start}
        disabled={pending}
        title="Sortear outro time"
        aria-label={`Sortear outro time para ${playerName}`}
      >
        <ShuffleIcon width={20} height={20} />
      </button>
      {error && (
        <p role="alert" className="basis-full text-body text-danger">
          {error}
        </p>
      )}
      {redraw &&
        createPortal(
          <div className="late-draw">
            <TeamDrawReveal
              player={redraw.player}
              team={redraw.team}
              candidates={redraw.drawnFrom}
              number={1}
              total={1}
              countLabel="Novo sorteio"
              countdown
              onDone={() => setRedraw(null)}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
