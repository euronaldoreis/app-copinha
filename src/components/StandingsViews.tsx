"use client";

import { useState, type ReactNode } from "react";
import { PeopleIcon, PodiumIcon } from "./icons";
import { StandingsToggle } from "./StandingsToggle";

/**
 * Duas formas de ver a fase de grupos: a tabela de cada grupo e a geral, com
 * todos os jogadores numa lista só.
 */
export function StandingsViews({
  groups,
  overall,
}: {
  groups: ReactNode;
  overall: ReactNode;
}) {
  const [mode, setMode] = useState<"grupos" | "geral">("grupos");
  return (
    <StandingsToggle
      aside={
        <div className="st-switch" role="group" aria-label="Classificação">
          <button
            type="button"
            aria-pressed={mode === "grupos"}
            onClick={() => setMode("grupos")}
            className="gap-1.5"
          >
            <PeopleIcon width={18} height={18} className="hidden min-[370px]:block" />
            Grupos
          </button>
          <button
            type="button"
            aria-pressed={mode === "geral"}
            onClick={() => setMode("geral")}
            className="gap-1.5"
          >
            <PodiumIcon width={18} height={18} className="hidden min-[370px]:block" />
            Geral
          </button>
        </div>
      }
    >
      <div hidden={mode !== "grupos"}>{groups}</div>
      <div hidden={mode !== "geral"}>{overall}</div>
    </StandingsToggle>
  );
}
