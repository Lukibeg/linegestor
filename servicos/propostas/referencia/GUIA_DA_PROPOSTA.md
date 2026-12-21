> Cópia levada para o Ingline Gestão em 10/12/2026. O desconto na mensalidade mudou depois deste guia: onde ele disser que a proposta mostra só o valor cobrado ou que a nota "Valores mensais com desconto aplicado." é sempre fixa, vale o `DESCONTO_NA_MENSALIDADE.md`. As menções ao "projeto", à "Ficha" e ao "chat" são do projeto Luan - Propostas, no claude.ai.

# Guia da proposta Ingline: o que muda e de onde vem

Este guia complementa o `INSTRUCOES_DO_PROJETO.md`. Ele mostra, página por página, o que é fixo, o que muda e qual campo do JSON muda cada parte. Use-o pra montar o JSON certo, responder dúvidas do usuário e conferir o PDF gerado.

Regra de ouro: quem escreve a proposta é o `gerar_proposta.py`. Este guia só explica o resultado. No Ingline Gestão (2.6.1), o que o Luan pedir na Conversa com a IA de uma proposta pode mudar qualquer coisa nela, inclusive o gerador e a estrutura (só naquela proposta).

---

## 1. Ordem das páginas

| # | Página | Entra quando | O que muda nela |
|---|---|---|---|
| 1 | Capa | sempre | nome do cliente, produtos, número da proposta e data |
| 2 | Resumo da proposta | sempre | frase de abertura, cards do "O que está incluso" e o texto da etapa 01 |
| 3 | Quem é a Ingline | sempre | nada (página fixa) |
| – | Solução LinePBX | há `linepbx` | só o rótulo "SOLUÇÃO 0N" |
| – | Solução LinePBX Web | há `linepbx` com `agentes_voz` > 0 | só o rótulo |
| – | Solução SIP Trunk | há `voicenet` | só o rótulo |
| – | Solução LineChat | há `linechat` | só o rótulo |
| – | Infraestrutura | há `linepbx` | nada (página fixa) |
| – | Investimento | sempre | todos os valores |
| – | Condições e aceite | sempre | "Como assinar" e "Resumo do que é assinado" (soluções, ativação, validade e total mensal); a proposta não tem assinatura |
| depois | Contrato | sempre | modelo escolhido sozinho; preenche razão social, CNPJ, endereço, e-mails e data; sai no visual da proposta e termina com o Termo Único (aceite da proposta + assinaturas) |

- O rótulo "SOLUÇÃO 01, 02…" segue a ordem das soluções que entraram. Exemplo: sem LinePBX Web, o SIP Trunk vira a "SOLUÇÃO 02".
- O rodapé (a partir da página 2) mostra "Proposta {numero_proposta} · {cliente}" e o número da página.

Quantas páginas a proposta tem (sem contar o contrato):

| Produtos | Páginas |
|---|---|
| LinePBX com call center + SIP Trunk + LineChat | 10 |
| LinePBX com call center + SIP Trunk | 9 |
| LinePBX com call center + LineChat | 9 |
| LinePBX sem call center + SIP Trunk | 8 |
| LinePBX sem call center | 7 |
| Só LineChat | 6 |

Modelo de contrato (escolhido pelo script):
- LinePBX + LineChat → `contrato_linepbx_linechat.docx` (contrato com cerca de 15 páginas)
- Só LinePBX → `contrato_linepbx.docx` (cerca de 9 páginas)
- Só LineChat → `contrato_linechat.docx` (cerca de 7 páginas)
- O SIP Trunk (VoiceNet) não muda o contrato da Ingline.
- Documentos próprios da VoiceNet: se o bloco `voicenet` trouxer `operadora_doadora`, o script gera também a proposta e o contrato da VoiceNet (`proposta_voicenet.docx` + `contrato_voicenet.docx`), num segundo PDF: `PropostaContrato_VoiceNet_{nº}.pdf`. Sem `operadora_doadora`, sai só a página do SIP Trunk na proposta Ingline.

---

## 2. Campo a campo: onde cada um aparece

| Campo | Onde aparece | Observações |
|---|---|---|
| `numero_proposta` | capa, rodapé, investimento, contrato (cabeçalho e Termo Único), nome do arquivo | os arquivos saem sempre como `PropostaContrato_Ingline_{nº}.pdf` e `.docx` (ex.: `PDS.004` → `PropostaContrato_Ingline_PDS.004.pdf`); a VoiceNet, como `PropostaContrato_VoiceNet_{nº}` |
| `cliente` | capa, rodapé, investimento, aceite e cabeçalho do contrato | nome curto. Nome longo: a capa diminui a fonte (até 3 linhas). No Termo Único do contrato vai a razão social |
| `razao_social`, `cnpj`, `endereco` | só no contrato | nunca aparecem na proposta |
| `email_comunicacoes`, `email_financeiro` | só no contrato | financeiro vazio = usa o de comunicações; os dois vazios = "-" |
| `data_emissao` | capa ("Salvador, 6 de novembro de 2026"), validade na página de aceite ("até 16/11/2026") e contrato (Termo Único) | DD/MM/AAAA; sem data = hoje |
| `linepbx.ramais` | resumo, mensalidades | obrigatório quando há LinePBX |
| `linepbx.rotulo_ramais` | resumo, mensalidades | opcional, só quando o usuário pedir outro nome para a linha dos ramais (ex.: "Licenças de atendimento"). Sem o campo: "Licenças de ramal" |
| `linepbx.agentes_voz` | resumo (card LinePBX Web), mensalidades, página LinePBX Web | 0 = some o card, a linha e a página |
| `linepbx.servidores` | resumo (card Servidor em nuvem), mensalidades | 0 = some o card e a linha |
| `linepbx.comodato` | resumo (card Equipamentos em comodato), mensalidades (bloco Equipamentos) | ver seção 4 |
| `linepbx.valor_mensal` | mensalidades, total | |
| `linechat.licencas` | resumo, mensalidades | obrigatório quando há LineChat |
| `linechat.rotulo_licencas` | resumo, mensalidades | opcional, só quando o usuário pedir outro nome (ex.: "Licenças de atendimento"). Sem o campo: "Licenças de atendente" |
| `linechat.canais` | resumo, mensalidades | sem o campo = 1 |
| `linechat.valor_mensal` | mensalidades, total | |
| `voicenet.canais` | resumo, mensalidades | obrigatório quando há SIP Trunk |
| `voicenet.ddrs` | resumo, mensalidades | opcional; sem o campo, a linha de DDRs não aparece |
| `voicenet.valor_mensal` | mensalidades, total | |
| `voicenet.operadora_doadora` | só nos documentos da VoiceNet | opcional; com ele, saem a proposta e o contrato próprios da VoiceNet |
| `voicenet.numero_proposta`, `valor_mensal_cheio`, `ativacao` | só nos documentos da VoiceNet | `numero_proposta` sem valor = usa o geral; `valor_mensal_cheio` maior que o mensal = desconto riscado; `ativacao.valor_cheio` obrigatório com `operadora_doadora`, `ativacao.valor_final` aceita "ISENTO" |
| `ativacao.valor_cheio`, `valor_final`, `parcelas` | investimento (caixa da ativação e frase da condição) e resumo da página de aceite | `valor_final` menor que o cheio = mostra desconto; `valor_final` "ISENTO" = ativação isenta (o cheio sai riscado e o preço como "Isenta"; `parcelas` é ignorado); `parcelas` > 1 = mostra as parcelas |

Singular e plural saem sozinhos ("1 licença de ramal" / "170 licenças de ramal", "1 canal" / "30 canais").

---

## 3. Textos que o script escreve (modelos exatos)

### Capa
- Nome do cliente, em destaque.
- Linha de produtos, nesta ordem e só com os contratados: `LinePBX · SIP Trunk · LineChat`. O LinePBX Web nunca entra aqui, porque é um módulo do LinePBX.
- "Proposta {numero_proposta}" e, embaixo, "Salvador, {data}".

### Resumo: frase de abertura
| Produtos | Frase |
|---|---|
| LinePBX + LineChat | Telefonia em nuvem e atendimento omnichannel, com implantação em até 15 dias úteis. |
| LinePBX com call center (sem LineChat) | Central telefônica em nuvem e call center, com implantação em até 15 dias úteis. |
| LinePBX sem call center (sem LineChat) | Central telefônica em nuvem, com implantação em até 15 dias úteis. |
| Só LineChat | Atendimento omnichannel no LineChat, com implantação em até 15 dias úteis. |

### Resumo: cards "O que está incluso" (nesta ordem, só os que se aplicam)
1. **LinePBX**: "Central telefônica em nuvem, com {ramais} licenças de ramal."
2. **LinePBX Web** (se `agentes_voz` > 0): "Módulo de call center, com {agentes_voz} licenças de agente."
3. **Servidor em nuvem** (se `servidores` > 0): "{n} servidor dedicado, no data center da Vultr em São Paulo."
4. **Equipamentos em comodato** (se há LinePBX e `comodato` não é `false`):
   - com quantidades: "150 telefones IP, 20 headsets e 2 gateways cedidos pela Ingline: sua empresa não precisa comprar os aparelhos."
   - sem quantidades: "Telefones IP, headsets e gateways cedidos pela Ingline: sua empresa não precisa comprar os aparelhos."
5. **SIP Trunk**: "{canais} canais e {ddrs} DDRs, com portabilidade e minutagem ilimitada." (sem DDRs: "{canais} canais, com portabilidade e minutagem ilimitada.")
6. **LineChat**: "{licencas} licenças de atendente e {canais} canal de atendimento: pode ser WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger."

### Resumo: como funciona a implantação (6 etapas, selo "Implantação em até 15 dias úteis")
- Só a etapa 01 muda: "A equipe de curadoria da Ingline levanta todas as informações da sua operação e ajuda a construir **o bot e a URA**" (LinePBX + LineChat), "**a URA**" (só LinePBX) ou "**o bot**" (só LineChat).
- As etapas 02 a 06 são fixas: Construção do servidor, Treinamento (presencial), Virada (presencial), Acompanhamento (1 a 3 dias) e Suporte (24/7, presencial ou remoto, ilimitado, durante todo o contrato).
- No fim da página: "Os valores estão na página Investimento, no final desta proposta." Essa frase pode sair sozinha quando a página fica cheia demais (muitos itens).

### Investimento
- Subtítulo: "Valores da proposta {numero_proposta}, para {cliente}."
- Rótulo da seção: "ATIVAÇÃO · COBRADA UMA VEZ" ("ATIVAÇÃO · ISENTA" quando `valor_final` é "ISENTO").
- **Caixa da ativação**:
  - título "Montagem, configuração e ativação";
  - texto: "Do sistema" ("Dos sistemas" quando há LinePBX + LineChat) + " e do tronco SIP" (se há SIP Trunk) + ", feitas pelo time da Ingline.";
  - preço: "De R$ {cheio}" riscado (só com desconto ou isenção), o valor final em destaque ("Isenta", quando isenta) e "em {N}x de R$ {parcela}" (só com mais de 1 parcela);
  - itens fixos: "Treinamento ilimitado · Antes e depois da implantação, pra toda a sua equipe." (sempre) e "Instalação de todos os equipamentos · Telefones IP, softphones e gateways, instalados pelo time da Ingline." (só com LinePBX).
- **Frase da condição** (embaixo da caixa):
  - com desconto: "Condição especial: R$ 5.000,00 (cinco mil reais), em 2 (duas) parcelas de R$ 2.500,00."
  - sem desconto: "Valor da ativação: R$ 2.500,00 (dois mil e quinhentos reais), em parcela única."
  - isenta: "Condição especial: ativação isenta, sem nenhum custo (valor cheio de R$ 3.000,00)."
- **Tabela de mensalidades**: colunas Solução · Item · Qtd. · O que está incluso · Valor mensal. Os itens são numerados em sequência na tabela toda (01, 02, 03…). O valor fica no meio do bloco da solução, porque vale pra solução inteira.

| Bloco | Itens (quantidade · nome · observação) | Valor |
|---|---|---|
| LinePBX | {ramais} Licenças de ramal · Para telefones IP e softphones / {agentes_voz} Licenças de agente · Call center no LinePBX Web / {servidores} Servidor em nuvem · Dedicado, para hospedar o sistema | `linepbx.valor_mensal` |
| Equipamentos · Em comodato | com quantidades: uma linha por tipo (Telefones IP, Headsets, Gateways). Sem quantidades: "— Telefones IP, headsets e gateways · Sem custo de compra para a sua empresa" | "Incluso · no valor do LinePBX" (não soma no total) |
| LineChat | {licencas} Licenças de atendente · Para a equipe que atende os canais / {canais} Canal de atendimento · Pode ser WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger | `linechat.valor_mensal` |
| SIP Trunk · Operadora VoiceNet | {canais} Canais simultâneos · Tronco SIP com minutagem ilimitada / {ddrs} DDRs · Para a portabilidade dos seus números | `voicenet.valor_mensal` |

- **Total mensal**: soma dos `valor_mensal` de LinePBX, LineChat e VoiceNet, com o valor por extenso.
- Nota fixa no fim: "Valores mensais com desconto aplicado."
- Com muitos itens, o script aperta os espaços sozinho pra nada encostar no rodapé.

### Condições e aceite
- Suporte e Validade são fixos. A validade diz: "Esta proposta vale por 10 (dez) dias a partir da emissão. Depois desse prazo, a Ingline poderá rever os valores e os detalhes da proposta."
- Desde 20/11/2026 a proposta não tem assinatura. Embaixo de Suporte e Validade, o script desenha, como na proposta da Line Móvel:
  - **COMO ASSINAR**: 3 cards numerados. "01 Proposta: Esta parte: soluções, valores e condições comerciais."; "02 Contrato e Anexo: As cláusulas e a tabela de SLA, logo depois desta página." (só LinePBX ou só LineChat: "02 Contrato: As cláusulas do serviço, logo depois desta página."); "03 Termo Único: No fim do contrato. Uma assinatura aprova a proposta e celebra o contrato." (em degradê).
  - Texto: "O aceite desta proposta e a assinatura do contrato são feitos juntos, no **Termo Único de Aprovação e Celebração Contratual**, no fim deste documento: Ingline e {cliente} assinam uma vez só, e a assinatura vale para a proposta e para o contrato."
  - **RESUMO DO QUE É ASSINADO**: 4 cards. Soluções (quantidade e nomes, como na capa); Ativação (valor final e "em {N}x de R$ {parcela}" ou "em parcela única"; isenta: "Isenta" e "valor cheio de R$ {cheio}"); Validade ("10 dias", "até {data_emissao + 10 dias}"); Total mensal (em degradê, "soma das mensalidades").

### Contrato: visual da proposta (desde 20/11/2026)
- O PDF do contrato é desenhado a partir do `.docx` preenchido, com as cores, as fontes (Inter e Nunito) e os elementos da proposta, como o contrato da Line Móvel:
  - abertura escura com a logo da Ingline, "INGLINE SYSTEMS · CONTRATO", o título do contrato e a pílula "Proposta {nº} · {cliente}";
  - logo abaixo do preâmbulo, os dados das partes em dois cards lado a lado (ver "Contrato: preâmbulo e quadros das partes");
  - cada cláusula com o número num círculo em degradê, "CLÁUSULA PRIMEIRA" (etc.) em roxo e o título em azul-escuro;
  - números dos itens (1.1, 2.3…) em azul e das alíneas (a, b…) em roxo; "Para a INGLINE..." e "Para a CONTRATANTE" em cards lado a lado;
  - tabelas de SLA com cabeçalho azul-escuro e linhas alternadas; no unificado, o Anexo Único abre página com bloco escuro próprio;
  - o Termo Único no fim.
- Cabeçalho de todas as páginas: logo da Ingline e "Proposta {nº} · {cliente}". Rodapé: "Ingline Sistemas e Tecnologia Ltda · CNPJ 48.088.001/0001-66" e "Página X de Y – Contrato LinePBX e LineChat" ("Contrato LinePBX" ou "Contrato LineChat" nos outros dois).
- O texto é o do `.docx`, palavra por palavra: o script confere e para com o erro "O texto do contrato no PDF não bate com o .docx" se faltar ou sobrar algo. A numeração dos contratos só LinePBX e só LineChat é a mesma que o Word mostra.
- O `.docx` sai junto, no layout do Word e com o mesmo texto, para ajustes.
- Precisa de Playwright e Chrome (já vêm no ambiente). Sem eles, o contrato sai no layout do Word e o resumo traz `"contrato_layout": "Word (LibreOffice)"` e um aviso.

### Contrato: preâmbulo e quadros das partes (desde 20/11/2026)
- Como no contrato da Line Móvel, o preâmbulo ficou curto e os dados de cada parte foram para dois quadros logo abaixo dele. No PDF, os quadros saem lado a lado, em cards; no `.docx`, um embaixo do outro.
- Quadro "CONTRATADA – PRESTADORA DE SERVIÇOS" (os 3 contratos): Empresa "INGLINE SISTEMAS E TECNOLOGIA LTDA", CNPJ "48.088.001/0001-66" e Endereço "Av. Luís Viana Filho, 6462, torre B, sala 507 — Paralela, Salvador — BA, CEP 41.730-101".
- Quadro da contratante: nos contratos só LinePBX e só LineChat, "DADOS DA EMPRESA CONTRATANTE", com Empresa ({razao_social}), CNPJ ({cnpj}) e Endereço ({endereco}). No unificado, "QUADRO DE IDENTIFICAÇÃO DA CONTRATANTE" (as cláusulas 21.2 e 23.1 citam esse quadro), com os mesmos três campos e mais "E-mail para comunicações" e "E-mail do setor financeiro"; a frase "A configuração técnica contratada e as condições comerciais constam da Proposta Técnico-Comercial..." vem logo depois dos quadros.
- Preâmbulo dos contratos só LinePBX e só LineChat: "Pelo presente instrumento particular de direito, INGLINE SISTEMAS E TECNOLOGIA LTDA, sociedade limitada, neste ato representada por seus procuradores legais, doravante denominada simplesmente como “CONTRATADA” ou “INGLINE”; e {razao_social}, neste ato representada por seus procuradores legais, doravante denominada simplesmente como “CONTRATANTE”; ambas qualificadas nos quadros abaixo:"
- Preâmbulo do unificado: "Pelo presente instrumento particular de direito, de um lado INGLINE SISTEMAS E TECNOLOGIA LTDA, sociedade limitada, qualificada no quadro abaixo, neste ato representada por seus procuradores legais, doravante denominada simplesmente "CONTRATADA" ou "INGLINE", e, de outro lado, a pessoa jurídica qualificada no Quadro de Identificação abaixo, neste ato representada por seus procuradores legais, doravante denominada simplesmente "CONTRATANTE":"
- Os parágrafos seguintes ("Poderão a INGLINE e a CONTRATANTE..." e "Assim, devidamente representadas...") não mudaram.

### Contrato: Termo Único (no fim do contrato)
- No lugar do fecho antigo ("E por estarem...", data, assinaturas e testemunhas), o script põe no fim do documento (no contrato unificado, depois do Anexo Único de SLA) o quadro do Termo Único, no padrão do da Line Móvel: faixa em degradê em cima, pílula "ACEITE DA PROPOSTA E ASSINATURA DO CONTRATO", título "TERMO ÚNICO DE APROVAÇÃO E CELEBRAÇÃO CONTRATUAL", texto justificado, data e as duas assinaturas.
- Texto: "Por este termo único, as Partes declaram estar de acordo com a **Proposta Comercial nº {numero_proposta}** e celebram o Contrato de Prestação de Serviços de Licenciamento e Cessão de Uso de Software, com o seu Anexo Único, nos termos e condições neles previstos. Esta assinatura vale, ao mesmo tempo, como aceite da proposta e como assinatura do contrato." (", com o seu Anexo Único," só no contrato unificado.)
- Depois do texto: "Salvador — BA, {data por extenso}." e as assinaturas da INGLINE SISTEMAS E TECNOLOGIA LTDA (CNPJ 48.088.001/0001-66, CONTRATADA) e da {razao_social} (CNPJ {cnpj}, CONTRATANTE). Sem testemunhas e sem campos de nome e cargo, como na Line Móvel.
- As testemunhas saíram também das cláusulas: "assinada pelas Partes e testemunhas" virou "assinada pelas Partes", e saiu "inclusive pelas testemunhas" (cláusulas 23.13 e 23.14 do unificado; 11.11 e 11.12 nos contratos só LinePBX e só LineChat).
- O quadro não se parte entre páginas. Vale para os 3 contratos Ingline, no PDF e no `.docx`; os documentos próprios da VoiceNet não mudaram.

---

## 4. Equipamentos em comodato: as 3 formas

| O usuário disse | No JSON | Resultado |
|---|---|---|
| nada sobre equipamentos | não inclua `comodato` | card e bloco com "Telefones IP, headsets e gateways", sem quantidade |
| as quantidades (ex.: 150 telefones, 20 headsets, 2 gateways) | `"comodato": {"telefones_ip": 150, "headsets": 20, "gateways": 2}` | uma linha por tipo, com quantidade. Informe só os tipos que o usuário passar |
| que não tem equipamento em comodato | `"comodato": false` | o card e o bloco somem |

O comodato só existe com LinePBX. Em proposta só de LineChat, ignore esse assunto.

---

## 5. Exemplos prontos (pedido → JSON → resultado)

Os dados abaixo são fictícios, só pra mostrar o formato. Em todos, os campos de contrato (`razao_social`, `cnpj`, `endereco`, e-mails) seguem o formato do `INSTRUCOES_DO_PROJETO.md`.

**Exemplo 1: completo** ("Clínica Exemplo, proposta EXE.001: LinePBX 170 ramais, 12 agentes, 1 servidor, R$ 2.690; LineChat 12 licenças e 1 canal, R$ 860,40; VoiceNet 30 canais e 100 DDRs, R$ 890; ativação de 6.000 por 5.000 em 2x.")
```json
"linepbx":  {"ramais": 170, "agentes_voz": 12, "servidores": 1, "valor_mensal": "2.690,00"},
"linechat": {"licencas": 12, "canais": 1, "valor_mensal": "860,40"},
"voicenet": {"canais": 30, "ddrs": 100, "valor_mensal": "890,00"},
"ativacao": {"valor_cheio": "6.000,00", "valor_final": "5.000,00", "parcelas": 2}
```
Resultado: 10 páginas, `contrato_linepbx_linechat.docx` (15 páginas), total mensal R$ 4.440,40, ativação R$ 5.000,00 em 2x de R$ 2.500,00.

**Exemplo 2: LinePBX sem call center, com quantidades de equipamento** ("Escritório Exemplo, EXE.002: 25 ramais, sem call center, 1 servidor, R$ 750; 20 telefones IP e 5 headsets em comodato; ativação R$ 2.500 à vista.")
```json
"linepbx":  {"ramais": 25, "agentes_voz": 0, "servidores": 1, "valor_mensal": "750,00",
             "comodato": {"telefones_ip": 20, "headsets": 5}},
"ativacao": {"valor_cheio": "2.500,00"}
```
Resultado: 7 páginas (sem LinePBX Web), `contrato_linepbx.docx` (9 páginas), total R$ 750,00, "Valor da ativação: … em parcela única."

**Exemplo 3: só LineChat com 3 canais** ("Loja Exemplo, EXE.003: LineChat 5 licenças e 3 canais, R$ 420; ativação de 1.500 por 1.200 em 3x.")
```json
"linechat": {"licencas": 5, "canais": 3, "valor_mensal": "420,00"},
"ativacao": {"valor_cheio": "1.500,00", "valor_final": "1.200,00", "parcelas": 3}
```
Resultado: 6 páginas (sem Infraestrutura), `contrato_linechat.docx` (7 páginas), total R$ 420,00, ativação em 3x de R$ 400,00.

**Exemplo 4: LinePBX + SIP Trunk, sem comodato e sem DDRs** ("Indústria Exemplo, EXE.004: 60 ramais, 8 agentes, 1 servidor, R$ 1.480, sem equipamento em comodato; VoiceNet 10 canais, R$ 390; ativação R$ 4.000 sem desconto.")
```json
"linepbx":  {"ramais": 60, "agentes_voz": 8, "servidores": 1, "valor_mensal": "1.480,00", "comodato": false},
"voicenet": {"canais": 10, "valor_mensal": "390,00"},
"ativacao": {"valor_cheio": "4.000,00", "valor_final": "4.000,00", "parcelas": 1}
```
Resultado: 9 páginas, `contrato_linepbx.docx`, total R$ 1.870,00, sem bloco de equipamentos e sem linha de DDRs.

---

**Exemplo 5: LinePBX + SIP Trunk, com os documentos próprios da VoiceNet** ("Clínica Exemplo 5, EXE.005: 40 ramais, 7 agentes, 1 servidor, R$ 1.200; VoiceNet BA-EXE.005, 30 canais e 100 DDRs vindos da Algar, de R$ 900 por R$ 749,90, ativação VoiceNet de R$ 1.500 isenta; ativação Ingline R$ 3.000.")
```json
"linepbx":  {"ramais": 40, "agentes_voz": 7, "servidores": 1, "valor_mensal": "1.200,00"},
"voicenet": {"numero_proposta": "BA-EXE.005", "canais": 30, "ddrs": 100, "valor_mensal": "749,90",
             "valor_mensal_cheio": "900,00", "operadora_doadora": "Algar Telecom",
             "ativacao": {"valor_cheio": "1.500,00", "valor_final": "ISENTO"}},
"ativacao": {"valor_cheio": "3.000,00"}
```
Resultado: proposta Ingline com 9 páginas + `contrato_linepbx.docx` (total R$ 1.949,90) e um segundo PDF, `PropostaContrato_VoiceNet_BA-EXE.005.pdf`, com proposta e contrato da VoiceNet (R$ 749,90, ativação ISENTO).

**Exemplo 6: ativação Ingline isenta** ("Clínica Exemplo 6, EXE.006: 40 ramais, 7 agentes, 1 servidor, R$ 1.200; LineChat 10 licenças e 1 canal, R$ 717; ativação de R$ 3.000 isenta.")
```json
"linepbx":  {"ramais": 40, "agentes_voz": 7, "servidores": 1, "valor_mensal": "1.200,00"},
"linechat": {"licencas": 10, "canais": 1, "valor_mensal": "717,00"},
"ativacao": {"valor_cheio": "3.000,00", "valor_final": "ISENTO"}
```
Resultado: 9 páginas, `contrato_linepbx_linechat.docx`, total R$ 1.917,00, ativação "ISENTO" no resumo do script; no Investimento, "De R$ 3.000,00" riscado, "Isenta" em destaque e "Condição especial: ativação isenta, sem nenhum custo (valor cheio de R$ 3.000,00)."

---

## 6. Conferência depois de gerar

O script imprime um resumo em JSON. Antes de responder ao usuário, confira:
- `modelo_contrato` bate com os produtos (seção 1).
- `paginas_proposta` e `sequencia` batem com a tabela de páginas (seção 1); `paginas_contrato` fica perto do número da seção 1.
- `total_mensal` = soma exata dos `valor_mensal` informados (o comodato não soma).
- `ativacao` = `valor_final` (ou o cheio, sem desconto; "ISENTO" quando a ativação é isenta).
- `contrato_layout` = "tema da proposta" e `contrato_palavras_conferidas` com um número (o texto do PDF bateu com o `.docx`). Se vier "Word (LibreOffice)" ou houver `avisos`, diga ao usuário que o contrato saiu no layout antigo e por quê.
- Se houver a chave `voicenet` no resumo, confira também o PDF da VoiceNet: total mensal e ativação.
- No contrato, o rodapé traz "Página X de Y – Contrato ..." e o cabeçalho "Proposta {numero_proposta} · {cliente}"; não pode sobrar `{{...}}` nem nome de outro cliente.
- No começo do contrato, o quadro da contratante traz a razão social, o CNPJ e o endereço do cliente (no unificado, também os e-mails).
- No fim do contrato, o Termo Único traz o número da proposta, a data, a razão social e o CNPJ do cliente.
- O que o usuário pediu e não tem campo no JSON (desconto na mensalidade, prazo diferente, outro produto) não entra na proposta. Avise o usuário em vez de improvisar.

---

## 7. O que não dá pra mudar por aqui

Estes textos ficam no modelo (`proposta_base.pdf`) ou no próprio script, e são iguais em todas as propostas:
- páginas "Quem é a Ingline", das soluções e de Infraestrutura (prints dos sistemas, fluxograma do LinePBX, recursos e integração com ERP/CRM);
- a frase de impacto da pág. 3 (Quem é a Ingline): "A tecnologia que faz sua operação evoluir e um suporte que está com a sua equipe em cada passo.";
- a lista "Quem já está com a gente" (pág. 3), nesta ordem: Grupo Labchecap, Clivale Mais, Hospital do Subúrbio, Larco Petróleo, Lojas Guaibim, Hospital Sotero, Hospital de Endoscopia Ramiro Mascarenhas, Clínica Humana, Clínica de Brotas, Cabral e Sousa, Curativos – Home Care, Gefpel – Auto Peças, Mercante Distribuidora, APAE, Clínica ADS, HCOE – Hospital de Olhos e, por último, "+100 empresas";
- o bloco "Grupo Line Soluções" (pág. 3, entre as Soluções e "Quem já está com a gente"): a logo pequena do Grupo Line à esquerda, no lugar do rótulo e sem fundo atrás, com as frases "Um grupo que cuida da comunicação corporativa de ponta a ponta." e "A telefonia em nuvem e o atendimento omnichannel são a parte que a Ingline resolve." ao lado, e embaixo as empresas do grupo em pílulas: Ingline Systems (em destaque), Line Móvel, VoiceNet Telecom, Macrophony e ConnycTel;
- na página Condições e aceite, os textos do "Como assinar" e do "Resumo do que é assinado" e, no fim do contrato, o texto do Termo Único (seção 3);
- o visual do contrato (seção 3);
- na página do LineChat, o card "CRM próprio" (controle de atividades, tarefas e projetos), no lugar do antigo "Vários atendentes no mesmo número", e os blocos "Integração com outros sistemas" e "WebChat" alinhados às colunas dos cards de cima;
- as 6 etapas da implantação, o prazo de 15 dias úteis, a gravação de 364 dias (até 100 GB), o suporte e a validade de 10 dias;
- as frases da seção 3 e as cláusulas do contrato.

Se o usuário pedir pra mudar algum desses textos, explique que isso muda o modelo de todas as propostas. Quem faz é o projeto de Marketing da Ingline, que gera um `proposta_base.pdf` e um `gerar_proposta.py` novos. Não edite o PDF nem o script por aqui.

---

## 8. Termos e cuidados
- Sempre "licenças": licenças de ramal, licenças de agente, licenças de atendente.
- O LinePBX Web é um módulo do LinePBX: tem página própria, mas não aparece na linha de produtos da capa.
- O SIP Trunk é apresentado como solução da Ingline. "Operadora VoiceNet" aparece só na linha do SIP Trunk nas mensalidades.
- A proposta não fala de "URA com IA".
- Valores: copie exatamente o que o usuário escreveu e nunca arredonde. O script formata e escreve por extenso.
