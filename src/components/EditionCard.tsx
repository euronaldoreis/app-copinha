import Link from "next/link";
import type { CSSProperties } from "react";
import { editionTimes, formatDuration } from "@/lib/duration";
import { FORMAT_LABELS, STATUS_LABELS, formatDate } from "@/lib/labels";
import type { EditionView } from "@/lib/services";
import type { Format } from "@/lib/tournament";
import { ChampionPanel } from "./ChampionPanel";
import { Elapsed } from "./Elapsed";
import { ClockIcon, PeopleIcon, StadiumIcon } from "./icons";

/**
 * Card de uma edição na lista: quando e onde embaixo do nome, o campeão (ou o
 * andamento) em destaque e os outros dados em uma linha. Só elementos inline,
 * porque o card inteiro é um link.
 */
export function EditionCard({ view, index }: { view: EditionView; index: number }) {
  const { edition, entries, matches } = view;
  const champion = entries.find((e) => e.result === "campeao");
  const vice = entries.find((e) => e.result === "vice");
  const open = edition.status !== "encerrada";
  const played = matches.filter((m) => m.homeScore != null).length;
  const { start, ms } = editionTimes(edition);
  const date = formatDate(edition.playedOn);

  return (
    <Link
      href={`/edicoes/${edition.id}`}
      style={{ "--i": Math.min(index, 10) } as CSSProperties}
      className="edition-card anim-pop card"
    >
      <span className="flex items-center gap-2.5">
        <span className="num flex h-10 min-w-10 shrink-0 items-center justify-center rounded-[10px] border-2 border-[#ffe9a3] bg-gradient-to-b from-[#ffd95e] to-[#f7a81d] px-1.5 font-pixel text-[20px] text-[#5b3600]">
          {edition.number}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-name font-black">{edition.name}</span>
          <span className="edition-card-line">
            {date && <span className="shrink-0">{date}</span>}
            {edition.place && (
              <span className="min-w-0">
                <StadiumIcon width={16} height={16} />
                <span className="truncate">{edition.place}</span>
              </span>
            )}
          </span>
        </span>
      </span>

      {champion ? (
        <ChampionPanel champion={champion} vice={vice} compact />
      ) : matches.length > 0 ? (
        <span className="flex items-center gap-3">
          <span className="meter min-w-0 flex-1" aria-hidden="true">
            <span style={{ width: `${Math.round((played / matches.length) * 100)}%` }} />
          </span>
          <span className="edition-card-line !m-0 !text-ink">
            <span className="num">
              {open && (
                <>
                  <i className="blink" aria-hidden="true" />
                  <span className="sr-only">{STATUS_LABELS[edition.status]}:</span>
                </>
              )}
              {played} de {matches.length} jogos
            </span>
          </span>
        </span>
      ) : (
        <span className="text-[13px] font-bold text-muted">
          {open ? "Inscrições abertas" : "Campeão não informado."}
        </span>
      )}

      <span className="edition-card-line is-facts">
        {(ms != null || (open && start)) && (
          <span>
            <ClockIcon width={14} height={14} />
            <span className="sr-only">{ms != null ? "Durou" : "Em jogo há"}</span>
            {ms != null ? formatDuration(ms) : <Elapsed since={start!} />}
          </span>
        )}
        <span>
          <PeopleIcon width={14} height={14} />
          {entries.length}
          <span className="sr-only">{entries.length === 1 ? "participante" : "participantes"}</span>
        </span>
        <span>{`${FORMAT_LABELS[edition.format as Format]} · ${edition.game}`}</span>
      </span>
    </Link>
  );
}
