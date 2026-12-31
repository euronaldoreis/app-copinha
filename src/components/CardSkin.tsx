"use client";

import type { Skin } from "@/lib/shop";
import { usePlayerSkin } from "./PlayerTiers";

/**
 * Moldura e efeito comprados na loja, por cima da carta (.player-card). A arte
 * fica em src/app/skins.css. Com `skin`, mostra aquela combinação em vez da que
 * o jogador usa (a prévia da loja).
 */
export function CardSkin({ name = "", skin }: { name?: string; skin?: Skin }) {
  const own = usePlayerSkin(name);
  const { frame, effect } = skin ?? own;
  return (
    <>
      {effect && (
        <span className={`card-fx fx-${effect}`} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      {frame && (
        <>
          <span className="card-gloss" aria-hidden="true" />
          <span className={`card-fr fr-${frame}`} aria-hidden="true">
            <i />
          </span>
        </>
      )}
    </>
  );
}
