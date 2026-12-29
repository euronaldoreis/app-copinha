import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChampionParty,
  PartyButton,
  type PartyPerson,
} from "@/components/ChampionParty";
import { BetBanner } from "@/components/BetBrand";
import { DrawPanel } from "@/components/DrawPanel";
import { EntryControls } from "@/components/EntryControls";
import { EditionHeader } from "@/components/EditionHeader";
import { TvSwitch } from "@/components/TvSwitch";
import { DrawReplayButton, StartPanel } from "@/components/GroupDraw";
import { Tabs, type TabItem } from "@/components/Tabs";
import { LiveRefresh } from "@/components/LiveParts";
import { MatchCard, type MatchSide } from "@/components/MatchCard";
import { ForPlayers, PlayerFilter, PlayerFilterBar } from "@/components/PlayerFilter";
import { StandingsTable } from "@/components/StandingsTable";
import { StandingsToggle } from "@/components/StandingsToggle";
import { StandingsViews } from "@/components/StandingsViews";
import { KnockoutBracket } from "@/components/KnockoutBracket";
import { KnockoutViews } from "@/components/KnockoutViews";
import {
  PeopleIcon,
  PencilIcon,
  PodiumIcon,
  SwordsIcon,
  TrophyIcon,
  TvIcon,
} from "@/components/icons";
import { Empty, Section } from "@/components/ui";
import { LeaderRow, PlayerMedia } from "@/components/Leaderboard";
import { TeamShield } from "@/components/TeamShield";
import { getDb } from "@/db";
import type { Match } from "@/db/schema";
import { currentPlayerId, isAdmin } from "@/lib/auth";
import { editionHasBets, getWallet } from "@/lib/betServices";
import { isLive, liveScores, type GoalMark } from "@/lib/live";
import { goalsByMatch } from "@/lib/liveServices";
import { tierOf } from "@/lib/tier";
import { computeRanking } from "@/lib/stats";
import { getData } from "@/lib/data";
import {
  RESULT_SHORT,
  pairingNote,
  plural,
  resultLabel,
  resultRank,
  roundLabel,
  sourceLabel,
} from "@/lib/labels";
import { ChampionPanel } from "@/components/ChampionPanel";
import {
  configOf,
  drawReplay,
  editionView,
  type EditionView,
  type GroupDrawItem,
  listTeamChoices,
} from "@/lib/services";
import { computeElo, type Elo } from "@/lib/elo";
import { overallStandings } from "@/lib/overall";
import {
  advancingEntries,
  hasScore,
  knockoutRounds,
  playOrder,
  standingsByGroup,
  validateConfig,
  vacancies,
  type Format,
  type ResultCode,
} from "@/lib/tournament";

async function load(params: Promise<{ id: string }>) {
  const { id } = await params;
  const data = await getData();
  const view = /^\d+$/.test(id) ? editionView(data, Number(id)) : null;
  return { data, view };
}

export async function generateMetadata(
  props: PageProps<"/edicoes/[id]">,
): Promise<Metadata> {
  const { view } = await load(props.params);
  return { title: view?.edition.name ?? "Edição" };
}

// ---------------------------------------------------------------------------

function Podium({ view }: { view: EditionView }) {
  const by = (code: string) => view.entries.find((e) => e.result === code);
  const champion = by("campeao");
  if (!champion) return null;
  const third = by("terceiro");
  return (
    <div className="anim-pop card flex flex-col gap-2 p-3.5">
      <Link
        href={`/jogadores/${champion.playerId}`}
        aria-label={`Campeão: ${champion.player.name}`}
        className="block"
      >
        <ChampionPanel champion={champion} vice={by("vice")} />
      </Link>
      {third && (
        <p className="px-1 text-body text-muted">
          3º lugar:{" "}
          <Link
            href={`/jogadores/${third.playerId}`}
            className="font-black text-ink"
          >
            {third.player.name}
          </Link>
          {third.team && ` · ${third.team.name}`}
        </p>
      )}
      <div className="-mb-1 -ml-2">
        <PartyButton />
      </div>
    </div>
  );
}

/** Quem joga a partida (vagas ainda sem dono ficam de fora). */
function playersOf(view: EditionView, m: Match) {
  return view.entries
    .filter((e) => e.id === m.homeEntryId || e.id === m.awayEntryId)
    .map((e) => e.playerId);
}

function MatchList({
  matches,
  view,
  admin,
  totalRounds,
  numbers,
  label,
  elo,
  goals,
}: {
  matches: Match[];
  view: EditionView;
  admin: boolean;
  totalRounds: number;
  /** Gols marcados ao vivo, pelo id do jogo. */
  goals: Map<number, GoalMark[]>;
  /** Número de cada jogo na edição, pelo id. */
  numbers: Map<number, number>;
  /** Fase mostrada na faixa de cada cartão. */
  label: (m: Match) => string;
  elo: Elo;
}) {
  const entryById = new Map(view.entries.map((e) => [e.id, e]));
  // Jogo disputado: a previsão de antes; por jogar: a de agora.
  const forecast = (m: Match) => {
    if (hasScore(m)) return elo.forecast(m.id) ?? null;
    const home = m.homeEntryId != null ? entryById.get(m.homeEntryId) : null;
    const away = m.awayEntryId != null ? entryById.get(m.awayEntryId) : null;
    if (!home || !away) return null;
    return { chance: elo.chance(home.playerId, away.playerId, m.stage !== "grupo"), upset: null };
  };
  const side = (entryId: number | null, walkover: boolean): MatchSide | null => {
    const e = entryId != null ? entryById.get(entryId) : null;
    return e
      ? {
          playerId: e.playerId,
          name: e.player.name,
          team: view.edition.useTeams ? (e.team?.name ?? null) : null,
          photoUrl: e.player.photoUrl,
          avatar: e.player.avatar,
          left: walkover && e.withdrawnStage != null,
        }
      : null;
  };
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {matches.map((m, i) => (
        <ForPlayers
          key={m.id}
          ids={playersOf(view, m)}
          className="anim-pop"
          style={{ "--i": Math.min(i, 10) } as CSSProperties}
        >
          <MatchCard
            matchId={m.id}
            number={numbers.get(m.id) ?? 0}
            label={label(m)}
            knockout={m.stage !== "grupo"}
            home={side(m.homeEntryId, m.walkover)}
            away={side(m.awayEntryId, m.walkover)}
            homePlaceholder={sourceLabel(
              m.homeSource,
              view.edition.format,
              totalRounds,
            )}
            awayPlaceholder={sourceLabel(
              m.awaySource,
              view.edition.format,
              totalRounds,
            )}
            homeScore={m.homeScore}
            awayScore={m.awayScore}
            homePens={m.homePens}
            awayPens={m.awayPens}
            walkover={m.walkover}
            admin={admin}
            href={`/edicoes/${view.edition.id}/jogos/${m.id}`}
            startedAt={m.startedAt}
            endedAt={m.endedAt}
            periods={m.periods}
            goals={goals.get(m.id) ?? []}
            running={view.edition.status === "andamento"}
            forecast={forecast(m)}
          />
        </ForPlayers>
      ))}
    </div>
  );
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-body text-muted">{children}</h3>;
}

function Tournament({
  view,
  admin,
  replay,
  elo,
  goals,
  myId,
}: {
  view: EditionView;
  admin: boolean;
  elo: Elo;
  goals: Map<number, GoalMark[]>;
  /** Sorteio dos grupos, para rever a animação (null = não há). */
  replay: GroupDrawItem[] | null;
  /** Jogador com sessão: vem primeiro no filtro. */
  myId: number | null;
}) {
  const { edition, entries, matches } = view;
  const totalRounds = knockoutRounds(matches);
  const groupMatches = matches.filter((m) => m.stage === "grupo");
  const knockout = matches.filter((m) => m.stage !== "grupo");
  const tables = groupMatches.length ? standingsByGroup(entries, matches) : [];
  const entryById = new Map(entries.map((e) => [e.id, e]));

  // Vagas diretas pela classificação; as da repescagem são decididas em jogo.
  const direct = edition.qualifiers - edition.playoffs;
  const full = tables.length ? Math.floor(direct / tables.length) : 0;
  const extra = tables.length ? direct % tables.length : 0;
  const ordinal = ["", "primeiro", "segundo", "terceiro", "quarto", "quinto"];
  let rule = "";
  if (edition.qualifiers === 0) rule = "O líder é o campeão";
  else if (tables.length === 1)
    rule =
      direct === 1 ? "Avança o primeiro" : `Avançam os ${direct} primeiros`;
  else {
    rule =
      full === 1
        ? "Avança o primeiro de cada grupo"
        : `Avançam os ${full} primeiros de cada grupo`;
    if (extra)
      rule += ` e ${extra === 1 ? "o melhor" : `os ${extra} melhores`} ${
        ordinal[full + 1] ?? `${full + 1}º`
      }${extra === 1 ? "" : "s"}`;
  }
  if (edition.playoffs > 0)
    rule += `, e ${edition.playoffs === 1 ? "1 vaga sai" : `${edition.playoffs} vagas saem`} da repescagem`;

  // Mata-mata em ordem cronológica: repescagem, fases, 3º lugar e a final.
  const stages: { label: string; matches: Match[] }[] = [];
  const playoffMatches = knockout.filter((m) => m.stage === "repescagem");
  if (playoffMatches.length)
    stages.push({ label: "Repescagem", matches: playoffMatches });
  for (let r = 1; r <= totalRounds; r++) {
    if (r === totalRounds) {
      const third = knockout.filter((m) => m.stage === "terceiro");
      if (third.length)
        stages.push({ label: "Disputa de 3º lugar", matches: third });
    }
    const ms = knockout.filter((m) => m.stage === "mata" && m.round === r);
    if (ms.length)
      stages.push({ label: roundLabel(r, totalRounds), matches: ms });
  }

  const rounds = [...new Set(groupMatches.map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  // Dentro da rodada, um jogo de cada grupo por vez: A, B, A, B...
  const roundMatches = (round: number) =>
    groupMatches
      .filter((m) => m.round === round)
      .sort(
        (a, b) =>
          a.slot - b.slot ||
          (a.groupLabel ?? "").localeCompare(b.groupLabel ?? ""),
      );

  // Numeração dos jogos na ordem em que acontecem: rodadas e depois o mata-mata.
  const numbers = new Map(
    playOrder(edition.format, matches).map((p) => [p.match.id, p.number]),
  );

  const groupLabel = (m: Match) =>
    edition.format === "liga" || !m.groupLabel || tables.length <= 1
      ? `Rodada ${m.round}`
      : `Grupo ${m.groupLabel}`;
  const stageLabel = (label: string) => () => label;

  // Regra curta na faixa de cada grupo.
  const advancing = edition.qualifiers === 0 ? 1 : full;
  const groupNote =
    edition.qualifiers === 0
      ? "O líder é campeão"
      : advancing === 1
        ? "O 1º avança"
        : advancing > 1
          ? `Os ${advancing} primeiros avançam`
          : undefined;

  const tabs: TabItem[] = [];

  // Classificação geral: todos numa tabela só, com o mata-mata na conta. Nos
  // pontos corridos sem final, a tabela da liga já é a geral.
  const groupsOver = groupMatches.every((m) => m.homeScore != null);
  const inZone = advancingEntries(
    tables,
    entries,
    edition.qualifiers === 0 ? 1 : full,
  );
  const finished = entries.some((e) => e.result);
  const ranked = overallStandings(entries, matches);
  const overall = knockout.length > 0 && (
    <>
      <StandingsTable
        title="Geral"
        note={finished ? "Classificação final" : "Classificação parcial"}
        rows={ranked}
        entries={entryById}
        // Antes do mata-mata, a zona de classificação; depois, quem segue vivo.
        advancing={
          finished
            ? new Set()
            : tables.length > 0 && !groupsOver
              ? inZone
              : new Set(ranked.filter((r) => !r.stage).map((r) => r.entryId))
        }
        stages={
          new Map(
            ranked.map((r) => [
              r.entryId,
              r.stage
                ? (RESULT_SHORT[r.stage as ResultCode] ?? resultLabel(r.stage) ?? "")
                : groupsOver
                  ? "Na disputa"
                  : "",
            ]),
          )
        }
      />
      <p className="mb-4 mt-4 text-body text-muted">
        {groupsOver
          ? "Vale até onde cada um chegou. Na mesma fase, decide a campanha em todos os jogos: pontos, vitórias, saldo e gols. Decisão nos pênaltis conta como empate."
          : "Todos os jogadores pela campanha até aqui: pontos, vitórias, saldo e gols. Em verde, quem está se classificando no grupo."}
      </p>
    </>
  );

  if (tables.length > 0) {
    const groupTables = (
      <>
        <div className="grid grid-cols-1 gap-4">
          {tables.map((t) => (
            <StandingsTable
              key={t.label}
              title={tables.length > 1 ? `Grupo ${t.label}` : "Classificação"}
              note={groupNote}
              rows={t.rows}
              entries={entryById}
              advancing={inZone}
              vacancies={vacancies(entries)}
            />
          ))}
        </div>
        <div className="mb-4 mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-body text-muted">{rule}</p>
          {replay && <DrawReplayButton items={replay} />}
        </div>
      </>
    );
    tabs.push({
      id: "grupos",
      label: edition.format === "liga" ? "Classificação" : "Grupos",
      icon: <PeopleIcon width={18} height={18} />,
      content: overall ? (
        <StandingsViews
          groupsLabel={edition.format === "liga" ? "Liga" : "Grupos"}
          groups={groupTables}
          overall={overall}
        />
      ) : (
        <StandingsToggle>{groupTables}</StandingsToggle>
      ),
    });
  } else if (overall) {
    // Mata-mata puro: a geral é uma aba própria.
    tabs.push({
      id: "grupos",
      label: "Classificação",
      icon: <PodiumIcon width={18} height={18} />,
      content: <StandingsToggle>{overall}</StandingsToggle>,
    });
  }

  if (stages.length > 0) {
    const stageList = (list: typeof stages) =>
      list.map((s) => (
            <ForPlayers
              key={s.label}
              ids={s.matches.flatMap((m) => playersOf(view, m))}
              className="mt-5 first:mt-0"
            >
              <SubHeading>{s.label}</SubHeading>
              {s.label === "Repescagem" && (
                <p className="mb-3 text-body text-muted">
                  O vencedor de cada jogo ganha uma vaga no mata-mata.
                  {s.matches.some(
                    (m) => m.homeEntryId == null || m.awayEntryId == null,
                  ) &&
                    (admin ? (
                      <>
                        {" "}
                        Escolha quem joga em{" "}
                        <Link
                          href={`/edicoes/${edition.id}/configuracoes`}
                          className="font-black text-accent underline"
                        >
                          Configurações
                        </Link>
                        , em &quot;Confrontos do mata-mata&quot;.
                      </>
                    ) : (
                      " Os confrontos são definidos pelo organizador."
                    ))}
                </p>
              )}
              <MatchList
                matches={s.matches}
                view={view}
                admin={admin}
                totalRounds={totalRounds}
                numbers={numbers}
                elo={elo}
                goals={goals}
                label={stageLabel(s.label)}
              />
            </ForPlayers>
          ));
    const hasBracket = knockout.some((m) => m.stage === "mata");
    tabs.push({
      id: "mata",
      label: "Mata-mata",
      icon: <TrophyIcon width={18} height={18} />,
      content: (
        <>
          <PlayerFilterBar
            games={knockout.map((m) => playersOf(view, m))}
            where="no mata-mata"
          />
          {hasBracket ? (
            <KnockoutViews
              list={stageList(stages)}
              bracket={
                <>
                  {/* a repescagem não entra na árvore: fica em lista, em cima */}
                  {stageList(stages.filter((s) => s.label === "Repescagem"))}
                  {stages.some((s) => s.label === "Repescagem") && (
                    <SubHeading>Chave</SubHeading>
                  )}
                  <KnockoutBracket
                    matches={knockout.filter((m) => m.stage !== "repescagem")}
                    entries={entryById}
                    totalRounds={totalRounds}
                    numbers={numbers}
                    format={edition.format}
                    live={liveScores(knockout, goals)}
                  />
                </>
              }
            />
          ) : (
            <>{stageList(stages)}</>
          )}
        </>
      ),
    });
  }

  if (rounds.length > 0) {
    tabs.push({
      id: "jogos",
      label: "Jogos",
      icon: <SwordsIcon width={22} height={22} />,
      content: (
        <>
          {edition.format === "grupos" && edition.pairing !== "interno" && (
            <p className="mb-4 text-body text-muted">
              {pairingNote(edition.pairing, edition.crossGames)}
            </p>
          )}
          <PlayerFilterBar
            games={groupMatches.map((m) => playersOf(view, m))}
            where={edition.format === "liga" ? "nas rodadas" : "na fase de grupos"}
          />
          {rounds.map((round) => (
            <ForPlayers
              key={round}
              ids={roundMatches(round).flatMap((m) => playersOf(view, m))}
              className="mt-5 first:mt-0"
            >
              <SubHeading>Rodada {round}</SubHeading>
              <MatchList
                matches={roundMatches(round)}
                view={view}
                admin={admin}
                totalRounds={totalRounds}
                numbers={numbers}
                elo={elo}
                goals={goals}
                label={groupLabel}
              />
            </ForPlayers>
          ))}
        </>
      ),
    });
  }

  // Ordem das abas: jogos, grupos (ou classificação) e mata-mata.
  const tabOrder = ["jogos", "grupos", "mata"];
  tabs.sort((a, b) => tabOrder.indexOf(a.id) - tabOrder.indexOf(b.id));

  // Abre direto no mata-mata quando não há (mais) fase de grupos.
  const initial = groupsOver && stages.length > 0 ? "mata" : undefined;

  if (tabs.length === 0) return null;
  // Uma só parte (ex.: pontos corridos sem jogos ainda): não precisa de abas.
  return (
    <PlayerFilter
      players={entries
        .map((e) => ({
          id: e.playerId,
          name: e.player.name,
          photoUrl: e.player.photoUrl,
          avatar: e.player.avatar,
        }))
        .sort(
          (a, b) =>
            Number(b.id === myId) - Number(a.id === myId) ||
            a.name.localeCompare(b.name, "pt-BR"),
        )}
    >
      {tabs.length === 1 ? (
        <div className="mt-10">{tabs[0].content}</div>
      ) : (
        <Tabs tabs={tabs} initial={initial} />
      )}
    </PlayerFilter>
  );
}

function Participants({
  view,
  admin,
  editable,
  knownTeams = [],
  tiers,
  myId,
}: {
  view: EditionView;
  admin: boolean;
  editable: boolean;
  /** Categoria de cada jogador (moldura do retrato). */
  tiers: Map<number, string>;
  /** Jogador com sessão (aparece como "Você"). */
  myId: number | null;
  /** Times já cadastrados, para o auto complete do campo de time. */
  knownTeams?: string[];
}) {
  const manual = view.edition.format === "manual";
  const list = manual
    ? [...view.entries].sort(
        (a, b) =>
          resultRank(a.result) - resultRank(b.result) ||
          a.player.name.localeCompare(b.player.name, "pt-BR"),
      )
    : [...view.entries].sort((a, b) =>
        a.player.name.localeCompare(b.player.name, "pt-BR"),
      );
  if (list.length === 0) {
    return <Empty>Ninguém inscrito ainda.</Empty>;
  }
  return (
    <div className="lb-list">
      {list.map((e, i) => {
        const controls = admin && editable && (
          <EntryControls
            // recria o estado quando o time ou a colocação mudam no servidor
            key={`${e.id}:${e.teamId}:${e.result}`}
            entryId={e.id}
            playerName={e.player.name}
            team={e.team?.name ?? null}
            result={e.result}
            manual={manual}
            useTeams={view.edition.useTeams}
            knownTeams={knownTeams}
            takenTeams={view.entries
              .filter((x) => x.id !== e.id && x.team)
              .map((x) => x.team!.name)}
          />
        );
        return (
          <LeaderRow
            key={e.id}
            index={i}
            href={`/jogadores/${e.playerId}`}
            me={myId === e.playerId}
            media={
              <PlayerMedia
                name={e.player.name}
                photoUrl={e.player.photoUrl}
                avatar={e.player.avatar}
                tier={tiers.get(e.playerId) ?? "participou"}
              />
            }
            name={e.player.name}
            sub={[
              view.edition.useTeams ? (e.team?.name ?? "Sem time") : "",
              e.groupLabel ? `Grupo ${e.groupLabel}` : "",
              manual ? resultLabel(e.result) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
            trailing={
              view.edition.useTeams && e.team && !controls ? (
                <TeamShield team={e.team.name} size={34} />
              ) : undefined
            }
          >
            {controls || undefined}
          </LeaderRow>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------

export default async function EditionPage(props: PageProps<"/edicoes/[id]">) {
  const [{ data, view }, admin, myId] = await Promise.all([
    load(props.params),
    isAdmin(),
    currentPlayerId(),
  ]);
  if (!view) notFound();
  const tiers = new Map(
    computeRanking(data).map((r) => [
      r.player.id,
      tierOf(r.bestResult, r.titles),
    ]),
  );
  const { edition, entries, matches } = view;
  const format = edition.format as Format;
  const manual = format === "manual";
  const setup = edition.status === "inscricoes";

  const played = matches.filter((m) => m.homeScore != null).length;
  const partyPerson = (result: string): PartyPerson | null => {
    const e = entries.find((entry) => entry.result === result);
    return e
      ? {
          entryId: e.id,
          name: e.player.name,
          avatar: e.player.avatar,
          team: e.team?.name ?? null,
        }
      : null;
  };

  // Tabela recém-gerada depois do sorteio na TV: hora de trocar a tela dela.
  const tvOnDraw =
    admin &&
    edition.status === "andamento" &&
    played === 0 &&
    (await listTeamChoices(getDb(), edition.id)).some((c) => c.kind === "sorteio");

  // Lixos Bet: aberta com a edição rolando; depois, só se alguém apostou.
  const betting = !manual && edition.status === "andamento";
  const [wallet, hadBets, goals] = await Promise.all([
    betting && myId != null ? getWallet(getDb(), edition.id, myId) : null,
    !manual && edition.status === "encerrada" ? editionHasBets(getDb(), edition.id) : false,
    goalsByMatch(getDb(), edition.id),
  ]);

  const withoutTeam = entries.filter((e) => e.teamId == null).length;
  const configProblem = setup
    ? validateConfig(configOf(edition), entries.length)
    : null;
  const knownTeams = [
    ...new Set([...edition.teamPool, ...data.teams.map((t) => t.name)]),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

  return (
    <>
      {edition.status === "andamento" && <LiveRefresh playing={matches.some(isLive)} />}
      <EditionHeader
        edition={edition}
        played={played}
        total={matches.length}
        actions={
          (admin || (!manual && !setup)) && (
            <>
              {!manual && !setup && (
                <Link
                  href={`/edicoes/${edition.id}/tv`}
                  title="Abrir na TV"
                  aria-label="Abrir a edição na TV"
                >
                  <TvIcon width={22} height={22} />
                </Link>
              )}
              {admin && (
                <Link
                  href={`/edicoes/${edition.id}/configuracoes`}
                  title="Configurações da edição"
                  aria-label="Configurações da edição"
                >
                  <PencilIcon width={22} height={22} />
                </Link>
              )}
            </>
          )
        }
      />
      {edition.notes && (
        <p className="-mt-2 mb-6 text-body text-muted">{edition.notes}</p>
      )}

      {tvOnDraw && (
        <div className="card -mt-2 mb-8 flex flex-col gap-3 p-4">
          <p className="text-body text-muted">
            A TV ainda está na tela do sorteio? Troque por aqui para o modo TV da edição.
          </p>
          <TvSwitch editionId={edition.id} view={edition.tvView} />
        </div>
      )}

      {(betting || hadBets) && (
        <div className={betting ? "-mt-2 mb-2" : "-mt-2 mb-5"}>
          <BetBanner
            editionId={edition.id}
            text={betting ? "Quem ganha o próximo jogo?" : "Veja quem virou magnata do lixo"}
            balance={wallet?.balance}
          />
        </div>
      )}

      {/* Sempre presente, para notar o instante em que surge um campeão. */}
      <ChampionParty
        editionName={edition.name}
        champion={partyPerson("campeao")}
        vice={partyPerson("vice")}
        third={partyPerson("terceiro")}
        auto={admin && !manual}
      />

      <Podium view={view} />

      {!manual && !setup && (
        <Tournament
          view={view}
          admin={admin}
          replay={drawReplay(data, edition.id)}
          elo={computeElo(data)}
          goals={goals}
          myId={myId}
        />
      )}

      {(manual || setup) && (
        <Section
          reveal
          title="Participantes"
          aside={
            entries.length
              ? plural(entries.length, "inscrito", "inscritos")
              : ""
          }
        >
          <Participants
            view={view}
            admin={admin}
            editable
            knownTeams={edition.useTeams ? knownTeams : []}
            tiers={tiers}
            myId={myId}
          />
        </Section>
      )}

      {admin && setup && (
        <Section reveal title="Sorteio e início">
          <div className="card flex flex-col gap-4 p-5">
            <p className="text-body text-muted">
              {edition.useTeams ? (
                <>
                  {plural(edition.teamPool.length, "time", "times")} na lista do
                  sorteio para{" "}
                  {plural(entries.length, "participante", "participantes")}.
                  {withoutTeam > 0
                    ? ` ${plural(withoutTeam, "ainda está", "ainda estão")} sem time.`
                    : entries.length > 0
                      ? " Todos já têm time."
                      : ""}
                </>
              ) : (
                `Torneio só com os jogadores, sem times: ${plural(entries.length, "participante", "participantes")}.`
              )}
            </p>
            {configProblem && (
              <p className="text-body text-danger">{configProblem}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {edition.useTeams && (
                <Link href={`/edicoes/${edition.id}/escolha`} className="btn">
                  Escolha dos times
                </Link>
              )}
              {edition.useTeams && (
                <DrawPanel
                  editionId={edition.id}
                  hasTeams={entries.some((e) => e.teamId != null)}
                />
              )}
              <StartPanel
                editionId={edition.id}
                hasGroups={format === "grupos"}
                manualGroups={entries.some((e) => e.groupLabel != null)}
              />
            </div>
          </div>
        </Section>
      )}
    </>
  );
}
