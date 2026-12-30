"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  redrawSharedTeamAction,
  setOneTeamAction,
  setSharedTeamAction,
} from "@/app/actions";
import type { SharedDraw } from "@/lib/services";
import { useConfirm } from "./ConfirmDialog";
import { ActionForm, SubmitButton } from "./forms";
import { CheckIcon, PeopleIcon, SaveIcon, ShuffleIcon, ShirtIcon } from "./icons";
import { TeamAutocomplete } from "./TeamAutocomplete";
import type { ChoicePlayer } from "./TeamChoiceAdmin";
import { TeamDrawReveal } from "./TeamDrawReveal";

/** Modo do sorteio dos times: um para cada jogador ou um só, para todos. */
export function DrawModeSwitch({
  editionId,
  oneTeam,
  hasTeams,
}: {
  editionId: number;
  oneTeam: boolean;
  /** Já há time com alguém: mudar o modo apaga. */
  hasTeams: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm();
  const choose = async (next: boolean) => {
    if (next === oneTeam) return;
    if (
      hasTeams &&
      !(await ask({
        title: "Mudar o modo",
        message: "Os times que já estão com os jogadores saem, para um novo sorteio.",
        confirmLabel: "Mudar",
        danger: true,
      }))
    )
      return;
    start(async () => setError((await setOneTeamAction(editionId, next))?.error ?? null));
  };
  const options = [
    { value: false, label: "Um para cada", Icon: ShirtIcon },
    { value: true, label: "Um para todos", Icon: PeopleIcon },
  ];
  return (
    <div className="flex flex-col items-start gap-2">
      {dialog}
      <span className="label !mb-0">Sorteio dos times</span>
      <div className="st-switch" role="group" aria-label="Modo do sorteio dos times">
        {options.map(({ value, label, Icon }) => (
          <button
            key={label}
            type="button"
            className="gap-1.5 whitespace-nowrap max-[369px]:!px-2 max-[369px]:!text-[11px] max-[369px]:!tracking-normal"
            aria-pressed={oneTeam === value}
            disabled={pending}
            onClick={() => choose(value)}
          >
            <Icon width={17} height={17} className="hidden min-[370px]:block" />
            {label}
          </button>
        ))}
      </div>
      <p className="text-[13px] font-bold text-muted">
        {oneTeam
          ? "Sai um time só, e todos jogam com ele."
          : "Cada jogador ganha um time diferente."}
      </p>
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Revelação do time de todos, por cima da tela. */
export function SharedReveal({
  players,
  draw,
  label,
  onDone,
}: {
  players: ChoicePlayer[];
  draw: SharedDraw;
  label: string;
  onDone: () => void;
}) {
  return createPortal(
    <div className="late-draw">
      <TeamDrawReveal
        everyone={players}
        team={draw.team}
        candidates={draw.drawnFrom}
        countLabel={label}
        countdown
        onDone={onDone}
      />
    </div>,
    document.body,
  );
}

/** Time de todos: escrever outro à mão ou, se ele não tem no jogo, sortear. */
export function SharedTeamControls({
  editionId,
  team,
  knownTeams,
  players,
  canRedraw,
}: {
  editionId: number;
  team: string | null;
  knownTeams: string[];
  players: ChoicePlayer[];
  /** Edição em andamento: dá para sortear outro time. */
  canRedraw: boolean;
}) {
  const [value, setValue] = useState(team ?? "");
  const [draw, setDraw] = useState<SharedDraw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm();
  const saved = team != null && value.trim() === team;

  const redraw = async () => {
    const ok = await ask({
      title: "Sortear outro time",
      message: `${team} não tem no jogo? Sai outro time para todos, e ${team} sai da lista desta edição. Jogos e placares continuam.`,
      confirmLabel: "Sortear",
    });
    if (!ok) return;
    setError(null);
    start(async () => {
      const result = await redrawSharedTeamAction(editionId);
      if (!result.shared) setError(result.error ?? "Não foi possível sortear.");
      else if (!result.shared.onTv) setDraw(result.shared);
    });
  };

  return (
    <div className="flex flex-col gap-2">
      {dialog}
      <span className="label !mb-0">Time de todos</span>
      <div className="flex items-center gap-2">
        <ActionForm action={setSharedTeamAction} className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
          <input type="hidden" name="editionId" value={editionId} />
          <TeamAutocomplete
            name="team"
            value={value}
            onChange={setValue}
            options={knownTeams}
            taken={[]}
            ariaLabel="Time de todos"
            className="min-w-0 flex-1 sm:w-56 sm:flex-none"
          />
          <SubmitButton
            className={saved ? "btn btn-icon btn-primary" : "btn btn-icon"}
            title={saved ? "Time salvo" : "Salvar"}
          >
            {saved ? <CheckIcon /> : <SaveIcon />}
            <span className="sr-only">{saved ? "Time salvo" : "Salvar"}</span>
          </SubmitButton>
        </ActionForm>
        {canRedraw && team && (
          <button
            type="button"
            className="btn btn-icon"
            onClick={redraw}
            disabled={pending}
            title="Sortear outro time"
            aria-label="Sortear outro time para todos"
          >
            <ShuffleIcon width={20} height={20} />
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
      {draw && (
        <SharedReveal players={players} draw={draw} label="Novo sorteio" onDone={() => setDraw(null)} />
      )}
    </div>
  );
}
