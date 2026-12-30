"use client";

import Link from "next/link";
import { Fragment, useCallback, useOptimistic, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  addGoalAction,
  cancelStartAction,
  endMatchAction,
  pauseMatchAction,
  removeGoalAction,
  reopenMatchAction,
  resumeMatchAction,
  setGoalMinuteAction,
  setMatchTimesAction,
  startMatchAction,
  undoGoalAction,
  type ActionState,
} from "@/app/actions";
import { formatDuration, formatTime, toLocalInput } from "@/lib/duration";
import { boardMinute, lastMinute } from "@/lib/gameTime";
import {
  EXTRA_SECOND,
  SECOND_HALF,
  currentPeriod,
  goalCount,
  isLive,
  isPaused,
  matchDuration,
  minuteAt,
  minuteText,
  periodName,
  periodShort,
  periodViews,
  segmentsOf,
  type GoalMark,
  type GoalSide,
  type Segment,
  type TimelineGoal,
} from "@/lib/live";
import { plural } from "@/lib/labels";
import { Avatar } from "./Avatar";
import { useDialog, useLiveRefresh } from "./betHooks";
import { useConfirm } from "./ConfirmDialog";
import { BallIcon, ClockIcon, PencilIcon } from "./icons";
import { KeepAwake, LiveClock, LiveTag } from "./LiveParts";
import { ScoreDialog, ScoreInput } from "./ScoreDialog";
import { TeamShield, type MatchSide } from "./TeamShield";

export interface LiveMatchData {
  id: number;
  knockout: boolean;
  startedAt: string | null;
  endedAt: string | null;
  periods: Segment[] | null;
  homeScore: number | null;
  awayScore: number | null;
  homePens: number | null;
  awayPens: number | null;
  walkover: boolean;
}

const SIDES: GoalSide[] = ["home", "away"];
/** Minuto de agora, para o gol aparecer no toque (o que vale é o do servidor). */
const currentMinute = (segments: Segment[], half: number | null) =>
  half != null
    ? boardMinute({ segments, half, over: false }, Date.now())
    : { minute: minuteAt(segments, Date.now()) };

/**
 * Página de uma partida: placar com relógio, controles do organizador e a
 * linha do tempo dos gols. Quem assiste vê os gols chegarem sozinhos.
 */
export function LiveMatch({
  match,
  home,
  away,
  goals,
  half,
  admin,
  running,
}: {
  match: LiveMatchData;
  home: MatchSide;
  away: MatchSide;
  goals: GoalMark[];
  /** Minuto do placar do jogo: quanto deve durar um tempo. Null: relógio de verdade. */
  half: number | null;
  admin: boolean;
  /** Edição em andamento: ainda dá para jogar. */
  running: boolean;
}) {
  const live = isLive(match);
  const played = match.homeScore != null && match.awayScore != null;
  useLiveRefresh(running, live ? 3000 : 10_000);

  // O gol aparece no toque; se der erro, some e o aviso explica.
  const [shown, update] = useOptimistic(
    goals,
    (list: GoalMark[], change: Omit<GoalMark, "id"> | "undo") =>
      change === "undo"
        ? list.filter((g) => g.id !== Math.max(...list.map((x) => x.id)))
        : [...list, { ...change, id: Number.MAX_SAFE_INTEGER }],
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [open, setOpen] = useState<
    null | "placar" | "empate" | "penaltis" | "horarios" | { goal: GoalMark } | { missing: GoalSide }
  >(null);
  const close = useCallback(() => setOpen(null), []);

  const segments = segmentsOf(match);
  const period = currentPeriod(segments);
  const paused = live && isPaused(segments);
  const count = goalCount(shown);
  const score = live ? count : { home: match.homeScore ?? 0, away: match.awayScore ?? 0 };
  const side = { home, away };
  const run = (action: () => Promise<ActionState>, optimistic?: Parameters<typeof update>[0]) =>
    start(async () => {
      if (optimistic) update(optimistic);
      const state = await action();
      setError(state?.error ?? null);
    });

  const goal = (who: GoalSide) => {
    navigator.vibrate?.(40);
    run(() => addGoalAction(match.id, who), {
      side: who,
      ...currentMinute(segments, half),
      period,
    });
  };
  const finish = async () => {
    // Mata-mata empatado: ainda cabe prorrogação, ou já vai para os pênaltis.
    if (match.knockout && count.home === count.away)
      return setOpen(period <= SECOND_HALF && !(paused && period === SECOND_HALF) ? "empate" : "penaltis");
    const ok = await confirm({
      title: "Encerrar partida",
      message: `${home.name} ${count.home} x ${count.away} ${away.name}. O placar vai para a tabela.`,
      confirmLabel: "Encerrar",
    });
    if (ok) run(() => endMatchAction(match.id));
  };

  const views = periodViews(segments, shown);
  const duration = matchDuration(match);
  /** Gols do placar final que ficaram sem minuto. */
  const missing = SIDES.map((s) => (played ? score[s] - count[s] : 0));
  const tracked = match.startedAt != null || shown.length > 0;

  return (
    <>
      {live && admin && <KeepAwake />}
      <section className="arena game-board" aria-label="Placar">
        {SIDES.map((s) => (
          <Link key={s} href={`/jogadores/${side[s].playerId}`} className={`game-side is-${s}`}>
            <Avatar
              name={side[s].name}
              photoUrl={side[s].photoUrl}
              avatar={side[s].avatar}
              size={64}
            />
            <span className="game-name">{side[s].name}</span>
            {side[s].team && (
              <span className="game-team">
                <TeamShield team={side[s].team} size={16} />
                <span className="truncate">{side[s].team}</span>
              </span>
            )}
          </Link>
        ))}
        <div className="game-center">
          {live ? (
            <LiveTag segments={segments} half={half} />
          ) : (
            <span className="game-status">
              {match.walkover ? "W.O." : played ? "Encerrada" : "A jogar"}
            </span>
          )}
          {live || played ? (
            <p
              className="game-score num"
              aria-live="polite"
              aria-label={`${home.name} ${score.home}, ${away.name} ${score.away}`}
            >
              {/* a chave refaz o número, para ele pular quando sai o gol */}
              <span key={`h${score.home}`}>{score.home}</span>
              <i aria-hidden="true">:</i>
              <span key={`a${score.away}`}>{score.away}</span>
            </p>
          ) : (
            <p className="game-score is-vs">VS</p>
          )}
          {live && (
            <span className="game-pens">
              {paused && period === 1
                ? "Fim do 1º tempo"
                : paused && period === SECOND_HALF
                  ? "Vem a prorrogação"
                  : periodShort(period)}
            </span>
          )}
          {match.homePens != null && match.awayPens != null && (
            <span className="game-pens num">
              pên. {match.homePens} a {match.awayPens}
            </span>
          )}
        </div>
      </section>

      {match.startedAt && (
        <dl className="game-times">
          <div>
            <dt>Começo</dt>
            <dd className="num">{formatTime(match.startedAt)}</dd>
          </div>
          <div>
            <dt>Término</dt>
            <dd className="num">{match.endedAt ? formatTime(match.endedAt) : "—"}</dd>
          </div>
          <div>
            <dt>Bola rolando</dt>
            <dd className="num">
              {live ? (
                <LiveClock segments={segments} />
              ) : duration != null ? (
                formatDuration(duration)
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>
      )}

      {admin && live && (
        <section className="game-control" aria-label="Marcar gols">
          <div className="game-goals">
            {SIDES.map((s) => (
              <button
                key={s}
                type="button"
                className="game-goal"
                disabled={pending}
                onClick={() => goal(s)}
              >
                <BallIcon width={26} height={26} />
                <b>Gol</b>
                <span className="truncate">{side[s].name}</span>
              </button>
            ))}
          </div>
          <div className="game-actions">
            {paused ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary is-wide"
                  disabled={pending}
                  onClick={() => run(() => resumeMatchAction(match.id))}
                >
                  {period === SECOND_HALF ? "Começar prorrogação" : "Começar 2º tempo"}
                </button>
                <button type="button" className="btn is-wide" disabled={pending} onClick={finish}>
                  {period === SECOND_HALF ? "Direto para os pênaltis" : "Encerrar partida"}
                </button>
              </>
            ) : period === SECOND_HALF || period === EXTRA_SECOND ? (
              <button
                type="button"
                className="btn btn-primary is-wide"
                disabled={pending}
                onClick={finish}
              >
                Encerrar partida
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={pending}
                  onClick={() => run(() => pauseMatchAction(match.id))}
                >
                  Intervalo
                </button>
                <button type="button" className="btn" disabled={pending} onClick={finish}>
                  Encerrar
                </button>
              </>
            )}
          </div>
          <div className="game-links">
            {paused && (
              <button
                type="button"
                className="bet-link"
                disabled={pending}
                onClick={() => run(() => resumeMatchAction(match.id, true))}
              >
                Parou por engano
              </button>
            )}
            {shown.length > 0 ? (
              <button
                type="button"
                className="bet-link"
                disabled={pending}
                onClick={() => run(() => undoGoalAction(match.id), "undo")}
              >
                Desfazer último gol
              </button>
            ) : (
              !paused &&
              period === 1 && (
                <button
                  type="button"
                  className="bet-link"
                  disabled={pending}
                  onClick={() => run(() => cancelStartAction(match.id))}
                >
                  Começou por engano
                </button>
              )
            )}
          </div>
        </section>
      )}

      {admin && !live && !played && running && (
        <section className="game-control" aria-label="Começar">
          <button
            type="button"
            className="btn btn-primary w-full !min-h-14 !text-[20px]"
            disabled={pending}
            onClick={() => run(() => startMatchAction(match.id))}
          >
            Começar partida
          </button>
          <div className="game-links">
            <button type="button" className="bet-link" onClick={() => setOpen("placar")}>
              Lançar só o placar
            </button>
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="mt-4 text-center text-body font-bold text-danger">
          {error}
        </p>
      )}

      {tracked && (
        <section className="mt-7">
          <h2 className="heading mb-3">Minuto a minuto</h2>
          <ol className="game-line">
            {match.startedAt && (
              <li className="game-mark">
                <ClockIcon width={15} height={15} />
                Bola rolando às {formatTime(match.startedAt)}
              </li>
            )}
            {views.map((v, i) => (
              <Fragment key={v.period}>
                {i > 0 && (
                  <li className="game-mark is-period">{capital(periodName(v.period))}</li>
                )}
                {v.goals.map((g) => (
                  <GoalEvent
                    key={g.id}
                    goal={g}
                    name={side[g.side].name}
                    edit={
                      admin && g.id !== Number.MAX_SAFE_INTEGER
                        ? () => setOpen({ goal: g })
                        : null
                    }
                  />
                ))}
                {v.breakMs != null && (
                  <li className="game-mark">
                    {v.period === SECOND_HALF ? "Fim do tempo normal" : "Intervalo"}
                    {v.breakMs >= 60_000 && ` · ${formatDuration(v.breakMs)}`}
                  </li>
                )}
              </Fragment>
            ))}
            {paused && <li className="game-mark">Intervalo</li>}
            {live && shown.length === 0 && <li className="game-empty">Ainda sem gols</li>}
            {played && score.home + score.away === 0 && (
              <li className="game-empty">Partida sem gols</li>
            )}
            {match.endedAt && (
              <li className="game-mark">
                <ClockIcon width={15} height={15} />
                Fim de jogo às {formatTime(match.endedAt)}
              </li>
            )}
          </ol>
        </section>
      )}

      {!tracked && (
        <p className="game-note">
          {match.walkover
            ? "Vitória por W.O.: não teve partida."
            : played
              ? "Só o placar desta partida foi lançado. Os gols não foram marcados ao vivo."
              : "Quando a partida começar, os gols aparecem aqui na hora."}
        </p>
      )}

      {played && !match.walkover && missing.some((n) => n > 0) && (tracked || admin) && (
        <div className="game-missing">
          {SIDES.map(
            (s, i) =>
              missing[i] > 0 && (
                <p key={s}>
                  <span>
                    {plural(missing[i], "gol", "gols")} de {side[s].name} sem minuto
                  </span>
                  {admin && (
                    <button
                      type="button"
                      className="bet-link"
                      onClick={() => setOpen({ missing: s })}
                    >
                      Informar
                    </button>
                  )}
                </p>
              ),
          )}
        </div>
      )}

      {admin && played && !match.walkover && (
        <section className="game-links is-admin" aria-label="Correções">
          <button type="button" className="bet-link" onClick={() => setOpen("placar")}>
            Editar placar
          </button>
          <button type="button" className="bet-link" onClick={() => setOpen("horarios")}>
            {match.startedAt ? "Corrigir horários" : "Informar horários"}
          </button>
          {match.startedAt && (
            <button
              type="button"
              className="bet-link"
              disabled={pending}
              onClick={async () => {
                const ok = await confirm({
                  title: "Reabrir partida",
                  message:
                    "O placar sai da tabela e a partida volta a rolar, com os gols já marcados.",
                  confirmLabel: "Reabrir",
                });
                if (ok) run(() => reopenMatchAction(match.id));
              }}
            >
              Reabrir partida
            </button>
          )}
        </section>
      )}

      {open === "placar" && (
        <ScoreDialog
          matchId={match.id}
          knockout={match.knockout}
          home={home}
          away={away}
          initial={match}
          onClose={close}
        />
      )}
      {open === "empate" && (
        <TieDialog
          close={close}
          extraTime={() => pauseMatchAction(match.id, true)}
          pens={() => setOpen("penaltis")}
        />
      )}
      {open === "penaltis" && (
        <PensDialog matchId={match.id} home={home} away={away} close={close} />
      )}
      {open === "horarios" && <TimesDialog match={match} close={close} />}
      {open && typeof open === "object" && (
        <MinuteDialog
          matchId={match.id}
          target={open}
          name={side["goal" in open ? open.goal.side : open.missing].name}
          live={live}
          board={half != null ? lastMinute(segments, match.knockout) : null}
          close={close}
        />
      )}
      {confirmDialog}
    </>
  );
}

/** Mata-mata empatado no fim do tempo normal: prorrogação ou pênaltis. */
function TieDialog({
  close,
  extraTime,
  pens,
}: {
  close: () => void;
  extraTime: () => Promise<ActionState>;
  pens: () => void;
}) {
  const { pending, error, send } = useSend(close);
  return (
    <Dialog
      title="Empatou"
      note="Como vai ser decidido?"
      close={close}
      pending={pending}
      error={error}
      actions={
        <>
          <button type="button" className="btn" disabled={pending} onClick={pens}>
            Pênaltis
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            Prorrogação
          </button>
        </>
      }
      onSubmit={() => send(extraTime)}
    />
  );
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Um gol na linha do tempo, do lado de quem fez. */
function GoalEvent({
  goal,
  name,
  edit,
}: {
  goal: TimelineGoal;
  name: string;
  /** Organizador: abre a correção. */
  edit: (() => void) | null;
}) {
  const body = (
    <>
      <BallIcon width={20} height={20} className="game-event-ball" />
      <span className="min-w-0">
        <b>{name}</b>
        <span className="num">
          {goal.home} x {goal.away}
        </span>
      </span>
    </>
  );
  return (
    <li className={`game-event is-${goal.side}`}>
      <span className="game-minute num">{minuteText(goal)}</span>
      {edit ? (
        <button
          type="button"
          className="game-event-card"
          aria-label={`Corrigir o gol de ${name} aos ${goal.minute} minutos`}
          onClick={edit}
        >
          {body}
          <PencilIcon width={14} height={14} className="game-event-edit" />
        </button>
      ) : (
        <span className="game-event-card">{body}</span>
      )}
    </li>
  );
}

/** Janela pequena com o acabamento das outras do app. */
function Dialog({
  title,
  note,
  close,
  pending,
  error,
  onSubmit,
  submitLabel,
  children,
  actions,
  extra,
}: {
  title: string;
  note?: string;
  close: () => void;
  pending: boolean;
  error: string | null;
  onSubmit: () => void;
  submitLabel?: string;
  children?: React.ReactNode;
  /** No lugar de Cancelar e do botão de enviar. */
  actions?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const ref = useDialog(close);
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !pending) close();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-dialog-title"
        className="score-window outline-none"
      >
        <button
          type="button"
          className="score-close"
          aria-label="Fechar"
          onClick={close}
          disabled={pending}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </button>
        <h2 id="game-dialog-title" className="text-center text-title">
          {title}
        </h2>
        {note && <p className="mt-2 text-center text-[15px] font-bold text-accent">{note}</p>}
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {children}
          {error && (
            <p role="alert" className="mt-4 text-center text-body font-bold text-danger">
              {error}
            </p>
          )}
          <div className="mt-6 grid grid-cols-2 gap-3">
            {actions ?? (
              <>
                <button type="button" className="btn" onClick={close} disabled={pending}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={pending}>
                  {submitLabel}
                </button>
              </>
            )}
          </div>
          {extra}
        </form>
      </div>
    </div>,
    document.body,
  );
}

/** Envia, fecha se deu certo e guarda o erro se não deu. */
function useSend(close: () => void) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const send = (action: () => Promise<ActionState>) =>
    start(async () => {
      const state = await action();
      if (state?.error) setError(state.error);
      else close();
    });
  return { pending, error, send };
}

function PensDialog({
  matchId,
  home,
  away,
  close,
}: {
  matchId: number;
  home: MatchSide;
  away: MatchSide;
  close: () => void;
}) {
  const [hp, setHp] = useState("");
  const [ap, setAp] = useState("");
  const { pending, error, send } = useSend(close);
  return (
    <Dialog
      title="Pênaltis"
      note="Empatou. Quem passou nos pênaltis?"
      close={close}
      pending={pending}
      error={error}
      submitLabel="Encerrar"
      onSubmit={() => send(() => endMatchAction(matchId, { homePens: hp, awayPens: ap }))}
    >
      <div className="flex items-end justify-center gap-3">
        <label className="game-pen">
          <span className="truncate">{home.name}</span>
          <ScoreInput label={`Pênaltis de ${home.name}`} value={hp} onChange={setHp} autoFocus />
        </label>
        <span className="pb-3 font-pixel text-[22px] text-accent" aria-hidden="true">
          ×
        </span>
        <label className="game-pen">
          <span className="truncate">{away.name}</span>
          <ScoreInput label={`Pênaltis de ${away.name}`} value={ap} onChange={setAp} />
        </label>
      </div>
    </Dialog>
  );
}

function MinuteDialog({
  matchId,
  target,
  name,
  live,
  board,
  close,
}: {
  matchId: number;
  target: { goal: GoalMark } | { missing: GoalSide };
  name: string;
  live: boolean;
  /** Vale o minuto do placar do jogo, até este. Null: o de tempo real. */
  board: number | null;
  close: () => void;
}) {
  const goal = "goal" in target ? target.goal : null;
  const [minute, setMinute] = useState(goal ? String(goal.minute) : "");
  const { pending, error, send } = useSend(close);
  const step = (by: number) => setMinute((m) => String(Math.max(1, (Number(m) || 1) + by)));
  return (
    <Dialog
      title="Minuto do gol"
      note={`Gol de ${name}`}
      close={close}
      pending={pending}
      error={error}
      submitLabel="Salvar"
      onSubmit={() =>
        send(() =>
          goal
            ? setGoalMinuteAction(goal.id, minute)
            : addGoalAction(matchId, (target as { missing: GoalSide }).missing, minute),
        )
      }
      extra={
        goal && (
          <div className="mt-4 text-center">
            <button
              type="button"
              className="text-[13px] font-black uppercase tracking-wider text-danger underline-offset-4 hover:underline"
              disabled={pending}
              onClick={() => send(() => removeGoalAction(goal.id))}
            >
              {live ? "Apagar gol" : "Tirar o minuto deste gol"}
            </button>
          </div>
        )
      }
    >
      <div className="flex items-center justify-center gap-3">
        <button type="button" className="btn game-step" aria-label="Um minuto antes" onClick={() => step(-1)}>
          −
        </button>
        <input
          className="score-input is-minute"
          inputMode="numeric"
          autoComplete="off"
          aria-label="Minuto"
          placeholder="—"
          value={minute}
          onChange={(e) => setMinute(e.target.value.replace(/\D/g, "").slice(0, 3))}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="btn game-step" aria-label="Um minuto depois" onClick={() => step(1)}>
          +
        </button>
      </div>
      {board != null && (
        <p className="mt-3 text-center text-[13px] font-bold text-muted">
          O minuto do placar do jogo, de 1 a {board}
        </p>
      )}
    </Dialog>
  );
}

function TimesDialog({ match, close }: { match: LiveMatchData; close: () => void }) {
  const [from, setFrom] = useState(toLocalInput(match.startedAt));
  const [to, setTo] = useState(toLocalInput(match.endedAt));
  const { pending, error, send } = useSend(close);
  return (
    <Dialog
      title="Horários"
      note="Horário de Manaus"
      close={close}
      pending={pending}
      error={error}
      submitLabel="Salvar"
      onSubmit={() => send(() => setMatchTimesAction(match.id, from, to))}
    >
      <div className="grid grid-cols-1 gap-4">
        <label className="game-field">
          Começo
          <input
            type="datetime-local"
            className="field"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="game-field">
          Término
          <input
            type="datetime-local"
            className="field"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
}
