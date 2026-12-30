"use client";

import { formatOdds } from "@/lib/bets";
import { plural } from "@/lib/labels";
import type { LiveMarket } from "@/lib/liveBets";
import { BetClock, countdown, isStillOpen, useNow } from "./betHooks";
import { CanIcon } from "./icons";

/** Lixos Bet na TV: quanto paga cada lado do jogo da vez e se ainda dá tempo. */
export function TvBetBar({
  prices,
  count,
  total,
  open: serverOpen,
  closeAt,
  market,
}: {
  /** Null: resultado quase certo, sem aposta. */
  prices: { name: string; odds: number | null }[];
  count: number;
  /** Latinhas apostadas neste jogo. */
  total: number;
  open: boolean;
  closeAt: string | null;
  /** Com a bola rolando. */
  market: Pick<LiveMarket, "open" | "why" | "until"> | null;
}) {
  const now = useNow();
  const open = market?.open ?? isStillOpen(serverOpen, closeAt, now);
  return (
    <section className={`tv-bet ${open ? "" : "is-closed"}`} aria-label="Lixos Bet">
      <div className="tv-bet-brand">
        <span className="bet-logo" aria-hidden="true">
          LIXOS<b>BET</b>
        </span>
        <span className="tv-bet-status">
          {market?.why === "gol" ? (
            <>Gol! Reabre em {countdown(market.until!, now)}</>
          ) : !open ? (
            "Apostas fechadas"
          ) : market ? (
            <span className="is-hot">Apostas ao vivo</span>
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
            <b className="num">{p.odds == null ? "–" : formatOdds(p.odds)}</b>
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
