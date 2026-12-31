import { useId, type ReactNode } from "react";

// Ícones do menu de baixo, em peças que se mexem no toque. Parados, são iguais
// aos de icons.tsx (mesmos traços). As animações ficam em globals.css, em
// ".nav-play", e só usam transform e opacity.

export interface NavIconProps {
  /** Quantas vezes já tocaram na aba: cada toque recomeça a animação. */
  taps: number;
}

function NavIcon({ taps, children }: NavIconProps & { children: ReactNode }) {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="nav-icon"
    >
      {/* a chave nova recria as peças, e a animação toca do começo */}
      <g key={taps} className={taps > 0 ? "nav-play" : undefined}>
        {children}
      </g>
    </svg>
  );
}

/** Brilho de quatro pontas, no lugar e no tamanho pedidos. */
const Sparkle = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <path
    className="ni-sparkle"
    style={{ transformOrigin: `${x}px ${y}px` }}
    d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`}
  />
);

/** Início: a casa pula e a porta se abre, com a luz acesa lá dentro. */
export const HomeNavIcon = ({ taps }: NavIconProps) => (
  <NavIcon taps={taps}>
    <g className="ni-house">
      <path className="ni-light" d="M9 13h6v8H9Z" />
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
      <path d="M9 21v-8h6v8" />
      <path className="ni-door" d="M9 13h6v8H9Z" />
    </g>
  </NavIcon>
);

/** Edições: as espadas se erguem e batem uma na outra duas vezes, com faísca. */
export const SwordsNavIcon = ({ taps }: NavIconProps) => (
  <NavIcon taps={taps}>
    <g className="ni-sword-b">
      <path d="M14.5 6.5 18 3h3v3l-3.5 3.5" />
      <path d="m5 14 4 4M7 17l-3 3M3 19l2 2" />
      {/* o meio da lâmina, que parada fica atrás da outra espada */}
      <path className="ni-blade" d="M14.5 6.5l-8 8M17.5 9.5l-8 8" />
    </g>
    <g className="ni-sword-a">
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
    </g>
    <path className="ni-spark" d="M12 6V1.5M9 6.5 7 2.5M15 6.5l2-4M12 18v4" />
  </NavIcon>
);

/** Ranking: a taça sobe dourada, a luz passa por ela e os brilhos piscam. */
export function TrophyNavIcon({ taps }: NavIconProps) {
  const id = useId();
  return (
    <NavIcon taps={taps}>
      <defs>
        <clipPath id={id}>
          <path d="M18 2H6v7a6 6 0 0 0 12 0Z" />
        </clipPath>
      </defs>
      <g className="ni-cup">
        <path className="ni-gold" d="M18 2H6v7a6 6 0 0 0 12 0Z" />
        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
        <path d="M4 22h16M10 14.7V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.7V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
        <path d="M18 2H6v7a6 6 0 0 0 12 0Z" />
        <g clipPath={`url(#${id})`}>
          <path className="ni-shine" d="M3.5 17 8.5 0h3.5L7 17Z" />
        </g>
      </g>
      <Sparkle x={3} y={14} r={3} />
      <Sparkle x={21.5} y={13} r={3.5} />
      <Sparkle x={21} y={0.5} r={2.5} />
    </NavIcon>
  );
}

/** Lixos: a camisa vira de costas, mostra a 10 e volta. */
export const ShirtNavIcon = ({ taps }: NavIconProps) => (
  <NavIcon taps={taps}>
    <g className="ni-shirt">
      <path d="M8.5 3 3 6.2l2.2 4.6 2.3-1V21h9V9.8l2.3 1L21 6.2 15.5 3c-.4 1.6-1.8 2.7-3.5 2.7S8.9 4.6 8.5 3Z" />
      <path className="ni-number" d="M9.9 12v5.2M13.4 12c-2 0-2 5.2 0 5.2s2-5.2 0-5.2Z" />
    </g>
  </NavIcon>
);
