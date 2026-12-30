"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { KINDS, releaseSummary, type ChangeKind, type Release } from "@/lib/changelog";
import { formatDate } from "@/lib/labels";
import { BrushIcon, ChevronIcon, StarIcon, WrenchIcon } from "./icons";

const LOOK = {
  novidade: { label: "Novidades", Icon: StarIcon },
  correcao: { label: "Correções", Icon: WrenchIcon },
  visual: { label: "Visual", Icon: BrushIcon },
} satisfies Record<ChangeKind, unknown>;

/** Última versão que a pessoa viu neste aparelho, para o aviso no Início. */
const SEEN_KEY = "copinha:versao-vista";

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    // sem armazenamento: melhor não avisar do que avisar sempre
    return null;
  }
}

/** Lista de versões, com filtro por tipo de mudança. A mais nova vem aberta. */
export function Changelog({ releases }: { releases: Release[] }) {
  const [only, setOnly] = useState<ChangeKind | null>(null);
  const latest = releases[0]?.version;

  useEffect(() => {
    try {
      localStorage.setItem(SEEN_KEY, latest);
    } catch {}
  }, [latest]);

  const shown = releases
    .map((r) => ({ ...r, changes: only ? r.changes.filter((c) => c.kind === only) : r.changes }))
    .filter((r) => r.changes.length > 0);

  return (
    <>
      <div
        className="rel-filter"
        role="group"
        aria-label="Tipo de mudança"
      >
        {[null, ...KINDS].map((kind) => {
          const { label, Icon } = kind ? LOOK[kind] : { label: "Tudo", Icon: null };
          return (
            <button
              // Recria o botão ao mudar de ativo (repintura no Safari do iPhone).
              key={`${label}:${only === kind}`}
              type="button"
              className="chip"
              aria-pressed={only === kind}
              onClick={() => setOnly(kind)}
            >
              {Icon && <Icon width={17} height={17} />}
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3">
        {shown.map((r) => (
          <details
            // filtrando, todas abrem; sem filtro, só a versão atual
            key={`${r.version}:${only}`}
            id={`v${r.version}`}
            className="card rel group"
            open={only != null || r.version === latest}
          >
            <summary>
              <b className="rel-version num">{r.version}</b>
              <span className="min-w-0 flex-1">
                <span className="rel-title">{r.title}</span>
                <span className="rel-about">
                  {formatDate(r.date)}
                  {r.version === latest ? (
                    <em>Versão atual</em>
                  ) : (
                    <span className="group-open:hidden"> · {releaseSummary(r)}</span>
                  )}
                </span>
              </span>
              <ChevronIcon className="shrink-0 text-accent group-open:rotate-90" />
            </summary>
            <div className="rel-body">
              {KINDS.map((kind) => {
                const list = r.changes.filter((c) => c.kind === kind);
                if (list.length === 0) return null;
                const { label, Icon } = LOOK[kind];
                return (
                  <section key={kind} className={`rel-kind is-${kind}`}>
                    <h3>
                      <Icon width={16} height={16} />
                      {label}
                    </h3>
                    <ul>
                      {list.map((c) => (
                        <li key={c.title}>
                          <b>{c.title}</b>
                          {c.text}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}

const subscribe = (tick: () => void) => {
  window.addEventListener("storage", tick);
  return () => window.removeEventListener("storage", tick);
};

/** Versão do app no pé do Início, com aviso enquanto a pessoa não viu o que mudou. */
export function VersionLink({ version, title }: { version: string; title: string }) {
  const seen = useSyncExternalStore(subscribe, readSeen, () => null);
  return (
    <Link href="/atualizacoes" className="rel-link">
      <b className="rel-version num">{version}</b>
      <span className="min-w-0 flex-1">
        <span className="rel-title">{title}</span>
        <span className="rel-about">Veja o que mudou</span>
      </span>
      {seen != null && seen !== version && <em className="rel-new">Novo</em>}
      <ChevronIcon className="shrink-0 text-accent" />
    </Link>
  );
}
