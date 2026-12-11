> Cópia levada para o Ingline Gestão em 10/12/2026. "A ficha" é a Ficha de Proposta do claude.ai (`ficha_proposta.html`, nesta pasta); no Gestão, o papel do Claude (`sample`) passa para a OpenAI, chamada pelo backend.

# Modelo do e-mail de envio da proposta (Ingline Systems)

Onde o e-mail é feito: a própria Ficha de Proposta (artifact "Ficha de Proposta Ingline e VoiceNet", https://claude.ai/artifact/AZtEpHKS53Jv19H78tgkSA) monta o e-mail na seção "E-mail de envio", com prévia editável e botão "Copiar e-mail formatado". A lógica abaixo está no JavaScript da ficha (função montarEmail). Mudou o texto do e-mail? Atualizar a ficha E este documento.
O Claude só escreve o e-mail à mão quando o pedido vier pelo chat sem a ficha; nesse caso, seguir este modelo e entregar com os títulos formatados (ver "Formatação").

Atualizado em 06/11/2026 para a proposta nova (campos numéricos, SIP Trunk dentro da proposta Ingline) em 11/11/2026 para a mensalidade com valor cheio e valor com desconto e em 20/11/2026 para o campo "Outras observações". Histórico em `claude/HISTORICO_DE_ALTERACOES.md`.

Opções da ficha (seção E-mail de envio):
- contato: nome usado na saudação
- saudacao: "bom dia" | "boa tarde" | "boa noite"
- tópicos: visita, comodato (mesma caixa do LinePBX), integração das confirmações automáticas com o ERP (+ nome do ERP), desconto, implantação, suporte, multa, clientes
- outras observações (`email.obs`): instruções livres para o Claude sobre o que os tópicos não cobrem.
- Botão "Gerar e-mail" (pedido do usuário, 20/11/2026): o e-mail só é montado no clique, com os tópicos marcados, os dados da ficha e as observações. A prévia fica vazia até lá, e copiar só funciona depois de gerar.
  - Sem observações: sai o modelo abaixo.
  - Com observações: a ficha manda o modelo montado e as instruções para o Claude (capacidade `sample` da ficha), que devolve o e-mail ajustado. Ele muda só o que as instruções pedem e não inventa nem altera valores, quantidades, nomes, prazos ou o número da proposta. O dado que falta (uma data, por exemplo) sai em amarelo, como os outros campos a preencher. A resposta passa por um filtro que deixa só as marcas do modelo (parágrafo, quebra, negrito, itálico, listas e os trechos em amarelo).
  - Se o Claude não puder ser chamado (outra visualização, limite de pedidos), sai só o modelo, e a mensagem avisa que as observações ficaram de fora.
  - Depois de gerado, mudar a ficha não muda o e-mail: aparece "A ficha mudou depois que o e-mail foi gerado". Gerar de novo depois de editar a prévia à mão pede um segundo clique. O e-mail gerado fica salvo no rascunho da ficha.
  - Pelo chat, sem a ficha: aplicar as observações ao texto base com as mesmas regras.
- A ficha da Line Móvel tem o mesmo "E-mail de envio", com o modelo dela (ver `claude/LINE_MOVEL.md`).

Regras
- {CLIENTE} = campo "cliente" (nome curto). {NUM} = numero_proposta. {NUM_VN} = número da proposta VoiceNet (sem ele, o geral).
- Seções de produto entram só para os produtos marcados. Nunca falar de produto que não está na proposta.
- Quantidades saem dos campos da ficha:
  - LinePBX: {ramais} = licenças de ramal; {agentes} = licenças de agente (só cita se for maior que 0).
  - LineChat: {licencas} = licenças de atendente; {canais} = canais de atendimento (padrão 1).
  - SIP Trunk: {canais_sip} e {ddrs} (DDRs só se informados).
- Comodato:
  - Desmarcado: tirar a frase do comodato, sem dizer nada no lugar.
  - Marcado sem quantidades: "Os telefones IP, headsets e gateways ficam em regime de comodato, ou seja, a {CLIENTE} não precisa investir em equipamentos."
  - Marcado com quantidades: "Os equipamentos (20 telefones IP, 5 headsets e 2 gateways) ficam em regime de comodato, ou seja, a {CLIENTE} não precisa investir em equipamentos."
- ERP marcado:
  - Com LineChat: na seção LineChat, depois do bullet "Automação de processos": "• Integração com o {ERP}: as confirmações automáticas de agendamento saem direto do {ERP}, sem trabalho manual da equipe."
  - Sem LineChat: frase ao fim da seção LinePBX: "Também está prevista a integração com o {ERP} para as confirmações automáticas de agendamento."
- visita desmarcada: 1º parágrafo vira "Agradecemos pela atenção e pelo interesse nas soluções da Ingline Systems." e, no fim, "Mais uma vez, muito obrigado pela atenção."
- Mensalidades: na ficha, LinePBX, LineChat e SIP Trunk têm "Valor cheio" (obrigatório) e "Valor com desconto" (opcional), igual à ativação. {valor} é o valor com desconto ou, vazio, o valor cheio.
- desconto marcado e valor com desconto menor que o cheio: "• LinePBX: de R$ {cheio} por R$ {valor} por mês" (vale também para LineChat, SIP Trunk e ativação). Sem isso: "• LinePBX: R$ {valor} por mês". Desde 10/12/2026 a proposta Ingline também mostra o valor cheio riscado (ver DESCONTO_NA_MENSALIDADE.md). Com os documentos da VoiceNet, o valor cheio do SIP Trunk também sai riscado na proposta da VoiceNet.
- SIP Trunk (dentro da proposta Ingline):
  - Seção "Telefonia SIP Trunk".
  - Nas condições: "• SIP Trunk: R$ {valor} por mês".
- Total mensal: soma de LinePBX + LineChat + SIP Trunk, quando há duas ou mais mensalidades. Ativação: "em N parcelas de R$ X" quando parcelas > 1, senão "em parcela única".
- Com os documentos próprios da VoiceNet (opção "Gerar também a proposta e o contrato próprios da VoiceNet"):
  - Abertura: "encaminhamos em anexo a Proposta Comercial {NUM} da Ingline Systems e a Proposta Comercial {NUM_VN} da VoiceNet Telecom, já com os respectivos contratos".
  - Na seção do SIP Trunk, a operadora doadora entre parênteses e "O serviço é prestado pela VoiceNet Telecom, que envia proposta e contrato próprios ({NUM_VN}), também em anexo."
  - Nas condições: "• Ativação VoiceNet: ..." (isenta quando for o caso) e "As propostas são válidas...".
- Só os documentos da VoiceNet (sem LinePBX nem LineChat): implantação, SLA, multa e clientes da Ingline ficam fora; assunto "Proposta Comercial {NUM_VN} – VoiceNet Telecom"; implantação em até 3 semanas.
- Tópico desmarcado = seção inteira fora.
- Assunto: "Proposta Comercial {NUM} – Ingline Systems".
- Campo faltando aparece como [trecho] em amarelo na prévia.
- O e-mail não fala de gravações.

Formatação
- Títulos das seções em negrito, tamanho 16 (16pt): "Plataforma de PABX IP – LinePBX", "Plataforma de Atendimento Omnichannel – LineChat", "Telefonia SIP Trunk", "Implantação: estamos com vocês em cada etapa", "Suporte e nível de serviço (SLA)", "Sem multa contratual", "Condições comerciais", "Clientes que confiam em nossas soluções", "Próximos passos". O resto do texto vai sem fonte definida, para pegar o padrão do e-mail do usuário.
- HTML: título = <p style="margin:18px 0 8px"><b><span style="font-size:16pt">Título</span></b></p>; parágrafo = <p style="margin:0 0 12px">; bullets "• " separados por <br> dentro do mesmo parágrafo.

Texto base

Olá, {contato}, {saudacao}!!
Tudo bem?

[visita] Queremos começar agradecendo pela visita de hoje e por toda a atenção que você nos dedicou. Foi muito bom conhecer vocês e entender de perto a rotina da {CLIENTE}. Saímos da conversa ainda mais animados com a possibilidade de caminharmos juntos.

Como combinado, encaminhamos em anexo a Proposta Comercial {NUM} da Ingline Systems, já com o respectivo contrato. Abaixo, resumimos os principais pontos.

[linepbx] Plataforma de PABX IP – LinePBX

A proposta contempla {ramais} ramais corporativos [e {agentes} posições de agentes de Call Center (voz)]. [comodato] Os telefones IP, headsets e gateways ficam em regime de comodato, ou seja, a {CLIENTE} não precisa investir em equipamentos. [/comodato] Entre os principais benefícios:

• Comunicação unificada: recepção, setores e Call Center se falam de forma rápida e eficiente, agilizando o atendimento aos pacientes.
• Mobilidade: os ramais funcionam de qualquer lugar, por telefone IP ou softphone no computador.
• Solução escalável e segura: a estrutura cresce junto com a clínica, sem complicação.

[linechat] Plataforma de Atendimento Omnichannel – LineChat

A proposta contempla {licencas} licenças de atendente e {canais} canal(is) de atendimento (WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger), com recursos como:

• Atendimento 24/7: os pacientes são atendidos a qualquer hora, inclusive fora do expediente.
• Automação de processos: fluxos automáticos para agendamentos, confirmações, pré-consultas, lembretes e pós-atendimento, reduzindo a carga da equipe.
[integracao_erp] • Integração com o {ERP}: as confirmações automáticas de agendamento saem direto do {ERP}, sem trabalho manual da equipe.
• Integração com CRM: acompanhamento completo de cada solicitação e interação dos pacientes.
• Relatórios gerenciais: indicadores como TMA (Tempo Médio de Atendimento) e TME (Tempo Médio de Espera) para acompanhar a performance da equipe.
• Multicanal: WhatsApp, Instagram Direct e Facebook Messenger centralizados em um único ambiente.

[sip_trunk] Telefonia SIP Trunk

A proposta inclui o SIP Trunk com {canais_sip} canais simultâneos [e {ddrs} números DDR para a portabilidade] [(hoje na {operadora})], com minutagem ilimitada: a conta não muda com o volume de ligações. [documentos VoiceNet] O serviço é prestado pela VoiceNet Telecom, que envia proposta e contrato próprios ({NUM_VN}), também em anexo.

[implantacao] Implantação: estamos com vocês em cada etapa

• Antes: liberamos a plataforma com antecedência para que a equipe possa usar e testar com calma, começando a operação com segurança desde o primeiro dia.
• Durante: uma ou duas pessoas da nossa equipe ficam presencialmente na {CLIENTE} acompanhando a entrada em funcionamento e ajustando na hora ramais, filas e fluxos de atendimento.
• Depois: seguimos ao lado de vocês pelo tempo que for necessário, até a equipe estar totalmente à vontade com as ferramentas.
O prazo estimado de implantação é de até 15 dias úteis a partir da assinatura do contrato.

[suporte] Suporte e nível de serviço (SLA)

Nosso suporte é feito de forma remota e também presencial sempre que necessário, e o deslocamento da nossa equipe em Salvador é por nossa conta. Manutenção e suporte já estão incluídos na mensalidade, sem nenhum custo extra. Os prazos ficam garantidos em contrato:

• Ocorrências críticas (por exemplo, sistema parado): primeiro atendimento em até 10 minutos e solução em até 4 horas, 24 horas por dia, 7 dias por semana.
• Alta prioridade (falhas parciais): atendimento em até 30 minutos e solução em até 6 horas, também 24/7.
• Solicitações do dia a dia (novos ramais, ajustes em fluxos e URA): atendimento em até 30 minutos e solução em até 24 horas, de segunda a sábado, das 6h às 22h.
Além disso, trabalhamos com meta de disponibilidade de 99,5% ao mês para as plataformas.

[multa] Sem multa contratual
Nosso contrato não tem multa por cancelamento. Se em algum momento a {CLIENTE} decidir encerrar, basta nos avisar com 60 dias de antecedência, sem taxas adicionais. Acreditamos que um cliente deve ficar pela qualidade do serviço, e não por uma cláusula.

Condições comerciais
• LinePBX: R$ {valor} por mês
• LineChat: R$ {valor} por mês
• SIP Trunk: R$ {valor} por mês
• Total mensal: R$ {total}
• Ativação: R$ {ativacao}, em {parcelas} parcelas de R$ {parcela}
[documentos VoiceNet] • Ativação VoiceNet: isenta | R$ {ativacao_vn}
A proposta é válida por 10 dias a partir da emissão.

[clientes] Clientes que confiam em nossas soluções
A Ingline Systems já atende diversos clientes, entre eles: Labchecap, Clínica de Brotas, Clínica ADS, Clínica Humana, Mercante & Rofe Distribuidora, Mais Saúde, ClivaleMais Pro Saúde, Avanço Distribuidora, Mercante Distribuidora, CMR Pharma, Casa Dez, Hospital HCOE, Maris Distribuidora, JDR, Cabral & Sousa, Apae - Bahia, Clínica Eliz, Clínica da Graça, Oftalmocenter, Distribuidora São Roque, Cedep Distribuidora, Lojas Guaibim, Casa+Facil e Grupo Ramiro Campelo.
(Esta lista é a do e-mail e é diferente da lista "Quem já está com a gente" da proposta.)

Próximos passos
Ficamos à inteira disposição para esclarecer qualquer dúvida ou marcar uma nova conversa, presencial ou on-line. Mais uma vez, muito obrigado pela atenção e pela receptividade de hoje. Será uma alegria ter a {CLIENTE} entre os nossos clientes!

Um grande abraço,
