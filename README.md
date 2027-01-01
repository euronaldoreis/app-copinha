# Copinha dos Lixos

Site para organizar a Copinha dos Lixos (FIFA e Bomba Patch): sorteio dos times, tabela de jogos, placares, histórico das edições e ranking de títulos, finais e participações.

Qualquer pessoa com o link vê tudo. Só quem tem a senha de administrador cria edições e lança placares.

## Rodar no computador

Precisa do Node 22 ou mais novo.

```
npm install
npm run dev
```

Abra http://localhost:3000. O banco local fica em `data/copinha.db` e é criado sozinho.

Para entrar como administrador, clique em **Entrar** e use a senha definida em `ADMIN_PASSWORD` no arquivo `.env.local` (veja `.env.example`).

## Como usar

1. **Nova edição** (botão + em Edições): nome, jogo, formato, participantes e a lista de times do sorteio.
2. **Sortear times**: o site sorteia um time para cada participante e revela um por vez. Também dá para definir ou corrigir o time de alguém à mão. No modo **Um para todos**, sai um time só e a turma inteira joga com ele (vale também depois de citar e banir, na Escolha dos times); se ele não tem no jogo, o organizador sorteia outro para todos.
3. **Gerar tabela e começar**: sorteia os grupos (ou o chaveamento) e cria todos os jogos. Com grupos, o sorteio vira uma cena de estádio: o placar sorteia o nome e o grupo, e o jogador pula para fora de um caminhão de lixo para se juntar ao grupo dele no gramado.
4. **Lançar placares**: toque em "Placar" no jogo. A classificação e o mata-mata se atualizam sozinhos; a edição encerra quando a final é lançada.
5. **Festa do campeão**: ao lançar o último placar, abre a cerimônia de premiação no estádio (3º lugar, vice e campeão no pódio). Qualquer pessoa pode rever pelo botão "Rever a festa" na página da edição.

Formatos disponíveis, escolhidos por edição:

- **Grupos + mata-mata**: 2 ou mais grupos, com 2, 4, 8 ou 16 classificados (usa os melhores terceiros quando a conta não fecha). Os confrontos podem ser dentro do grupo, contra o outro grupo (A com B, C com D) ou mistos; a classificação é sempre por grupo. No misto dá para definir quantos jogos cada um faz contra o outro grupo.
- **Pontos corridos**: todos contra todos, com campeão por pontos ou com final, semifinais ou quartas.
- **Mata-mata**: chaveamento direto; se o número de participantes não for potência de 2, alguns folgam na primeira fase.
- **Registro histórico**: para edições antigas, só participantes, times e colocações, sem jogos.

Na página da edição, o admin pode montar os grupos à mão (antes de gerar a tabela ou depois, refazendo as rodadas) e gerar as rodadas de novo mantendo os grupos. Nos dois casos os placares lançados são apagados. O admin também pode escolher à mão quem joga cada confronto do mata-mata (as vagas que dependem do vencedor de outro jogo não são editáveis); quem muda de confronto perde o placar e os jogos seguintes são refeitos. Também dá para aumentar (ou diminuir) as fases do mata-mata com a copa em andamento (por exemplo, de semifinais para quartas): os jogos dos grupos e seus placares continuam, e o mata-mata é refeito.

Dá para criar a edição só com os jogadores, sem times: desmarque "Cada participante joga com um time" ao criar (ou em "Dados e formato", antes de gerar a tabela). Sem times não há sorteio nem lista de times, e a tabela é gerada direto.

Na página de cada jogador, o admin pode escolher a aparência do avatar em pixel art (pele, cabelo, corte e camisa) ou deixar o automático, sorteado a partir do nome. A lista de jogadores tem um campo de pesquisa por nome (sem diferenciar maiúsculas e acentos).

Fotos dos jogadores: ao criar ou editar um jogador dá para enviar uma foto do aparelho. Ela é recortada em quadrado e reduzida no navegador e fica guardada no banco (por isso funciona na hospedagem). Também continua valendo o link de foto.

Sorteio na TV: em "Sortear na TV" (ou no botão "Tela cheia", ou a tecla F, durante o sorteio) a cena aumenta para ocupar a tela toda, com a tela mantida acesa e o cursor escondido. Esc sai da tela cheia.

Ranking: mostra o pódio dos três primeiros do filtro escolhido (mais títulos, finais, participações, vitórias, gols ou pontuação geral) e, abaixo, a tabela de todos. A pontuação geral soma 3 pontos por vitória e 1 por empate. Há ainda as visões de Times e de Recordes.

Configurações da edição: o botão "Configurações" (só para o admin) na página de uma edição abre a tela com participantes, times do sorteio, grupos e rodadas, fases e confrontos do mata-mata, dados, desfazer tabela e excluir.

Recordes de tempo: em Ranking → Recordes, a categoria Tempo mostra o gol mais rápido, o gol mais tarde, a maior virada e a partida com mais bola rolando. Saem das partidas marcadas ao vivo; a virada precisa do minuto de todos os gols da partida, e o segundo exato só existe para gol marcado na hora e não corrigido.

Partida ao vivo: na página da edição, o organizador toca em Começar e marca cada gol com um toque (`/edicoes/ID/jogos/ID`). O relógio só conta a bola rolando e para no intervalo. O relógio e os gols saem no minuto do placar do jogo (`src/lib/gameTime.ts`): de 0 a 90, com intervalo aos 45, acréscimos e prorrogação de dois tempos de 15, acelerado para caber na duração escolhida. Os jogos são de 5 minutos, com final de 10 e, no FIFA, semifinal de 7. No Bomba Patch esse número é o da partida inteira; no FIFA (EA FC), o de cada tempo, e a partida dura o dobro. Com 5 minutos, um minuto do placar passa em uns 3 segundos no Bomba Patch e em uns 7 no FIFA. É uma estimativa, que conta também as paradas, aprende com as partidas já cronometradas e se acerta quando cada tempo acaba; o organizador pode corrigir o minuto de um gol pelo que o jogo mostrou. Em outro jogo, o minuto é de tempo real. No mata-mata empatado dá para ir à prorrogação, com dois tempos e intervalo, ou aos pênaltis. Quem está com o site aberto e a TV recebem os gols sozinhos em poucos segundos, com vinheta de gol na TV. Ao encerrar, a contagem dos gols vira o placar, e ficam guardados o começo, o término, a duração e o minuto de cada gol, que podem ser corrigidos depois. Também dá para lançar só o placar, sem acompanhar. O que está ao vivo não entra na tabela nem nas estatísticas até encerrar.

Classificação geral: em edições com mais de um grupo, a aba Grupos tem a visualização Geral, com todos os jogadores numa tabela só. Contam apenas os jogos da fase de grupos (pontos, vitórias, saldo e gols).

Saída de jogadores: em Configurações da edição, um ou mais jogadores podem desistir de uma vez. Na fase de grupos, os jogos que faltam viram W.O. (1 a 0 para quem ficou, 0 a 0 entre dois que saíram) e a vaga passa ao próximo. Já classificado, o jogador dá a vaga ao próximo da classificação ou o W.O. ao adversário. Na tabela do grupo, o verde passa para quem ficou com a vaga, com a etiqueta "Vaga de Fulano" e a explicação no rodapé. Dá para desfazer cada saída. Com a edição encerrada, ainda dá para registrar quem desistiu: antes do mata-mata, ou antes dos últimos jogos dos grupos, se eles foram lançados como 1 a 0 para o adversário. Placares e colocações não mudam; esses jogos passam a W.O. e saem das estatísticas.

Lixos Bet (`/lixos-bet`): apostas de brincadeira nos jogos da edição em andamento, em latinhas, sem dinheiro. Cada jogador aposta pelo próprio link de acesso e começa a edição com 100 latinhas; quem fica sem nenhuma cata 10. A cotação sai da previsão do jogo. As apostas fecham 2 minutos depois do placar anterior (10 minutos depois do sorteio, no primeiro jogo), e o organizador pode fechar antes ou reabrir em cada jogo. Também dá para apostar em quem leva a copinha, até o fim da fase de grupos, com a cotação tirada de simulações do resto da edição (`src/lib/titleOdds.ts`). Quando a partida começa (o organizador tocou em Começar), as apostas dela fecham. As apostas ao vivo estão prontas, mas desligadas (`LIVE_BETS` em `src/lib/features.ts`; `true` liga de novo nas telas, nas regras e na TV). Com elas ligadas, dá para apostar quantas vezes quiser no mesmo jogo, além da aposta de antes, cada uma com a cotação da hora, que muda a cada gol e com o relógio (`src/lib/liveBets.ts`): fecha por 20 segundos depois de cada gol e no fim do jogo (aos 80 do placar), reabre na prorrogação, não vale para quem está jogando e a aposta volta se o placar mudar ou o jogo acabar nos 20 segundos seguintes à aposta. O tempo que falta parte da duração combinada e se ajusta com o intervalo e com as partidas já cronometradas. O modo TV mostra a cotação do jogo da vez. Os pagamentos são calculados dos placares: corrigir um placar refaz tudo, e W.O. ou confronto alterado devolve a aposta. Refazer a tabela apaga as apostas da edição. O saldo recomeça a cada edição; em Magnatas, o ranking geral soma o que cada um ganhou ou perdeu em todas.

Escudos dos times: em Admin → Times, toque no escudo de um time para buscar a imagem na [API-Football](https://www.api-football.com) (aparecem as opções, com o país; escolha a certa), colar o link de uma imagem ou tirar o escudo. O botão "Buscar escudos das ligas" preenche de uma vez os times do catálogo (`npm run db:seed:times`) que ainda não têm escudo, com uma consulta por liga; os que ela não achar ficam listados para a busca individual. Precisa da chave do plano grátis da API-Football (100 consultas por dia) em `API_FOOTBALL_KEY`, no `.env.local` e nas variáveis da Vercel. A imagem é baixada uma vez e guardada no banco (o servidor de imagens da API-Football não serve para ser usado direto nas páginas) e servida em `/escudo/<id>`; escudos salvos antes disso, só com o link, são baixados na primeira visita. O escudo aparece no lugar do escudo padrão nos cartões dos jogos, nas tabelas e no ranking; sem escudo (ou se a imagem não vier), continua o escudo com a sigla e a cor do time.

Seleções: o app reconhece o país pelo nome em português (inclusive apelidos, como "EUA", e variações, como "Brasil 2002" e "Brasil Sub-20") e mostra a bandeira no lugar do escudo, sem cadastrar nada. Um escudo cadastrado à mão tem preferência. A lista fica em `scripts/selecoes.json` e as imagens em `public/bandeiras`, geradas por `scripts/gerar-bandeiras.mjs` a partir do [flag-icons](https://github.com/lipis/flag-icons) (licença MIT).

Lixocoins e Loja do Lixão (`/loja`): a moeda do app. Cada ponto em campo vale 10 (vitória 30, empate 10), e o pódio dá bônus (campeão 100, vice 50, terceiro 25); W.O. não conta. As moedas caem quando a edição encerra, valem para todas as edições registradas e não ficam gravadas: saem dos jogos e das colocações (`src/lib/coins.ts`), então corrigir um placar refaz o saldo. O que é gravado são as trocas de latinhas (só o que passou de 100, uma vez por edição encerrada) e as compras. A loja vende molduras e efeitos para a carta do jogador: a moldura comprada aparece também no retrato, em todas as telas, no lugar do anel da categoria, e a cor da categoria passa para o fundo do retrato. O catálogo e os preços ficam em `src/lib/shop.ts`, e a arte de cada item, em `src/app/skins.css` (a chave do item é a classe). Para criar um item, acrescente nos dois; não renomeie nem apague a chave de um item que alguém pode ter comprado.

Atualizações (`/atualizacoes`, com link no fim do Início): o que mudou em cada versão, em novidades, correções e ajustes visuais. A lista fica em `src/lib/changelog.ts`: a cada mudança que os jogadores percebem, acrescente uma linha na versão de cima, ou abra uma nova e acerte o `version` do `package.json` (um teste confere os dois).

Imagens, ícones, fontes, cores e desenhos do app (e como trocar cada um): veja [ASSETS.md](ASSETS.md).

Regras que o site aplica:

- Desempate nos grupos: pontos, vitórias, saldo, gols pró, confronto direto e, por último, a ordem do sorteio.
- Empate no mata-mata exige o placar dos pênaltis. Nas estatísticas, no histórico e no confronto, esse jogo conta como empate; quem venceu a disputa aparece como quem passou.
- Corrigir um placar antigo refaz o mata-mata: se o confronto seguinte mudar, o placar dele é apagado.

## Colocar no ar

A forma mais simples e gratuita é Vercel (site) + Turso (banco).

1. Crie um banco no [Turso](https://turso.tech) e anote a URL (`libsql://...`) e um token de acesso.
2. Suba este projeto para um repositório no GitHub e importe na [Vercel](https://vercel.com).
3. Na Vercel, cadastre as variáveis de ambiente:
   - `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` (ou, se usar a integração do Turso na Vercel, veja o aviso abaixo)
   - `ADMIN_PASSWORD` (a senha de administrador)
   - `AUTH_SECRET` (qualquer texto longo e aleatório)
4. Faça o deploy. As tabelas do banco são criadas automaticamente durante o build.

Sem as variáveis do Turso o site usa um arquivo local, que não persiste na Vercel.

**Atenção com a integração do Turso na Vercel:** ela cria uma *branch* do banco para cada deploy (`dpl-...`) e aponta `TURSO_DATABASE_URL` para ela. Assim, os dados lançados num deploy ficam só naquela branch e o deploy seguinte começa sem eles. Para o site de produção usar sempre o mesmo banco:

1. No Turso, abra o banco principal (o que não é uma branch `dpl-...`) e anote a URL e crie um token de acesso.
2. Na Vercel, em Settings > Environment Variables, cadastre `COPINHA_DATABASE_URL` e `COPINHA_DATABASE_TOKEN` com esses valores, **só no ambiente Production**. Elas têm prioridade sobre as do Turso.
3. Faça um novo deploy. O log do build mostra "Banco atualizado: <endereço>"; confira que é o do banco principal.

Os deploys de teste (Preview) continuam usando branches, o que é bom para testar sem mexer nos dados reais.

## Para desenvolver

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe o site em modo de desenvolvimento |
| `npm test` | Roda os testes das regras do torneio e do banco |
| `npm run lint` | Verifica o código |
| `npm run db:generate` | Gera uma migração depois de mudar `src/db/schema.ts` |
| `npm run db:migrate` | Aplica as migrações no banco |
| `npm run db:copy` | Copia os dados de um banco para outro (veja o topo de `scripts/copy-db.mjs`) |
| `npm run db:seed:times` | Cadastra os times do Brasileirão (A, B e C), das ligas da Inglaterra, Itália, Espanha, Portugal, França, Alemanha, Holanda e Argentina e da MLS (lista em `scripts/times.json`). Só acrescenta os que faltam; com as variáveis do Turso, cadastra no banco da nuvem |

Onde fica cada coisa:

- `src/lib/tournament.ts`: regras puras (tabela, classificação, chaveamento, colocações).
- `src/lib/services.ts`: leitura e escrita no banco.
- `src/lib/stats.ts`: ranking, retrospecto e recordes.
- `src/app`: páginas e ações do servidor (`actions.ts`).
- `src/app/globals.css`: o tema visual de jogo 16 bits (cores, fontes, janelas, placar). Os ícones e os bonecos dos jogadores em pixel art ficam em `src/components/icons.tsx` e `src/components/Avatar.tsx`.
