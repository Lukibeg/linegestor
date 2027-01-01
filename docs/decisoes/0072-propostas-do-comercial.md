# 0072 — As Propostas do Comercial: a ficha de proposta dentro do Gestão, o gerador no servidor e o PDF no card

**Data:** 11/12/2026 · **Patch:** 2.6 · **Situação:** aceita · **Revista** no 2.6.1 (0075, o PDF no card) e no 2.6.5 (o item 4, um arquivo só)

## O pedido

O Luan, 11/12, com o pacote `Gerador_de_Propostas_Ingline_Gestao_v2.zip` (o script `gerar_proposta.py`, os modelos, a ficha e
os exemplos, hoje em `docs/propostas/` e `servicos/propostas/gerador/`): *"eu quero uma opção de gerar proposta dentro do ingline
gestao"*. E, respondendo às dúvidas:

- a chave da OpenAI: *"vamos usar a mesma da NIA"*;
- o gerador novo: *"pode jogar como uma atualização normal no patch"* (sem tela de enviar o pacote);
- *"precisa ter uma base de como se fosse um Kanban do status da proposta… ou ela fica lá em stand-by… como se fosse arquivos,
  propostas geradas, ou eu vou ter a opção de já relacionar ela com um card da aba de comercial. Inclusive eu já tenho lá na card
  da área de comercial um campo que é só para botar o arquivo da proposta"*;
- *"Quem é do comercial vê todas as propostas"*;
- *"O nome da proposta é sempre eu que coloco… como se fosse uma aba de preenchimento"*;
- *"Tudo que a gente está tratando aqui vai subir como o 2.6."*

## O que ficou decidido

1. **O gerador não muda.** O pacote vai inteiro para `servicos/propostas/gerador/` (o sha256 de cada arquivo confere com o
   `VERSAO.txt`) e roda num contêiner próprio (`propostas`, na rede interna `propostas`, sem saída para a internet), com o
   LibreOffice, o Chrome do Playwright e as fontes. O `servidor.py` (só a biblioteca padrão do Python) recebe o JSON da ficha
   em `POST /gerar` e devolve os arquivos em base64 e o resumo que o script imprime. Um pedido por vez. O `testar_exemplos.py`
   confere os 7 exemplos (a tabela do resumo e o texto dos PDFs contra `exemplos/texto-de-referencia/`).
2. **A ficha é a mesma.** O `packages/shared/src/propostas.ts` é a ficha linha a linha (a `build()`, a `renderResumo()`, as dicas
   dos valores, o CNPJ alfanumérico, o e-mail): os mesmos campos, as mesmas faltas e os mesmos avisos. O teste compara com 26
   casos gerados pelo JavaScript da própria ficha (`scripts/fixtures-da-ficha-de-proposta.mjs`). Nenhum valor é arredondado nem
   reescrito: vai como foi escrito, e a tela diz como o gerador vai ler ("Lido como R$ 1,67").
3. **O número é o nome** (tabela `proposals`, migração `0044`): quem escreve é a pessoa, sem sugestão. O mesmo número (sem
   diferença de maiúscula nem de espaços) é a mesma proposta: 409 com *"Já existe a proposta PES.002 (Padaria Estrela). Abra ela
   para gerar uma versão nova, ou use outro número."* A ficha nasce quando o número é escrito e daí salva sozinha.
4. **Cada Gerar é uma versão** (`proposal_versions`): os dados enviados, o resumo do script, a versão do gerador e os arquivos,
   guardados em `PROPOSTAS_DIR/<proposta>/v<n>/`. As versões não se apagam; a proposta inteira vai para a lixeira (Administração ›
   Lixeira restaura; com o número já usado por outra, 409). Quando o Chrome falha no servidor, o contrato sai no layout do Word e
   a versão mostra o aviso.
   **Revista no 2.6.5** (29/12, com o print das Versões de uma proposta: *"você deveria gerar para mim só o contrato proposta… tem 2
   arquivos, deveria ter só um"*): cada versão tem **um arquivo só, o PDF**, que já traz a proposta e o contrato juntos; com os
   documentos próprios da VoiceNet, mais um, o dela. O .docx, que o pacote pedia para ajustes no Word, é só o contrato: o gerador
   continua fazendo (é dele que sai o PDF), mas o Gestão não guarda nem mostra, e o das versões de antes não aparece (o arquivo
   fica no volume). Mudar o contrato é pela Conversa com a IA (0074). A feita fora (0075) continua com o que foi anexado.
5. **O quadro tem três colunas**, que saem do que a proposta tem: **Rascunhos** (sem versão), **Geradas** (com versão, em espera)
   e **No Comercial** (ligada a uma negociação). Arrastar para No Comercial abre a janela de ligar; de lá para Geradas, desliga.
   O resto não muda pelo quadro (a gerada não volta a rascunho).
6. **Ligar põe o PDF no card**: no campo de arquivo do card escolhido (vem marcado o que tem "proposta" no nome; com um só campo
   de arquivo, ele) ou, sem campo, numa anotação do card. Pelas regras de sempre da ficha do chamado (`anexarNoCampo`, `anotar`).
   Cada versão nova de uma proposta ligada vai para o card. Desligar não tira nada do card. A proposta passa a ser do cliente da
   negociação.
7. **Quem pode**: ver é do Comercial (`sales.read`), todas as propostas; criar, gerar e ligar pedem também trabalhar os chamados
   (`tickets.work`), porque o card recebe o PDF. A negociação só aparece para quem vê o painel de Vendas dela.
8. **O e-mail de envio** sai do modelo da Ingline, na tela (`montarEmailDaProposta`), com os tópicos marcados; a prévia dá para
   retocar, e os botões copiam formatado e o assunto. As **Outras observações** vão passar pela NIA no servidor, com a chave da
   OpenAI que a NIA já usa, guardada no cofre: a chave nunca chega ao navegador. (Ainda no 2.6, numa entrega seguinte; até lá,
   o texto se ajusta na prévia do e-mail.)
9. **Toda ação vai para a auditoria** (`proposal`): criar, mudar a ficha, mudar o número, gerar (com o total e a versão do
   gerador), ligar, desligar, lixeira e restaurar.

## Na prévia

O gerador é Python e roda no servidor. Na prévia, o Gerar devolve sempre os PDFs de exemplo da Padaria Estrela (feitos pelo
gerador de verdade, `scripts/midia-das-propostas-demo.py`), com o resumo contado pela ficha, e a tela avisa.

## O que fica para depois

- Preencher a ficha com a IA a partir de um texto (só preenche; quem gera é a pessoa).
- Puxar o cliente do cadastro para a ficha. (Entrou no 2.6.5, decisão 0079.)

## Na publicação

O primeiro `publicar.sh` com o contêiner das propostas baixa a imagem do Playwright (cerca de 1 GB). Vale olhar o disco da VPS antes.
