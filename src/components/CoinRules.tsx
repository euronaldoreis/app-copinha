"use client";

import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { START_CANS } from "@/lib/bets";
import { COINS_PER_POINT, PODIUM_COINS } from "@/lib/coins";
import { useDialog } from "./betHooks";
import { CloseButton } from "./ShopDialog";
import { Coin3D } from "./icons3d";

/** "Como ganhar": de onde vêm as lixocoins, na janela padrão do app. */
export function CoinRules() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="bet-link" onClick={() => setOpen(true)}>
        Como ganhar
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
        aria-labelledby="coin-rules-title"
        className="score-window chance-window outline-none"
      >
        <CloseButton close={close} />
        <h2 id="coin-rules-title" className="flex items-center justify-center gap-2 text-title">
          <Coin3D width={32} height={32} />
          Lixocoins
        </h2>
        <p className="mt-2 text-center text-[15px] font-bold text-accent">
          Ganhe jogando, gaste na loja
        </p>
        <div className="chance-scroll" tabIndex={-1}>
          <table className="coin-table">
            <tbody>
              {(
                [
                  ["Vitória", 3 * COINS_PER_POINT],
                  ["Empate", COINS_PER_POINT],
                  ["Campeão", PODIUM_COINS.campeao],
                  ["Vice", PODIUM_COINS.vice],
                  ["Terceiro lugar", PODIUM_COINS.terceiro],
                ] as const
              ).map(([what, amount]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  <td>
                    <span className="coins num">
                      <Coin3D width={18} height={18} />
                      {amount}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="chance-steps">
            <li>
              <b>Quando cai</b>
              As moedas entram no saldo quando a copinha acaba. As copinhas antigas também contam.
              Vitória por W.O. não dá moeda.
            </li>
            <li>
              <b>Latinhas da Lixos Bet</b>
              Terminou a copinha com mais de {START_CANS}? O que passou disso vira lixocoin, uma por
              uma. É só tocar em trocar, na loja ou na Lixos Bet.
            </li>
            <li>
              <b>O que você compra é seu</b>
              Molduras e efeitos ficam guardados: troque ou tire quando quiser, sem pagar de novo. A
              moldura aparece no seu retrato em todo o app, com o fundo na cor da sua categoria.
            </li>
            <li>
              <b>Placar corrigido</b>
              Se um resultado antigo mudar, as moedas dele são refeitas.
            </li>
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
