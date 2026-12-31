# 0084 — O aviso vai só para quem tem acesso ao portal, e pode ser só para os supervisores

**Data:** 31/12/2026 · **Patch:** 2.6.6 · **Situação:** aceita · **Muda:** a 0069 (a quem o aviso vai), a 0081 (item 4) e a 0082 (item 4, o
"Todos")

## O pedido

O Luan, 31/12: *"eu quero que vá apenas para quem tem o acesso ao portal por enquanto, tbm quero q vc crie um lógina que na criação eu defino se
ele vai ser um supervisor ou n pq vai ter coisas que eu quero que apenas o supervisor receba"*.

## Como estava

- O e-mail e o WhatsApp do aviso iam para **todos os contatos ativos** dos clientes do público. Quem não tinha acesso ao portal recebia um link
  que não abria.
- Todo mundo de um cliente via e recebia as mesmas coisas: não havia diferença entre um acesso e outro.

## O que ficou decidido

1. **A mensagem vai para as pessoas com acesso ao portal**, no WhatsApp e no e-mail de cada uma (os do contato ligado ao acesso, 0083). O contato
   sem acesso não recebe. Vale ao publicar e no **Todos** do mandar de novo.
   - O acesso bloqueado, o que ainda não tem senha e o cliente fora da base não recebem: não entram no portal.
   - Cada pessoa recebe **uma** mensagem por canal: o login que é um e-mail só entra quando ela não tem e-mail nos Contatos.
   - Marcado o e-mail ou o WhatsApp, e sem ninguém para receber, o aviso **não é publicado**: a tela diz por quê.
2. **Antes de publicar**, a tela diz quantas pessoas recebem e de quantos clientes, quais clientes ficam de fora por não ter ninguém com acesso, e
   quem não recebe por falta do WhatsApp.
3. **Supervisor é uma marca do acesso.** Escolhe-se no **Dar acesso** e muda-se no **Corrigir** (o lápis). Um cliente pode ter vários, ou nenhum;
   ao dar o acesso, a tela lembra quando ele ainda não tem. Os acessos que já existiam começam sem a marca: ninguém vira supervisor sozinho.
4. **O que pode ser só para supervisores:** o **aviso** e a **notícia**. A escolha é a mesma nos dois: todo mundo com acesso ao portal ou só os
   supervisores.
   - Só eles recebem a mensagem, e só eles **veem** no portal. Para os colegas não existe: nem na faixa, nem nas listas, nem pelo link, nem os
     arquivos da notícia. Uma mensagem só para o supervisor, com o texto à vista de todo mundo no portal, não seria só para ele.
   - Quem vê tem escrito **Só para supervisores**: fica sabendo que os colegas não veem.
   - A equipe, com o login do Gestão, vê tudo.
   - O **Quem viu** conta só os supervisores.
5. **A notícia só para supervisores só cabe num aviso só para supervisores.** Se ela virar só deles depois, o aviso que já era de todo mundo
   continua no ar, e para os outros mostra só o texto dele, sem levar à notícia. A lista da equipe diz isso.
6. **O tutorial continua de todo mundo**: é a decisão dele de 14/12 (2.6.1), "é como uma forma de divulgar".
7. Tirar ou pôr a marca vale na hora, para o que já está no portal também. Fica na auditoria.

## "Por enquanto"

Para voltar a mandar também a quem não tem acesso, a mudança é num lugar só, `aQuemMandar` e `contaDoPublico` (`packages/shared/src/quem-viu.ts`):
em vez dos contatos dos acessos, todos os contatos do público. O que é só para supervisores continua só pelos acessos.

## O que não entrou

- Tutorial só para supervisores.
- Outros papéis além do supervisor.
- Criar de uma vez o acesso de todos os contatos de um cliente.

## Para quem for mexer

- A migração é a **0053**: `portal_users.supervisor`, `portal_notices.only_supervisors` e `portal_articles.only_supervisors`, os três falsos no que
  já existe.
- A quem vai e quem viu: `packages/shared/src/quem-viu.ts`, a mesma conta no servidor e na prévia. Para quem o aviso vale:
  `avisoValeParaAPessoa`, em `portal.ts`.
- No servidor, `portalQuemViu.ts` monta o público (`genteDoPublico` já devolve só os acessos que entram). O que cada sessão vê das notícias, e os
  arquivos delas, passa pela `visivel`, em `services/portal.ts`: é por ela que qualquer leitura nova do lado do cliente tem de passar.
- `soSupervisores` (no aviso e na notícia) e `supervisor` (no acesso) são opcionais ao corrigir: sem o campo, fica como estava.
- O aviso de alguns clientes que leva a uma notícia de todos contava quem abriu a notícia em qualquer cliente. Agora conta só quem é do público
  dele (`visitasQueValem`).
- Na tela: `Supervisores.tsx` (a marca no acesso, a escolha de quem vê e o selo).
- Testes: `packages/shared/src/quem-viu.test.ts` e `portal-novo.test.ts`, `apps/api/test/portal-supervisor.test.ts`,
  `apps/web/src/pages/portal/contas.test.ts` e `apps/web/src/api/demo-portal.test.ts`.
