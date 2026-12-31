// Ícones de contorno (traço de 2px, pontas redondas), no tamanho 24x24. Herdam
// a cor do texto (currentColor); o tamanho se muda com width/height.
import type { ReactNode, SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;

function icon(body: ReactNode) {
  return function Icon(props: P) {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {body}
      </svg>
    );
  };
}

export const HomeIcon = icon(
  <>
    <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" />
    <path d="M9 21v-8h6v8" />
  </>,
);

/** Espadas cruzadas: a tela de edições (as batalhas). */
export const SwordsIcon = icon(
  <>
    <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
    <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
    <path d="M14.5 6.5 18 3h3v3l-3.5 3.5" />
    <path d="m5 14 4 4M7 17l-3 3M3 19l2 2" />
  </>,
);

export const CalendarIcon = icon(
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </>,
);

export const ClockIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </>,
);

/** Estádio com bandeira: o local da edição. */
export const StadiumIcon = icon(
  <>
    <ellipse cx="12" cy="11" rx="9.5" ry="3.5" />
    <path d="M2.5 11v5.5C2.5 18.8 6.5 21 12 21s9.5-2.2 9.5-4.5V11" />
    <path d="M12 7.5V2l4.5 1.8L12 5.5M8 14.5v5.8M16 14.5v5.8" />
  </>,
);

export const ChartIcon = icon(
  <>
    <path d="M4 20V10M12 20V4M20 20v-7" />
  </>,
);

/** Carta de jogador: a tela de jogadores. */
export const CardIcon = icon(
  <>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <path d="m12 8 2.6 4-2.6 4-2.6-4Z" />
  </>,
);

export const PeopleIcon = icon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
    <path d="M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.4c2 .8 3.5 2.6 3.5 5.6" />
  </>,
);

export const TrophyIcon = icon(
  <>
    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
    <path d="M4 22h16M10 14.7V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.7V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
    <path d="M18 2H6v7a6 6 0 0 0 12 0Z" />
  </>,
);

export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);

/** Seta para a direita; gire 180° para voltar. */
export const ChevronIcon = icon(<path d="m9 5 7 7-7 7" />);

export const ShuffleIcon = icon(
  <>
    <path d="M3 7h3.5c2 0 3.2.9 4.3 2.5L13 13c1.1 1.6 2.3 2.5 4.3 2.5H21" />
    <path d="M3 17h3.5c2 0 3.2-.9 4.3-2.5M13 9.5C14.1 7.9 15.3 7 17.3 7H21" />
    <path d="m18.5 4.5 2.5 2.5-2.5 2.5M18.5 13l2.5 2.5-2.5 2.5" />
  </>,
);

/** Duas setas em ciclo: trocar uma coisa por outra. */
export const SwapIcon = icon(
  <>
    <path d="M4 9h13l-3.5-3.5" />
    <path d="M20 15H7l3.5 3.5" />
  </>,
);

/** Raio: força do jogador. */
export const BoltIcon = icon(<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z" />);

/** Seta subindo: a fase, quem vem melhorando. */
export const TrendIcon = icon(
  <>
    <path d="m3 17 6-6 4 4 8-8" />
    <path d="M15 7h6v6" />
  </>,
);

export const LockIcon = icon(
  <>
    <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    <path d="M12 15v2" />
  </>,
);

export const LogoutIcon = icon(
  <>
    <path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H9" />
    <path d="M16 8l4 4-4 4M20 12H9" />
  </>,
);

export const PencilIcon = icon(
  <>
    <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17Z" />
    <path d="m14.5 7.5 3 3" />
  </>,
);

export const BallIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m12 8 3.6 2.6-1.4 4.2H9.8l-1.4-4.2Z" />
    <path d="M12 8V3.2M15.6 10.6l4.6-1.5M14.2 14.8l2.9 3.9M9.8 14.8l-2.9 3.9M8.4 10.6 3.8 9.1" />
  </>,
);

// Três setas em roda (reciclagem), calculadas: cada uma é um arco de 78 graus
// com a ponta em triângulo.
export const RECYCLE_ARROWS = [0, 120, 240].map((start) => {
  const at = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [12 + r * Math.cos(a), 12 + r * Math.sin(a)] as const;
  };
  const [x0, y0] = at(start + 14, 7.5);
  const [x1, y1] = at(start + 92, 7.5);
  const tip = at(start + 108, 7.5);
  const left = at(start + 86, 11.2);
  const right = at(start + 86, 3.8);
  return {
    arc: `M${x0.toFixed(2)} ${y0.toFixed(2)}A7.5 7.5 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    head: `M${left[0].toFixed(2)} ${left[1].toFixed(2)}L${tip[0].toFixed(2)} ${tip[1].toFixed(2)}L${right[0].toFixed(2)} ${right[1].toFixed(2)}Z`,
  };
});

export const RecycleIcon = icon(
  <>
    {RECYCLE_ARROWS.map((a, i) => (
      <g key={i}>
        <path d={a.arc} strokeWidth="3" />
        <path d={a.head} fill="currentColor" strokeWidth="1.5" />
      </g>
    ))}
  </>,
);

export const SaveIcon = icon(
  <>
    <path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
    <path d="M8 3v5h7V3M8 21v-7h8v7" />
  </>,
);

export const CheckIcon = icon(<path d="m4.5 12.5 5 5 10-11" />);

export const ExpandIcon = icon(
  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
);

export const TvIcon = icon(
  <>
    <rect x="3" y="5" width="18" height="12" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </>,
);

export const TrashIcon = icon(
  <>
    <path d="M4 7h16M9.5 7V4.5h5V7" />
    <path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
    <path d="M10 11v6M14 11v6" />
  </>,
);

/** Camisa de futebol: jogadores. */
export const ShirtIcon = icon(
  <path d="M8.5 3 3 6.2l2.2 4.6 2.3-1V21h9V9.8l2.3 1L21 6.2 15.5 3c-.4 1.6-1.8 2.7-3.5 2.7S8.9 4.6 8.5 3Z" />,
);

/** Estrela: finais disputadas. */
export const StarIcon = icon(
  <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8Z" />,
);

/** Chave de boca: correção de defeito. */
export const WrenchIcon = icon(
  <path d="M20.5 7.2a5 5 0 0 1-6.6 6l-6.6 6.7a2.2 2.2 0 0 1-3.1-3.1l6.6-6.7a5 5 0 0 1 6-6.6l-2.9 3 .5 2.7 2.7.5Z" />,
);

/** Pincel: ajuste visual. */
export const BrushIcon = icon(
  <>
    <path d="M20.5 3.5c-4 1-8.2 4.6-10.4 8.3l2.1 2.1c3.7-2.2 7.3-6.4 8.3-10.4Z" />
    <path d="M8.9 13.3c-2.3-.3-4 1.2-4.2 3.3-.1 1.4-.7 2.3-1.7 2.9 3.4 1.5 7.7.7 8.1-3.2" />
  </>,
);

/** Degraus do pódio. */
export const PodiumIcon = icon(
  <>
    <path d="M9 21V8h6v13" />
    <path d="M3 21v-8h6M15 21v-5h6v5" />
    <path d="M2 21h20" />
  </>,
);

/** Coroa: o primeiro colocado. */
export const CrownIcon = icon(
  <>
    <path d="M3 18 2 7l5.5 4.5L12 4l4.5 7.5L22 7l-1 11Z" />
    <path d="M3 21h18" />
  </>,
);

/** Medalha com fita: segundo e terceiro lugares. */
export const MedalIcon = icon(
  <>
    <path d="m8 3 4 7 4-7" />
    <circle cx="12" cy="15.5" r="5.5" />
  </>,
);

/** Engrenagem: configurações. */
export const SettingsIcon = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    <circle cx="12" cy="12" r="6.5" />
  </>,
);

/** Latinha amassada: a moeda da Lixos Bet. Tem cores próprias. */
export function CanIcon(props: P) {
  return (
    <svg width="16" height="20" viewBox="0 0 24 30" aria-hidden="true" {...props}>
      <path
        d="M4 6.5C4 5 5 4 6.5 3.5h11C19 4 20 5 20 6.5v17c0 1.5-1 2.5-2.5 3h-11C5 26 4 25 4 23.5Z"
        fill="#37b455"
        stroke="#0a1a52"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M4.5 9h15v11.5h-15Z" fill="#ffd95e" />
      <path d="M7 5h10" stroke="#e8eefc" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="m12 11 2.6 4H9.4ZM9.4 18.5h5.2"
        fill="none"
        stroke="#0a1a52"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
