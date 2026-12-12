# 0071 — Os tópicos dos tutoriais, o relatório dos Meus chamados até o 3º nível, os Equipamentos no portal e o painel de Vendas para quem está na lista

**Data:** 10/12/2026 · **Patch:** 2.6 · **Situação:** aceita · **Revê:** a 0069 (o portal do cliente novo: a página do produto
agrupava pelo módulo; o relatório mostrava só o assunto de cima) e a 0050 (o painel de Vendas era só de quem tem o Comercial)

## O pedido

O Luan, 10/12, com o print da lista do LineChat no portal: *"ficou muito junto […] pode pegar até que ser quadrado dessa forma, os
tópicos, só que separados um do outro […] e eu quero também que tenha a opção de eu colocar como se fosse subclassificações"*; e
depois: *"quero que fique separado por produto, que é o que já tem hoje […] e dentro dos produtos tem os tópicos […] no LinePBX tem
a parte de equipamento, que é um tópico, uma parte sobre o Omniboard, que é um tópico, qualquer outra coisa que eu queira colocar
como tópico"*. Das duas formas oferecidas, escolheu **uma lista de tópicos para cada produto** (*"gostei dessa opção"*).

Com o print do relatório dos Meus chamados: *"eu quero que tenha até o terceiro nível dos assuntos […] onde tem ali as colunas do
dia, quando também ela clica no por assunto, liste os chamados que geraram esses números"*.

E: *"as pessoas que não têm perfil comercial, caso elas estejam incluídas para observar um painel que seja de vendas, eu quero que
elas vejam mesmo assim […] se ele tiver integrado em um painel de vendas, ele deve ver e visualizar esse painel"*.

## O que ficou decidido

1. **O tópico é uma lista por produto** (a tabela `portal_topics`, migração `0043`; o Geral também, com o produto nulo): o nome, a
   ordem e a lixeira. O tutorial guarda o tópico (`portal_articles.topic_id`); a notícia não tem. Um nível só.
2. **O tópico só organiza.** Quem vê o tutorial continua sendo o produto e o módulo (o módulo esconde o tutorial de quem não o
   tem; o tópico, não). Por isso o tópico é coisa à parte, e não o módulo.
3. **O nome não repete no mesmo produto**, nem mudando a maiúscula, o acento ou os espaços (`chaveDoNomeDoTopico`, no
   `packages/shared/src/portal-topicos.ts`): 409 com *"Já existe o tópico “Equipamento” no LinePBX."*
4. **Onde se cuida**: no editor do tutorial, o campo Tópico (a lista do produto escolhido, com o incluir ali mesmo); em Base dos
   clientes › Ajustes, o cartão Tópicos dos tutoriais (incluir, renomear, subir e descer, tirar). Quem escreve no portal
   (`portal.write`) mexe. Tirar manda para a lixeira (Administração › Lixeira restaura; com o nome já usado, 409).
5. **A atualização traz os tópicos dos módulos**: cada módulo que tinha tutorial vira um tópico com o mesmo nome, no produto dele,
   com os tutoriais daquele módulo — para o portal não mudar de cara no primeiro dia.
6. **No portal**, os tutoriais ficam por produto (a página Todos) e, dentro, pelos tópicos na ordem da equipe, com os sem tópico no
   fim, em "Outros" (`gruposDosTutoriais`, em `apps/web/src/portal/logica.ts`). **Cada tutorial é um cartão separado**
   (`p-cartoes`), também na busca e nos novos do Início. A busca acha também pelo nome do tópico.
7. **O relatório dos Meus chamados** passa a trazer o assunto como caminho, até o 3º nível (`caminhoDoAssuntoNoPortal`; o mais
   fundo conta no 3º), em árvore (`RamoDoAssuntoNoPortal`: os filhos de cada ramo e o "Sem detalhe" para o que não desce), e a
   lista dos chamados do período (`chamados`: o código, o título, a situação nas palavras do cliente, o dia e a coluna). Cada
   número traz o seu filtro; a janela filtra na tela (`chamadosDoFiltro`, `tituloDoFiltro`).
8. **O painel de Vendas de pessoas escolhidas** aparece para quem está na lista dele, mesmo sem o Comercial (`podeVerPainel`): o
   quadro, a lista e a ficha. O painel aberto a todos continua só do Comercial (senão a equipe inteira veria). O relatório de
   vendas (403: *"O relatório de vendas é de quem tem o Comercial."*) e o Simulador continuam só do Comercial; a tela esconde o
   Relatório do painel e do cartão para quem não o tem.
9. **A página Equipamentos do portal** (o Luan, 10/12, com o print da Minha empresa: *"a parte de equipamento aqui eu quero uma
   página mais bacana […] ela deve ficar no painel superior como os outros e ter uma tela só pra ele"*). Uma seção a mais nos
   ajustes (`equipamentos`, nasce ligada; a equipe com o login do Gestor não vê). Entra no menu entre a Implantação e a Empresa
   **só quando a empresa tem aparelho** (`ResumoDoPortal.equipamentos`). As contas estão em
   `packages/shared/src/portal-equipamentos.ts` (`equipamentosDoPortal`, `filtrarOsModelos`): um cartão por modelo, do que tem
   mais para o que tem menos; o "desde" é a **última entrega** do aparelho para a empresa; a modalidade em palavras do cliente
   (Comodato, Locação, **Comprado**). Os recibos são os das movimentações **para a empresa**, fora os tirados, com a data da
   entrega. A foto (`/portal/equipamentos/modelos/:id/foto`) e o recibo (`/portal/equipamentos/recibos/:id`) respondem 404 para
   o modelo que a empresa não tem e para o recibo de outra empresa. **Nunca saem** o valor, o IP, a anotação, o login nem a
   senha do aparelho: a leitura pede campo a campo.
10. **A barra do celular cabe cinco destinos** (`destinosDaBarra`). Com seis (a implantação andando e os equipamentos), a
    Empresa — só para ler, a menos visitada — vai para o menu da logo; no computador, o menu do alto mostra os seis.
11. **Pedir ajuda no aparelho**: o mesmo Abrir chamado das outras páginas (o WhatsApp do suporte ou o formulário, como os
    ajustes mandam), com o modelo, o MAC ou a série e a unidade já escritos (`assuntoDoAparelho`).

## O que ficou para depois

- Tópico dentro de tópico; tópico nas notícias; escolher a capa do tópico.
- Nos Equipamentos: o cliente pedir a troca ou a devolução por ali (vira um chamado com o aparelho ligado); o histórico de
  cada aparelho (as idas e voltas); os tutoriais ligados ao modelo, em vez da busca pelo nome.
- Quem está na lista do painel de Vendas e tem a permissão de trabalhar nos chamados também trabalha nele (move, anota): se ele
  quiser só ver, é uma regra a mais.
