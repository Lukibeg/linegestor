# 0082 — Quem viu cada notícia e cada aviso, e mandar só para quem ainda não viu

**Data:** 31/12/2026 · **Patch:** 2.6.6 · **Situação:** aceita (completada pela 0083 e pela 0084) · **Completa:** a 0081 (o aviso pelo WhatsApp
oficial)

## O pedido

O Luan, 31/12:

- *"nas noticias eu consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou"*.
- No menu do portal, comentando a prévia: *"podia ter uma parte de noticias/avisos aqui"*.
- Depois de ver a primeira versão, que listava por empresa e também os contatos sem acesso: *"eu quero q os que n viram sejam apenas os
  usuários que tem acesso ao portal e ainda n visualizaram"* e *"eu quero que os que n viram seja por usuário e n por empresa"*.

## Como estava

- A notícia mostrava só o total de visualizações, com as repetidas da mesma pessoa. O "Quem viu" (08/12) existia só para os tutoriais, na
  aba Uso.
- O aviso não contava nada, e saía uma vez só: para mandar de novo, só publicando outro.
- As notícias ficavam no Início do portal, sem um lugar no menu.

## O que ficou decidido

1. **Quem viu** é uma janela com duas listas de **pessoas com acesso ao portal**: **Já viram** (quantas vezes e quando) e **Ainda não viram**.
   A empresa aparece ao lado do nome, só para identificar. Abre da lista das notícias, da página da notícia e da linha do aviso, que também diz
   "9 de 40 pessoas com acesso ao portal já viram". Todo mundo da equipe vê.
2. **O que conta como visto:**
   - na notícia, abrir a notícia;
   - no aviso, abrir a página dele ou fechar a faixa do alto do portal (quem fecha, leu);
   - no aviso que leva a uma notícia, só abrir a notícia, venha a pessoa de onde vier: fechar a faixa não é ler a notícia;
   - a equipe no portal, com o login do Gestão, não conta.
3. **Quem ainda não viu** é quem tem um acesso ativo ao portal e não abriu. O contato sem acesso não entra: ele não tem como abrir. A janela
   diz, embaixo, quantos clientes do público não têm ninguém com acesso.
   - **O WhatsApp é o do contato ligado ao acesso** (decisão 0083). No acesso de antes, que ainda não foi ligado, vale o contato do cliente que é
     a mesma pessoa: o do mesmo e-mail, quando é o login, ou o do mesmo nome; sem um nome igual, o primeiro e o último; e só o primeiro, quando
     um dos dois está cadastrado só com ele.
   - Quem está sem aparece marcado (**sem WhatsApp**) e não recebe por ali. O login que é um e-mail recebe por e-mail.
4. **Mandar para quem ainda não viu** manda o **mesmo aviso, com o mesmo link**: escolhe-se na hora se vai pelo WhatsApp (com o número e o
   modelo), por e-mail ou pelos dois. No portal nada muda. Dá para mandar para **todos** também: aí são todas as pessoas do público com
   acesso ao portal, também quem já viu (0084).
   - Vale para o aviso no ar. O encerrado mostra quem viu, e não manda.
   - A linha do aviso diz o último envio (quando, por quem, para quem, quantos) e guarda os de antes.
   - Na notícia, o botão leva ao aviso dela que está no ar para todos. Sem nenhum, abre o Novo aviso já com a notícia e com **Só quem ainda
     não viu** marcado; esse aviso aparece no portal para todos, e só a mensagem é que vai para quem falta.
   - O servidor confere de novo: um envio por vez (se duas pessoas clicarem juntas, só a primeira manda), e nada sai se ninguém falta. A
     auditoria diz quem mandou, por onde e para quantos.
5. **Notícias no menu do portal**, depois do Início; as páginas dos avisos ficam nele também. A barra de baixo do celular tem cinco
   lugares: quando passa disso, as Notícias e, depois, a Empresa vão para o menu da logo.

## O que não entrou

- Mandar sozinho, depois de alguns dias, para quem ainda não viu.
- Saber quem leu a mensagem no WhatsApp: isso fica no LineChat.
- Baixar a lista em planilha.

## Para quem for mexer

- A migração é a **0051**: a tabela `portal_notice_views` (uma linha por pessoa e aviso) e `portal_notices.past_deliveries` (os envios de
  antes, até 20). A notícia usa a `portal_views`, que já existia.
- As contas (quem falta, o relatório) estão em `packages/shared/src/quem-viu.ts`, as mesmas no servidor e na prévia. De qual contato é o WhatsApp
  de cada acesso, em `acesso-contato.ts` (0083).
- No servidor: `portalQuemViu.ts` (o público, as visitas e o relatório) e `mandarDeNovo`, em `portalAvisos.ts`. Rotas:
  `GET /portal-admin/tutoriais/:numero/quem-viu`, `GET /portal-admin/avisos/:id/quem-viu`, `POST /portal-admin/avisos/:id/mandar` e, no
  portal, `POST /portal/avisos/:codigo/visto`.
- Na tela: `QuemViu.tsx`, `MandarAviso.tsx` e `EnvioDoAviso.tsx` (por onde mandar, a mesma parte do Novo aviso). O endereço
  `?aba=avisos&mandar=<id>` abre a janela de mandar; `&novidade=<id>&so=nao-viram`, o Novo aviso só para quem falta.
- Testes: `packages/shared/src/quem-viu.test.ts`, `apps/api/test/portal-quem-viu.test.ts`, `apps/web/src/pages/portal/contas.test.ts`,
  `apps/web/src/portal/logica.test.ts` (o menu) e `apps/web/src/api/demo-portal.test.ts`.
