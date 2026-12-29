import type { CSSProperties } from "react";
import Link from "next/link";
import type { EntryView } from "@/lib/services";
import type { StandingRow } from "@/lib/tournament";
import { Avatar } from "./Avatar";
import { LeftStamp } from "./LeftStamp";
import { VacancyTag } from "./VacancyTag";
import { SwapIcon } from "./icons";

// Colunas que, no celular, só aparecem na visualização completa (StandingsToggle).
const wide = "st-wide hidden sm:table-cell";
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * Classificação de um grupo, no estilo de placar de jogo: faixa com o nome
 * do grupo e a regra, e uma linha por jogador com a posição em círculo
 * (verde para quem avança). Se alguém desistiu já classificado, o verde passa
 * para quem ficou com a vaga, e o rodapé explica a troca. No celular ficam só
 * pontos, jogos e saldo, a não ser na visualização completa.
 */
export function StandingsTable({
  rows,
  entries,
  advancing,
  vacancies,
  stages,
  title,
  note,
}: {
  rows: StandingRow[];
  entries: Map<number, EntryView>;
  /** Quem avança (círculo verde). */
  advancing: Set<number>;
  /** Quem entrou na vaga de quem: id do substituto -> quem saiu. */
  vacancies?: Map<number, EntryView>;
  /**
   * Classificação geral: até onde cada um chegou, antes do nome do time. Com
   * ela, os três primeiros de uma edição encerrada levam ouro, prata e bronze.
   */
  stages?: Map<number, string>;
  /** Nome na faixa de cima (ex.: "Grupo A"). */
  title: string;
  /** Regra na faixa de cima, em dourado (ex.: "Os 2 primeiros avançam"). */
  note?: string;
}) {
  const medals = [...entries.values()].some((e) => e.result);
  const swaps = (vacancies ? rows : []).flatMap((row) => {
    const out = entries.get(row.entryId);
    const into = out?.withdrawnStage && entries.get(out.replacedBy ?? -1);
    return out && into ? [{ out, into }] : [];
  });
  return (
    <section className="group-card" aria-label={title}>
      <header className="group-card-head">
        <h3 className="shrink-0 font-pixel text-[20px] uppercase leading-none">
          {title}
        </h3>
        {note && (
          <span className="text-right text-[12px] font-black uppercase tracking-wider text-accent">
            {note}
          </span>
        )}
      </header>
      <table className="group-table w-full text-body">
        <thead>
          <tr>
            <th className="w-12 text-center" title="Posição">
              #
            </th>
            <th className="text-left">Jogador</th>
            <th title="Pontos">P</th>
            <th title="Jogos">J</th>
            <th className={wide} title="Vitórias">
              V
            </th>
            <th className={wide} title="Empates">
              E
            </th>
            <th className={wide} title="Derrotas">
              D
            </th>
            <th className={wide} title="Gols pró">
              GP
            </th>
            <th className={wide} title="Gols contra">
              GC
            </th>
            <th title="Saldo de gols">SG</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const gone = vacancies?.get(row.entryId);
            const stage = stages?.get(row.entryId);
            const entry = entries.get(row.entryId);
            if (!entry) return null;
            const left = entry.withdrawnStage != null;
            const up = advancing.has(row.entryId);
            return (
              <tr
                key={row.entryId}
                className={`anim-row ${left ? "is-left" : ""}`}
                style={{ "--i": Math.min(i, 12) } as CSSProperties}
              >
                <td className="text-center">
                  <span
                    className={`group-pos ${up ? "group-pos-up" : ""} ${stages && medals && i < 3 ? `group-pos-${i + 1}` : ""} ${left ? "left-faded" : ""}`}
                    title={up ? (stages ? "Na disputa" : "Zona de classificação") : undefined}
                  >
                    {i + 1}
                  </span>
                </td>
                <td className="w-full max-w-0">
                  <Link
                    href={`/jogadores/${entry.playerId}`}
                    className="relative flex items-center gap-2.5"
                  >
                    <span className={`group-avatar ${left ? "left-faded" : ""}`}>
                      <Avatar
                        name={entry.player.name}
                        photoUrl={entry.player.photoUrl}
                        avatar={entry.player.avatar}
                        size={34}
                      />
                    </span>
                    <span
                      className={`min-w-0 ${left ? "left-faded" : ""} ${gone ? "flex-1 py-1.5" : ""}`}
                    >
                      <span className="block truncate text-name font-black leading-tight">
                        {entry.player.name}
                      </span>
                      {(stage || entry.team) && (
                        <span className="group-team block truncate text-[13px]">
                          {stage && <b className="group-stage">{stage}</b>}
                          {entry.team && (
                            <span className={stage ? "group-stage-team" : ""}>
                              {stage && " · "}
                              {entry.team.name}
                            </span>
                          )}
                        </span>
                      )}
                      {gone && <VacancyTag name={gone.player.name} />}
                    </span>
                    {left && <LeftStamp className="is-row" />}
                  </Link>
                </td>
                <td className="num font-pixel !text-[20px]">{row.points}</td>
                <td className="num">{row.played}</td>
                <td className={`num ${wide}`}>{row.wins}</td>
                <td className={`num ${wide}`}>{row.draws}</td>
                <td className={`num ${wide}`}>{row.losses}</td>
                <td className={`num ${wide}`}>{row.gf}</td>
                <td className={`num ${wide}`}>{row.ga}</td>
                <td className="num font-black">{signed(row.gd)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {swaps.length > 0 && (
        <footer className="group-swaps">
          {swaps.map(({ out, into }) => (
            <p key={out.id}>
              <SwapIcon width={18} height={18} className="shrink-0" />
              <span>
                <b>{out.player.name}</b> desistiu antes do mata-mata, e{" "}
                <b>{into.player.name}</b> ficou com a vaga.
              </span>
            </p>
          ))}
        </footer>
      )}
    </section>
  );
}
