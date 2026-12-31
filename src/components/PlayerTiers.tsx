"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import type { Skin } from "@/lib/shop";
import { badgeKey } from "@/lib/teamBadge";

// Categoria de cada jogador (nome em minúsculas -> campeao, esmeralda...), lida
// uma vez no layout. Define a cor da moldura do retrato em qualquer tela. Quem
// comprou moldura na loja aparece com ela, e a cor da categoria vai para o fundo.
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
 * Moldura do retrato na cor da categoria do jogador (a mesma das cartas). Quem
 * comprou moldura na loja usa a dela, e a cor da categoria passa para o fundo do
 * retrato (ver skins.css). Sem `tier`, usa a categoria do jogador pelo nome;
 * quem ainda não tem categoria fica com a moldura escura.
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
  // A borda acompanha o tamanho do retrato; a comprada é mais larga, para dar
  // para ver o desenho.
  const base = Math.max(2, Math.round(size * 0.05));
  const ring = frame ? Math.max(3, Math.round(size * 0.075)) : base;
  return (
    <span
      className={`lb-avatar lb-ring-${tier ?? own} ${frame ? `fr fr-${frame}` : ""}`}
      style={{ "--ring": `${ring}px`, "--base": `${base}px` } as CSSProperties}
    >
      {children}
    </span>
  );
}
