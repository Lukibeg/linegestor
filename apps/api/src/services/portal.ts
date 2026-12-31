/**
 * Portal do cliente (Patch 1.8, decisão 0040): o autoatendimento.
 *
 * Regras que vivem aqui (as contas estão em `@gestor/shared/portal.ts`, as mesmas da prévia):
 *  - **quem entra**: a pessoa ativa, com senha, de um cliente que está na base (produto ativo, fora
 *    do arquivo e da lixeira). Conferido no login **e em todo pedido**: saiu da base, a sessão aberta
 *    cai na hora
 *  - **o suporte cria o login e a senha** (decisão 0045, Patch 1.9 — no 1.8 era a pessoa, por
 *    convite): o login é o e-mail ou um nome; a senha vai para o hash (a entrada) e para o cofre
 *    (`secrets`), para a equipe ver (fica na auditoria) e trocar quando a pessoa esquecer
 *  - **a equipe entra com o login do Gestor** (decisão 0044, Patch 1.9): o mesmo e-mail, a mesma
 *    senha e o código de 6 dígitos de quem usa; nada a criar. Vê todos os tutoriais publicados; a
 *    visita dela não conta; desativado no Gestor (ou com a senha trocada lá), a sessão cai
 *  - **o que cada cliente vê** (2.6.1, o pedido do Luan de 14/12: "é como uma forma de divulgar"): todos os tutoriais e
 *    notícias publicados, de todos os produtos e módulos, tenha ele o produto ou não; o produto e o tópico só organizam.
 *    Arquivo só de tutorial publicado. A notícia só para supervisores (2.6.6, decisão 0084; o Luan: "vai ter coisas que eu quero que
 *    apenas o supervisor receba") só existe, com os arquivos dela, para os acessos marcados assim e para a equipe
 *  - **os arquivos**: imagem e arquivo no banco (entram no backup diário); vídeo em disco
 *    (`PORTAL_DIR/videos`), pelo tamanho; imagem só raster (nunca SVG); arquivo baixa sempre
 *  - nada se apaga de verdade: o tutorial vai para a lixeira; o acesso é bloqueado, não apagado
 */
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import argon2 from 'argon2';
import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  clientLogos, clients, newId, portalArticles, portalFeedback, portalFiles, portalSearches, portalSessions, portalUsers, portalViews, productModules, products, secrets,
  settings,
  subscriptionModules, subscriptions, users, type Db,
} from '@gestor/db';
import {
  AJUSTES_PORTAL_PADRAO, ajustesDoPortalCompletos, arquivosDoTexto, buscarArtigos, caminhoDoArtigo, capaDoTexto, clienteNaBase, contatoDoAcesso, ehPainelDaImplantacao,
  faltaParaPublicarTutorial, motivoForaDaBase, NOME_DA_EQUIPE_NO_PORTAL, NOTICIAS_NO_INICIO, ondeChega, PortalAjustesSchema, problemaDoArquivo, situacaoDoAcesso, termoDaBusca,
  textoPuro,
  type AcessoCorrigir, type AcessoCriar, type ContatoDoCliente, type ContatoNoAcesso, type OndeChega, type PortalAjustes, type TipoArquivoPortal, type TipoDeArtigoDoPortal, type TutorialGravar, type TutoriaisListarQuery,
} from '@gestor/shared';
import { AppError, BadRequest, Conflict, Forbidden, NotFound, Unauthorized } from '../plugins/errors.js';
import { carregarPaineis } from './atendimento/contexto.js';
import { alterarContato, contatosAtivosDe, criarContato } from './clients.js';
import { CONFIG_DIR } from './integracoes.js';
import type { SecretsVault } from './secrets.js';
import { conferirTopico, topicosNoCartao } from './portalTopicos.js';
import { gravarVideoNoDisco } from './videoEmDisco.js';

type Transacao = Parameters<Parameters<Db['transaction']>[0]>[0];
type LinhaTutorial = typeof portalArticles.$inferSelect;
type LinhaArquivo = typeof portalFiles.$inferSelect;
type LinhaAcesso = typeof portalUsers.$inferSelect;
export type Quem = { id: string; name: string; permissions: string[] };

/** Onde moram os vídeos (o resto fica no banco). Em produção, o volume `portal` em /portal. */
export const pastaDoPortal = () => process.env.PORTAL_DIR ?? join(CONFIG_DIR, 'portal');
const pastaDosVideos = () => join(pastaDoPortal(), 'videos');

/** O código da sessão: 32 bytes ao acaso (vai no cookie assinado). */
const novoCodigo = () => randomBytes(32).toString('base64url');

// ---------------------------------------------------------------------
// O cliente: está na base? o que ele tem?
// ---------------------------------------------------------------------

const ativaAgora = (coluna: typeof subscriptions.deactivatedAt | typeof subscriptionModules.deactivatedAt) => or(isNull(coluna), gt(coluna, new Date()));

/** Os produtos e módulos que o cliente tem ativos hoje. */
export async function ativosDoCliente(db: Db | Transacao, clientId: string) {
  const subs = await db.select({ id: subscriptions.id, productId: subscriptions.productId }).from(subscriptions)
    .where(and(eq(subscriptions.clientId, clientId), ativaAgora(subscriptions.deactivatedAt)));
  const mods = subs.length
    ? await db.select({ moduleId: subscriptionModules.moduleId }).from(subscriptionModules)
      .where(and(inArray(subscriptionModules.subscriptionId, subs.map((s) => s.id)), ativaAgora(subscriptionModules.deactivatedAt)))
    : [];
  return { produtos: subs.map((s) => s.productId), modulos: mods.map((m) => m.moduleId) };
}

/** Situação de vários clientes de uma vez (a lista de acessos). */
async function clientesNaBase(db: Db, ids: string[]) {
  if (!ids.length) return new Map<string, { nome: string; naBase: boolean; motivo: string | null }>();
  const [rows, ativas] = await Promise.all([
    db.select({ id: clients.id, nome: clients.tradeName, arquivado: clients.archived, deletedAt: clients.deletedAt }).from(clients).where(inArray(clients.id, ids)),
    db.select({ clientId: subscriptions.clientId, n: sql<number>`count(*)::int` }).from(subscriptions)
      .where(and(inArray(subscriptions.clientId, ids), ativaAgora(subscriptions.deactivatedAt))).groupBy(subscriptions.clientId),
  ]);
  const quantas = new Map(ativas.map((a) => [a.clientId, Number(a.n)]));
  return new Map(rows.map((r) => {
    const c = { arquivado: r.arquivado, naLixeira: !!r.deletedAt, produtosAtivos: quantas.get(r.id) ?? 0 };
    return [r.id, { nome: r.nome, naBase: clienteNaBase(c), motivo: motivoForaDaBase(c) }];
  }));
}

// ---------------------------------------------------------------------
// Os ajustes (o nome do portal, as boas-vindas, o contato do suporte)
// ---------------------------------------------------------------------

export async function lerAjustes(db: Db): Promise<PortalAjustes> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 'portal')).limit(1);
  if (!row) return AJUSTES_PORTAL_PADRAO;
  // o guardado antes do 2.5 não tem o "mostrar" nem os painéis: lê completo (tudo ligado, o Suporte)
  try { return ajustesDoPortalCompletos(JSON.parse(row.value)); } catch { return AJUSTES_PORTAL_PADRAO; }
}

/**
 * Os painéis que podem entrar nos Meus chamados do portal (2.5): os de Gestão da equipe, ativos (o de Vendas e o pessoal de
 * cada um não são chamados do cliente). `implantacao`: é o painel da implantação — os cards dele aparecem em "Acompanhar a
 * implantação", com o formulário e as fases.
 */
export async function paineisParaOPortal(db: Db) {
  const { paineis } = await carregarPaineis(db);
  return paineis.filter((p) => p.tipo === 'gestao' && !p.donoId && p.ativo)
    .map((p) => ({ id: p.id, nome: p.nome, sigla: p.sigla, implantacao: ehPainelDaImplantacao(p, paineis) }));
}

export async function gravarAjustes(db: Db, a: PortalAjustes, userId: string) {
  const valor = PortalAjustesSchema.parse(a);
  const validos = new Set((await paineisParaOPortal(db)).map((p) => p.id));
  if (valor.paineisDosChamados.some((id) => !validos.has(id))) {
    throw new BadRequest('Um dos painéis escolhidos para os Meus chamados não existe mais (ou não é um painel de chamados da equipe). Escolha de novo.');
  }
  const linha = { id: 'portal', value: JSON.stringify({ ...valor, email: valor.email || null }), updatedAt: new Date(), updatedBy: userId };
  const [existe] = await db.select({ id: settings.id }).from(settings).where(eq(settings.id, 'portal')).limit(1);
  if (existe) await db.update(settings).set(linha).where(eq(settings.id, 'portal'));
  else await db.insert(settings).values(linha);
  return lerAjustes(db);
}

// ---------------------------------------------------------------------
// Os tutoriais (a equipe)
// ---------------------------------------------------------------------

/** Os produtos e módulos do catálogo (o formulário e os filtros). */
export async function opcoes(db: Db) {
  const [ps, ms] = await Promise.all([
    db.select({ id: products.id, nome: products.name, cor: products.color, ordem: products.sortOrder }).from(products).where(isNull(products.deletedAt)),
    db.select({ id: productModules.id, nome: productModules.name, productId: productModules.productId, ordem: productModules.sortOrder }).from(productModules).where(isNull(productModules.deletedAt)),
  ]);
  return {
    produtos: ps.sort((a, b) => a.ordem - b.ordem).map((p) => ({
      id: p.id, nome: p.nome, cor: p.cor,
      modulos: ms.filter((m) => m.productId === p.id).sort((a, b) => a.ordem - b.ordem).map((m) => ({ id: m.id, nome: m.nome })),
    })),
  };
}

async function nomesDoCatalogo(db: Db | Transacao) {
  const [ps, ms, topicos] = await Promise.all([
    db.select({ id: products.id, nome: products.name, cor: products.color }).from(products),
    db.select({ id: productModules.id, nome: productModules.name }).from(productModules),
    topicosNoCartao(db),
  ]);
  return { produtos: new Map(ps.map((p) => [p.id, p])), modulos: new Map(ms.map((m) => [m.id, m.nome])), topicos };
}

async function nomesDePessoas(db: Db, ids: Array<string | null>) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, string>();
  const rows = await db.select({ id: users.id, nome: users.name }).from(users).where(inArray(users.id, unicos));
  return new Map(rows.map((r) => [r.id, r.nome]));
}

type Catalogo = Awaited<ReturnType<typeof nomesDoCatalogo>>;

const tipoDe = (t: Pick<LinhaTutorial, 'kind'>) => (t.kind === 'noticia' ? 'noticia' : 'tutorial') as TipoDeArtigoDoPortal;

/** O cartão do tutorial (a lista da equipe e a do cliente). `tipo` (08/12): tutorial ou notícia. */
function cartao(t: LinhaTutorial, cat: Catalogo) {
  const p = t.productId ? cat.produtos.get(t.productId) : null;
  return {
    id: t.id, numero: t.number, titulo: t.title, resumo: t.summary, tipo: tipoDe(t),
    produto: p ? { id: p.id, nome: p.nome, cor: p.cor } : null,
    modulo: t.moduleId ? { id: t.moduleId, nome: cat.modulos.get(t.moduleId) ?? '—' } : null,
    /** o tópico (2.6): a parte do produto onde o tutorial aparece no portal; nulo = "Outros" (e na notícia, e no tópico na lixeira) */
    topico: tipoDe(t) === 'tutorial' && t.topicId ? cat.topicos.get(t.topicId) ?? null : null,
    destaque: t.featured, atualizadoEm: t.updatedAt.toISOString(), caminho: caminhoDoArtigo(tipoDe(t), t.number, t.title),
    /** tem o vídeo principal (1.9): a lista mostra o "vídeo" */
    temVideo: !!t.mainVideoId,
    /** a notícia que só os supervisores dos clientes veem (2.6.6); o tutorial é sempre de todos */
    soSupervisores: t.onlySupervisors,
  };
}

const paraBusca = (t: LinhaTutorial, cat: Catalogo) => ({
  t, numero: t.number, titulo: t.title, oQueAcontece: t.summary, comoResolver: textoPuro(t.body), porQueAcontece: null,
  palavrasDoCliente: [] as string[],
  nomesLigados: [
    t.productId ? cat.produtos.get(t.productId)?.nome ?? '' : 'Geral', t.moduleId ? cat.modulos.get(t.moduleId) ?? '' : '',
    t.topicId ? cat.topicos.get(t.topicId)?.nome ?? '' : '',
  ].filter(Boolean),
});

export async function listarTutoriais(db: Db, q: TutoriaisListarQuery) {
  const cat = await nomesDoCatalogo(db);
  const rows = (await db.select().from(portalArticles).where(and(isNull(portalArticles.deletedAt), eq(portalArticles.kind, q.tipo))).orderBy(desc(portalArticles.updatedAt)))
    .filter((t) => q.situacao === 'publicados' ? t.status === 'publicado' : q.situacao === 'rascunhos' ? t.status === 'rascunho' : true)
    .filter((t) => !q.produto || (q.produto === 'geral' ? !t.productId : t.productId === q.produto));
  const achados = buscarArtigos(rows.map((t) => paraBusca(t, cat)), q.q);
  if (q.q?.trim()) achados.sort((a, b) => b.pontos - a.pontos);
  const inicio = (q.page - 1) * q.pageSize;
  const pagina = achados.slice(inicio, inicio + q.pageSize);
  const pessoas = await nomesDePessoas(db, pagina.flatMap(({ artigo: { t } }) => [t.authorId, t.updatedById]));
  return {
    // o trecho achado: onde a busca bateu (o mesmo jeito da base)
    items: pagina.map(({ artigo: { t }, trecho }) => ({
      ...cartao(t, cat), situacao: t.status as 'rascunho' | 'publicado', visualizacoes: t.views,
      autor: t.authorId ? pessoas.get(t.authorId) ?? null : null, atualizadoPor: t.updatedById ? pessoas.get(t.updatedById) ?? null : null,
      trecho,
    })),
    total: achados.length, page: q.page, pageSize: q.pageSize,
  };
}

async function tutorialOu404(db: Db | Transacao, numero: number) {
  const [t] = await db.select().from(portalArticles).where(and(eq(portalArticles.number, numero), isNull(portalArticles.deletedAt))).limit(1);
  if (!t) throw new NotFound('Tutorial');
  return t;
}

/** "o tutorial 12" ou "a notícia 14": como a auditoria e as mensagens chamam o texto. */
export const nomeDoArtigo = (t: Pick<LinhaTutorial, 'kind' | 'number'>) => (tipoDe(t) === 'noticia' ? `a notícia ${t.number}` : `o tutorial ${t.number}`);

const descricaoDoArquivo = (f: Pick<LinhaArquivo, 'id' | 'kind' | 'fileName' | 'mimeType' | 'sizeBytes'>, base: 'portal-admin' | 'portal') => ({
  id: f.id, tipo: f.kind as TipoArquivoPortal, nome: f.fileName, mimeType: f.mimeType, tamanho: f.sizeBytes, url: `${base}/arquivos/${f.id}`,
});

async function arquivosDoTutorial(db: Db, articleId: string) {
  return db.select({ id: portalFiles.id, kind: portalFiles.kind, fileName: portalFiles.fileName, mimeType: portalFiles.mimeType, sizeBytes: portalFiles.sizeBytes })
    .from(portalFiles).where(and(eq(portalFiles.articleId, articleId), isNull(portalFiles.deletedAt)));
}

/** O vídeo principal, entre os arquivos do tutorial (ele é sempre deste tutorial). */
const videoPrincipalDe = (t: LinhaTutorial, arquivos: ReturnType<typeof descricaoDoArquivo>[]) => (t.mainVideoId ? arquivos.find((a) => a.id === t.mainVideoId) ?? null : null);

/** O tutorial inteiro, para a equipe (inclusive o rascunho). */
export async function lerTutorial(db: Db, numero: number) {
  const t = await tutorialOu404(db, numero);
  const [cat, arquivos, pessoas] = await Promise.all([nomesDoCatalogo(db), arquivosDoTutorial(db, t.id), nomesDePessoas(db, [t.authorId, t.updatedById])]);
  const descritos = arquivos.map((f) => descricaoDoArquivo(f, 'portal-admin'));
  return {
    ...cartao(t, cat), texto: t.body, situacao: t.status as 'rascunho' | 'publicado', versao: t.version, visualizacoes: t.views,
    autor: t.authorId ? pessoas.get(t.authorId) ?? null : null, atualizadoPor: t.updatedById ? pessoas.get(t.updatedById) ?? null : null,
    criadoEm: t.createdAt.toISOString(), publicadoEm: t.publishedAt?.toISOString() ?? null,
    arquivos: descritos, videoPrincipal: videoPrincipalDe(t, descritos),
  };
}

/** Produto e módulo existem, e o módulo é do produto. */
async function conferirProduto(db: Db, d: TutorialGravar) {
  const produtoId = d.produtoId ?? null;
  const moduloId = d.moduloId ?? null;
  if (moduloId && !produtoId) throw new BadRequest('Escolha o produto do módulo.');
  if (produtoId) {
    const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.id, produtoId), isNull(products.deletedAt))).limit(1);
    if (!p) throw new BadRequest('O produto escolhido não existe (ou está na lixeira).');
  }
  if (moduloId) {
    const [m] = await db.select({ productId: productModules.productId }).from(productModules).where(and(eq(productModules.id, moduloId), isNull(productModules.deletedAt))).limit(1);
    if (!m || m.productId !== produtoId) throw new BadRequest('O módulo escolhido não é deste produto.');
  }
  return { produtoId, moduloId };
}

/** Os arquivos citados no texto existem; os que ainda não são de ninguém passam a ser deste tutorial. */
async function ligarArquivos(tx: Transacao, articleId: string, texto: string | null) {
  const citados = arquivosDoTexto(texto);
  if (!citados.length) return;
  const rows = await tx.select({ id: portalFiles.id, articleId: portalFiles.articleId }).from(portalFiles)
    .where(and(inArray(portalFiles.id, citados), isNull(portalFiles.deletedAt)));
  if (rows.length < citados.length) throw new BadRequest('O texto cita um arquivo que não chegou ao servidor. Suba o arquivo de novo.');
  const soltos = rows.filter((r) => !r.articleId).map((r) => r.id);
  if (soltos.length) await tx.update(portalFiles).set({ articleId }).where(inArray(portalFiles.id, soltos));
}

/**
 * O vídeo principal (1.9): tem de ser um vídeo que subiu e ainda não é de outro tutorial. Passa a
 * ser deste (como os arquivos citados no texto) — é assim que o cliente consegue abrir.
 */
async function ligarVideoPrincipal(tx: Transacao, articleId: string, videoId: string | null) {
  if (!videoId) return null;
  const [v] = await tx.select({ id: portalFiles.id, kind: portalFiles.kind, articleId: portalFiles.articleId }).from(portalFiles)
    .where(and(eq(portalFiles.id, videoId), isNull(portalFiles.deletedAt))).limit(1);
  if (!v || v.kind !== 'video' || (v.articleId && v.articleId !== articleId)) throw new BadRequest('O vídeo principal não chegou ao servidor (ou é de outro tutorial). Suba o vídeo de novo.');
  if (!v.articleId) await tx.update(portalFiles).set({ articleId }).where(eq(portalFiles.id, v.id));
  return v.id;
}

const limpo = (t: string | null | undefined) => {
  const s = (t ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/^\n+|\s+$/g, '');
  return s || null;
};
// a notícia não fica "em destaque" (o Início mostra as notícias no lugar dos destaques, 08/12)
const doFormulario = (d: TutorialGravar, tipo: TipoDeArtigoDoPortal) => ({ title: d.titulo.trim(), summary: limpo(d.resumo), body: limpo(d.texto), featured: tipo === 'tutorial' && d.destaque });

export async function criarTutorial(db: Db, d: TutorialGravar, quem: Quem) {
  const campos = doFormulario(d, d.tipo);
  const video = d.videoPrincipalId ?? null;
  if (d.publicar) { const falta = faltaParaPublicarTutorial({ titulo: campos.title, texto: campos.body, resumo: campos.summary, videoPrincipal: video }, d.tipo); if (falta) throw new BadRequest(falta); }
  const { produtoId, moduloId } = await conferirProduto(db, d);
  const topicId = await conferirTopico(db, d.topicoId, produtoId, d.tipo, null);
  return db.transaction(async (tx) => {
    const id = newId();
    const [t] = await tx.insert(portalArticles).values({
      id, ...campos, kind: d.tipo, onlySupervisors: d.tipo === 'noticia' && !!d.soSupervisores,
      productId: produtoId, moduleId: moduloId, topicId, status: d.publicar ? 'publicado' : 'rascunho',
      publishedAt: d.publicar ? new Date() : null, authorId: quem.id, updatedById: quem.id,
    }).returning();
    await ligarArquivos(tx, id, campos.body);
    const mainVideoId = await ligarVideoPrincipal(tx, id, video);
    if (!mainVideoId) return t!;
    const [comVideo] = await tx.update(portalArticles).set({ mainVideoId }).where(eq(portalArticles.id, id)).returning();
    return comVideo!;
  });
}

export async function atualizarTutorial(db: Db, numero: number, d: TutorialGravar, quem: Quem) {
  const atual = await tutorialOu404(db, numero);
  if (d.versao != null && d.versao !== atual.version) {
    const [quemMexeu] = atual.updatedById ? await db.select({ nome: users.name }).from(users).where(eq(users.id, atual.updatedById)) : [];
    throw new Conflict(`${quemMexeu?.nome ?? 'Outra pessoa'} salvou este tutorial enquanto você editava. Copie o que você escreveu, abra o tutorial de novo e junte as duas mudanças.`);
  }
  // publicado continua publicado (para tirar do portal: voltar para rascunho é pelo botão, ou a lixeira); o tipo não muda
  const publicar = d.publicar;
  const campos = doFormulario(d, tipoDe(atual));
  // sem o campo (tela antiga), o vídeo principal fica como estava; nulo tira
  const video = d.videoPrincipalId === undefined ? atual.mainVideoId : d.videoPrincipalId;
  if (publicar) { const falta = faltaParaPublicarTutorial({ titulo: campos.title, texto: campos.body, resumo: campos.summary, videoPrincipal: video }, tipoDe(atual)); if (falta) throw new BadRequest(falta); }
  const { produtoId, moduloId } = await conferirProduto(db, d);
  const topicId = await conferirTopico(db, d.topicoId, produtoId, tipoDe(atual), atual.topicId);
  return db.transaction(async (tx) => {
    await ligarArquivos(tx, atual.id, campos.body);
    const mainVideoId = await ligarVideoPrincipal(tx, atual.id, video);
    const [t] = await tx.update(portalArticles).set({
      ...campos, onlySupervisors: tipoDe(atual) === 'noticia' && (d.soSupervisores ?? atual.onlySupervisors),
      mainVideoId, productId: produtoId, moduleId: moduloId, topicId, status: publicar ? 'publicado' : 'rascunho',
      publishedAt: atual.publishedAt ?? (publicar ? new Date() : null),
      version: atual.version + 1, updatedById: quem.id, updatedAt: new Date(),
    }).where(eq(portalArticles.id, atual.id)).returning();
    return { antes: atual, depois: t! };
  });
}

export async function apagarTutorial(db: Db, numero: number) {
  const t = await tutorialOu404(db, numero);
  await db.update(portalArticles).set({ deletedAt: new Date() }).where(eq(portalArticles.id, t.id));
  return t;
}

export async function restaurarTutorial(db: Db, id: string) {
  const [row] = await db.update(portalArticles).set({ deletedAt: null, updatedAt: new Date() }).where(eq(portalArticles.id, id)).returning();
  if (!row) throw new NotFound('Tutorial');
  return row;
}

// ---------------------------------------------------------------------
// Os arquivos
// ---------------------------------------------------------------------

/** O tipo de verdade da imagem, pelos primeiros bytes (não pelo nome nem pelo que o navegador disse). */
export function tipoDaImagem(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && (b.subarray(0, 6).toString('ascii') === 'GIF87a' || b.subarray(0, 6).toString('ascii') === 'GIF89a')) return 'image/gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

/** Guarda uma imagem ou um arquivo (no banco). */
export async function guardarNoBanco(db: Db, tipo: 'imagem' | 'arquivo', nome: string, mime: string, conteudo: Buffer, quem: Quem) {
  const mimeDeVerdade = tipo === 'imagem' ? tipoDaImagem(conteudo) : (mime || 'application/octet-stream');
  if (tipo === 'imagem' && !mimeDeVerdade) throw new BadRequest('No meio do texto só entra imagem PNG, JPG, WEBP ou GIF.');
  const problema = problemaDoArquivo(tipo, mimeDeVerdade!, conteudo.length);
  if (problema) throw new BadRequest(problema);
  const [f] = await db.insert(portalFiles).values({
    id: newId(), kind: tipo, fileName: nome.slice(0, 200) || (tipo === 'imagem' ? 'print' : 'arquivo'), mimeType: mimeDeVerdade!,
    sizeBytes: conteudo.length, dataBase64: conteudo.toString('base64'), uploadedById: quem.id,
  }).returning();
  return descricaoDoArquivo(f!, 'portal-admin');
}

/**
 * Guarda um vídeo em disco, sem carregar na memória. `truncado()` diz se passou do limite no meio
 * do caminho (o multipart corta o arquivo): aí nada fica guardado.
 */
export async function guardarVideo(db: Db, nome: string, mime: string, corpo: Readable, truncado: () => boolean, quem: Quem) {
  const v = await gravarVideoNoDisco(pastaDosVideos(), mime, corpo, truncado);
  const [f] = await db.insert(portalFiles).values({
    id: v.id, kind: 'video', fileName: nome.slice(0, 200) || 'video', mimeType: mime, sizeBytes: v.size, diskName: v.diskName, uploadedById: quem.id,
  }).returning();
  return descricaoDoArquivo(f!, 'portal-admin');
}

/** Quanto o portal ocupa: os vídeos no disco do servidor (não entram no backup diário) e o resto no banco. */
export async function espaco(db: Db) {
  const rows = await db.select({ kind: portalFiles.kind, n: sql<number>`count(*)::int`, bytes: sql<number>`coalesce(sum(${portalFiles.sizeBytes}), 0)::bigint` })
    .from(portalFiles).where(isNull(portalFiles.deletedAt)).groupBy(portalFiles.kind);
  const de = (k: string) => rows.find((r) => r.kind === k);
  return {
    videos: Number(de('video')?.n ?? 0), bytesVideos: Number(de('video')?.bytes ?? 0),
    arquivos: Number(de('imagem')?.n ?? 0) + Number(de('arquivo')?.n ?? 0), bytesArquivos: Number(de('imagem')?.bytes ?? 0) + Number(de('arquivo')?.bytes ?? 0),
  };
}

/** O arquivo para mandar: de onde ler (banco ou disco), o tipo e se baixa. */
export type ArquivoParaMandar = { row: LinhaArquivo; caminho: string | null; buffer: Buffer | null };
function paraMandar(row: LinhaArquivo): ArquivoParaMandar {
  if (row.kind === 'video') return { row, caminho: row.diskName ? join(pastaDosVideos(), row.diskName) : null, buffer: null };
  return { row, caminho: null, buffer: Buffer.from(row.dataBase64 ?? '', 'base64') };
}

/** A equipe vê qualquer arquivo (inclusive o de rascunho e o que ainda não está em tutorial). */
export async function arquivoParaEquipe(db: Db, id: string): Promise<ArquivoParaMandar> {
  const [row] = await db.select().from(portalFiles).where(and(eq(portalFiles.id, id), isNull(portalFiles.deletedAt))).limit(1);
  if (!row) throw new NotFound('Arquivo');
  return paraMandar(row);
}

// ---------------------------------------------------------------------
// Os acessos: o suporte cria o login e a senha, o cliente usa (decisão 0045, Patch 1.9). O WhatsApp e o e-mail da pessoa são os do contato
// do cliente que é ela (decisão 0083, Patch 2.6.6)
// ---------------------------------------------------------------------

function comoAcesso(u: LinhaAcesso, cliente: { nome: string; naBase: boolean; motivo: string | null } | undefined, pessoas: Map<string, string>, onde: OndeChega) {
  return {
    id: u.id, nome: u.name, login: u.login, clienteId: u.clientId, cliente: cliente?.nome ?? '—',
    /** o contato do cliente que é esta pessoa, e o WhatsApp e o e-mail por onde os avisos chegam nela */
    ...onde,
    /** supervisor (decisão 0084): recebe e vê também o que é só para eles */
    supervisor: u.supervisor,
    situacao: situacaoDoAcesso({ ativo: u.active, temSenha: !!u.passwordHash }, cliente?.naBase ?? false),
    motivo: cliente?.naBase ? null : cliente?.motivo ?? null,
    /** a senha está no cofre: a equipe pode ver (o olho). Não está: foi criada pela pessoa, no convite do 1.8 */
    senhaGuardada: !!u.passwordSecretId,
    ultimoAcesso: u.lastLoginAt?.toISOString() ?? null, acessos: u.loginCount,
    criadoPor: u.createdById ? pessoas.get(u.createdById) ?? null : null, criadoEm: u.createdAt.toISOString(),
  };
}

export async function listarAcessos(db: Db, f: { clienteId?: string; q?: string }) {
  let rows = await db.select().from(portalUsers).where(f.clienteId ? eq(portalUsers.clientId, f.clienteId) : undefined).orderBy(portalUsers.name);
  const ids = [...new Set(rows.map((r) => r.clientId))];
  const [clientesInfo, pessoas, contatos] = await Promise.all([clientesNaBase(db, ids), nomesDePessoas(db, rows.map((r) => r.createdById)), contatosAtivosDe(db, ids)]);
  const termo = (f.q ?? '').trim().toLowerCase();
  if (termo) rows = rows.filter((r) => `${r.name} ${r.login} ${clientesInfo.get(r.clientId)?.nome ?? ''}`.toLowerCase().includes(termo));
  const doCliente = new Map<string, typeof contatos>();
  for (const c of contatos) doCliente.set(c.clienteId, [...(doCliente.get(c.clienteId) ?? []), c]);
  return rows.map((u) => comoAcesso(u, clientesInfo.get(u.clientId), pessoas, ondeChega({ clienteId: u.clientId, nome: u.name, login: u.login, contatoId: u.contactId }, doCliente.get(u.clientId) ?? [])));
}

/** Os acessos de um cliente, e se ele está na base (a aba Portal da ficha). */
export async function acessosDoCliente(db: Db, clientId: string) {
  const info = (await clientesNaBase(db, [clientId])).get(clientId);
  if (!info) throw new NotFound('Cliente');
  return { naBase: info.naBase, motivo: info.motivo, acessos: await listarAcessos(db, { clienteId: clientId }) };
}

async function acessoOu404(db: Db, id: string) {
  const [u] = await db.select().from(portalUsers).where(eq(portalUsers.id, id)).limit(1);
  if (!u) throw new NotFound('Acesso');
  return u;
}

async function nomeDoCliente(db: Db, clientId: string) {
  const [c] = await db.select({ nome: clients.tradeName }).from(clients).where(eq(clients.id, clientId)).limit(1);
  return c?.nome ?? '—';
}

/** O login é único no portal inteiro (de qualquer cliente). */
async function loginLivre(db: Db, login: string, menosId?: string) {
  const [outro] = await db.select({ id: portalUsers.id, clientId: portalUsers.clientId }).from(portalUsers).where(eq(portalUsers.login, login)).limit(1);
  if (outro && outro.id !== menosId) throw new Conflict(`Este login já é de outra pessoa (${await nomeDoCliente(db, outro.clientId)}). Escolha outro.`);
}

const rotuloDaSenha = (nome: string, cliente: string) => `Senha do portal do cliente — ${nome} (${cliente})`;

/**
 * Grava a senha nos dois lugares: o hash (é com ele que a entrada confere) e a cópia cifrada no
 * cofre, para a equipe ver quando a pessoa esquecer. O convite antigo, se havia, deixa de valer.
 */
async function gravarSenha(db: Db, vault: SecretsVault, u: Pick<LinhaAcesso, 'id' | 'name' | 'clientId' | 'passwordSecretId'>, senha: string, quemId: string | null) {
  const passwordHash = await argon2.hash(senha, { type: argon2.argon2id });
  const passwordSecretId = await vault.save(db, { existingId: u.passwordSecretId, label: rotuloDaSenha(u.name, await nomeDoCliente(db, u.clientId)), plain: senha, userId: quemId });
  await db.update(portalUsers).set({ passwordHash, passwordSecretId, inviteTokenHash: null, inviteExpiresAt: null, updatedAt: new Date() }).where(eq(portalUsers.id, u.id));
}

/** O que mudou nos Contatos do cliente junto com o acesso, para a auditoria (nulo: nada). `antes` nulo: a pessoa acabou de entrar neles. */
export type MudouNosContatos = { antes: ContatoDoCliente | null; depois: ContatoDoCliente } | null;

/** O contato do cliente que é a pessoa do acesso (a regra é a `contatoDoAcesso`): acha ou inclui, e grava nele o WhatsApp e o e-mail. */
async function gravarContato(db: Db, clientId: string, nome: string, d: ContatoNoAcesso, quemId: string): Promise<{ id: string | null; mudou: MudouNosContatos }> {
  const r = contatoDoAcesso({ nome, ...d }, await contatosAtivosDe(db, [clientId]));
  if ('erro' in r) throw new Conflict(r.erro);
  if (r.faz === 'nada') return { id: null, mudou: null };
  if (r.faz === 'cria') {
    const { contato } = await criarContato(db, clientId, { nome, whatsapp: d.whatsapp, email: d.email, cargo: null, ativo: true }, quemId);
    return { id: contato.id, mudou: { antes: null, depois: contato } };
  }
  const c = r.contato;
  return { id: c.id, mudou: r.muda.length ? await alterarContato(db, clientId, c.id, { nome: c.nome, ...r.fica, cargo: c.cargo, ativo: true }) : null };
}
const SEM_CONTATO: ContatoNoAcesso = { id: null, whatsapp: null, email: null };

/** Dá acesso a uma pessoa do cliente, com o login e a senha que o suporte escolheu, e guarda o WhatsApp e o e-mail dela nos Contatos. */
export async function criarAcesso(db: Db, vault: SecretsVault, clientId: string, d: AcessoCriar, quem: Quem) {
  const [c] = await db.select({ id: clients.id, nome: clients.tradeName, deletedAt: clients.deletedAt }).from(clients).where(eq(clients.id, clientId)).limit(1);
  if (!c || c.deletedAt) throw new NotFound('Cliente');
  await loginLivre(db, d.login);
  return db.transaction(async (tx) => {
    const contato = await gravarContato(tx, clientId, d.nome, d.contato ?? SEM_CONTATO, quem.id);
    const [u] = await tx.insert(portalUsers).values({ id: newId(), clientId, name: d.nome, login: d.login, contactId: contato.id, supervisor: d.supervisor, createdById: quem.id }).returning();
    await gravarSenha(tx, vault, u!, d.senha, quem.id);
    return { acesso: u!, cliente: c.nome, contato: contato.mudou };
  });
}

/** O suporte troca a senha (a pessoa esqueceu, ou o acesso do 1.8 ainda não tinha). As sessões abertas caem. */
export async function definirSenha(db: Db, vault: SecretsVault, id: string, senha: string, quem: Quem) {
  const u = await acessoOu404(db, id);
  if (!u.active) throw new BadRequest('O acesso está bloqueado. Desbloqueie antes de trocar a senha.');
  await gravarSenha(db, vault, u, senha, quem.id);
  await db.delete(portalSessions).where(eq(portalSessions.portalUserId, id));
  return { acesso: u, cliente: await nomeDoCliente(db, u.clientId) };
}

/** A senha guardada, para a equipe passar de novo à pessoa (quem pede é a rota, que registra na auditoria). */
export async function verSenha(db: Db, vault: SecretsVault, id: string) {
  const u = await acessoOu404(db, id);
  const cliente = await nomeDoCliente(db, u.clientId);
  if (!u.passwordSecretId) throw new BadRequest('Esta senha foi criada pela própria pessoa, pelo convite: ela não fica guardada. Troque a senha para passar uma nova.');
  const s = await vault.read(db, u.passwordSecretId);
  if (!s) throw new NotFound('Senha');
  return { acesso: u, cliente, senha: s.value };
}

/** Bloquear derruba a sessão aberta na hora; desbloquear devolve o acesso com a mesma senha. */
export async function bloquearAcesso(db: Db, id: string, bloquear: boolean) {
  const u = await acessoOu404(db, id);
  await db.update(portalUsers).set({ active: !bloquear, updatedAt: new Date() }).where(eq(portalUsers.id, id));
  if (bloquear) await db.delete(portalSessions).where(eq(portalSessions.portalUserId, id));
  return u;
}

/**
 * Corrige o nome, o login, o WhatsApp, o e-mail e se é supervisor (a senha fica a mesma; o nome novo vai também para o rótulo do cofre). Sem
 * `d.contato` ou sem `d.supervisor`, ficam como estão.
 */
export async function atualizarAcesso(db: Db, id: string, d: AcessoCorrigir, quem: Quem) {
  const u = await acessoOu404(db, id);
  await loginLivre(db, d.login, id);
  const cliente = await nomeDoCliente(db, u.clientId);
  return db.transaction(async (tx) => {
    const contato = d.contato ? await gravarContato(tx, u.clientId, d.nome, d.contato, quem.id) : null;
    const [novo] = await tx.update(portalUsers).set({ name: d.nome, login: d.login, supervisor: d.supervisor ?? u.supervisor, ...(contato ? { contactId: contato.id } : {}), updatedAt: new Date() }).where(eq(portalUsers.id, id)).returning();
    if (u.passwordSecretId && u.name !== novo!.name) await tx.update(secrets).set({ label: rotuloDaSenha(novo!.name, cliente) }).where(eq(secrets.id, u.passwordSecretId));
    return { antes: u, depois: novo!, cliente, contato: contato?.mudou ?? null };
  });
}

// ---------------------------------------------------------------------
// O lado do cliente: entrar, a sessão, o convite
// ---------------------------------------------------------------------

/**
 * Quem está no portal agora: a pessoa, o cliente e o que ele tem. Quando é alguém da equipe
 * (`equipe`, decisão 0044), o "cliente" é a Equipe Ingline e vale o catálogo inteiro: vê todos os
 * tutoriais publicados.
 */
export type SessaoPortal = {
  sid: string;
  equipe: boolean;
  /** o login: o da pessoa do cliente, ou o e-mail de quem é da equipe. `supervisor`: o acesso da pessoa está marcado assim (a equipe, não) */
  usuario: { id: string; nome: string; login: string; supervisor: boolean };
  /** `logoVersao`: quando a logo do cliente mudou (o endereço da logo leva o cliente e a versão; 2.6.1), ou nulo sem logo */
  cliente: { id: string; nome: string; logoVersao: number | null };
  ativos: { produtos: string[]; modulos: string[] };
};
/** Por que a sessão não vale (para a tela dizer). */
export type MotivoSemSessao = 'bloqueado' | 'fora_da_base' | null;
/** De quem é a sessão: uma pessoa do cliente ou alguém da equipe (com o login do Gestor). */
export type DonoDaSessao = { portalUserId: string } | { staffUserId: string };

export const DIAS_DA_SESSAO = 30;

export async function criarSessao(db: Db, dono: DonoDaSessao, ip: string, userAgent: string | undefined) {
  const id = novoCodigo();
  const expiresAt = new Date(Date.now() + DIAS_DA_SESSAO * 86_400_000);
  const quem = 'portalUserId' in dono ? { portalUserId: dono.portalUserId } : { staffUserId: dono.staffUserId };
  await db.insert(portalSessions).values({ id, ...quem, expiresAt, ip, userAgent: userAgent?.slice(0, 300) ?? null });
  // as entradas da pessoa do cliente contam no acesso dela; as da equipe ficam na auditoria
  if ('portalUserId' in dono) {
    await db.update(portalUsers).set({ lastLoginAt: new Date(), loginCount: sql`${portalUsers.loginCount} + 1` }).where(eq(portalUsers.id, dono.portalUserId));
  }
  return id;
}

export async function destruirSessao(db: Db, sid: string) {
  await db.delete(portalSessions).where(eq(portalSessions.id, sid));
}

/** Derruba as sessões do portal de alguém da equipe (a senha mudou no Gestor, ou o usuário foi desativado). */
export async function derrubarSessoesDaEquipe(db: Db | Transacao, userId: string) {
  await db.delete(portalSessions).where(eq(portalSessions.staffUserId, userId));
}

/** O catálogo inteiro: a equipe vê os tutoriais de todos os produtos e módulos. */
async function catalogoInteiro(db: Db) {
  const [ps, ms] = await Promise.all([db.select({ id: products.id }).from(products), db.select({ id: productModules.id }).from(productModules)]);
  return { produtos: ps.map((p) => p.id), modulos: ms.map((m) => m.id) };
}

/**
 * Lê a sessão e confere, a cada pedido, que quem entrou ainda pode: a pessoa do cliente ativa e o
 * cliente na base; o usuário da equipe ativo no Gestor.
 */
export async function lerSessao(db: Db, sid: string): Promise<{ sessao: SessaoPortal | null; motivo: MotivoSemSessao }> {
  const [row] = await db.select({
    sid: portalSessions.id, expiresAt: portalSessions.expiresAt, daEquipe: portalSessions.staffUserId,
    uid: portalUsers.id, nome: portalUsers.name, login: portalUsers.login, ativo: portalUsers.active, supervisor: portalUsers.supervisor,
    cid: clients.id, cliente: clients.tradeName, arquivado: clients.archived, deletedAt: clients.deletedAt,
    eid: users.id, eNome: users.name, eEmail: users.email, eAtivo: users.active,
  }).from(portalSessions)
    .leftJoin(portalUsers, eq(portalUsers.id, portalSessions.portalUserId))
    .leftJoin(clients, eq(clients.id, portalUsers.clientId))
    .leftJoin(users, eq(users.id, portalSessions.staffUserId))
    .where(and(eq(portalSessions.id, sid), gt(portalSessions.expiresAt, new Date()))).limit(1);
  if (!row) return { sessao: null, motivo: null };

  let sessao: SessaoPortal;
  if (row.daEquipe) {
    if (!row.eid || !row.eAtivo) return { sessao: null, motivo: 'bloqueado' };
    sessao = {
      sid: row.sid, equipe: true, usuario: { id: row.eid, nome: row.eNome!, login: row.eEmail!, supervisor: false },
      cliente: { id: '', nome: NOME_DA_EQUIPE_NO_PORTAL, logoVersao: null }, ativos: await catalogoInteiro(db),
    };
  } else {
    if (!row.uid || !row.cid) return { sessao: null, motivo: null };
    if (!row.ativo) return { sessao: null, motivo: 'bloqueado' };
    const [ativos, [logo]] = await Promise.all([
      ativosDoCliente(db, row.cid),
      db.select({ em: clientLogos.updatedAt }).from(clientLogos).where(eq(clientLogos.clientId, row.cid)).limit(1),
    ]);
    if (!clienteNaBase({ arquivado: !!row.arquivado, naLixeira: !!row.deletedAt, produtosAtivos: ativos.produtos.length })) return { sessao: null, motivo: 'fora_da_base' };
    sessao = {
      sid: row.sid, equipe: false, usuario: { id: row.uid, nome: row.nome!, login: row.login!, supervisor: !!row.supervisor },
      cliente: { id: row.cid, nome: row.cliente!, logoVersao: logo ? logo.em.getTime() : null }, ativos,
    };
  }
  // a sessão "desliza": cada uso renova os 30 dias (no máximo uma vez por dia, para não escrever à toa)
  if (row.expiresAt.getTime() - Date.now() < (DIAS_DA_SESSAO - 1) * 86_400_000) {
    await db.update(portalSessions).set({ expiresAt: new Date(Date.now() + DIAS_DA_SESSAO * 86_400_000) }).where(eq(portalSessions.id, sid));
  }
  return { sessao, motivo: null };
}

const SEM_ACESSO = 'Seu acesso ao portal está suspenso. Fale com o suporte da Ingline.';

/** Quem a senha abriu: a pessoa do cliente, ou alguém da equipe (que talvez ainda deva o código de 6 dígitos). */
export type Entrada =
  | { tipo: 'cliente'; id: string }
  | { tipo: 'equipe'; id: string; nome: string; precisaCodigo: boolean };

/**
 * Entrar. Primeiro o acesso de cliente com este login; se não houver (ou a senha não for a dele), o
 * usuário da equipe com este e-mail — a mesma senha do Gestor (decisão 0044). A mesma mensagem para
 * login que não existe e senha errada (não revelar quem tem acesso); o usuário desativado no Gestor
 * também não entra aqui.
 */
export async function entrar(db: Db, login: string, senha: string): Promise<Entrada> {
  const [u] = await db.select().from(portalUsers).where(eq(portalUsers.login, login)).limit(1);
  if (u?.passwordHash && (await argon2.verify(u.passwordHash, senha))) {
    if (!u.active) throw new Forbidden(SEM_ACESSO);
    const info = (await clientesNaBase(db, [u.clientId])).get(u.clientId);
    if (!info?.naBase) throw new Forbidden(SEM_ACESSO);
    return { tipo: 'cliente', id: u.id };
  }
  const [e] = await db.select({ id: users.id, nome: users.name, hash: users.passwordHash, ativo: users.active, duasEtapas: users.totpEnabledAt })
    .from(users).where(eq(users.email, login)).limit(1);
  if (e?.ativo && (await argon2.verify(e.hash, senha))) return { tipo: 'equipe', id: e.id, nome: e.nome, precisaCodigo: !!e.duasEtapas };
  throw new Unauthorized('Login ou senha incorretos');
}

/**
 * A pessoa troca a própria senha (Minha conta). A cópia do cofre acompanha: a equipe continua vendo
 * a senha certa para ajudar quando ela esquecer (a tela avisa a pessoa disso). As outras sessões caem.
 */
export async function trocarSenha(db: Db, vault: SecretsVault, s: SessaoPortal, atual: string, nova: string) {
  // a senha de quem é da equipe é a do Gestor: troca lá, em Minha conta (e o portal acompanha)
  if (s.equipe) throw new BadRequest('Sua senha é a do Ingline Gestão: troque por lá, em Minha conta.');
  const [u] = await db.select().from(portalUsers).where(eq(portalUsers.id, s.usuario.id)).limit(1);
  if (!u?.passwordHash || !(await argon2.verify(u.passwordHash, atual))) throw new BadRequest('A senha atual não confere.');
  await gravarSenha(db, vault, u, nova, null);
  // as outras sessões caem; esta continua
  await db.delete(portalSessions).where(and(eq(portalSessions.portalUserId, u.id), sql`${portalSessions.id} <> ${s.sid}`));
  return u;
}

// ---------------------------------------------------------------------
// O lado do cliente: o que ele vê
// ---------------------------------------------------------------------

/** Esta sessão vê o que é só para supervisores? Quem é, e a equipe (é como ela confere o que os clientes veem). */
export const veOsDosSupervisores = (s: SessaoPortal) => s.equipe || s.usuario.supervisor;
/** O que esta sessão vê: o publicado, de todos os produtos (2.6.1); o que é só para supervisores, só quem é (2.6.6). */
const visivel = (s: SessaoPortal) => and(isNull(portalArticles.deletedAt), eq(portalArticles.status, 'publicado'), veOsDosSupervisores(s) ? undefined : eq(portalArticles.onlySupervisors, false));

async function tutoriaisVisiveis(db: Db, s: SessaoPortal, tipo: TipoDeArtigoDoPortal = 'tutorial') {
  return db.select().from(portalArticles).where(and(visivel(s), eq(portalArticles.kind, tipo)));
}

/** Do publicado por último para o mais antigo. */
const doMaisRecente = (a: LinhaTutorial, b: LinhaTutorial) => (b.publishedAt ?? b.updatedAt).getTime() - (a.publishedAt ?? a.updatedAt).getTime() || b.number - a.number;

/** O cartão da notícia no feed (08/12): a data em que foi publicada e a capa (a primeira imagem do texto). */
function cartaoDaNoticia(t: LinhaTutorial, cat: Catalogo, base: 'portal' | 'portal-admin') {
  const c = cartao(t, cat);
  const capa = capaDoTexto(t.body);
  return {
    id: c.id, numero: c.numero, titulo: c.titulo, resumo: c.resumo, caminho: c.caminho, produto: c.produto, modulo: c.modulo, temVideo: c.temVideo, soSupervisores: c.soSupervisores,
    publicadaEm: (t.publishedAt ?? t.updatedAt).toISOString(), capa: capa ? { id: capa, url: `${base}/arquivos/${capa}` } : null,
  };
}

/** A página inicial: os produtos dele (com quantos tutoriais), as notícias (no lugar dos destaques, 08/12), os novos e o suporte. */
export async function inicio(db: Db, s: SessaoPortal) {
  const [rows, noticias, cat, ajustes] = await Promise.all([tutoriaisVisiveis(db, s), tutoriaisVisiveis(db, s, 'noticia'), nomesDoCatalogo(db), lerAjustes(db)]);
  // os produtos que têm tutorial (os que ele não tem também: é divulgação, 2.6.1) e os dele, mesmo sem tutorial, na ordem do cadastro
  const produtos = (await opcoes(db)).produtos.filter((p) => s.ativos.produtos.includes(p.id) || rows.some((t) => t.productId === p.id));
  const recentes = [...rows].sort(doMaisRecente).slice(0, 6);
  return {
    portal: ajustes,
    produtos: produtos.map((p) => ({ id: p.id, nome: p.nome, cor: p.cor, tutoriais: rows.filter((t) => t.productId === p.id).length })),
    geral: rows.filter((t) => !t.productId).length,
    noticias: [...noticias].sort(doMaisRecente).slice(0, NOTICIAS_NO_INICIO).map((t) => cartaoDaNoticia(t, cat, 'portal')),
    recentes: recentes.map((t) => cartao(t, cat)),
    total: rows.length,
  };
}

/** As notícias que esta sessão vê, da mais recente para a mais antiga. */
export async function noticiasDoCliente(db: Db, s: SessaoPortal) {
  const [rows, cat] = await Promise.all([tutoriaisVisiveis(db, s, 'noticia'), nomesDoCatalogo(db)]);
  return { items: [...rows].sort(doMaisRecente).map((t) => cartaoDaNoticia(t, cat, 'portal')) };
}

/** A notícia inteira, se este cliente pode ver. Conta a visita (a da equipe não conta). */
export async function noticiaDoCliente(db: Db, s: SessaoPortal, numero: number) {
  const t = await tutorialVisivelOu404(db, s, numero, 'noticia');
  await contarVisita(db, s, t.id);
  const [cat, arquivos] = await Promise.all([nomesDoCatalogo(db), arquivosDoTutorial(db, t.id)]);
  const descritos = arquivos.map((f) => descricaoDoArquivo(f, 'portal'));
  return { ...cartaoDaNoticia(t, cat, 'portal'), texto: t.body, arquivos: descritos, videoPrincipal: videoPrincipalDe(t, descritos) };
}

/** A mesma pessoa, a mesma busca, dentro deste tempo: é a página que voltou, e não outra busca. */
const BUSCA_REPETIDA_MS = 10 * 60_000;

/**
 * Guarda a busca de uma pessoa do cliente (2.5): o que ela escreveu e quantos tutoriais achou — o relatório de Uso mostra o
 * que os clientes procuram e não acham. A da equipe não entra, nem a de uma letra só, nem a repetida logo em seguida.
 */
async function registrarBusca(db: Db, s: SessaoPortal, q: string, resultados: number) {
  if (s.equipe) return;
  const termo = termoDaBusca(q);
  if (termo.length < 2) return;
  const [recente] = await db.select({ id: portalSearches.id }).from(portalSearches)
    .where(and(eq(portalSearches.portalUserId, s.usuario.id), eq(portalSearches.term, termo), gt(portalSearches.createdAt, new Date(Date.now() - BUSCA_REPETIDA_MS)))).limit(1);
  if (recente) return;
  await db.insert(portalSearches).values({ id: newId(), query: q.trim().slice(0, 200), term: termo.slice(0, 200), results: resultados, portalUserId: s.usuario.id, clientId: s.cliente.id });
}

/** `registrar`: a busca que a pessoa enviou (a página Buscar) fica guardada; a lista que filtra enquanto ela digita, não. */
export async function tutoriaisDoCliente(db: Db, s: SessaoPortal, f: { q?: string; produto?: string; registrar?: boolean }) {
  const [rows, cat] = await Promise.all([tutoriaisVisiveis(db, s), nomesDoCatalogo(db)]);
  const doProduto = rows.filter((t) => !f.produto || (f.produto === 'geral' ? !t.productId : t.productId === f.produto));
  const achados = buscarArtigos(doProduto.map((t) => paraBusca(t, cat)), f.q);
  if (f.q?.trim()) achados.sort((a, b) => b.pontos - a.pontos);
  else achados.sort((a, b) => a.artigo.t.title.localeCompare(b.artigo.t.title, 'pt-BR'));
  if (f.registrar && f.q?.trim()) await registrarBusca(db, s, f.q, achados.length);
  return { items: achados.map((x) => ({ ...cartao(x.artigo.t, cat), trecho: x.trecho })), total: achados.length };
}

/**
 * A visita de uma pessoa do cliente: soma no total do texto e na linha dela em `portal_views` (08/12: quem viu, quantas vezes,
 * a primeira e a última). A da equipe (o login do Gestor) não conta.
 */
async function contarVisita(db: Db, s: SessaoPortal, articleId: string) {
  if (s.equipe) return;
  const agora = new Date();
  await db.update(portalArticles).set({ views: sql`${portalArticles.views} + 1` }).where(eq(portalArticles.id, articleId));
  await db.insert(portalViews).values({ id: newId(), articleId, portalUserId: s.usuario.id, clientId: s.cliente.id, times: 1, firstAt: agora, lastAt: agora })
    .onConflictDoUpdate({ target: [portalViews.articleId, portalViews.portalUserId], set: { times: sql`${portalViews.times} + 1`, lastAt: agora, clientId: s.cliente.id } });
}

/** O tutorial (ou a notícia) que esta sessão pode abrir. A notícia não abre como tutorial, nem o contrário. */
async function tutorialVisivelOu404(db: Db, s: SessaoPortal, numero: number, tipo: TipoDeArtigoDoPortal = 'tutorial') {
  const [t] = await db.select().from(portalArticles).where(and(visivel(s), eq(portalArticles.number, numero), eq(portalArticles.kind, tipo))).limit(1);
  if (!t) throw tipo === 'noticia' ? new AppError(404, 'Notícia não encontrada') : new NotFound('Tutorial');
  return t;
}

/**
 * Um tutorial, se este cliente pode ver. Conta a visita (a da equipe não conta: o número é o dos clientes).
 * `minhaAvaliacao` (2.5): o que esta pessoa respondeu no "Isso resolveu?" (nulo: ainda não respondeu).
 */
export async function tutorialDoCliente(db: Db, s: SessaoPortal, numero: number) {
  const t = await tutorialVisivelOu404(db, s, numero);
  await contarVisita(db, s, t.id);
  const [cat, arquivos, minha] = await Promise.all([
    nomesDoCatalogo(db), arquivosDoTutorial(db, t.id),
    s.equipe ? Promise.resolve([]) : db.select({ resolveu: portalFeedback.helped }).from(portalFeedback)
      .where(and(eq(portalFeedback.articleId, t.id), eq(portalFeedback.portalUserId, s.usuario.id))).limit(1),
  ]);
  const descritos = arquivos.map((f) => descricaoDoArquivo(f, 'portal'));
  return {
    ...cartao(t, cat), texto: t.body, publicadoEm: t.publishedAt?.toISOString() ?? null, arquivos: descritos, videoPrincipal: videoPrincipalDe(t, descritos),
    minhaAvaliacao: minha[0]?.resolveu ?? null,
  };
}

/**
 * O "Isso resolveu?" (2.5): guarda a última resposta desta pessoa para o tutorial (uma linha por pessoa e tutorial). A da
 * equipe não entra na conta — ela só está olhando.
 */
export async function avaliar(db: Db, s: SessaoPortal, numero: number, resolveu: boolean) {
  const t = await tutorialVisivelOu404(db, s, numero);
  if (s.equipe) return;
  await db.insert(portalFeedback).values({ id: newId(), articleId: t.id, portalUserId: s.usuario.id, clientId: s.cliente.id, helped: resolveu })
    .onConflictDoUpdate({ target: [portalFeedback.articleId, portalFeedback.portalUserId], set: { helped: resolveu, clientId: s.cliente.id, updatedAt: new Date() } });
}

/** Um arquivo, se for de um tutorial (ou notícia) que esta sessão pode abrir. */
export async function arquivoParaCliente(db: Db, s: SessaoPortal, id: string): Promise<ArquivoParaMandar> {
  const [row] = await db.select({ f: portalFiles, t: portalArticles }).from(portalFiles)
    .innerJoin(portalArticles, eq(portalArticles.id, portalFiles.articleId))
    .where(and(visivel(s), eq(portalFiles.id, id), isNull(portalFiles.deletedAt))).limit(1);
  if (!row) throw new NotFound('Arquivo');
  return paraMandar(row.f);
}

/** As notícias e os tutoriais ligados aos avisos (2.6.6), pelo id. `noAr`: publicado e fora da lixeira. */
export async function artigosDosAvisos(db: Db, ids: Array<string | null>) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  const linhas = unicos.length ? await db.select().from(portalArticles).where(inArray(portalArticles.id, unicos)) : [];
  return new Map(linhas.map((t) => [t.id, { id: t.id, tipo: tipoDe(t), titulo: t.title, caminho: caminhoDoArtigo(tipoDe(t), t.number, t.title), noAr: !t.deletedAt && t.status === 'publicado', soSupervisores: t.onlySupervisors }]));
}

/** A logo do cliente (o topo do portal fica com a cara dele). */
export async function logoDoCliente(db: Db, clientId: string) {
  const [l] = await db.select().from(clientLogos).where(eq(clientLogos.clientId, clientId)).limit(1);
  if (!l) throw new NotFound('Logo');
  return { mimeType: l.mimeType, buffer: Buffer.from(l.dataBase64, 'base64') };
}
