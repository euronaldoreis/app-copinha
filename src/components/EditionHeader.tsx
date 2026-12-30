import { Fragment, type CSSProperties, type ReactNode } from "react";
import { dayOf, editionTimes, formatDuration, formatTime } from "@/lib/duration";
import { FORMAT_LABELS, STATUS_LABELS, formatDate } from "@/lib/labels";
import type { Format } from "@/lib/tournament";
import { Arcade } from "./Arcade";
import { Elapsed } from "./Elapsed";
import { StadiumIcon } from "./icons";
import { Ball3D, Trophy3D } from "./icons3d";

interface HeaderEdition {
  name: string;
  game: string;
  playedOn: string | null;
  place: string | null;
  format: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** Ponta do placar: o horário e, embaixo, o que ele é. */
function End({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ed-end">
      <dt>{label}</dt>
      <dd className="num">{children}</dd>
    </div>
  );
}

/**
 * Faixa de placar na base do cabeçalho: início e fim nas pontas e, entre eles,
 * a duração sobre a linha do jogo. Durante o torneio, a bola corre pela linha
 * conforme os jogos acabam; no fim, sobra a taça.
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
  const games = (
    <End label="Jogos">
      {played} de {total}
    </End>
  );

  return (
    <dl className="ed-board">
      {start ? <End label={label("Início", start)}>{formatTime(start)}</End> : running && games}
      {(running || ms != null) && (
        <div className="ed-run">
          <dt className="sr-only">{running ? "Tempo de jogo" : "Duração"}</dt>
          <dd>
            {ms != null && formatDuration(ms)}
            {running && start && <Elapsed since={start} prefix="há " />}
          </dd>
          <dd
            className={`ed-line ${running ? "" : "is-done"}`}
            style={{ "--p": running ? (total ? played / total : 0) : 1 } as CSSProperties}
            aria-hidden="true"
          >
            <span className="ed-line-fill" />
            {running && (
              <span className="ed-line-ball">
                <Ball3D width={18} height={18} />
              </span>
            )}
            <Trophy3D width={20} height={20} className="ed-line-cup" />
          </dd>
        </div>
      )}
      {end ? <End label={label("Fim", end)}>{formatTime(end)}</End> : running && start && games}
    </dl>
  );
}

/** Cabeçalho da página da edição, no gramado de ponta a ponta. */
export function EditionHeader({
  edition,
  played,
  total,
  sharedTeam,
  actions,
}: {
  edition: HeaderEdition;
  /** Jogos com placar e jogos da tabela. */
  played: number;
  total: number;
  /** O time de todos, quando a turma inteira joga com o mesmo. */
  sharedTeam?: string | null;
  /** Botões do canto direito (TV, configurações). */
  actions?: ReactNode;
}) {
  const manual = edition.format === "manual";
  const formatName = FORMAT_LABELS[edition.format as Format];
  const about = [formatDate(edition.playedOn), edition.game, manual ? "" : formatName, sharedTeam ? `Todos de ${sharedTeam}` : ""].filter(Boolean);

  return (
    <header className="ed-head pitch -mx-4 mb-6">
      <div className="ed-top">
        <div className="min-w-0 flex-1">
          <p className="ed-status">
            {edition.status === "andamento" && <span className="blink" aria-hidden="true" />}
            {manual ? formatName : STATUS_LABELS[edition.status]}
            {edition.place && (
              <b>
                <StadiumIcon width={16} height={16} />
                <span className="truncate">{edition.place}</span>
              </b>
            )}
          </p>
          <h1 className={`ed-title text-title ${edition.name.length > 16 ? "is-long" : ""}`} aria-label={edition.name}>
            <Arcade>{edition.name}</Arcade>
          </h1>
        </div>
        {actions && <div className="ed-actions">{actions}</div>}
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
