# 0068 — O sininho em abas e o calendário em cada painel

**Data:** 03/12 e 04/12/2026 · **Patch:** 2.5 · **Situação:** aceita · **Revê:** a 0067 (os prazos dos chamados no calendário: o
botão Prazos dos chamados continua, desligado de começo, e cada painel ganha o calendário dele) e a 0049 (o calendário)

## O pedido

O Luan, 03/12, pediu os avisos do sininho separados por assunto, porque tudo chegava numa lista só. Em 04/12, comentando na
prévia, pediu que a anotação num chamado que a pessoa observa caísse em Citações. E às 14:44 de 04/12, sobre o calendário do
2.4.12: *"a aba de calendário que subimos para os prazos ficou legal, mas ele se atrapalha com os compromissos […] eu quero que
em todos os painéis tenha uma aba de calendário ao lado de quadro, lista, relatórios […] apenas os prazos daquele painel"*.

## O que ficou decidido

1. **O sininho em abas:** Todos, Chamados, Citações e Calendário, cada aba com o número de não lidos. O painel ficou mais largo
   (460 px) e mais alto (80% da tela).
2. **O aviso só sai com o ✓:** abrir o chamado pelo aviso (no cartão ou pela notificação do navegador) não marca mais como lido.
   Os lidos ficam na parte "Lidos", embaixo de cada aba. O servidor manda todos os não lidos (até 200) e os 30 lidos mais
   recentes.
3. **A anotação vai para Citações:** o tipo novo `anotacao`, gravado com o evento do observador (os Ajustes e o WhatsApp não
   mudam). A **migração 0039** passa para o tipo novo os avisos de anotação que já existiam, pela frase ("Fulano anotou no
   SUP-12…" e "Fulano anexou 2 arquivos no SUP-12"); moveu, mudou, assumiu e marcou continuam `observador`.
4. **O calendário em cada painel:** a quarta vista do painel (`/atendimento/calendario?painel=…`, `CalendarioDoPainel.tsx`),
   ao lado de Quadro, Lista e Relatórios. Mês (o que abre, com o dia escolhido ao lado), Semana e Lista, só com os prazos de
   solução dos chamados em aberto do painel. A busca e o responsável (Meus, Sem dono, a pessoa) valem e vão junto entre as vistas.
   Usa a rota do 2.4.12 (`GET /api/calendario/prazos`): o servidor não muda.
5. O painel de Vendas não tem a aba (não tem prazo). O painel que não conta prazo (Configurar › As regras) mostra um aviso no
   lugar.
6. O botão **Prazos dos chamados** do Calendário geral continua, desligado de começo.
7. **Com a lista do sininho aberta, os cartões saem da tela** (2.6.6; o Luan, 31/12: *"quando eu abrir a aba lateral de notificações
   pode sumir as notificações que aparecem na tela"*). Eles ficavam por cima dela, com os mesmos avisos. Saem todos, os que esperavam a
   vez também, e não voltam quando a lista fecha; o que chega com ela aberta fica só nela. Nada é marcado como lido
   (`abriuOSino`, em `AvisosQueChegam.tsx`).

## O que custa

- Quem se acostumou a limpar o sininho abrindo os chamados precisa agora clicar no ✓ (a nota do patch avisa).
- Os avisos de anotação muito antigos, com uma frase diferente das de hoje, continuam como `observador` (ficam em Chamados).
