# Gerador de Propostas e Contratos dentro do Ingline Gestão

Quero uma página no Ingline Gestão para fazer as propostas comerciais da Ingline. Hoje eu faço isso numa ficha publicada no claude.ai, em outro projeto ("Luan - Propostas"). Este texto e o pacote anexado (`Gerador_de_Propostas_Ingline_Gestao_v2.zip`) trazem tudo o que você precisa: o gerador que monta o PDF, os modelos, a ficha de hoje como referência, as regras de cada campo e exemplos com o resultado esperado.

## 0. Antes de programar

1. Leia este texto inteiro e abra o pacote:
   - `gerador/`: o script `gerar_proposta.py`, o PDF base e os 5 contratos `.docx`. É o que roda no servidor.
   - `referencia/ficha_proposta.html`: a ficha que eu uso hoje, num arquivo só. Ela é a referência de campos, validações, resumo e e-mail.
   - `referencia/GUIA_DA_PROPOSTA.md`: o que cada campo muda em cada página do PDF.
   - `referencia/DESCONTO_NA_MENSALIDADE.md`: regra mais nova do desconto na mensalidade. Onde o guia disser outra coisa sobre o valor mensal cheio, vale este arquivo.
   - `referencia/modelo_email_proposta.md`: texto e regras do e-mail de envio.
   - `exemplos/`: 7 pedidos em JSON e, em `exemplos/saida_de_referencia/`, os PDFs que eles geram hoje.
2. Olhe o código atual do Gestão: stack, login e papéis, cadastro de clientes, layout e deploy. Pelo que sei, é Node, React e Postgres em Docker numa VPS, mas confirme no código.
3. Me apresente um plano curto antes de programar: onde fica a página no menu, como o gerador roda no servidor, as tabelas novas e as fases. Mande as dúvidas numa mensagem só.
4. Se houver no projeto alguma coisa do pacote antigo, de 31/10/2026 (`Gerador_de_Propostas_para_Ingline_Gestao.zip`, `LEIA-ME_gerador_de_propostas.md`, campos `itens` ou `condicao_especial`, fontes baixadas do npm, proposta base de 12 páginas), descarte. Vale este pacote.

## 1. Regra principal: quem faz o documento é o script

- O PDF da proposta + contrato e o `.docx` do contrato saem sempre do `gerar_proposta.py`, sem mudança. Ele faz tudo sozinho:
  - valores por extenso, totais, parcelas e textos de desconto e isenção;
  - capa e páginas das soluções contratadas;
  - escolha do contrato e preenchimento dos dados do cliente;
  - o contrato no visual da proposta, conferido palavra por palavra com o `.docx`;
  - o Termo Único de aceite;
  - a proposta e o contrato próprios da VoiceNet.
- Não recrie a proposta nem o contrato em React, HTML ou outra biblioteca de PDF. Não reescreva nem "melhore" o script. Se ele der erro, mostre a mensagem dele na tela.
- **A chave da OpenAI (ChatGPT) não gera a proposta.** O documento é um contrato: ele não pode variar de uma geração para outra, nem ter valor ou cláusula reescritos por IA. A chave entra só em dois lugares:
  1. no e-mail de envio, quando eu escrever "Outras observações" (seção 6);
  2. opcional, numa segunda fase: colar um texto (WhatsApp, e-mail, cartão CNPJ) e preencher os campos para eu conferir (seção 7).
- A chave fica só no servidor (variável de ambiente, por exemplo `OPENAI_API_KEY`, e o modelo em `OPENAI_MODEL`). Nunca vai para o navegador.

## 2. Como o gerador roda no servidor

### Execução
```
python3 gerar_proposta.py dados.json pasta_saida
```
- **Sucesso:** código de saída 0. O stdout traz um JSON com o resumo, por exemplo:
  ```json
  {"pdf": ".../PropostaContrato_Ingline_EXE.001.pdf", "contrato_docx": ".../PropostaContrato_Ingline_EXE.001.docx",
   "modelo_contrato": "contrato_linepbx_linechat.docx", "paginas_proposta": 10, "paginas_contrato": 15,
   "contrato_layout": "tema da proposta", "contrato_palavras_conferidas": 6869,
   "sequencia": ["capa", "..."], "total_mensal": "R$ 4.440,40", "ativacao": "R$ 5.000,00"}
  ```
  - Com os documentos da VoiceNet, vem a chave `voicenet` com o `pdf`, o `contrato_docx` e o resumo da VoiceNet.
  - Às vezes vem também `avisos`.
  - Se `contrato_layout` vier `"Word (LibreOffice)"`, o Chrome falhou no servidor. O contrato saiu no layout antigo: mostre o aviso em destaque.
- **Erro de dados:** código de saída 1. A última linha do stderr é a mensagem em português, por exemplo `ValueError: Campo obrigatório vazio: cnpj`. Mostre o texto depois de `ValueError: ` para o usuário.
- **Tempo:** de 1 a 4 segundos por proposta, medido no ambiente onde o script é testado hoje.
- **Arquivos:** o script procura os modelos primeiro na pasta dele. Deixe `gerar_proposta.py`, `proposta_base.pdf` e os 5 `.docx` juntos na mesma pasta, por exemplo num volume `/modelos`.
- **Por geração:** crie uma pasta temporária própria, com o `dados.json` e a saída.
- **Rede:** o script não precisa de internet. O Chrome sem interface tenta falar com `accounts.google.com` em segundo plano; pode bloquear, não faz falta.

### Dependências (versões em que foi testado)
- Python 3.13: `pypdf` 6.17, `reportlab` 5.0, `lxml` 6.1, `fonttools` 4.67, `playwright` 1.63 e o Chromium dele (`playwright install --with-deps chromium`). O script já abre o Chrome com `--no-sandbox`.
- LibreOffice 24.2 (`soffice` no PATH): converte os documentos da VoiceNet em PDF. Também serve de reserva se o Chrome falhar.
- Fontes do sistema, para os `.docx` da VoiceNet saírem iguais aos de hoje:
  - Montserrat, do Google Fonts (licença OFL);
  - `fonts-liberation` (no lugar de Arial e Times New Roman);
  - `fonts-crosextra-carlito` (no lugar de Calibri);
  - `fonts-inter`.
  - As fontes da proposta e do contrato da Ingline já vêm dentro do `proposta_base.pdf`.
- Sugestão: um serviço Python próprio, num contêiner na rede interna (a imagem `mcr.microsoft.com/playwright/python` já traz Python e Chromium; falta o LibreOffice e as fontes). O backend chama esse serviço; ele não fica exposto para fora. Se preferir, chame o script direto do backend Node, desde que a imagem tenha tudo acima.
- **Uma geração por vez:** use uma fila ou trava. Duas conversões do LibreOffice ao mesmo tempo, com o mesmo perfil, falham.

### Modelos com versão
- O gerador e os modelos continuam mudando no projeto "Luan - Propostas". Quando mudarem, eu trago um pacote novo, com o `gerador/VERSAO.txt` (sha256 de cada arquivo).
- Faça uma tela na Administração para subir a versão nova dos arquivos de `gerador/`:
  - mostrar a versão ativa (data e sha256);
  - antes de ativar, rodar o `exemplos/exemplo1_completo.json` como teste;
  - guardar a versão anterior, para poder voltar;
  - registrar, em cada proposta gerada, com qual versão ela saiu.

## 3. A página "Nova proposta": campos e comportamento

Copie a ficha (`referencia/ficha_proposta.html`): mesmos campos, textos de ajuda, validações e resumo, no visual do Gestão. Abaixo está o essencial. Na dúvida, vale o que a ficha faz.

**Cliente**
- **Nº da proposta\***: texto livre. Hoje é `SIGLA.NNN` (ex.: `PDS.004`); vai na capa e no nome do arquivo.
- **Data de emissão**: padrão hoje. Vai em DD/MM/AAAA no JSON.
- **Nome curto do cliente**: capa, rodapé e cabeçalho do contrato. Vazio: usa a razão social e avisa.
- **Razão social\***.
- **CNPJ\***:
  - colando só os números, a máscara entra sozinha;
  - aceita o CNPJ alfanumérico;
  - confere o dígito verificador (função `cnpjValido` da ficha). Se não conferir, é aviso, não bloqueia.
- **Endereço\***: com bairro, cidade, UF e CEP.
- **E-mail de comunicações** e **E-mail financeiro**:
  - financeiro vazio: usa o de comunicações;
  - sem o de comunicações, o contrato sai com "-" e a página avisa.
- Pré-preencha esses campos com o cadastro do cliente no Gestão (nome fantasia ou apelido vira o nome curto), sempre editáveis.

**Produtos** (caixas de marcar; cada seção só aparece com o produto marcado): LinePBX, LineChat e SIP Trunk. É preciso marcar LinePBX ou LineChat. Só o SIP Trunk vale apenas com os documentos próprios da VoiceNet.

**LinePBX**
- Licenças de ramal\* (inteiro > 0).
- Licenças de agente: 0 tira a linha e a página do call center.
- Servidores em nuvem: padrão 1; 0 tira o card e a linha, com aviso.
- **Equipamentos em comodato**: caixa marcada por padrão.
  - Desmarcada: os equipamentos saem da proposta (`"comodato": false`).
  - Marcada: quantidades opcionais de Telefones IP, Headsets e Gateways. Vão só as maiores que 0; sem nenhuma, o campo não vai.
- **Mensalidade**: "Valor cheio\*" e "Valor com desconto" (opcional; vazio, cobra o cheio).

**LineChat**
- Licenças de atendente\*.
- Canais de atendimento: padrão 1. Cada canal pode ser WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger.
- **Mensalidade**: igual à do LinePBX.

**Ativação do Sistema** (aparece com LinePBX ou LineChat; o nome é esse porque cobre os dois sistemas)
- Valor cheio\*.
- Valor com desconto: opcional.
- Caixa **"Isentar a ativação"**: esconde o desconto e as parcelas e manda `"valor_final": "ISENTO"`. Digitar "ISENTO" no desconto vale o mesmo.
- Parcelas: padrão 1.

**SIP Trunk (VoiceNet)**
- Canais simultâneos\*.
- DDRs: opcional.
- **Mensalidade**: igual à do LinePBX.
- Caixa **"Gerar também a proposta e o contrato próprios da VoiceNet"**: saem num segundo PDF. Marcada, abre:
  - Nº da proposta VoiceNet: vazio, usa o geral. Ex.: `BA-PDS.001`.
  - Operadora doadora\*.
  - DDRs passam a ser obrigatórios.
  - Ativação da VoiceNet: valor cheio\*, "Isentar a ativação", valor com desconto (aceita "ISENTO") e parcelas.
  - Aviso quando as duas ativações são cobradas, porque a da Ingline já cobre o tronco SIP.

**Valores em dinheiro** (mesma leitura do `num()` do script; está na ficha)
- Aceita `1673`, `1673.00`, `1.673,00` e `R$ 1.673,00`.
- `1.673` sem vírgula é lido como R$ 1,67. A tela avisa ao lado: "Vai ser lido como R$ 1,67. Se for milhar, escreva 1.673,00."
- Embaixo de cada valor, mostre "Lido como R$ X".
- Mande para o gerador exatamente o texto digitado. Nunca arredonde nem reformate.

**Resumo lateral** (fixo ao lado do formulário, como na ficha)
- Status "Falta N itens" / "Pronto para gerar".
- A lista do que falta: bloqueia o botão de gerar.
- A lista de avisos: não bloqueia.
- Contrato que vai ser usado (LinePBX + LineChat, LinePBX ou LineChat) e número de páginas da proposta (função `paginasIngline`).
- Comodato, mensalidades de cada produto (com o cheio riscado quando há desconto), total mensal, ativação e forma de pagamento.
- Nome dos arquivos que vão sair: `PropostaContrato_Ingline_<nº>.pdf` e, com os documentos da VoiceNet, `PropostaContrato_VoiceNet_<nº>.pdf`.
- Os botões.

## 4. Do formulário para o JSON (regras exatas)

Porte a função `build()` da ficha (com `dinheiro`, `mensal`, `num`, `milhar`, `toInt`, `ehIsento`, `cnpjValido` e `cnpjMask`). Valide no front, para o resumo, e de novo no backend antes de gerar. Formato:

```json
{
  "numero_proposta": "DCH.001",
  "cliente": "Nome curto",
  "razao_social": "NOME EMPRESARIAL LTDA",
  "cnpj": "00.000.000/0001-00",
  "endereco": "Rua X, 123, Bairro, Salvador - BA, CEP 00000-000",
  "email_comunicacoes": "contato@cliente.com.br",
  "email_financeiro": "financeiro@cliente.com.br",
  "data_emissao": "10/12/2026",
  "linepbx":  {"ramais": 70, "agentes_voz": 10, "servidores": 1, "valor_mensal": "1.673,00", "valor_mensal_cheio": "1.900,00",
               "comodato": {"telefones_ip": 150, "headsets": 20, "gateways": 2}},
  "linechat": {"licencas": 10, "canais": 1, "valor_mensal": "717,00"},
  "voicenet": {"canais": 30, "ddrs": 100, "valor_mensal": "749,90"},
  "ativacao": {"valor_cheio": "5.000,00", "valor_final": "3.000,00", "parcelas": 3}
}
```

**Geral**
- Produto não marcado: a chave sai inteira.
- `cliente` = nome curto ou, vazio, a razão social.
- `email_financeiro` só vai se preenchido.

**Mensalidade** (de cada produto)
- `valor_mensal` = valor com desconto ou, se vazio, o cheio.
- `valor_mensal_cheio` = o cheio, e só quando há desconto menor que ele. Aí a proposta mostra "De R$ cheio" riscado na tabela e no total.
- Erro se faltar o cheio ou se o desconto for 0.
- Aviso se o desconto for maior que o cheio.

**Ativação Ingline**
- `valor_cheio` sempre.
- `valor_final` só se houver desconto, ou `"ISENTO"`.
- `parcelas` só se for maior que 1. Isenta: sem parcelas.

**VoiceNet**
- Dentro da proposta Ingline: `canais`, `ddrs` (se > 0) e `valor_mensal` (e `valor_mensal_cheio` com desconto).
- Com os documentos próprios, acrescente:
  - `numero_proposta`, se preenchido;
  - `operadora_doadora`;
  - `ativacao`, com `valor_cheio`, `valor_final` (valor ou `"ISENTO"`) e `parcelas` (só se > 1).

**Campos que não existem mais e o script recusa:** `itens` e `condicao_especial`.

## 5. Gerar, ver o resultado e atualizar

- **"Gerar proposta"**: bloqueado enquanto faltar item. O backend:
  1. valida;
  2. grava o JSON;
  3. chama o gerador;
  4. guarda os arquivos (no volume ou no armazenamento que o Gestão já usa);
  5. devolve o resumo.
- **Resultado na própria página:**
  - prévia do PDF;
  - botões para baixar o PDF e o `.docx` (os da VoiceNet também, quando houver);
  - o resumo do script: contrato usado, páginas, total mensal, ativação e avisos.
  - A mensagem de erro do script, quando houver, aparece ali, em português.
- **Atualizar uma proposta:** abrir, mudar os campos e gerar de novo. Isso cria uma versão nova (v2, v3...) sem apagar a anterior. Como o nome do arquivo é sempre o mesmo para o mesmo número, guarde cada versão na sua própria pasta.
- **Lista de propostas:** número, cliente, produtos, total mensal, data, versão, quem fez e status. Status sugeridos (confirme comigo): rascunho, gerada, enviada, aceita, perdida.
- **Rascunho salvo no servidor** enquanto eu preencho (na ficha de hoje fica no navegador), e botão "Limpar".
- **Permissão:** papel Comercial (confirme com o que o Gestão já tem).

## 6. E-mail de envio (na mesma página)

- Porte a função `montarEmail` da ficha, com as regras de `referencia/modelo_email_proposta.md`. O texto tem que sair igual ao da ficha para os mesmos dados.
- **Opções:**
  - nome do contato\*;
  - saudação: bom dia, boa tarde ou boa noite;
  - tópicos, com o padrão entre parênteses:
    - agradecer a visita (marcado);
    - equipamentos em comodato (é a mesma caixa do LinePBX);
    - integração das confirmações automáticas com o ERP (desmarcado; marcado, pede o "Nome do ERP\*");
    - mostrar o valor cheio junto do valor com desconto (marcado);
    - implantação, suporte e SLA, sem multa e clientes (todos marcados);
  - **"Outras observações"**: texto livre.
- **"Gerar e-mail":** o e-mail só é montado no clique. A prévia fica vazia até lá e pode ser editada.
- **Copiar:**
  - "Copiar e-mail formatado" copia como HTML e texto juntos (`ClipboardItem` com `text/html` e `text/plain`), com os títulos em negrito 16 pt e o resto sem fonte definida;
  - "Copiar assunto" copia só o assunto.
- **Sem observações:** sai o modelo, sem IA.
- **Com observações:** o backend chama a OpenAI.
  - O pedido é o mesmo da função `promptObs` da ficha: o modelo montado + as instruções.
  - Regras do pedido: mudar só o que as instruções pedem; não inventar nem alterar valores, quantidades, nomes, prazos ou o número da proposta; dado que falta vira `<span class="ph">[o que falta]</span>`; responder só com o HTML.
  - Use temperatura baixa e tempo limite.
  - Limpe a resposta com as mesmas regras da `limparHtmlEmail`: só `p`, `br`, `b`, `strong`, `i`, `em`, `u`, `span.ph`, `ul`, `ol`, `li` e `div`; `style` sem `url()`.
  - Se falhar, sai o modelo e a página avisa que as observações ficaram de fora.
- **Ficha mudou depois:** mudar a proposta depois de gerar o e-mail não muda o e-mail; aparece o aviso "A ficha mudou depois que o e-mail foi gerado".
- **Edição manual:** gerar de novo depois de editar a prévia à mão pede um segundo clique.
- O trecho que falta aparece em amarelo.
- Assunto: "Proposta Comercial {nº} – Ingline Systems".
- O e-mail nunca fala de produto que não está na proposta, nem de gravações.

## 7. Opcional, segunda fase: "Preencher com IA"

- Eu colo um texto e o backend pede para a OpenAI devolver os campos da página em JSON (saída estruturada, com o mesmo formato do formulário). Exemplo de texto: "00.793.490/0001-20 / CDTO - CLINICA DE DIAGNOSE... / Rua Senador Theotonio Vilela 190 ... Salvador BA 40279-435".
- A página preenche e destaca o que foi preenchido, para eu conferir. Nunca gera a proposta direto.
- Campo que não está no texto fica vazio, sem inventar. O CNPJ passa pela mesma conferência do dígito.

## 8. Critérios de aceite

1. No servidor, rodar os 7 exemplos de `exemplos/` e obter:

| Exemplo | Contrato | Páginas (proposta + contrato) | Total mensal | Ativação |
|---|---|---|---|---|
| 1 completo | contrato_linepbx_linechat.docx | 10 + 15 | R$ 4.440,40 | R$ 5.000,00 |
| 2 LinePBX com comodato | contrato_linepbx.docx | 7 + 9 | R$ 750,00 | R$ 2.500,00 |
| 3 só LineChat | contrato_linechat.docx | 6 + 7 | R$ 420,00 | R$ 1.200,00 |
| 4 sem comodato | contrato_linepbx.docx | 9 + 9 | R$ 1.870,00 | R$ 4.000,00 |
| 5 com documentos da VoiceNet | contrato_linepbx.docx | 9 + 9, e o PDF da VoiceNet (R$ 749,90, ativação ISENTO) | R$ 1.949,90 | R$ 3.000,00 |
| 6 ativação isenta | contrato_linepbx_linechat.docx | 9 + 15 | R$ 1.917,00 | ISENTO |
| 7 desconto na mensalidade | contrato_linepbx_linechat.docx | 10 + 15 | R$ 4.440,40 | R$ 5.000,00 |

   Em todos:
   - `contrato_layout` = `"tema da proposta"`, sem `avisos`;
   - os PDFs iguais aos de `exemplos/saida_de_referencia/` quando abertos lado a lado.
2. Com o CNPJ vazio, a página mostra "Campo obrigatório vazio: cnpj".
3. O JSON que a página monta é igual ao que a ficha monta para os mesmos campos. Teste pelo menos: com e sem desconto na mensalidade, comodato com e sem quantidades e desmarcado, ativação isenta, e SIP Trunk com e sem os documentos da VoiceNet.
4. O e-mail sem observações sai igual ao da ficha para os mesmos dados.
5. A chave da OpenAI não aparece em nenhuma resposta para o navegador.

## 9. O que não fazer

- Não mudar textos, layout ou cláusulas da proposta e do contrato. Isso é feito nos projetos de Marketing e de Propostas e chega aqui como pacote novo.
- Não trocar o PDF base, as fontes ou os `.docx` por outros, nem editar o script.
- Não arredondar nem reformatar valores antes de mandar para o gerador.
- Line Móvel (outra empresa do grupo) tem gerador próprio e fica fora desta fase.
