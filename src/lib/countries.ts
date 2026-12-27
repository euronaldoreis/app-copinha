// Seleções: reconhece o país pelo nome do time, para mostrar a bandeira no
// lugar do escudo. A lista fica em scripts/selecoes.json e as imagens, geradas
// por scripts/gerar-bandeiras.mjs, em public/bandeiras.
//
// Mônaco e Granada ficam de fora: aqui, esses nomes são os clubes.
import list from "../../scripts/selecoes.json";

export interface Country {
  /** Código da bandeira ("br", "gb-eng"). */
  code: string;
  name: string;
  /** Outros nomes que as pessoas usam ("EUA", "Países Baixos"). */
  aliases?: string[];
  /** Cor de fundo da seleção, tirada da bandeira ou do uniforme. */
  color: string;
}

export const COUNTRIES = list as Country[];

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim();

const byName = new Map(
  COUNTRIES.flatMap((c) => [c.name, ...(c.aliases ?? [])].map((n) => [fold(n), c] as const)),
);

/**
 * País de uma seleção, ou null se for clube. Aceita "Seleção da França" e as
 * variações "Brasil 2002", "Brasil Sub-20", "Brasil Olímpico" e "Brasil
 * Feminino"; "Brasil de Pelotas" continua sendo clube.
 */
export function countryOf(team: string): Country | null {
  const key = fold(team);
  const base = key
    .replace(/^selecao (d[aeo]s? )?/, "")
    .replace(/ \(?(sub ?\d\d|\d\d|\d{4}|olimpic[ao]|feminin[ao])\)?$/, "");
  return byName.get(key) ?? byName.get(base) ?? null;
}

/** Caminho do escudo com a bandeira (undefined se não for seleção). */
export function flagPath(team: string | null): string | undefined {
  const country = team ? countryOf(team) : null;
  return country ? `/bandeiras/${country.code}.svg` : undefined;
}
