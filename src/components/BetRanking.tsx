"use client";

import { useState, type ReactNode } from "react";

/** Magnatas: o ranking desta copinha ou o geral, que soma todas. */
export function BetRanking({
  editionName,
  edition,
  general,
}: {
  editionName: string;
  edition: ReactNode;
  general: ReactNode;
}) {
  const [all, setAll] = useState(false);
  return (
    <section>
      <div className="bet-heading">
        <h2>Magnatas do lixo</h2>
        <span>{all ? "Todas as copinhas" : editionName}</span>
      </div>
      <div className="bet-switch" role="group" aria-label="Qual ranking mostrar">
        {[false, true].map((value) => (
          <button
            // Recria o botão ao mudar de ativo (repintura no Safari do iPhone).
            key={`${value}:${value === all}`}
            type="button"
            aria-pressed={value === all}
            onClick={() => setAll(value)}
          >
            {value ? "Geral" : "Esta copinha"}
          </button>
        ))}
      </div>
      {/* a chave refaz a lista ao trocar, para a entrada em cascata */}
      <div key={String(all)}>{all ? general : edition}</div>
    </section>
  );
}
