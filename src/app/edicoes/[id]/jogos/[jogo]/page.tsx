import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LiveMatch } from "@/components/LiveMatch";
import type { MatchSide } from "@/components/TeamShield";
import { Empty } from "@/components/ui";
import { getDb } from "@/db";
import { isAdmin } from "@/lib/auth";
import { getData } from "@/lib/data";
import { sourceLabel } from "@/lib/labels";
import { goalMarks, halfTimes } from "@/lib/gameTime";
import { listGoals } from "@/lib/liveServices";
import { editionView, type EntryView } from "@/lib/services";
import { knockoutRounds, playOrder } from "@/lib/tournament";

type Props = PageProps<"/edicoes/[id]/jogos/[jogo]">;

async function load(props: Props) {
  const { id, jogo } = await props.params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(jogo)) return null;
  const view = editionView(await getData(), Number(id));
  if (!view || view.edition.format === "manual") return null;
  const item = playOrder(view.edition.format, view.matches).find(
    (p) => p.match.id === Number(jogo),
  );
  if (!item) return null;
  const entry = (entryId: number | null) => view.entries.find((e) => e.id === entryId);
  return {
    view,
    item,
    home: entry(item.match.homeEntryId),
    away: entry(item.match.awayEntryId),
  };
}

const two = (n: number) => String(n).padStart(2, "0");

export async function generateMetadata(props: Props): Promise<Metadata> {
  const loaded = await load(props);
  if (!loaded?.home || !loaded.away) return { title: "Partida" };
  const { item, home, away, view } = loaded;
  const m = item.match;
  const score = m.homeScore != null ? `${m.homeScore} x ${m.awayScore}` : "x";
  const title = `${home.player.name} ${score} ${away.player.name}`;
  return {
    title,
    description: `Jogo ${two(item.number)} · ${item.label} · ${view.edition.name}`,
  };
}

export default async function MatchPage(props: Props) {
  const [loaded, admin] = await Promise.all([load(props), isAdmin()]);
  if (!loaded) notFound();
  const { view, item, home, away } = loaded;
  const { edition } = view;
  const m = item.match;
  const rounds = knockoutRounds(view.matches);
  const side = (e: EntryView): MatchSide => ({
    playerId: e.playerId,
    name: e.player.name,
    team: edition.useTeams ? (e.team?.name ?? null) : null,
    photoUrl: e.player.photoUrl,
    avatar: e.player.avatar,
  });
  const data = await getData();
  const scored = home && away ? await listGoals(getDb(), edition.id) : [];
  // eslint-disable-next-line react-hooks/purity -- página montada a cada visita, no servidor
  const goals = goalMarks(scored, data, Date.now()).get(m.id) ?? [];

  return (
    <>
      <header className="mb-4">
        <h1 className="text-[20px] font-black">
          Jogo {two(item.number)} · {item.label}
        </h1>
        <Link href={`/edicoes/${edition.id}`} className="game-back">
          {edition.name}
        </Link>
      </header>
      {home && away ? (
        <>
          <LiveMatch
            match={{
              id: m.id,
              knockout: m.stage !== "grupo",
              startedAt: m.startedAt,
              endedAt: m.endedAt,
              periods: m.periods,
              homeScore: m.homeScore,
              awayScore: m.awayScore,
              homePens: m.homePens,
              awayPens: m.awayPens,
              walkover: m.walkover,
            }}
            home={side(home)}
            away={side(away)}
            goals={goals}
            half={halfTimes(data)(m)}
            admin={admin}
            running={edition.status === "andamento"}
          />
          <p className="mt-7 text-center">
            <Link href={`/confronto/${home.playerId}/${away.playerId}`} className="bet-link">
              Ver retrospecto de {home.player.name} e {away.player.name}
            </Link>
          </p>
        </>
      ) : (
        <Empty>
          Este confronto ainda não está definido:{" "}
          {home?.player.name ?? sourceLabel(m.homeSource, edition.format, rounds)} contra{" "}
          {away?.player.name ?? sourceLabel(m.awaySource, edition.format, rounds)}.
        </Empty>
      )}
    </>
  );
}
