# 0079 — A Nova proposta já vem com os dados do cliente

**Data:** 29/12/2026 · **Patch:** 2.6.5 · **Situação:** aceita · **Completa:** a 0072 (a ficha) e a 0075 (a Nova proposta do card)

## O pedido

O Luan, 29/12, ao fazer a segunda proposta do mesmo cliente: *"Nome curto do cliente, razão social, CNPJ, endereço, e-mail de
comunicação, e-mail financeiro, que são as principais informações do cliente, né? Isso é independente de quantas propostas eu
construir, ele vai ficar igual. Então, no momento que eu gerar uma nova proposta, ele já tem que estar ali preenchido, né? Se eu
quiser trocar, eu troco, mas ele já tem que estar preenchido."*

## O que ficou decidido

1. **Os seis campos são do cliente**, e não da proposta: nome curto, razão social, CNPJ, endereço, e-mail de comunicações e e-mail
   financeiro. O resto da ficha (os produtos, os valores, a ativação, o e-mail de envio) e o número começam vazios, como antes.
2. **Pela Nova proposta do card**, a ficha abre com eles preenchidos. A ordem: as propostas do card, da mexida por último para a mais
   antiga; depois as de outras negociações do mesmo cliente (o do cadastro ou, para quem ainda não é cliente, o mesmo nome). Trocou o
   endereço numa, a próxima já vem com o novo.
3. **O que está vazio na mais nova** vem das outras da mesma empresa. Duas empresas nunca se misturam: vale o CNPJ e, sem ele, a razão
   social ou o nome curto (`juntarDadosDoCliente`, no pacote comum).
4. **Sem proposta ainda, vale o cadastro** (era o que o pacote do gerador pedia, e tinha ficado para depois na 0072): o nome, a razão
   social, o CNPJ que confere, o endereço da matriz e o e-mail do contato do Financeiro. A razão social igual ao nome não entra: não é
   a do contrato, e a ficha cobra. Só para quem consulta os clientes (`records.read`).
5. **Fora do card** (Comercial › Propostas), a ficha só sabe quem é o cliente quando o nome é escrito: o Nome curto mostra os clientes
   das propostas e do cadastro, e escolher um preenche os seis. Ligar a uma negociação uma proposta ainda sem os dados também traz.
6. **A ficha diz de onde vieram** ("Os dados do cliente vieram da PES.002: troque o que precisar."). Trocar numa proposta não muda as
   outras, nem o cadastro.

## O que não entrou

- Copiar os produtos e os valores da proposta anterior (duplicar a proposta).
- Gravar no cadastro do cliente o que foi escrito na proposta.
