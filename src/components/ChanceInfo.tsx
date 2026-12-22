"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ELO_MIN_GAMES, ELO_START, UPSET_MAX, type Forecast } from "@/lib/elo";
import { BoltIcon } from "./icons";

interface Props {
  chance: Forecast;
  home: string;
  away: string;
}

/** O "i" da previsão: abre a explicação de como a chance é calculada. */
export function ChanceInfo(props: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        className="chance-info"
        onClick={() => setOpen(true)}
        aria-label="Como a previsão é feita"
        title="Como a previsão é feita"
      >
        <span aria-hidden="true">i</span>
      </button>
      {open && <InfoDialog {...props} close={close} />}
    </>
  );
}

/** Quem o retrospecto ajuda e quanto. */
function h2hText({ chance, home, away }: Props) {
  const { h2h } = chance.basis;
  if (h2h === 0) return "não pesou";
  return `+${Math.abs(h2h)} de força para ${h2h > 0 ? home : away}`;
}

/** Quadro de número, como os do ranking; o maior dos dois fica dourado. */
function Stat({ label, value, lead = false }: { label: string; value: string | number; lead?: boolean }) {
  return (
    <div className={`rk-stat ${lead ? "rk-gold" : ""}`}>
      <span className="num rk-stat-value">{value}</span>
      <span className="rk-stat-label max-w-full truncate">{label}</span>
    </div>
  );
}

function InfoDialog({ close, ...props }: Props & { close: () => void }) {
  const { chance, home, away } = props;
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    // a página de trás não rola com a janela aberta
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [close]);

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="score-window chance-window"
      >
        <button
          ref={closeRef}
          type="button"
          className="score-close"
          aria-label="Fechar"
          onClick={close}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6 6 18"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <h2 id={titleId} className="flex items-center justify-center gap-2 text-title">
          <BoltIcon
            width={30}
            height={30}
            className="text-[#dbe7ff] drop-shadow-[2px_2px_0_#0a1a52]"
          />
          Previsão
        </h2>
        <p className="mt-2 text-center text-[15px] font-bold text-accent">
          Como a chance é calculada
        </p>

        {/* só o miolo rola: o X fica para fora da moldura */}
        <div className="chance-scroll" tabIndex={-1}>
          <p className="rk-title">Chance neste jogo</p>
          <div className={`rk-grid ${chance.draw > 0 ? "" : "is-pair"}`}>
            <Stat label={home} value={`${chance.home}%`} lead={chance.home > chance.away} />
            {chance.draw > 0 && <Stat label="Empate" value={`${chance.draw}%`} />}
            <Stat label={away} value={`${chance.away}%`} lead={chance.away > chance.home} />
          </div>

          <p className="rk-title">Força de cada um</p>
          <div className="rk-grid is-pair">
            <Stat label={home} value={chance.basis.home} lead={chance.basis.home > chance.basis.away} />
            <Stat label={away} value={chance.basis.away} lead={chance.basis.away > chance.basis.home} />
          </div>
          <p className="mt-3 text-center text-[13px] font-bold text-[#dbe7ff]">
            Retrospecto: <b className="font-black text-white">{h2hText(props)}</b>
          </p>

          <p className="rk-title">Como é a conta</p>
          <ul className="chance-steps">
            <li>
              <b>Força</b>
              Todos começam com {ELO_START}. A cada jogo, o vencedor tira pontos do perdedor:
              ganhar de alguém mais forte vale mais, e goleada pesa um pouco mais.
            </li>
            <li>
              <b>Diferença</b>
              Quanto maior a distância entre as forças, maior a chance do mais forte.
            </li>
            <li>
              <b>Retrospecto</b>
              Quem costuma ir melhor que o esperado contra aquele adversário ganha um empurrão.
              Com poucos jogos entre os dois, quase não pesa.
            </li>
            <li>
              <b>Empate</b>
              Sai de quantos jogos de grupo já empataram e é mais provável entre forças
              parecidas. No mata-mata não existe.
            </li>
            <li>
              <b>Zebra</b>
              É quando vence quem tinha até {Math.round(UPSET_MAX * 100)}% de chance, sem contar o
              empate, e os dois já tinham {ELO_MIN_GAMES} jogos.
            </li>
          </ul>
          <p className="mt-3 text-center text-[13px] font-bold text-[#dbe7ff]">
            O time sorteado não entra na conta.
          </p>
          <Link href="/ranking?aba=forca" className="btn btn-primary mt-4 w-full" onClick={close}>
            Ver ranking de força
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
