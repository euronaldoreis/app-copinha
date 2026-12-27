"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { TvView } from "@/lib/services";

/** Último pedido do admin para as TVs da edição. */
export interface TvRemote {
  view: string | null;
  seq: number;
}

/**
 * TV comandada pelo celular do admin: quando chega um pedido para mostrar a
 * outra tela, vai para ela sem recarregar a página (a tela cheia e o som
 * continuam). Pedidos de antes de a TV abrir não valem.
 */
export function useTvRemote(editionId: number, here: TvView, { view, seq }: TvRemote) {
  const router = useRouter();
  const [seen] = useState(seq);
  const target = seq !== seen && view !== here ? view : null;
  useEffect(() => {
    if (target === "edicao") router.replace(`/edicoes/${editionId}/tv`);
    else if (target === "sorteio") router.replace(`/edicoes/${editionId}/escolha/tv`);
  }, [router, editionId, target]);
}

/** Tela cheia do navegador: `active` acompanha também a saída pela tecla Esc. */
export function useFullscreen() {
  // O sorteio só aparece depois de um clique, já no navegador: dá para ler direto.
  const [active, setActive] = useState(() => document.fullscreenElement != null);
  const [supported] = useState(() => Boolean(document.documentElement.requestFullscreen));

  useEffect(() => {
    const sync = () => setActive(document.fullscreenElement != null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  return { active, supported, toggle };
}

/** Mantém a tela da TV acesa enquanto o sorteio está aberto (quando o navegador permite). */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    const acquire = async () => {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
        if (closed) void lock?.release();
      } catch {
        // sem suporte ou negado: segue sem
      }
    };
    void acquire();
    const again = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", again);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", again);
      void lock?.release();
    };
  }, []);
}
