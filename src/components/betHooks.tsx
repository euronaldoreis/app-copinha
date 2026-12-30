"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { ClockIcon } from "./icons";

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

/** De quanto em quanto tempo a tela busca novidades, se nada mais for dito. */
const REFRESH_MS = 15_000;

/** Mantém a página em dia enquanto ela está à vista, e ao voltar para ela. */
export function useLiveRefresh(live: boolean, every = REFRESH_MS) {
  const router = useRouter();
  useEffect(() => {
    if (!live) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, every);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, live, every]);
}

/** Comportamento de janela: foco preso dentro, Esc fecha, a página de trás não rola. */
export function useDialog(close: () => void): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // um campo com autoFocus já dentro da janela fica com o foco
    if (!ref.current?.contains(before)) ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
      if (e.key === "Tab" && ref.current) {
        const items = [
          ...ref.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled)"),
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

/** Ainda aceita aposta? `open` é o que o servidor viu; no navegador vale o relógio. */
export const isStillOpen = (open: boolean, closeAt: string | null, now: number | null) =>
  closeAt == null || now == null ? open : open && Date.parse(closeAt) > now;

/** Quanto falta até a hora marcada: "1:32" ("…" antes de o relógio começar). */
export function countdown(until: string, now: number | null): string {
  if (now == null) return "…";
  const left = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}

/** "Fecha em 1:32" */
export function BetClock({ closeAt, now }: { closeAt: string; now: number | null }) {
  return (
    <span className="is-hot" role="timer">
      <ClockIcon width={13} height={13} />
      {now == null ? "Fecha já" : `Fecha em ${countdown(closeAt, now)}`}
    </span>
  );
}
