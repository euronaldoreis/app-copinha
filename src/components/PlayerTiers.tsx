"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import type { Skin } from "@/lib/shop";
import { badgeKey } from "@/lib/teamBadge";

// Categoria de cada jogador (nome em minúsculas -> campeao, esmeralda...), lida
// uma vez no layout. Define a cor da moldura do retrato em qualquer tela. Quem
// comprou moldura ou efeito na loja aparece com eles no lugar.
const TiersContext = createContext<Record<string, string>>({});
const SkinsContext = createContext<Record<string, Skin>>({});
const NO_SKIN: Skin = { frame: null, effect: null };

export function PlayerTiersProvider({
  tiers,
  skins,
  children,
}: {
  tiers: Record<string, string>;
  skins: Record<string, Skin>;
  children: ReactNode;
}) {
  return (
    <TiersContext.Provider value={tiers}>
      <SkinsContext.Provider value={skins}>{children}</SkinsContext.Provider>
    </TiersContext.Provider>
  );
}

/** Categoria do jogador pelo nome ("participou" para quem ainda não tem). */
export function usePlayerTier(name: string) {
  return useContext(TiersContext)[badgeKey(name)] ?? "participou";
}

/** Moldura e efeito que o jogador usa. */
export function usePlayerSkin(name: string): Skin {
  return useContext(SkinsContext)[badgeKey(name)] ?? NO_SKIN;
}

/**
 * Moldura do retrato: a que o jogador comprou na loja ou, sem ela, a da cor da
 * categoria dele (a mesma das cartas). Sem
 * `tier`, usa a categoria do jogador pelo nome; quem ainda não tem categoria
 * fica com a moldura escura.
 */
export function TierRing({
  name,
  tier,
  size,
  children,
}: {
  name: string;
  tier?: string | null;
  size: number;
  children: ReactNode;
}) {
  const own = usePlayerTier(name);
  const { frame } = usePlayerSkin(name);
  // A borda colorida acompanha o tamanho do retrato; a comprada é mais larga,
  // para dar para ver o desenho.
  const ring = frame ? Math.max(3, Math.round(size * 0.075)) : Math.max(2, Math.round(size * 0.05));
  return (
    <span
      className={`lb-avatar ${frame ? `fr fr-${frame}` : `lb-ring-${tier ?? own}`}`}
      style={{ "--ring": `${ring}px` } as CSSProperties}
    >
      {children}
    </span>
  );
}
