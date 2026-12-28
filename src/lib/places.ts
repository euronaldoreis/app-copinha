// Locais das copinhas: a lista sai das próprias edições, então um local que
// ninguém mais usa some sozinho das sugestões.
import { foldTeam as fold } from "./teamChoice";

export const PLACE_MAX = 60;

/** Locais já usados, sem repetir, na ordem recebida (da edição mais recente). */
export function knownPlaces(editions: { place: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const { place } of editions)
    if (place && !seen.has(fold(place))) seen.set(fold(place), place);
  return [...seen.values()];
}

/** Sugestões para o que está digitado; com um local já escolhido, mostra os outros. */
export function suggestPlaces(places: string[], text: string): string[] {
  const q = fold(text);
  const others = places.filter((p) => p !== text.trim());
  if (!q || places.includes(text.trim())) return others;
  return others
    .filter((p) => fold(p).includes(q))
    .sort((a, b) => Number(fold(b).startsWith(q)) - Number(fold(a).startsWith(q)));
}

/** É o mesmo local, escrito de outro jeito? */
export const isSamePlace = (a: string, b: string) => fold(a) === fold(b);

/** Usa a grafia que já existe, para "casa do brando" não virar outro local. */
export function samePlace(places: string[], text: string): string {
  return places.find((p) => isSamePlace(p, text)) ?? text;
}
