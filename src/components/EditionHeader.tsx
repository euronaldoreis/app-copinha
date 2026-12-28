import { Fragment, type ReactNode } from "react";
import { dayOf, editionTimes, formatDuration, formatTime } from "@/lib/duration";
import { FORMAT_LABELS, STATUS_LABELS, formatDate, plural } from "@/lib/labels";
import type { Format } from "@/lib/tournament";
import { Arcade } from "./Arcade";
import { Elapsed } from "./Elapsed";

interface HeaderEdition {
  name: string;
  game: string;
  playedOn: string | null;
  format: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
}

function Cell({ label, main = false, children }: { label: string; main?: boolean; children: ReactNode }) {
  return (
    <div className={`ed-cell ${main ? "is-main" : ""}`}>
      <dt>{label}</dt>
      <dd className="num">{children}</dd>
    </div>
  );
}

/**
 * Placar da edição: início, duração e fim ligados por uma linha do tempo.
 * Durante o torneio, a linha é o progresso dos jogos e o tempo corre.
 */
function Scoreboard({ edition, played, total }: { edition: HeaderEdition; played: number; total: number }) {
  const { start, end, ms } = editionTimes(edition);
  const running = edition.status === "andamento";
  if (!start && !end && !running) return null;

  // O dia só aparece quando não é o que já está na linha de cima.
  const dated =
    (start != null && dayOf(start) !== edition.playedOn) || (ms != null && ms >= 24 * 60 * 60 * 1000);
  const label = (text: string, iso: string) =>
    dated ? `${text}, ${formatDate(dayOf(iso)).replace(/ \d{4}$/, "")}` : text;
  const progress = running ? (total ? played / total : 0) : 1;

  return (
    <div className="ed-board">
      <dl>
        {start && <Cell label={label("Início", start)}>{formatTime(start)}</Cell>}
        {ms != null && (
          <Cell label="Duração" main>
            {formatDuration(ms)}
          </Cell>
        )}
        {running && start && (
          <Cell label="Em jogo há" main>
            <Elapsed since={start} />
          </Cell>
        )}
        {end && <Cell label={label("Fim", end)}>{formatTime(end)}</Cell>}
        {running && (
          <Cell label="Jogos">
            {played} de {total}
          </Cell>
        )}
      </dl>
      {(running || ms != null) && (
        <div className="ed-line" aria-hidden="true">
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
    </div>
  );
}

/** Cabeçalho da página da edição, no gramado de ponta a ponta. */
export function EditionHeader({
  edition,
  played,
  total,
  actions,
}: {
  edition: HeaderEdition;
  /** Jogos com placar e jogos da tabela. */
  played: number;
  total: number;
  /** Botões do canto direito (TV, configurações). */
  actions?: ReactNode;
}) {
  const manual = edition.format === "manual";
  const formatName = FORMAT_LABELS[edition.format as Format];
  const about = [
    formatDate(edition.playedOn),
    edition.game,
    manual ? "" : formatName,
    edition.status === "encerrada" && total > 0 ? plural(total, "jogo", "jogos") : "",
  ].filter(Boolean);

  return (
    <header className="ed-head pitch -mx-4 mb-7 px-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="ed-status">
            {edition.status === "andamento" && <span className="blink" aria-hidden="true" />}
            {manual ? formatName : STATUS_LABELS[edition.status]}
          </p>
          <h1 className="ed-title text-title" aria-label={edition.name}>
            <Arcade>{edition.name}</Arcade>
          </h1>
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </div>
      <p className="ed-about">
        {about.map((text, i) => (
          <Fragment key={text}>
            <span>{i < about.length - 1 ? `${text} ·` : text}</span>{" "}
          </Fragment>
        ))}
      </p>
      <Scoreboard edition={edition} played={played} total={total} />
    </header>
  );
}
