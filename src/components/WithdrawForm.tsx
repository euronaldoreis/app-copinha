"use client";

import { useState } from "react";
import { undoWithdrawalAction, withdrawEntryAction } from "@/app/actions";
import { WALKOVER_GOALS } from "@/lib/tournament";
import { ActionForm, SubmitButton } from "./forms";

export interface WithdrawPlayer {
  entryId: number;
  name: string;
  stage: "grupo" | "mata";
  /** Jogos que faltam e viram W.O. */
  pending: number;
  /** Adversário do próximo jogo do mata-mata, se já houver. */
  opponent: string | null;
  /** Quem pode entrar na vaga dele no mata-mata. */
  substitute: string | null;
  /** Edição já encerrada: só registra, nada muda nos jogos. */
  past?: boolean;
}

/**
 * Saída de um jogador no meio da edição: explica o que acontece com os jogos
 * dele e, se ele já estava classificado, deixa escolher entre passar a vaga
 * para o próximo da classificação ou dar o W.O. para o adversário.
 */
export function WithdrawForm({
  players,
  left,
  knockout,
}: {
  /** Quem ainda está na disputa. */
  players: WithdrawPlayer[];
  /** Quem já saiu. */
  left: { entryId: number; name: string; replacedBy: string | null; justAMark: boolean }[];
  /** A edição tem mata-mata depois dos grupos (ou da liga). */
  knockout: boolean;
}) {
  const [chosen, setChosen] = useState("");
  const player = players.find((p) => String(p.entryId) === chosen);
  const [mode, setMode] = useState<"substituto" | "wo">("substituto");
  const swap = player?.substitute != null && mode === "substituto";

  const walkover = player?.opponent
    ? `${player.opponent} vence por W.O.`
    : "O adversário vence por W.O.";
  const effect = !player
    ? null
    : player.past
      ? `${player.name} se classificou e não jogou o mata-mata; ${player.substitute} entrou na vaga. A tabela passa a mostrar que ${player.name} desistiu. Jogos, placares e colocações não mudam.`
      : player.stage === "grupo"
        ? `${
            player.pending === 0
              ? "Ele já fez todos os jogos dele"
              : `${player.pending === 1 ? "O jogo que falta vira vitória do adversário" : `Os ${player.pending} jogos que faltam viram vitória dos adversários`} por W.O. (${WALKOVER_GOALS} a 0)`
          }. Os placares já lançados continuam. ${player.name} vai para o fim da tabela${
            knockout ? " e, se fosse se classificar, a vaga fica com o próximo" : ""
          }.`
        : player.pending === 0
          ? `${player.name} não poderá mais ser escolhido para a repescagem.`
          : swap
            ? `${player.substitute} joga no lugar de ${player.name}. Os outros confrontos não mudam.`
            : `${walkover} Os placares já lançados continuam.`;

  return (
    <div className="flex flex-col gap-4">
      {players.length > 0 && (
        <ActionForm
          // recomeça depois de cada saída
          key={left.map((l) => l.entryId).join(",")}
          action={withdrawEntryAction}
          className="flex flex-col gap-3"
        >
          <label>
            <span className="label">Quem saiu</span>
            <select
              name="entryId"
              className="field"
              value={player ? chosen : ""}
              onChange={(e) => {
                setChosen(e.target.value);
                setMode("substituto");
              }}
              required
            >
              <option value="">Escolha o jogador</option>
              {players.map((p) => (
                <option key={p.entryId} value={p.entryId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {player?.substitute && !player.past && (
            <fieldset>
              <legend className="label">A vaga no mata-mata</legend>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ["substituto", `Entra ${player.substitute}, o próximo`],
                    ["wo", "W.O. para o adversário"],
                  ] as const
                ).map(([value, text]) => (
                  <label
                    key={value}
                    className="chip cursor-pointer has-checked:bg-wash has-checked:font-semibold has-checked:text-ink"
                  >
                    <input
                      type="radio"
                      name="slot"
                      value={value}
                      checked={mode === value}
                      onChange={() => setMode(value)}
                      className="sr-only"
                    />
                    {text}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {effect && <p className="text-body text-muted">{effect}</p>}
          {player && (
            <div>
              <SubmitButton
                className="btn btn-danger"
                confirm={`Registrar a saída de ${player.name}? ${effect}`}
              >
                Registrar saída
              </SubmitButton>
            </div>
          )}
        </ActionForm>
      )}
      {left.length > 0 && (
        <div>
          <p className="label">Já saíram</p>
          <ul className="flex flex-col gap-2">
            {left.map((l) => (
              <li key={l.entryId} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate font-black">{l.name}</span>
                  {l.replacedBy && (
                    <span className="block text-[13px] text-muted">
                      {l.replacedBy} entrou na vaga
                    </span>
                  )}
                </span>
                <ActionForm action={undoWithdrawalAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="entryId" value={l.entryId} />
                  <SubmitButton
                    className="btn"
                    confirm={
                      l.justAMark
                        ? `Tirar a marca de desistência de ${l.name}? Jogos e placares não mudam.`
                        : `Desfazer a saída de ${l.name}? Os W.O. dele voltam a ser jogos por jogar${
                            l.replacedBy ? ` e a vaga de ${l.replacedBy} volta para ele` : ""
                          }.`
                    }
                  >
                    Desfazer saída
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
