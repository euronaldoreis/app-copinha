// O que mudou em cada versão do app, da mais nova para a mais antiga. É daqui
// que saem a página /atualizacoes e o número da versão no Início.
//
// A cada mudança que os jogadores percebem, acrescente uma linha na versão de
// cima ou abra uma nova (e acerte o "version" do package.json). Escreva para
// quem joga, não para quem programa.

export type ChangeKind = "novidade" | "correcao" | "visual";

export interface Change {
  kind: ChangeKind;
  title: string;
  text: string;
}

export interface Release {
  version: string;
  /** Dia em que entrou no ar, em Manaus. */
  date: string;
  title: string;
  changes: Change[];
}

const news = (title: string, text: string): Change => ({ kind: "novidade", title, text });
const fix = (title: string, text: string): Change => ({ kind: "correcao", title, text });
const look = (title: string, text: string): Change => ({ kind: "visual", title, text });

export const RELEASES: Release[] = [
  {
    version: "4.8",
    date: "2027-01-01",
    title: "Lixos Bet só antes do jogo",
    changes: [
      news("Apostas ao vivo em pausa", "Por enquanto, as apostas de cada jogo fecham quando a bola rola. Aposte antes do apito."),
    ],
  },
  {
    version: "4.7",
    date: "2026-12-31",
    title: "Campeão com moldura",
    changes: [
      fix("Cor da categoria com moldura", "Quem usava moldura da loja perdia no retrato o dourado de campeão. Agora ele aparece no fundo, atrás do jogador."),
    ],
  },
  {
    version: "4.6",
    date: "2026-12-30",
    title: "Lixocoins",
    changes: [
      news("Lixocoins", "Vitória vale 30, empate 10, e o pódio dá bônus. As copinhas antigas contam: você já começa com saldo."),
      news("Loja do Lixão", "12 molduras e 9 efeitos para a sua carta. Experimente antes de comprar; o que você compra é seu."),
      news("Latinhas viram lixocoins", "Terminou a copinha com mais de 100 latinhas? Troque o lucro na loja ou na Lixos Bet."),
      news("Extrato e Ricaços", "De onde veio e para onde foi cada moeda, e quem mais juntou."),
      look("Seu retrato com moldura", "A moldura que você usa aparece no seu retrato em todo o app, até na TV."),
    ],
  },
  {
    version: "4.5",
    date: "2026-12-30",
    title: "Menu com vida",
    changes: [
      look("Ícones do menu animados", "No toque, a taça brilha, as espadas se batem, a porta da casa se abre e a camisa mostra a 10."),
    ],
  },
  {
    version: "4.4",
    date: "2026-12-30",
    title: "Um time para todos",
    changes: [
      news("Um time para todos", "No sorteio dos times, dá para tirar um time só e a turma inteira joga com ele."),
      news("Minuto do placar", "O relógio e os gols vão de 0 a 90, como no Bomba Patch e no FIFA, com acréscimos e prorrogação."),
      news("Várias apostas no mesmo jogo", "Com a bola rolando, aposte quantas vezes quiser. Cada aposta fica com a cotação da hora."),
      news("Página de atualizações", "Tudo o que mudou no app, versão por versão."),
      fix("Tempo de jogo no FIFA", "Os minutos do FIFA valem para cada tempo. A cotação ao vivo contava a partida pela metade."),
      fix("Duração da edição", "Logo depois de gerar a tabela, o cabeçalho mostrava um tempo negativo."),
      look("Suas apostas no card", "O resultado em que você apostou ao vivo ganha um contorno dourado, com o total e quanto volta."),
    ],
  },
  {
    version: "4.3",
    date: "2026-12-30",
    title: "Apostas com a bola rolando",
    changes: [
      news("Apostas ao vivo", "A cotação muda com o placar e o relógio. Se sair gol logo depois da aposta, as latinhas voltam."),
      news("Cotação ao vivo na TV", "A faixa da Lixos Bet acompanha o jogo da vez."),
      fix("Pênaltis contam como empate", "No histórico e no confronto, o jogo decidido nos pênaltis aparecia como vitória ou derrota."),
    ],
  },
  {
    version: "4.2",
    date: "2026-12-29",
    title: "Quem saiu e quem entrou",
    changes: [
      news("Classificação geral", "Todos os jogadores da edição numa tabela só, com os pontos da fase de grupos."),
      news("Recordes de tempo", "Gol mais rápido, gol mais tarde, maior virada e partida mais longa."),
      news("Saída de vários jogadores", "Dá para registrar de uma vez todos os que desistiram."),
      news("Títulos e últimos jogos no confronto", "O retrospecto mostra quantas copinhas cada um ganhou e os 5 últimos jogos dos dois."),
      fix("Desistência na fase de grupos", "Com a edição encerrada, não dava para registrar quem faltou aos últimos jogos do grupo."),
      look("Vaga de quem desistiu", "A tabela do grupo mostra quem saiu e quem ficou com a vaga."),
      look("Ícone de estádio", "O local da edição trocou o alfinete de mapa por um estádio."),
    ],
  },
  {
    version: "4.1",
    date: "2026-12-28",
    title: "Partida ao vivo",
    changes: [
      news("Gol a gol", "O organizador marca cada gol com um toque, e o placar chega para todos em segundos."),
      news("Página da partida", "Começo, término, intervalo, prorrogação e o minuto de cada gol."),
      news("Gol na TV", "Cada gol ganha uma vinheta na TV da edição."),
    ],
  },
  {
    version: "4.0",
    date: "2026-12-27",
    title: "Lixos Bet",
    changes: [
      news("Apostas em latinhas", "Cada jogador começa a copinha com 100 latinhas para apostar nos jogos. Sem dinheiro."),
      news("Magnatas", "O ranking de quem mais ganhou, na copinha e em todas elas."),
      news("Aposta no campeão", "Do favorito à zebra, uma aposta por copinha."),
      news("Cotação na TV", "O jogo da vez aparece com a cotação de cada lado."),
    ],
  },
  {
    version: "3.2",
    date: "2026-12-27",
    title: "Sorteio de figurinhas",
    changes: [
      news("Pacote de figurinhas", "O time sorteado sai de um pacote que treme, rasga e vira na hora."),
      news("Abertura de confronto na TV", "Antes de cada jogo do mata-mata, os dois jogadores se enfrentam na tela."),
      news("TV pelo celular", "O organizador troca a tela da TV sem sair do lugar, e sorteia os grupos quando quiser."),
      news("Bandeiras das seleções", "Os países aparecem com a bandeira no escudo."),
      news("Início, fim e duração", "Cada copinha guarda a que horas começou, a que horas acabou e quanto durou."),
      news("Local da copinha", "Onde cada edição aconteceu."),
      look("Sorteio dos grupos", "Câmera, luzes e cores refeitas no estádio em 3D."),
      look("Cabeçalho da edição", "Mais baixo, com a bola correndo até a taça conforme os jogos acabam."),
      look("Cards das edições", "Mais compactos, para caber mais copinhas na tela."),
    ],
  },
  {
    version: "3.1",
    date: "2026-12-26",
    title: "Imprevistos da copinha",
    changes: [
      news("Saída de jogador", "Quem desiste no meio leva W.O. nos jogos que faltam, e a vaga passa adiante."),
      news("Outro time no meio da copinha", "O time não tem no jogo? O organizador sorteia outro para aquele jogador."),
      news("Banidos de volta à urna", "Quem entra depois pode sortear também entre os times banidos."),
      news("Jogos por jogador", "Toque num rosto para ver só as partidas dele."),
      news("Chave na TV", "O mata-mata aparece em chave na TV da edição."),
      news("Times da América Latina", "Clubes de Chile, Paraguai, Uruguai, Venezuela, Bolívia, Colômbia, Peru, Equador e México."),
      look("Carimbo Desistiu", "Quem saiu da competição fica carimbado e esmaecido."),
    ],
  },
  {
    version: "3.0",
    date: "2026-12-22",
    title: "Força e previsão",
    changes: [
      news("Força dos jogadores", "Um número que sobe e desce a cada resultado, contando todas as copinhas."),
      news("Chance de vitória", "Cada jogo mostra a chance de cada lado e avisa quando deu zebra."),
      news("Como é a previsão", "O botão com um “i” explica a conta daquele jogo."),
      news("Mata-mata em chave", "O caminho até a final, no estilo dos apps de futebol."),
    ],
  },
  {
    version: "2.6",
    date: "2026-11-29",
    title: "Confronto direto e TV",
    changes: [
      news("Confronto direto", "O retrospecto entre dois jogadores em todas as edições."),
      news("Trocar e compartilhar", "Escolha os dois jogadores pelas cartas e mande o confronto no grupo com uma imagem."),
      news("TV da edição", "Jogo da vez no gramado, fila e classificação, com vinheta no fim de cada jogo."),
      news("Últimos jogos no perfil", "Os 5 jogos mais recentes de cada jogador."),
      look("Resumo do perfil", "O texto corrido virou selos e quadros."),
    ],
  },
  {
    version: "2.5",
    date: "2026-11-23",
    title: "Sorteio com suspense",
    changes: [
      news("Contagem regressiva", "3, 2, 1 na TV antes do primeiro time."),
      news("Escolha fora da vez", "O organizador cita e bane times por qualquer jogador."),
      news("Novo sorteio entre os banidos", "Para quem caiu com um time que não tem no jogo."),
    ],
  },
  {
    version: "2.4",
    date: "2026-11-22",
    title: "Escudos e gente nova",
    changes: [
      news("Escolha dos times", "Cada jogador cita dois times e bane um. O que sobra vai para o sorteio, com tudo na TV."),
      news("Escudos dos times", "Mais de 250 times cadastrados, com o escudo de verdade."),
      news("Boas-vindas ao lixão", "Quem abre o link de jogador é recebido com a própria carta."),
      news("QR code do jogador", "Aponte a câmera e entre, sem digitar nada."),
      news("Entrar no meio da copinha", "Dá para incluir alguém com a edição andando, com time sorteado na hora."),
      news("Trocar o time", "Só o time muda: jogos e placares continuam."),
      news("Disputa de 3º lugar", "Pode ser criada ou tirada sem apagar nenhum placar."),
      fix("Escudos que não carregavam", "As imagens passaram a ficar guardadas no próprio app."),
      look("Rosto nos confrontos", "Os jogos mostram o cartão de cada jogador, com o time embaixo."),
      look("Moldura em todo lugar", "A cor da categoria acompanha o retrato no app inteiro."),
      look("Um jogo de cada grupo", "A lista de jogos alterna os grupos em cada rodada."),
    ],
  },
  {
    version: "2.3",
    date: "2026-11-20",
    title: "Festa do título em 3D",
    changes: [
      news("Festa no estádio", "O caminhão traz os três primeiros, e o campeão levanta a taça em 3D."),
      news("Som de estádio", "Torcida, buzina e rojões no sorteio e na festa."),
      news("Números do jogador", "Toque num jogador do ranking para ver tudo dele numa janela."),
      news("Recordes com link próprio", "Cada recorde tem a sua página e a sua imagem para mandar no grupo."),
      news("Classificação completa no celular", "Vitórias, empates, derrotas e gols, com um toque."),
      fix("Pular a abertura", "O botão Pular não funcionava enquanto o caminhão chegava."),
      fix("Lista de times", "As sugestões apareciam atrás dos cards."),
      look("Imprensa na entrada", "Repórter, cinegrafistas e fotógrafos esperam os jogadores."),
    ],
  },
  {
    version: "2.2",
    date: "2026-11-19",
    title: "Sorteio em 3D",
    changes: [
      news("Sorteio dos grupos em 3D", "Num estádio inspirado na Arena da Amazônia."),
      news("Repescagem", "Parte das vagas do mata-mata pode sair em jogos extras."),
      fix("Data no iPhone", "O campo de data passava da borda do card."),
      look("Grupos em card branco", "A classificação voltou a ser uma tabela, mais fácil de ler."),
      look("Sorteio mais leve", "Menos torcedores na entrada, para não travar no celular."),
    ],
  },
  {
    version: "2.1",
    date: "2026-11-18",
    title: "Recordes e perfil",
    changes: [
      news("Mural de recordes", "Lendas e vexames da Copinha: freguesia, sequências, goleadas e muito mais."),
      news("Edite o seu visual", "Cada jogador muda a própria foto ou o boneco pelo link de acesso."),
      news("Gerenciar times", "Renomear, juntar repetidos e apagar os que ninguém usa."),
      fix("Filtros no iPhone", "Os botões do ranking ficavam pintados pela metade."),
      look("Ranking redesenhado", "Três abas, critérios com ícone e cara de placar."),
      look("Imagem do link", "A prévia no WhatsApp ganhou o visual novo."),
    ],
  },
  {
    version: "2.0",
    date: "2026-11-17",
    title: "Novo visual",
    changes: [
      look("Estilo de jogo de cartas", "Azul royal, botões dourados com relevo e jogadores em cartas com moldura."),
      look("Menu animado", "O botão aceso desliza até a aba escolhida."),
      look("Cards das edições", "Campeão e vice em destaque, e o progresso de quem está em andamento."),
      fix("Entrada mais segura", "Depois de 5 senhas erradas, o login espera 15 minutos."),
    ],
  },
  {
    version: "1.1",
    date: "2026-11-15",
    title: "Cara de app",
    changes: [
      news("Atributos do jogador", "Seis números num hexágono, tirados do histórico."),
      news("Botão de voltar", "Em todas as telas de dentro, como nos apps do celular."),
      fix("Acentos nos títulos", "INÍCIO, EDIÇÕES e CAMPEÃO apareciam sem acento."),
    ],
  },
  {
    version: "1.0",
    date: "2026-11-14",
    title: "A Copinha ganha um app",
    changes: [
      news("Edições, sorteio e tabela", "Do sorteio dos times até a final, com placares e classificação."),
      news("Ranking e histórico", "Títulos, finais e participações de cada jogador."),
      news("Premiação", "O pódio com caminhão de lixo, sons e imagem para compartilhar."),
      news("App no celular", "Dá para instalar e abrir direto da tela inicial."),
      news("Abertura", "No clima dos jogos de futebol de 16 bits."),
    ],
  },
];

export const LATEST = RELEASES[0];

export const KIND_LABELS: Record<ChangeKind, { one: string; many: string }> = {
  novidade: { one: "novidade", many: "novidades" },
  correcao: { one: "correção", many: "correções" },
  visual: { one: "ajuste visual", many: "ajustes visuais" },
};

export const KINDS = Object.keys(KIND_LABELS) as ChangeKind[];

/** "4 novidades, 2 correções e 1 ajuste visual" */
export function releaseSummary(release: Release): string {
  const parts = KINDS.map((kind) => {
    const n = release.changes.filter((c) => c.kind === kind).length;
    return n ? `${n} ${n === 1 ? KIND_LABELS[kind].one : KIND_LABELS[kind].many}` : "";
  }).filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : (parts[0] ?? "");
}
