# 0067 — O arquivo no relato e na descrição, o desconto sem prazo na mensalidade, os prazos no calendário, os papéis, o filtro dos painéis do calendário, a ativação uma só e quem recebe as Novidades

**Data:** 01/12/2026 (os itens 6 e 7, 02/12) · **Patch:** 2.4.12 · **Situação:** aceita · **Revê:** a 0058 (as condições não mudavam o
valor: agora o desconto sem prazo muda a mensalidade que conta), a 0066 (o relato e a descrição recebiam só imagens), a 0049 (o
calendário: os painéis do filtro; os prazos dos chamados entram nele), a 0063 (os painéis pessoais: o administrador continua vendo
os de todos na tela Painéis, mas o calendário dele não mostra os dos outros), a 0050 (o valor por produto: a ativação deixa de ser
de cada produto), a 0052 (o Levar do Simulador põe a ativação inteira na negociação) e a 0026 (as Novidades: nem todo mundo
recebe)

## O pedido

O Luan, 01/12, num documento com cinco prints, *"veja essas melhorias por favor"*:

1. Com o print da Descrição do GLA-67 (o botão Imagem do 2.4.11): *"Em descrição tem q ter a opção de eu colocar um arquivo tbm
   anexado."*
2. Com o print do CIG-42 (Condições especiais: −R$ 160,00/mês, sem prazo; R$ 1.450/mês no alto) e o do cartão no quadro
   (R$ 1.450/mês): *"Quando eu colocar uma condição especial sem prezo como foi, vc tem q alterar na mensalidade tbm, pode colocar
   até uma cor diferente como um amarelo indicando tipo nesse caso 1290 em amarelo ou algum outro formato que vc achar melhor só
   pra indicar que houve um desconto."*
3. *"Eu quero que os prazos de painéis apareçam nos calendários mas n como padrão quero que tenha uma opção 'prazos chamados' ou
   algo do tipo e ai vai aparecer todos os painéis e eu vou ter a opção de selecionar quais eu vou querer que os prazos
   apareçam."*
4. Com o print de Administração › Papéis: *"Aqui ta aparecendo 0 usuários sendo que tem usuários com essas funções."*
5. Com o print do botão Painéis do calendário: *"Aqui ta aparecendo os painéis pessoais e o 'comercial' que já foi excluido."*

E em 02/12, com o print do cartão A negociação no "Por produto" (LineChat R$ 662,50/mês e ativação R$ 0,00; LinePBX R$ 562,50/mês e
ativação R$ 3.000,00):

6. *"aqui a ativação eu n divido entre produtos, é uma ativação para todos os produtos"*; e, perguntado se o Simulador também
   (lá o "Por produto" tinha a ativação de cada produto): *"sim quero apenas uma ativação no simulador"*.

E, mais tarde no mesmo dia:

7. *"quero que o usuário dashboard n receba as notas de atualização, nmão precisa"*

## O que fica decidido

1. **O arquivo no relato e na descrição** (revê a 0066). O botão **Imagem** virou **Anexar**, no mesmo lugar: imagem ou qualquer
   arquivo (PDF, Word, Excel…), até **30 MB** cada (como os anexos dos campos; a imagem do 2.4.11 ia até 10 MB) e até 20 em cada
   texto. O print (ou o arquivo copiado) continua indo com Ctrl+V na caixa. A imagem aparece em miniatura; o arquivo, com o nome e
   o tamanho — o PDF abre no leitor do Gestor, o resto baixa. Na ficha, cada arquivo vai sozinho (um que falha não derruba os
   outros, e o de 30 MB cabe no pedido); no Abrir chamado, eles esperam o Abrir (até 10 e 30 MB juntos; o que passar vai depois,
   na ficha). Vale no relato e na descrição, como a imagem, e no "Sobre a negociação".
2. **O desconto sem prazo muda a mensalidade que conta** (revê a 0058, item 8: *"as condições não mudam o valor"*). A mensalidade
   que conta — no cartão e na soma da coluna do quadro de Vendas, na lista e no relatório do Comercial (o Ganho, o Perdido, as que
   entraram e o valor médio) — é a da negociação **menos o desconto sem prazo** das Condições especiais (`mensalidadeQueConta`).
   - Na tela, a que conta fica **em amarelo, com a cheia riscada ao lado** (a dica diz a conta: "R$ 1.450,00 − R$ 160,00 =
     R$ 1.290,00 por mês"): no cartão do quadro, na lista, no alto da ficha; no cartão A negociação, uma faixa amarela diz quanto
     fica.
   - **A mensalidade guardada continua a cheia**: é dela que o desconto sai. Tirar a condição volta a cheia, e o desconto nunca é
     tirado duas vezes (nem quando a principal do Simulador preenche o card).
   - O **desconto com prazo** não muda o que conta: ele acaba (a mensalidade volta a cheia). O desconto na **ativação** também
     ficou como estava.
3. **Os prazos dos chamados no calendário** (revê a 0049). O botão **Prazos dos chamados**, ao lado de Painéis e Tipos, abre a
   lista dos painéis de Gestão — os da equipe e o pessoal de quem olha; o que não conta prazo aparece com "não conta prazo".
   **Nada marcado é o padrão** (nenhum prazo aparece). O que se marca fica guardado no navegador, de cada pessoa.
   - Entra o **prazo de solução dos chamados em aberto** (o Novo e o Em andamento): o do assunto (2.4.8) ou o escrito no chamado
     (2.4.11), **na hora em que vence**. O vencido fica na hora em que venceu (as esperas do cliente empurram o vencimento, como no
     quadro); o parado esperando o cliente não entra (o prazo dele não anda, e não tem hora para vencer).
   - Na **Semana**, na altura da hora, ao lado dos eventos que se encontram com ele (meia hora); no **Mês**, no quadradinho do dia
     e na lista do dia escolhido; na **Lista**, no dia. Sempre com a ampulheta e a borda tracejada (para não parecer um evento):
     **vermelho** o vencido, **laranja** o perto de vencer, neutro o que está no prazo.
   - O **"Só os meus"** mostra os prazos dos chamados com quem olha; a **busca** acha o código, o título, o cliente e o responsável.
     Clicar abre a ficha do chamado por cima do calendário.
4. **Os papéis com a contagem certa** (um defeito, sem decisão a rever). A causa: a contagem era uma subconsulta dentro do select, e
   ali o Drizzle escreve o `id` sem o nome da tabela — `u.role_id = "id"` comparava o papel de cada usuário com o id do próprio
   usuário, e dava sempre 0. Agora é uma consulta agrupada à parte. A tela mostra quantos **ativos** têm o papel e, à parte, quantos
   **desativados** (eles ainda seguram o papel: o Apagar recusa, como antes).
5. **O filtro dos painéis do calendário** (revê a 0049 e a 0063). A lista é a mesma da janela do evento (2.4.8) e do Trocar
   (2.4.11): **os ativos da equipe e o painel pessoal de quem olha**. O desativado (o "comercial") e o pessoal de outra pessoa só
   aparecem se já estiverem marcados (para dar para desmarcar). E o **evento que está só no pessoal de outra pessoa não entra no
   calendário** de quem administra (nem no "Hoje, fora do escritório"), a não ser que ele esteja no evento. O evento do painel
   desativado continua aparecendo no "todos": é a história da equipe.
6. **A ativação é uma só** (revê a 0050: *"cada produto da negociação com a sua mensalidade e a sua ativação"*). No **Por produto**,
   cada produto tem só a **mensalidade**, e o total vira a da negociação, como antes; a **ativação é um campo só**, embaixo da lista
   dos produtos (*"Ativação · uma só, para todos os produtos"*), o mesmo do **Um valor só**. Ela muda direto, com a mensalidade
   dividida ou não; o produto que sai leva a mensalidade dele e **não mexe na ativação**.
   - Valem o mesmo: a **Nova negociação**, a **ficha**, a janela do **Ganho** (com a mensalidade por produto, ela mostra a de cada
     produto só para ler e deixa mudar a ativação ali mesmo), quem só lê a negociação (a lista dos produtos com a mensalidade, e a
     ativação embaixo) e a planilha do **Exportar** (a coluna Produtos leva a mensalidade de cada um; a ativação fica na coluna
     Ativação).
   - No **Simulador**, igual: o preço **Por produto** tem só a mensalidade de cada produto (e o total); a **Ativação** do cenário
     é o campo de sempre, embaixo, com *"uma só, para todos os produtos"*. O aluguel dos aparelhos continua no produto da linha
     dele; os aparelhos vendidos entram na ativação. O que vai para a negociação (o Levar, a cada salvamento da principal) é a
     ativação do cenário, com os aparelhos vendidos; o **Simular** de uma negociação com a mensalidade por produto começa com a
     mensalidade de cada produto e a ativação dela. No **Excel**, a tabela ao lado tem só a mensalidade de cada produto, e a
     ativação é a célula amarela de sempre. As simulações de antes ficam com a ativação do cenário (que era a soma das de cada
     produto); a de cada produto sai ao serem lidas.
   - O **Trazer do Helena** soma as ativações de cada produto do card de lá numa só (a de cada produto já virava a soma na
     negociação).
   - **As negociações de antes**: a ativação delas já era a soma das de cada produto, e é ela que aparece; a de cada produto fica
     guardada, sem uso (ninguém lê nem grava).
   - **A tela aberta antes de atualizar a página** (o sistema atualizado com alguém com ele aberto): a negociação nova que ela
     abrir com a ativação de cada produto fica com a soma; na ficha, ela não quebra (o servidor manda a ativação de cada produto
     vazia), e mudar ali a ativação de um produto não muda nada — a soma do que ela mandaria apagaria a ativação de verdade.
     Atualizar a página resolve.
7. **Quem recebe as Novidades** (revê a 0026: a nota abria para todo mundo). Cada usuário tem o **Recebe as Novidades**, em
   Administração › Usuários (no Editar e no Novo usuário; ligado por padrão). **Desligado**: a janela das notas de atualização
   não abre no login, o menu Novidades não marca nota por ler, e a pessoa sai do "quem já leu" (e do "4 de 6" da página); a
   página Novidades continua aberta para ela. Na lista dos usuários, ela aparece com **sem novidades** ao lado do papel. A
   migração desliga o usuário do Dashboard: o do papel **Dashboard**, ou o usuário chamado **Dashboard** (sem diferença de
   maiúscula ou de espaço nas pontas); os outros continuam recebendo. Mudar fica na auditoria (o antes e o depois do usuário).

## Por quê

- O relato e a descrição são onde a equipe escreve o caso; a proposta em PDF e a planilha do cliente moram com ele. O botão único
  (o Anexar) é o da anotação: ninguém precisa escolher entre "imagem" e "arquivo".
- O desconto sem prazo não acaba: a receita de todo mês é a com o desconto. Contar a cheia no quadro e no relatório inflaria o que
  o Comercial ganha. A cheia fica guardada porque é a base do desconto (e a do contrato).
- O prazo no calendário é uma informação de outro módulo: por isso começa desligado e é escolhido por painel, como ele pediu. A
  conta é a do quadro, no servidor — o calendário e o quadro nunca dizem horas diferentes para o mesmo chamado.
- Os painéis pessoais existem para cada um organizar o próprio trabalho (0063); o administrador os vê na tela Painéis, "à parte".
  No calendário, o "todos" passa a ser o da lista do filtro, para o que aparece bater com o que dá para escolher.
- A ativação é a instalação da negociação inteira, cobrada uma vez: dividi-la entre os produtos obrigava a inventar uma divisão (o
  print tinha R$ 0,00 no LineChat e os R$ 3.000,00 no LinePBX). A mensalidade continua por produto porque cada produto tem a sua.
- O usuário do dashboard é uma tela aberta, sem ninguém lendo: a janela das Novidades, que é de leitura obrigatória, travava a
  tela depois de cada atualização. A escolha é **de cada usuário**, como o "Receber os avisos dos chamados no WhatsApp" (que
  também mora no Editar usuário), e não do papel: um papel com várias pessoas não perde as Novidades sem querer. Por isso a
  migração só desliga quem já é do Dashboard; o próximo usuário de dashboard nasce ligado (é só desligar no Novo usuário).

## Para quem vem depois

- **Sem migração.** O anexo do texto usa o `ticket_attachments.text_field` da 0037; os nomes do 2.4.11 ficaram (`TEXTOS_COM_IMAGEM`,
  `imagensDosTextos`, a rota `POST /api/atendimento/chamados/:id/textos/:campo/imagens`), agora com qualquer arquivo
  (`anexoDoTextoParaGuardar`, `MAX_BYTES_ANEXO_DO_TEXTO`). Na tela: `ImagensDoTexto.tsx` (`BotaoAnexarNoTexto`, `AnexosNovos`,
  `lerAnexos`, `anexosColados`).
- A mensalidade que conta mora em `packages/shared/src/negociacao.ts` (`descontoSemPrazo`, `mensalidadeQueConta`,
  `mensalidadeNaTela`): o servidor a usa na soma da coluna (`leitura.ts`) e na base do relatório (`vendas.ts`); a prévia, igual; a
  tela, no `MensalidadeNaTela` (`pages/atendimento/comum.tsx`), no cabeçalho da ficha e no cartão A negociação. O `valor` do cartão
  e da ficha continua o guardado (o cheio).
- Os prazos no calendário: as contas em `packages/shared/src/calendario-prazos.ts` (`quandoVenceOPrazo`, `prazosDoCalendario`,
  `filtrarPrazos`, `arrumarNoDiaComPrazos`, `PrazosDoCalendarioSchema`); a rota `GET /api/calendario/prazos?de&ate&paineis=a,b`
  (quem vê o calendário; só os painéis de Gestão que a pessoa vê; até 62 dias; ler não vai para a auditoria); o servidor monta a
  base com o `baseDoPrazoDaLinha` (`contexto.ts`, o mesmo do cartão). As opções do calendário levam o `tipo` e o `contaPrazo` de
  cada painel. Na tela, `pages/calendario/Prazos.tsx` (o botão, a escolha guardada em `gestor:calendario-prazos:<id da pessoa>`,
  o desenho de cada vista); a Semana arruma eventos e prazos juntos (`arrumarLadoALado`, que o `arrumarNoDia` também usa agora).
- O filtro dos painéis: `paineisDoFiltro` e `pessoaisDosOutros` (`calendario.ts`), e o `filtrarEventos` com o `pessoaisDosOutros`
  e o `eu`. O servidor continua mandando tudo o que a pessoa vê (a regra de quem vê não mudou: a do calendário é de tela).
- Testes: `apps/api/test/patch2412.test.ts`, `packages/shared/src/atendimento-2412.test.ts` e os da prévia (`demo-calendario`,
  `demo-atendimento`: a Construtora Horizonte da prévia foi ganha com R$ 90 de desconto sem prazo, e conta R$ 750). Os dois testes
  da prévia que dependiam do dia do mês (o Comercial e a margem das ganhas) quebravam no dia 1º (ainda não há ganha no mês): o da
  margem passou a olhar os últimos 28 dias, e o do Comercial só confere a ativação do mês quando já há ganha nele.
- A ativação uma só: no Abrir, `ativacaoDoPedido` (`packages/shared/src/atendimento.ts`) é a do pedido — a única, ou a soma das
  de cada produto que a tela de antes do 2.4.12 ainda manda (o `ativacoesDosProdutos` ficou no `ChamadoCriarSchema` só para isso,
  com a soma até o máximo); no Alterar, só a única (o `ChamadoAlterarSchema` não tem mais o `ativacoesDosProdutos`: o zod tira).
  O servidor (`chamados.ts`) e a prévia fazem igual. O cartão e a ficha levam o `ativacoesDosProdutos` **sempre vazio**, só para
  a tela de antes não quebrar (ela fazia `Object.keys` nele). Os dois restos (o do Abrir e o vazio do cartão) **podem sair num
  patch depois deste**. O `valorPorProduto` ficou só para a mensalidade (sem o `erroDaSoma`); saíram o `ATIVACAO_E_A_SOMA` e o
  `NOME_ATIVACAO_POR_PRODUTO`. **Sem migração**: a coluna `tickets.product_setup` ficou, sem uso (o comentário da
  coluna diz). O Levar (`valoresParaANegociacao`, no `simulador.ts` das regras, e o `levarParaANegociacao` do servidor) e o Trazer do
  Helena (`valoresDoCard`) gravam só a `setup_cents`. Na tela: `venda.tsx` (o `ValorDaNegociacao` com o `AtivacaoDoValor`, o
  `ValorPorProdutoLido` com a `ativacao` embaixo, o `linhasDoValor` só com a mensalidade e a janela do Ganho), a ficha
  (`ficha/Negociacao.tsx`), a Nova negociação (`Novo.tsx`), o `mover.tsx`, a `Classificacao.tsx` e o `daFicha` do Simulador. A
  proposta em PDF da prévia (`scripts/gerar-proposta-demo.py`) mostra a ativação numa linha só; as três negociações de exemplo que
  tinham a ativação por produto ficaram com a soma (a Padaria Estrela, R$ 1.900; o Bom Preço, R$ 2.900; a Farma Mais, R$ 6.000).
  Testes: o bloco "a ativação é uma só" do `patch2412.test.ts` (a negociação de antes com a `product_setup` guardada e a tela de
  antes), o do `atendimento-2412.test.ts`, e os de `vendas`, `simulador`, `helena` e `demo-atendimento`, refeitos.
- Quem recebe as Novidades: a coluna `users.receives_release_notes` (migração **0038**, com o `UPDATE` do usuário do Dashboard;
  o teste `patch2412` roda esse mesmo `UPDATE` do arquivo da migração); o `recebeNovidades` no `UsuarioCriarSchema` (e no
  Atualizar) e na volta do criar, do editar e da lista (`admin.ts`); no `releaseNotes.ts`, o `pending` e o `unreadCount` olham o
  `recebeNovidades` da pessoa, e o `list` (o "4 de 6") e o `reads` contam só as pessoas ativas que recebem. Na tela,
  `pages/admin/Index.tsx` (o interruptor e a marca "sem novidades"); a prévia, igual (`demo.ts`: `recebemNovidades`, `euRecebo`).
- A ativação uma só no Simulador: o `PrecoDoProduto` ficou só com a mensalidade; o `normalizarPorProduto` e o
  `comPrecoPorProduto` não mexem mais na ativação; o `pagamentoPorProduto` dá a mensalidade e o aluguel de cada produto (a
  venda dos aparelhos fica na `entradaTotal`); o `semOQueSaiu` tira a `ativacao` de cada produto das simulações de antes (o
  servidor lê as guardadas por ele, e o esquema também) — sem migração. O Excel (`simulador-planilha.ts`) e a tela
  (`PrecoPorProduto` e o campo Ativação, sempre, em `Simulacao.tsx`), refeitos; a prévia (`demo-simulador.ts`), igual.
- Em aberto: se o Luan quiser o desconto da ativação também tirado do valor da ativação no relatório, é a mesma ideia
  (`ativacaoAPagar` já faz a conta).
