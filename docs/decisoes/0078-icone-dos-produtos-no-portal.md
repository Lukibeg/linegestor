# 0078 — O ícone de cada produto no portal, escolhido pela equipe

**Data:** 23/12/2026 · **Patch:** 2.6.4 · **Situação:** aceita · **Completa:** a 0069 (o portal novo)

## O pedido

O Luan, 23/12, num comentário em cima do "L" e do "V" da Minha empresa, no portal: *"eu quero poder alterar o inone dos produtos dentro
do painel do cliente"*.

## O que ficou decidido

1. **Um ícone por produto do catálogo**, igual para todos os clientes. Sem ícone, nada muda: a primeira letra do nome na cor do produto.
2. **Onde se troca**: Base dos clientes › Ajustes › **Ícones dos produtos** (Escolher, Trocar, Tirar, ou arrastar o arquivo até a linha).
   Grava na hora, sem o Salvar os ajustes. Troca quem administra; a equipe vê.
3. **Onde aparece**: na Minha empresa (o quadradinho), no título de cada produto nos Tutoriais e na faixa de cada produto na
   Implantação (pequeno, no lugar da bolinha). As etiquetas miúdas (a linha do tutorial, a notícia) continuam com a bolinha: em 8 px
   nenhum ícone se lê.
4. **Qualquer imagem serve.** O navegador prepara antes de mandar (`apps/web/src/lib/icone.ts`): corta a sobra transparente (ou a branca,
   no JPG), centra num quadrado de 256 px e grava em PNG. O símbolo solto ganha uma folga; o que já é um quadrado cheio vai até a borda;
   o símbolo branco ganha a cor do produto de fundo, porque sumiria no branco. O arquivo original não vai para o servidor.
5. **O servidor confere pelos bytes**: só PNG, JPG e WEBP de verdade, até 300 KB. O SVG é aceito na tela e vira PNG ali; no servidor é
   recusado, porque a imagem é mostrada para os clientes.
6. **Tabela própria** (`product_icons`, migração 0048), como a logo do cliente: a imagem só é lida quando alguém a mostra. O endereço
   leva a versão (`?v=`), para o navegador do cliente não ficar com a antiga. Entra no backup diário, com o banco.
7. O produto na lixeira sai da lista e do portal com o ícone guardado; restaurado, volta com ele. Pôr, trocar e tirar vão para a auditoria.

## O que ficou de fora

- Um ícone diferente por cliente.
- O ícone nas telas da equipe: lá o produto continua com a cor.
