/**
 * O público das notícias e dos avisos do portal, e quem dele já viu (Patch 2.6.6, decisão 0082). O pedido do Luan (31/12): "nas noticias
 * eu consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou".
 *
 *  - **o público**: os clientes da base (fora do arquivo e da lixeira, com produto ativo; o interno não entra), os contatos deles (os
 *    ativos da aba Contatos e os logins do portal que são um e-mail) e quem deles tem acesso ao portal;
 *  - **quem viu**: na notícia, quem a abriu (`portal_views`); no aviso, quem abriu a página dele ou fechou a faixa
 *    (`portal_notice_views`) e, quando ele leva a uma notícia, quem abriu a notícia. A equipe não conta;
 *  - **quem falta**: quem tem acesso ao portal e ainda não abriu, por usuário (o Luan: "seja por usuário e n por empresa"). As contas, e de
 *    onde vem o WhatsApp de cada um, estão em `@gestor/shared/quem-viu.ts`, as mesmas da prévia.
 */
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { clientContacts, clients, newId, portalArticles, portalNotices, portalNoticeViews, portalUsers, portalViews, subscriptions, type Db } from '@gestor/db';
import { avisoValePara, relatorioDeQuemViu, situacaoDoAviso, type AcessoDoCliente, type ContatoParaAviso, type PublicoDoAviso, type QuemViu, type VisitaDoAcesso } from '@gestor/shared';
import { NotFound } from '../plugins/errors.js';
import type { SessaoPortal } from './portal.js';

export type Publico = { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[] };
export const TODOS: Publico = { publico: 'todos', produtos: [], clientes: [] };
export const publicoDe = (a: { audience: string; productIds: string[]; clientIds: string[] }): Publico => ({ publico: a.audience as PublicoDoAviso, produtos: a.productIds, clientes: a.clientIds });

// ---------- o público ----------

type ClienteDaBase = { id: string; nome: string; produtos: Set<string> };
/** Os clientes que estão na base: fora do arquivo e da lixeira, com produto ativo; o interno (a própria Ingline) não entra. */
export async function clientesDaBase(db: Db): Promise<ClienteDaBase[]> {
  const [base, subs] = await Promise.all([
    db.select({ id: clients.id, nome: clients.tradeName }).from(clients).where(and(eq(clients.archived, false), eq(clients.isInternal, false), isNull(clients.deletedAt))),
    db.select({ clientId: subscriptions.clientId, productId: subscriptions.productId }).from(subscriptions).where(or(isNull(subscriptions.deactivatedAt), gt(subscriptions.deactivatedAt, new Date()))),
  ]);
  const produtosDe = new Map<string, Set<string>>();
  for (const s of subs) produtosDe.set(s.clientId, (produtosDe.get(s.clientId) ?? new Set()).add(s.productId));
  return base.flatMap((c) => { const produtos = produtosDe.get(c.id); return produtos ? [{ ...c, produtos }] : []; });
}
export const doPublico = (base: readonly ClienteDaBase[], p: Publico) => base.filter((c) => avisoValePara(p, { clienteId: c.id, produtos: c.produtos }));

/** Os acessos ativos ao portal destes clientes. */
export async function acessosDosClientes(db: Db, ids: readonly string[]): Promise<AcessoDoCliente[]> {
  if (!ids.length) return [];
  return db.select({ clienteId: portalUsers.clientId, nome: portalUsers.name, login: portalUsers.login }).from(portalUsers)
    .where(and(inArray(portalUsers.clientId, [...ids]), eq(portalUsers.active, true))).orderBy(asc(portalUsers.name));
}

export type GenteDoPublico = { clientes: ClienteDaBase[]; contatos: ContatoParaAviso[]; acessos: AcessoDoCliente[] };
/** Os clientes do público, os contatos deles (os da aba Contatos e, depois, os logins ativos que são um e-mail) e os acessos ativos. */
export async function genteDoPublico(db: Db, p: Publico): Promise<GenteDoPublico> {
  const alvo = doPublico(await clientesDaBase(db), p);
  if (!alvo.length) return { clientes: [], contatos: [], acessos: [] };
  const ids = alvo.map((c) => c.id);
  const [contatos, acessos] = await Promise.all([
    db.select({ clienteId: clientContacts.clientId, nome: clientContacts.name, email: clientContacts.email, whatsapp: clientContacts.phone }).from(clientContacts)
      .where(and(inArray(clientContacts.clientId, ids), eq(clientContacts.active, true))).orderBy(asc(clientContacts.name), asc(clientContacts.id)),
    acessosDosClientes(db, ids),
  ]);
  return { clientes: alvo, contatos: [...contatos, ...acessos.filter((a) => a.login.includes('@')).map((a) => ({ clienteId: a.clienteId, nome: a.nome, email: a.login, whatsapp: null, doPortal: true }))], acessos };
}

// ---------- as visitas ----------

/** Quem abriu cada notícia (ou tutorial): uma linha por pessoa. */
export async function visitasDosArtigos(db: Db, ids: readonly string[]): Promise<Map<string, VisitaDoAcesso[]>> {
  if (!ids.length) return new Map();
  const t = portalViews;
  return porItem(await db.select({ de: t.articleId, clienteId: portalUsers.clientId, nome: portalUsers.name, login: portalUsers.login, cliente: clients.tradeName, vezes: t.times, primeira: t.firstAt, ultima: t.lastAt })
    .from(t).innerJoin(portalUsers, eq(portalUsers.id, t.portalUserId)).leftJoin(clients, eq(clients.id, portalUsers.clientId)).where(inArray(t.articleId, [...ids])));
}
async function visitasNasPaginas(db: Db, ids: readonly string[]): Promise<Map<string, VisitaDoAcesso[]>> {
  if (!ids.length) return new Map();
  const t = portalNoticeViews;
  return porItem(await db.select({ de: t.noticeId, clienteId: portalUsers.clientId, nome: portalUsers.name, login: portalUsers.login, cliente: clients.tradeName, vezes: t.times, primeira: t.firstAt, ultima: t.lastAt })
    .from(t).innerJoin(portalUsers, eq(portalUsers.id, t.portalUserId)).leftJoin(clients, eq(clients.id, portalUsers.clientId)).where(inArray(t.noticeId, [...ids])));
}
function porItem(linhas: Array<{ de: string; clienteId: string; nome: string; login: string; cliente: string | null; vezes: number; primeira: Date; ultima: Date }>): Map<string, VisitaDoAcesso[]> {
  const m = new Map<string, VisitaDoAcesso[]>();
  for (const { de, ...v } of linhas) m.set(de, [...(m.get(de) ?? []), { ...v, cliente: v.cliente ?? '—', primeira: v.primeira.toISOString(), ultima: v.ultima.toISOString() }]);
  return m;
}

/** Quem viu cada aviso: a página dele e, quando ele leva a uma notícia, a notícia (a pessoa das duas entra uma vez só, pela notícia). */
export async function visitasDosAvisos(db: Db, avisos: ReadonlyArray<{ id: string; articleId: string | null }>): Promise<Map<string, VisitaDoAcesso[]>> {
  const [paginas, artigos] = await Promise.all([visitasNasPaginas(db, avisos.map((a) => a.id)), visitasDosArtigos(db, [...new Set(avisos.flatMap((a) => a.articleId ?? []))])]);
  return new Map(avisos.map((a) => {
    const daNoticia = (a.articleId && artigos.get(a.articleId)) || [];
    const logins = new Set(daNoticia.map((v) => v.login));
    return [a.id, [...daNoticia, ...(paginas.get(a.id) ?? []).filter((v) => !logins.has(v.login))]];
  }));
}

/** Uma pessoa do cliente viu o aviso: soma na linha dela. A da equipe (o login do Gestor) não conta. */
export async function contarNoAviso(db: Db, s: SessaoPortal, noticeId: string): Promise<void> {
  if (s.equipe) return;
  const agora = new Date();
  await db.insert(portalNoticeViews).values({ id: newId(), noticeId, portalUserId: s.usuario.id, clientId: s.cliente.id, times: 1, firstAt: agora, lastAt: agora })
    .onConflictDoUpdate({ target: [portalNoticeViews.noticeId, portalNoticeViews.portalUserId], set: { times: sql`${portalNoticeViews.times} + 1`, lastAt: agora, clientId: s.cliente.id } });
}

// ---------- o relatório ----------

/** Quem viu uma notícia (ou um tutorial) e quem ainda não. O público é a base inteira: todo cliente vê todas (2.6.1). */
export async function quemViuOArtigo(db: Db, numero: number): Promise<QuemViu> {
  const [t] = await db.select({ id: portalArticles.id, titulo: portalArticles.title }).from(portalArticles).where(and(eq(portalArticles.number, numero), isNull(portalArticles.deletedAt))).limit(1);
  if (!t) throw new NotFound('Notícia');
  const [gente, visitas, avisos] = await Promise.all([
    genteDoPublico(db, TODOS), visitasDosArtigos(db, [t.id]),
    db.select().from(portalNotices).where(and(eq(portalNotices.articleId, t.id), eq(portalNotices.test, false), isNull(portalNotices.deletedAt))).orderBy(desc(portalNotices.createdAt), desc(portalNotices.id)),
  ]);
  // o aviso para todos que ainda está no ar: mandar para quem falta é mandar ele de novo
  const aviso = avisos.find((a) => a.audience === 'todos' && situacaoDoAviso({ ativo: a.active, fim: a.endsAt }) === 'no_ar');
  return relatorioDeQuemViu({ titulo: t.titulo, ...gente, visitas: visitas.get(t.id) ?? [], avisoId: aviso?.id ?? null });
}

/** Quem viu um aviso e quem do público dele ainda não. */
export async function quemViuOAviso(db: Db, id: string): Promise<QuemViu> {
  const [a] = await db.select().from(portalNotices).where(and(eq(portalNotices.id, id), eq(portalNotices.test, false), isNull(portalNotices.deletedAt))).limit(1);
  if (!a) throw new NotFound('Aviso');
  const [gente, visitas] = await Promise.all([genteDoPublico(db, publicoDe(a)), visitasDosAvisos(db, [a])]);
  return relatorioDeQuemViu({ titulo: a.title, ...gente, visitas: visitas.get(a.id) ?? [], avisoId: situacaoDoAviso({ ativo: a.active, fim: a.endsAt }) === 'no_ar' ? a.id : null });
}
