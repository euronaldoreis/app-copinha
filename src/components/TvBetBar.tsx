"use client";

import { formatOdds } from "@/lib/bets";
import { plural } from "@/lib/labels";
import { BetClock, isStillOpen, useNow } from "./betHooks";
import { CanIcon } from "./icons";

/** Lixos Bet na TV: quanto paga cada lado do jogo da vez e se ainda dá tempo. */
export function TvBetBar({
  prices,
  count,
  total,
  open: serverOpen,
  closeAt,
}: {
  prices: { name: string; odds: number }[];
  count: number;
  /** Latinhas apostadas neste jogo. */
  total: number;
  open: boolean;
  closeAt: string | null;
}) {
  const now = useNow();
  const open = isStillOpen(serverOpen, closeAt, now);
  return (
    <section className={`tv-bet ${open ? "" : "is-closed"}`} aria-label="Lixos Bet">
      <div className="tv-bet-brand">
        <span className="bet-logo" aria-hidden="true">
          LIXOS<b>BET</b>
        </span>
        <span className="tv-bet-status">
          {!open ? (
            "Apostas fechadas"
          ) : closeAt ? (
            <BetClock closeAt={closeAt} now={now} />
          ) : (
            "Apostas abertas"
          )}
        </span>
      </div>
      <ul className="tv-bet-prices">
        {prices.map((p) => (
          <li key={p.name}>
            <span>{p.name}</span>
            <b className="num">{formatOdds(p.odds)}</b>
          </li>
        ))}
      </ul>
      <p className="tv-bet-total">
        <span className="num">
          <CanIcon />
          {total}
        </span>
        {count > 0 ? plural(count, "aposta", "apostas") : open ? "ninguém ainda" : "sem apostas"}
      </p>
    </section>
  );
}
