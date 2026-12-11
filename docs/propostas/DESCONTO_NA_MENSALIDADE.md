# Desconto na mensalidade (de/por) na proposta Ingline — 10/12/2026

Este doc registra a mudança de 10/12/2026 e vale no lugar do que o `claude/GUIA_DA_PROPOSTA.md` e o `claude/HISTORICO_DE_ALTERACOES.md` dizem sobre o valor mensal cheio. Esses dois docs não foram reescritos; onde eles disserem que a proposta mostra só o valor cobrado, que a nota "Valores mensais com desconto aplicado." é sempre fixa ou que desconto na mensalidade não tem campo, vale o que está aqui.

## Pedido do usuário

Na proposta HDB (Hospital Da Obesidade), ele preencheu na Ficha a mensalidade do LinePBX com valor cheio de R$ 4.900 e valor com desconto de R$ 3.900, e o PDF saiu só com os R$ 3.900. Ele pediu que o desconto apareça na proposta ("de 4900 por 3900") e que a Ficha funcione assim.

## Campo no JSON

`valor_mensal_cheio` dentro de `linepbx`, `linechat` e `voicenet` (opcional). Com ele maior que o `valor_mensal`, a proposta Ingline mostra o desconto daquele produto. Sem o campo, ou com ele igual ou menor que o `valor_mensal`, nada muda em relação ao que saía antes.

```json
"linepbx": {"ramais": 250, "agentes_voz": 15, "servidores": 1, "valor_mensal": "3900", "valor_mensal_cheio": "4900"}
```

No bloco `voicenet`, o mesmo `valor_mensal_cheio` continua valendo para a proposta própria da VoiceNet (quando há `operadora_doadora`) e agora vale também para a linha do SIP Trunk na proposta Ingline.

O contrato não muda: ele não traz valores.

## O que a proposta mostra quando há desconto na mensalidade

Página Investimento:
- na tabela de mensalidades, na coluna "Valor mensal" do produto: "De R$ {cheio}" riscado em cima e o valor cobrado embaixo;
- na caixa "Total mensal": "De R$ {soma dos cheios}" riscado em cima do total. Produto sem desconto entra nessa soma com o próprio valor mensal;
- a nota embaixo do total passa a ser: "Condição especial: desconto de R$ {diferença} por mês na mensalidade (de R$ {soma dos cheios} por R$ {total})." ;
- o valor por extenso e o `total_mensal` do resumo do script continuam sendo o valor cobrado.

Página Condições e aceite, card "TOTAL MENSAL" do resumo do que é assinado: a legenda vira "com desconto (de R$ {soma dos cheios})" no lugar de "soma das mensalidades".

Sem desconto na mensalidade em nenhum produto, tudo sai como antes, inclusive a nota fixa "Valores mensais com desconto aplicado." e a legenda "soma das mensalidades".

## Gerador

Arquivo `modelos/gerar_proposta.txt` da Ficha de Proposta. Mudou:
- `normalizar`: guarda `cheio` em cada produto (o maior entre `valor_mensal_cheio` e `valor_mensal`);
- `_investimento`: coluna do valor, caixa do total e nota;
- `aceite`: legenda do card do total.

Quando o Marketing mandar um pacote novo, mantenha também este ajuste (junto com os da seção 9 do guia).

## Ficha de Proposta

- A Ficha já mandava `valor_mensal_cheio` no LinePBX e no LineChat quando havia desconto. Agora manda também no SIP Trunk sempre que há desconto (antes, só com os documentos da VoiceNet).
- As notas embaixo dos campos de mensalidade dizem que, com desconto, a proposta mostra o valor cheio riscado e o valor com desconto.
- O resumo lateral mostra o valor cheio riscado ao lado de cada mensalidade e do total.
- O formato do JSON não mudou, então o prompt da tarefa agendada "Gerar proposta pela ficha" continua igual.

## Exemplo 7 (para rodar junto com os exemplos 1 a 6 do guia)

```json
"linepbx":  {"ramais": 170, "agentes_voz": 12, "servidores": 1, "valor_mensal": "2.690,00", "valor_mensal_cheio": "3.100,00",
             "comodato": {"telefones_ip": 150, "headsets": 20, "gateways": 2}},
"linechat": {"licencas": 12, "canais": 1, "valor_mensal": "860,40", "valor_mensal_cheio": "990,00"},
"voicenet": {"canais": 30, "ddrs": 100, "valor_mensal": "890,00"},
"ativacao": {"valor_cheio": "6.000,00", "valor_final": "5.000,00", "parcelas": 2}
```

Resultado: 10 páginas + contrato unificado (15 páginas), total mensal R$ 4.440,40; no Investimento, LinePBX "De R$ 3.100,00" riscado e R$ 2.690,00, LineChat "De R$ 990,00" riscado e R$ 860,40, SIP Trunk só R$ 890,00, total com "De R$ 4.980,00" riscado e a nota "Condição especial: desconto de R$ 539,60 por mês na mensalidade (de R$ 4.980,00 por R$ 4.440,40)."

## Conferência

- Exemplos 1, 2, 3, 4 e 6 do guia: texto do PDF (pdftotext) idêntico ao do gerador anterior; mesmas páginas e totais (10+15, 7+9, 6+7, 9+9 e 9+15; R$ 4.440,40, R$ 750,00, R$ 420,00, R$ 1.870,00 e R$ 1.917,00).
- Exemplo 5: mesmas páginas e totais (9+9, R$ 1.949,90; VoiceNet R$ 749,90). A única diferença é a esperada: a linha do SIP Trunk na proposta Ingline agora mostra "De R$ 900,00" riscado, e o total e a nota mostram o desconto.
- Exemplo 7 e a HDB conferidos na renderização das páginas Investimento e Condições e aceite, inclusive na página apertada (muitos itens).
- Ficha testada no navegador (Playwright): JSON com `valor_mensal_cheio` no LinePBX e no SIP Trunk, resumo lateral com os valores riscados, sem erros de script.
- Publicados na Ficha e conferidos pelo sha256: gerador 3d11003f…4d8d (o anterior era o 669f4736…ebe9) e `index.html` c463534c…1345 (o anterior era o 886c19ee…8396). O PDF base não mudou (bf2c4b97…f543).

## Proposta que motivou a mudança

HDB, Hospital Da Obesidade: LinePBX com 250 ramais, 15 agentes e 1 servidor, de R$ 4.900,00 por R$ 3.900,00 por mês; ativação de R$ 5.000,00 em 5x de R$ 1.000,00.
