# 0077 — Os campos da implantação no portal, com a aprovação da equipe

**Data:** 21/12/2026 · **Patch:** 2.6.3 · **Situação:** aceita · **Completa:** a 0069 (a implantação no portal) e a 0076 (as fases abrem)

## O pedido

O Luan, 21/12, com o print da fase Curadoria da Clínica Irba no portal: *"Aqui vai ser a parte que o próprio cliente vai
preencher algumas informações. E eu também quero que ele possa visualizar, porque hoje só está marcado que já está ok… além da
data e hora que foi marcado cada etapa, seja na configuração, nos testes. E eu quero poder selecionar qual campo o cliente vai
preencher ou visualizar nas configurações do painel de implantação."* Depois: *"quando eu preencher alguma coisa, vai refletir para
ele… E quando ele fizer alguma alteração, vai aparecer para mim lá no card da implantação o que ele fez, e eu vou ter a opção de
aprovar ou então de editar antes de aprovar e de fato ela ser incluída no campo personalizado."* Na janela de perguntas escolheu
os arquivos **"Ver e mandar"** e o **Descartar**. E (16:42): *"quando eu anexe um documento lá, ou ele anexe… apareça para ele tanto
a opção dele baixar, como a opção também dele pré-visualizar."*

## O que ficou decidido

1. **O modo de cada campo** (Painéis › Ajustes › Campos, no painel da implantação): **Só se está feito** (o padrão: o nome, ✓ e
   a data), **O cliente vê** (também o valor e os arquivos do campo) e **O cliente preenche** (vê e manda resposta). O preencher
   vale nos tipos de escrever e de escolher e no documento (só o arquivo); nos outros, o "preenche" vira "vê". A chave do 2.5
   ("O cliente preenche no portal") virou o "preenche" (a migração 0047 copia). O aviso junto da escolha: o cliente vê exatamente
   o que está escrito — não usar em campo com senha ou IP de servidor.
2. **A data e a hora de cada item** em todas as fases: a caixinha e o módulo pela marca de cada opção; os outros campos pela
   última mudança (o evento `campo` do histórico passou a guardar o `campoId`; o de antes casa pelo nome completo quando só um
   campo do painel tem esse nome) ou pelo último anexo. Só a data e a hora, nunca o nome de quem da equipe fez.
3. **A resposta do cliente espera a equipe** (tabela `ticket_portal_answers`): não entra no campo, não conta na parte, nem no
   obrigatório da etapa. Uma por campo: mandar de novo troca o valor e junta os arquivos. O que já está no campo, sem resposta
   esperando e sem arquivo, não vira resposta. O valor guardado é `{ valor }` (o `valor` nulo pede para limpar); só arquivo,
   a coluna fica nula.
4. **No card**, embaixo do campo, o quadro amarelo: quem mandou e quando, o valor e os arquivos; **Aprovar** (pelo mesmo
   `alterar` da ficha, em nome de quem aprovou, com as regras do campo — recusado, a resposta continua esperando), **Editar e
   aprovar** e **Descartar** (os arquivos dela vão para a lixeira). O cartão ganha o selo **Resposta do cliente**; o aviso vai
   para o sininho ("mandou pelo portal para conferir"); o histórico guarda mandou, aprovou (editada) e descartou; a auditoria
   também. **A equipe decide o que viu**: o Aprovar e o Descartar levam a hora da resposta como estava na tela; se o cliente
   mandou de novo depois, a decisão é recusada ("O cliente mudou esta resposta depois que você abriu o card…") e o card relê.
5. **Os arquivos**: o do cliente fica na resposta (`ticket_attachments.portal_answer_id`, sem `field_id`: fora da ficha e da
   conta) e vira anexo do campo na aprovação. Só no campo que ele preenche e que recebe anexos (o documento sempre), até 20 MB
   (o limite do portal), um por vez na tela. O portal abre o arquivo pela rota do card (`/portal/implantacao/:codigo/arquivos/:id`):
   o de campo que ele vê ou preenche, ou o que a empresa dele mandou; o resto não existe para ele.
6. **No portal, tudo dentro da fase**: cada item com ✓ e "Feito em … às …"; o campo que ele vê com o valor e os arquivos; o que
   ele preenche aberto ali, com o Anexar arquivo e o Salvar as respostas; "Esperando a equipe conferir" e "A equipe não usou
   esta resposta". O formulário separado do 2.5 saiu; os campos sem fase vão para "Outras informações". Todo arquivo com
   **Ver** (imagem e PDF na tela) e **Baixar**.

## No mesmo patch

- **Trocar a unidade padrão** (o pedido de 21/12 com o print da Clínica EVAB): a estrela em cada unidade; os aparelhos ficam onde
  estão (o sem unidade marcada recebe o nome da antiga); o aparelho movimentado sem unidade escolhida vai para a padrão pelo nome
  dela (antes ia para "Matriz" mesmo com a padrão renomeada).
- **As sugestões do Chamado ligado** no calendário (o pedido das 16:37): pelo começo do código ("int", "imp-7") ou pelo nome, do
  mais novo para o mais antigo, 10 por vez, com o código e o nome (`GET /atendimento/sugestoes-de-chamado`).

## O que ficou de fora

- O cliente não marca caixinha, checklist nem módulos (é trabalho da equipe).
- Sem "aprovar tudo" de uma vez.
- Os chamados comuns (fora da implantação) não mudam.

## Revisto no 2.6.4 (22/12/2026): o campo que não aparece no portal

O Luan, com o print da janela do campo Liberação SBC operadora atual (Sim ou não, na Curadoria): *"e se eu n quiser q apareça essa
info pra ele no portal?"* O mínimo era o "Só se está feito", que mostra o nome do item, o ✓ e a data.

1. **Uma quarta escolha, a primeira da lista: "Não aparece"** (`portal_mode = 'oculto'`, sem migração: a coluna já é texto). Vale
   em todo tipo de campo. O campo não vai para o portal: nem o nome na fase, nem o valor, nem os arquivos, e o cliente não manda
   resposta para ele. A recusa de um pedido feito por fora da tela não diz o nome do campo.
2. **Para a equipe nada muda**: o campo, os arquivos, a conta da parte e o obrigatório da etapa continuam iguais. A resposta que já
   esperava continua no card, para aprovar ou descartar.
3. **O checklist que só tira itens de campos que não aparecem também não aparece** (o "Checklist na Implantação" leva o nome do
   campo: "Estrutura da URA (implantação)"). É uma conta (`foraDoPortal`), e não uma gravação: quando o campo volta a aparecer, o
   checklist volta junto. Para mostrar só o checklist, a escolha dele é "O cliente vê".
4. Na lista dos campos, o selo **"não aparece no portal"**.
5. O campo novo continua começando em "Só se está feito".

A prévia não guardava a escolha feita na janela do campo desde o 2.6.3 (o servidor sempre guardou); agora guarda pelo mesmo caminho
(`portalPeloTipo`).
