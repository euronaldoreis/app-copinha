"use client";

import { useState, type PointerEvent } from "react";

export interface EloChartPoint {
  id: number;
  rating: number;
  delta: number;
  /** "Copinha 12 · Semifinal" */
  where: string;
  /** "2 x 1 Paulo" */
  game: string;
}

const W = 340;
const H = 150;
const PAD = { top: 14, right: 12, bottom: 10, left: 38 };
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * Evolução da força, um ponto por jogo. Passar o dedo ou o mouse (ou usar as
 * setas) mostra o jogo de cada ponto.
 */
export function EloChart({ points, start, name }: { points: EloChartPoint[]; start: number; name: string }) {
  const [active, setActive] = useState<number | null>(null);
  // o primeiro ponto é a força inicial, antes de qualquer jogo
  const values = [start, ...points.map((p) => p.rating)];
  const lo = Math.floor((Math.min(...values) - 10) / 50) * 50;
  const hi = Math.ceil((Math.max(...values) + 10) / 50) * 50;
  const x = (i: number) => PAD.left + (i / (values.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const last = values.length - 1;
  const at = active ?? last;
  const shown = at > 0 ? points[at - 1] : null;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * last);
    setActive(Math.max(0, Math.min(last, i)));
  };

  return (
    <div className="elo-chart">
      <p className="elo-chart-tip" aria-live="polite">
        {shown ? (
          <>
            <span className="truncate">
              <b>{shown.game}</b> · {shown.where}
            </span>
            <span className="num shrink-0">
              <b>{shown.rating}</b> ({signed(shown.delta)})
            </span>
          </>
        ) : (
          <>
            <span>Antes do primeiro jogo</span>
            <b className="num">{start}</b>
          </>
        )}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full touch-pan-y"
        role="slider"
        tabIndex={0}
        aria-label={`Evolução da força de ${name}, jogo a jogo`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={at}
        aria-valuetext={shown ? `${shown.game}, ${shown.where}: força ${shown.rating}` : `Início: ${start}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          setActive(Math.max(0, Math.min(last, at + step)));
        }}
      >
        {[hi, lo].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="elo-grid" />
            <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" className="elo-tick">
              {v}
            </text>
          </g>
        ))}
        {/* a força de quem está começando, como referência */}
        {start > lo && start < hi && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(start)} y2={y(start)} className="elo-grid is-start" />
            {Math.min(y(start) - y(hi), y(lo) - y(start)) > 14 && (
              <text x={PAD.left - 6} y={y(start) + 4} textAnchor="end" className="elo-tick">
                {start}
              </text>
            )}
          </g>
        )}
        {active != null && (
          <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} className="elo-cross" />
        )}
        <path d={line} className="elo-line" />
        <circle cx={x(at)} cy={y(values[at])} r="5" className="elo-dot" />
      </svg>
    </div>
  );
}
