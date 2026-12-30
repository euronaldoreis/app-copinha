import Link from "next/link";
import type { CSSProperties } from "react";
import type { Player } from "@/db/schema";
import type { RecentGame } from "@/lib/stats";

const OUTCOME = { V: "Vitória", E: "Empate", D: "Derrota" };

/**
 * Últimos jogos de um jogador, do mais recente: V, E ou D, o adversário e o
 * placar. Cada jogo leva ao confronto com aquele adversário.
 */
export function RecentForm({
  player,
  games,
}: {
  player: Pick<Player, "id" | "name">;
  games: RecentGame[];
}) {
  return (
    <ol className="recent-form" aria-label={`Últimos jogos de ${player.name}, do mais recente`}>
      {games.map((g, i) => (
        <li key={g.matchId}>
          <Link
            href={`/confronto/${player.id}/${g.opponent.id}`}
            className="recent-form-item"
            title={`${g.edition.name} · ${g.label}`}
            aria-label={`${OUTCOME[g.outcome]} contra ${g.opponent.name}, ${g.myScore} a ${g.oppScore}${
              g.myPens != null && g.oppPens != null
                ? `, ${g.myPens > g.oppPens ? "venceu" : "perdeu"} nos pênaltis por ${Math.max(g.myPens, g.oppPens)} a ${Math.min(g.myPens, g.oppPens)}`
                : ""
            }`}
          >
            <span
              className={`rivalry-form-chip is-${g.outcome} anim-pop`}
              style={{ "--i": i } as CSSProperties}
            >
              {g.outcome}
            </span>
            <span className="recent-form-opp">{g.opponent.name}</span>
            <span className="recent-form-score num">
              {g.myScore}x{g.oppScore}
              {g.myPens != null && g.oppPens != null && (
                <small>
                  {" "}
                  ({g.myPens}–{g.oppPens})
                </small>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
