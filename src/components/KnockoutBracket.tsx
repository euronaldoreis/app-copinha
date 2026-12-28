import type { CSSProperties, ReactNode } from "react";
import type { Match } from "@/db/schema";
import { roundLabel } from "@/lib/labels";
import type { EntryView } from "@/lib/services";
import { Avatar } from "./Avatar";
import { LeftStamp } from "./LeftStamp";
import { Trophy3D } from "./icons3d";
import { DimForPlayers } from "./PlayerFilter";

const two = (n: number) => String(n).padStart(2, "0");

/** Nome curto para caber na carta: o primeiro nome. */
const shortName = (name: string) => name.trim().split(/\s+/)[0];

/**
 * Chave do mata-mata, como nos apps de futebol: a metade de cima desce até a
 * sua semifinal, a de baixo sobe até a outra, e a final fica no meio, com o
 * troféu de um lado e a disputa de 3º lugar do outro. O jogo `i` de uma fase
 * recebe os vencedores dos jogos `2i` e `2i+1` da fase anterior.
 */
export function KnockoutBracket({
  matches,
  entries,
  totalRounds,
  numbers,
  format,
  live,
  tv,
}: {
  /** Jogos do mata-mata (fases e 3º lugar; a repescagem fica de fora). */
  matches: Match[];
  entries: Map<number, EntryView>;
  totalRounds: number;
  /** Número de cada jogo (Jogo 01, 02...), pelo id. */
  numbers: Map<number, number>;
  format: string;
  /** Placar parcial dos jogos com a bola rolando, pelo id. */
  live?: Map<number, { home: number; away: number }>;
  /**
   * Na TV: o tamanho se ajusta para a chave inteira caber na altura da tela, e
   * o jogo da vez fica em destaque. `reserved` é a altura (em em) já ocupada
   * por outras coisas na mesma coluna.
   */
  tv?: { currentId: number | null; reserved: number };
}) {
  if (totalRounds < 1) return null;
  const at = (round: number, slot: number) =>
    matches.find((m) => m.stage === "mata" && m.round === round && m.slot === slot);
  const final = at(totalRounds, 0);
  const third = matches.find((m) => m.stage === "terceiro");
  // número do jogo pela posição na chave, para "Vencedor J05"
  const numberAt = (round: number, slot: number) => {
    const m = at(round, slot);
    return m ? numbers.get(m.id) : undefined;
  };

  /**
   * De onde vem quem ainda não está definido, em duas partes curtas: a que vai
   * no quadradinho ("J05", "1º") e a que vai embaixo ("Venc.", "Grupo A").
   */
  const shortSource = (source: string | null): Placeholder => {
    if (!source) return { box: "?", label: "A definir" };
    const [kind, a, b] = source.split(":");
    if (kind === "G") return { box: `${b}º`, label: format === "liga" ? "Colocado" : `Grupo ${a}` };
    if (kind === "B") return { box: `${a}º`, label: "Melhor" };
    if (kind === "P") return { box: `R${Number(a) + 1}`, label: "Repesc." };
    const n = numberAt(Number(a), Number(b));
    return { box: n ? `J${two(n)}` : "?", label: kind === "W" ? "Venc." : "Perd." };
  };

  // Metade de cima: as primeiras metades das fases; de baixo: as segundas.
  const half = (round: number, top: boolean) => {
    const size = 2 ** (totalRounds - round); // jogos que a fase teria sem folgas
    const from = top ? 0 : size / 2;
    return Array.from({ length: size / 2 }, (_, i) => ({ slot: from + i, match: at(round, from + i) }));
  };
  const topRows: Row[] = [];
  const bottomRows: Row[] = [];
  for (let r = 1; r < totalRounds; r++) {
    topRows.push({ round: r, cells: half(r, true) });
    bottomRows.unshift({ round: r, cells: half(r, false) });
  }
  // Largura mínima: cada jogo da 1ª fase precisa de ~92px (rola no celular)
  const widest = topRows[0]?.cells.length ?? 1;

  const card = (m: Match | undefined, i: number, extra = "") =>
    m ? (
      <DimForPlayers
        // placar ou jogador novo: a carta entra de novo, com animação
        key={`${m.id}:${m.homeEntryId}:${m.awayEntryId}:${m.homeScore}:${m.awayScore}`}
        ids={[m.homeEntryId, m.awayEntryId].flatMap((id) => entries.get(id ?? -1)?.playerId ?? [])}
      >
        <BracketCard
          match={m}
          entries={entries}
          number={numbers.get(m.id)}
          source={shortSource}
          className={`${extra} ${live?.has(m.id) || (tv && tv.currentId === m.id) ? "is-now" : ""}`}
          now={tv != null && tv.currentId === m.id}
          live={live?.get(m.id) ?? null}
          index={i}
        />
      </DimForPlayers>
    ) : (
      // folga: o cabeça de chave passa direto para a fase seguinte
      <span className="bk-bye" aria-hidden="true" />
    );

  let step = 0;
  const rowView = (row: Row, flip: boolean) => (
    <div key={`${flip ? "b" : "t"}${row.round}`} className="bk-row" role="group" aria-label={roundLabel(row.round, totalRounds)}>
      {row.cells.map((c) => (
        <div key={c.slot} className="bk-cell">
          {card(c.match, step++)}
        </div>
      ))}
    </div>
  );
  /** Linhas entre uma fase e a seguinte; na metade de baixo, de cabeça para baixo. */
  const link = (row: Row, flip: boolean) => (
    <div key={`l${flip ? "b" : "t"}${row.round}`} className={`bk-link ${flip ? "is-flip" : ""}`} aria-hidden="true">
      {row.cells.length > 1 ? (
        <>
          <div className="bk-row">
            {row.cells.map((c, i) => (
              <span
                key={c.slot}
                className={`bk-arm ${i % 2 ? "is-right" : "is-left"} ${c.match ? "" : "is-empty"}`}
              />
            ))}
          </div>
          <div className="bk-row">
            {row.cells.filter((_, i) => i % 2 === 0).map((c) => (
              <span key={c.slot} className="bk-stem" />
            ))}
          </div>
        </>
      ) : (
        <div className="bk-row">
          <span className="bk-stem is-long" />
        </div>
      )}
    </div>
  );

  const champion =
    final && final.homeScore != null && final.awayScore != null
      ? (() => {
          const diff =
            final.homeScore - final.awayScore || (final.homePens ?? 0) - (final.awayPens ?? 0);
          const id = diff > 0 ? final.homeEntryId : diff < 0 ? final.awayEntryId : null;
          return id != null ? entries.get(id) : undefined;
        })()
      : undefined;

  const parts: ReactNode[] = [];
  for (const row of topRows) {
    parts.push(rowView(row, false), link(row, false));
  }
  parts.push(
    <div key="final" className="bk-final-row">
      <div className="bk-trophy" aria-label={champion ? `Campeão: ${champion.player.name}` : "Troféu"}>
        <Trophy3D width={64} height={64} />
        {champion && <span className="bk-champion">{shortName(champion.player.name)}</span>}
      </div>
      <div className="bk-cell">
        {card(final, step++, "is-final")}
        <span className="bk-caption">Final</span>
      </div>
      <div className="bk-cell">
        {third && (
          <>
            {card(third, step++, "is-third")}
            <span className="bk-caption">3º lugar</span>
          </>
        )}
      </div>
    </div>,
  );
  for (const row of bottomRows) {
    parts.push(link(row, true), rowView(row, true));
  }

  return (
    <div
      className={`bk-scroll ${tv ? "is-tv" : ""}`}
      style={
        tv && ({ "--bk-rows": totalRounds * 2 - 1, "--bk-reserved": `${tv.reserved}em` } as CSSProperties)
      }
    >
      <div className="bk" style={{ minWidth: `${Math.max(widest * 92, 300)}px` } as CSSProperties}>
        {parts}
      </div>
    </div>
  );
}

interface Placeholder {
  box: string;
  label: string;
}

interface Row {
  round: number;
  cells: { slot: number; match: Match | undefined }[];
}

/** Carta de um jogo da chave: os dois jogadores lado a lado e o placar. */
function BracketCard({
  match: m,
  entries,
  number,
  source,
  className,
  index,
  now = false,
  live = null,
}: {
  match: Match;
  entries: Map<number, EntryView>;
  number: number | undefined;
  source: (s: string | null) => Placeholder;
  className: string;
  index: number;
  /** É o jogo da vez (na TV). */
  now?: boolean;
  /** Placar parcial, com a bola rolando. */
  live?: { home: number; away: number } | null;
}) {
  const home = m.homeEntryId != null ? entries.get(m.homeEntryId) : undefined;
  const away = m.awayEntryId != null ? entries.get(m.awayEntryId) : undefined;
  const played = m.homeScore != null && m.awayScore != null;
  const diff = played ? m.homeScore! - m.awayScore! || (m.homePens ?? 0) - (m.awayPens ?? 0) : 0;
  const side = (e: EntryView | undefined, src: string | null, lose: boolean) => {
    const ph = source(src);
    const left = m.walkover && e?.withdrawnStage != null;
    return (
      <span className={`bk-side ${left ? "is-left" : lose ? "is-lose" : ""}`}>
        {e ? (
          <span className="relative">
            <span className={left ? "left-faded block" : "block"}>
              <Avatar name={e.player.name} photoUrl={e.player.photoUrl} avatar={e.player.avatar} size={36} />
            </span>
            {left && <LeftStamp className="is-small" />}
          </span>
        ) : (
          <span className={`bk-unknown ${ph.box.length > 2 ? "is-small" : ""}`}>{ph.box}</span>
        )}
        <span className={`bk-name ${e ? "" : "is-ph"}`}>{e ? shortName(e.player.name) : ph.label}</span>
      </span>
    );
  };
  const placeholderText = (src: string | null) => {
    const ph = source(src);
    return `${ph.label} ${ph.box}`;
  };
  const label = `${home?.player.name ?? placeholderText(m.homeSource)} x ${away?.player.name ?? placeholderText(m.awaySource)}${
    played ? `, ${m.homeScore} a ${m.awayScore}${m.walkover ? " por W.O." : ""}` : ""
  }`;
  return (
    <div
      className={`bk-card anim-pop ${className}`}
      style={{ "--i": Math.min(index, 14) } as CSSProperties}
      aria-label={label}
    >
      <span className="bk-sides">
        {side(home, m.homeSource, diff < 0)}
        {side(away, m.awaySource, diff > 0)}
      </span>
      {played ? (
        <span className="bk-score num">
          <span className={diff < 0 ? "is-lose" : ""}>{m.homeScore}</span>
          <span className="bk-colon">:</span>
          <span className={diff > 0 ? "is-lose" : ""}>{m.awayScore}</span>
        </span>
      ) : live ? (
        <span className="bk-score num">
          <span>{live.home}</span>
          <span className="bk-colon">:</span>
          <span>{live.away}</span>
        </span>
      ) : (
        <span className="bk-pending">{now ? "A seguir" : number ? `Jogo ${two(number)}` : "A jogar"}</span>
      )}
      {live && <span className="bk-live">Ao vivo</span>}
      {m.walkover && <span className="bk-pens">W.O.</span>}
      {played && m.homePens != null && m.awayPens != null && (
        <span className="bk-pens">
          pên. {m.homePens}–{m.awayPens}
        </span>
      )}
    </div>
  );
}
