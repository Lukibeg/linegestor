# 0073 — O portal: todo cliente vê todos os tutoriais e notícias; a implantação concluída fica no menu; a pasta das propostas

**Data:** 14/12/2026 · **Patch:** 2.6.1 · **Situação:** aceita · **Revê:** a 0040 (o tutorial só para quem tem o produto e o
módulo), a 0069 item 7 (concluída, a implantação saía do menu) e a 0071 (o tópico "só organiza; quem vê continua sendo o produto")

## O pedido

O Luan, 14/12, com o print do editor "Novo tutorial" (o cartão "Quem vê"): *"eu quero que todo mundo veja tudo, certo? Eu não
quero mais ter essa separação de só ver quem tem LinePBX, ou quem tem LineChat, ou quem tem VoiceNet. Eu quero que mesmo que a
pessoa só tenha LineChat como produto, ela veja o LinePBX e veja tudo. Essa é como uma forma de divulgar."* E a organização: *"a
primeira separação vai ser por produto, mas a subseparação dentro… eu quero que eu possa alterar… vai ser produto e subtópico de
cada produto"* — os tópicos do 2.6, que ele ainda não via porque o servidor não estava no 2.6.

Às 10:29: *"sim, as notícias aparecem para todos"*. Na mesma hora, escolheu que a implantação concluída **continua no menu**.

## O que ficou decidido

1. **Todo cliente com acesso ao portal vê todos os tutoriais e notícias publicados**, de todos os produtos e módulos, tenha ele
   o produto ou não. O `tutorialValePara` saiu do pacote comum. O rascunho continua só da equipe. O arquivo abre se for de um
   tutorial (ou notícia) publicado.
2. **Os produtos do portal** (Início e Tutoriais): os que têm tutorial publicado, mais os do próprio cliente (mesmo sem
   tutorial), na ordem do cadastro. A seção do Início se chama "Os produtos" (era "Seus produtos"). *No 2.6.4 ela saiu do Início
   (o Luan, 23/12: "n precisa dessa parte de os produtos aqui"): os produtos ficam na página Tutoriais.*
3. **O editor**: o cartão "Quem vê" virou **"Onde aparece no portal"** — o Produto (ou Geral) e, no tutorial, o Tópico. O campo
   **Módulo saiu** (o tópico faz esse papel); o módulo que já estava gravado num tutorial antigo fica lá, sem esconder nada. A
   frase é sempre "Todo cliente com acesso ao portal vê".
4. **Os Avisos não mudam**: continuam escolhendo o público (todos, produtos ou clientes).
5. **A implantação concluída fica no menu** do portal (com o selo Concluída, que a página já tinha). O link "Rever a implantação
   concluída", na Minha empresa, saiu. O Início continua mostrando só a implantação que está andando.
6. **A pasta das propostas** (o problema de 14/12 no servidor: o Gerar dava "Erro interno"): o volume `propostas` nasceu do
   `root` e o sistema (o usuário `node`) não gravava. A imagem do sistema passa a criar `/propostas` do `node` (como o `/portal`).
   No servidor que já tem o volume, o comando do `servicos/propostas/LEIA-ME.md` acerta o dono uma vez. E a falta de permissão,
   se acontecer, responde com a mensagem do que é e onde está o comando, sem criar a versão.

## Uma ideia que ficou para ele aprovar

No produto que o cliente não tem, um selo "Conheça" com o botão de falar com o comercial.
