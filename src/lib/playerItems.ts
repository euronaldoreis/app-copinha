import type { PlayerItem } from "@/components/PlayersList";
import { plural } from "./labels";
import { computeRanking, type AllData } from "./stats";
import { tierOf } from "./tier";

/** Cartas de todos os jogadores, por nome: nível, títulos, tier e um resumo. */
export function playerItems(data: AllData): PlayerItem[] {
  return computeRanking(data)
    .sort((a, b) => a.player.name.localeCompare(b.player.name, "pt-BR"))
    .map((r) => ({
      id: r.player.id,
      name: r.player.name,
      photoUrl: r.player.photoUrl,
      avatar: r.player.avatar,
      titles: r.titles,
      tier: tierOf(r.bestResult, r.titles),
      level: r.participations,
      detail: r.participations
        ? [
            plural(r.participations, "participação", "participações"),
            r.pct != null ? `${r.pct}% de aproveitamento` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : "Ainda não participou",
    }));
}
