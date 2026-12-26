"use client";

import { useEffect, useState, type ReactNode } from "react";

function BracketIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 5h5v5M3 19h5v-5M8 7.5h3V12h4M8 16.5h3V12M15 12h6" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 6.5h16M4 12h16M4 17.5h16" />
    </svg>
  );
}

/**
 * Duas formas de ver o mata-mata: a chave (padrão) e a lista de jogos, onde
 * se lança o placar. A escolha fica guardada no aparelho.
 */
export function KnockoutViews({
  bracket,
  list,
  title,
  storageKey = "copinha:mata-mata",
}: {
  bracket: ReactNode;
  list: ReactNode;
  /** Título na mesma linha do seletor. */
  title?: ReactNode;
  /** Onde a escolha fica guardada (a TV tem a sua). */
  storageKey?: string;
}) {
  const [mode, setMode] = useState<"chave" | "lista">("chave");
  useEffect(() => {
    try {
      // lida depois de montar, para não desencontrar do HTML do servidor
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(storageKey) === "lista") setMode("lista");
    } catch {}
  }, [storageKey]);
  const choose = (value: "chave" | "lista") => {
    setMode(value);
    try {
      localStorage.setItem(storageKey, value);
    } catch {}
  };
  return (
    <>
      <div className={`flex items-center gap-2 ${title ? "mb-2 justify-between" : "mb-4 justify-end"}`}>
        {title}
        <div className="st-switch" role="group" aria-label="Visualização do mata-mata">
          <button type="button" aria-pressed={mode === "chave"} onClick={() => choose("chave")} className="gap-1.5">
            <BracketIcon />
            Chave
          </button>
          <button type="button" aria-pressed={mode === "lista"} onClick={() => choose("lista")} className="gap-1.5">
            <ListIcon />
            Lista
          </button>
        </div>
      </div>
      <div hidden={mode !== "chave"}>{bracket}</div>
      <div hidden={mode !== "lista"}>{list}</div>
    </>
  );
}
