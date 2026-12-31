# 0081 — O aviso sai pelo número e pelo modelo escolhidos no LineChat, e o link abre a página dele no portal, com login

**Data:** 30/12/2026 · **Patch:** 2.6.6 · **Situação:** aceita (completada pela 0082 e mudada pela 0084, no item 4) · **Muda:** a 0069 (item 9, por onde o aviso sai pelo WhatsApp)

## O pedido

O Luan, 30/12:

- *"quando formos enviar uma mensagem para um cliente no módulo de avisos (…) vai ser pelo whatsapp oficial, e no caso vc vai ter que
  puxar os templates e o número que eu quero enviar lá no linechat para eu selecionar"*.
- *"eu vou criar um template só para aviso (…) por favor, acesse o link abaixo e você será direcionado para a novidade. E aí, quando a
  pessoa clicar o link, já vai ser o link da novidade ali dentro"*.
- Sobre o link, depois de ver a primeira ideia (uma página aberta, sem login): *"o link no caso eu quero que abra o login, e a pessoa
  logue se for necessário pq o aviso vai estar dentro do portal como se fosse um blog"*.
- Sobre o texto do modelo: *"não gostei dessa, melhore"*, *"ta muito seca a mensagem"* e, das duas últimas, *"a 1 ficou ótima"*.

## Como estava

- O aviso saía pelo número e pelo modelo dos **chamados** (Painéis › Ajustes › Avisos e WhatsApp). Sem ele escolhido, o WhatsApp do
  aviso ficava travado, e era o caso no servidor.
- **A busca dos modelos voltava vazia**, com os modelos lá, aprovados. A API do LineChat mudou: a lista é a `/chat/v2/template`, a
  situação vem em maiúsculas (`APPROVED`) e a variável entre colchetes (`[LINK]`). A leitura só aceitava `Approved` e descartava tudo.
- O link do e-mail e da mensagem era o do Início do portal, e não o do aviso. O aviso só existia na faixa: encerrado (ou fechado pela
  pessoa), não dava mais para ler.

## O que ficou decidido

1. **O aviso escolhe o número e o modelo dele.** No Novo aviso, marcar o WhatsApp lê do LineChat, na hora, os números **oficiais**
   ligados e os modelos aprovados de cada um. O que ainda não dá para usar (em análise, recusado, pausado) aparece pelo nome, com o
   motivo. A escolha fica: o próximo aviso já abre com ela. O modelo dos chamados, nos Ajustes, não conta mais para o aviso.
2. **O que vai em cada variável** é sugerido pelo nome dela (o link, o primeiro nome, a empresa, o título, o texto do aviso) e pode ser
   trocado, inclusive por um texto fixo. O link pode ir no texto ou num botão; no botão, o LineChat só aceita a variável no fim do
   endereço, então vai só o código. As contas são as mesmas na tela, no servidor e na prévia (`packages/shared/src/avisos-whatsapp.ts`).
3. **Cada aviso é uma página do portal**, como num blog: `/portal/aviso/<código>`, com doze letras e números sorteados. É o link que vai
   no WhatsApp e no e-mail, e dá para copiar na lista da equipe.
   - **Pede login.** Quem já está logado cai direto no aviso; quem não está vê a tela de entrar ("Entre para ver o aviso") e, depois de
     entrar, cai nele. Só abre para as empresas do público dele: para as outras, a página diz que não está disponível.
   - Quem publica pode ligar o aviso a uma **notícia** (ou a um **tutorial**): o link leva a ela. Se ela sair do ar, o link mostra o aviso.
   - **A lista dos avisos** (`/portal/avisos`) guarda os que estão no ar e os encerrados, do mais novo ao mais antigo. Chega-se a ela pelo
     Início, pelas Notícias (que ganharam um lugar no menu, 0082) e por qualquer aviso. O encerrado continua abrindo, e diz que foi encerrado; o da lixeira, não.
4. **Quem não tem acesso ao portal** não recebe a mensagem (0084; até ali recebia, e parava na tela de entrar).
   - O Novo aviso diz, antes de publicar, quais clientes do público não têm ninguém com acesso, com o caminho para criar.
   - A tela de entrar, para quem veio de um aviso (o link repassado por um colega, por exemplo), tem o **Pedir o meu acesso**, que chama o
     suporte no WhatsApp.
   - O texto pronto do modelo convida a responder a mensagem.
5. **Mandar um teste** para um número só, antes de publicar: a mensagem chega como a de verdade. O link do teste só abre para a equipe
   (com o login do Gestão), e nada aparece no portal nem na lista (`portal_notices.test`).
6. **Da notícia para o aviso:** a notícia publicada ganhou o **Avisar os clientes**, que abre o Novo aviso com ela e com o título. No
   portal, cada aviso da faixa ganhou o link da página dele.
7. **O envio** vai de cinco em cinco e guarda o andamento a cada dez ("10 de 50" na lista). A conversa vai **escondida**
   (`hiddenSession`): só aparece no LineChat se a pessoa responder, para um aviso à base inteira não encher a fila do atendimento.
8. **O servidor confere de novo ao publicar**: o número é oficial, o modelo está aprovado, toda variável tem um valor e o botão abre o
   endereço do Gestão. Se algo não confere, nada é publicado.

## O que não entrou

- Escolher um número que não é oficial (os avisos à equipe continuam nele, como antes).
- Criar de uma vez o acesso ao portal de todos os contatos.

Ver quem abriu e mandar de novo só para quem falta entraram depois, no mesmo patch: decisão 0082.

## Para quem for mexer

- A migração é a **0050**: `link_code` (os avisos de antes ganham um), `article_id`, `whatsapp` (o número, o modelo como estava e as
  variáveis) e `test`.
- O texto pronto para cadastrar no LineChat é o `MODELO_SUGERIDO`, em `avisos-whatsapp.ts`; a prévia usa o mesmo. O modelo não pode
  terminar com a variável: o WhatsApp recusa. Por isso a assinatura vem depois do link.
- A tela de entrar guarda o destino no `?volta=` (`destinoSeguro`, em `apps/web/src/portal/Entrada.tsx`); a página e a lista dos avisos
  estão em `apps/web/src/portal/Avisos.tsx`.
- Testes: `apps/api/test/portal-avisos-link.test.ts` (o LineChat de mentira está em `portal-apoio.ts`), `portal-avisos.test.ts` e
  `atendimento-ajustes.test.ts` (o formato da API); as contas em `packages/shared/src/avisos-whatsapp.test.ts`; o portal em
  `apps/web/src/portal/logica.test.ts` e a prévia em `apps/web/src/api/demo-portal.test.ts`.
