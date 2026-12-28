import type { ReactNode } from "react";
import { dayOf, editionTimes, formatDuration, formatTime } from "@/lib/duration";
import { formatDate } from "@/lib/labels";
import { Elapsed } from "./Elapsed";

function Cell({ label, detail, children }: { label: string; detail?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center px-1 text-center">
      <dt className="text-body text-muted">{label}</dt>
      <dd className="flex flex-col items-center">
        <span className="num text-name font-black">{children}</span>
        {detail && <span className="text-[12px] font-bold text-muted">{detail}</span>}
      </dd>
    </div>
  );
}

/** Quando a copinha começou, quando terminou e quanto durou. */
export function EditionDuration({
  edition,
}: {
  edition: { status: string; startedAt: string | null; finishedAt: string | null };
}) {
  const { start, end, ms } = editionTimes(edition);
  if (!start && !end) return null;
  const running = edition.status === "andamento";
  return (
    <dl className="card mt-3 flex items-stretch py-3 [&>*+*]:border-l-2 [&>*+*]:border-[#4d7fe0]/50">
      {start && (
        <Cell label="Início" detail={formatDate(dayOf(start))}>
          {formatTime(start)}
        </Cell>
      )}
      {end && (
        <Cell label="Fim" detail={formatDate(dayOf(end))}>
          {formatTime(end)}
        </Cell>
      )}
      {ms != null && (
        <Cell label="Duração">
          <span className="text-accent">{formatDuration(ms)}</span>
        </Cell>
      )}
      {running && start && (
        <Cell label="Em jogo há">
          <span className="text-accent">
            <Elapsed since={start} />
          </span>
        </Cell>
      )}
    </dl>
  );
}
