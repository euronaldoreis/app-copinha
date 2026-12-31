import type { Metadata } from "next";
import Link from "next/link";
import { BetTabs, type BetTab } from "@/components/BetTabs";
import { CanExchange } from "@/components/CanExchange";
import { CoinRules } from "@/components/CoinRules";
import { LeaderRow, PlayerMedia } from "@/components/Leaderboard";
import { ShopBoard } from "@/components/ShopBoard";
import { Coins, ShopHeader } from "@/components/ShopBrand";
import { CanIcon, TrophyIcon } from "@/components/icons";
import { Empty } from "@/components/ui";
import { getDb } from "@/db";
import { currentPlayerId, isAdmin } from "@/lib/auth";
import { formatCoins } from "@/lib/coins";
import { getAccount, pendingExchanges, richest } from "@/lib/coinServices";
import { getData } from "@/lib/data";
import { dayOf } from "@/lib/duration";
import { formatDate, plural, resultLabel } from "@/lib/labels";
import { findItem, skinOf } from "@/lib/shop";
import { computeRanking } from "@/lib/stats";
import { tierOf } from "@/lib/tier";

export const metadata: Metadata = {
  title: "Loja do Lixão",
  description: "Molduras e efeitos para a carta do jogador, pagos com lixocoins.",
};
export const dynamic = "force-dynamic";

type Account = Awaited<ReturnType<typeof getAccount>>;

/** Uma linha do extrato: o que entrou ou saiu, e quando. */
interface Line {
  key: string;
  date: string;
  icon: "campo" | "latinhas" | "compra";
  title: string;
  sub: string;
  amount: number;
  href?: string;
}

function statement(
  { earned, exchanges, bought }: Account,
  editions: Map<number, { number: number; playedOn: string | null }>,
): Line[] {
  const lines: Line[] = [
    ...earned
      .filter((e) => e.ended && e.coins > 0)
      .map((e) => ({
        key: `c${e.editionId}`,
        date: editions.get(e.editionId)!.playedOn ?? "",
        icon: "campo" as const,
        title: `Copinha #${editions.get(e.editionId)!.number}`,
        sub: [
          plural(e.points, "ponto", "pontos"),
          e.podium ? resultLabel(e.result) : "",
        ]
          .filter(Boolean)
          .join(" · "),
        amount: e.coins,
        href: `/edicoes/${e.editionId}`,
      })),
    ...exchanges.map((x) => ({
      key: `l${x.id}`,
      date: dayOf(x.createdAt),
      icon: "latinhas" as const,
      title: "Latinhas trocadas",
      sub: `Copinha #${editions.get(x.editionId)?.number}`,
      amount: x.coins,
    })),
    ...bought.map((p) => {
      const item = findItem(p.item);
      return {
        key: `p${p.id}`,
        date: dayOf(p.createdAt),
        icon: "compra" as const,
        title: item?.name ?? "Item da loja",
        sub: item?.slot === "efeito" ? "Efeito" : "Moldura",
        amount: -p.price,
      };
    }),
  ];
  // As compras já vêm da mais nova para a mais antiga; no mesmo dia, elas ficam
  // acima do que rendeu a copinha.
  const order = { compra: 0, latinhas: 1, campo: 2 };
  return lines.sort((a, b) => b.date.localeCompare(a.date) || order[a.icon] - order[b.icon]);
}

function StatementRow({ line }: { line: Line }) {
  const body = (
    <>
      <span className={`st-icon is-${line.icon}`} aria-hidden="true">
        {line.icon === "campo" ? (
          <TrophyIcon width={20} height={20} />
        ) : line.icon === "latinhas" ? (
          <CanIcon width={18} height={23} />
        ) : (
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
            <path d="M4.5 8h15l-1.2 12H5.7ZM8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5" />
          </svg>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <b className="block truncate">{line.title}</b>
        <span className="block">
          {[line.sub, formatDate(line.date)].filter(Boolean).join(" · ")}
        </span>
      </span>
      <Coins amount={line.amount} signed />
    </>
  );
  return line.href ? (
    <Link href={line.href} className="st-row">
      {body}
    </Link>
  ) : (
    <div className={`st-row ${line.amount < 0 ? "is-out" : ""}`}>{body}</div>
  );
}

export default async function ShopPage() {
  const [data, admin, myId] = await Promise.all([getData(), isAdmin(), currentPlayerId()]);
  const db = getDb();
  const [account, pending, rich] = await Promise.all([
    myId != null ? getAccount(db, data, myId) : null,
    myId != null ? pendingExchanges(db, data, myId) : [],
    richest(db, data),
  ]);
  const ranking = computeRanking(data);
  const tiers = new Map(ranking.map((r) => [r.player.id, tierOf(r.bestResult, r.titles)]));
  const playerById = new Map(data.players.map((p) => [p.id, p]));
  const me = myId != null ? playerById.get(myId) : undefined;
  // Quem está sem o link vê os itens na carta do mais rico.
  const face = me ?? playerById.get(rich[0]?.playerId ?? -1) ?? data.players[0];
  const model = {
    name: face?.name ?? "Você",
    photoUrl: face?.photoUrl ?? null,
    avatar: face?.avatar ?? null,
    tier: (face && tiers.get(face.id)) ?? ("participou" as const),
  };
  const editions = new Map(data.editions.map((e) => [e.id, e]));
  const lines = account ? statement(account, editions) : [];

  const tabs: BetTab[] = [
    {
      id: "loja",
      label: "Loja",
      content: (
        <div className="shop">
          <ShopBoard
            model={model}
            skin={me ? skinOf(me) : { frame: null, effect: null }}
            owned={account?.bought.map((p) => p.item) ?? []}
            balance={account?.balance ?? null}
          />
        </div>
      ),
    },
  ];
  if (account)
    tabs.push({
      id: "extrato",
      label: "Extrato",
      content: (
        <section>
          <div className="bet-heading">
            <h2>Extrato</h2>
            <CoinRules />
          </div>
          {lines.length > 0 ? (
            <div className="st-list">
              {lines.map((line) => (
                <StatementRow key={line.key} line={line} />
              ))}
            </div>
          ) : (
            <Empty>Suas lixocoins aparecem aqui quando acabar a primeira copinha que você jogar.</Empty>
          )}
        </section>
      ),
    });
  tabs.push({
    id: "ricacos",
    label: "Ricaços",
    content: (
      <section>
        <div className="bet-heading">
          <h2>Quem mais juntou</h2>
          <CoinRules />
        </div>
        {rich.length > 0 ? (
          <div className="lb-list rich-list">
            {rich.map((r, i) => {
              const p = playerById.get(r.playerId)!;
              const spent = r.total - r.balance;
              return (
                <LeaderRow
                  key={p.id}
                  index={i}
                  place={1 + rich.filter((o) => o.total > r.total).length}
                  href={`/jogadores/${p.id}`}
                  me={p.id === myId}
                  media={
                    <PlayerMedia
                      name={p.name}
                      photoUrl={p.photoUrl}
                      avatar={p.avatar}
                      tier={tiers.get(p.id) ?? "participou"}
                    />
                  }
                  name={p.name}
                  sub={spent > 0 ? `Gastou ${formatCoins(spent)}` : "Guardou tudo"}
                  value={<Coins amount={r.total} size={20} />}
                />
              );
            })}
          </div>
        ) : (
          <Empty>As lixocoins aparecem quando acabar a primeira copinha com jogos.</Empty>
        )}
      </section>
    ),
  });

  return (
    <>
      <ShopHeader balance={account?.balance ?? null} coming={account?.coming ?? 0} />
      {!account && (
        <p className="bet-guest">
          {admin ? (
            <>
              Você está como organizador. Para juntar e gastar lixocoins, crie o seu link em{" "}
              <Link href="/jogadores">Lixos</Link>, no seu perfil, em &quot;Acesso do jogador&quot;.
            </>
          ) : (
            "Para juntar e gastar lixocoins, abra o seu link de jogador. Se não tem, peça ao organizador."
          )}
        </p>
      )}
      <CanExchange pending={pending} />
      <BetTabs tabs={tabs} live={false} playing={false} />
    </>
  );
}
