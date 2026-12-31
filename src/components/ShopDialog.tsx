"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { buyItemAction, removeItemAction, wearItemAction, type ActionState } from "@/app/actions";
import { formatCoins } from "@/lib/coins";
import { itemId, type ShopItem, type Skin } from "@/lib/shop";
import type { AvatarLook } from "@/lib/sprite";
import { TIER_LABELS, type Tier } from "@/lib/tier";
import { Avatar } from "./Avatar";
import { CardSkin } from "./CardSkin";
import { useDialog } from "./betHooks";
import { Coins } from "./ShopBrand";

export function CloseButton({ close }: { close: () => void }) {
  return (
    <button type="button" className="score-close" aria-label="Fechar" onClick={close}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/** O jogador que experimenta os itens. */
export interface Model {
  name: string;
  photoUrl: string | null;
  avatar: AvatarLook | null;
  tier: Tier;
}

export type ItemState = "loja" | "sua" | "uso";

/** A carta em tamanho grande, com a moldura e o efeito pedidos. */
export function SkinPreview({ model, skin }: { model: Model; skin: Skin }) {
  return (
    <div className={`player-card shop-preview tier-${model.tier}`}>
      <CardSkin skin={skin} />
      <span className="profile-card-photo">
        <Avatar
          name={model.name}
          photoUrl={model.photoUrl}
          avatar={model.avatar}
          size={104}
          tier={false}
        />
      </span>
      <span className="player-plate">
        <span className="text-title w-full truncate text-center !text-[17px] !leading-tight">
          {model.name}
        </span>
        <span className="text-[10px] font-black uppercase tracking-wide text-muted">
          {TIER_LABELS[model.tier]}
        </span>
      </span>
    </div>
  );
}

/** Um item da loja de perto, vestido na carta: comprar, usar ou tirar. */
export function ShopDialog({
  item,
  state,
  model,
  skin,
  balance,
  close,
}: {
  item: ShopItem;
  state: ItemState;
  model: Model;
  /** Como a carta fica com o item. */
  skin: Skin;
  /** Saldo; null para quem está sem o link de jogador. */
  balance: number | null;
  close: () => void;
}) {
  const ref = useDialog(close);
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [bought, setBought] = useState(false);
  const run = (action: () => Promise<ActionState>, after?: () => void) =>
    start(async () => {
      const result = await action();
      setError(result?.error ?? null);
      if (!result?.error) after?.();
    });
  const id = itemId(item);
  const missing = balance != null ? item.price - balance : 0;
  const kind = item.slot === "moldura" ? "Moldura" : "Efeito";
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
        aria-labelledby="shop-item-title"
        className="score-window shop-window outline-none"
      >
        <CloseButton close={close} />
        <div className={`shop-stage ${bought ? "is-new" : ""}`}>
          <SkinPreview model={model} skin={skin} />
        </div>
        <p className="shop-kind">{kind}</p>
        <h2 id="shop-item-title" className="text-title text-center">
          {item.name}
        </h2>
        <p className="shop-text">{item.text}</p>
        <div className="shop-buy" aria-live="polite">
          {state === "loja" ? (
            <>
              <p className="shop-price-line">
                <Coins amount={item.price} size={28} />
                {balance != null && missing <= 0 && (
                  <span className="shop-left">
                    sobram <b className="num">{formatCoins(balance - item.price)}</b>
                  </span>
                )}
              </p>
              {balance == null ? (
                <p className="shop-note">Para comprar, abra o seu link de jogador.</p>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary w-full justify-center"
                  disabled={busy || missing > 0}
                  onClick={() => run(() => buyItemAction(id), () => setBought(true))}
                >
                  {missing > 0
                    ? `${missing === 1 ? "Falta" : "Faltam"} ${formatCoins(missing)}`
                    : busy
                      ? "Comprando..."
                      : "Comprar e usar"}
                </button>
              )}
            </>
          ) : (
            <>
              <p className="shop-owned">
                {state === "sua"
                  ? "Você já tem. Falta usar."
                  : bought
                    ? "Comprado! Já está na sua carta."
                    : "Em uso na sua carta."}
              </p>
              {state === "sua" ? (
                <button
                  type="button"
                  className="btn btn-primary w-full justify-center"
                  disabled={busy}
                  onClick={() => run(() => wearItemAction(id))}
                >
                  Usar
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    className="btn btn-quiet justify-center"
                    disabled={busy}
                    onClick={() => run(() => removeItemAction(item.slot), () => setBought(false))}
                  >
                    Tirar
                  </button>
                  <button type="button" className="btn btn-primary justify-center" onClick={close}>
                    Pronto
                  </button>
                </div>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-center text-body text-danger">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
