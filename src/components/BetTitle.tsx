"use client";

import { useCallback, useState } from "react";
import { cancelBetAction, placeTitleBetAction } from "@/app/actions";
import { formatOdds, payout } from "@/lib/bets";
import { plural } from "@/lib/labels";
import { Avatar } from "./Avatar";
import { BetClock, isStillOpen, useNow } from "./betHooks";
import { BetSlip } from "./BetSlip";
import { BetTabLink } from "./BetTabs";
import { CanIcon, ChevronIcon, TrophyIcon } from "./icons";
import { TeamShield, type MatchSide } from "./TeamShield";

export interface Contender {
  entryId: number;
  side: MatchSide;
  /** Null: não dá para apostar nele. */
  odds: number | null;
  /** Por que não: "Eliminado", "Saiu"... */
  out: string | null;
  count: number;
}

export interface TitleBet {
  id: number;
  entryId: number;
  stake: number;
  odds: number;
}

interface Market {
  open: boolean;
  closeAt: string | null;
  /** "dos grupos", "da 1ª fase": até quando dá para apostar. */
  until: string;
}

function Deadline({ open, closeAt, until, now }: Market & { now: number | null }) {
  if (!open) return <span>Apostas fechadas</span>;
  return closeAt ? <BetClock closeAt={closeAt} now={now} /> : <span>Fecha no fim {until}</span>;
}

/** Faixa roxa em Jogos: o favorito, ou em quem a pessoa apostou. */
export function TitleTeaser({
  number,
  favorite,
  mine,
  ...market
}: Market & {
  number: number;
  favorite: { name: string; odds: number } | null;
  mine: { name: string; back: number } | null;
}) {
  const now = useNow();
  const open = isStillOpen(market.open, market.closeAt, now);
  if (!open && !mine) return null;
  return (
    <BetTabLink to="campeao" className="bet-title-teaser">
      <TrophyIcon width={22} height={22} />
      <span className="min-w-0 flex-1">
        <b>{mine ? `Você foi de ${mine.name}` : `Quem leva a copinha #${number}?`}</b>
        <i>
          {mine ? (
            <>
              Volta <CanIcon width={10} height={13} /> <span className="num">{mine.back}</span> se levar
              a taça
            </>
          ) : (
            <Deadline {...market} open={open} now={now} />
          )}
        </i>
      </span>
      {!mine && favorite && (
        <span className="bet-title-fav">
          {favorite.name}
          <b className="num">{formatOdds(favorite.odds)}</b>
        </span>
      )}
      <ChevronIcon width={18} height={18} className="shrink-0" />
    </BetTabLink>
  );
}

/** Aba Campeão: todos os participantes, do favorito à zebra. */
export function TitleBoard({
  number,
  contenders,
  mine,
  balance,
  canCollect,
  editionId,
  ...market
}: Market & {
  number: number;
  contenders: Contender[];
  mine: TitleBet | null;
  /** Null: sem link de jogador, só olha. */
  balance: number | null;
  canCollect: boolean;
  editionId: number;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const close = useCallback(() => setPicked(null), []);
  const now = useNow();
  const open = isStillOpen(market.open, market.closeAt, now);
  const current = contenders.find((c) => c.entryId === picked);

  return (
    <section>
      <div className="bet-heading">
        <h2>Quem leva a #{number}?</h2>
        <span className="bet-title-deadline">
          <Deadline {...market} open={open} now={now} />
        </span>
      </div>
      <ul className="bet-contenders">
        {contenders.map((c) => {
          const chosen = mine?.entryId === c.entryId;
          const usable = open && c.odds != null && balance != null;
          return (
            <li key={c.entryId}>
              <button
                // Recria o botão ao mudar de escolhido (repintura no Safari do iPhone).
                key={String(chosen)}
                type="button"
                className={`bet-contender ${chosen ? "is-mine" : ""} ${c.out ? "is-out" : ""}`}
                aria-pressed={balance != null ? chosen : undefined}
                disabled={!usable}
                onClick={() => setPicked(c.entryId)}
              >
                <Avatar
                  name={c.side.name}
                  photoUrl={c.side.photoUrl}
                  avatar={c.side.avatar}
                  size={42}
                />
                <span className="min-w-0 flex-1">
                  <b>{c.side.name}</b>
                  <i>
                    {chosen && mine ? (
                      <span>
                        Você pôs {mine.stake}, volta {payout(mine.stake, mine.odds)}
                      </span>
                    ) : (
                      <>
                        {c.side.team && (
                          <>
                            <TeamShield team={c.side.team} size={15} />
                            <span className="truncate">{c.side.team}</span>
                          </>
                        )}
                        {c.count > 0 && (
                          <span className="shrink-0">
                            {c.side.team && "· "}
                            {plural(c.count, "aposta", "apostas")}
                          </span>
                        )}
                      </>
                    )}
                  </i>
                </span>
                {c.out ? (
                  <span className="bet-contender-out">{c.out}</span>
                ) : (
                  <span className="num bet-contender-odd">
                    {chosen && mine ? formatOdds(mine.odds) : c.odds != null && open ? formatOdds(c.odds) : ""}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {open && (
        <p className="bet-rank-note">
          Uma aposta por copinha. A cotação muda a cada placar, e vale a da hora em que você apostou.
        </p>
      )}
      {current && current.odds != null && balance != null && (
        <BetSlip
          key={current.entryId}
          kicker={`Campeão da copinha #${number}`}
          name={current.side.name}
          side={current.side}
          odds={current.odds}
          closed={open ? null : "As apostas no campeão já fecharam."}
          mine={mine}
          balance={balance}
          editionId={editionId}
          canCollect={canCollect}
          allInNote="Com tudo no campeão, você só volta a apostar se ele cair ou levar a taça."
          place={(stake, odds) =>
            placeTitleBetAction({ editionId, entryId: current.entryId, stake, odds })
          }
          cancel={cancelBetAction}
          close={close}
        />
      )}
    </section>
  );
}
