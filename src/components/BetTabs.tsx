"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useLiveRefresh } from "./betHooks";

export interface BetTab {
  id: string;
  label: string;
  /** Quantos (ex.: bilhetes em jogo); 0 não aparece. */
  count?: number;
  content: ReactNode;
}

const OpenTab = createContext<(id: string) => void>(() => {});

/** Botão que leva para outra aba (ex.: a faixa do campeão, em Jogos). */
export function BetTabLink({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  const open = useContext(OpenTab);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        open(to);
        window.scrollTo({ top: 0 });
      }}
    >
      {children}
    </button>
  );
}

/** Abas da Lixos Bet. Enquanto a copinha rola, a tela se atualiza sozinha. */
export function BetTabs({
  tabs,
  live,
  playing,
}: {
  tabs: BetTab[];
  live: boolean;
  /** Partida em andamento: a cotação muda a toda hora. */
  playing: boolean;
}) {
  const [active, setActive] = useState(tabs[0].id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  useLiveRefresh(live, playing ? 4000 : undefined);
  return (
    <OpenTab.Provider value={setActive}>
      <div role="tablist" className="bet-tabs" style={{ "--n": tabs.length } as React.CSSProperties}>
        {tabs.map((t) => (
          <button
            // Recria o botão ao mudar de ativo (repintura no Safari do iPhone).
            key={`${t.id}:${t.id === current.id}`}
            type="button"
            role="tab"
            id={`aba-${t.id}`}
            aria-selected={t.id === current.id}
            aria-controls={`painel-${t.id}`}
            onClick={() => setActive(t.id)}
          >
            {t.label}
            {!!t.count && <span className="num bet-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`painel-${current.id}`} aria-labelledby={`aba-${current.id}`}>
        {current.content}
      </div>
    </OpenTab.Provider>
  );
}
