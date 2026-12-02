# 0050 — O painel de Vendas (o Comercial)

**Contexto.** Depois do Calendário, com o 2.0.1 ainda sem subir, o Luan pediu: *"quero fazer um painel
para o comercial tbm usar, já temos um no helena, vc pode dar uma olhada no painel comercial para se
basear e montar algo legal, veja tbm a parte de relatório pq é importante termos algo parecido tbm para
o comercial"*. No Helena (o LineChat), o painel **Ingline - Comercial** é do tipo **Vendas** (os outros
são de Gestão). Uma primeira versão, com tudo o que o Helena tem, foi montada; antes de seguir, em
17/10, ele pediu: *"antes de vc fazer quero que me pergunte as funcionalidades… algo parecido que
fizemos com o painel de chamados do suporte, pq eu n quero nada muito complexo"*. Nas perguntas, ele
marcou: **o valor**, **o Ganho e o Perdido** (o perdido pede o motivo), **a empresa sem cadastro**, **a
meta do mês** e, no relatório, **os números do período** e **o funil**; as etapas, **as do Helena**.
Ficaram de fora a previsão de fechamento e, no relatório, os vendedores, os motivos de perda, o tempo
em cada etapa, os meses e as maiores em aberto. Na prévia dessa versão, ainda em 17/10: *"copie as
mesmas etapas que estão no linechat e o relatório tbm n gostei muito n. e n precisa ser um botão para
ele, ele vai ser um painel como o do suporte"* — e, sobre o relatório, *"quero que vc faça um só pra
ele, mas esse que vc fez n ficou legal n, dê uma melhorada"*. Como o 2.0.1 não subiu, o painel entrou
nele (a regra do patch que ainda não subiu).

**Decisão.**

- **O tipo do painel.** Como no Helena, o painel é de **Gestão** (os chamados: prazos, níveis,
  problema) ou de **Vendas** (as negociações). O tipo é escolhido ao criar (Painéis › Ajustes ›
  Painéis › Novo painel: **Chamados (Gestão)** ou **Negociações (Vendas)**) e **não muda depois**: os
  dados de um e de outro são diferentes. O painel de Vendas é o painel dos chamados com o que é de
  venda — o quadro, a lista, a ficha, as anotações e o histórico, os avisos, os observadores, quem vê,
  o Esperar o cliente, o Agendar e as ligações são os mesmos. Não tem prazo, níveis, prioridade,
  problema, pai e filhos, operadora nem o tempo gasto.
- **As etapas.** Vêm **Lead → Qualificação → Proposta enviada → Negociação → Ganho / Perdido**
  (até o print das colunas do Comercial do Helena, quando os nomes passam a ser os de lá). As finais
  são duas, **Ganho** e **Perdido**: o painel de Vendas tem uma de cada (o nome muda, a etapa não sai),
  nenhuma etapa Resolvido e nenhum nível. Dá para incluir etapas no funil, como em qualquer painel.
  **No 2.0.3** (decisão 0054), o **Trazer do Helena** põe no painel as etapas do Helena, na ordem de lá
  (StandBy, Lead Novo… Cliente na base), com o Ganho e o Perdido no fim.
- **A negociação.** O que está sendo negociado (o título); a **empresa** — um cliente do cadastro ou
  uma que ainda não é (o nome escrito à mão; quando ela entra no cadastro, o **Virou cliente?** da
  ficha liga os dois); o contato e o WhatsApp; o **valor** — a **mensalidade** e a **ativação** (em R$);
  o **Sobre a negociação**; os produtos; quem cuida (o responsável); as etiquetas. A **Proposta
  enviada** pede o valor (a mensalidade; a regra da etapa, que muda nos Ajustes como as outras).
- **Os campos do Comercial.** O painel de Vendas nasce com os campos do painel Ingline - Comercial do
  Helena (17/10, no print do Luan: *"vc n colocou esses campos personalizados aqui, só n precisa colocar o
  do área de atuação"*): **CNPJ** (texto curto), **Contatos principais** (texto longo: na ficha, fica junto
  do Sobre a negociação; **saiu no 2.3**, decisão 0057: *"já tem essa parte de contatos na lateral, ent n precisa
  dessa"*), **Origem de lead** (lista: Indicação, Site, Instagram, Google, WhatsApp, Evento,
  Prospecção ativa e Cliente da base) e **Indicação** (texto curto: quem indicou). A **Área de atuação**
  ficou de fora. São campos do painel como os outros (`CAMPOS_DO_PAINEL_DE_VENDAS`, no `@gestor/shared`):
  a equipe muda o nome, as opções e a ordem, desativa e inclui em Ajustes › Campos; na nova negociação,
  aparecem em "Do painel Comercial", e na ficha, em Detalhes. O robô e o n8n preenchem pelo nome do
  campo e da opção, como nos chamados.
- **A mensalidade e a ativação.** Na prévia, em 17/10, nos comentários: *"aqui tem q ter mensalidade e
  ativação"* — e, perguntado qual das duas conta, *"a ativação n muda nada nos relatórios, ela só vai ter
  registro, mas n muda nada"*. O valor da negociação tem duas partes:
  - a **Mensalidade** (o que o cliente paga por mês) é **a que conta**: a soma das colunas do quadro, o
    Em negociação, o Ganho no mês e a meta do cartão do painel, os números e os ganhos mês a mês do
    relatório e o Ganho. Na tela, vem com o **/mês** (*"R$ 980/mês"*);
  - a **Ativação** (paga uma vez, no começo) fica **à parte**: aparece na ficha, na janela do Ganho, no
    histórico e no Exportar, e não entra em nenhuma soma da mensalidade (o quadro, a meta, o Ganho, o
    ticket médio, os ganhos mês a mês). O cartão mostra só a mensalidade. Em 19/10 ela ganhou as contas
    dela no relatório (nos comentários da prévia: *"quero que gere um kpi desse para ganho de ativações
    bem simples como os que tem hoje"* e *"quero que vc gere pra mim um gráfico desse mas sobre apenas
    ativação"*; avisado de que isso mudava o "só registro" de 17/10, *"faça o que falei"*): o número
    **Ativação** e **As ativações mês a mês** (veja O relatório).

  **Não há venda só de ativação** (19/10, nos comentários: *"n temos caso de ter só venda, no caso
  ativação"*): o valor que as etapas pedem (a Proposta enviada, a Negociação e o Ganho, nas regras de
  fábrica) é a **mensalidade** — a regra se chama **Mensalidade** nos Ajustes, e a ativação sozinha não
  basta (*"Para ir para Proposta enviada, falta preencher: Mensalidade."*). Enquanto a negociação está no
  começo, as duas podem ficar em branco. Na janela do **Ganho**, as duas (a **Mensalidade fechada** e a
  **Ativação**); na nova negociação e na ficha, uma embaixo da outra. O histórico diz qual mudou (*"mudou Mensalidade para "R$ 1.250,00""*, *"mudou Ativação
  para "R$ 1.900,00""*), e o Exportar tem as colunas **Mensalidade (R$)** e **Ativação (R$)**. No banco, a
  ativação é `tickets.setup_cents` (e `tickets.product_setup`, por produto).
- **O valor por produto.** Na prévia, em 17/10, nos comentários: *"eu quero que tenha como dividir o
  valor por produtos e no final tenha o total"*. O Valor da negociação (na ficha e na nova negociação)
  tem **Um valor só** (a mensalidade e a ativação de sempre) ou **Por produto**: cada produto da
  negociação com a sua mensalidade e a sua ativação e, no fim, os dois **Totais**, que viram a mensalidade
  e a ativação da negociação — o total das mensalidades é o que vai para o quadro, o relatório, a meta e
  o Ganho. Os produtos entram e saem ali mesmo (**Incluir produto**, o ×); o produto que sai leva os
  valores dele junto. Com a divisão, a mensalidade e a ativação não mudam direto (o servidor recusa:
  muda-se produto a produto, ou volta-se para **Um valor só**, e os totais ficam como os valores únicos).
  O produto sem valor escrito fica de fora da soma. Só o valor de cada produto, sem quantidade. Na ficha,
  a linha Produtos da Classificação some enquanto o valor está por produto (os produtos ficam no Valor). A
  janela do **Ganho** mostra cada produto e os totais, só para ler (o valor fechado, por produto, muda-se
  na ficha). O histórico diz os dois — *"Mensalidade por produto: LinePBX R$ 980,00 · VoiceNet R$
  270,00"* e a Mensalidade —, e no **Exportar** a coluna Produtos leva os valores de cada um (*"LinePBX
  (R$ 980,00/mês, ativação R$ 1.500,00), VoiceNet (R$ 270,00/mês, ativação R$ 400,00)"*). A conta
  (`valorPorProduto`, no `@gestor/shared`) é a mesma no servidor e na prévia, para as duas partes.
- **Ganho e Perdido.** Na ficha, **Ganhou** e **Perdeu** (ou arrastar para a coluna no quadro, ou o
  Mover) abrem a janela: no Ganho, a mensalidade fechada e a ativação (se mudaram, as da negociação
  mudam junto e ficam no histórico) e o dia em que fechou; no Perdido, **o motivo** (sempre: um da lista do painel, e o
  **Outro** pede para escrever) e o dia. O dia é hoje ou um que já passou (quem lança uma venda antiga
  marca o dia em que ela acabou de verdade). O motivo muda depois, na ficha. **Reabrir** volta a
  negociação para a etapa em que ela estava. O histórico e a auditoria falam de venda: *"criou a
  negociação em Lead"*, *"marcou como ganho (R$ 1.250,00/mês), estava em Negociação"*, *"marcou como
  perdido: Preço (estava em Proposta enviada)"*.
- **Os Ajustes do painel.** Os **motivos de perda** (vêm Preço, Fechou com a concorrência, Sem retorno
  do cliente, Adiou a decisão, Sem orçamento, Não atende o que precisa e Outro; precisa de pelo menos
  um) e a **meta do mês** (em R$, de mensalidades; vazia, sem meta).
- **A tela dos painéis.** O cartão do painel de Vendas mostra **Em negociação** (a soma das
  mensalidades das abertas, e quantas), o **Ganho no mês** (e quantas ganhas e perdidas), **Sem dono**, **Minhas** e a
  **barra da meta** do mês. O botão **Relatório** fica ao lado de Configurar.
- **O quadro e a lista.** Cada coluna soma as mensalidades das negociações dela; a de maior mensalidade
  vem primeiro (a sem mensalidade, no fim). O cartão mostra a empresa, o contato, a mensalidade e quem
  cuida; o Ganho e o Perdido, com o dia. Na lista, a **Mensalidade** fica no lugar da prioridade e do
  prazo, a ordem é por ela e **Ganhas e perdidas** fica no lugar de Resolvidos e Fechados. O
  **Exportar** leva a mensalidade, a ativação, o resultado e o motivo da perda.
- **O relatório, só do Comercial.** No painel, ao lado de Quadro e Lista: **Relatório** (e o botão
  Relatório no cartão do painel). O conteúdo é o que o Luan escolheu (os números do período e o funil);
  a forma, depois do "dê uma melhorada", é a dos relatórios do Suporte:
  - **O período em números**, em mensalidades. O **ganho** (quanto e quantas), a **ativação** (19/10: a
    soma das ativações das ganhas no período e quantas tinham ativação, com a seta como o ganho; clicar
    abre a janela com a ativação de cada uma), as **novas** (quantas
    entraram e quanto somam em propostas), o **perdido** (quanto e quantas, pelo dia em que acabaram), a **conversão** (das
    que acabaram, quantas foram ganhas) e o **ticket médio** — cada um com a **seta** do que mudou em
    relação ao período anterior (verde quando melhorou: mais ganho, mais novas, mais conversão; o perdido
    e o ticket, sem cor). O período anterior: o mês inteiro com o mês anterior inteiro, o pedaço de um mês
    (do dia 1 até hoje) com o mesmo pedaço do mês anterior, e o resto com o período de mesmo tamanho logo
    antes. A **meta do mês** (numa barra) e as frases de **destaque** também entraram nessa volta e saíram
    na prévia (17/10, nos comentários: *"n quero isso de meta"*, *"n quero esses destaques"*). A meta
    continua no cartão do painel, na tela dos painéis.
  - **Os ganhos mês a mês** (17/10, nos comentários: *"eu quero um relatório que compare meus ganhos mes
    a mes, algo parecido com o que tem hoje no helena"*). Uma coluna por mês, os 12 meses que terminam
    no mês do fim do período, com o valor em cima e, embaixo, quanto mudou em relação ao mês anterior
    (verde quando subiu, laranja quando caiu). O mês que ainda não acabou (o de hoje, ou o período que
    termina no meio do mês) conta até o fim do período e é comparado com o mesmo pedaço do mês anterior
    (marcado com \*). Do lado, o total dos 12 meses. No celular, os 6 últimos. Clicar num mês mostra as
    negociações ganhas nele. O relatório de vendas do Helena não foi visto (o navegador desta conversa não
    abre o LineChat): o desenho segue o dos relatórios do Suporte.
  - **As ativações mês a mês** (19/10, *"um gráfico desse mas sobre apenas ativação"*). Embaixo dos ganhos,
    o mesmo gráfico (os mesmos 12 meses, o mesmo mês pela metade, o total do lado), em verde, só com a
    ativação das negociações ganhas em cada mês, pelo mesmo dia do ganho; as ganhas sem ativação não
    entram. Clicar num mês mostra as negociações com a ativação de cada uma.
  - **O funil.** Das que entraram no período, quantas chegaram a cada etapa (a etapa mais adiante por
    onde passaram; a ganha chegou ao fim), com a porcentagem das que entraram, quantas se perderam em cada
    uma (a etapa em que estavam ao perder) e quantas foram ganhas. As barras, alinhadas à esquerda.
  - **Clicar mostra as negociações por trás** (a regra dos gráficos do sistema): o ganho, a ativação, as
    novas, o perdido, cada mês, cada etapa do funil e as perdidas de cada etapa abrem a janela com as
    negociações — o código (abre a negociação), a empresa, quem cuida, o valor e como está (a etapa, o
    Ganho ou o Perdido, com o motivo). O valor é a mensalidade; na janela da ativação (o número e os
    meses dela), a ativação de cada uma, e a soma também.
  - O período: **Este mês**, **Mês passado**, **Este trimestre**, **Últimos 90 dias**, **Este ano** ou
    dois dias; fica no endereço (dá para mandar o link). A negociação que veio de outro painel conta de
    quando entrou neste.
- **Onde fica.** Em **Suporte › Painéis**, como os outros painéis (o Suporte, o Desenvolvimento): a
  tela dos painéis, o quadro, a lista, o Meu dia. A primeira versão tinha um item **Vendas** no menu; o
  Luan não quis (*"não precisa ser um botão para ele, ele vai ser um painel como o do suporte"*). Dentro
  do painel de Vendas, o botão do alto é **Nova negociação**. O item do menu se chamava **Chamados**; com
  o Comercial ali dentro, virou **Painéis** (17/10, nos comentários: *"isso aqui n é chamados, é
  paineis"* — a revisão da decisão 0048). No 2.0.2 (20/10), **Painéis** saiu do Suporte e virou um item
  próprio no menu, e o atalho do grupo Comercial passou a se chamar **Painel do Comercial** (decisão 0048,
  revista).
- **O grupo Comercial no menu (19/10).** O Luan pediu *"uma aba lateral só para o comercial… onde vai ter
  um acesso direto ao painel do comercial e aos relatórios do comercial… isso tbm tem q ter um nível de
  permissão"*. Avisado de que mudava o *"não precisa ser um botão"* de 17/10, respondeu *"pode fazer"*.
  O menu ganhou o grupo **Comercial**, abaixo do Suporte, com **Negociações** (abre direto o quadro do
  painel de Vendas) e **Relatórios** (o relatório dele). O Comercial continua sendo um painel: ele segue
  em Painéis, e o grupo é o atalho. Na tela de um painel de Vendas (o quadro, a lista, o relatório, a
  nova negociação e a ficha de uma negociação), o menu marca o Comercial, e não Painéis. Com mais de um
  painel de Vendas, o atalho abre o último aberto neste navegador (o **Trocar**, no alto do quadro, leva
  aos outros). Sem nenhum, a tela diz como criar um.
- **A troca de painel.** A negociação só passa para **outro painel de Vendas** (e entra numa etapa do
  funil: o Ganho e o Perdido se marcam na janela deles); o chamado só para **outro de Gestão**. Entre os
  dois, abre-se o outro lá: da negociação ganha, o chamado da implantação no Suporte; do chamado em que
  o cliente pediu um orçamento, a negociação no Comercial.
- **Sem pai, filhos e ligações.** A primeira versão deixava a negociação ter pai e filhos (era o caminho
  para o Suporte); na prévia, em 17/10, nos comentários: *"n precisa de pais e filhas aqui"*. A versão
  seguinte deixou só as **Ligações** (relacionado, duplicado de, repete, com o desenho), e, ainda em
  17/10: *"isso mesmo, n precisa ligações"*. Agora a negociação fica sozinha no painel de Vendas: a ficha
  não tem a parte de filhos e ligações, e o Mais não tem Ligar, Criar um filho nem Definir o pai. O
  servidor (e a prévia) recusa a negociação com pai, a negociação como pai de um chamado, o problema no
  painel de Vendas, a negociação como incidente de um problema e a ligação com uma negociação, dos dois
  lados (`NEGOCIACAO_SEM_LIGACAO` e `negociacaoNaoSeLiga`, no `@gestor/shared`). Ao escolher outro
  chamado (o pai, o problema, a ligação), a lista não mostra as negociações, e o desenho das ligações de
  um chamado não as mostra. O código escrito num texto (*"o orçamento está na COM-2"*) continua virando
  link, na negociação e no chamado: citar não é ligar.
- **Permissões.** O Comercial tem a dele (19/10): **Ver o Comercial** (`sales.read`) — o grupo Comercial
  do menu, os painéis de Vendas (as negociações) e os relatórios de vendas. **Sem ela, o painel de Vendas
  não existe para a pessoa**, nem o "Todos que veem", nem para quem cuida dos chamados: some da tela dos
  painéis, do Meu dia, da busca, do calendário, dos avisos e das citações (e o endereço dá 404, como o
  painel de escolhidos). Só com ela, sem **Ver os chamados**, o Comercial funciona (as portas do módulo
  abrem para uma ou outra), e os painéis de Gestão e a cópia dos tickets do LineChat não aparecem.
  Trabalhar (criar, mover, ganhar, perder) continua `tickets.work`; os painéis e os ajustes,
  `tickets.manage`. Uma permissão só (e não uma para ver e outra para mexer), porque para mexer nas
  negociações já vale a de trabalhar nos chamados. O **papel Comercial** (novo, do sistema) vem com ver
  os clientes, ver os chamados, trabalhar e ver o Comercial; o Administrador ganha a permissão; o
  Operador, o Técnico e o Leitor, não. A migração `0019_comercial` dá a permissão ao Administrador e cria
  o papel (se já houver um papel com esse nome, ele fica como está).
- **O banco.** A migração `0018_vendas`: o tipo do painel (`ticket_panels.kind`, `gestao` ou `vendas`),
  o resultado da etapa final (`ticket_stages.outcome`, `ganho` ou `perdido`), e na negociação o valor em
  centavos — a mensalidade (`tickets.value_cents`, `bigint`: o valor vai até R$ 100 milhões, que não cabe
  num `integer`) e a ativação (`tickets.setup_cents`, `bigint`) —, as duas por produto
  (`tickets.product_values` e `tickets.product_setup`, `{id do produto: centavos}`), a empresa que ainda não é
  cliente (`tickets.prospect`) e o motivo da perda (`tickets.lost_reason`). O fim (`closed_at`) é o dia em que a negociação acabou (num dia que já
  passou, ao meio-dia de Brasília). As contas do relatório moram no `@gestor/shared` (`vendas.ts`): o
  servidor e a prévia contam igual.
- **A prévia.** O painel **Comercial (COM)**, da Camila e do Diego, com 32 negociações de exemplo (as
  ganhas e as perdidas do último ano, uma ou mais por mês para os ganhos mês a mês, três delas no começo
  do mês passado para a comparação do Este mês, e o funil de agora) e a meta de R$ 4 mil por mês (as
  mensalidades, de R$ 180 a R$ 3 mil). Três têm o valor por produto (a Padaria Estrela, a Rede Farma Mais
  e as filiais do Bom Preço, com a ativação de cada produto), a maioria das ganhas tem a ativação de um
  valor só (de R$ 350 a R$ 3.200, para As ativações mês a mês), e a
  da Padaria Estrela tem a proposta em PDF anexada, que abre sem baixar (decisão 0051). A Camila e o Diego
  têm o papel Comercial; a Marina (Operador) e o Paulo (Leitor) não veem o Comercial. Algumas têm os campos do
  Comercial preenchidos (a origem, quem indicou, os contatos principais).

**Alternativas consideradas.**

- **Um painel de Gestão comum, com as etapas do comercial.** Era o mais simples (não precisava de nada
  novo), mas sem o valor e sem o Ganho e o Perdido não dá para saber quanto se vendeu nem bater a meta —
  e foi isso que o Luan marcou.
- **O relatório inteiro do Helena** (os vendedores, os motivos de perda, o tempo em cada etapa, os meses
  contra a meta, as maiores em aberto) e a **previsão de fechamento**: foram montados na primeira versão e
  saíram quando o Luan escolheu (*"nada muito complexo"*). Voltam, se a equipe pedir, como um patch.
- **Um item Vendas no menu** (a primeira versão): saiu, o Comercial é um painel como os outros.
- **Ganho e Perdido como uma marca do cartão** (e não como etapas): no Helena é assim, mas como etapas
  eles aparecem no quadro (as colunas somam o ganho e a perda), seguem as regras de etapa que o Gestor
  já tem (o que falta para entrar, o aviso, o arrastar) e o Reabrir funciona igual ao dos chamados.

## Revisto no 2.0.3 (21/10/2026): o cartão, o título opcional e a negociação nova

No documento de 21/10 (o "pacote de melhorias"), com o 2.0.2 no ar:

- **O cartão da negociação** mostra a **empresa grande e em negrito**, e embaixo dela, numa linha só, o
  título (*"essa descrição tem q ficar bem sucinta abaixo do nome do cliente que tem q ta em negrito e
  maior"*). O título que é o próprio nome da empresa não se repete. Só no painel de Vendas: no chamado, o
  título é o problema e continua em cima.
- **O título é opcional** (*"isso tem q ser opcional, se eu n colocar nada vai ser o nome do cliente"*): na
  Nova negociação e na ficha, vazio, ela fica com o nome da empresa (o cliente ou a que ainda não é); escrito,
  pede 3 letras, como antes. O título que era o nome da empresa **acompanha a empresa** quando ela muda (o
  nome corrigido, o Virou cliente). Sem título e sem empresa, não abre. O formato aceita o vazio e quem decide
  é o servidor, que sabe o tipo do painel (`tituloQueFica`, `mensagemDoTitulo`); os chamados continuam pedindo
  o título.
- **A negociação nova nasce em "Ainda não é cliente"** (*"o padrão aqui tem q ser que ainda n é cliente pq a
  maioria dos casos vão ser assim"*).
- **A Indicação** virou uma lista que se inclui ali mesmo (a revisão de 2.0.3 da 0047): o campo de fábrica do
  painel de Vendas nasce assim, e o de cada painel de hoje foi convertido pela migração `0023`.
- As **etiquetas** do Comercial são só dele (a mesma revisão da 0047): na prévia, quente, concorrência,
  retornar e indicação.
- **O Trazer do Helena** (a decisão 0054, no mesmo 2.0.3): o painel de vendas do Helena vem para o painel de
  Vendas com o histórico, as etapas de lá e a mensalidade igual ao Valor atribuído. As etiquetas dos cards
  entram nas do painel que recebe, e a Indicação do Helena cai na lista da Indicação, que ganha as opções
  que não tinha.

## Revisto no 2.1 (23/10/2026): a ordem à mão no quadro e as colunas iguais

No documento de 23/10 (os pedidos com os prints do quadro do Comercial):

- **A ordem à mão** (*"quero poder trocar a ordem aqui, pra cima ou pra baixo da mesma forma que mudo de fase
  arrastando"*). Nas etapas abertas do painel de Vendas (a entrada e o andamento), arrastar o cartão dentro da
  coluna muda o lugar dele — uma linha mostra onde ele cai —, e o arrasto para outra etapa cai onde a linha
  mostra. No **Mover** do cartão (o celular e o teclado não arrastam), **Subir** e **Descer**. O lugar fica
  guardado na negociação (`tickets.board_position`, a migração `0025_ordem_no_quadro`) e vale para todo mundo.
  A cada arrasto, a etapa inteira é numerada (1, 2, 3…) na ordem que o quadro mostra (`ordemDepoisDeArrastar`),
  com as linhas da etapa presas até o fim (dois arrastos ao mesmo tempo vão um depois do outro).
- **A que chega na etapa aparece no alto.** Mudar de etapa apaga o lugar: o mover, o Ganho e o Perdido, a
  reabertura, a troca de painel, a etapa que sai do painel e o Trazer do Helena que muda a etapa. A negociação
  chega no alto da etapa nova, pela regra de sempre (a de maior mensalidade, depois a mais antiga), antes das
  arrumadas (`compararNoQuadroDeVendas`). Sem ninguém arrumar, o quadro fica como era. O mover leva o lugar
  quando foi arrastado para ele (`depoisDe`); se a de cima saiu da etapa enquanto a pessoa arrastava, ela chega
  no alto, e o mover não é recusado por isso.
- **Só onde faz sentido.** No Suporte (e nos outros painéis de Gestão), o quadro continua pondo o mais urgente
  primeiro: o prazo manda. No Ganho e no Perdido, o mais recente. O servidor recusa a ordem à mão fora das
  etapas abertas do painel de Vendas (400, `ordemAMao`).
- **É arrumação, não mudança na negociação.** Não mexe na última atividade nem no histórico dela; vai para a
  auditoria (*"Pôs COM-12 em 2º lugar em Proposta enviada (a ordem do quadro)"*), só quando o lugar muda. Se a
  negociação de cima saiu da etapa, o servidor diz que o quadro mudou (409), e a tela relê. A rota:
  `POST /api/atendimento/chamados/:id/posicao` (`{ depoisDe }`, nulo é o alto), de quem trabalha nos chamados.
- **As colunas da mesma largura** (*"as colunas aqui estão com a largura desigual"*). A coluna com um texto
  comprido numa linha só (o título cortado com "…", o nome da etapa) alargava até o máximo, e as outras ficavam
  no mínimo. Agora todas têm a mesma largura, em todos os painéis; o nome comprido da etapa quebra em duas linhas.

**Escolhas que fiz.** A ordem à mão é só do painel de Vendas: no Suporte, arrumar à mão esconderia o que vence
primeiro (dá para estender a um painel de Gestão, se quiser). A negociação que chega numa etapa fica no alto (é a
novidade da coluna), e não no fim.

## Revisto no 2.1.2 (26/10/2026): o valor nunca é arredondado

O Luan, olhando o Comercial: *"to vendo que ele arredonda os valores, n quero isso"*.

- **Um jeito só de escrever reais no Comercial: o `reaisInteiros`** (R$ 12.480; com centavos quando há, R$
  2.739,80). O `reaisCurto` (R$ 12 mil, R$ 1,2 mi, R$ 2.740) saiu do `@gestor/shared`. Passaram para o valor
  exato: o Em negociação, o Ganho no mês e a Meta do mês do cartão do painel (a tela dos painéis); o Novas (em
  propostas), as diferenças e o Ticket médio do relatório; o rótulo de cada mês do gráfico do relatório e da
  prévia do Trazer do Helena; e os rótulos do mês a mês do Simulador (o eixo do gráfico continua curto: é
  régua, não valor).
- **O rótulo do mês cabe na coluna** (`ValorDaColuna`): no celular, "R$" numa linha e o número na outra; do
  `sm` para cima, numa linha só.
- **A média e a diferença** são em centavos com fração: arredonda-se só o centavo (`Math.round`), nunca o real.

## Revisto no 2.1.3 (27/10/2026): a ordem à mão também no painel de Gestão sem prazo

O Luan, no painel pessoal dele (um painel de Gestão trazido do Helena, sem prazo): *"eu quero tbm poder alterar a
ordem dos cards dentro da etapa, hj ele ficam ordenados fixos"*. É a extensão que a escolha do 2.1 deixava em aberto.

- **Onde vale** (`painelComOrdemAMao`, `ordemAMao`): no painel de Vendas e no painel de Gestão que **não conta
  prazo** — o prazo desligado, ou o painel sem o campo prioridade (`painelContaPrazo`) —, sempre nas etapas abertas
  (a entrada e o andamento). No painel que conta prazo (o Suporte), o quadro continua pondo o mais urgente primeiro:
  ali, arrumar à mão esconderia o que vence. No Resolvido e no Fechado, o mais recente, como antes.
- **O mesmo jeito do Comercial**: arrastar dentro da coluna (a linha mostra onde cai), o arrasto para outra etapa
  cai onde a linha mostra, **Subir** e **Descer** no Mover, o lugar em `tickets.board_position` (sem migração: a
  coluna já existia), a auditoria só quando o lugar muda.
- **O que chega na etapa aparece no alto**, pela regra de sempre do painel sem prazo: a prioridade (a sem
  prioridade no fim), depois o mais antigo (`compararNoQuadroDeGestao`; é a mesma ordem do `compararUrgencia`
  quando ninguém tem prazo — o quadro de antes, sem ninguém arrumar, não muda). O servidor, a prévia e a tela
  escolhem a ordem da coluna pela mesma função (`compararNoQuadro(painel)`).
- **O painel que passa a contar prazo** volta ao mais urgente primeiro; o lugar fica guardado e volta a valer se o
  prazo for desligado de novo.

**Escolha que fiz.** O Suporte (e todo painel que conta prazo) ficou de fora, pelo motivo do 2.1. Se o Luan quiser a
ordem à mão também lá, é trocar o `painelComOrdemAMao`.

## Revisto no 2.4 (03/11/2026): as colunas do quadro com uma largura só, mais larga, em todos os painéis

O Luan: *"o lance de alargar os cards vc colocou como padrão para todos os paineis, achei mais finos os cards do comercial"* e,
depois, *"no caso eu quero q todos sejam mais largos, deixe como padrão isso em todos os paineis de agora e os que forem ser
criados no futuro"*. A coluna do 2.1.3 ia de 272 a 340 px conforme sobrava tela: o painel com muitas etapas (o Comercial)
ficava sempre nos 272, e os outros alargavam. Agora a coluna tem **320 px fixos em todo painel** (de Gestão, de Vendas, o da
Implantação e os que forem criados — a largura é da tela, não do painel); o quadro com mais colunas rola para o lado.

## Revisto no 2.4.11 (25/11/2026): o lucro ao lado da soma da coluna

O Luan, com o print do alto da coluna: *"não só o valor dos contratos mais tbm o valor do meu lucro, vc tem que pegar o valor
das simulações nesse caso e somar, e colocar do lado do valor dos contratos"*. Cada coluna do quadro mostra, do lado da soma
das mensalidades, o **lucro**: a sobra por mês da simulação principal de cada negociação dela (a sem simulação fica de fora, e
a coluna diz quantas entraram). Ver a **0066** (seção 9).

## Revisto no 2.4.12 (02/12/2026): a ativação é uma só, também no "Por produto"

O Luan, com o print do cartão A negociação no "Por produto" (o LineChat com a ativação R$ 0,00 e o LinePBX com R$ 3.000,00):
*"aqui a ativação eu n divido entre produtos, é uma ativação para todos os produtos"*. No **Por produto**, cada produto fica só
com a **mensalidade** (o total é a da negociação, como antes); a **ativação é um campo só**, embaixo dos produtos, e muda direto
(o servidor não recusa mais). O produto que sai leva a mensalidade dele e não mexe na ativação. A janela do **Ganho** deixa mudar
a ativação também com a mensalidade por produto, e o **Exportar** leva só a mensalidade de cada produto na coluna Produtos. As
negociações de antes ficam com a ativação delas (a soma das de cada produto); a de cada produto (`tickets.product_setup`) fica
guardada, sem uso. Ver a **0067** (item 6).
