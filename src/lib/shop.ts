// Catálogo da loja. Cada item é uma chave que vira classe no CSS (".fr-neon",
// ".fx-moscas", em globals.css). Trocar o preço só vale para as próximas
// compras; não apague nem renomeie a chave de um item que alguém pode ter.

export type ShopSlot = "moldura" | "efeito";

export interface ShopItem {
  slot: ShopSlot;
  key: string;
  name: string;
  text: string;
  price: number;
}

const frame = (key: string, price: number, name: string, text: string): ShopItem => ({
  slot: "moldura",
  key,
  name,
  text,
  price,
});
const effect = (key: string, price: number, name: string, text: string): ShopItem => ({
  slot: "efeito",
  key,
  name,
  text,
  price,
});

export const SHOP: ShopItem[] = [
  frame("papelao", 40, "Papelão", "Achado na porta do mercado."),
  frame("saco", 60, "Saco de lixo", "Cabe tudo, até o vexame."),
  frame("lata", 80, "Lata amassada", "Prensada com o pé."),
  frame("rede", 120, "Rede do gol", "Onde a bola foi dormir."),
  frame("faixa", 180, "Faixa de obra", "Perigo: craque trabalhando."),
  frame("gramado", 250, "Gramado", "Corte de Arena da Amazônia."),
  frame("neon", 400, "Neon", "Placa de bar às três da manhã."),
  frame("gelo", 600, "Gelo", "Para quem não treme no pênalti."),
  frame("chamas", 800, "Em chamas", "Fase boa a gente mostra."),
  frame("radioativo", 1200, "Lixo radioativo", "Não toque sem luva."),
  frame("holografica", 1800, "Holográfica", "Figurinha rara, muda de cor."),
  frame("rei", 2500, "Rei do lixão", "Ouro, rubi e muito chorume."),
  effect("moscas", 50, "Moscas", "Elas sabem quem você é."),
  effect("fedor", 100, "Fedor", "Futebol de cheiro forte."),
  effect("confete", 200, "Confete", "Todo dia é dia de título."),
  effect("neve", 300, "Neve", "Frio que Manaus nunca viu."),
  effect("latinhas", 500, "Chuva de latinhas", "Lucro caindo do céu."),
  effect("brasas", 700, "Brasas", "Churrasco depois da final."),
  effect("raios", 1000, "Tempestade", "Toró com trovão e tudo."),
  effect("moedas", 1500, "Chuva de lixocoins", "Ostentação reciclável."),
  effect("aura", 2000, "Aura de campeão", "A luz vem de dentro."),
];

export const itemId = (item: Pick<ShopItem, "slot" | "key">) => `${item.slot}:${item.key}`;

export const findItem = (id: unknown): ShopItem | null =>
  SHOP.find((i) => itemId(i) === id) ?? null;

/** O que um jogador usa na carta: chaves de moldura e efeito que ainda existem. */
export interface Skin {
  frame: string | null;
  effect: string | null;
}

/** Só o que está no catálogo: um item que sair dele deixa de aparecer. */
export function skinOf(player: Skin): Skin {
  const known = (slot: ShopSlot, key: string | null) =>
    key && findItem(itemId({ slot, key })) ? key : null;
  return { frame: known("moldura", player.frame), effect: known("efeito", player.effect) };
}
