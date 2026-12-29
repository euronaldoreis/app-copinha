import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deletePlayerAction } from "@/app/actions";
import { Arcade } from "@/components/Arcade";
import { Avatar } from "@/components/Avatar";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Disclosure, Empty, Section } from "@/components/ui";
import { ChevronIcon, PencilIcon, SwordsIcon, TrophyIcon } from "@/components/icons";
import { Ball3D, Gem3D, Podium3D, Star3D, Trophy3D } from "@/components/icons3d";
import { ProfileCard } from "@/components/ProfileCard";
import { cardHighlight, TIER_LABELS, tierOf, type CardHighlight, type Tier } from "@/lib/tier";
import type { Edition, Entry, Team } from "@/db/schema";
import type { CSSProperties, ReactNode } from "react";
import { currentPlayerId, isAdmin } from "@/lib/auth";
import { getDb } from "@/db";
import { AccessLinkPanel } from "@/components/AccessLinkPanel";
import { playerHasAccess } from "@/lib/services";
import { getData } from "@/lib/data";
import { formatDate, plural, resultLabel } from "@/lib/labels";
import { sortEditions } from "@/lib/services";
import { AttributeRadar } from "@/components/AttributeRadar";
import { EloChart } from "@/components/EloChart";
import { ELO_MIN_GAMES, ELO_START, FORM_GAMES, computeElo } from "@/lib/elo";
import { ATTRIBUTES, computeAttributes } from "@/lib/attributes";
import { computeHeadToHead, computeRanking, computeRecentGames, pct } from "@/lib/stats";

/** Quadro de número com ícone, como os contadores de um jogo. */
function StatTile({
  icon,
  value,
  label,
}: {
  icon: ReactNode;
  value: number;
  label: string;
}) {
  return (
    <div className="card flex flex-col items-center gap-1 px-1 py-3 text-center">
      <span className="[&_svg]:size-7">{icon}</span>
      <span className="num text-outline font-pixel text-[26px] leading-none">
        {value}
      </span>
      <span className="text-[12px] font-bold text-muted">{label}</span>
    </div>
  );
}

/** Verso da carta: a categoria do jogador em destaque e o número que a define. */
function CardBack({
  tier,
  highlight,
  name,
}: {
  tier: Tier;
  highlight: CardHighlight;
  name: string;
}) {
  const icon =
    tier === "rubi" || tier === "esmeralda" ? (
      <Gem3D tone={tier} />
    ) : tier === "campeao" ? (
      <Trophy3D />
    ) : tier === "vice" ? (
      <Star3D />
    ) : tier === "podio" ? (
      <Podium3D />
    ) : (
      <Ball3D />
    );
  return (
    <>
      <span className="card-back-emblem">{icon}</span>
      <span className="card-back-title">
        <span className="card-back-kicker">Jogador</span>
        <span className="font-pixel text-outline block text-[21px] leading-none">
          {highlight.name}
        </span>
      </span>
      <span className="card-back-count">
        <span className="num text-outline font-pixel text-[28px] leading-none">
          {highlight.count}
        </span>
        <span className="text-[10px] font-black uppercase tracking-wide">{highlight.text}</span>
      </span>
      <span className="card-back-name">{name}</span>
    </>
  );
}

/** Uma edição disputada: ícone, nome, time e a colocação num selo. */
function CampaignRow({
  edition,
  entry,
  teamById,
}: {
  edition: Edition;
  entry: Entry;
  teamById: Map<number, Team>;
}) {
  const team = entry.teamId != null ? teamById.get(entry.teamId) : null;
  const champion = entry.result === "campeao";
  const result =
    resultLabel(entry.result) ||
    (edition.status === "andamento"
      ? "Em andamento"
      : edition.status === "inscricoes"
        ? "Inscrito"
        : "Participou");
  return (
    <Link
      href={`/edicoes/${edition.id}`}
      className="card flex min-h-[68px] items-center gap-3.5 px-4 py-3"
    >
      <span className={champion ? "text-accent" : "text-muted"}>
        {champion ? (
          <TrophyIcon width={26} height={26} />
        ) : (
          <SwordsIcon width={26} height={26} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-name font-black">
          {edition.name}
        </span>
        <span className="block truncate text-[14px] font-semibold text-muted">
          {team ? `Jogou de ${team.name}` : formatDate(edition.playedOn)}
        </span>
      </span>
      <span className={`result-pill ${champion ? "result-pill-gold" : ""}`}>
        {result}
      </span>
    </Link>
  );
}

async function load(params: Promise<{ id: string }>) {
  const { id } = await params;
  const data = await getData();
  const player = /^\d+$/.test(id)
    ? data.players.find((p) => p.id === Number(id))
    : undefined;
  return { data, player };
}

export async function generateMetadata(
  props: PageProps<"/jogadores/[id]">,
): Promise<Metadata> {
  const { player } = await load(props.params);
  return { title: player?.name ?? "Jogador" };
}

export default async function PlayerPage(props: PageProps<"/jogadores/[id]">) {
  const [{ data, player }, admin, myId] = await Promise.all([
    load(props.params),
    isAdmin(),
    currentPlayerId(),
  ]);
  if (!player) notFound();
  const isMe = myId === player.id;
  const hasAccess = admin ? await playerHasAccess(getDb(), player.id) : false;

  const ranking = computeRanking(data);
  const stats = ranking.find((r) => r.player.id === player.id)!;
  const attributes = computeAttributes(
    stats,
    Math.max(...ranking.map((r) => r.played)),
  );
  const teamById = new Map(data.teams.map((t) => [t.id, t]));
  // Todas as edições em que o jogador está inscrito, da mais recente à mais antiga.
  const allCampaigns = sortEditions(data.editions).flatMap((edition) => {
    const entry = data.entries.find(
      (e) => e.editionId === edition.id && e.playerId === player.id,
    );
    return entry ? [{ edition, entry }] : [];
  });
  // A "última campanha" é a mais recente que já começou.
  const latest =
    allCampaigns.find((c) => c.edition.status !== "inscricoes") ??
    allCampaigns[0];
  const tier = tierOf(stats.bestResult, stats.titles);
  const highlight = cardHighlight(tier, stats);
  const rivals = computeHeadToHead(data, player.id);
  const titles = new Map(ranking.map((r) => [r.player.id, r.titles]));
  // Força: a atual, a posição entre quem já firmou e a evolução jogo a jogo.
  const elo = computeElo(data);
  const strength = elo.history(player.id);
  const rating = elo.rating(player.id);
  const form = elo.form(player.id);
  const settled = ranking.filter((r) => r.played >= ELO_MIN_GAMES);
  const place =
    strength.length >= ELO_MIN_GAMES
      ? 1 + settled.filter((r) => elo.rating(r.player.id) > rating).length
      : null;
  const nameById = new Map(data.players.map((p) => [p.id, p.name]));
  const recent = computeRecentGames(data, player.id, 5);
  const hasHistory = data.entries.some((e) => e.playerId === player.id);

  return (
    <>
      {/* Carta do jogador e resumo, como a tela de um personagem. */}
      <header className="grid grid-cols-[minmax(0,148px)_minmax(0,1fr)] items-start gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
        {/* Mesma carta da lista de jogadores, maior. */}
        <div className="flex flex-col gap-3">
          <ProfileCard
            tier={tier}
            label={`${highlight.title}: ${highlight.count} ${highlight.text}`}
            back={<CardBack tier={tier} highlight={highlight} name={player.name} />}
          >
            <span className="flex w-full items-center justify-between gap-1">
              <span className="player-badge" title="Nível: edições disputadas">
                Nv {stats.participations}
              </span>
              <span
                className="player-badge !px-1.5"
                title={plural(stats.titles, "título", "títulos")}
              >
                <Trophy3D width={16} height={16} />
                <span className="num">{stats.titles}</span>
              </span>
            </span>
            <span className="profile-card-photo">
              <Avatar
                name={player.name}
                photoUrl={player.photoUrl}
                avatar={player.avatar}
                size={104}
                tier={false}
              />
            </span>
            <span className="player-plate whitespace-nowrap text-[12px] font-black uppercase tracking-wide text-accent">
              {stats.participations ? TIER_LABELS[tier] : "Estreante"}
            </span>
          </ProfileCard>
          {(admin || isMe) && (
            <Link
              href={`/jogadores/${player.id}/editar`}
              className="btn btn-primary w-full justify-center !px-2"
            >
              <PencilIcon width={18} height={18} />
              {isMe && !admin ? "Meu visual" : "Editar"}
            </Link>
          )}
        </div>

        <div className="min-w-0 pt-1">
          <h1
            className="text-title font-pixel leading-none"
            aria-label={player.name}
          >
            <Arcade>{player.name}</Arcade>
          </h1>
          {/* Selos: edições disputadas e melhor campanha */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className="profile-chip">
              {stats.participations
                ? plural(stats.participations, "edição", "edições")
                : "Estreante"}
            </span>
            {stats.bestResult && (
              <span className="profile-chip is-best" title="Melhor campanha">
                <Trophy3D width={14} height={14} />
                {resultLabel(stats.bestResult)}
              </span>
            )}
          </div>
          {stats.played > 0 ? (
            <>
              <div className="mt-3.5 flex items-end justify-between gap-2">
                <span className="profile-label">Aproveitamento</span>
                <span className="num font-pixel text-[20px] leading-none text-accent min-[381px]:text-[22px]">
                  {stats.pct ?? 0}%
                </span>
              </div>
              <div
                className="progress mt-1.5"
                role="progressbar"
                aria-label="Aproveitamento"
                aria-valuenow={stats.pct ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${stats.pct ?? 0}%` }} />
              </div>

              {/* Vitórias, empates e derrotas */}
              <dl className="profile-record mt-3">
                <div className="is-V">
                  <dt>{stats.wins === 1 ? "Vitória" : "Vitórias"}</dt>
                  <dd className="num">{stats.wins}</dd>
                </div>
                <div className="is-E">
                  <dt>{stats.draws === 1 ? "Empate" : "Empates"}</dt>
                  <dd className="num">{stats.draws}</dd>
                </div>
                <div className="is-D">
                  <dt>{stats.losses === 1 ? "Derrota" : "Derrotas"}</dt>
                  <dd className="num">{stats.losses}</dd>
                </div>
              </dl>

              {/* Gols */}
              <dl className="profile-goals mt-2">
                <div>
                  <dt>Marcados</dt>
                  <dd className="num">{stats.gf}</dd>
                </div>
                <div>
                  <dt>Sofridos</dt>
                  <dd className="num">{stats.ga}</dd>
                </div>
                <div>
                  <dt>Saldo</dt>
                  <dd
                    className={`num ${stats.gf - stats.ga > 0 ? "text-[#5be06b]" : stats.gf - stats.ga < 0 ? "text-[#ff8a80]" : ""}`}
                  >
                    {stats.gf - stats.ga > 0 ? "+" : ""}
                    {stats.gf - stats.ga}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="mt-3 text-[14px] font-bold leading-snug text-muted">
              Ainda não jogou nenhuma partida.
            </p>
          )}
        </div>
      </header>

      <div className="mt-6 grid grid-cols-4 gap-2 sm:gap-3">
        <StatTile
          icon={<Trophy3D />}
          value={stats.titles}
          label={stats.titles === 1 ? "Título" : "Títulos"}
        />
        <StatTile
          icon={<Star3D />}
          value={stats.finals}
          label={stats.finals === 1 ? "Final" : "Finais"}
        />
        <StatTile
          icon={<Podium3D />}
          value={stats.podiums}
          label={stats.podiums === 1 ? "Pódio" : "Pódios"}
        />
        <StatTile
          icon={<Ball3D />}
          value={stats.played}
          label={stats.played === 1 ? "Jogo" : "Jogos"}
        />
      </div>

      {recent.length > 0 && (
        <Section title="Últimos jogos" aside="Do mais recente">
          <ol className="card recent-form" aria-label={`Últimos jogos de ${player.name}, do mais recente`}>
            {recent.map((g, i) => (
              <li key={g.matchId}>
                <Link
                  href={`/confronto/${player.id}/${g.opponent.id}`}
                  className="recent-form-item"
                  title={`${g.edition.name} · ${g.label}`}
                  aria-label={`${g.outcome === "V" ? "Vitória" : g.outcome === "D" ? "Derrota" : "Empate"} contra ${g.opponent.name}, ${g.myScore} a ${g.oppScore}`}
                >
                  <span
                    className={`rivalry-form-chip is-${g.outcome} anim-pop`}
                    style={{ "--i": i } as CSSProperties}
                  >
                    {g.outcome}
                  </span>
                  <span className="recent-form-opp">{g.opponent.name}</span>
                  <span className="recent-form-score num">
                    {g.myScore}x{g.oppScore}
                    {g.myPens != null && g.oppPens != null && (
                      <small>
                        {" "}
                        ({g.myPens}–{g.oppPens})
                      </small>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {strength.length > 0 && (
        <Section
          title="Força"
          aside={
            <Link href="/ranking?aba=forca" className="flex items-center gap-0.5">
              Ver ranking
              <ChevronIcon width={16} height={16} />
            </Link>
          }
        >
          <div className="card px-4 pb-3 pt-4">
            <div className="elo-head">
              <span className="num text-outline font-pixel text-[40px] leading-none text-accent">
                {rating}
              </span>
              <dl className="elo-facts">
                <div>
                  <dt>Posição</dt>
                  <dd className="num">{place ? `${place}º de ${settled.length}` : "–"}</dd>
                </div>
                <div>
                  <dt>Últimos {Math.min(FORM_GAMES, strength.length)}</dt>
                  <dd className={`num ${form > 0 ? "text-[#5be06b]" : form < 0 ? "text-[#ff8a80]" : ""}`}>
                    {form > 0 ? "▲ " : form < 0 ? "▼ " : ""}
                    {Math.abs(form)}
                  </dd>
                </div>
                <div>
                  <dt>Auge</dt>
                  <dd className="num">
                    {Math.round(Math.max(ELO_START, ...strength.map((g) => g.rating)))}
                  </dd>
                </div>
              </dl>
            </div>
            <EloChart
              name={player.name}
              start={ELO_START}
              points={strength.map((g) => ({
                id: g.matchId,
                rating: Math.round(g.rating),
                delta: Math.round(g.delta),
                where: `${g.edition.name} · ${g.label}`,
                game: `${g.myScore} x ${g.oppScore} ${nameById.get(g.opponentId) ?? "?"}`,
              }))}
            />
            {place == null && (
              <p className="pb-1 text-center text-[13px] font-bold text-muted">
                Entra no ranking de força com {ELO_MIN_GAMES} jogos.
              </p>
            )}
          </div>
        </Section>
      )}

      {attributes && (
        <Section title="Atributos">
          <div className="card grid grid-cols-1 items-center gap-3 px-3 py-4 sm:px-6">
            <AttributeRadar values={attributes} />
            {/* <dl className="flex flex-col gap-1.5">
              {ATTRIBUTES.map((a) => (
                <div key={a.key} className="flex items-baseline justify-between gap-2" title={a.hint}>
                  <dt className="font-pixel text-[15px]">{a.label}</dt>
                  <dd className="truncate text-[13px] font-bold text-muted">{a.short}</dd>
                </div>
              ))}
            </dl> */}
          </div>
        </Section>
      )}

      {!latest ? (
        <Section title="Campanhas">
          <Empty>Nenhuma campanha registrada.</Empty>
        </Section>
      ) : (
        <>
          <Section title="Última campanha">
            <CampaignRow {...latest} teamById={teamById} />
          </Section>
          <Section
            title="Todas as campanhas"
            aside={plural(allCampaigns.length, "edição", "edições")}
          >
            <div className="flex flex-col gap-3">
              {allCampaigns.map((c) => (
                <CampaignRow key={c.edition.id} {...c} teamById={teamById} />
              ))}
            </div>
          </Section>
        </>
      )}

      {rivals.length > 0 && (
        <Section title="Retrospecto contra cada um" aside="Toque no rival para ver o confronto">
          <div className="card px-5 pb-2 pt-4">
            <table className="w-full text-body">
              <thead className="text-muted">
                <tr>
                  <th className="pb-2 text-left font-normal">Rival</th>
                  <th
                    className="px-1.5 pb-2 text-right font-normal"
                    title="Jogos"
                  >
                    J
                  </th>
                  <th
                    className="px-1.5 pb-2 text-right font-normal"
                    title="Vitórias"
                  >
                    V
                  </th>
                  <th
                    className="px-1.5 pb-2 text-right font-normal"
                    title="Empates"
                  >
                    E
                  </th>
                  <th
                    className="px-1.5 pb-2 text-right font-normal"
                    title="Derrotas"
                  >
                    D
                  </th>
                  <th
                    className="hidden px-1.5 pb-2 text-right font-normal sm:table-cell"
                    title="Gols"
                  >
                    Gols
                  </th>
                  <th
                    className="px-1.5 pb-2 text-right font-normal"
                    title="Aproveitamento"
                  >
                    %
                  </th>
                </tr>
              </thead>
              <tbody>
                {rivals.map((r) => (
                  <tr key={r.opponent.id} className="h-[52px]">
                    <td className="w-full max-w-0">
                      <Link
                        href={`/confronto/${player.id}/${r.opponent.id}`}
                        className="flex flex-col items-start text-name font-semibold leading-tight min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-2"
                      >
                        <span className="max-w-full truncate">{r.opponent.name}</span>
                        {!!titles.get(r.opponent.id) && (
                          <span
                            className="mr-2.5 flex shrink-0 items-center gap-0.5 text-[13px] font-black text-accent"
                            title={plural(titles.get(r.opponent.id)!, "título", "títulos")}
                          >
                            <TrophyIcon width={14} height={14} />
                            {titles.get(r.opponent.id)}
                            <span className="sr-only">
                              {titles.get(r.opponent.id) === 1 ? "título" : "títulos"}
                            </span>
                          </span>
                        )}
                      </Link>
                    </td>
                    <td className="num px-1.5 text-right">{r.played}</td>
                    <td className="num px-1.5 text-right">{r.wins}</td>
                    <td className="num px-1.5 text-right">{r.draws}</td>
                    <td className="num px-1.5 text-right">{r.losses}</td>
                    <td className="num hidden whitespace-nowrap px-1.5 text-right sm:table-cell">
                      {r.gf}–{r.ga}
                    </td>
                    <td className="num px-1.5 text-right text-name font-semibold">
                      {pct(r)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {admin && (
        <Section title="Administração">
          <Disclosure title="Acesso do jogador">
            <AccessLinkPanel
              playerId={player.id}
              playerName={player.name}
              hasAccess={hasAccess}
            />
          </Disclosure>
          {!hasHistory && (
            <ActionForm action={deletePlayerAction} className="mt-2">
              <input type="hidden" name="playerId" value={player.id} />
              <SubmitButton
                className="btn btn-danger"
                confirm={`Excluir ${player.name}?`}
              >
                Excluir jogador
              </SubmitButton>
            </ActionForm>
          )}
        </Section>
      )}
    </>
  );
}
