"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { startEditionAction } from "@/app/actions";
import type { GroupDrawItem } from "@/lib/services";
import { Arcade } from "./Arcade";
import { useConfirm } from "./ConfirmDialog";
import { ExpandIcon } from "./icons";
import { PlayerSprite } from "./PlayerSprite";
import { useFullscreen, useWakeLock } from "./drawHooks";
import { GroupDraw3D, preloadDrawScene, supportsWebGL } from "./GroupDraw3D";
import { Stadium, Walker, prefersCalm } from "./stadium";

// Tempos de cada etapa do sorteio de um participante.
const NAME_SPIN_MS = 1300; // roleta de nomes no placar
const GROUP_SPIN_MS = 800; // roleta da letra do grupo
const SHOW_MS = 900; // nome e grupo parados no placar antes do próximo
// Troca de nome/letra nas roletas: começa rápida e vai perdendo força.
const TICK_FAST_MS = 55;
const TICK_SLOW_MS = 210;

type Phase = "name" | "group" | "show";

/** Largura (em pixels de layout) da cena no modo TV. A cena é ampliada para caber na tela. */
const TV_WIDTH = 1100;

/** Escala que faz a cena (de largura fixa) caber inteira na tela, sem cortar. */
function useFitScale(ref: React.RefObject<HTMLDivElement | null>, on: boolean) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const fit = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      setScale(Math.max(0.5, Math.min(3, window.innerWidth / w, window.innerHeight / h)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [ref, on]);
  return on ? scale : 1;
}

/** Placar eletrônico: sorteia o nome, depois a letra do grupo. */
function Scoreboard({
  draw,
  labels,
  placed,
  phase,
  tick,
}: {
  draw: GroupDrawItem[];
  labels: string[];
  placed: number;
  phase: Phase;
  tick: number;
}) {
  const done = placed >= draw.length;
  const current = draw[placed];
  const pool = draw.slice(placed);
  // Nas roletas os itens pulam de 3 em 3 para não parecerem em ordem.
  const spinning = pool.length ? pool[(tick * 3 + 1) % pool.length] : null;
  const shown = phase === "name" ? spinning : current;
  const letter =
    phase === "name"
      ? "?"
      : phase === "group"
        ? labels[tick % labels.length]
        : (current?.groupLabel ?? "?");

  return (
    <div className="scoreboard" aria-live="polite">
      <div className="flex items-center justify-between gap-3 font-pixel text-[13px] uppercase text-accent">
        <span>Sorteio dos grupos</span>
        <span className="num">
          {Math.min(placed + 1, draw.length)}/{draw.length}
        </span>
      </div>
      {done ? (
        <div className="flex min-h-[92px] flex-col items-center justify-center gap-2 text-center">
          <p className="text-title text-accent">Grupos definidos</p>
          <p className="text-body text-muted">A tabela de jogos já está pronta.</p>
        </div>
      ) : (
        <div className="flex min-h-[92px] items-center justify-between gap-3">
          <div className="min-w-0">
            <p
              // a chave reinicia a animação quando o nome para
              key={phase === "name" ? "spin" : current?.entryId}
              className={`truncate text-title ${
                phase === "name" ? "text-faint" : "animate-reveal"
              }`}
              aria-hidden={phase === "name"}
            >
              <Arcade>{shown?.playerName ?? ""}</Arcade>
            </p>
            <p className="mt-1 truncate text-body text-muted">
              {phase === "name" ? "Sorteando..." : (current?.teamName ?? "")}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <span className="font-pixel text-[13px] uppercase text-accent">
              Grupo
            </span>
            <span
              key={phase === "show" ? `ok-${current?.entryId}` : "spin"}
              className={`led scoreboard-letter ${
                phase === "show" ? "animate-reveal" : "text-faint"
              } ${phase === "name" ? "blink" : ""}`}
            >
              {letter}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Sorteio dos grupos no estádio: o placar sorteia o nome e o grupo, o jogador
 * pula para fora do caminhão de lixo e vai se juntar aos outros na área do
 * grupo dele no gramado.
 */
function GroupDrawOverlay({
  draw,
  closing,
  onClose,
  closeLabel = "Ver tabela de jogos",
  onFinished,
}: {
  draw: GroupDrawItem[];
  closing: boolean;
  onClose: () => void;
  closeLabel?: string;
  /** Chamado quando o último sorteado entra em campo. */
  onFinished?: () => void;
}) {
  // `placed`: quantos já foram sorteados por completo. O da vez entra em campo
  // assim que o grupo dele aparece no placar (fase "show").
  const [placed, setPlaced] = useState(0);
  const [phase, setPhase] = useState<Phase>("name");
  const [tick, setTick] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const tunnel = useRef<HTMLDivElement>(null);
  const done = placed >= draw.length;
  const remaining = draw.length - placed;
  const fullscreen = useFullscreen();
  const { toggle: toggleFullscreen } = fullscreen;
  const scene = useRef<HTMLDivElement>(null);
  const scale = useFitScale(scene, fullscreen.active);
  const [idle, setIdle] = useState(false);
  useWakeLock();

  // Em tela cheia, o cursor some quando o mouse fica parado; a tecla F alterna.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2500);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey && !e.altKey)
        toggleFullscreen();
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", onKey);
    };
  }, [toggleFullscreen]);

  const finished = useRef(onFinished);
  useEffect(() => {
    finished.current = onFinished;
  }, [onFinished]);
  useEffect(() => {
    if (done) finished.current?.();
  }, [done]);

  useEffect(() => {
    if (done) return;
    if (phase === "show") {
      const next = setTimeout(() => {
        setPlaced((p) => p + 1);
        setPhase("name");
      }, SHOW_MS);
      return () => clearTimeout(next);
    }
    // Sem roleta para quem pediu menos movimento; e no último não há suspense.
    const quick = prefersCalm() || remaining === 1;
    const wait =
      phase === "name" ? (quick ? 350 : NAME_SPIN_MS) : quick ? 300 : GROUP_SPIN_MS;
    const began = performance.now();
    let flicker: ReturnType<typeof setTimeout>;
    const flick = () => {
      const k = Math.min(1, (performance.now() - began) / wait);
      flicker = setTimeout(() => {
        setTick((t) => t + 1);
        flick();
      }, TICK_FAST_MS + (TICK_SLOW_MS - TICK_FAST_MS) * k * k);
    };
    flick();
    const land = setTimeout(
      () => setPhase(phase === "name" ? "group" : "show"),
      wait,
    );
    return () => {
      clearTimeout(flicker);
      clearTimeout(land);
    };
  }, [phase, done, remaining]);

  const labels = [...new Set(draw.map((d) => d.groupLabel ?? ""))].sort();
  const entered = Math.min(draw.length, placed + (phase === "show" ? 1 : 0));
  const zoneColumns =
    labels.length <= 2
      ? "grid-cols-2"
      : labels.length === 3
        ? "grid-cols-2 sm:grid-cols-3"
        : "grid-cols-2 sm:grid-cols-4";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sorteio dos grupos"
      // Em tela cheia a cena inteira é ampliada para a TV; as mesmas peças
      // ficam no lugar, então a animação não recomeça ao entrar ou sair.
      className={`fixed inset-0 z-50 bg-canvas ${
        fullscreen.active
          ? `flex items-center justify-center overflow-hidden ${idle ? "cursor-none" : ""}`
          : "overflow-y-auto"
      }`}
    >
      <div
        ref={scene}
        style={
          fullscreen.active
            ? { width: TV_WIDTH, flex: "none", transform: `scale(${scale})` }
            : undefined
        }
        className={`flex flex-col gap-5 px-4 py-6 ${
          fullscreen.active ? "" : "mx-auto min-h-full w-full max-w-3xl"
        }`}
      >
        <Scoreboard
          draw={draw}
          labels={labels}
          placed={placed}
          phase={phase}
          tick={tick}
        />

        <Stadium tunnel={tunnel} entrance="truck">

          {/* Gramado: uma área por grupo, com um lugar para cada participante. */}
          <div className={`turf relative z-10 grid ${zoneColumns}`}>
            {labels.map((label) => {
              const members = draw
                .map((item, index) => ({ item, index }))
                .filter((m) => (m.item.groupLabel ?? "") === label);
              return (
                <div key={label} className="zone">
                  <h3 className="zone-label">Grupo {label}</h3>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-x-1 gap-y-2">
                    {members.map(({ item, index }) => (
                      <div key={item.entryId} className="spot">
                        {index < entered && (
                          <Walker
                            walk={!skipped}
                            tunnel={tunnel}
                            className="flex w-full flex-col items-center gap-0.5"
                          >
                            <PlayerSprite name={item.playerName} avatar={item.avatar} />
                            <span className="field-name w-full truncate text-center">
                              {item.playerName}
                            </span>
                          </Walker>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Stadium>

        <div className="flex flex-wrap items-center justify-center gap-3 pb-4">
          {done ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onClose}
              disabled={closing}
              autoFocus
            >
              {closing ? "Abrindo..." : closeLabel}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setSkipped(true);
                setPhase("name");
                setPlaced(draw.length);
              }}
            >
              Pular animação
            </button>
          )}
          {fullscreen.supported && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={fullscreen.toggle}
              title="Tela cheia (tecla F)"
            >
              <ExpandIcon />
              {fullscreen.active ? "Sair da tela cheia" : "Tela cheia"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Botão que gera a tabela. Com grupos, mostra antes a animação do sorteio; a
 * página só é atualizada quando ela termina, para não entregar o resultado.
 */
export function StartPanel({
  editionId,
  hasGroups,
  manualGroups = false,
}: {
  editionId: number;
  hasGroups: boolean;
  /** Os grupos já foram montados à mão: não há sorteio para mostrar. */
  manualGroups?: boolean;
}) {
  const router = useRouter();
  const [draw, setDraw] = useState<GroupDrawItem[] | null>(null);
  // Estádio 3D quando o aparelho desenha WebGL; senão (ou se falhar), o sorteio em 2D.
  const [flat, setFlat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [ask, dialog] = useConfirm();

  const start = async (tv = false) => {
    const question = manualGroups
      ? "Gerar a tabela de jogos com os grupos que você montou?"
      : hasGroups
        ? "Sortear os grupos e gerar a tabela de jogos?"
        : "Sortear os confrontos e gerar a tabela de jogos?";
    if (!(await ask({ message: question, confirmLabel: "Gerar tabela" }))) return;
    setError(null);
    // Tela cheia só pode ser pedida logo depois de um clique: pedimos já aqui.
    if (tv) void document.documentElement.requestFullscreen?.().catch(() => {});
    startTransition(async () => {
      const result = await startEditionAction(editionId);
      if (result.error || !result.draw) {
        setError(result.error ?? "Não foi possível gerar a tabela.");
        if (document.fullscreenElement) void document.exitFullscreen();
        return;
      }
      if (hasGroups && !manualGroups) {
        setFlat(!supportsWebGL());
        setDraw(result.draw);
      }
      else router.refresh();
    });
  };

  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    startTransition(() => router.refresh());
  };

  return (
    <>
      {dialog}
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void start()}
        disabled={pending}
      >
        {pending && !draw ? "Gerando..." : "Gerar tabela e começar"}
      </button>
      {hasGroups && !manualGroups && (
        <button
          type="button"
          className="btn"
          onClick={() => void start(true)}
          disabled={pending}
          title="Gera a tabela e mostra o sorteio em tela cheia, para exibir na TV"
        >
          <ExpandIcon />
          Sortear na TV
        </button>
      )}
      {error && (
        <p role="alert" className="basis-full text-body text-danger">
          {error}
        </p>
      )}
      {draw &&
        (flat ? (
          <GroupDrawOverlay draw={draw} closing={pending} onClose={close} />
        ) : (
          <GroupDraw3D
            draw={draw}
            closing={pending}
            onClose={close}
            onFail={() => setFlat(true)}
          />
        ))}
    </>
  );
}

/**
 * Mostra de novo o sorteio dos grupos de uma edição já começada, na ordem em
 * que os participantes foram sorteados. Não muda nada na edição.
 */
export function DrawReplayButton({ items }: { items: GroupDrawItem[] }) {
  const [open, setOpen] = useState(false);
  const [flat, setFlat] = useState(false);
  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        className="btn btn-quiet"
        onClick={() => {
          setFlat(!supportsWebGL());
          setOpen(true);
        }}
      >
        <ExpandIcon />
        Rever sorteio
      </button>
      {open &&
        (flat ? (
          <GroupDrawOverlay draw={items} closing={false} onClose={close} closeLabel="Fechar" />
        ) : (
          <GroupDraw3D
            draw={items}
            closing={false}
            onClose={close}
            onFail={() => setFlat(true)}
            closeLabel="Fechar"
          />
        ))}
    </>
  );
}

/** Deixa o estádio 3D baixado antes do sorteio, se o aparelho for usá-lo. */
export function usePreloadGroupDraw(on: boolean) {
  useEffect(() => {
    if (!on) return;
    // depois que a tela assentou, para não disputar com ela
    const timer = setTimeout(() => supportsWebGL() && preloadDrawScene(), 1500);
    return () => clearTimeout(timer);
  }, [on]);
}

/**
 * Sorteio dos grupos para a tela da TV: começa sozinho, sem botão, e avisa
 * quando termina. Usa o estádio 3D quando o aparelho desenha WebGL.
 */
export function TvGroupDraw({
  items,
  onClose,
  onFinished,
}: {
  items: GroupDrawItem[];
  onClose: () => void;
  onFinished?: () => void;
}) {
  const [flat, setFlat] = useState(() => !supportsWebGL());
  return flat ? (
    <GroupDrawOverlay
      draw={items}
      closing={false}
      onClose={onClose}
      closeLabel="Ver grupos"
      onFinished={onFinished}
    />
  ) : (
    <GroupDraw3D
      draw={items}
      closing={false}
      onClose={onClose}
      onFail={() => setFlat(true)}
      closeLabel="Ver grupos"
      autoPlay
      onFinished={onFinished}
    />
  );
}
