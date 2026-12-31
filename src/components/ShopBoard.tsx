"use client";

import { useCallback, useState } from "react";
import { SHOP, itemId, type ShopItem, type ShopSlot, type Skin } from "@/lib/shop";
import { Avatar } from "./Avatar";
import { CardSkin } from "./CardSkin";
import { Coins } from "./ShopBrand";
import { ShopDialog, SkinPreview, type ItemState, type Model } from "./ShopDialog";

const SECTIONS: { slot: ShopSlot; title: string }[] = [
  { slot: "moldura", title: "Molduras" },
  { slot: "efeito", title: "Efeitos" },
];
const NOTHING: Skin = { frame: null, effect: null };

/** A vitrine: a carta como está agora e os itens, cada um numa cartinha. */
export function ShopBoard({
  model,
  skin,
  owned,
  balance,
}: {
  model: Model;
  /** O que o jogador usa agora. */
  skin: Skin;
  owned: string[];
  /** Null para quem está sem o link de jogador: só olha. */
  balance: number | null;
}) {
  const [open, setOpen] = useState<ShopItem | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const worn = (slot: ShopSlot) => (slot === "moldura" ? skin.frame : skin.effect);
  const stateOf = (item: ShopItem): ItemState =>
    worn(item.slot) === item.key ? "uso" : owned.includes(itemId(item)) ? "sua" : "loja";
  const nameOf = (slot: ShopSlot) =>
    SHOP.find((i) => i.slot === slot && i.key === worn(slot))?.name ?? "Nenhum";

  return (
    <>
      {balance != null && (
        <section className="shop-mine arena-stage card" aria-label="A sua carta">
          <SkinPreview model={model} skin={skin} />
          <dl>
            <div>
              <dt>Moldura</dt>
              <dd>{skin.frame ? nameOf("moldura") : "A da categoria"}</dd>
            </div>
            <div>
              <dt>Efeito</dt>
              <dd>{nameOf("efeito")}</dd>
            </div>
            <div>
              <dt>Seus itens</dt>
              <dd className="num">
                {owned.length} de {SHOP.length}
              </dd>
            </div>
          </dl>
        </section>
      )}
      {SECTIONS.map(({ slot, title }) => (
        <section key={slot}>
          <h2 className="shop-section">{title}</h2>
          <div className="shop-grid">
            {SHOP.filter((i) => i.slot === slot).map((item) => {
              const state = stateOf(item);
              const poor = state === "loja" && balance != null && balance < item.price;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`shop-item is-${state} ${poor ? "is-poor" : ""}`}
                  aria-haspopup="dialog"
                  onClick={() => setOpen(item)}
                >
                  <span className={`player-card tier-${model.tier} skin-still`}>
                    <CardSkin
                      skin={{ ...NOTHING, [slot === "moldura" ? "frame" : "effect"]: item.key }}
                    />
                    <Avatar
                      name={model.name}
                      photoUrl={model.photoUrl}
                      avatar={model.avatar}
                      size={58}
                      tier={false}
                    />
                  </span>
                  <span className="shop-item-name">{item.name}</span>
                  {state === "loja" ? (
                    <Coins amount={item.price} size={17} />
                  ) : (
                    <span className="shop-tag">{state === "uso" ? "Em uso" : "Já tem"}</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="shop-soon">
        <b>Em breve</b>
        Roupas, armaduras e montarias para o seu boneco. Vá juntando.
      </p>
      {open && (
        <ShopDialog
          key={itemId(open)}
          item={open}
          state={stateOf(open)}
          model={model}
          skin={{ ...skin, [open.slot === "moldura" ? "frame" : "effect"]: open.key }}
          balance={balance}
          close={close}
        />
      )}
    </>
  );
}
