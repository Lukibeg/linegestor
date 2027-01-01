# 0075 — As Propostas no card do Comercial e a proposta feita fora

**Data:** 21/12/2026 · **Patch:** 2.6.1 · **Situação:** aceita · **Revista** no 2.6.5 (0080: a gerada no Gestão também recebe um arquivo de fora, no lugar do de uma versão) · **Revê:** a 0072 (o PDF no campo de arquivo do card)

## O pedido

O Luan, 21/12, criando um campo personalizado no card só para a proposta: *"nesse caso não precisaria ser um campo assim
que eu criasse, mas um campo nativo já do sistema… poderia ter propostas… assim como tem de simulações lá na aba lateral"*;
*"a opção de eu importar… no caso de eu não ter feito direto pelo Ingline Gestão, eu poder anexar"*; *"ou também de puxar a
aba de propostas… quando eu ligar uma proposta direto a um card"*. Depois: a anexada aparece *"nas 2"* (no card e na tela das
Propostas), ligar continua opcional, e *"a opção de eu já gerar uma proposta dentro do card do comercial… vai abrir em pop up
ainda na tela do comercial o nosso gerador"*. Tudo no 2.6.1.

## O que ficou decidido

1. **A parte Propostas no card** (painéis de Vendas, quem tem o Comercial), logo depois das Simulações: as propostas ligadas ao
   card, com a última versão, o total por mês e os PDFs para ver e baixar. Clicar abre a proposta numa janela por cima do card.
2. **Nova proposta** (quem trabalha as negociações): a ficha abre numa janela por cima do card, já com a empresa dele, e a
   proposta nasce ligada ao card (`negociacaoId` no criar). **Ligar**: uma proposta em espera (sem card). **Anexar**: a feita fora.
3. **A feita fora é uma proposta** (`proposals.origin = 'fora'`): o número é o nome, como as outras; cada Anexar é uma versão
   (PDF ou Word, até 4 arquivos de 20 MB, conferidos pelo começo do arquivo), com o total por mês como está nela. Aparece no
   quadro das Propostas com o selo "feita fora", liga, desliga e vai para a lixeira. Não tem ficha, Gerar, IA nem e-mail.
4. **O campo de arquivo do card saiu**: ligar não pergunta mais o campo, e o PDF não vai mais para um campo nem para uma
   anotação. O histórico do card ganha só a anotação de cada versão ("Proposta X (vN), gerada nas Propostas do Comercial. Os
   arquivos estão na parte Propostas deste card."). A coluna `ticket_field_id` fica, sem uso (os dados de antes).
5. **A tela das Propostas** ganha o **Anexar feita fora** ao lado da Nova proposta.
6. Na auditoria: `attach` (anexar e a versão nova), além do criar, ligar e desligar de sempre.

## O que não entrou

- Importar os PDFs que já estão no campo personalizado: ele apaga o campo quando quiser (os arquivos ficam até lá).
