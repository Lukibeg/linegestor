# 0083 — O acesso ao portal leva o WhatsApp e o e-mail da pessoa, guardados nos Contatos do cliente

**Data:** 31/12/2026 · **Patch:** 2.6.6 · **Situação:** aceita · **Completa:** a 0045 (o suporte cria o login) e a 0082 (mandar só para quem
ainda não viu)

## O pedido

O Luan, 31/12: *"no caso como vamos fazer essa questão dos avisos, todos os acesso na hora de cadastrar vamos ter que colocar o o email e o
whatsapp"*.

## Como estava

- O **Dar acesso** pedia só o nome, o login e a senha. O acesso não tinha telefone nem e-mail (só quando o login era um e-mail).
- O WhatsApp da mensagem de quem ainda não viu (0082) vinha do contato com o **mesmo nome** nos Contatos do cliente. Um nome escrito de outro
  jeito, ou um login como "Recepção", ficava sem receber, e só se descobria isso na hora de mandar.
- A mensagem com o login e a senha abria o WhatsApp sem o número: a pessoa tinha de ser procurada lá.

## O que ficou decidido

1. **Um lugar só para o telefone: os Contatos.** O acesso é **ligado a um contato** do cliente, e o WhatsApp e o e-mail são os dele. Trocou nos
   Contatos, vale no acesso; trocou no acesso, vale nos Contatos (e para o Abrir chamado, que usa os mesmos). Guardar o número também no acesso
   faria os dois ficarem diferentes com o tempo.
2. **No Dar acesso**, escolhe-se a pessoa na lista dos Contatos (quem ainda não tem acesso vem primeiro), e o nome, o WhatsApp e o e-mail vêm
   preenchidos. Quem não está lá é escrito ali mesmo, e **entra nos Contatos** junto com o acesso. A tela diz, antes de salvar, o que vai mudar
   nos Contatos.
3. **Escrito à mão, o sistema não repete contato:**
   - o WhatsApp é de um contato que já existe: o acesso fica ligado a ele, e o e-mail que faltava entra;
   - o WhatsApp é de um contato que tem **outro e-mail**: não salva, e pede para escolher o contato ou conferir o número. Pode ser outra pessoa
     com o mesmo telefone, e ninguém troca o e-mail de um contato sem querer;
   - o nome é o de um contato, e nada do que se escreveu é diferente do dele: é ele. Com outro número, entra como um contato novo;
   - o e-mail igual, sozinho, não liga: o `contato@` de uma empresa é de várias pessoas.
4. **O WhatsApp não é obrigatório.** Um login como "Recepção" pode não ter um. A tela avisa que a pessoa não recebe os avisos por lá, e deixa
   salvar.
5. **A lista de acessos** mostra o WhatsApp e o e-mail de cada um, marca quem está **sem WhatsApp** e tem **Ver só esses**, para completar. É
   para lá que levam o Quem viu e o Mandar para quem ainda não viu.
6. **Corrigir** (o lápis) mexe também no WhatsApp e no e-mail, e é por ali que se completam os acessos que já existiam. Eles não foram ligados
   sozinhos: enquanto ninguém os corrige, o contato continua sendo achado pelo e-mail ou pelo nome, como na 0082.
7. **O contato desativado não vale** para o acesso: a pessoa fica sem WhatsApp até ele voltar ou outro ser escolhido.
8. **Mandar pelo WhatsApp** o login e a senha abre a conversa com o número da pessoa.
9. Quem tem a permissão de dar acesso grava o contato junto, mesmo sem a de mexer no cadastro. O que muda no contato fica na auditoria do
   cliente, como na aba Contatos.

## O que não entrou

- Ligar sozinho os acessos que já existem: o nome parecido pode errar a pessoa, e quem corrige confere.
- Criar de uma vez o acesso de todos os contatos de um cliente.

## Para quem for mexer

- A migração é a **0052**: `portal_users.contact_id`, que aponta para `client_contacts` e fica vazio se o contato sumir.
- O acesso ganhou também a marca de **supervisor** (0084).
- A regra está em `packages/shared/src/acesso-contato.ts`, a mesma na tela, no servidor e na prévia: `contatoDoAcesso` (liga, inclui ou nada, e o
  que muda), `contatosDoAcesso` (de qual contato é a mensagem de um acesso) e `ondeChega` (o que a lista mostra).
- `POST /portal-admin/clientes/:id/acessos` e `PUT /portal-admin/acessos/:id` recebem `contato: { id, whatsapp, email }`. Sem `contato`, o
  Corrigir deixa ele como está.
- Na tela: `PessoaDoAcesso.tsx` (a parte da pessoa, no Dar acesso e no Corrigir) e `Acessos.tsx`. A escolha do contato é a mesma do Abrir
  chamado (`ContatosParaEscolher`, em `clientes/Contatos.tsx`). O endereço `?aba=acessos&sem=whatsapp` abre a lista só com quem está sem.
- Testes: `packages/shared/src/acesso-contato.test.ts`, `apps/api/test/portal-acesso-contato.test.ts`, `apps/web/src/pages/portal/contas.test.ts` e
  `apps/web/src/api/demo-portal.test.ts`.
