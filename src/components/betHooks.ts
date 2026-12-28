"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";

const everySecond = (tick: () => void) => {
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
};
const second = () => Math.floor(Date.now() / 1000);

/** Agora, em ms, de segundo em segundo. Null no servidor. */
export function useNow(): number | null {
  const now = useSyncExternalStore(everySecond, second, () => null);
  return now == null ? null : now * 1000;
}

/** De quanto em quanto tempo a tela busca apostas e placares novos. */
const REFRESH_MS = 15_000;

/** Mantém a página em dia enquanto ela está à vista, e ao voltar para ela. */
export function useLiveRefresh(live: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!live) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, live]);
}

/** Comportamento de janela: foco preso dentro, Esc fecha, a página de trás não rola. */
export function useDialog(close: () => void): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
      if (e.key === "Tab" && ref.current) {
        const items = [
          ...ref.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)"),
        ];
        if (items.length === 0) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey
          ? items[(i <= 0 ? items.length : i) - 1]
          : items[(i + 1) % items.length];
        next.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [close]);
  return ref;
}
