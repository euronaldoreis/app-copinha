"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { packSfx, sfx } from "@/lib/sfx";
import { passingTeams, passingTimes } from "@/lib/stickerPack";
import { teamColor } from "@/lib/teamBadge";
import { Arcade } from "./Arcade";
import { Avatar } from "./Avatar";
import { usePlayerTier } from "./PlayerTiers";
import { TeamShield } from "./TeamShield";
import type { ChoicePlayer } from "./TeamChoiceAdmin";

/**
 * Tempos de cada etapa da revelação (ms). Entre abrir o pacote e a espera
 * passam as figurinhas dos outros times (ver `passingTimes`).
 */
const STEPS = {
  countdown: 3000,
  pack: 1000,
  shake: 800,
  open: 800,
  hold: 550,
  reveal: 2300,
};
/** Depois de virar, quando o escudo carimba a figurinha. */
const STAMP_AT = 380;

/** De onde parte a contagem regressiva antes do primeiro pacote (3, 2, 1). */
const COUNT_FROM = 3;

/** Categorias de quem já foi campeão: figurinha brilhante. */
const SHINY = new Set(["campeao", "esmeralda", "rubi"]);

type Stage = "countdown" | "pack" | "shake" | "open" | "pass" | "hold" | "reveal";

/** Papel picado do rasgo: posições fixas, espalhadas em leque. */
const BITS = Array.from({ length: 14 }, (_, i) => ({
  "--x": `${((i * 37) % 27) - 13}em`,
  "--y": `${-6 - ((i * 23) % 11)}em`,
  "--r": `${((i * 97) % 540) - 270}deg`,
  "--d": `${(i % 5) * 30}ms`,
  left: `${8 + ((i * 61) % 84)}%`,
}));

/** Estrelinhas em volta da figurinha brilhante. */
const STARS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 + 0.3;
  return {
    left: `${50 + Math.cos(a) * (62 + (i % 3) * 9)}%`,
    top: `${50 + Math.sin(a) * (54 + (i % 2) * 8)}%`,
    "--s": 0.7 + (i % 3) * 0.35,
    "--d": `${(i * 170) % 900}ms`,
  };
});

/** Figurinha de um time que estava na urna. */
function TeamSticker({ team }: { team: string }) {
  return (
    <div className="sticker" style={{ "--team": teamColor(team) } as CSSProperties}>
      <div className="sticker-art">
        <TeamShield team={team} size={160} />
      </div>
      <div className="sticker-foot">
        <span className="sticker-name">{team}</span>
      </div>
    </div>
  );
}

/** Retratos que cabem no pacote da turma. */
const CROWD = 9;

/** A turma num retrato só: um time sorteado para todos. */
function Crowd({ players }: { players: ChoicePlayer[] }) {
  const shown = players.length > CROWD ? players.slice(0, CROWD - 1) : players;
  const cols = Math.min(3, Math.ceil(Math.sqrt(players.length)));
  return (
    <span className="pack-crowd" style={{ "--cols": cols } as CSSProperties}>
      {shown.map((p) => (
        <Avatar key={p.id} name={p.name} photoUrl={p.photoUrl} avatar={p.avatar} size={80} tier={false} />
      ))}
      {players.length > shown.length && (
        <b className="num">+{players.length - shown.length}</b>
      )}
    </span>
  );
}

/**
 * Revelação de um sorteio: o pacote de figurinhas do jogador cai, treme e
 * rasga; passam os times que ainda estavam na urna, cada vez mais devagar, e a
 * última figurinha vira com o time sorteado. Com `countdown`, antes de tudo vem
 * a contagem 3, 2, 1 (só no primeiro sorteio de uma leva). Com `everyone` no
 * lugar de `player`, o time é de todos. Chama `onDone` no fim.
 */
export function TeamDrawReveal({
  player,
  everyone,
  team,
  candidates,
  number = 1,
  total = 1,
  countLabel,
  countdown = false,
  onDone,
}: {
  player?: ChoicePlayer;
  /** Um time para todos: a turma inteira. */
  everyone?: ChoicePlayer[];
  team: string;
  /** Times que ainda estavam na urna (inclui o sorteado). */
  candidates: string[];
  number?: number;
  total?: number;
  /** Texto no lugar de "Sorteio N de M" (ex.: um sorteio avulso). */
  countLabel?: string;
  /** Contagem regressiva antes de mostrar o jogador. */
  countdown?: boolean;
  onDone: () => void;
}) {
  const [stage, setStage] = useState<Stage>(countdown ? "countdown" : "pack");
  const [count, setCount] = useState(COUNT_FROM);
  // Fixo desde a montagem: a TV se atualiza no meio da animação.
  const name = player?.name ?? "Todo mundo";
  const [passing] = useState(() => passingTeams(team, candidates, name));
  const times = passingTimes(passing.length);
  const own = usePlayerTier(name);
  // O time de todos sai uma vez só: figurinha brilhante.
  const tier = everyone ? "campeao" : own;
  const shiny = SHINY.has(tier);

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

    // contagem regressiva: um número por segundo, com um bipe em cada
    let t = 0;
    if (countdown) {
      for (let k = 0; k < COUNT_FROM; k++) {
        at((k * STEPS.countdown) / COUNT_FROM, () => {
          setCount(COUNT_FROM - k);
          sfx.tick();
        });
      }
      t = STEPS.countdown;
      at(t, () => setStage("pack"));
    }

    if (calm) {
      // sem movimento: mostra de quem é o pacote e, em seguida, a figurinha
      t += STEPS.pack;
      at(t, () => {
        setStage("reveal");
        packSfx.stamp(shiny);
      });
    } else {
      at(t + 380, () => packSfx.land());
      t += STEPS.pack;
      at(t, () => {
        setStage("shake");
        packSfx.shake(STEPS.shake / 1000);
      });
      t += STEPS.shake;
      at(t, () => {
        setStage("open");
        packSfx.tear();
      });
      t += STEPS.open;
      if (passing.length > 0) {
        at(t, () => setStage("pass"));
        times.at.forEach((ms, i) => at(t + ms, () => packSfx.pass((i + 1) / passing.length)));
        t += times.total;
      }
      at(t, () => {
        setStage("hold");
        sfx.drumroll(STEPS.hold / 1000);
      });
      t += STEPS.hold;
      at(t, () => {
        setStage("reveal");
        sfx.champion();
      });
      at(t + STAMP_AT, () => packSfx.stamp(shiny));
    }
    at(t + STEPS.reveal, onDone);
    return () => timers.forEach(clearTimeout);
    // a revelação é montada uma vez por sorteio (key no pai)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const face = player ? (
    <Avatar name={player.name} photoUrl={player.photoUrl} avatar={player.avatar} size={160} tier={false} />
  ) : (
    <Crowd players={everyone ?? []} />
  );

  return (
    <div
      className={`draw-reveal is-${stage} glow-${tier} ${shiny ? "is-shiny" : ""}`}
      style={
        {
          "--team": teamColor(team),
          "--t-shake": `${STEPS.shake}ms`,
          "--t-open": `${STEPS.open}ms`,
          "--t-stamp": `${STAMP_AT}ms`,
        } as CSSProperties
      }
      role="status"
      aria-live="assertive"
      aria-label={
        stage === "reveal"
          ? `${name} vai jogar de ${team}`
          : stage === "countdown"
            ? `O sorteio começa em ${count}`
            : `Sorteando o time de ${everyone ? "todos" : name}`
      }
    >
      <div className="draw-reveal-rays" aria-hidden="true" />
      {stage === "countdown" ? (
        <div className="draw-reveal-body">
          <p className="draw-reveal-count">O sorteio vai começar</p>
          <span key={count} className="draw-reveal-countdown num">
            {count}
          </span>
        </div>
      ) : (
        <div className="draw-reveal-body">
          <p className="draw-reveal-count num">{countLabel ?? `Sorteio ${number} de ${total}`}</p>

          <div className="pack-stage" aria-hidden="true">
            <div className="pack-back" />
            <div className="pack-beam" />

            {/* A pilha que sai do pacote: a sorteada embaixo, virada. */}
            <div className="pack-stack">
              <div className="pack-prize">
                <div className="pack-flip">
                  <div className="sticker sticker-back">
                    {/* eslint-disable-next-line @next/next/no-img-element -- imagem pequena e fixa, sem otimização */}
                    <img src="/brasao.png" alt="" />
                  </div>
                  <div className={`sticker sticker-front lb-ring-${tier}`}>
                    <div className="sticker-art">{face}</div>
                    <div className="sticker-foot">
                      <span className="sticker-name">{everyone ? "Todos" : name}</span>
                      <span className="sticker-team">{team}</span>
                    </div>
                    {shiny && <span className="sticker-foil" />}
                    <span className="sticker-crest">
                      <TeamShield team={team} size={160} />
                    </span>
                  </div>
                </div>
                {shiny && STARS.map((s, i) => <i key={i} className="pack-star" style={s as CSSProperties} />)}
              </div>
              <div className="pack-pile">
                {passing.map((t, i) => (
                  <div
                    key={t}
                    className="pack-pass"
                    style={
                      {
                        zIndex: passing.length - i,
                        "--at": `${times.at[i]}ms`,
                        "--side": i % 2 ? 1 : -1,
                        "--x": `${21 + ((i * 7) % 13)}em`,
                        "--y": `${((i * 11) % 19) - 9}em`,
                        "--r": `${(i % 2 ? 1 : -1) * (9 + ((i * 5) % 14))}deg`,
                      } as CSSProperties
                    }
                  >
                    <TeamSticker team={t} />
                  </div>
                ))}
              </div>
            </div>

            <div className="pack-front">
              {/* eslint-disable-next-line @next/next/no-img-element -- imagem pequena e fixa, sem otimização */}
              <img src="/brasao.png" alt="" className="pack-emblem" />
              <span className="pack-title">Figurinha da Copinha</span>
              <span className="pack-face">{face}</span>
              <span className="pack-owner">{name}</span>
              <span className="pack-shine" />
            </div>
            <div className="pack-strip" />
            <div className="pack-bits">
              {BITS.map((b, i) => (
                <i key={i} style={b as CSSProperties} />
              ))}
            </div>
          </div>

          <p className="draw-reveal-says">
            {name} vai jogar de{stage === "reveal" ? "" : "..."}
          </p>
          <p className="draw-reveal-team">
            {stage === "reveal" && (
              <span>
                <Arcade>{team}</Arcade>
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  );
}
