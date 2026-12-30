import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/Avatar";
import { ChanceBar } from "@/components/ChanceBar";
import { LeftStamp } from "@/components/LeftStamp";
import { VacancyTag } from "@/components/VacancyTag";
import { TeamShield } from "@/components/TeamShield";
import { TvResultFlash, type FlashResult } from "@/components/TvResultFlash";
import { TvMatchIntro, type IntroMatch, type IntroSide } from "@/components/TvMatchIntro";
import { Elapsed } from "@/components/Elapsed";
import { TvBetBar } from "@/components/TvBetBar";
import { LiveClock } from "@/components/LiveParts";
import { TvGoalFlash, type TvGoal } from "@/components/TvGoalFlash";
import { TvShell } from "@/components/TvShell";
import { KnockoutBracket } from "@/components/KnockoutBracket";
import { KnockoutViews } from "@/components/KnockoutViews";
import type { CSSProperties } from "react";
import { getDb } from "@/db";
import type { Match } from "@/db/schema";
import { betsOpen, oddsOf, settle } from "@/lib/bets";
import { listBets } from "@/lib/betServices";
import { getData } from "@/lib/data";
import { editionTimes, formatDuration, formatTime } from "@/lib/duration";
import { computeElo } from "@/lib/elo";
import { sourceLabel } from "@/lib/labels";
import {
  currentPeriod,
  goalCount,
  isLive,
  isPaused,
  liveScores,
  minuteText,
  minutesText,
  periodShort,
  segmentsOf,
  type GoalMark,
} from "@/lib/live";
import { goalMarks, halfTimes } from "@/lib/gameTime";
import { liveDesk } from "@/lib/liveBets";
import { listGoals } from "@/lib/liveServices";
import { introFact, introPhase } from "@/lib/matchIntro";
import { editionView, type EntryView } from "@/lib/services";
import { computeRivalry, titlesByPlayer } from "@/lib/stats";
import {
  advancingEntries,
  groupStageComplete,
  hasScore,
  knockoutRounds,
  playOrder,
  standingsByGroup,
  vacancies,
} from "@/lib/tournament";

export const metadata: Metadata = { title: "TV da edição" };

type Seq = ReturnType<typeof playOrder<Match>>[number];

const two = (n: number) => String(n).padStart(2, "0");
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Jogador de um lado do jogo: cartão, nome e time. */
function Player({
  entry,
  placeholder,
  useTeams,
  big = false,
  className = "",
}: {
  entry: EntryView | undefined;
  placeholder: string;
  useTeams: boolean;
  big?: boolean;
  className?: string;
}) {
  if (!entry)
    return (
      <div className="edition-tv-side is-empty">
        <span className="edition-tv-unknown">?</span>
        <span className="edition-tv-name">{placeholder}</span>
      </div>
    );
  return (
    <div className={`edition-tv-side ${big ? "is-big" : ""} ${className}`}>
      <span className="edition-tv-face">
        <Avatar
          name={entry.player.name}
          photoUrl={entry.player.photoUrl}
          avatar={entry.player.avatar}
          size={big ? 160 : 64}
        />
      </span>
      <span className="edition-tv-name">{entry.player.name}</span>
      {useTeams && entry.team && (
        <span className="edition-tv-team">
          <TeamShield team={entry.team.name} size={big ? 34 : 22} />
          <span className="truncate">{entry.team.name}</span>
        </span>
      )}
    </div>
  );
}

/** Linha compacta de um jogo: número, fase, os dois lados e o placar. */
function MatchRow({
  item,
  entryById,
  useTeams,
  placeholder,
  fresh = false,
  index = 0,
}: {
  item: Seq;
  entryById: Map<number, EntryView>;
  useTeams: boolean;
  placeholder: (source: string | null) => string;
  fresh?: boolean;
  /** Posição na lista, para a entrada em cascata. */
  index?: number;
}) {
  const m = item.match;
  const home = m.homeEntryId != null ? entryById.get(m.homeEntryId) : undefined;
  const away = m.awayEntryId != null ? entryById.get(m.awayEntryId) : undefined;
  const played = hasScore(m);
  const ahead = played
    ? m.homeScore! - m.awayScore! || (m.homePens ?? 0) - (m.awayPens ?? 0)
    : 0;
  const name = (e: EntryView | undefined, src: string | null, dim: boolean) => (
    <span className={`edition-tv-row-name ${dim ? "is-dim" : ""}`}>
      {e && useTeams && e.team && <TeamShield team={e.team.name} size={22} />}
      <span className="truncate">{e ? e.player.name : placeholder(src)}</span>
    </span>
  );
  return (
    <li
      className={`edition-tv-row ${fresh ? "anim-pop is-fresh" : "anim-row"}`}
      style={{ "--i": index } as CSSProperties}
    >
      <span className="edition-tv-row-tag">
        Jogo {two(item.number)} · {item.label}
      </span>
      <span className="edition-tv-row-match">
        {name(home, m.homeSource, ahead < 0)}
        <span className="edition-tv-row-score num">
          {played ? (
            <>
              {m.homeScore} : {m.awayScore}
              {m.walkover && <small> W.O.</small>}
              {m.homePens != null && m.awayPens != null && (
                <small>
                  {" "}
                  ({m.homePens}–{m.awayPens})
                </small>
              )}
            </>
          ) : (
            "x"
          )}
        </span>
        {name(away, m.awaySource, ahead > 0)}
      </span>
    </li>
  );
}

/**
 * TV da edição: o jogo da vez em destaque, os próximos da fila, o último
 * resultado e a classificação (ou o mata-mata). Atualiza sozinha enquanto o
 * admin lança os placares pelo celular. Só mostra; não precisa de login.
 */
export default async function EditionTvPage(
  props: PageProps<"/edicoes/[id]/tv">,
) {
  const { id } = await props.params;
  const data = await getData();
  const view = /^\d+$/.test(id) ? editionView(data, Number(id)) : null;
  if (!view || view.edition.format === "manual") notFound();
  const { edition, entries, matches } = view;
  const useTeams = edition.useTeams;
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const totalRounds = knockoutRounds(matches);
  const placeholder = (src: string | null) =>
    sourceLabel(src, edition.format, totalRounds);

  const scored = await listGoals(getDb(), edition.id);
  // eslint-disable-next-line react-hooks/purity -- página montada a cada visita, no servidor
  const goals = goalMarks(scored, data, Date.now());
  const seq = playOrder(edition.format, matches);
  // O jogo com a bola rolando passa à frente da fila.
  const ready = seq
    .filter(
      (s) =>
        !hasScore(s.match) &&
        s.match.homeEntryId != null &&
        s.match.awayEntryId != null,
    )
    .sort((a, b) => Number(isLive(b.match)) - Number(isLive(a.match)));
  const current = ready[0];
  const upcoming = ready.slice(1, 3);
  // ainda sem os dois lados (ex.: final esperando a semifinal)
  const waiting = seq.filter(
    (s) => !hasScore(s.match) && !ready.includes(s),
  ).length;
  const played = seq.filter((s) => hasScore(s.match));
  // W.O. não é resultado de jogo: não passa na vinheta.
  const last = played.filter((s) => !s.match.walkover).sort(
    (a, b) =>
      (b.match.playedAt ?? "").localeCompare(a.match.playedAt ?? "") ||
      b.number - a.number,
  )[0];

  // Vinheta de fim de jogo: o último placar lançado.
  const flashSide = (entryId: number | null, score: number | null, pens: number | null) => {
    const e = entryId != null ? entryById.get(entryId) : undefined;
    return {
      name: e?.player.name ?? "?",
      team: useTeams ? (e?.team?.name ?? null) : null,
      score: score ?? 0,
      pens,
    };
  };
  const elo = computeElo(data);
  const upset = last ? elo.forecast(last.match.id)?.upset : null;
  const flash: FlashResult | null = last
    ? {
        id: `${last.match.id}:${last.match.homeScore}:${last.match.awayScore}:${last.match.homePens}:${last.match.awayPens}`,
        label: `Jogo ${two(last.number)} · ${last.label}`,
        home: flashSide(last.match.homeEntryId, last.match.homeScore, last.match.homePens),
        away: flashSide(last.match.awayEntryId, last.match.awayScore, last.match.awayPens),
        upset: upset ?? null,
      }
    : null;

  // Chance de cada um no jogo da vez.
  const now = current && {
    home: entryById.get(current.match.homeEntryId!)!,
    away: entryById.get(current.match.awayEntryId!)!,
  };
  // Ao vivo: placar pela contagem de gols, e a vinheta do gol mais novo.
  const playing = current != null && isLive(current.match);
  const liveGoals = playing ? (goals.get(current.match.id) ?? []) : [];
  const liveScore = goalCount(liveGoals);
  const segments = playing ? segmentsOf(current.match) : [];
  const paused = isPaused(segments);
  const half = playing ? halfTimes(data)(current.match) : null;
  const newest = liveGoals.reduce<GoalMark | null>((a, g) => (a && a.id > g.id ? a : g), null);
  const scorer = now && newest ? (newest.side === "home" ? now.home : now.away) : null;
  const goalFlash: TvGoal | null =
    now && newest && scorer
      ? {
          id: newest.id,
          minute: minuteText(newest),
          scorer: {
            name: scorer.player.name,
            photoUrl: scorer.player.photoUrl,
            avatar: scorer.player.avatar,
            team: useTeams ? (scorer.team?.name ?? null) : null,
          },
          home: { name: now.home.player.name, score: liveScore.home },
          away: { name: now.away.player.name, score: liveScore.away },
        }
      : null;
  const chance =
    now &&
    elo.chance(now.home.playerId, now.away.playerId, current.match.stage !== "grupo");

  // Lixos Bet: a cotação e o movimento do jogo da vez.
  let betting: Parameters<typeof TvBetBar>[0] | null = null;
  if (now && edition.status === "andamento") {
    const knockoutGame = current.match.stage !== "grupo";
    // eslint-disable-next-line react-hooks/purity -- página montada a cada visita, no servidor
    const at = Date.now();
    const market = liveDesk(data)(
      current.match,
      scored.filter((g) => g.matchId === current.match.id),
      chance,
      at,
    );
    const odds = market?.odds ?? oddsOf(chance, knockoutGame);
    const { bets } = await listBets(getDb(), edition.id);
    const placed = settle(bets, matches, entries, scored).filter(
      (s) => s.bet.matchId === current.match.id && s.status === "aberta",
    );
    betting = {
      prices: [
        { name: now.home.player.name, odds: odds.home },
        ...(knockoutGame ? [] : [{ name: "Empate", odds: odds.draw }]),
        { name: now.away.player.name, odds: odds.away },
      ],
      count: placed.length,
      total: placed.reduce((sum, s) => sum + s.bet.stake, 0),
      open: betsOpen(current.match, edition.status, at),
      closeAt: current.match.betsCloseAt,
      market,
    };
  }

  const champion = entries.find((e) => e.result === "campeao");
  const vice = entries.find((e) => e.result === "vice");
  const finished = edition.status === "encerrada" || champion != null;

  // Abertura de confronto, antes de cada jogo do mata-mata.
  let intro: IntroMatch | null = null;
  if (now && !finished && current.match.stage !== "grupo") {
    const titles = titlesByPlayer(data);
    const side = (e: EntryView): IntroSide => ({
      name: e.player.name,
      photoUrl: e.player.photoUrl,
      avatar: e.player.avatar,
      team: useTeams ? (e.team?.name ?? null) : null,
      titles: titles.get(e.playerId) ?? 0,
    });
    const rivalry = computeRivalry(data, now.home.playerId, now.away.playerId);
    const final = current.label === "Final";
    intro = {
      key: `${current.match.id}:${now.home.id}:${now.away.id}`,
      phase: introPhase(current.label),
      detail: `Jogo ${two(current.number)} · ${edition.name}`,
      final,
      home: side(now.home),
      away: side(now.away),
      record: {
        played: rivalry.record.played,
        home: rivalry.record.wins,
        draws: rivalry.record.draws,
        away: rivalry.record.losses,
      },
      fact: introFact(rivalry, now.home.player.name, now.away.player.name, final),
    };
  }

  // Lado direito: a classificação até acabar a fase de grupos; depois, o mata-mata.
  const groupMatches = matches.filter((m) => m.stage === "grupo");
  const knockout = seq.filter((s) => s.match.stage !== "grupo");
  const showTables =
    groupMatches.length > 0 &&
    (!groupStageComplete(matches) || knockout.length === 0);
  // A chave não inclui a repescagem, que fica em lista acima dela.
  const hasBracket = knockout.some((s) => s.match.stage === "mata");
  const playoffs = knockout.filter((s) => s.match.stage === "repescagem");
  const tables = groupMatches.length ? standingsByGroup(entries, matches) : [];
  const direct = edition.qualifiers - edition.playoffs;
  const advancing =
    edition.qualifiers === 0
      ? 1
      : tables.length
        ? Math.floor(direct / tables.length)
        : 0;

  const inZone = advancingEntries(tables, entries, advancing);
  const swaps = vacancies(entries);

  const renderTable = (t: (typeof tables)[number], title: string) => (
    <section key={t.label} className="edition-tv-table">
      <h2 className="edition-tv-heading">{title}</h2>
      <table>
        <thead>
          <tr>
            <th aria-label="Posição" />
            <th className="text-left">Jogador</th>
            <th title="Pontos">P</th>
            <th title="Jogos">J</th>
            <th title="Saldo de gols">SG</th>
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => {
            const e = entryById.get(r.entryId)!;
            return (
              <tr
                            key={r.entryId}
                            className={`anim-row ${inZone.has(r.entryId) ? "is-in" : ""} ${e.withdrawnStage ? "is-left" : ""}`}
                            style={{ "--i": i } as CSSProperties}
                          >
                <td className="edition-tv-pos num">{i + 1}</td>
                <td className="edition-tv-who">
                  <span className="relative">
                    {useTeams && e.team && (
                      <TeamShield team={e.team.name} size={24} />
                    )}
                    <span className="truncate">{e.player.name}</span>
                    {swaps.has(r.entryId) && (
                      <VacancyTag name={swaps.get(r.entryId)!.player.name} />
                    )}
                    {e.withdrawnStage && <LeftStamp className="is-row" />}
                  </span>
                </td>
                <td className="num font-black">{r.points}</td>
                <td className="num">{r.played}</td>
                <td className="num">{signed(r.gd)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );

  const matchRows = (list: Seq[]) => (
    <ul>
      {list.map((s, i) => (
        <MatchRow
          key={s.match.id}
          index={i}
          item={s}
          entryById={entryById}
          useTeams={useTeams}
          placeholder={placeholder}
        />
      ))}
    </ul>
  );
  // Liga com final: a tabela continua valendo a pena, embaixo da lista (com a
  // chave na tela não sobra altura).
  const leagueTable = tables.length === 1 && (
    <div className="mt-[1em]">{renderTable(tables[0], "Classificação da liga")}</div>
  );
  const knockoutHeading = <h2 className="edition-tv-heading">Mata-mata</h2>;

  const times = editionTimes(edition);
  const kicker =
    edition.status === "inscricoes" ? (
      "Em breve"
    ) : finished ? (
      "Fim de jogo"
    ) : (
      <>
        {`Ao vivo · ${played.length} de ${seq.length} jogos`}
        {times.start && <Elapsed since={times.start} prefix=" · " />}
      </>
    );

  return (
    <TvShell
      kicker={kicker}
      title={edition.name}
      exitHref={`/edicoes/${edition.id}`}
      live={!finished}
      editionId={edition.id}
      remote={{ view: edition.tvView, seq: edition.tvSeq }}
    >
      <TvResultFlash result={flash} />
      <TvGoalFlash goal={goalFlash} />
      <TvMatchIntro match={intro} resultId={flash?.id ?? null} />
      {edition.status === "inscricoes" ? (
        <p className="choice-tv-event is-idle">
          A tabela aparece aqui assim que a edição começar.
        </p>
      ) : (
        <div className={`edition-tv ${!showTables && hasBracket ? "has-bracket" : ""}`}>
          <div className="edition-tv-main">
            {finished && champion ? (
              <section
                key="campeao"
                className="edition-tv-now is-champion anim-pop"
              >
                <p className="edition-tv-label">Campeão</p>
                <Player
                  entry={champion}
                  placeholder=""
                  useTeams={useTeams}
                  big
                />
                {vice && (
                  <p className="edition-tv-vice">
                    Vice: <b>{vice.player.name}</b>
                  </p>
                )}
                {times.start && times.end && times.ms != null && (
                  <p className="edition-tv-vice">
                    {`Durou ${formatDuration(times.ms)}, das ${formatTime(times.start)} às ${formatTime(times.end)}`}
                  </p>
                )}
              </section>
            ) : current ? (
              // O jogo da vez no gramado, como o card "Próximo jogo" da home.
              <section
                key={current.match.id}
                className="edition-tv-arena anim-pop"
                aria-label={`${playing ? "Ao vivo" : "Próximo jogo"}: jogo ${current.number}, ${current.label}`}
              >
                <Player
                  entry={entryById.get(current.match.homeEntryId!)}
                  placeholder=""
                  useTeams={useTeams}
                  big
                  className="slide-from-left"
                />
                <div className="edition-tv-center">
                  <span className={`edition-tv-pill ${paused ? "is-paused" : ""}`}>
                    {playing ? (
                      <>
                        {!paused && <span className="edition-tv-dot" aria-hidden="true" />}
                        <span className="mr-[0.5em]">
                          {paused ? "Intervalo" : periodShort(currentPeriod(segments))}
                        </span>
                        <LiveClock segments={segments} paused={paused} half={half} />
                      </>
                    ) : (
                      "Próximo jogo"
                    )}
                  </span>
                  {playing ? (
                    <span className="edition-tv-vs is-score num">
                      <span key={`h${liveScore.home}`}>{liveScore.home}</span>
                      <i aria-hidden="true">:</i>
                      <span key={`a${liveScore.away}`}>{liveScore.away}</span>
                    </span>
                  ) : (
                    <span className="edition-tv-vs vs-pulse">VS</span>
                  )}
                  <span className="edition-tv-pill is-soft">
                    Jogo {two(current.number)} · {current.label}
                  </span>
                </div>
                <Player
                  entry={entryById.get(current.match.awayEntryId!)}
                  placeholder=""
                  useTeams={useTeams}
                  big
                  className="slide-from-right"
                />
                {playing && (
                  <p className="edition-tv-goals num">
                    <span>{minutesText(liveGoals, "home")}</span>
                    <b>{liveGoals.length > 0 ? "Gols" : "Bola rolando"}</b>
                    <span>{minutesText(liveGoals, "away")}</span>
                  </p>
                )}
                {!playing && now && chance && (
                  <ChanceBar
                    chance={chance}
                    home={now.home.player.name}
                    away={now.away.player.name}
                    className="is-tv"
                    info={false}
                  />
                )}
              </section>
            ) : (
              <section className="edition-tv-now">
                <p className="edition-tv-label">Aguardando</p>
                <p className="edition-tv-wait">
                  {waiting > 0
                    ? "Os próximos jogos dependem dos resultados."
                    : "Nenhum jogo na fila."}
                </p>
              </section>
            )}

            {betting && current && <TvBetBar key={`bet:${current.match.id}`} {...betting} />}

            <div className="edition-tv-lists">
              {last && (
                <section>
                  <h2 className="edition-tv-heading">Último resultado</h2>
                  <ul>
                    <MatchRow
                      key={`${last.match.id}:${last.match.homeScore}:${last.match.awayScore}`}
                      item={last}
                      entryById={entryById}
                      useTeams={useTeams}
                      placeholder={placeholder}
                      fresh
                    />
                  </ul>
                </section>
              )}
              {!finished && upcoming.length > 0 && (
                <section>
                  <h2 className="edition-tv-heading">Próximos</h2>
                  <ul>
                    {upcoming.map((s, i) => (
                      <MatchRow
                        key={s.match.id}
                        index={i}
                        item={s}
                        entryById={entryById}
                        useTeams={useTeams}
                        placeholder={placeholder}
                      />
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>

          <aside className="edition-tv-side-col">
            {showTables ? (
              tables.map((t) =>
                renderTable(
                  t,
                  tables.length > 1 ? `Grupo ${t.label}` : "Classificação",
                ),
              )
            ) : (
              <>
                <section className="edition-tv-table">
                  {hasBracket ? (
                    <KnockoutViews
                      title={knockoutHeading}
                      storageKey="copinha:mata-mata-tv"
                      list={
                        <>
                          {matchRows(knockout)}
                          {leagueTable}
                        </>
                      }
                      bracket={
                        <>
                          {playoffs.length > 0 && matchRows(playoffs)}
                          <KnockoutBracket
                            matches={matches.filter(
                              (m) => m.stage === "mata" || m.stage === "terceiro",
                            )}
                            entries={entryById}
                            totalRounds={totalRounds}
                            numbers={new Map(seq.map((s) => [s.match.id, s.number]))}
                            format={edition.format}
                            live={liveScores(matches, goals)}
                            tv={{
                              currentId: finished ? null : (current?.match.id ?? null),
                              // as linhas da repescagem, em cima
                              reserved: playoffs.length * 4.7,
                            }}
                          />
                        </>
                      }
                    />
                  ) : (
                    <>
                      {knockoutHeading}
                      {matchRows(knockout)}
                    </>
                  )}
                </section>
                {!hasBracket && leagueTable}
              </>
            )}
          </aside>
        </div>
      )}
    </TvShell>
  );
}
