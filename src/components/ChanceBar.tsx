import type { Forecast } from "@/lib/elo";
import { ChanceInfo } from "./ChanceInfo";

/**
 * Chance de vitória antes do jogo: a porcentagem de cada lado, o empate no
 * meio (fora do mata-mata) e a barra dividida nas mesmas partes. O "i" abre a
 * explicação da conta.
 */
export function ChanceBar({
  chance,
  home,
  away,
  className = "",
  info = true,
}: {
  chance: Forecast;
  home: string;
  away: string;
  /** "is-light" para fundo claro; "is-tv" para a TV. */
  className?: string;
  /** Botão da explicação (a TV só mostra, então fica sem). */
  info?: boolean;
}) {
  const { home: h, draw: d, away: a } = chance;
  return (
    <div className={`chance ${className}`}>
      <span className="sr-only">
        {`Chance de vitória: ${home} ${h}%, ${d ? `empate ${d}%, ` : ""}${away} ${a}%`}
      </span>
      <span className="chance-row">
        <span className={`chance-side ${h > a ? "is-lead" : ""}`} aria-hidden="true">
          {h}%
        </span>
        <span className="chance-mid">
          <span aria-hidden="true">{d ? `chance · empate ${d}%` : "chance de vitória"}</span>
          {info && <ChanceInfo chance={chance} home={home} away={away} />}
        </span>
        <span className={`chance-side is-b ${a > h ? "is-lead" : ""}`} aria-hidden="true">
          {a}%
        </span>
      </span>
      <span className="chance-bar" aria-hidden="true">
        <span className="is-a" style={{ flexGrow: h }} />
        {d > 0 && <span className="is-d" style={{ flexGrow: d }} />}
        <span className="is-b" style={{ flexGrow: a }} />
      </span>
    </div>
  );
}
