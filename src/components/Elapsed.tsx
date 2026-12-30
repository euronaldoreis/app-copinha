"use client";

import { useSyncExternalStore } from "react";
import { formatDuration } from "@/lib/duration";

const subscribe = (tick: () => void) => {
  const timer = setInterval(tick, 10_000);
  return () => clearInterval(timer);
};
const minute = () => Math.floor(Date.now() / 60_000);

/** Tempo corrido desde `since`, que avança sozinho de minuto em minuto. */
export function Elapsed({ since, prefix = "" }: { since: string; prefix?: string }) {
  // no servidor não há "agora": aparece assim que a página abre
  const now = useSyncExternalStore(subscribe, minute, () => null);
  if (now == null) return null;
  // no mesmo minuto do começo, "agora" (arredondado) vem antes dele
  return `${prefix}${formatDuration(Math.max(0, now * 60_000 - Date.parse(since)))}`;
}
