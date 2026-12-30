"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { startMatchAction } from "@/app/actions";
import { formatDuration, formatTime } from "@/lib/duration";
import type { MatchForecast } from "@/lib/elo";
import { goalCount, isLive, matchDuration, minutesText, segmentsOf, type GoalMark, type Segment } from "@/lib/live";
import { Avatar } from "./Avatar";
import { ChanceBar } from "./ChanceBar";
import { BallIcon, CheckIcon, PencilIcon } from "./icons";
import { LeftStamp } from "./LeftStamp";
import { LiveTag } from "./LiveParts";
import { ScoreDialog } from "./ScoreDialog";
import type { MatchSide } from "./TeamShield";

export type { MatchSide } from "./TeamShield";

export interface MatchCardProps {
  matchId: number;
  /** Número do jogo na edição (aparece como "Jogo 01"). */
  number: number;
  /** Fase do jogo na faixa do topo (ex.: "Grupo A", "Semifinal"). */
  label: string;
  knockout: boolean;
  home: MatchSide | null;
  away: MatchSide | null;
  /** Texto de quem ainda vai ocupar a vaga (ex.: "1º do Grupo A"). */
  homePlaceholder: string;
  awayPlaceholder: string;
  homeScore: number | null;
  awayScore: number | null;
  homePens: number | null;
  awayPens: number | null;
  /** Vitória por W.O. (um dos dois saiu): sem placar para editar. */
  walkover: boolean;
  admin: boolean;
  /** Página da partida, com o minuto a minuto. */
  href: string;
  startedAt: string | null;
  endedAt: string | null;
  periods: Segment[] | null;
  goals: GoalMark[];
  /** Minuto do placar do jogo: quanto deve durar um tempo (null: relógio de verdade). */
  half: number | null;
  /** Edição em andamento: dá para começar a partida. */
  running: boolean;
  /** Chance de cada um (jogo por jogar) e se deu zebra (jogo disputado). */
  forecast: MatchForecast | null;
}

/** Tamanho do cartão do jogador nos confrontos. */
const CARD_SIZE = 56;

function Side({
  side,
  placeholder,
  dimmed,
}: {
  side: MatchSide | null;
  placeholder: string;
  dimmed: boolean;
}) {
  if (!side) {
    return (
      <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
        {/* vaga ainda sem dono: cartão vazio com "?" */}
        <span
          style={{ width: CARD_SIZE, height: CARD_SIZE }}
          className="grid shrink-0 place-items-center rounded-[22%] border-2 border-night bg-[#c5d0ea] font-pixel text-[24px] text-[#4a6cb8] shadow-soft"
          aria-hidden="true"
        >
          ?
        </span>
        <span className="font-score text-[14px] font-bold leading-tight text-[#4a6cb8]">
          {placeholder}
        </span>
      </div>
    );
  }
  return (
    <Link
      href={`/jogadores/${side.playerId}`}
      className={`flex min-w-0 flex-col items-center gap-1.5 text-center ${side.left ? "is-left" : dimmed ? "opacity-55" : ""}`}
    >
      <span className="relative">
        <span className={side.left ? "left-faded block" : "block"}>
          <Avatar
            name={side.name}
            photoUrl={side.photoUrl}
            avatar={side.avatar}
            size={CARD_SIZE}
          />
        </span>
        {side.left && <LeftStamp />}
      </span>
      <span className="max-w-full truncate font-score text-[17px] font-black leading-tight text-[#1c3a6d]">
        {side.name}
      </span>
      {side.team && (
        <span className="-mt-1.5 max-w-full truncate font-score text-[13px] font-bold leading-tight text-[#4a6cb8]">
          {side.team}
        </span>
      )}
    </Link>
  );
}

/**
 * Cartão de um jogo: faixa com a fase, o cartão de cada jogador com o nome e o
 * time embaixo, placar e botão de placar.
 */
export function MatchCard(props: MatchCardProps) {
  const { home, away, homeScore, awayScore, homePens, awayPens } = props;
  const played = homeScore != null && awayScore != null;
  const editable = props.admin && !props.walkover && home != null && away != null;
  const live = isLive(props);
  const count = goalCount(props.goals);
  const duration = matchDuration(props);
  const tracked = props.startedAt != null || props.goals.length > 0;
  const router = useRouter();
  const [starting, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const close = useCallback(() => setEditing(false), [setEditing]);

  // Quem venceu (inclusive nos pênaltis) fica em destaque; o outro, apagado.
  const homeAhead = played
    ? homeScore - awayScore || (homePens ?? 0) - (awayPens ?? 0)
    : 0;

  const upset = props.forecast?.upset ?? null;
  const underdog = upset && (upset.side === "home" ? home : away);

  const number = String(props.number).padStart(2, "0");

  return (
    <article className={`match-card ${live ? "is-live" : ""}`}>
      <header className="match-card-head">
        <span className="truncate">
          Jogo {number} · {props.label}
        </span>
        {live ? (
          <LiveTag segments={segmentsOf(props)} half={props.half} short />
        ) : props.walkover ? (
          <span className="zebra-tag" title="Vitória por W.O.: o adversário saiu">
            W.O.
          </span>
        ) : played && upset ? (
          <span className="zebra-tag">Zebra</span>
        ) : played ? (
          <span className="flex shrink-0 items-center gap-1 text-accent">
            <CheckIcon width={14} height={14} strokeWidth={3} />
            Concluída
          </span>
        ) : (
          <span className="shrink-0 text-faint">A jogar</span>
        )}
      </header>

      <div className="px-4 pb-4 pt-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <Side
            side={home}
            placeholder={props.homePlaceholder}
            dimmed={homeAhead < 0}
          />
          <span className="flex min-w-[88px] flex-col items-center">
            {played || live ? (
              <span className="font-pixel text-[28px] leading-none text-[#0e1f5c]">
                {live ? count.home : homeScore} : {live ? count.away : awayScore}
              </span>
            ) : (
              <span className="font-pixel text-[26px] leading-none text-[#4a5f93]">
                VS
              </span>
            )}
            {played && homePens != null && awayPens != null && (
              <span className="num mt-1 text-[13px] font-bold text-[#4a5f93]">
                pên. {homePens}–{awayPens}
              </span>
            )}
            {home && away && (
              <Link
                href={tracked ? props.href : `/confronto/${home.playerId}/${away.playerId}`}
                className="match-card-h2h"
              >
                {tracked ? "Detalhes" : "Retrospecto"}
              </Link>
            )}
          </span>
          <Side
            side={away}
            placeholder={props.awayPlaceholder}
            dimmed={homeAhead > 0}
          />
        </div>

        {props.goals.length > 0 && (
          <div className="match-card-goals num">
            <span>{minutesText(props.goals, "home")}</span>
            <BallIcon width={15} height={15} />
            <span>{minutesText(props.goals, "away")}</span>
          </div>
        )}
        {played && props.startedAt && props.endedAt && duration != null && (
          <p className="match-card-time num">
            {formatTime(props.startedAt)} às {formatTime(props.endedAt)} · {formatDuration(duration)} de jogo
          </p>
        )}

        {!played && !live && home && away && props.forecast?.chance && (
          <ChanceBar
            chance={props.forecast.chance}
            home={home.name}
            away={away.name}
            className="is-light mt-3"
          />
        )}
        {played && upset && underdog && (
          <p className="mt-2.5 text-center text-[13px] font-bold text-[#4a5f93]">
            {underdog.name} tinha {upset.chance}% de chance
          </p>
        )}

        {editable && live && (
          <Link href={props.href} className="btn btn-primary mt-4 w-full">
            <BallIcon width={20} height={20} />
            Marcar gols
          </Link>
        )}
        {editable && !live && (
          <div className="mt-4 flex gap-2">
            {!played && props.running && (
              <button
                type="button"
                disabled={starting}
                onClick={() =>
                  start(async () => {
                    const state = await startMatchAction(props.matchId);
                    if (state?.error) setError(state.error);
                    else router.push(props.href);
                  })
                }
                className="btn btn-primary min-w-0 flex-1"
              >
                Começar
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="btn min-w-0 flex-1"
            >
              <PencilIcon width={18} height={18} />
              {played ? "Editar placar" : "Placar"}
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 text-center text-[14px] font-bold text-[#b3261e]">
            {error}
          </p>
        )}
      </div>

      {editing && home && away && (
        <ScoreDialog
          matchId={props.matchId}
          knockout={props.knockout}
          home={home}
          away={away}
          initial={{ homeScore, awayScore, homePens, awayPens }}
          onClose={close}
        />
      )}
    </article>
  );
}
