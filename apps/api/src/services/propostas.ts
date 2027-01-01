/**
 * AS PROPOSTAS DO COMERCIAL (Patch 2.6, decisão 0072): a ficha de proposta do claude.ai dentro do Gestão.
 *
 * - **O quadro**: Rascunhos (sem PDF), Geradas (em espera, "como arquivos") e No Comercial (ligadas a uma negociação). A coluna
 *   sai do que a proposta tem (`colunaDaProposta`).
 * - **O número é o nome** (o Comercial escreve, como na ficha) e o mesmo número é a mesma proposta: gerar de novo cria a v2.
 * - **Quem faz o documento é o `gerar_proposta.py`**, no contêiner `propostas` (`PROPOSTAS_URL`), sem mudança: aqui a ficha
 *   vira o JSON dele (`montarProposta`, as contas da ficha, conferidas antes de mandar), e o que volta vai para o volume
 *   (`PROPOSTAS_DIR`, uma pasta por versão). O banco guarda o JSON, o resumo e a versão do gerador: dá para refazer igual.
 * - **Um arquivo só** (2.6.5): o PDF, com a proposta e o contrato juntos (`soOPdf`).
 * - **Substituir** (2.6.5, decisão 0080): a pessoa baixa, muda noutro lugar e põe o arquivo dela no lugar do de uma versão (a gerada
 *   também). O original fica guardado (Voltar ao original), e o próximo Gerar continua saindo da ficha.
 * - **Ligar a uma negociação**: a proposta passa a ser do cliente do card e aparece na parte Propostas dele (2.6.1, decisão
 *   0075: o campo de arquivo do card saiu), com os arquivos da última versão; o histórico do card anota cada versão.
 * - **A feita fora** (2.6.1): anexada (PDF ou Word), com o número e o total por mês como estão nela; cada Anexar é uma versão.
 *   Não tem ficha, Gerar nem IA.
 *
 * Ver é de quem tem o Comercial (`sales.read`): "quem é do comercial vê todas as propostas". Criar, gerar, ligar e tirar, de
 * quem também trabalha nas negociações (`tickets.work`), como no Simulador.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, isNull, max, ne, type SQL } from 'drizzle-orm';
import { clientContacts, clientUnits, clients, newId, proposalVersions, proposals, ticketStages, tickets, users, type Db } from '@gestor/db';
import {
  FichaDaPropostaSchema, MAX_BYTES_DO_ANEXO_DA_PROPOSTA, chaveDoNumeroDaProposta, clientesParaEscolher, colunaDaProposta, dadosDoCadastro,
  dadosDoClienteDaFicha, diaEmBrasilia, fichaNova, juntarDadosDoCliente, montarProposta, nomeDoSubstituto, paraBusca, produtosDaFicha, tipoDoArquivoAnexado, totalMensalDaFicha, trocarValores, voltarValores,
  brlDaProposta, type AnexarProposta, type ArquivoDaProposta, type ClienteParaAFicha, type DadosDaProposta, type EmailDaProposta, type FonteDoCliente,
  type FichaDaProposta, type LigarProposta, type NegociacaoDaProposta, type NegociacaoParaLigar, type NovaVersaoAnexada, type OrigemDaProposta, type Proposta,
  type PropostaDoCard, type PropostaNaLista, type ResumoDoGerador, type SubstituirArquivo, type ValoresDeAntes, type VersaoDaProposta,
} from '@gestor/shared';
import { AppError, BadRequest, Conflict, Forbidden, NotFound } from '../plugins/errors.js';
import { carregarPaineis, podeTrabalhar, podeVerPainel, podeVerVendas, type Ator } from './atendimento/contexto.js';
import { anotar } from './atendimento/chamados.js';

type App = FastifyInstance;
type Linha = typeof proposals.$inferSelect;
type LinhaVersao = typeof proposalVersions.$inferSelect;
export type ArquivoGuardado = Omit<ArquivoDaProposta, 'url' | 'troca'> & { caminho: string; troca?: Troca };
/** O arquivo da pessoa no lugar do original (2.6.5): `valores` são os do resumo que mudaram com ele, como eram antes */
type Troca = { porId: string; em: string; enviado: string; original: Omit<ArquivoGuardado, 'troca'>; valores: ValoresDeAntes };

// ---------- as ferramentas (os testes trocam: sem o contêiner de verdade) ----------

export type ArquivoGerado = { nome: string; tipo: 'pdf' | 'docx'; empresa: 'Ingline' | 'VoiceNet'; base64: string };
export type RespostaDoGerador =
  | { ok: true; resumo: ResumoDoGerador & Record<string, unknown>; arquivos: ArquivoGerado[]; gerador: string }
  | { ok: false; erro: string };
/** Um arquivo do gerador ajustado pela IA (2.6.1): o nome dentro do gerador e o conteúdo */
export type AjusteDoGerador = { nome: string; base64: string };
export type ResultadoDaFerramenta = { ok: boolean; texto: string; imagens?: string[]; arquivos?: string[] };
/** A pasta de trabalho da IA no contêiner (2.6.1): abrir, usar as ferramentas, trocar os dados, fechar */
export type PastaDeTrabalho = {
  /** `imagens` (2.6.5): as que a pessoa mandou no pedido, para a pasta imagens/ */
  abrir: (dados: DadosDaProposta, ajustes: AjusteDoGerador[], imagens?: Array<{ nome: string; base64: string }>) => Promise<{ ok: true; sessao: string } | { ok: false; erro: string }>;
  ferramenta: (sessao: string, nome: string, args: Record<string, unknown>) => Promise<ResultadoDaFerramenta>;
  dados: (sessao: string, dados: DadosDaProposta) => Promise<{ ok: true } | { ok: false; erro: string }>;
  /** `voltar` (2.6.5): a última mudança quebrou o gerador, e vale a última vez que gerou direito */
  fim: (sessao: string, voltar?: boolean) => Promise<{ ok: true; ajustes: AjusteDoGerador[]; arquivos: ArquivoGerado[]; resumo: (ResumoDoGerador & Record<string, unknown>) | null } | { ok: false; erro: string }>;
};
type Ferramentas = {
  gerar: (dados: DadosDaProposta, ajustes?: AjusteDoGerador[]) => Promise<RespostaDoGerador>; pasta: () => string; sessao: PastaDeTrabalho;
  /** o relógio e a espera da conversa com a IA (os testes não esperam de verdade) */
  agora: () => number; esperar: (ms: number) => Promise<void>;
};

const PRAZO_DO_GERADOR = 240_000;
const SEM_GERADOR = 'O gerador de propostas não respondeu. Confira se o contêiner "propostas" está no ar (o publicar.sh sobe ele) e tente de novo.';
const urlDoGerador = () => (process.env.PROPOSTAS_URL || 'http://propostas:8080').replace(/\/+$/, '');
async function chamarGerador<T>(caminho: string, corpo: unknown, prazo: number): Promise<T | { ok: false; erro: string }> {
  let r: Response;
  try {
    r = await fetch(`${urlDoGerador()}${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(prazo) });
  } catch {
    return { ok: false, erro: SEM_GERADOR };
  }
  const j = (await r.json().catch(() => null)) as T | null;
  return j ?? { ok: false, erro: `O gerador de propostas respondeu ${r.status} sem dizer por quê.` };
}
const ferramentasPadrao: Ferramentas = {
  gerar: (dados, ajustes = []) => chamarGerador<RespostaDoGerador>('/gerar', { dados, ajustes }, PRAZO_DO_GERADOR),
  pasta: () => process.env.PROPOSTAS_DIR || '/propostas',
  sessao: {
    abrir: (dados, ajustes, imagens = []) => chamarGerador('/sessao', { dados, ajustes, ...(imagens.length ? { imagens } : {}) }, 60_000),
    ferramenta: async (sessao, nome, args) => {
      const r = await chamarGerador<ResultadoDaFerramenta>(`/sessao/${encodeURIComponent(sessao)}/ferramenta`, { nome, args }, PRAZO_DO_GERADOR);
      return 'texto' in r ? r : { ok: false, texto: (r as { erro: string }).erro };
    },
    dados: (sessao, dados) => chamarGerador(`/sessao/${encodeURIComponent(sessao)}/dados`, { dados }, 30_000),
    fim: (sessao, voltar = false) => chamarGerador(`/sessao/${encodeURIComponent(sessao)}/fim`, { voltar }, 120_000),
  },
  agora: () => Date.now(),
  esperar: (ms) => new Promise((ok) => { setTimeout(ok, ms); }),
};
let ferramentas: Ferramentas = { ...ferramentasPadrao };
/** Os testes trocam o gerador e a pasta (e voltam ao normal com `null`). */
export function usarFerramentasDasPropostas(f: Partial<Ferramentas> | null) {
  ferramentas = f ? { ...ferramentas, ...f } : { ...ferramentasPadrao };
}
/** Para a conversa com a IA (`propostasIa.ts`): o gerador, a pasta e a pasta de trabalho de agora. */
export const ferramentasDeAgora = () => ferramentas;

/** Um arquivo do gerador ajustado pela IA, guardado no volume (2.6.1) */
export type ArquivoDoAjuste = { nome: string; sha256: string; bytes: number; caminho: string };
/** Os arquivos ajustados que a proposta guarda, lidos do volume, para mandar ao gerador */
export async function lerAjustes(manifesto: unknown): Promise<AjusteDoGerador[]> {
  const lista = (Array.isArray(manifesto) ? manifesto : []) as ArquivoDoAjuste[];
  return Promise.all(lista.map(async (a) => ({ nome: a.nome, base64: (await readFile(join(ferramentas.pasta(), a.caminho))).toString('base64') })));
}

/**
 * O que a proposta gerada entrega (2.6.5, o Luan, 29/12: "só o contrato proposta… tem 2 arquivos, deveria ter só um"): o PDF, que já
 * traz a proposta e o contrato juntos (com os documentos próprios da VoiceNet, mais um, o dela). O .docx que o gerador deixa do lado é
 * só o contrato, de onde sai o PDF: não é guardado, e o das versões de antes não aparece. A feita fora mostra o que foi anexado; o
 * arquivo que a pessoa pôs no lugar aparece como veio, PDF ou Word.
 */
export const soOPdf = <A extends { tipo: 'pdf' | 'docx'; troca?: unknown }>(arquivos: A[]): A[] => arquivos.filter((a) => a.tipo === 'pdf' || !!a.troca);

// ---------- permissões ----------

export function exigirVer(ator: Ator) {
  if (!podeVerVendas(ator)) throw new Forbidden('As propostas são de quem tem o Comercial.');
}
export function exigirTrabalhar(ator: Ator) {
  exigirVer(ator);
  if (!podeTrabalhar(ator)) throw new Forbidden('Você vê as propostas, mas não pode mudar: peça a permissão de trabalhar nas negociações.');
}

// ---------- ler ----------

export async function nomesDasPessoas(db: Db, ids: Array<string | null>): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map();
  const us = await db.select({ id: users.id, nome: users.name }).from(users).where(inArray(users.id, unicos));
  return new Map(us.map((u) => [u.id, u.nome]));
}

/** As negociações (pelo id), como a pessoa vê: só as de painéis de Vendas que ela vê; as outras não aparecem. */
async function negociacoesVisiveis(db: Db, ator: Ator, ids: Array<string | null>): Promise<Map<string, NegociacaoDaProposta>> {
  const fora = new Map<string, NegociacaoDaProposta>();
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return fora;
  const { paineis } = await carregarPaineis(db);
  const linhas = await db.select({
    id: tickets.id, codigo: tickets.code, titulo: tickets.title, painelId: tickets.panelId, cliente: clients.tradeName, prospect: tickets.prospect,
    etapa: ticketStages.name, resultado: ticketStages.outcome,
  }).from(tickets)
    .leftJoin(clients, eq(clients.id, tickets.clientId))
    .leftJoin(ticketStages, eq(ticketStages.id, tickets.stageId))
    .where(and(inArray(tickets.id, unicos), isNull(tickets.deletedAt)));
  for (const t of linhas) {
    const p = paineis.find((x) => x.id === t.painelId);
    if (!p || p.tipo !== 'vendas' || !podeVerPainel(p, ator)) continue;
    fora.set(t.id, {
      id: t.id, codigo: t.codigo, titulo: t.titulo, empresa: t.cliente ?? t.prospect ?? null, etapa: t.etapa ?? null,
      resultado: t.resultado === 'ganho' || t.resultado === 'perdido' ? t.resultado : null,
    });
  }
  return fora;
}

export const fichaDaLinha = (l: Linha): FichaDaProposta => FichaDaPropostaSchema.parse(l.form ?? {});
const urlDoArquivo = (propostaId: string, versaoId: string, arquivoId: string) => `comercial/propostas/${propostaId}/versoes/${versaoId}/arquivos/${arquivoId}`;

function versaoParaTela(l: LinhaVersao, nomes: Map<string, string>, origem: OrigemDaProposta): VersaoDaProposta {
  const resumo = (l.summary ?? {}) as ResumoDoGerador;
  const guardados = (l.files ?? []) as ArquivoGuardado[];
  return {
    id: l.id, n: l.n, em: l.createdAt.toISOString(), por: l.createdById ? nomes.get(l.createdById) ?? null : null, resumo,
    arquivos: (origem === 'fora' ? guardados : soOPdf(guardados)).map(({ caminho: _c, troca, ...a }) => ({
      ...a, url: urlDoArquivo(l.proposalId, l.id, a.id), ...(troca ? { troca: { por: nomes.get(troca.porId) ?? null, em: troca.em, enviado: troca.enviado } } : {}),
    })),
    // o sha do pacote (os 12 primeiros) ou o que diz o rótulo ("ajustado pela IA (pedido 4)", "a1b2… + ajustes da IA")
    gerador: /^[0-9a-f]{64}$/.test(String(l.generator)) ? String(l.generator).slice(0, 12) : String(l.generator),
    layoutAntigo: !!resumo.contrato_layout && resumo.contrato_layout !== 'tema da proposta',
  };
}

const origemDa = (l: Pick<Linha, 'origin'>): OrigemDaProposta => (l.origin === 'fora' ? 'fora' : 'gestao');
/** Quem aparece numa versão: quem gerou (ou anexou) e quem trocou um arquivo dela */
const pessoasDaVersao = (v: LinhaVersao | undefined) => [v?.createdById ?? null, ...((v?.files ?? []) as ArquivoGuardado[]).map((a) => a.troca?.porId ?? null)];
/** A feita fora (2.6.1) não tem ficha nem Gerar: o que só vale para a gerada no Gestão recusa com isto. */
export function exigirDoGestao(l: Pick<Linha, 'origin' | 'number'>) {
  if (origemDa(l) === 'fora') throw new BadRequest(`A proposta ${l.number} foi feita fora do Gestão e anexada: ela não tem ficha, Gerar nem IA. Para mudar, anexe uma versão nova.`);
}

function naLista(l: Linha, versoes: LinhaVersao[], negociacoes: Map<string, NegociacaoDaProposta>, nomes: Map<string, string>): PropostaNaLista {
  const ficha = fichaDaLinha(l);
  const ultima = versoes[0];
  const somaDaFicha = totalMensalDaFicha(montarProposta(ficha, diaEmBrasilia(new Date())).resumo);
  return {
    id: l.id, numero: l.number, cliente: ficha.geral.cliente.trim() || ficha.geral.razao.trim(), produtos: produtosDaFicha(ficha.prod),
    coluna: colunaDaProposta({ versoes: versoes.length, negociacaoId: l.ticketId }), origem: origemDa(l),
    totalMensal: (ultima?.summary as ResumoDoGerador | undefined)?.total_mensal ?? (somaDaFicha.total > 0 ? brlDaProposta(somaDaFicha.total) : null),
    versao: ultima?.n ?? 0, alteradaEm: l.updatedAt.toISOString(), criadaPor: l.createdById ? nomes.get(l.createdById) ?? null : null,
    negociacao: l.ticketId ? negociacoes.get(l.ticketId) ?? null : null,
  };
}

async function versoesDe(db: Db, ids: string[]): Promise<Map<string, LinhaVersao[]>> {
  const m = new Map<string, LinhaVersao[]>();
  if (!ids.length) return m;
  const vs = await db.select().from(proposalVersions).where(inArray(proposalVersions.proposalId, ids)).orderBy(desc(proposalVersions.n));
  for (const v of vs) m.set(v.proposalId, [...(m.get(v.proposalId) ?? []), v]);
  return m;
}

export async function listar(db: Db, ator: Ator): Promise<PropostaNaLista[]> {
  exigirVer(ator);
  const linhas = await db.select().from(proposals).where(isNull(proposals.deletedAt)).orderBy(desc(proposals.updatedAt));
  const [versoes, negociacoes, nomes] = await Promise.all([
    versoesDe(db, linhas.map((l) => l.id)),
    negociacoesVisiveis(db, ator, linhas.map((l) => l.ticketId)),
    nomesDasPessoas(db, linhas.map((l) => l.createdById)),
  ]);
  return linhas.map((l) => naLista(l, versoes.get(l.id) ?? [], negociacoes, nomes));
}

export async function linhaOu404(db: Db, id: string): Promise<Linha> {
  const [l] = await db.select().from(proposals).where(and(eq(proposals.id, id), isNull(proposals.deletedAt)));
  if (!l) throw new NotFound('Proposta');
  return l;
}

export async function ler(db: Db, ator: Ator, id: string): Promise<Proposta> {
  exigirVer(ator);
  const l = await linhaOu404(db, id);
  const vs = (await versoesDe(db, [id])).get(id) ?? [];
  const [negociacoes, nomes] = await Promise.all([
    negociacoesVisiveis(db, ator, [l.ticketId]),
    nomesDasPessoas(db, [l.createdById, ...vs.flatMap(pessoasDaVersao)]),
  ]);
  const email = l.email as (EmailDaProposta & { assinatura: string; ia: boolean }) | null;
  return {
    ...naLista(l, vs, negociacoes, nomes),
    ficha: fichaDaLinha(l), versoes: vs.map((v) => versaoParaTela(v, nomes, origemDa(l))), email: email ?? null,
  };
}

// ---------- criar e gravar o rascunho ----------

async function conferirNumero(db: Db, numero: string, menos: string | null) {
  const chave = chaveDoNumeroDaProposta(numero);
  if (!chave) throw new BadRequest('Escreva o número da proposta (como PDS.004): ele é o nome dela.');
  const [ja] = await db.select({ id: proposals.id, numero: proposals.number, form: proposals.form }).from(proposals)
    .where(and(eq(proposals.numberKey, chave), isNull(proposals.deletedAt), menos ? ne(proposals.id, menos) : undefined));
  if (ja) {
    const f = FichaDaPropostaSchema.parse(ja.form ?? {});
    const quem = f.geral.cliente.trim() || f.geral.razao.trim();
    throw new Conflict(`Já existe a proposta ${ja.numero}${quem ? ` (${quem})` : ''}. Abra ela para gerar uma versão nova, ou use outro número.`);
  }
  return chave;
}

export async function criar(db: Db, ator: Ator, d: { ficha: FichaDaProposta; negociacaoId?: string | null }) {
  exigirTrabalhar(ator);
  const ficha = FichaDaPropostaSchema.parse(d.ficha);
  const chave = await conferirNumero(db, ficha.geral.numero, null);
  // a Nova proposta do card (2.6.1) já nasce ligada a ele
  const n = d.negociacaoId ? await negociacaoParaLigar(db, ator, d.negociacaoId) : null;
  const id = newId();
  await db.insert(proposals).values({
    id, number: ficha.geral.numero.trim(), numberKey: chave, form: ficha, ticketId: n?.id ?? null, clientId: n?.clienteId ?? null, createdById: ator.id, updatedById: ator.id,
  });
  return { proposta: await ler(db, ator, id), resumo: `Criou a proposta ${ficha.geral.numero.trim()}${n ? `, ligada à ${n.codigo}` : ''}` };
}

/** A negociação em que a proposta vai entrar: de um painel de Vendas que a pessoa vê (senão, recusa). */
async function negociacaoParaLigar(db: Db, ator: Ator, negociacaoId: string) {
  const n = (await negociacoesVisiveis(db, ator, [negociacaoId])).get(negociacaoId);
  if (!n) throw new BadRequest('Essa negociação não existe ou é de um painel de Vendas que você não vê.');
  const [t] = await db.select({ clienteId: tickets.clientId }).from(tickets).where(eq(tickets.id, negociacaoId));
  return { ...n, clienteId: t?.clienteId ?? null };
}

export async function gravar(db: Db, ator: Ator, id: string, d: { ficha: FichaDaProposta }) {
  exigirTrabalhar(ator);
  const l = await linhaOu404(db, id);
  exigirDoGestao(l);
  const ficha = FichaDaPropostaSchema.parse(d.ficha);
  const chave = await conferirNumero(db, ficha.geral.numero, id);
  await db.update(proposals).set({ number: ficha.geral.numero.trim(), numberKey: chave, form: ficha, updatedById: ator.id, updatedAt: new Date() }).where(eq(proposals.id, id));
  const renomeou = l.number !== ficha.geral.numero.trim();
  return { proposta: await ler(db, ator, id), resumo: renomeou ? `Mudou o número da proposta ${l.number} para ${ficha.geral.numero.trim()}` : `Mudou a ficha da proposta ${l.number}` };
}

// ---------- gerar ----------

/**
 * Gera a versão nova: confere a ficha (o que falta bloqueia, como na tela), manda o JSON ao gerador, guarda os arquivos e a
 * versão e, com a negociação ligada, põe o PDF no card. O erro do script volta com a mensagem dele, em português.
 */
export async function gerar(app: App, ator: Ator, id: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  exigirDoGestao(l);
  const ficha = fichaDaLinha(l);
  const m = montarProposta(ficha, diaEmBrasilia(new Date()));
  if (m.faltas.length) throw new BadRequest(`Falta preencher: ${m.faltas.join('; ')}.`);
  // o gerador ajustado pela IA (2.6.1) entra por cima do pacote em toda geração da proposta
  const ajustes = await lerAjustes(l.aiFiles).catch(() => { throw new BadRequest('Os ajustes da IA desta proposta não estão mais na pasta do servidor. Peça de novo à IA.'); });
  const r = await ferramentas.gerar(m.dados, ajustes);
  if (!r.ok) throw new BadRequest(r.erro);
  const gerador = ajustes.length ? `${String(r.gerador || '?').slice(0, 12)} + ajustes da IA` : r.gerador || '?';
  const [{ ultimo } = { ultimo: 0 }] = await db.select({ ultimo: max(proposalVersions.n) }).from(proposalVersions).where(eq(proposalVersions.proposalId, id));
  const n = Number(ultimo ?? 0) + 1;
  const versaoId = newId();
  const pasta = join(ferramentas.pasta(), id, `v${n}`);
  const arquivos: ArquivoGuardado[] = [];
  try {
    await mkdir(pasta, { recursive: true });
    for (const a of soOPdf(r.arquivos)) {
      const nome = a.nome.replace(/[\\/]+/g, '-').slice(0, 200);
      const bytes = Buffer.from(a.base64, 'base64');
      await writeFile(join(pasta, nome), bytes);
      arquivos.push({ id: newId(), nome, tipo: a.tipo, empresa: a.empresa, bytes: bytes.length, caminho: join(id, `v${n}`, nome) });
    }
  } catch (e) {
    // 14/12: o volume "propostas" nasceu do root e o sistema (o usuário node) não gravava; a tela dizia só "Erro interno"
    app.log.error({ err: e, pasta }, 'propostas: não deu para guardar os arquivos gerados');
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
    throw new AppError(500, 'A proposta saiu do gerador, mas o servidor não deixou guardar os arquivos na pasta das propostas. Quem cuida do servidor resolve com o comando do servicos/propostas/LEIA-ME.md (a permissão da pasta /propostas). Depois, é só gerar de novo.');
  }
  try {
    await db.insert(proposalVersions).values({ id: versaoId, proposalId: id, n, data: m.dados, summary: r.resumo, generator: gerador, files: arquivos, createdById: ator.id });
  } catch (e) {
    await rm(pasta, { recursive: true, force: true });
    throw e;
  }
  await db.update(proposals).set({ updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
  // ligada a uma negociação: a versão nova vai para o mesmo lugar do card
  let noCard: string | null = null;
  if (l.ticketId) noCard = await levarAoCard(app, ator, l, n).catch((e: Error) => `A v${n} não entrou no card: ${e.message}`);
  return {
    proposta: await ler(db, ator, id),
    resumo: `Gerou a v${n} da proposta ${l.number} (${r.resumo.total_mensal ?? '—'} por mês; gerador ${gerador.length > 40 ? gerador.slice(0, 12) : gerador})`,
    noCard,
  };
}

/**
 * A versão no card (2.6.1, decisão 0075): as propostas ficam na parte Propostas do card, com os arquivos; o histórico ganha só a
 * anotação de que a versão saiu (sem o PDF: o campo de arquivo e o PDF na anotação, do 2.6, saíram).
 */
export async function levarAoCard(app: App, ator: Ator, l: Pick<Linha, 'ticketId' | 'number' | 'origin'>, n: number): Promise<null> {
  if (!l.ticketId) return null;
  const como = origemDa(l) === 'fora' ? 'feita fora do Gestão e anexada. Os arquivos estão' : 'gerada nas Propostas do Comercial. O PDF está';
  await anotar(app, ator, l.ticketId, { texto: `Proposta ${l.number} (v${n}), ${como} na parte Propostas deste card.`, anexos: [] });
  return null;
}

// ---------- os arquivos ----------

export async function arquivo(db: Db, ator: Ator, id: string, versaoId: string, arquivoId: string) {
  exigirVer(ator);
  await linhaOu404(db, id);
  const [v] = await db.select().from(proposalVersions).where(and(eq(proposalVersions.id, versaoId), eq(proposalVersions.proposalId, id)));
  const a = ((v?.files ?? []) as ArquivoGuardado[]).find((x) => x.id === arquivoId);
  if (!v || !a) throw new NotFound('Arquivo');
  const bytes = await readFile(join(ferramentas.pasta(), a.caminho)).catch(() => null);
  if (!bytes) throw new NotFound('Arquivo (a pasta das propostas no servidor não tem mais ele: gere a versão de novo)');
  const mime = a.tipo === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return { nome: a.nome, mime, bytes };
}

// ---------- ligar a uma negociação ----------

/** As negociações que dá para ligar: as dos painéis de Vendas que a pessoa vê (as abertas primeiro). */
export async function negociacoesParaLigar(db: Db, ator: Ator, busca: string): Promise<NegociacaoParaLigar[]> {
  exigirVer(ator);
  const { paineis } = await carregarPaineis(db);
  const vendas = paineis.filter((p) => p.tipo === 'vendas' && podeVerPainel(p, ator));
  if (!vendas.length) return [];
  const linhas = await db.select({
    id: tickets.id, codigo: tickets.code, titulo: tickets.title, painelId: tickets.panelId, cliente: clients.tradeName, prospect: tickets.prospect,
    etapa: ticketStages.name, resultado: ticketStages.outcome, alterado: tickets.updatedAt, produtos: tickets.productIds,
  }).from(tickets)
    .leftJoin(clients, eq(clients.id, tickets.clientId))
    .leftJoin(ticketStages, eq(ticketStages.id, tickets.stageId))
    .where(and(inArray(tickets.panelId, vendas.map((p) => p.id)), isNull(tickets.deletedAt)))
    .orderBy(desc(tickets.updatedAt));
  const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = chave(busca.trim());
  return linhas
    .filter((t) => !q || chave(`${t.codigo} ${t.titulo} ${t.cliente ?? ''} ${t.prospect ?? ''}`).includes(q))
    .sort((a, b) => Number(!!a.resultado) - Number(!!b.resultado))
    .slice(0, 40)
    .map((t) => ({
      id: t.id, codigo: t.codigo, titulo: t.titulo, empresa: t.cliente ?? t.prospect ?? null, etapa: t.etapa ?? null,
      resultado: t.resultado === 'ganho' || t.resultado === 'perdido' ? t.resultado : null,
      painel: vendas.find((p) => p.id === t.painelId)?.nome ?? '',
    }));
}

export async function ligar(app: App, ator: Ator, id: string, d: LigarProposta) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  const n = await negociacaoParaLigar(db, ator, d.negociacaoId);
  await db.update(proposals).set({
    ticketId: n.id, ticketFieldId: null, clientId: n.clienteId ?? l.clientId, updatedAt: new Date(), updatedById: ator.id,
  }).where(eq(proposals.id, id));
  // com versão, o histórico do card anota a última (o rascunho, sem versão, só fica ligado)
  const [ultima] = await db.select({ n: proposalVersions.n }).from(proposalVersions).where(eq(proposalVersions.proposalId, id)).orderBy(desc(proposalVersions.n)).limit(1);
  let noCard: string | null = null;
  if (ultima) noCard = await levarAoCard(app, ator, { ticketId: n.id, number: l.number, origin: l.origin }, ultima.n).catch((e: Error) => `A anotação não entrou no card: ${e.message}`);
  return { proposta: await ler(db, ator, id), resumo: `Ligou a proposta ${l.number} à ${n.codigo}`, noCard };
}

export async function desligar(db: Db, ator: Ator, id: string) {
  exigirTrabalhar(ator);
  const l = await linhaOu404(db, id);
  if (!l.ticketId) return { proposta: await ler(db, ator, id), resumo: `A proposta ${l.number} já não estava ligada` };
  const [t] = await db.select({ codigo: tickets.code }).from(tickets).where(eq(tickets.id, l.ticketId));
  await db.update(proposals).set({ ticketId: null, ticketFieldId: null, updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
  return { proposta: await ler(db, ator, id), resumo: `Desligou a proposta ${l.number} da ${t?.codigo ?? 'negociação'}` };
}

// ---------- a parte Propostas do card (2.6.1, decisão 0075) ----------

/** As propostas ligadas ao card (as fora da lixeira), com os arquivos da última versão. Um card que não é de Vendas que a pessoa vê: 404. */
export async function daNegociacao(db: Db, ator: Ator, negociacaoId: string): Promise<PropostaDoCard[]> {
  exigirVer(ator);
  const negociacoes = await negociacoesVisiveis(db, ator, [negociacaoId]);
  if (!negociacoes.has(negociacaoId)) throw new NotFound('Negociação');
  const linhas = await db.select().from(proposals).where(and(eq(proposals.ticketId, negociacaoId), isNull(proposals.deletedAt))).orderBy(desc(proposals.updatedAt));
  const versoes = await versoesDe(db, linhas.map((l) => l.id));
  const nomes = await nomesDasPessoas(db, [...linhas.map((l) => l.createdById), ...[...versoes.values()].flatMap((v) => pessoasDaVersao(v[0]))]);
  return linhas.map((l) => {
    const vs = versoes.get(l.id) ?? [];
    return { ...naLista(l, vs, negociacoes, nomes), arquivos: vs[0] ? versaoParaTela(vs[0], nomes, origemDa(l)).arquivos : [] };
  });
}

// ---------- os dados do cliente na Nova proposta (2.6.5, decisão 0079) ----------

/** As propostas com ficha, da mexida por último para a mais antiga: de onde vêm os dados do cliente (a feita fora só tem o nome). */
async function propostasComoFontes(db: Db) {
  const linhas = await db.select({ numero: proposals.number, form: proposals.form, ticketId: proposals.ticketId, clientId: proposals.clientId }).from(proposals)
    .where(and(isNull(proposals.deletedAt), eq(proposals.origin, 'gestao'))).orderBy(desc(proposals.updatedAt));
  return linhas.map(({ form, ...l }) => ({ ...l, dados: dadosDoClienteDaFicha(FichaDaPropostaSchema.parse(form ?? {}).geral) }));
}

/** O cadastro como fonte (só para quem consulta os clientes), com o endereço da matriz e os contatos ativos. */
async function cadastroComoFontes(db: Db, ator: Ator, quais: SQL | undefined): Promise<FonteDoCliente[]> {
  if (ator.tipo === 'pessoa' && !ator.permissoes.includes('records.read')) return [];
  const cs = await db.select({ id: clients.id, nome: clients.tradeName, razao: clients.legalName, cnpj: clients.cnpj }).from(clients)
    .where(and(isNull(clients.deletedAt), quais)).orderBy(asc(clients.tradeName));
  if (!cs.length) return [];
  const ids = cs.map((c) => c.id);
  const [matrizes, contatos] = await Promise.all([
    db.select({ clientId: clientUnits.clientId, endereco: clientUnits.address }).from(clientUnits)
      .where(and(inArray(clientUnits.clientId, ids), eq(clientUnits.isMain, true), isNull(clientUnits.deletedAt))),
    db.select({ clientId: clientContacts.clientId, email: clientContacts.email, cargo: clientContacts.role }).from(clientContacts)
      .where(and(inArray(clientContacts.clientId, ids), eq(clientContacts.active, true))).orderBy(asc(clientContacts.createdAt)),
  ]);
  return cs.map((c) => ({
    numero: null, cadastro: true,
    dados: dadosDoCadastro({ ...c, endereco: matrizes.find((u) => u.clientId === c.id)?.endereco ?? null, contatos: contatos.filter((x) => x.clientId === c.id) }),
  }));
}

/**
 * Os dados do cliente para a Nova proposta do card: os da proposta mais nova dele (as do card primeiro, depois as das outras
 * negociações do mesmo cliente), completados pelo cadastro. Sem proposta nem cadastro, só o nome da empresa da negociação.
 */
export async function clienteDaNegociacao(db: Db, ator: Ator, negociacaoId: string): Promise<ClienteParaAFicha> {
  exigirVer(ator);
  const n = (await negociacoesVisiveis(db, ator, [negociacaoId])).get(negociacaoId);
  if (!n) throw new NotFound('Negociação');
  const [t] = await db.select({ clienteId: tickets.clientId }).from(tickets).where(eq(tickets.id, negociacaoId));
  const clienteId = t?.clienteId ?? null;
  const propostas = await propostasComoFontes(db);
  // a empresa que ainda não é cliente se acha pelo nome; dois clientes do cadastro com o mesmo nome não se misturam
  const doMesmo = (p: (typeof propostas)[number]) => (p.clientId && clienteId ? p.clientId === clienteId : !!n.empresa && paraBusca(p.dados.cliente) === paraBusca(n.empresa));
  return juntarDadosDoCliente([
    ...propostas.filter((p) => p.ticketId === negociacaoId),
    ...propostas.filter((p) => p.ticketId !== negociacaoId && doMesmo(p)),
    ...(clienteId ? await cadastroComoFontes(db, ator, eq(clients.id, clienteId)) : []),
    { numero: null, dados: { cliente: n.empresa ?? '', razao: '', cnpj: '', endereco: '', email_com: '', email_fin: '' } },
  ])!;
}

/** Os clientes para escolher na ficha (a Nova proposta fora do card): os das propostas e os do cadastro, com os dados prontos. */
export async function clientesParaAFicha(db: Db, ator: Ator, busca: string): Promise<ClienteParaAFicha[]> {
  exigirVer(ator);
  if (busca.trim().length < 2) return [];
  const [propostas, cadastro] = await Promise.all([
    propostasComoFontes(db), cadastroComoFontes(db, ator, and(eq(clients.archived, false), eq(clients.isInternal, false))),
  ]);
  return clientesParaEscolher([...propostas, ...cadastro], busca);
}

// ---------- a proposta feita fora, anexada (2.6.1, decisão 0075) ----------

const GERADOR_DA_ANEXADA = 'anexada (feita fora)';
type ArquivoQueChegou = { nome: string; tipo: 'pdf' | 'docx'; bytes: Buffer };

/** Os arquivos que chegaram: só PDF ou Word (.docx), até 20 MB cada. Tudo é conferido antes de gravar qualquer coisa. */
function conferirAnexos(arquivos: Array<{ nome: string; conteudo: string }>): ArquivoQueChegou[] {
  return arquivos.map((a) => {
    const nome = a.nome.replace(/[\\/]+/g, '-').trim().slice(0, 200);
    const base64 = a.conteudo.startsWith('data:') ? a.conteudo.slice(a.conteudo.indexOf(',') + 1) : a.conteudo;
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.length > MAX_BYTES_DO_ANEXO_DA_PROPOSTA) throw new BadRequest(`"${nome}" passa de 20 MB.`);
    const tipo = tipoDoArquivoAnexado(nome, bytes.subarray(0, 8));
    if (!tipo) throw new BadRequest(`"${nome}" não é PDF nem Word (.docx). Anexe a proposta em PDF ou em Word.`);
    return { nome, tipo, bytes };
  });
}

/** Grava os arquivos de uma versão anexada no volume e devolve como a versão guarda (a pasta é apagada se algo falhar). */
async function gravarAnexos(app: App, id: string, n: number, arquivos: ArquivoQueChegou[]): Promise<ArquivoGuardado[]> {
  const pasta = join(ferramentas.pasta(), id, `v${n}`);
  const guardados: ArquivoGuardado[] = [];
  const usados = new Set<string>();
  try {
    await mkdir(pasta, { recursive: true });
    for (const a of arquivos) {
      // dois arquivos com o mesmo nome não se apagam
      let nome = a.nome;
      for (let i = 2; usados.has(nome.toLowerCase()); i++) nome = a.nome.replace(/(\.[^.]+)?$/, ` (${i})$1`);
      usados.add(nome.toLowerCase());
      await writeFile(join(pasta, nome), a.bytes);
      guardados.push({ id: newId(), nome, tipo: a.tipo, empresa: 'Ingline', bytes: a.bytes.length, caminho: join(id, `v${n}`, nome) });
    }
  } catch (e) {
    app.log.error({ err: e, pasta }, 'propostas: não deu para guardar os arquivos anexados');
    await rm(pasta, { recursive: true, force: true }).catch(() => undefined);
    throw new AppError(500, 'O servidor não deixou guardar os arquivos na pasta das propostas. Quem cuida do servidor resolve com o comando do servicos/propostas/LEIA-ME.md (a permissão da pasta /propostas). Depois, é só anexar de novo.');
  }
  return guardados;
}

const umOuMais = (n: number) => (n === 1 ? '1 arquivo' : `${n} arquivos`);

/** Anexar a proposta feita fora: vira uma proposta (origem `fora`) com a v1; com a negociação, já nasce ligada (e o histórico anota). */
export async function anexar(app: App, ator: Ator, d: AnexarProposta) {
  exigirTrabalhar(ator);
  const db = app.db;
  const chave = await conferirNumero(db, d.numero, null);
  const n = d.negociacaoId ? await negociacaoParaLigar(db, ator, d.negociacaoId) : null;
  const arquivos = conferirAnexos(d.arquivos);
  const ficha = fichaNova(diaEmBrasilia(new Date()));
  ficha.geral.numero = d.numero.trim();
  ficha.geral.cliente = d.cliente.trim() || n?.empresa || '';
  const id = newId();
  const guardados = await gravarAnexos(app, id, 1, arquivos);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(proposals).values({
        id, origin: 'fora', number: d.numero.trim(), numberKey: chave, form: ficha, ticketId: n?.id ?? null, clientId: n?.clienteId ?? null, createdById: ator.id, updatedById: ator.id,
      });
      await tx.insert(proposalVersions).values({
        id: newId(), proposalId: id, n: 1, data: {}, summary: d.totalMensal ? { total_mensal: d.totalMensal } : {}, generator: GERADOR_DA_ANEXADA, files: guardados, createdById: ator.id,
      });
    });
  } catch (e) {
    await rm(join(ferramentas.pasta(), id), { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }
  let noCard: string | null = null;
  if (n) noCard = await levarAoCard(app, ator, { ticketId: n.id, number: d.numero.trim(), origin: 'fora' }, 1).catch((e: Error) => `A anotação não entrou no card: ${e.message}`);
  return { proposta: await ler(db, ator, id), resumo: `Anexou a proposta ${d.numero.trim()} (feita fora; ${umOuMais(guardados.length)})${n ? `, na ${n.codigo}` : ''}`, noCard };
}

/** A versão nova de uma feita fora: outro Anexar. A gerada no Gestão não recebe arquivo de fora. */
export async function anexarVersao(app: App, ator: Ator, id: string, d: NovaVersaoAnexada) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  if (origemDa(l) !== 'fora') throw new BadRequest(`A proposta ${l.number} foi gerada no Gestão: a versão nova sai do Gerar. Para pôr um arquivo seu, use o Substituir, na versão.`);
  const arquivos = conferirAnexos(d.arquivos);
  const [{ ultimo } = { ultimo: 0 }] = await db.select({ ultimo: max(proposalVersions.n) }).from(proposalVersions).where(eq(proposalVersions.proposalId, id));
  const n = Number(ultimo ?? 0) + 1;
  const guardados = await gravarAnexos(app, id, n, arquivos);
  try {
    await db.insert(proposalVersions).values({
      id: newId(), proposalId: id, n, data: {}, summary: d.totalMensal ? { total_mensal: d.totalMensal } : {}, generator: GERADOR_DA_ANEXADA, files: guardados, createdById: ator.id,
    });
  } catch (e) {
    await rm(join(ferramentas.pasta(), id, `v${n}`), { recursive: true, force: true }).catch(() => undefined);
    throw e;
  }
  await db.update(proposals).set({ updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
  let noCard: string | null = null;
  if (l.ticketId) noCard = await levarAoCard(app, ator, l, n).catch((e: Error) => `A anotação não entrou no card: ${e.message}`);
  return { proposta: await ler(db, ator, id), resumo: `Anexou a v${n} da proposta ${l.number} (feita fora; ${umOuMais(guardados.length)})`, noCard };
}

// ---------- o arquivo da pessoa no lugar do de uma versão (2.6.5, decisão 0080) ----------

/** Troca um arquivo da versão com a linha travada (`mudar` recebe o de agora e o resumo; devolve os novos) e diz qual versão é. */
async function trocarNaVersao(app: App, id: string, versaoId: string, arquivoId: string, ator: Ator,
  mudar: (a: ArquivoGuardado, resumo: ResumoDoGerador) => { arquivo: ArquivoGuardado; resumo: ResumoDoGerador }) {
  return app.db.transaction(async (tx) => {
    const [v] = await tx.select().from(proposalVersions).where(and(eq(proposalVersions.id, versaoId), eq(proposalVersions.proposalId, id))).for('update');
    const arquivos = (v?.files ?? []) as ArquivoGuardado[];
    const antes = arquivos.find((a) => a.id === arquivoId);
    if (!v || !antes) throw new NotFound('Arquivo');
    const depois = mudar(antes, (v.summary ?? {}) as ResumoDoGerador);
    await tx.update(proposalVersions).set({ files: arquivos.map((a) => (a.id === arquivoId ? depois.arquivo : a)), summary: depois.resumo }).where(eq(proposalVersions.id, versaoId));
    await tx.update(proposals).set({ updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
    return { n: v.n, antes, arquivo: depois.arquivo };
  });
}

/** A troca no histórico do card, quando a proposta está ligada a um. */
async function anotarTroca(app: App, ator: Ator, l: Linha, n: number, oQue: string) {
  if (!l.ticketId) return null;
  return anotar(app, ator, l.ticketId, { texto: `Proposta ${l.number} (v${n}): ${oQue}. Está na parte Propostas deste card.`, anexos: [] })
    .then(() => null, (e: Error) => `A anotação não entrou no card: ${e.message}`);
}

/**
 * O arquivo da pessoa entra no lugar do de uma versão: a mesma versão, com o nome de sempre e, se ela disser, o total e a ativação
 * como estão nele. O original continua no volume (só o primeiro: trocar de novo não o perde).
 */
export async function substituirArquivo(app: App, ator: Ator, id: string, versaoId: string, arquivoId: string, d: SubstituirArquivo) {
  exigirTrabalhar(ator);
  const l = await linhaOu404(app.db, id);
  const [chegou] = conferirAnexos([d.arquivo]) as [ArquivoQueChegou];
  const [v] = await app.db.select({ n: proposalVersions.n, files: proposalVersions.files }).from(proposalVersions).where(and(eq(proposalVersions.id, versaoId), eq(proposalVersions.proposalId, id)));
  const deAntes = ((v?.files ?? []) as ArquivoGuardado[]).find((a) => a.id === arquivoId);
  if (!v || !deAntes) throw new NotFound('Arquivo');
  const novoId = newId();
  const nome = nomeDoSubstituto(origemDa(l), deAntes.nome, chegou.nome, chegou.tipo);
  // numa pasta só dele: o nome é o mesmo do original, que fica
  const caminho = join(id, `v${v.n}`, `troca-${novoId}`, nome);
  const pasta = join(ferramentas.pasta(), id, `v${v.n}`, `troca-${novoId}`);
  try {
    await mkdir(pasta, { recursive: true });
    await writeFile(join(ferramentas.pasta(), caminho), chegou.bytes);
  } catch (e) {
    app.log.error({ err: e, pasta }, 'propostas: não deu para guardar o arquivo que entra no lugar');
    throw new AppError(500, 'O servidor não deixou guardar o arquivo na pasta das propostas. Quem cuida do servidor resolve com o comando do servicos/propostas/LEIA-ME.md (a permissão da pasta /propostas). Depois, é só trocar de novo.');
  }
  const r = await trocarNaVersao(app, id, versaoId, arquivoId, ator, ({ troca, ...antes }, resumo) => {
    const v2 = trocarValores(resumo, d, troca?.valores);
    return {
      arquivo: {
        id: novoId, nome, tipo: chegou.tipo, empresa: antes.empresa, bytes: chegou.bytes.length, caminho,
        troca: { porId: ator.id, em: new Date().toISOString(), enviado: chegou.nome, original: troca?.original ?? antes, valores: v2.valores },
      },
      resumo: v2.resumo,
    };
  }).catch(async (e) => { await rm(pasta, { recursive: true, force: true }).catch(() => undefined); throw e; });
  const oQue = r.antes.troca ? 'o arquivo trocado mudou de novo' : `o ${r.antes.tipo === 'pdf' ? 'PDF' : 'Word'} foi trocado por um feito fora do Gestão`;
  return {
    proposta: await ler(app.db, ator, id), noCard: await anotarTroca(app, ator, l, r.n, oQue),
    resumo: `Substituiu o arquivo da v${r.n} da proposta ${l.number} (${r.antes.nome}) por "${chegou.nome}"`,
  };
}

/** Voltar ao original: o arquivo que a pessoa tinha trocado volta para a versão, com o total e a ativação de antes. */
export async function voltarAoOriginal(app: App, ator: Ator, id: string, versaoId: string, arquivoId: string) {
  exigirTrabalhar(ator);
  const l = await linhaOu404(app.db, id);
  const r = await trocarNaVersao(app, id, versaoId, arquivoId, ator, ({ troca }, resumo) => {
    if (!troca) throw new BadRequest('Este arquivo já é o original da versão.');
    return { arquivo: troca.original, resumo: voltarValores(resumo, troca.valores) };
  });
  return {
    proposta: await ler(app.db, ator, id), noCard: await anotarTroca(app, ator, l, r.n, `voltou o ${r.arquivo.tipo === 'pdf' ? 'PDF' : 'Word'} original`),
    resumo: `Voltou ao arquivo original da v${r.n} da proposta ${l.number} (${r.arquivo.nome})`,
  };
}

// ---------- a lixeira ----------

export async function apagar(db: Db, ator: Ator, id: string) {
  exigirTrabalhar(ator);
  const l = await linhaOu404(db, id);
  await db.update(proposals).set({ deletedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
  return { resumo: `Mandou a proposta ${l.number} para a lixeira` };
}

/** Restaurar (Administração › Lixeira): o número tem de estar livre. */
export async function restaurar(db: Db, id: string) {
  const [l] = await db.select().from(proposals).where(eq(proposals.id, id));
  if (!l || !l.deletedAt) throw new NotFound('Proposta na lixeira');
  const [ja] = await db.select({ id: proposals.id }).from(proposals).where(and(eq(proposals.numberKey, l.numberKey), isNull(proposals.deletedAt)));
  if (ja) throw new Conflict(`Já existe outra proposta ${l.number}: mude o número dela antes de restaurar esta.`);
  await db.update(proposals).set({ deletedAt: null }).where(eq(proposals.id, id));
  return l;
}

/** As propostas na lixeira (Administração › Lixeira). */
export async function propostasNaLixeira(db: Db) {
  const rows = await db.select({ id: proposals.id, numero: proposals.number, form: proposals.form, deletedAt: proposals.deletedAt }).from(proposals);
  return rows.filter((r) => r.deletedAt).map((r) => {
    const f = FichaDaPropostaSchema.parse(r.form ?? {});
    const quem = f.geral.cliente.trim() || f.geral.razao.trim();
    return { id: r.id, label: `Proposta ${r.numero}${quem ? ` · ${quem}` : ''}`, deletedAt: r.deletedAt! };
  });
}
