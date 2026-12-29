"use client";

import { useState } from "react";
import { undoWithdrawalAction, withdrawEntriesAction } from "@/app/actions";
import { joinNames, plural } from "@/lib/labels";
import {
  WALKOVER_GOALS,
  planWithdrawals,
  type EntryLike,
  type MatchLike,
  type WithdrawalStep,
} from "@/lib/tournament";
import { ActionForm, SubmitButton } from "./forms";

type WithdrawEntry = EntryLike & { name: string; replacedBy: number | null };

/**
 * Saída de um ou mais jogadores no meio da edição: marca quem saiu, explica o
 * que acontece com os jogos de cada um e, para quem já estava classificado,
 * deixa escolher entre passar a vaga ao próximo da classificação ou dar o W.O.
 */
export function WithdrawForm({
  editionId,
  entries,
  matches,
  canLeave,
  left,
  knockout,
  over,
}: {
  editionId: number;
  entries: WithdrawEntry[];
  matches: MatchLike[];
  /** Quem ainda pode sair, na ordem da lista. */
  canLeave: number[];
  /** Quem já saiu. */
  left: { entryId: number; name: string; replacedBy: string | null; justAMark: boolean }[];
  /** A edição tem mata-mata depois dos grupos (ou da liga). */
  knockout: boolean;
  /** Edição já encerrada: só registra, nada muda nos jogos. */
  over: boolean;
}) {
  const [marked, setMarked] = useState<number[]>([]);
  // Quem fica no W.O. mesmo tendo quem entre na vaga.
  const [walkover, setWalkover] = useState<number[]>([]);
  // Edição encerrada: quantos jogos do fim dos grupos cada um não fez.
  const [missed, setMissed] = useState<Record<number, number>>({});

  const picked = canLeave.filter((id) => marked.includes(id));
  const name = (id: number | null) => entries.find((e) => e.id === id)?.name ?? "";
  const { problem, steps, championId } = planWithdrawals(
    entries,
    matches,
    picked.map((entryId) => ({
      entryId,
      substitute: !walkover.includes(entryId),
      missed: missed[entryId],
    })),
    over,
  );
  const many = picked.length > 1;
  const inGroups = !over && steps[0]?.stage === "grupo";
  const someMissed = steps.some((s) => s.missed.length > 0);
  // Jogos que faltam entre dois que estão saindo.
  const between = matches.some(
    (m) =>
      m.stage === "grupo" &&
      m.homeScore == null &&
      picked.includes(m.homeEntryId!) &&
      picked.includes(m.awayEntryId!),
  );

  /** "Taka 0 x 1 Brando" */
  const scoreline = (id: number) => {
    const m = matches.find((x) => x.id === id)!;
    return `${name(m.homeEntryId)} ${m.homeScore} x ${m.awayScore} ${name(m.awayEntryId)}`;
  };

  const effect = (s: WithdrawalStep) => {
    if (s.missed.length > 0)
      return `${joinNames(s.missed.map(scoreline))} ${s.missed.length === 1 ? "vira" : "viram"} W.O.`;
    if (over) return `${name(s.replacedBy)} entrou na vaga.`;
    if (inGroups)
      return s.pending === 0
        ? "Já fez todos os jogos."
        : `${plural(s.pending, "jogo vira", "jogos viram")} W.O.`;
    if (s.replacedBy != null) return `${name(s.replacedBy)} entra na vaga.`;
    if (s.pending === 0) return "Não poderá mais ser escolhido para a repescagem.";
    if (s.opponentId == null) return "O próximo adversário vence por W.O.";
    return picked.includes(s.opponentId)
      ? `Enfrentaria ${name(s.opponentId)}, que também saiu: quem vier depois passa por W.O.`
      : `${name(s.opponentId)} vence por W.O.`;
  };
  const rules = over
    ? `A tabela passa a mostrar que ${many ? "eles desistiram" : "ele desistiu"}. Placares, pontos e colocações não mudam.${
        someMissed
          ? " O W.O. deixa de contar nas estatísticas dos dois, porque o jogo não aconteceu."
          : ""
      }`
    : inGroups
      ? `No W.O., o adversário vence por ${WALKOVER_GOALS} a 0${
          between ? "; entre dois que saíram, fica 0 a 0" : ""
        }. Os placares já lançados continuam. ${many ? "Eles vão" : "Ele vai"} para o fim da tabela${
          knockout ? ", e a vaga de quem fosse se classificar fica com o próximo" : ""
        }.`
      : "Os placares já lançados e os outros confrontos não mudam.";
  const summary =
    championId == null ? rules : `${rules} Com isso, ${name(championId)} já é o campeão.`;
  const names = joinNames(picked.map(name));
  const details = inGroups ? "" : `${steps
        // o placar do W.O. já diz o nome
        .map((s) => (s.missed.length > 0 ? effect(s) : `${name(s.entryId)}: ${effect(s)}`))
        .join(" ")} `;

  return (
    <div className="flex flex-col gap-4">
      {canLeave.length > 0 && (
        <ActionForm
          // recomeça depois de cada saída
          key={left.map((l) => l.entryId).join(",")}
          action={withdrawEntriesAction}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="editionId" value={editionId} />
          <fieldset>
            <legend className="label">Quem saiu (um ou mais)</legend>
            <div className="flex flex-wrap gap-1.5">
              {canLeave.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={marked.includes(id)}
                  onClick={() =>
                    setMarked((list) =>
                      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
                    )
                  }
                  className="chip max-w-full"
                >
                  <span className="truncate">{name(id)}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {picked.length > 0 && !problem && (
            <ul className="flex flex-col gap-3">
              {steps.map((s) => (
                <li key={s.entryId}>
                  <input type="hidden" name="entryId" value={s.entryId} />
                  <input
                    type="hidden"
                    name={`slot:${s.entryId}`}
                    value={s.replacedBy != null ? "substituto" : "wo"}
                  />
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 truncate font-black">{name(s.entryId)}</span>
                    <span className="text-body text-muted">{effect(s)}</span>
                  </p>
                  <input type="hidden" name={`missed:${s.entryId}`} value={s.missed.length} />
                  {s.missable.length > 1 && (
                    <span
                      role="group"
                      aria-label={`Jogos que ${name(s.entryId)} não fez`}
                      className="mt-1.5 flex flex-wrap gap-1.5"
                    >
                      {s.missable.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          aria-pressed={s.missed.length === i + 1}
                          onClick={() => setMissed((now) => ({ ...now, [s.entryId]: i + 1 }))}
                          className="chip"
                        >
                          {i === 0 ? "Último jogo" : `Últimos ${i + 1}`}
                        </button>
                      ))}
                    </span>
                  )}
                  {!over && s.substituteId != null && (
                    <span
                      role="group"
                      aria-label={`Vaga de ${name(s.entryId)}`}
                      className="mt-1.5 flex flex-wrap gap-1.5"
                    >
                      {[
                        { wo: false, text: `Entra ${name(s.substituteId)}` },
                        { wo: true, text: "W.O." },
                      ].map(({ wo, text }) => (
                        <button
                          key={text}
                          type="button"
                          aria-pressed={walkover.includes(s.entryId) === wo}
                          onClick={() =>
                            setWalkover((list) => [
                              ...list.filter((x) => x !== s.entryId),
                              ...(wo ? [s.entryId] : []),
                            ])
                          }
                          className="chip max-w-full"
                        >
                          <span className="truncate">{text}</span>
                        </button>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {picked.length > 0 && (
            <p className={`text-body ${problem ? "text-danger" : "text-muted"}`}>
              {problem ?? summary}
            </p>
          )}
          {picked.length > 0 && !problem && (
            <div>
              <SubmitButton
                className="btn btn-danger"
                confirm={`Registrar a saída de ${names}? ${details}${summary}`}
              >
                {many ? `Registrar ${picked.length} saídas` : "Registrar saída"}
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
                        ? `Tirar a marca de desistência de ${l.name}? Placares e colocações não mudam.`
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
