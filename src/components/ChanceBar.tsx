import type { Chance } from "@/lib/elo";

/**
 * Chance de vitória antes do jogo: a porcentagem de cada lado, o empate no
 * meio (fora do mata-mata) e a barra dividida nas mesmas partes.
 */
export function ChanceBar({
  chance,
  home,
  away,
  className = "",
}: {
  chance: Chance;
  home: string;
  away: string;
  /** "is-light" para fundo claro; "is-tv" para a TV. */
  className?: string;
}) {
  const { home: h, draw: d, away: a } = chance;
  return (
    <div
      className={`chance ${className}`}
      role="img"
      aria-label={`Chance de vitória: ${home} ${h}%, ${d ? `empate ${d}%, ` : ""}${away} ${a}%`}
    >
      <span className="chance-row" aria-hidden="true">
        <span className={`chance-side ${h > a ? "is-lead" : ""}`}>{h}%</span>
        <span className="chance-mid">{d ? `chance · empate ${d}%` : "chance de vitória"}</span>
        <span className={`chance-side is-b ${a > h ? "is-lead" : ""}`}>{a}%</span>
      </span>
      <span className="chance-bar" aria-hidden="true">
        <span className="is-a" style={{ flexGrow: h }} />
        {d > 0 && <span className="is-d" style={{ flexGrow: d }} />}
        <span className="is-b" style={{ flexGrow: a }} />
      </span>
    </div>
  );
}
