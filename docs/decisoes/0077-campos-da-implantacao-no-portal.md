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

1. **O modo de cada campo** (mudou no 2.6.4, no fim desta página; Painéis › Ajustes › Campos, no painel da implantação): **Só se está
   feito** (o padrão: o nome, ✓ e a data), **O cliente vê** (também o valor e os arquivos do campo) e **O cliente preenche** (vê e manda resposta). O preencher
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

## Revisto no 2.6.4 (22/12/2026): três escolhas, e a tela do portal refeita

O Luan, com o print da janela do campo Liberação SBC operadora atual (Sim ou não, na Curadoria): *"e se eu n quiser q apareça essa
info pra ele no portal?"* Vendo as quatro escolhas na prévia: *"n precisa desse 'só se está feita' e eses quadrados então muito
crand faça unma lista de seleção pra ficar mais curto"*. E, com o print da Implantação da Clínica Irba no portal: *"essa tela eu
queria q vc desse uma emlhorada nela"*. Vendo a tela nova na prévia: *"n precisa desse lance de conversa na verdade pq toda implantação
criamos um grupo no whatsapp"*.

### O que aparece

1. **Três escolhas, numa lista de seleção**: **Não aparece** (`oculto`), **O cliente vê** (`ve`) e **O cliente preenche**
   (`preenche`, só nos tipos que se preenchem). O "Só se está feito" saiu.
2. **Sem escolha, vale o tipo do campo.** O de marcar (caixinhas, caixinha única, checklist, módulos) aparece, porque é o andamento da
   implantação: cada item com ✓ e a data. O que guarda uma informação (texto, número, data, lista, Sim ou não, documento) **não
   aparece**: o que vai para o cliente é decisão de alguém, e não o que sobrou. No banco, o `feito` do 2.6.3 passou a querer dizer
   "ninguém escolheu" (`portal_mode` já é texto e obrigatório: **sem migração**), e a aba aberta desde o 2.6.3 continua gravando.
3. **Não aparece quer dizer nada**: nem o nome na fase, nem o valor, nem os arquivos, e a recusa de um pedido feito por fora da tela
   não diz o nome do campo. O checklist que só tira itens de campos que não aparecem some junto, porque leva o nome deles ("Estrutura
   da URA (implantação)"). É uma conta (`foraDoPortal`), não uma gravação: o campo volta, o checklist volta. Para mostrar só o
   checklist, a escolha dele é "O cliente vê".
4. **O de marcar mostra só os itens**: os arquivos dele ficam com a equipe em qualquer escolha.
5. **Para a equipe nada muda**: o campo, os arquivos, a conta da parte e o obrigatório da etapa. A resposta que já esperava continua no
   card, para aprovar ou descartar. Na lista dos campos, o selo é só do que o cliente vê ou preenche.

### A tela do portal

A página tinha quatro telas de altura: as onze caixas de texto abertas de uma vez e a conversa no fim de tudo.

1. **O caminho** é uma faixa de abas na largura da página. No celular ficam os números; o nome da fase está no cartão.
2. **Uma pergunta por linha, uma aberta por vez**: a linha mostra a situação (Responder, Esperando a equipe, A equipe não usou, ou a
   data) e o começo da resposta. Ao abrir a página, a primeira sem resposta já vem aberta; salvou, abre a próxima. A lista nunca muda
   sozinha enquanto a pessoa escreve.
3. **Quanto falta**, numa frase e numa barra. Fase sem pergunta para ele conta os itens prontos da equipe.
4. **O que ele escreveu e não salvou** avisa na linha ("Falta salvar"), continua lá se ele for a outra página do portal, e um Salvar
   manda todas. Fechar a aba com resposta por salvar pergunta antes.
5. **Sem conversa pelo portal na implantação**: ela é no grupo do WhatsApp. Saiu da página do cliente e do card da equipe (com o
   Responder), e o servidor recusa a mensagem de uma aba aberta desde antes (`SEM_CONVERSA_NA_IMPLANTACAO`). O que já foi escrito fica
   guardado no card, só para a equipe ler. A conversa dos Meus chamados não muda.
6. O erro (o arquivo grande demais, a resposta recusada) aparece na própria pergunta.
7. O menu com os seis destinos passava da borda na janela de 1024, e o "Equipamentos" da barra do celular também: os dois cabem agora.
8. **Menos coisa na pergunta e mais separação entre os produtos** (os comentários dele na prévia, 22/12): saíram o botão "Próxima
   pergunta" (*"n precisa disso nem desse ate 20 mb"*: para abrir outra, clica-se nela) e o "Até 20 MB" ao lado do Anexar arquivo (o
   limite só é dito quando o arquivo passa dele); cada produto da fase tem uma faixa com o nome e um respiro antes do próximo (*"gostaria
   que tivesse uma separação um pouquinho melhor entre os produtos"*).

A prévia não guardava a escolha feita na janela do campo desde o 2.6.3 (o servidor sempre guardou). Agora os dois usam a mesma regra
(`escolhaDoPortal`).
