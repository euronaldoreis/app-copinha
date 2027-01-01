"use client";

import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { CLOSE_MS, FIRST_CLOSE_MS, HANDOUT_CANS, START_CANS } from "@/lib/bets";
import { LIVE_BETS } from "@/lib/features";
import { HOLD_MS } from "@/lib/liveBets";
import { useDialog } from "./betHooks";
import { CanIcon } from "./icons";

const minutes = (ms: number) => ms / 60_000;

/** "Como funciona": abre as regras da Lixos Bet, na janela padrão do app. */
export function BetRules() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="bet-link" onClick={() => setOpen(true)}>
        Como funciona
      </button>
      {open && <RulesDialog close={close} />}
    </>
  );
}

function RulesDialog({ close }: { close: () => void }) {
  const ref = useDialog(close);
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bet-rules-title"
        className="score-window chance-window outline-none"
      >
        <button type="button" className="score-close" aria-label="Fechar" onClick={close}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </button>
        <h2 id="bet-rules-title" className="flex items-center justify-center gap-2 text-title">
          <CanIcon width={26} height={32} />
          Lixos Bet
        </h2>
        <p className="mt-2 text-center text-[15px] font-bold text-accent">
          Só vale latinha, nunca dinheiro
        </p>
        <div className="chance-scroll" tabIndex={-1}>
          <ul className="chance-steps">
            <li>
              <b>Latinhas</b>
              Todo mundo começa a copinha com {START_CANS}. Quem fica sem nenhuma cata{" "}
              {HANDOUT_CANS} e volta para o jogo. O saldo não passa de uma copinha para outra: no fim, o que passou de {START_CANS} vira
              lixocoin.
            </li>
            <li>
              <b>Cotação</b>
              Sai da previsão do app: 50% de chance paga 2,00, e zebra paga mais. Vale a da hora em
              que você apostou.
            </li>
            <li>
              <b>Quando fecha</b>
              {minutes(CLOSE_MS)} minutos depois do placar do jogo anterior. No primeiro jogo,{" "}
              {minutes(FIRST_CLOSE_MS)} minutos depois do sorteio. Começou a partida, fecha
              na hora. Até lá dá para trocar ou desfazer.
            </li>
            {LIVE_BETS && (
              <>
                <li>
                  <b>Ao vivo</b>
                  Com a bola rolando dá para apostar quantas vezes quiser no mesmo jogo. Cada aposta fica com
                  a cotação da hora, que muda com o placar e o relógio. Fecha por {HOLD_MS / 1000}{" "}
                  segundos depois de cada gol e no fim do jogo, aos 80 do placar.
                </li>
                <li>
                  <b>Sem espiar o gol</b>
                  A aposta ao vivo só vale se ninguém fizer gol nos {HOLD_MS / 1000} segundos seguintes.
                  Se sair, ou se o jogo acabar, as latinhas voltam. Quem está jogando não aposta ao vivo.
                </li>
              </>
            )}
            <li>
              <b>Seu próprio jogo</b>
              Só dá para apostar em você mesmo.
            </li>
            <li>
              <b>Mata-mata</b>
              Não tem empate: vale quem passar, até nos pênaltis.
            </li>
            <li>
              <b>Campeão</b>
              Uma aposta por copinha em quem leva a taça, até o fim da fase de grupos. A cotação sai
              de milhares de simulações do resto da copinha.
            </li>
            <li>
              <b>Latinhas de volta</b>
              Se der W.O., o confronto mudar ou o seu campeão desistir, a aposta é devolvida. Se um placar for corrigido, os
              pagamentos são refeitos.
            </li>
            <li>
              <b>Ranking geral</b>
              Soma quanto cada um ganhou ou perdeu em todas as copinhas. Latinha catada não conta.
            </li>
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
