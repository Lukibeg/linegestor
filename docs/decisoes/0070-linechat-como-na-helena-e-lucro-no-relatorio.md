# 0070 — O LineChat como na Helena (o não oficial sem a Z-API) e o lucro no relatório do Comercial

**Data:** 09/12/2026 · **Patch:** 2.5 · **Situação:** aceita · **Revê:** a do Simulador do LineChat (2.0.3; o quadro, 2.4.8: o
canal não oficial pagava a conexão Z-API) e a 0066 (o lucro do quadro de Vendas, 2.4.11, agora também no relatório)

## O pedido

O Luan, 09/12, com o print do quadro do LineChat (R$ 1.286,90) e o simulador da Helena de jan/2026 ao lado (R$ 1.525,90):
*"veja nosso simulador, os valores estão batendo errado com o simulador do helena"*. Na mesma noite: *"A Helena liberou agora
uma opção de não oficial que eu não preciso usar o ZAPI. […] tire esse valor do ZAPI dos canais não oficiais."*

E, com o print do relatório do Comercial: *"Eu quero também um relatório do lucro. Do ganho mês a mês […] em cima faturamento,
embaixo o lucro, embaixo quantos clientes faltam preencher […] E também ter ganho na parte do ganho ali em cima, do lado, o lucro
também."*

## O que ficou decidido

1. **O canal não oficial é um número da Helena.** Na planilha dela, todo número de WhatsApp ou conta de Instagram (oficial ou não)
   paga as faixas dos números, e o 1º vem na licença. Os oficiais são os primeiros números; os não oficiais, os seguintes
   (`numerosDosNaoOficiais` em `packages/shared/src/simulador.ts`). A primeira linha dos não oficiais leva o custo desses números.
2. **Sem a conexão Z-API.** A linha `helena-zapi` não paga preço próprio, nem nas simulações antigas que guardaram os R$ 69,90:
   a regra vale pelo `custoId`. A tabela de fábrica e a guardada nos Ajustes são lidas com o item "Canais não oficiais do
   LineChat (Helena): pagam o preço dos números", sem preço (`ajustesDoSimulador`). A licença diz "1 canal (oficial ou não)".
   22 usuários e 11 não oficiais = R$ 757,00 por mês.
3. **O lucro no relatório do Comercial** é o do quadro (2.4.11): a sobra por mês da simulação principal de cada negociação
   ganha. No `relatorioDeVendas` (`packages/shared/src/vendas.ts`): `lucro: { periodo, anterior }`, `meses[].lucro` e
   `negociacoes[].lucro` (nulo = sem simulação); o servidor e a prévia contam igual.
4. **Na tela:** o número **Lucro** ao lado do Ganho (com quantas ganhas estão sem simulação e a comparação); nos ganhos mês a
   mês, em cima de cada coluna o faturamento, o lucro (verde) e "N sem simulação", a parte verde da coluna é o lucro, e do lado o
   lucro dos 12 meses; a janela das negociações mostra o lucro de cada ganha.

## O que custa

- As simulações já salvas com canal não oficial mudam de custo ao serem abertas (nada gravado muda, só a conta). Na prévia, o
  sinal da Clínica Vida passou de amarelo a verde, e o da Academia, de vermelho a amarelo.
- Se um cliente voltar a precisar da Z-API, o preço dela tem de voltar pelo código (hoje o item não tem preço próprio).
- O lucro é só das ganhas com simulação; a ganha sem simulação fica de fora e é contada à parte.
