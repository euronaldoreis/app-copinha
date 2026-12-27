"use client";

import "@fontsource/silkscreen/latin-400.css";
import "@fontsource/silkscreen/latin-700.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { GroupDrawItem } from "@/lib/services";
import { isMuted, setMuted, stopAudio, unlockAudio } from "@/lib/sfx";
import type { BoardState, DrawScene } from "./draw3d/stadiumScene";
import { useFullscreen, useWakeLock } from "./drawHooks";
import { ExpandIcon } from "./icons";
import { TeamShield } from "./TeamShield";

/** O aparelho consegue desenhar a cena 3D? Se não, a tela usa o sorteio em 2D. */
export function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

type IntroStage = "on" | "crane" | "off";

/** Baixa a cena antes da hora, para o sorteio abrir sem espera. */
export function preloadDrawScene() {
  void import("./draw3d/stadiumScene").catch(() => {});
}

/** Roleta de nomes: uma fita que corre e perde velocidade até parar no sorteado. */
function NameReel({ names, seconds }: { names: string[]; seconds: number }) {
  return (
    <div className="d3-reel" aria-hidden="true">
      <div
        className="d3-reel-tape"
        style={
          { "--n": names.length - 1, animationDuration: `${seconds}s` } as CSSProperties
        }
      >
        {names.map((name, i) => (
          <div key={i}>{name}</div>
        ))}
      </div>
    </div>
  );
}

/** Placar do sorteio: roleta do nome, depois da letra do grupo. */
function Board({
  state: s,
  spinning,
  hidden,
}: {
  state: BoardState | null;
  /** Letra que está passando na roleta do grupo. */
  spinning: { letter: string; color: string } | null;
  hidden: boolean;
}) {
  const shown = s?.phase === "show";
  const letter = s?.phase === "group" && spinning ? spinning : s;
  return (
    <div
      className={`d3-board ${hidden ? "is-hidden" : ""} ${shown && !s?.done ? "is-lock" : ""}`}
      style={{ "--d3-group": letter?.color ?? "#ffd23f" } as CSSProperties}
      aria-live="polite"
    >
      <div className="d3-head">
        <span>Sorteio dos grupos</span>
        <span>{s ? `${Math.min(s.placed + 1, s.total)}/${s.total}` : ""}</span>
      </div>
      {s?.done ? (
        <div className="d3-done">
          <b>Grupos definidos</b>
          <small>A tabela de jogos já está pronta.</small>
        </div>
      ) : (
        <div className="d3-row">
          <div className="min-w-0 flex-1">
            {!s || s.phase === "name" ? (
              <>
                {s && <NameReel key={s.placed} names={s.reel} seconds={s.spin} />}
                <div className="d3-team">Sorteando...</div>
              </>
            ) : (
              // a chave é a mesma até o fim do sorteado: o nome só bate uma vez
              <div key={s.placed} className="d3-hit">
                <div className="d3-name">{s.name}</div>
                <div className="d3-team">
                  {s.team && <TeamShield team={s.team} size={20} />}
                  <span className="truncate">{s.team}</span>
                </div>
                {s.champion && <div className="d3-champ">🏆 Atual campeão</div>}
              </div>
            )}
          </div>
          <div className="d3-gbox">
            <span>Grupo</span>
            <div
              key={shown ? `l-${s.placed}` : `${s?.phase}-${letter?.letter}`}
              className={`d3-letter ${shown ? "is-hit" : s?.phase === "group" ? "is-flip" : "is-blink"}`}
            >
              {letter?.letter ?? "?"}
            </div>
          </div>
        </div>
      )}
      {/* quantos já saíram */}
      <div className="d3-progress" aria-hidden="true">
        <i style={{ transform: `scaleX(${s ? Math.min(1, (s.placed + (shown ? 1 : 0)) / s.total) : 0})` }} />
      </div>
    </div>
  );
}

/**
 * Sorteio dos grupos em 3D, como numa transmissão: o caminhão de lixo chega à
 * arena, a câmera fecha na tampa enquanto o nome roda, corre atrás do sorteado
 * pelo corredor da torcida e sobe até o grupo dele. O campeão da edição
 * anterior entra com o troféu.
 */
export function GroupDraw3D({
  draw,
  closing,
  onClose,
  onFail,
  closeLabel = "Ver tabela de jogos",
  autoPlay = false,
  onFinished,
}: {
  draw: GroupDrawItem[];
  closing: boolean;
  /** Texto do botão que fecha o sorteio no fim. */
  closeLabel?: string;
  onClose: () => void;
  /** A cena não pôde ser montada: quem chama mostra o sorteio em 2D. */
  onFail: () => void;
  /** Começa sozinho, sem o botão "Começar sorteio" (tela da TV). */
  autoPlay?: boolean;
  /** Chamado quando o último sorteado chega ao grupo. */
  onFinished?: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const scene = useRef<DrawScene | null>(null);
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<BoardState | null>(null);
  const [spinning, setSpinning] = useState<{ letter: string; color: string } | null>(null);
  // Cada corte de câmera monta a vinheta de novo, e a animação dela recomeça.
  const [cuts, setCuts] = useState(0);
  const [intro, setIntro] = useState<IntroStage>("off");
  const [done, setDone] = useState(false);
  const [idle, setIdle] = useState(false);
  // No celular o som só pode tocar depois de um toque: o sorteio começa no botão.
  const [started, setStarted] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const fullscreen = useFullscreen();
  const { toggle: toggleFullscreen } = fullscreen;
  useWakeLock();

  // A lista só muda se o sorteio for refeito; a cena é montada uma vez por sorteio.
  const items = useRef(draw);
  const fail = useRef(onFail);
  const finished = useRef(onFinished);
  const auto = useRef(autoPlay);
  useEffect(() => {
    fail.current = onFail;
    finished.current = onFinished;
  }, [onFail, onFinished]);

  useEffect(() => {
    let cancelled = false;
    let created: DrawScene | null = null;
    // three.js só é baixado quando o sorteio abre.
    import("./draw3d/stadiumScene")
      .then(({ createDrawScene }) => {
        if (cancelled || !stage.current || !tags.current) return;
        created = createDrawScene({
          container: stage.current,
          tagsLayer: tags.current,
          items: items.current,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          autoStart: false,
          insets: () => ({
            top: (board.current?.getBoundingClientRect().bottom ?? 0) + 6,
            bottom: window.innerHeight - (bar.current?.getBoundingClientRect().top ?? window.innerHeight) + 6,
          }),
          onBoard: (next) => {
            setSpinning(null);
            setState(next);
          },
          onLetter: (letter, color) => setSpinning({ letter, color }),
          onCut: () => setCuts((n) => n + 1),
          onIntro: (active, fading) => setIntro(active ? "on" : fading ? "crane" : "off"),
          onDone: () => {
            setDone(true);
            finished.current?.();
          },
        });
        scene.current = created;
        setLoading(false);
        if (auto.current) {
          setStarted(true);
          created.start();
        }
      })
      .catch(() => {
        if (!cancelled) fail.current();
      });
    return () => {
      cancelled = true;
      created?.dispose();
      scene.current = null;
      stopAudio();
    };
  }, []);

  // Em tela cheia, o cursor some quando o mouse fica parado; a tecla F alterna.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2500);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey && !e.altKey) toggleFullscreen();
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

  // Vai direto no <body>: um ancestral com transform/animação prenderia o
  // position: fixed dentro dele em vez de cobrir a tela.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sorteio dos grupos"
      className={`draw3d fixed inset-0 z-50 overflow-hidden ${fullscreen.active && idle ? "cursor-none" : ""}`}
    >
      <div ref={stage} className="absolute inset-0" />
      <div ref={tags} aria-hidden="true" />
      {cuts > 0 && (
        <div key={cuts} className="d3-wipe" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem pequena e fixa, sem otimização */}
          <img src="/brasao.png" alt="" />
        </div>
      )}
      <div ref={board} className="d3-board-wrap">
        <Board state={state} spinning={spinning} hidden={loading || !started || intro !== "off"} />
      </div>
      <div className={`d3-intro ${intro === "on" && !loading ? "is-on" : ""}`} aria-hidden={intro !== "on"}>
        <div className="d3-live">
          <i />
          AO VIVO
        </div>
        <b>Copinha dos Lixos</b>
        <small>Sorteio dos grupos</small>
      </div>
      {!loading && !started && (
        <div className="d3-start">
          <b>Sorteio dos grupos</b>
          <small>Aumente o som da TV ou do celular</small>
          <button
            type="button"
            className="d3-btn is-primary is-big"
            autoFocus
            onClick={() => {
              unlockAudio();
              setStarted(true);
              scene.current?.start();
            }}
          >
            Começar sorteio
          </button>
        </div>
      )}
      <div ref={bar} className="d3-bar">
        {!started ? null : done ? (
          <>
            <button type="button" className="d3-btn is-primary" onClick={onClose} disabled={closing} autoFocus>
              {closing ? "Abrindo..." : closeLabel}
            </button>
            <button
              type="button"
              className="d3-btn"
              onClick={() => {
                setDone(false);
                setState(null);
                scene.current?.replay();
              }}
            >
              Rever sorteio
            </button>
          </>
        ) : (
          <button type="button" className="d3-btn" onClick={() => scene.current?.skip()} disabled={loading}>
            Pular animação
          </button>
        )}
        <button
          type="button"
          className="d3-btn"
          aria-pressed={!muted}
          title={muted ? "Ligar o som" : "Desligar o som"}
          onClick={() => {
            unlockAudio();
            setMuted(!muted);
            setMutedState(!muted);
          }}
        >
          {muted ? "Som off" : "Som on"}
        </button>
        {fullscreen.supported && (
          <button
            type="button"
            className="d3-btn"
            onClick={fullscreen.toggle}
            title="Tela cheia (tecla F)"
            aria-label={fullscreen.active ? "Sair da tela cheia" : "Tela cheia"}
          >
            <ExpandIcon />
          </button>
        )}
      </div>
      {loading && <div className="d3-loading">Montando o estádio…</div>}
    </div>,
    document.body,
  );
}
