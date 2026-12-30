"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { drawSharedTeamAction, drawTeamsAction, redoTeamDrawAction } from "@/app/actions";
import { Arcade } from "./Arcade";
import { useConfirm } from "./ConfirmDialog";
import type { DrawAssignment, SharedDraw } from "@/lib/services";
import { ShuffleIcon } from "./icons";
import { SharedReveal } from "./SharedTeam";
import type { ChoicePlayer } from "./TeamChoiceAdmin";

/**
 * Sorteio dos times. O servidor sorteia e grava tudo de uma vez; a revelação,
 * um participante por vez, é só o espetáculo.
 */
export function DrawPanel({
  editionId,
  hasTeams,
  oneTeam = false,
  players = [],
  redo = false,
}: {
  editionId: number;
  hasTeams: boolean;
  /** O sorteio tira um time só, para todos. */
  oneTeam?: boolean;
  /** Quem aparece na revelação do time de todos. */
  players?: ChoicePlayer[];
  /** Tabela já gerada: embaralha os times sem mexer em grupos e jogos. */
  redo?: boolean;
}) {
  const [draw, setDraw] = useState<DrawAssignment[] | null>(null);
  const [shared, setShared] = useState<SharedDraw | null>(null);
  const [step, setStep] = useState(0);
  const [revealed, setRevealed] = useState(false);
  // Sorteio que veio da escolha dos times: quem revela é a TV dela.
  const [onTv, setOnTv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [ask, dialog] = useConfirm();

  const start = async () => {
    if (
      hasTeams &&
      !(await ask({
        message: oneTeam
          ? `Sortear outro time para todos?${redo ? " Grupos e jogos continuam como estão." : ""}`
          : redo
          ? "Sortear de novo os times de todos os participantes? Grupos e jogos continuam como estão."
          : "Sortear de novo? Os times atuais serão trocados.",
        confirmLabel: "Sortear de novo",
        danger: true,
      }))
    )
      return;
    setError(null);
    setOnTv(false);
    startTransition(async () => {
      const result: {
        error?: string;
        draw?: DrawAssignment[];
        shared?: SharedDraw;
        onTv?: boolean;
      } = await (redo
        ? redoTeamDrawAction(editionId)
        : oneTeam
          ? drawSharedTeamAction(editionId)
          : drawTeamsAction(editionId));
      if (result.error || !(result.draw || result.shared)) {
        setError(result.error ?? "Não foi possível sortear.");
        return;
      }
      if (result.onTv) {
        setOnTv(true);
        return;
      }
      if (!result.draw) {
        setShared(result.shared ?? null);
        return;
      }
      setStep(0);
      setRevealed(false);
      setDraw(result.draw);
    });
  };

  const current = draw?.[step];
  const last = draw != null && step === draw.length - 1;

  return (
    <>
      {dialog}
      <button type="button" className="btn" onClick={start} disabled={pending}>
        <ShuffleIcon width={18} height={18} />
        {pending
          ? "Sorteando..."
          : redo
            ? "Refazer sorteio"
            : hasTeams
              ? "Sortear de novo"
              : oneTeam
                ? "Sortear o time"
                : "Sortear times"}
      </button>
      {error && (
        <p role="alert" className="basis-full text-body text-danger">
          {error}
        </p>
      )}

      {onTv && (
        <p role="status" className="basis-full text-body text-muted">
          {oneTeam ? "Time de todos sorteado de novo." : "Times sorteados de novo."}{" "}
          <Link href={`/edicoes/${editionId}/escolha/tv`} target="_blank" className="text-accent underline">
            A TV do sorteio
          </Link>{" "}
          {oneTeam ? "revela" : "revela um por um"}, se já estiver aberta.
        </p>
      )}

      {shared && (
        <SharedReveal
          players={players}
          draw={shared}
          label={redo ? "Novo sorteio" : "Um time para todos"}
          onDone={() => setShared(null)}
        />
      )}

      {draw && current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sorteio dos times"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-10 bg-canvas px-6"
        >
          <p className="num text-body text-muted">
            {step + 1} de {draw.length}
          </p>
          <div className="flex min-h-40 flex-col items-center gap-4 text-center">
            <p className="text-title">
              <Arcade>{current.playerName}</Arcade>
            </p>
            {revealed ? (
              <p
                key={current.entryId}
                className="animate-reveal text-title text-accent"
              >
                <Arcade>{current.teamName}</Arcade>
              </p>
            ) : (
              <p className="blink font-pixel text-[16px] uppercase text-accent">
                vai jogar com...
              </p>
            )}
          </div>
          <div className="flex flex-col items-center gap-2">
            {!revealed ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setRevealed(true)}
                autoFocus
              >
                Revelar time
              </button>
            ) : last ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setDraw(null)}
              >
                Concluir sorteio
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setStep(step + 1);
                  setRevealed(false);
                }}
              >
                Próximo
              </button>
            )}
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setDraw(null)}
            >
              Pular e ver todos
            </button>
          </div>
        </div>
      )}
    </>
  );
}
