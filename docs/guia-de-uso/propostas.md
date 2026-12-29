# As Propostas do Comercial (Patch 2.6; a IA e as Propostas no card no 2.6.1; um arquivo só no 2.6.5)

A proposta e o contrato da Ingline (e, quando precisa, os da VoiceNet) saem da ficha de proposta, em PDF, dentro do
Gestão. Fica no menu, em **Comercial › Propostas**. Quem tem o Comercial vê todas as propostas; para criar, gerar e
ligar a uma negociação, a pessoa precisa também trabalhar os chamados (o card da negociação recebe o PDF).

## O quadro

Três colunas, que saem do que a proposta tem:

- **Rascunhos**: sendo preenchidas, ainda sem PDF.
- **Geradas**: o PDF saiu e a proposta fica guardada, em espera.
- **No Comercial**: ligadas a uma negociação; estão na parte Propostas do card dela.

Cada cartão mostra o número, o cliente, os produtos, o total por mês, a versão e, ligada, a negociação (clicar abre a
ficha dela por cima). A busca acha pelo número, pelo cliente ou pela negociação.

Arrastar um cartão para **No Comercial** abre a janela de ligar; de **No Comercial** para **Geradas**, desliga. No
celular, o menu **…** de cada cartão faz o mesmo.

## Uma proposta nova

1. **Nova proposta** e escreva o **Nº da proposta** (como PES.002). O número é o nome dela: vai na capa e no nome do
   arquivo. Assim que ele é escrito, a proposta nasce e **salva sozinha** (no alto: Salvando…, Salvo às 10:17). O
   mesmo número de outra proposta é recusado: abra a outra para gerar uma versão nova, ou use outro número.
2. Preencha o **Cliente** (o CNPJ pode ser colado só com os números: a máscara entra ao sair do campo) e marque os
   **Produtos**: LinePBX, LineChat e SIP Trunk. Se o cliente já tem proposta ou cadastro, comece a escrever o nome dele e
   escolha na lista: a razão social, o CNPJ, o endereço e os e-mails entram sozinhos.
3. Preencha os valores de cada produto e a **Ativação do Sistema**. Embaixo de cada valor, a ficha diz como ele vai ser
   lido: **"1.673"** vira **R$ 1,67** (o campo avisa em laranja); para mil seiscentos e setenta e três, escreva
   **1.673,00**. Nenhum valor é arredondado nem reescrito.
4. No SIP Trunk, **Gerar também a proposta e o contrato próprios da VoiceNet** faz um segundo PDF, com a operadora
   doadora e a ativação da VoiceNet.

Do lado, o **Resumo** mostra o que falta (em vermelho, bloqueia o Gerar), os avisos (em laranja, não bloqueiam), os
valores de cada caixa (Ingline e VoiceNet) e o nome dos arquivos.

## Gerar

**Gerar proposta** (depois, **Gerar a v2**, **Gerar a v3**…) manda a ficha para o gerador no servidor: em poucos
segundos sai **um arquivo só**, o PDF com a proposta e o contrato juntos, pronto para mandar ao cliente. Ele abre na hora.
Cada Gerar é uma **versão** nova, guardada embaixo, em **Versões**, para ver e baixar. Com os documentos próprios da
VoiceNet marcados, sai também o PDF dela.

Até o 2.6.4 saía junto um Word só com o contrato. Ele não sai mais, e o das versões de antes não aparece. Para mudar algo
no contrato, use a **Conversa com a IA**.

Se a versão disser que o contrato saiu no layout do Word, gere de novo; se repetir, avise o suporte.

## Trocar o arquivo de uma versão pelo seu

Baixou a proposta e mudou alguma coisa noutro lugar (outra IA, o Word, um editor de PDF)? Em **Versões**, embaixo do arquivo,
clique em **Substituir** e escolha o seu (PDF ou Word, até 20 MB). Ele entra no lugar, na mesma versão e com o mesmo nome, e
aparece também no card.

- Se o **total por mês** ou a **ativação** mudaram no seu arquivo, acerte na mesma janela: são os que aparecem no quadro e no card.
- O original fica guardado. **Voltar ao original** traz ele de volta, com o total e a ativação de antes.
- A ficha não muda. O próximo **Gerar** e a **Conversa com a IA** partem dela, sem o que você mudou fora: a tela avisa.

Vale também na proposta feita fora.

## Preencher com IA

Em cima da ficha, **Preencher com IA**: cole o e-mail, a conversa ou as anotações do cliente e clique em **Preencher**. A
IA põe na ficha o CNPJ, a razão social, o endereço, os e-mails, os produtos, as quantidades e os valores que achar no
texto. O número da proposta não muda, e o que o texto não traz fica como estava. A tela diz quais campos ela preencheu:
confira antes de gerar.

## Conversa com a IA

Para o que a ficha não tem (um texto diferente, uma cláusula, uma página nova, a ordem das páginas, o jeito do contrato),
use a aba **Conversa com a IA**, ao lado da Ficha. Escreva o pedido e clique em **Pedir à IA** (ou Ctrl + Enter). A IA já
começa com a proposta e a ficha na mão, muda o gerador desta proposta, gera e confere as páginas; os passos aparecem enquanto
ela trabalha.

- **Imagens**: cole um print com Ctrl + V, arraste ou clique em **Imagem** (até 6 por pedido). Serve para mostrar o que está
  errado, dar um exemplo ou mandar uma logo para entrar na proposta. Escreva o que é para fazer com ela.
- **Parar** encerra o pedido que está em andamento; a proposta fica como estava.
- Se o provedor da IA estiver cheio, ela espera e continua sozinha. Se não der para terminar tudo, você recebe a última versão
  que ficou pronta, com o que faltou escrito na resposta.
- Um desconto no **total** ("1.500 de desconto no total, por 10 meses") não muda o preço dos produtos: ela escreve a condição
  embaixo do total e no aceite.
- Quando termina, o resultado traz o PDF para ver e baixar. **Aplicar** faz dele uma **versão nova** (e, se a proposta
  estiver ligada, ela aparece na parte Propostas do card). **Descartar** deixa a proposta como estava.
- A mudança vale **só para esta proposta**, e continua valendo nos próximos Gerar dela.
- Um pedido de cada vez. O pedido seguinte continua do último resultado que ainda não foi aplicado, então dá para ir
  ajustando aos poucos e aplicar no fim.
- Uma pergunta ("quantas páginas tem?") é só respondida, sem mudar nada.
- A IA é a de **Administração › Ajustes › IA da base**. Se a aba disser que a IA está desligada, quem administra liga lá.

## Ligar a uma negociação

**Ligar a uma negociação** (ou arrastar para **No Comercial**): procure pelo código (COM-12) ou pela empresa e escolha a
negociação. A proposta aparece na parte **Propostas** do card, com o PDF da última versão, e o histórico do card anota
cada versão nova. **Desligar** devolve a proposta para Geradas e tira ela do card (as anotações do histórico ficam).

## As Propostas no card

No card de uma negociação, logo depois das Simulações, a parte **Propostas** mostra as propostas dele: o número, a versão,
o total por mês e os PDFs para ver e baixar. Clicar numa proposta abre ela numa janela, por cima do card.

- **Nova proposta**: o gerador abre numa janela, ainda no card, já com os dados do cliente: nome curto, razão social, CNPJ,
  endereço, e-mail de comunicações e e-mail financeiro. Eles vêm da última proposta dele (ou do cadastro, se ainda não tem
  nenhuma), e a ficha diz de onde. Troque o que precisar: a próxima já vem com o que você trocou. Escreva o número: a
  proposta nasce ligada ao card e salva sozinha. Fechar a janela volta para o card.
- No menu **⋯** ao lado: **Ligar uma proposta** (uma que está em espera nas Propostas) ou **Anexar uma feita fora**.

O campo personalizado de arquivo que você tinha criado para a proposta não é mais usado: pode apagar em Ajustes › Campos.

## A proposta feita fora

Para a proposta que não saiu do Gestão (feita no Word, por exemplo): **Anexar**, no card ou na tela das Propostas (**Anexar
feita fora**). Escreva o número (ele é o nome, como nas outras), o total por mês (opcional, como está na proposta) e escolha
o PDF ou o Word (até 4 arquivos de 20 MB). Ela entra nas Propostas com o selo **feita fora**, liga e desliga como as outras e
vai para a lixeira. Não tem ficha, Gerar nem IA: para mudar, abra ela e clique em **Anexar a v2**, ou em **Substituir** para
trocar o arquivo de uma versão.

## O e-mail de envio

Embaixo da ficha: o **nome do contato**, a **saudação** e os tópicos do e-mail. **Montar o e-mail** faz o texto no
modelo da Ingline; os trechos em amarelo ainda precisam ser preenchidos. Dá para retocar o texto na prévia antes de
**Copiar e-mail formatado** e **Copiar assunto**. Se a ficha mudar depois, o aviso pede para montar de novo.

Em **Outras observações**, escreva o que não está nos tópicos (por exemplo, que a visita técnica fica para segunda): ao
montar, a IA ajusta o texto com isso, sem mudar valores nem números. Sem a IA, sai o modelo, com o aviso.

## A lixeira

**Mandar para a lixeira**, embaixo do resumo, tira a proposta do quadro e do card, com as versões. A Administração
restaura pela Lixeira.

## Na prévia

Na prévia, o Gerar devolve sempre os PDFs de exemplo da Padaria Estrela. No servidor, sai o PDF da ficha preenchida.
A IA também não roda na prévia: a conversa devolve o PDF de exemplo e diz isso, e o Preencher com IA usa uma regra simples.
