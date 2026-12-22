"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ELO_MIN_GAMES, ELO_START, UPSET_MAX, type Forecast } from "@/lib/elo";
import { Arcade } from "./Arcade";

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
        className="card modal-window chance-window"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="heading">
            <Arcade>Como é a previsão</Arcade>
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="btn-hud shrink-0"
            onClick={close}
            aria-label="Fechar"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6 6 18"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* A conta deste jogo */}
        <div className="chance-basis">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Jogador</span>
                </th>
                <th scope="col">Força</th>
                <th scope="col">Chance</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{home}</th>
                <td>{chance.basis.home}</td>
                <td>{chance.home}%</td>
              </tr>
              <tr>
                <th scope="row">{away}</th>
                <td>{chance.basis.away}</td>
                <td>{chance.away}%</td>
              </tr>
              {chance.draw > 0 && (
                <tr>
                  <th scope="row">Empate</th>
                  <td>–</td>
                  <td>{chance.draw}%</td>
                </tr>
              )}
            </tbody>
          </table>
          <p>
            Retrospecto: <b>{h2hText(props)}</b>
          </p>
        </div>

        <ul className="chance-steps">
          <li>
            <b>Força.</b> Todos começam com {ELO_START}. A cada jogo, o vencedor tira pontos do
            perdedor: ganhar de alguém mais forte vale mais, e goleada pesa um pouco mais.
          </li>
          <li>
            <b>Diferença.</b> Quanto maior a distância entre as forças, maior a chance do mais
            forte. Com forças iguais, a chance é a mesma para os dois.
          </li>
          <li>
            <b>Retrospecto.</b> Quem costuma ir melhor que o esperado contra aquele adversário
            ganha um empurrão. Com poucos jogos entre os dois, quase não pesa.
          </li>
          <li>
            <b>Empate.</b> Sai de quantos jogos de grupo já empataram e é mais provável entre
            forças parecidas. No mata-mata não existe.
          </li>
          <li>
            <b>Zebra.</b> É quando vence quem tinha até {Math.round(UPSET_MAX * 100)}% de chance,
            sem contar o empate, e os dois já tinham {ELO_MIN_GAMES} jogos.
          </li>
        </ul>
        <p className="mt-3 text-[13px] font-bold text-muted">
          O time sorteado não entra na conta.{" "}
          <Link href="/ranking?aba=forca" className="text-accent underline" onClick={close}>
            Ver o ranking de força
          </Link>
        </p>
      </div>
    </div>,
    document.body,
  );
}
