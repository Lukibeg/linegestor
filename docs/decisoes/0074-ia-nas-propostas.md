# 0074 — A IA nas Propostas: a conversa de cada proposta, o Preencher com IA e as observações do e-mail

**Data:** 18/12/2026 · **Patch:** 2.6.1 · **Situação:** aceita · **Revista** no 2.6.5 (0080: os limites, as imagens e o Parar) · **Revê:** a 0072 (o gerador "sem mudar nada" e a regra do
guia "nunca ajuste a proposta à mão")

## O pedido

O Luan, 14/12: *"às vezes o cliente pede uma adaptação muito específica… Eu quero que você gere como se fosse um chat… gerou a
proposta, aí eu quero que faça uma coisa específica. Aí eu boto um comentário, aí você envia para a IA, faz e me devolve"*.
Em 18/12: *"tem que ter lá as versões dela… e aí eu tenho que ter alguma coisa como se fosse um chat mesmo… sem que seja pelos
parâmetros que eu já configurei"*. Sobre a proibição do guia: *"pode tirar isso aí dessa proibição aí"*. E: *"eu quero que ela
possa alterar qualquer coisa, entendeu? Desde que eu mande. Inclusive a estrutura de como é feita a proposta, literalmente
qualquer coisa"*. Por fim: *"eu quero que tudo, inclusive isso entre no 2.6.1"*.

## O que ficou decidido

1. **Uma aba "Conversa com a IA" em cada proposta**, ao lado da Ficha. Cada pedido vira um resultado. Quem trabalha as propostas
   pede; quem só lê vê a conversa.
2. **A IA muda qualquer coisa que for pedida**: textos, páginas, ordem, layout, a estrutura da proposta e as cláusulas do
   contrato. Ela trabalha numa pasta de trabalho no gerador (o contêiner das propostas), com uma cópia do pacote desta
   proposta: lê, busca, troca trechos, escreve arquivos, roda Python, gera, lê o texto do PDF e olha as páginas como imagem.
   Valores, quantidades, produtos e o cliente mudam pela ficha (a ferramenta `mudar_ficha`), para a ficha e o PDF não se
   desencontrarem. A regra "nunca ajuste a proposta à mão" saiu das cópias do guia.
3. **Nada muda até o Aplicar.** O Aplicar faz do resultado uma versão nova (o gerador dela diz "ajustado pela IA (pedido N)") e,
   com a proposta ligada, a versão aparece na parte Propostas do card (decisão 0075). O Descartar deixa tudo como estava. O pedido seguinte continua do último resultado
   ainda não aplicado; um resultado novo substitui o anterior.
4. **As mudanças ficam só nesta proposta**: os arquivos do gerador que a IA mudou são guardados com a proposta (`ai_files`) e vão
   junto em cada Gerar dela, daqui em diante. O pacote das outras propostas não muda.
5. **Uma pergunta (terminada em ?) só é respondida**, sem mudar nada.
6. **Limites**: um pedido de cada vez por proposta, 20 pedidos por pessoa por hora, 40 voltas e 8 minutos por pedido. Um pedido
   parado há 15 minutos (o sistema reiniciou) vira erro, com o aviso de pedir de novo. **Revista no 2.6.5** (0080): o pedido não para
   mais no meio com tudo perdido.
7. **O Preencher com IA** na ficha: cola-se o texto do cliente e a IA devolve os campos; entra só o que veio, o número da
   proposta nunca muda, e a tela diz quais campos foram preenchidos.
8. **As "Outras observações" do e-mail** passam pela IA (o modelo da Ingline sai primeiro; a IA reescreve sem mudar valores nem
   números). Sem a IA, fica o modelo, com o aviso.
9. **A IA é a da base** (Administração › Ajustes › IA da base): o mesmo provedor, a mesma chave no cofre (nunca no navegador) e
   a conta do mês, agora com os pedidos das propostas.
10. **Na prévia**, a IA não roda: o resultado é o PDF de exemplo e a resposta diz isso; o Preencher usa uma regra simples.
11. **Na auditoria**: pedir, aplicar e descartar na conversa, o Preencher com IA e o e-mail com IA.

## O que precisa no servidor

- A imagem do gerador muda (poppler, python-docx e as pastas de trabalho): o primeiro publicar baixa a imagem nova.
- A IA da base precisa estar ligada. Se não estiver, a aba mostra o aviso.
