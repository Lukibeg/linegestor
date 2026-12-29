/**
 * A IA NAS PROPOSTAS DO COMERCIAL (2.6.1, decisão 0074).
 *
 * - **A conversa** (o pedido do Luan, 18/12: "eu quero que ela possa alterar qualquer coisa, entendeu? Desde que eu mande.
 *   Inclusive a estrutura de como é feita a proposta"): ele escreve o pedido; a IA trabalha numa pasta do contêiner das propostas
 *   (a cópia do gerador desta proposta, sem internet e sem banco), com ferramentas — ler, buscar, trocar trecho, escrever, rodar
 *   Python, mudar a ficha, gerar e ver as páginas — e responde. O laço e a chave ficam aqui; a pasta, lá. A regra do pacote
 *   ("nunca ajuste a proposta à mão") não vale para o que ele pede aqui: foi ele quem tirou.
 * - **O resultado** (os arquivos gerados e o gerador ajustado) fica guardado com o pedido até ele **Aplicar** (vira uma versão, e
 *   a proposta passa a guardar o gerador ajustado: o Gerar da ficha usa também) ou **Descartar**. O pedido seguinte continua do
 *   último resultado ainda não aplicado; só o último pronto se aplica.
 * - **A ficha**: valores e quantidades mudam pela ficha (a ferramenta mudar_ficha), para a ficha e o PDF não se desencontrarem; o
 *   número da proposta é sempre a pessoa quem escreve. Aplicar com a ficha mudada depois do pedido: se a IA mexeu na ficha,
 *   recusa; se não, aplica o gerador ajustado e gera de novo com a ficha de agora.
 * - **A IA é a da base** (Administração › Ajustes › IA da base: o provedor, a chave no cofre, o modelo). Desligada lá, desligada
 *   aqui. O uso conta no mês ("propostas"). Um pedido por vez em cada proposta, 20 por pessoa por hora, 40 voltas e 8 minutos.
 * - **As observações do e-mail** (o PROMPT do pacote, §6) e o **Preencher com IA** (§7) também moram aqui.
 *
 * Quem pode: o mesmo de gerar (o Comercial e trabalhar as negociações). Ver a conversa, quem vê a proposta.
 */
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, max, ne } from 'drizzle-orm';
import { newId, proposalAiTurns, proposalVersions, proposals, type Db } from '@gestor/db';
import {
  FichaDaPropostaSchema, aplicarCamposNaFicha, diaEmBrasilia, jsonDaResposta, limparHtmlDoEmail, montarProposta, pedidoDasObservacoes, pedidoDoPreenchimento,
  produtosDaFicha, type ArquivoDaProposta, type DadosDaProposta, type FichaDaProposta, type PedidoDaConversa, type ResultadoDoPreenchimento,
  type SituacaoDoPedido,
} from '@gestor/shared';
import { BadRequest, Conflict, NotFound } from '../plugins/errors.js';
import { iaDasPropostas, situacaoIa, type FerramentaDoAgente, type IaDasPropostas, type MensagemDoAgente } from './baseIa.js';
import {
  exigirDoGestao, exigirTrabalhar, exigirVer, ferramentasDeAgora, fichaDaLinha, gerar as gerarPelaFicha, ler, lerAjustes, levarAoCard, linhaOu404, nomesDasPessoas, soOPdf,
  type AjusteDoGerador, type ArquivoDoAjuste, type ArquivoGerado, type ArquivoGuardado,
} from './propostas.js';
import type { Ator } from './atendimento/contexto.js';

type App = FastifyInstance;
type Turno = typeof proposalAiTurns.$inferSelect;
type Linha = typeof proposals.$inferSelect;

const MAX_VOLTAS = 40;
const MAX_MS = 8 * 60_000;
const PARADO_MS = 15 * 60_000;
const POR_HORA = 20;
const MAX_TOKENS = 8000;

// ---------- os pedidos rodando (em segundo plano) ----------

const rodando = new Map<string, Promise<void>>();
/** Para os testes: espera as conversas em andamento terminarem. */
export async function esperarConversas() {
  while (rodando.size) await Promise.allSettled([...rodando.values()]);
}
const usos = new Map<string, number[]>();
function conferirLimite(userId: string) {
  const agora = Date.now();
  const lista = (usos.get(userId) ?? []).filter((t) => agora - t < 3_600_000);
  if (lista.length >= POR_HORA) throw new BadRequest(`Você já fez ${POR_HORA} pedidos à IA das propostas na última hora. Espere um pouco e tente de novo.`);
  lista.push(agora);
  usos.set(userId, lista);
}

// ---------- o que a tela vê ----------

const hashDaFicha = (f: FichaDaProposta) => createHash('sha256').update(JSON.stringify(FichaDaPropostaSchema.parse(f))).digest('hex');
const nomesDosAjustes = (m: unknown) => ((Array.isArray(m) ? m : []) as ArquivoDoAjuste[]).map((a) => a.nome).sort();
const urlDoArquivo = (propostaId: string, turnoId: string, arquivoId: string) => `comercial/propostas/${propostaId}/conversa/${turnoId}/arquivos/${arquivoId}`;

function paraTela(t: Turno, nomes: Map<string, string>, versoes: Map<string, number>): PedidoDaConversa {
  const resumo = (t.summary ?? null) as { total_mensal?: string; ativacao?: string } | null;
  return {
    id: t.id, n: t.n, texto: t.request, situacao: t.status as SituacaoDoPedido, resposta: t.answer, passos: (t.steps ?? []) as string[],
    arquivos: soOPdf((t.files ?? []) as ArquivoGuardado[]).map(({ caminho: _c, ...a }) => ({ ...a, url: urlDoArquivo(t.proposalId, t.id, a.id) })),
    ajustes: nomesDosAjustes(t.aiFiles), mudouFicha: t.formChanged,
    resumo: resumo ? { total_mensal: resumo.total_mensal, ativacao: resumo.ativacao } : null,
    erro: t.error, versao: t.versionId ? versoes.get(t.versionId) ?? null : null,
    por: t.createdById ? nomes.get(t.createdById) ?? null : null, em: t.createdAt.toISOString(), fim: t.finishedAt?.toISOString() ?? null,
  };
}

export async function conversa(db: Db, ator: Ator, id: string) {
  exigirVer(ator);
  await linhaOu404(db, id);
  // o pedido "trabalhando" que ninguém está rodando há 15 minutos parou no meio (o sistema reiniciou)
  const ts = await db.select().from(proposalAiTurns).where(eq(proposalAiTurns.proposalId, id)).orderBy(proposalAiTurns.n);
  for (const t of ts) {
    if (t.status === 'trabalhando' && !rodando.has(t.id) && Date.now() - t.createdAt.getTime() > PARADO_MS) {
      await db.update(proposalAiTurns).set({ status: 'erro', error: 'O pedido parou no meio (o sistema reiniciou). Peça de novo.', finishedAt: new Date() }).where(eq(proposalAiTurns.id, t.id));
      t.status = 'erro';
      t.error = 'O pedido parou no meio (o sistema reiniciou). Peça de novo.';
    }
  }
  const versaoIds = ts.map((t) => t.versionId).filter((x): x is string => !!x);
  const vs = versaoIds.length ? await db.select({ id: proposalVersions.id, n: proposalVersions.n }).from(proposalVersions).where(inArray(proposalVersions.id, versaoIds)) : [];
  const nomes = await nomesDasPessoas(db, ts.map((t) => t.createdById));
  return { ia: await situacaoIa(db), pedidos: ts.map((t) => paraTela(t, nomes, new Map(vs.map((v) => [v.id, v.n])))) };
}

// ---------- pedir ----------

/** O estado de onde o pedido parte: o último resultado ainda não aplicado ou, sem ele, o que a proposta tem. */
async function estadoDePartida(db: Db, l: Linha): Promise<{ ficha: FichaDaProposta; ajustes: unknown; formChanged: boolean }> {
  const [pronto] = await db.select().from(proposalAiTurns).where(and(eq(proposalAiTurns.proposalId, l.id), eq(proposalAiTurns.status, 'pronto'))).orderBy(desc(proposalAiTurns.n)).limit(1);
  if (pronto) return { ficha: FichaDaPropostaSchema.parse(pronto.form), ajustes: pronto.aiFiles, formChanged: pronto.formChanged };
  return { ficha: fichaDaLinha(l), ajustes: l.aiFiles, formChanged: false };
}

export async function pedir(app: App, ator: Ator, id: string, texto: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  exigirDoGestao(l);
  const ia = await iaDasPropostas(db, app.vault);
  const [ocupado] = await db.select({ id: proposalAiTurns.id }).from(proposalAiTurns).where(and(eq(proposalAiTurns.proposalId, id), eq(proposalAiTurns.status, 'trabalhando')));
  if (ocupado && rodando.has(ocupado.id)) throw new Conflict('A IA ainda está trabalhando no pedido anterior desta proposta. Espere ela terminar.');
  if (ocupado) await db.update(proposalAiTurns).set({ status: 'erro', error: 'O pedido parou no meio (o sistema reiniciou). Peça de novo.', finishedAt: new Date() }).where(eq(proposalAiTurns.id, ocupado.id));
  conferirLimite(ator.id);
  const partida = await estadoDePartida(db, l);
  const [{ ultimo } = { ultimo: 0 }] = await db.select({ ultimo: max(proposalAiTurns.n) }).from(proposalAiTurns).where(eq(proposalAiTurns.proposalId, id));
  const turnoId = newId();
  const n = Number(ultimo ?? 0) + 1;
  await db.insert(proposalAiTurns).values({
    id: turnoId, proposalId: id, n, request: texto, status: 'trabalhando', form: partida.ficha, formChanged: partida.formChanged, aiFiles: partida.ajustes ?? [],
    baseFormHash: hashDaFicha(fichaDaLinha(l)), createdById: ator.id,
  });
  const job = rodar(app, turnoId, ia).catch((e: Error) => app.log.error({ err: e }, 'propostas: a conversa com a IA quebrou')).finally(() => rodando.delete(turnoId));
  rodando.set(turnoId, job);
  return { conversa: await conversa(db, ator, id), resumo: `Pediu à IA na proposta ${l.number}: ${texto.slice(0, 160)}` };
}

// ---------- o laço com a IA ----------

const obj = (props: Record<string, unknown>, obrig: string[] = []) => ({ type: 'object', properties: props, required: obrig });
const str = (descricao: string) => ({ type: 'string', description: descricao });
const int = (descricao: string) => ({ type: 'integer', description: descricao });

export const FERRAMENTAS_DO_AGENTE: FerramentaDoAgente[] = [
  { nome: 'listar_arquivos', descricao: 'Lista os arquivos da pasta: gerador/ (o pacote desta proposta, que você pode mudar), referencia/ (o guia, só para ler), saida/ (o último gerar) e dados.json.', parametros: obj({}) },
  { nome: 'ler_arquivo', descricao: 'Lê um arquivo de texto, com o número de cada linha (até 800 linhas por vez).', parametros: obj({ caminho: str('ex.: gerador/gerar_proposta.py'), linha_inicial: int('a primeira linha (1 = o começo)'), linhas: int('quantas linhas') }, ['caminho']) },
  { nome: 'buscar', descricao: 'Procura uma expressão regular nos arquivos de texto do gerador e da referência (ou num arquivo só).', parametros: obj({ padrao: str('a expressão regular (Python)'), caminho: str('opcional: um arquivo só') }, ['padrao']) },
  { nome: 'trocar_texto', descricao: 'Troca um trecho exato de um arquivo de texto em gerador/. O trecho antigo tem de aparecer uma vez só.', parametros: obj({ caminho: str('o arquivo, em gerador/'), antigo: str('o trecho exato de agora'), novo: str('o trecho novo') }, ['caminho', 'antigo', 'novo']) },
  { nome: 'escrever_arquivo', descricao: 'Grava um arquivo de texto inteiro em gerador/ (novo ou por cima).', parametros: obj({ caminho: str('o arquivo, em gerador/'), conteudo: str('o conteúdo inteiro') }, ['caminho', 'conteudo']) },
  { nome: 'rodar_python', descricao: 'Roda um código Python 3 na pasta de trabalho (a pasta atual), até 120 segundos, e devolve o que ele imprimiu. Tem pypdf, reportlab, lxml, python-docx e fonttools. Use para os .docx, o .pdf base, os anexos e para conferir coisas.', parametros: obj({ codigo: str('o código') }, ['codigo']) },
  { nome: 'mudar_ficha', descricao: 'Muda campos da ficha da proposta (os valores, as quantidades, os produtos, o cliente). Os dados do gerador (dados.json) são remontados da ficha. O número da proposta não muda por aqui.', parametros: obj({ campos_json: str('um objeto JSON com os campos e os valores novos, como {"pbx.ramais": "40", "ativ.isento": true}') }, ['campos_json']) },
  { nome: 'gerar_proposta', descricao: 'Roda o gerador desta pasta (gerador/gerar_proposta.py) com os dados da ficha e põe o resultado em saida/. Devolve o resumo ou o fim do erro.', parametros: obj({}) },
  { nome: 'ler_texto_pdf', descricao: 'O texto de um PDF da saida/ (uma página ou todas).', parametros: obj({ arquivo: str('o nome do PDF em saida/'), pagina: int('opcional: a página') }, ['arquivo']) },
  { nome: 'ver_paginas', descricao: 'Mostra as páginas de um PDF da saida/ como imagens (até 4 por vez), para você conferir o visual.', parametros: obj({ arquivo: str('o nome do PDF em saida/'), de: int('a primeira página'), ate: int('a última página') }, ['arquivo', 'de']) },
  { nome: 'concluir', descricao: 'Termina o pedido com a resposta para o vendedor: o que você fez (ou a resposta da pergunta), em português, em 1 a 4 frases curtas, sem termos de programação.', parametros: obj({ resposta: str('a resposta') }, ['resposta']) },
];

function instrucoes(l: Linha, ficha: FichaDaProposta, anteriores: Turno[]): string {
  const m = montarProposta(ficha, diaEmBrasilia(new Date()));
  const historico = anteriores.slice(-6).map((t) => `- Pedido ${t.n} (${t.status}): ${t.request.slice(0, 300)}${t.answer ? `\n  Resposta: ${t.answer.slice(0, 300)}` : ''}`).join('\n');
  return [
    'Você é a IA das Propostas da Ingline Systems, dentro do Ingline Gestão. O vendedor (o Luan) pede ajustes numa proposta comercial que já foi gerada, e você faz.',
    'Você pode mudar qualquer coisa que ele pedir: textos, páginas, a ordem, o layout, a estrutura da proposta e as cláusulas do contrato. O dono pediu que você possa.',
    '',
    'A pasta de trabalho:',
    '- gerador/: a cópia do gerador desta proposta (gerar_proposta.py, o proposta_base.pdf com as páginas fixas e o layout anexado, os modelos contrato_*.docx e os da VoiceNet). É aqui que você muda. As mudanças ficam só nesta proposta.',
    '- referencia/GUIA_DA_PROPOSTA.md: o que o gerador faz, página por página. Leia quando precisar.',
    '- dados.json: os dados da ficha. Para mudar valores, quantidades, produtos ou o cliente, use mudar_ficha (a ficha e o PDF não podem se desencontrar).',
    '- saida/: o resultado do último gerar_proposta. O vendedor recebe só o PDF (a proposta e o contrato juntos); o .docx do contrato fica na pasta.',
    '- A proposta é desenhada pelo gerar_proposta.py (reportlab) por cima do proposta_base.pdf. O contrato sai do modelo .docx: o PDF do contrato é desenhado a partir do .docx preenchido, e o script confere que o texto do PDF é o do .docx — mudando o contrato, mude no .docx (ou no que o script põe nele).',
    '',
    'Regras:',
    '- Faça só o que foi pedido. Não mude valores, quantidades, nomes, prazos nem números que ele não pediu para mudar.',
    '- Se for só uma pergunta, responda sem mudar nada.',
    '- Depois de mudar, rode gerar_proposta e confira as páginas que mudaram com ver_paginas (e ler_texto_pdf): texto cortado, sobreposto ou fora do lugar tem de ser corrigido antes de terminar.',
    '- Se o gerador der erro depois de uma mudança sua, conserte.',
    '- Se não der para fazer, diga o porquê.',
    '- Termine sempre com concluir.',
    '',
    `A proposta: ${l.number}${ficha.geral.cliente.trim() ? `, para ${ficha.geral.cliente.trim()}` : ''}; produtos: ${produtosDaFicha(ficha.prod).join(', ') || 'nenhum marcado'}.`,
    ...(m.faltas.length ? [`A ficha ainda não está completa (o gerador vai recusar): falta ${m.faltas.join('; ')}.`] : []),
    ...(historico ? ['', 'Os pedidos anteriores desta proposta:', historico] : []),
  ].join('\n');
}

const ROTULO: Record<string, (a: Record<string, unknown>) => string> = {
  listar_arquivos: () => 'Olhando os arquivos',
  ler_arquivo: (a) => `Lendo ${String(a.caminho ?? 'um arquivo')}`,
  buscar: () => 'Procurando no gerador',
  trocar_texto: (a) => `Mudando ${String(a.caminho ?? 'um arquivo')}`,
  escrever_arquivo: (a) => `Mudando ${String(a.caminho ?? 'um arquivo')}`,
  rodar_python: () => 'Mexendo nos arquivos',
  mudar_ficha: () => 'Mudando a ficha',
  gerar_proposta: () => 'Gerando a proposta',
  ler_texto_pdf: () => 'Conferindo o texto',
  ver_paginas: () => 'Conferindo as páginas',
};
const MUDAM = new Set(['trocar_texto', 'escrever_arquivo', 'rodar_python', 'mudar_ficha']);

async function rodar(app: App, turnoId: string, ia: IaDasPropostas) {
  const db = app.db;
  const f = ferramentasDeAgora();
  const [t] = await db.select().from(proposalAiTurns).where(eq(proposalAiTurns.id, turnoId));
  if (!t) return;
  const [l] = await db.select().from(proposals).where(eq(proposals.id, t.proposalId));
  if (!l) return;
  const anteriores = await db.select().from(proposalAiTurns).where(and(eq(proposalAiTurns.proposalId, l.id))).orderBy(proposalAiTurns.n);
  const passos: string[] = [];
  const uso = { entrada: 0, saida: 0, voltas: 0 };
  let ficha = FichaDaPropostaSchema.parse(t.form);
  let mudouFicha = t.formChanged;
  let sessao: string | null = null;
  const marcar = async (p: string) => {
    if (passos.at(-1) !== p) passos.push(p);
    await db.update(proposalAiTurns).set({ steps: passos }).where(eq(proposalAiTurns.id, turnoId));
  };
  const terminar = async (v: Partial<typeof proposalAiTurns.$inferInsert>) => {
    await db.update(proposalAiTurns).set({ steps: passos, usage: { ...uso, modelo: ia.modelo }, finishedAt: new Date(), ...v }).where(eq(proposalAiTurns.id, turnoId));
  };
  try {
    const dadosDe = (fi: FichaDaProposta) => montarProposta(fi, diaEmBrasilia(new Date())).dados;
    const ajustesDePartida = await lerAjustes(t.aiFiles);
    const aberta = await f.sessao.abrir(dadosDe(ficha), ajustesDePartida);
    if (!aberta.ok) throw new BadRequest(aberta.erro);
    sessao = aberta.sessao;
    const mensagens: MensagemDoAgente[] = [{ papel: 'user', texto: t.request }];
    const sistema = instrucoes(l, ficha, anteriores.filter((x) => x.n < t.n));
    const inicio = Date.now();
    let resposta = '';
    let precisaGerar = false;
    let gerouPelaIa = false;
    let gerou = false;
    const fichaDePartida = JSON.stringify(ficha);
    for (;;) {
      if (uso.voltas >= MAX_VOLTAS) throw new BadRequest(`A IA passou de ${MAX_VOLTAS} passos sem terminar. Tente um pedido mais direto.`);
      if (Date.now() - inicio > MAX_MS) throw new BadRequest('A IA passou de 8 minutos sem terminar. Tente um pedido mais direto.');
      const r = await ia.conversar({ sistema, mensagens, ferramentas: FERRAMENTAS_DO_AGENTE, maxTokens: MAX_TOKENS });
      uso.voltas++;
      uso.entrada += r.uso.entrada;
      uso.saida += r.uso.saida;
      mensagens.push({ papel: 'assistant', texto: r.texto, chamadas: r.chamadas, bruto: r.bruto ?? undefined });
      if (!r.chamadas.length) { resposta = r.texto; break; }
      const resultados: Array<{ id: string; nome: string; texto: string; imagens?: string[] }> = [];
      let concluiu = false;
      for (const c of r.chamadas) {
        if (c.nome === 'concluir') {
          resposta = String(c.args.resposta ?? r.texto ?? '');
          concluiu = true;
          resultados.push({ id: c.id, nome: c.nome, texto: 'ok' });
          continue;
        }
        if (typeof c.args.__erro === 'string') { resultados.push({ id: c.id, nome: c.nome, texto: c.args.__erro }); continue; }
        const rotulo = ROTULO[c.nome];
        if (rotulo) await marcar(rotulo(c.args));
        if (c.nome === 'mudar_ficha') {
          const campos = jsonDaResposta(String(c.args.campos_json ?? ''));
          const a = aplicarCamposNaFicha(ficha, campos);
          if (a.preenchidos.length) {
            ficha = a.ficha;
            mudouFicha = true;
            precisaGerar = true;
            const d = await f.sessao.dados(sessao, dadosDe(ficha));
            if (!d.ok) throw new BadRequest(d.erro);
          }
          const faltas = montarProposta(ficha, diaEmBrasilia(new Date())).faltas;
          resultados.push({
            id: c.id, nome: c.nome,
            texto: [
              a.preenchidos.length ? `Mudou: ${a.preenchidos.join(', ')}.` : 'Nada mudou.',
              a.ignorados.length ? `Ficaram de fora (não existem, vieram no tipo errado ou não podem mudar por aqui): ${a.ignorados.join(', ')}.` : '',
              faltas.length ? `A ficha ainda não está completa: falta ${faltas.join('; ')}.` : '',
            ].filter(Boolean).join(' '),
          });
          continue;
        }
        if (!rotulo) { resultados.push({ id: c.id, nome: c.nome, texto: `Não existe a ferramenta ${c.nome}.` }); continue; }
        const res = await f.sessao.ferramenta(sessao, c.nome, c.args);
        if (res.ok && MUDAM.has(c.nome)) precisaGerar = true;
        if (c.nome === 'gerar_proposta' && res.ok) { precisaGerar = false; gerouPelaIa = true; gerou = true; }
        resultados.push({ id: c.id, nome: c.nome, texto: res.texto || (res.ok ? 'ok' : 'erro'), ...(res.imagens?.length ? { imagens: res.imagens } : {}) });
      }
      mensagens.push({ papel: 'tool', resultados });
      if (concluiu) break;
    }
    // mudou e não gerou depois: o Gestão gera, para o resultado ter os arquivos
    if (precisaGerar) {
      await marcar('Gerando a proposta');
      const g = await f.sessao.ferramenta(sessao, 'gerar_proposta', {});
      if (!g.ok) throw new BadRequest(`Os ajustes da IA deixaram o gerador com erro, e ela não consertou: ${g.texto.split('\n').slice(-3).join(' ').slice(0, 400)}`);
      gerou = true;
    }
    const fim = await f.sessao.fim(sessao);
    sessao = null;
    if (!fim.ok) throw new BadRequest(fim.erro);
    await ia.registrar(uso);
    const ajustes = await guardarAjustes(l.id, turnoId, fim.ajustes);
    const mudouGerador = JSON.stringify(ajustes.map((a) => `${a.nome}:${a.sha256}`).sort()) !== JSON.stringify(((t.aiFiles ?? []) as ArquivoDoAjuste[]).map((a) => `${a.nome}:${a.sha256}`).sort());
    // há o que aplicar quando saíram arquivos e algo mudou (o gerador ou a ficha) ou a IA gerou porque foi pedido
    const mudouFichaAgora = JSON.stringify(ficha) !== fichaDePartida;
    const pdfs = soOPdf(fim.arquivos);
    const temResultado = gerou && pdfs.length > 0 && (mudouGerador || mudouFichaAgora || gerouPelaIa);
    const texto = (resposta || '').trim() || 'Pronto.';
    if (!temResultado) {
      await terminar({ status: 'respondido', answer: texto, aiFiles: t.aiFiles });
      return;
    }
    const arquivos = await guardarArquivos(l.id, turnoId, pdfs);
    await terminar({
      status: 'pronto', answer: texto, files: arquivos, aiFiles: ajustes, form: ficha, formChanged: mudouFicha, summary: fim.resumo,
      data: montarProposta(ficha, diaEmBrasilia(new Date())).dados,
    });
    // só o último pronto se aplica: os de antes viram "continuados"
    await db.update(proposalAiTurns).set({ status: 'substituido' })
      .where(and(eq(proposalAiTurns.proposalId, l.id), eq(proposalAiTurns.status, 'pronto'), ne(proposalAiTurns.id, turnoId)));
  } catch (e) {
    if (sessao) await f.sessao.fim(sessao).catch(() => undefined);
    if (uso.voltas) await ia.registrar(uso).catch(() => undefined);
    const msg = e instanceof Error ? e.message : String(e);
    await terminar({ status: 'erro', error: msg.slice(0, 1000) });
  }
}

async function guardarAjustes(propostaId: string, turnoId: string, ajustes: AjusteDoGerador[]): Promise<ArquivoDoAjuste[]> {
  const base = ferramentasDeAgora().pasta();
  const fora: ArquivoDoAjuste[] = [];
  for (const a of [...ajustes].sort((x, y) => x.nome.localeCompare(y.nome))) {
    const nome = a.nome.replace(/\\/g, '/').split('/').filter((p) => p && p !== '..' && p !== '.').join('/');
    if (!nome) continue;
    const bytes = Buffer.from(a.base64, 'base64');
    const caminho = join(propostaId, 'conversa', turnoId, 'gerador', nome);
    await mkdir(dirname(join(base, caminho)), { recursive: true });
    await writeFile(join(base, caminho), bytes);
    fora.push({ nome, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, caminho });
  }
  return fora;
}

async function guardarArquivos(propostaId: string, turnoId: string, arquivos: ArquivoGerado[]): Promise<ArquivoGuardado[]> {
  const base = ferramentasDeAgora().pasta();
  const pasta = join(propostaId, 'conversa', turnoId);
  await mkdir(join(base, pasta), { recursive: true });
  const fora: ArquivoGuardado[] = [];
  for (const a of arquivos) {
    const nome = a.nome.replace(/[\\/]+/g, '-').slice(0, 200);
    const bytes = Buffer.from(a.base64, 'base64');
    await writeFile(join(base, pasta, nome), bytes);
    fora.push({ id: newId(), nome, tipo: a.tipo, empresa: a.empresa, bytes: bytes.length, caminho: join(pasta, nome) });
  }
  return fora;
}

// ---------- aplicar e descartar ----------

async function turnoOu404(db: Db, id: string, turnoId: string): Promise<Turno> {
  const [t] = await db.select().from(proposalAiTurns).where(and(eq(proposalAiTurns.id, turnoId), eq(proposalAiTurns.proposalId, id)));
  if (!t) throw new NotFound('Pedido');
  return t;
}

export async function aplicar(app: App, ator: Ator, id: string, turnoId: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  if (t.status !== 'pronto') {
    throw new BadRequest(t.status === 'respondido' ? 'Esse pedido foi só uma resposta: não tem o que aplicar.'
      : t.status === 'aplicado' ? 'Esse pedido já foi aplicado.' : 'Só o último resultado pronto da conversa se aplica.');
  }
  const mudouDepois = hashDaFicha(fichaDaLinha(l)) !== t.baseFormHash;
  if (mudouDepois && t.formChanged) {
    throw new Conflict('A ficha mudou depois do pedido, e a IA também mexeu nela. Peça de novo à IA (ela parte da ficha de agora).');
  }
  if (mudouDepois) {
    // a ficha mudou, mas a IA só mexeu no gerador: os ajustes entram e a versão sai da ficha de agora
    await db.update(proposals).set({ aiFiles: t.aiFiles, updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
    const g = await gerarPelaFicha(app, ator, id);
    const [v] = await db.select({ id: proposalVersions.id, n: proposalVersions.n }).from(proposalVersions).where(eq(proposalVersions.proposalId, id)).orderBy(desc(proposalVersions.n)).limit(1);
    await db.update(proposalAiTurns).set({ status: 'aplicado', versionId: v!.id }).where(eq(proposalAiTurns.id, t.id));
    return { proposta: g.proposta, resumo: `Aplicou o pedido ${t.n} da IA na proposta ${l.number} (virou a v${v!.n}, gerada de novo com a ficha de agora)`, noCard: g.noCard };
  }
  const [{ ultimo } = { ultimo: 0 }] = await db.select({ ultimo: max(proposalVersions.n) }).from(proposalVersions).where(eq(proposalVersions.proposalId, id));
  const n = Number(ultimo ?? 0) + 1;
  const base = ferramentasDeAgora().pasta();
  const arquivos: ArquivoGuardado[] = [];
  for (const a of soOPdf((t.files ?? []) as ArquivoGuardado[])) {
    const caminho = join(id, `v${n}`, a.nome);
    await mkdir(dirname(join(base, caminho)), { recursive: true });
    await copyFile(join(base, a.caminho), join(base, caminho));
    arquivos.push({ ...a, id: newId(), caminho });
  }
  const versaoId = newId();
  await db.transaction(async (tx) => {
    await tx.insert(proposalVersions).values({
      id: versaoId, proposalId: id, n, data: t.data ?? {}, summary: t.summary ?? {}, generator: `ajustado pela IA (pedido ${t.n})`, files: arquivos, createdById: ator.id,
    });
    await tx.update(proposals).set({ aiFiles: t.aiFiles, ...(t.formChanged ? { form: t.form } : {}), updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
    await tx.update(proposalAiTurns).set({ status: 'aplicado', versionId: versaoId }).where(eq(proposalAiTurns.id, t.id));
  });
  let noCard: string | null = null;
  if (l.ticketId) noCard = await levarAoCard(app, ator, l, n).catch((e: Error) => `A v${n} não entrou no card: ${e.message}`);
  return { proposta: await ler(db, ator, id), resumo: `Aplicou o pedido ${t.n} da IA na proposta ${l.number} (virou a v${n})`, noCard };
}

export async function descartar(app: App, ator: Ator, id: string, turnoId: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  if (t.status !== 'pronto') throw new BadRequest('Só dá para descartar um resultado pronto (ainda não aplicado).');
  await db.update(proposalAiTurns).set({ status: 'descartado' }).where(eq(proposalAiTurns.id, t.id));
  return { conversa: await conversa(db, ator, id), resumo: `Descartou o pedido ${t.n} da IA na proposta ${l.number}` };
}

export async function arquivoDoPedido(db: Db, ator: Ator, id: string, turnoId: string, arquivoId: string) {
  exigirVer(ator);
  await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  const a = ((t.files ?? []) as ArquivoGuardado[]).find((x) => x.id === arquivoId);
  if (!a) throw new NotFound('Arquivo');
  const bytes = await readFile(join(ferramentasDeAgora().pasta(), a.caminho)).catch(() => null);
  if (!bytes) throw new NotFound('Arquivo');
  const mime = a.tipo === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return { nome: a.nome, mime, bytes };
}

// ---------- as observações do e-mail e o Preencher com IA ----------

export async function emailComIa(app: App, ator: Ator, d: { html: string; obs: string }) {
  exigirTrabalhar(ator);
  const ia = await iaDasPropostas(app.db, app.vault);
  conferirLimite(ator.id);
  const r = await ia.texto({ sistema: 'Você escreve e-mails comerciais em português do Brasil.', texto: pedidoDasObservacoes(d.obs, d.html), maxTokens: 6000 });
  await ia.registrar(r.uso);
  const html = limparHtmlDoEmail(r.texto);
  if (!html.trim()) throw new BadRequest('A IA não devolveu o e-mail. Tente de novo.');
  return { html };
}

export async function preencher(app: App, ator: Ator, d: { texto: string }): Promise<ResultadoDoPreenchimento> {
  exigirTrabalhar(ator);
  const ia = await iaDasPropostas(app.db, app.vault);
  conferirLimite(ator.id);
  const p = pedidoDoPreenchimento(d.texto);
  const r = await ia.texto({ sistema: p.sistema, texto: p.texto, maxTokens: 4000, json: true });
  await ia.registrar(r.uso);
  const json = jsonDaResposta(r.texto);
  if (!json || typeof json !== 'object') throw new BadRequest('A IA não devolveu os campos. Tente de novo, ou preencha à mão.');
  const a = aplicarCamposNaFicha(FichaDaPropostaSchema.parse({}), json);
  const campos: Record<string, string | boolean> = {};
  for (const nome of a.preenchidos) {
    const [secao, chave] = nome.split('.') as [keyof FichaDaProposta, string];
    campos[nome] = (a.ficha[secao] as Record<string, string | boolean>)[chave]!;
  }
  return { campos, preenchidos: a.preenchidos, ignorados: a.ignorados };
}

export type { ArquivoDaProposta, DadosDaProposta };
