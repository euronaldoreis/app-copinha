"use client";

import { useState, useTransition } from "react";
import { exchangeCansAction } from "@/app/actions";
import type { PendingExchange } from "@/lib/coinServices";
import { coinsText } from "@/lib/coins";
import { plural } from "@/lib/labels";
import { CanIcon } from "./icons";
import { Coin3D } from "./icons3d";

/** Lucro da Lixos Bet esperando para virar lixocoins, uma faixa por copinha. */
export function CanExchange({ pending }: { pending: PendingExchange[] }) {
  if (pending.length === 0) return null;
  return (
    <div className="xc-list">
      {pending.map((p) => (
        <Exchange key={p.editionId} {...p} />
      ))}
    </div>
  );
}

function Exchange({ editionId, editionNumber, cans, coins }: PendingExchange) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="xc" aria-label={`Trocar latinhas da copinha #${editionNumber}`}>
      <p className="xc-trade" aria-hidden="true">
        <CanIcon width={26} height={32} />
        <b className="num">{coins}</b>
        <svg viewBox="0 0 28 14" width="28" height="14">
          <path d="M2 7h22M18 2l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <Coin3D width={32} height={32} />
        <b className="num">{coins}</b>
      </p>
      <p className="xc-text">
        Você terminou a copinha #{editionNumber} com {plural(cans, "latinha", "latinhas")}. O que passou de 100 vira
        lixocoin.
      </p>
      <button
        type="button"
        className="btn btn-primary w-full justify-center"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const state = await exchangeCansAction(editionId);
            setError(state?.error ?? null);
          })
        }
      >
        {busy ? "Trocando..." : `Trocar por ${coinsText(coins)}`}
      </button>
      {error && (
        <p role="alert" className="text-center text-body text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
