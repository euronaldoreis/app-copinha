"use client";

import { useState, useTransition } from "react";
import { setTvViewAction } from "@/app/actions";
import type { TvView } from "@/lib/services";
import { TvIcon } from "./icons";

/**
 * Controle remoto da TV, no celular do admin: a TV que está na tela do sorteio
 * passa na hora para o modo TV da edição. Com `canGoBack`, dá para voltar.
 */
export function TvSwitch({
  editionId,
  view,
  canGoBack = false,
}: {
  editionId: number;
  /** Última tela pedida. */
  view: string | null;
  canGoBack?: boolean;
}) {
  const [sent, setSent] = useState<TvView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const show = (next: TvView) =>
    startTransition(async () => {
      const result = await setTvViewAction(editionId, next);
      setError(result?.error ?? null);
      setSent(result?.error ? null : next);
    });

  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => show("edicao")} disabled={pending}>
        <TvIcon width={20} height={20} />
        {pending ? "Enviando..." : "Mostrar a edição na TV"}
      </button>
      {canGoBack && view === "edicao" && (
        <button type="button" className="btn" onClick={() => show("sorteio")} disabled={pending}>
          Voltar a TV para o sorteio
        </button>
      )}
      {sent && !pending && (
        <p role="status" className="text-body text-muted">
          {sent === "edicao"
            ? "Pronto: a TV que está no sorteio passa para o modo TV da edição em instantes."
            : "Pronto: a TV volta para a tela do sorteio em instantes."}
        </p>
      )}
      {error && (
        <p role="alert" className="text-body text-danger">
          {error}
        </p>
      )}
    </>
  );
}
