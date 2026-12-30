# 0069 — O portal do cliente novo: a cara do site, os Meus chamados, o Abrir chamado, a Implantação com o formulário da curadoria, a Minha empresa, os avisos (com e-mail e WhatsApp) e o Uso

**Data:** 07/12/2026 · **Patch:** 2.5 · **Situação:** aceita · **Revê:** a 0040 (o portal do cliente: só tinha os tutoriais, e o
"Isso resolveu?" não guardava nada), a 0044 (a equipe no portal: continua vendo só os tutoriais), a 0047 (os chamados: a origem
"portal", o aviso "Cliente no portal" e a conversa com o cliente na ficha) e a 0057 (a implantação: os campos da Curadoria que o
cliente preenche)

## O pedido

O Luan, 04/12: *"quero dar uma melhorada tbm no portal do cliente, veja o que podemos fazer tenha ideias de funcionalidades e me
mande para eu aprovar ou não antes de vc fazaer de fato, de coisas que podemos colocar lá, e quero que seja bonito, pegue nosso
site da ingline se precisar de alguma insperação visual"*.

Foram dez ideias, num documento para ele marcar. Em 07/12 ele respondeu (*"pronto, pode seguir já respondi"*):

| # | Ideia | Resposta |
|---|-------|----------|
| 1 | Cara nova, puxando do site | Aprovado |
| 2 | Meus chamados | Aprovado |
| 3 | Abrir chamado pelo portal | Aprovado |
| 4 | Acompanhar a implantação | Aprovado, com o formulário e os comentários (abaixo) |
| 5 | Minha empresa | Aprovado |
| 6 | Trilhas | Não |
| 7 | Avisos no topo | Aprovado, com e-mail e WhatsApp (abaixo) |
| 8 | Novidades | Depois |
| 9 | Agenda | Não |
| 10 | Guardar o "Isso resolveu?" e as buscas sem resultado | Aprovado |

Na ideia 4: *"Não, sim pode fazer, agora sobre isso tbm quero uma opção que o cliente vai preencher algumas informações necessárias
para a curadoria como ramais usuários do callcenter, estrutura da ura, e a gnt tem vai poder preencher para ele, e vai ter uma
parte de comentários tbm, e isso já deve refletir no campo de curadoria do processo de implando"*.

Na ideia 7: *"esse avisos tem q ter a opção de alem desses avisos ai pode enviar notificação por email e por whatsapp tbm"*.

## O que fica decidido

1. **A cara do portal** (`apps/web/src/portal/tema.css`). Do site da Ingline: a tinta azul-marinho, o degradê azul → violeta da
   marca, o fundo lavanda bem claro, os botões em pílula, os títulos em **Nunito 800** e o corpo em **Inter**, com tema escuro.
   - Entra por uma classe (`portal-tema`) na página inteira **enquanto o portal está aberto**: ela só troca as variáveis de cor e
     de letra, e as peças de sempre (botão, campo, janela, aviso do canto) pegam a cara nova sozinhas. **O Gestor não muda.** As
     duas famílias de letra do sistema viraram variáveis (`--fonte-titulo`, `--fonte-corpo`) para isso.
   - **Um lugar ousado só**: a faixa azul-marinho do Início (a saudação, a busca e a pétala do símbolo). O resto é quieto: lista é
     lista (linhas numa superfície só, e não um cartão por item), número só onde é informação, numeração só onde há sequência (os
     passos do tutorial e as fases da implantação).
   - **Celular primeiro**: o menu fica numa barra embaixo, com até cinco destinos (Início, Tutoriais, Chamados, Implantação,
     Empresa); o alvo do dedo tem 44 px; o foco do teclado aparece; quem pede menos movimento não vê animação.
2. **O que o portal mostra, além dos tutoriais, liga e desliga** em Base dos clientes › Ajustes (`ajustes.mostrar`): os Meus
   chamados, o Abrir chamado, a Implantação e a Minha empresa. Desligado, some do menu do cliente e **o servidor recusa o pedido**.
   A equipe, que entra com o login do Gestor, continua vendo só os tutoriais (os chamados, a implantação e a empresa são de um
   cliente).
3. **Meus chamados.** Os chamados da empresa nos painéis escolhidos nos ajustes (`paineisDosChamados`; o Suporte, enquanto ninguém
   mudar) — os que ela abriu pelo portal e os que a equipe abriu.
   - O cliente vê **a situação em palavras dele** — Recebido, Em atendimento, Aguardando você, Resolvido, Encerrado
     (`situacaoNoPortal`) —, nunca o nome da etapa.
   - O cliente vê o código, o título, a situação, as datas, os produtos e **as mensagens do portal**. **Nunca** as anotações, a
     descrição, a solução, a causa nem os anexos: o portal só lê a tabela `ticket_portal_comments`. O relato aparece só no chamado
     que ele mesmo abriu pelo portal (são as palavras dele) — e a ficha avisa a equipe disso.
   - O chamado de outro cliente **não existe** para ele (404): o servidor confere `ticket.clientId` em todo pedido.
4. **Abrir chamado pelo portal.** Uma frase, os detalhes, o produto, o WhatsApp para retorno e até três prints (5 MB cada). O
   chamado nasce na entrada do primeiro painel dos ajustes, com a origem **portal**, o cliente e a pessoa como contato. O que o
   painel pede "para abrir" não vale aqui (como no robô): o pedido do cliente não se perde por falta de um campo.
5. **A conversa com o cliente.** O que o cliente escreve pelo portal fica em `ticket_portal_comments` (não vira anotação), entra
   no histórico e **tira a marca "aguardando o cliente"**. A equipe responde **pela ficha** (a seção Portal do cliente, com o
   Responder): o cliente lê com o primeiro nome de quem respondeu. Quem escreveu apaga a sua mensagem; a do cliente, só quem cuida
   dos chamados (fica marcada, e a auditoria guarda o texto).
6. **O aviso da equipe.** O cliente abriu um chamado, escreveu ou preencheu o formulário: aviso **"Cliente no portal"** (evento
   `portal` nos Avisos e WhatsApp; no sininho, na aba Citações). Vai para o responsável e os observadores; **sem responsável, para
   os supervisores do painel** — sem supervisores ninguém é avisado, e a tela dos ajustes do portal diz isso.
7. **A Implantação.** O cliente com um card no painel da implantação vê **as fases** (as etapas do painel; o Stand By, antes da
   entrada, não é uma fase), **o formulário** e **a conversa** (que saiu no 2.6.4: é o grupo do WhatsApp; ver a 0077).
   - O formulário são os campos do painel marcados **"O cliente preenche no portal"** (Painéis › Ajustes › Campos; só na
     Implantação e nos tipos que o portal sabe mostrar: texto, texto longo, número, data, sim ou não e as listas).
   - **O que o cliente salva é o próprio campo do card** (`custom_fields`, pelo `alterar` de sempre): aparece na Curadoria da
     ficha, com o nome dele no histórico, e a equipe continua podendo preencher pela ficha. Só o que mudou vai para o servidor; o
     campo que não está marcado (ou é de outro painel) é recusado.
   - Concluída, a implantação sai do menu e do Início; continua abrindo pela Minha empresa, só para ler.
   - **No servidor nenhum campo vem marcado**: é a equipe que marca os que o cliente sabe responder.
8. **Minha empresa.** O cadastro, só para ler: os produtos e módulos ativos, os números (os de um link cancelado não aparecem), os
   aparelhos e os contatos.
9. **Os avisos do portal** (Base dos clientes › Avisos). A faixa no alto do portal: o título, o texto, o tom (informação, atenção,
   manutenção, resolvido), para quem (todos, quem tem certos produtos, só alguns clientes) e até quando. Cada pessoa fecha o que
   já leu, no aparelho dela.
   - **E-mail e WhatsApp**: saem **uma vez, ao publicar**, em segundo plano, para os contatos ativos de cada cliente do público (a
     aba Contatos) e para os logins do portal que são um e-mail — um por destinatário, sem repetir. O resultado fica na linha do
     aviso (quantos foram e quem não recebeu). Corrigir não manda de novo. Sem o canal pronto, o aviso com ele marcado nem é
     publicado. O cliente interno, o arquivado e o sem produto ativo não recebem.
   - **O e-mail** é uma conta SMTP (Base dos clientes › Ajustes, só quem administra): a senha vai para o cofre e nunca volta. O
     WhatsApp sai pelo número do cliente já configurado em Painéis › Ajustes › Avisos e WhatsApp. (Desde o 2.6.6, pelo número oficial e
     pelo modelo escolhidos no próprio aviso, com o link da página dele no portal: a 0081.)
10. **O Uso** (Base dos clientes › Uso). O "Isso resolveu?" de cada tutorial fica guardado (uma resposta por pessoa: a última) e a
    busca que a pessoa envia também. A tela mostra quem entrou, os tutoriais que não resolvem e o que os clientes procuram e não
    acham. **A equipe dentro do portal não conta** em nada disso. Do "não" e da busca sem resultado o cliente abre um chamado já
    com o assunto.

## O que mudou em 08/12 (antes de subir)

Na prévia, o Luan pediu três mudanças, e depois outras em comentários na própria prévia:

1. *"por enquanto n quero que tenha a opção de abrir chamados pelo portal, na verdade quero mas quando clicar em abrir chamado vai
   ser direcionado para nosso whatsapp"*. O `mostrar.abrirChamado` passou a ser **o formulário** do Abrir chamado e **nasce
   desligado**. Desligado, todo botão Abrir chamado do portal abre o WhatsApp do suporte (o dos Ajustes do portal) com a mensagem
   pronta: quem é, a empresa e, quando a página sabe, o assunto (o tutorial que não resolveu, a busca sem resultado, o cadastro).
   Onde o cartão já tinha o "Falar no WhatsApp" ao lado, fica um botão só. Ligado nos Ajustes, volta o formulário de antes (o
   servidor só aceita o pedido com ele ligado). Sem o WhatsApp do suporte e sem o formulário, o botão não aparece (os Ajustes
   avisam). O exemplo da prévia em que a Maria abriu um chamado pelo portal é de quando o formulário estava ligado.
2. *"quero tbm que em meus chamados o cliente possa ter acesso a um pequeno relatórios de chamados como o que temos interno mas n
   precis ter todas as informações coloque apenas as princiapais como chamados por nada que é o que aparecee logo acima, chamados
   por assunto, por tipo de chamado"*. Os Meus chamados ganharam a aba **Relatório**: os chamados da empresa **no tempo** (o
   gráfico do alto da Visão interna: por dia nos 30 dias, por semana nos 3 meses, por mês nos 12 meses), **por assunto** (o de
   cima da árvore: "Ramal", e não "Ramal › Configuração › Identidade") e **por tipo de chamado**. O "não classificado" vai por
   último. As contas em `relatorioDosChamadosNoPortal` (servidor e prévia). Entendi o "por nada" como o gráfico do alto da Visão.
3. *"ao inves da parte de em destaque quero que tenha uma especie de feed de noticias que a gnt vai publicando como atualizções,
   alguma noticia ou matéria"*. A **notícia** é o mesmo texto do tutorial com o tipo `noticia` (migração **0041**: a coluna
   `portal_articles.kind`): o mesmo editor, os prints, o vídeo, quem vê (Geral ou um produto), o rascunho e a lixeira. A equipe
   escreve em Base dos clientes › **Notícias**. O Início do portal mostra as **três mais recentes** no lugar do "Em destaque",
   com a capa (a primeira imagem do texto; sem imagem, a desenhada) e a data; "Ver todas" abre a lista, e cada uma abre a matéria
   inteira (`/portal/noticias/14-…`). A notícia não entra na lista nem na busca dos tutoriais, nem no "Isso resolveu?". Não vai
   por e-mail nem WhatsApp: isso continua com os Avisos.
4. No mesmo dia, num comentário na página Tutoriais: *"aqui dentro do turoriais de fato eu quero que tenha um "destaque" pq eu
   colocaria por exemplo o tutorial geral com todo o passeio pelo módulo"*. O **"Em destaque" dos tutoriais** saiu do Início (lá
   ficaram as notícias) e foi para o **alto da página Tutoriais** e da página de cada produto: os marcados no editor, com a capa
   desenhada, até seis (`destaquesDosTutoriais`). O tutorial em destaque continua também na lista de baixo, que é o índice
   completo.
5. Num comentário no Uso: *"quero poder ver quem marcomo como resolvel e n recolver quem visualizou etc"*. Cada visita de uma
   pessoa do cliente a um tutorial (ou notícia) passa a ficar numa linha dela (migração **0042**: `portal_views`, com as vezes, a
   primeira e a última; a equipe não conta). Na aba Uso, a tabela ganhou a coluna **Quem viu** (pessoas no período) e passou a
   listar também o tutorial que só foi visto; cada linha tem **Ver quem**, que abre quem respondeu o "Isso resolveu?" (primeiro
   o "não") e quem abriu, com a empresa, quando e quantas vezes (`GET /portal-admin/uso/tutoriais/:numero`). As visitas de
   antes da 0042 não têm dono: ficam só no total.
   Depois ele pediu: *"quero que quando eu clique no número tipo, 2 clientes resolveram já tem essa info na tela, quero que quando
   eu clocar já abra o modal com quem marcou como resolver"*. O botão **Ver quem** saiu: os números **Não resolveu**,
   **Resolveu** e **Quem viu** de cada linha abrem a janela já na lista daquelas pessoas (com a empresa e quando); as abas da
   janela passam de uma lista para a outra. O zero não abre nada.
6. Na tela de entrar do portal: *"aqui acima da caixa de entrar quero a logo da ingline"* e, na faixa escura, *"aqui tem q ser a
   logo com o nome"*. A **logo da Ingline** (o símbolo e o "INGLINE", sem o "GESTÃO", que é o nome do sistema da equipe; as
   artes saem das do Logotipo) fica acima da caixa de entrar no computador e na faixa escura (sempre a arte de fundo escuro). No
   celular, a faixa fica logo acima da caixa e já mostra a logo, então a de cima da caixa não repete.
7. *"n coloque a informação de horário de atendimento"*. O **horário do suporte** não aparece mais no portal: o contato do
   suporte mostra só o WhatsApp e o e-mail, o `GET /portal/sobre` não manda o horário (nem o que ficou gravado de antes) e o
   campo saiu dos Ajustes do portal. A coluna continua no banco (nada se apaga).

## Por quê

- O portal só tinha os tutoriais: o cliente lia e, se não resolvia, ia para o WhatsApp — e a equipe não sabia o que ele tinha
  procurado. Com os chamados e a conversa no portal, o cliente acompanha sem depender de mensagem, e a equipe ganha o que falta
  escrever (as buscas sem resultado) e o que precisa de outra versão (o "não resolveu").
- O formulário da implantação é o próprio campo do card para não haver duas verdades: o que o cliente escreve é o que a curadoria
  lê, e o histórico diz quem escreveu.
- As mensagens do portal moram numa tabela à parte de propósito: a anotação é da equipe, e uma consulta errada não pode mostrá-la
  ao cliente.
- A cara nova entra por variáveis para não haver duas folhas de estilo para manter: o que muda no Gestor muda no portal.

## Para quem vem depois

- **A regra de ouro continua**: a prévia (`demo.ts`, `demo-atendimento.ts` e, agora, `demo-portal.ts`) copia o servidor. As regras
  do portal moram em `packages/shared/src/portal.ts`; as contas das telas, em `portal/logica.ts` e `pages/portal/contas.ts` — as
  três com teste.
- **O que vai no portal, o cliente vê.** Qualquer campo novo que o portal passe a mostrar de um chamado precisa de um teste que
  prove que a anotação, a descrição e a solução continuam de fora (`apps/api/test/portal-chamados.test.ts`).
- As migrações são a **0040** (só soma: quatro tabelas e duas colunas), a **0041** (a coluna do tipo: tutorial ou notícia) e a
  **0042** (quem viu: `portal_views`). No servidor falta **preencher a conta de e-mail** e **marcar
  os campos da Curadoria** que o cliente preenche.
- Ficou para depois, de propósito: avisar o cliente por e-mail ou WhatsApp quando a equipe responde no portal; um modelo de
  WhatsApp só para os avisos (veio no 2.6.6, a 0081); restaurar um aviso da
  lixeira. (As Novidades para o cliente, a ideia 8, viraram as notícias de 08/12.)
- Para conferir a cara na prévia sem tela, a captura da página inteira reinicia a animação da pétala: peça o estado final das
  animações (`animations='disabled'` no Playwright).
