# As Propostas do Comercial (Patch 2.6)

A proposta e o contrato da Ingline (e, quando precisa, os da VoiceNet) saem da ficha de proposta, em PDF, dentro do
Gestão. Fica no menu, em **Comercial › Propostas**. Quem tem o Comercial vê todas as propostas; para criar, gerar e
ligar a uma negociação, a pessoa precisa também trabalhar os chamados (o card da negociação recebe o PDF).

## O quadro

Três colunas, que saem do que a proposta tem:

- **Rascunhos**: sendo preenchidas, ainda sem PDF.
- **Geradas**: o PDF saiu e a proposta fica guardada, em espera.
- **No Comercial**: ligadas a uma negociação; o PDF está no card dela.

Cada cartão mostra o número, o cliente, os produtos, o total por mês, a versão e, ligada, a negociação (clicar abre a
ficha dela por cima). A busca acha pelo número, pelo cliente ou pela negociação.

Arrastar um cartão para **No Comercial** abre a janela de ligar; de **No Comercial** para **Geradas**, desliga. No
celular, o menu **…** de cada cartão faz o mesmo.

## Uma proposta nova

1. **Nova proposta** e escreva o **Nº da proposta** (como PES.002). O número é o nome dela: vai na capa e no nome do
   arquivo. Assim que ele é escrito, a proposta nasce e **salva sozinha** (no alto: Salvando…, Salvo às 10:17). O
   mesmo número de outra proposta é recusado: abra a outra para gerar uma versão nova, ou use outro número.
2. Preencha o **Cliente** (o CNPJ pode ser colado só com os números: a máscara entra ao sair do campo) e marque os
   **Produtos**: LinePBX, LineChat e SIP Trunk.
3. Preencha os valores de cada produto e a **Ativação do Sistema**. Embaixo de cada valor, a ficha diz como ele vai ser
   lido: **"1.673"** vira **R$ 1,67** (o campo avisa em laranja); para mil seiscentos e setenta e três, escreva
   **1.673,00**. Nenhum valor é arredondado nem reescrito.
4. No SIP Trunk, **Gerar também a proposta e o contrato próprios da VoiceNet** faz um segundo PDF, com a operadora
   doadora e a ativação da VoiceNet.

Do lado, o **Resumo** mostra o que falta (em vermelho, bloqueia o Gerar), os avisos (em laranja, não bloqueiam), os
valores de cada caixa (Ingline e VoiceNet) e o nome dos arquivos.

## Gerar

**Gerar proposta** (depois, **Gerar a v2**, **Gerar a v3**…) manda a ficha para o gerador no servidor: em poucos
segundos saem a proposta e o contrato em PDF e o contrato em .docx. O PDF abre na hora. Cada Gerar é uma **versão**
nova, guardada embaixo, em **Versões**: ver o PDF, baixar o PDF e o .docx.

Se a versão disser que o contrato saiu no layout do Word, gere de novo; se repetir, avise o suporte.

## Ligar a uma negociação

**Ligar a uma negociação** (ou arrastar para **No Comercial**): procure pelo código (COM-12) ou pela empresa, escolha a
negociação e onde o PDF entra no card: o campo **Proposta** vem marcado; dá para trocar ou pôr numa anotação do card.
O PDF da última versão entra na hora, e **cada versão nova entra também**. **Desligar** devolve a proposta para Geradas;
os PDFs que já foram para o card continuam lá.

## O e-mail de envio

Embaixo da ficha: o **nome do contato**, a **saudação** e os tópicos do e-mail. **Montar o e-mail** faz o texto no
modelo da Ingline; os trechos em amarelo ainda precisam ser preenchidos. Dá para retocar o texto na prévia antes de
**Copiar e-mail formatado** e **Copiar assunto**. Se a ficha mudar depois, o aviso pede para montar de novo.

## A lixeira

**Mandar para a lixeira**, embaixo do resumo, tira a proposta do quadro, com as versões. A Administração restaura pela
Lixeira. Os PDFs que já foram para um card continuam lá.

## Na prévia

Na prévia, o Gerar devolve sempre os PDFs de exemplo da Padaria Estrela. No servidor, sai o PDF da ficha preenchida.
