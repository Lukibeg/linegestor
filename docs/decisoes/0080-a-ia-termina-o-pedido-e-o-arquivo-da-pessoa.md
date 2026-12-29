# 0080 — A IA das Propostas termina o pedido, aceita imagens, e a pessoa troca o arquivo de uma versão

**Data:** 29/12/2026 · **Patch:** 2.6.5 · **Situação:** aceita · **Revê:** a 0074 (os limites da conversa) e a 0075 (a gerada no
Gestão não recebia arquivo de fora)

## O pedido

O Luan, 29/12, com o print de "A IA passou de 40 passos sem terminar. Tente um pedido mais direto.": *"veja esse erro na hora de gerar
uma alteração na proposta, n quero isso, quero tbm pode mandar imagens"*. E: *"eu peguei essa proposta… alterei ela em um outro IA e eu
quero substituir ela… Então, mesmo que o gestão tenha gerado, aí eu vou, baixo ela, eu faço em outro lugar uma alteração e eu quero
poder alterar dentro do sistema, né? Substituir o que a IA fez comigo, com o que eu fiz em outro lugar."*

## Por que ela parava

O pedido era um desconto no total, por 10 meses. A IA começava sem saber nada da proposta e lia o gerador (2.112 linhas) aos pedaços,
uma leitura por passo. A busca nos arquivos falhava sempre, porque lia o PDF base como se fosse texto. O pedido anterior tinha baixado
o preço de um produto, e ela não sabia qual era o preço de antes. No passo 40 tudo parava, e o que já estava pronto se perdia.

## O que ficou decidido na conversa com a IA

1. **O pedido já começa com tudo**: a ficha (os campos e os valores), o texto de cada página da proposta de agora, os títulos do
   contrato, o que os pedidos de antes mudaram (na ficha e no gerador) e o gerador com o número das linhas. É a ferramenta `panorama`
   da pasta de trabalho, que o Gestão chama antes da primeira fala.
2. **Ela vê o que mudou**: o `gerar_proposta` compara as páginas com as da geração anterior e devolve as imagens das que mudaram.
   Terminar sem ter visto as páginas não vale: o Gestão mostra e pede para conferir. Terminar sem ter mudado nada, num pedido que não é
   uma pergunta, é cobrado uma vez.
3. **O tropeço vira espera ou conserto, e não erro**: o provedor cheio ou fora do ar (espera o tempo que ele pede e tenta de novo, por
   uns 3 minutos), a resposta vazia ou cortada (pede para continuar), o gerador com erro (volta para ela consertar, até 3 vezes) e o
   modelo que não aceita respostas longas (usa o limite menor). A chave recusada, a falta de crédito e o limite do dia continuam sendo
   erro, com o porquê.
4. **O limite agora é 120 voltas ou 25 minutos** (eram 40 e 8), só para a IA que se perde. Aos 70% ela recebe o aviso de terminar. No
   limite, ou se o provedor cair de vez, **a última versão que gerou direito é entregue**, com o que faltou dito na resposta.
5. **Desconto ou condição no total não mexe no preço de produto**: vai escrito embaixo do total e no aceite. É a regra que faltava.
6. **Parar**: a pessoa encerra o pedido em andamento; a proposta fica como estava.
7. **Imagens no pedido**: até 6 (PNG, JPG ou WEBP, 5 MB cada), coladas, arrastadas ou escolhidas; o navegador reduz a grande. Ficam no
   volume, com o pedido. A IA vê e pode pôr na proposta (uma logo); as dos 3 pedidos anteriores continuam à mão, para o "um pouco
   maior" fazer sentido. O texto continua obrigatório: diz o que fazer com elas.
8. **40 pedidos por pessoa por hora** (eram 20). O pedido que ficou no meio porque o sistema reiniciou é marcado em 1 minuto (eram 15).

## O que ficou decidido no arquivo da pessoa

1. **Substituir**, em cada arquivo de cada versão (a gerada, a da IA e a feita fora): um PDF ou Word da pessoa entra no lugar, **na
   mesma versão**. Na gerada, o nome do arquivo continua o de sempre.
2. **O total por mês e a ativação** podem ser acertados na hora, como estão no arquivo dela: são os que aparecem no quadro e no card.
3. **O original fica guardado**: Voltar ao original traz o arquivo e os valores de antes, mesmo depois de várias trocas. A versão diz
   quem trocou e quando; o histórico do card e a auditoria também.
4. **A ficha não muda.** O próximo Gerar e a IA partem dela, sem o que foi mudado fora: a tela avisa nos dois lugares.

## O que não entrou

- A IA ler o arquivo que a pessoa pôs no lugar e repetir nele as mudanças.
- Um campo na ficha para o desconto no total por alguns meses (hoje sai pela conversa).
- Pôr o arquivo da pessoa como versão nova numa proposta gerada no Gestão: ela troca o de uma versão.

## O que precisa no servidor

- O contêiner das propostas é refeito pelo publicar (as ferramentas da pasta de trabalho mudaram).
- A migração 0049 (a coluna `images` em `proposal_ai_turns`) entra sozinha.
