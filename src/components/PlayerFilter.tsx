"use client";

import { useSearchParams } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { plural } from "@/lib/labels";
import type { AvatarLook } from "@/lib/sprite";
import { Avatar } from "./Avatar";
import { PeopleIcon } from "./icons";

const PARAM = "jogador";

export interface FilterPlayer {
  id: number;
  name: string;
  photoUrl: string | null;
  avatar: AvatarLook | null;
}

const FilterContext = createContext<{
  players: FilterPlayer[];
  selected: FilterPlayer | null;
}>({ players: [], selected: null });

/**
 * Filtro de partidas por jogador, valendo para tudo o que estiver dentro. O
 * escolhido fica no endereço (?jogador=3): o link pode ser compartilhado e o
 * filtro continua ao voltar do perfil ou lançar um placar.
 */
export function PlayerFilter({
  players,
  children,
}: {
  players: FilterPlayer[];
  children: ReactNode;
}) {
  const value = useSearchParams().get(PARAM);
  // Quem não está na edição é ignorado: melhor mostrar tudo que nada.
  const selected = players.find((p) => String(p.id) === value) ?? null;
  return (
    <FilterContext.Provider value={{ players, selected }}>
      {children}
    </FilterContext.Provider>
  );
}

function choose(id: number | null) {
  const params = new URLSearchParams(window.location.search);
  if (id == null) params.delete(PARAM);
  else params.set(PARAM, String(id));
  const query = params.toString();
  window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
}

/** Faixa com o rosto de cada jogador; tocar no escolhido volta a mostrar todos. */
export function PlayerFilterBar({
  games,
  where,
}: {
  /** Jogadores de cada partida desta parte (para contar as do escolhido). */
  games: number[][];
  /** Ex.: "na fase de grupos". */
  where: string;
}) {
  const { players, selected } = useContext(FilterContext);
  const strip = useRef<HTMLDivElement>(null);
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    // No celular a faixa rola de lado: deixa o escolhido à vista.
    const el = strip.current;
    const item = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !item) return;
    const from = item.offsetLeft - el.offsetLeft;
    if (from < el.scrollLeft || from + item.offsetWidth > el.scrollLeft + el.clientWidth)
      el.scrollLeft = from - (el.clientWidth - item.offsetWidth) / 2;
  }, [selectedId]);

  if (players.length < 3) return null;
  const count = selected ? games.filter((g) => g.includes(selected.id)).length : 0;
  return (
    <div className="mb-5">
      <div ref={strip} className="pf-strip" role="group" aria-label="Filtrar partidas por jogador">
        <button
          type="button"
          className="pf-item"
          aria-pressed={!selected}
          onClick={() => choose(null)}
        >
          <span className="pf-all" aria-hidden="true">
            <PeopleIcon width={24} height={24} />
          </span>
          <span className="pf-name">Todos</span>
        </button>
        {players.map((p) => (
          <button
            key={p.id}
            type="button"
            className="pf-item"
            aria-pressed={p.id === selectedId}
            title={p.name}
            onClick={() => choose(p.id === selectedId ? null : p.id)}
          >
            <Avatar name={p.name} photoUrl={p.photoUrl} avatar={p.avatar} size={44} />
            <span className="pf-name">{p.name}</span>
          </button>
        ))}
      </div>
      <p className="text-body text-muted" aria-live="polite">
        {selected &&
          (count > 0
            ? `${plural(count, "jogo", "jogos")} de ${selected.name} ${where}`
            : `${selected.name} não tem jogos ${where}.`)}
      </p>
    </div>
  );
}

/** Só aparece sem filtro ou quando o jogador escolhido está entre `ids`. */
export function ForPlayers({
  ids,
  className,
  style,
  children,
}: {
  ids: number[];
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const { selected } = useContext(FilterContext);
  if (selected && !ids.includes(selected.id)) return null;
  return (
    <div className={className} style={style}>
      {children}
    </div>
  );
}

/** Na chave os jogos não somem (ela perderia o desenho): os outros ficam apagados. */
export function DimForPlayers({ ids, children }: { ids: number[]; children: ReactNode }) {
  const { selected } = useContext(FilterContext);
  const off = selected != null && !ids.includes(selected.id);
  return <div className={`pf-dim ${off ? "is-off" : ""}`}>{children}</div>;
}
