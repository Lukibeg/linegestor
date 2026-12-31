/**
 * O público das notícias e dos avisos do portal, e quem dele já viu (Patch 2.6.6, decisões 0082 e 0084). O pedido do Luan (31/12): "nas
 * noticias eu consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou".
 *
 *  - **o público**: os clientes da base (fora do arquivo e da lixeira, com produto ativo; o interno não entra) e, deles, quem tem acesso ao
 *    portal. No que é só para supervisores, só os acessos marcados assim. Os contatos do cliente vêm junto porque é neles que estão o
 *    WhatsApp e o e-mail de cada pessoa: quem é contato e não tem acesso não recebe;
 *  - **quem viu**: na notícia, quem a abriu (`portal_views`); no aviso, quem abriu a página dele ou fechou a faixa
 *    (`portal_notice_views`) e, quando ele leva a uma notícia, quem abriu a notícia. A equipe não conta;
 *  - **quem falta**: quem tem acesso ao portal e ainda não abriu, por usuário (o Luan: "seja por usuário e n por empresa"). As contas estão em
 *    `@gestor/shared/quem-viu.ts`, e de onde vem o WhatsApp de cada um, em `acesso-contato.ts` (decisão 0083): as mesmas da prévia.
 */
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { clients, newId, portalArticles, portalNotices, portalNoticeViews, portalUsers, portalViews, subscriptions, type Db } from '@gestor/db';
import {
  acessosDoPublico, avisoValePara, loginsQueSaoEmail, relatorioDeQuemViu, situacaoDoAviso, visitasDoAviso, visitasQueValem,
  type AcessoDoCliente, type GenteDoPublico, type PublicoDoAviso, type QuemViu, type VisitaDoAcesso,
} from '@gestor/shared';
import { NotFound } from '../plugins/errors.js';
import { contatosAtivosDe } from './clients.js';
import type { SessaoPortal } from './portal.js';

export type Publico = { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[]; soSupervisores: boolean };
export const publicoDe = (a: Pick<typeof portalNotices.$inferSelect, 'audience' | 'productIds' | 'clientIds' | 'onlySupervisors'>): Publico => ({
  publico: a.audience as PublicoDoAviso, produtos: a.productIds, clientes: a.clientIds, soSupervisores: a.onlySupervisors,
});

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
const idsDe = (l: ReadonlyArray<{ id: string }>) => new Set(l.map((x) => x.id));
export const doPublico = (base: readonly ClienteDaBase[], p: Publico) => base.filter((c) => avisoValePara(p, { clienteId: c.id, produtos: c.produtos }));

/** Quem entra no portal, destes clientes: o acesso ativo e com senha (o do convite do 1.8 que não foi usado ainda não tem). */
export async function acessosDosClientes(db: Db, ids: readonly string[]): Promise<AcessoDoCliente[]> {
  if (!ids.length) return [];
  return db.select({ clienteId: portalUsers.clientId, nome: portalUsers.name, login: portalUsers.login, contatoId: portalUsers.contactId, supervisor: portalUsers.supervisor }).from(portalUsers)
    .where(and(inArray(portalUsers.clientId, [...ids]), eq(portalUsers.active, true), isNotNull(portalUsers.passwordHash))).orderBy(asc(portalUsers.name));
}

/** Os clientes do público, as pessoas deles com acesso ao portal (ou só os supervisores) e os contatos deles, com os logins que são um e-mail. */
export async function genteDoPublico(db: Db, p: Publico): Promise<GenteDoPublico & { clientes: ClienteDaBase[] }> {
  const alvo = doPublico(await clientesDaBase(db), p);
  if (!alvo.length) return { clientes: [], contatos: [], acessos: [] };
  const ids = alvo.map((c) => c.id);
  const [contatos, acessos] = await Promise.all([contatosAtivosDe(db, ids), acessosDosClientes(db, ids)]);
  return { clientes: alvo, contatos: [...contatos, ...loginsQueSaoEmail(acessos)], acessos: acessosDoPublico(p, acessos) };
}

// ---------- as visitas ----------

/** Quem é a pessoa da visita: o que as duas consultas leem do acesso dela. */
const PESSOA = { clienteId: portalUsers.clientId, nome: portalUsers.name, login: portalUsers.login, supervisor: portalUsers.supervisor, cliente: clients.tradeName };

/** Quem abriu cada notícia (ou tutorial): uma linha por pessoa. */
export async function visitasDosArtigos(db: Db, ids: readonly string[]): Promise<Map<string, VisitaDoAcesso[]>> {
  if (!ids.length) return new Map();
  const t = portalViews;
  return porItem(await db.select({ de: t.articleId, ...PESSOA, vezes: t.times, primeira: t.firstAt, ultima: t.lastAt })
    .from(t).innerJoin(portalUsers, eq(portalUsers.id, t.portalUserId)).leftJoin(clients, eq(clients.id, portalUsers.clientId)).where(inArray(t.articleId, [...ids])));
}
async function visitasNasPaginas(db: Db, ids: readonly string[]): Promise<Map<string, VisitaDoAcesso[]>> {
  if (!ids.length) return new Map();
  const t = portalNoticeViews;
  return porItem(await db.select({ de: t.noticeId, ...PESSOA, vezes: t.times, primeira: t.firstAt, ultima: t.lastAt })
    .from(t).innerJoin(portalUsers, eq(portalUsers.id, t.portalUserId)).leftJoin(clients, eq(clients.id, portalUsers.clientId)).where(inArray(t.noticeId, [...ids])));
}
function porItem(linhas: Array<{ de: string; clienteId: string; nome: string; login: string; supervisor: boolean; cliente: string | null; vezes: number; primeira: Date; ultima: Date }>): Map<string, VisitaDoAcesso[]> {
  const m = new Map<string, VisitaDoAcesso[]>();
  for (const { de, ...v } of linhas) m.set(de, [...(m.get(de) ?? []), { ...v, cliente: v.cliente ?? '—', primeira: v.primeira.toISOString(), ultima: v.ultima.toISOString() }]);
  return m;
}

/** Quem viu cada aviso: a página dele e a notícia a que ele leva. `clientesBase`: os que estão na base (ou já só os do público de um aviso). */
export async function visitasDosAvisos(db: Db, avisos: ReadonlyArray<typeof portalNotices.$inferSelect>, clientesBase: readonly ClienteDaBase[]): Promise<Map<string, VisitaDoAcesso[]>> {
  const [paginas, artigos] = await Promise.all([visitasNasPaginas(db, avisos.map((a) => a.id)), visitasDosArtigos(db, [...new Set(avisos.flatMap((a) => a.articleId ?? []))])]);
  return new Map(avisos.map((a) => {
    const p = publicoDe(a);
    return [a.id, visitasDoAviso(p, idsDe(doPublico(clientesBase, p)), artigos.get(a.articleId ?? '') ?? [], paginas.get(a.id) ?? [])];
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

/** Quem viu uma notícia (ou um tutorial) e quem ainda não. O público é a base inteira (2.6.1); da que é só para supervisores, só eles. */
export async function quemViuOArtigo(db: Db, numero: number): Promise<QuemViu> {
  const [t] = await db.select({ id: portalArticles.id, titulo: portalArticles.title, soSupervisores: portalArticles.onlySupervisors }).from(portalArticles)
    .where(and(eq(portalArticles.number, numero), isNull(portalArticles.deletedAt))).limit(1);
  if (!t) throw new NotFound('Notícia');
  const publico: Publico = { publico: 'todos', produtos: [], clientes: [], soSupervisores: t.soSupervisores };
  const [gente, visitas, avisos] = await Promise.all([
    genteDoPublico(db, publico), visitasDosArtigos(db, [t.id]),
    db.select().from(portalNotices).where(and(eq(portalNotices.articleId, t.id), eq(portalNotices.test, false), isNull(portalNotices.deletedAt))).orderBy(desc(portalNotices.createdAt), desc(portalNotices.id)),
  ]);
  // o aviso do mesmo público que ainda está no ar: mandar para quem falta é mandar ele de novo
  const aviso = avisos.find((a) => a.audience === 'todos' && a.onlySupervisors === t.soSupervisores && situacaoDoAviso({ ativo: a.active, fim: a.endsAt }) === 'no_ar');
  return relatorioDeQuemViu({ titulo: t.titulo, soSupervisores: t.soSupervisores, ...gente, visitas: visitasQueValem(publico, idsDe(gente.clientes), visitas.get(t.id) ?? []), avisoId: aviso?.id ?? null });
}

/** Quem viu um aviso e quem do público dele ainda não. */
export async function quemViuOAviso(db: Db, id: string): Promise<QuemViu> {
  const [a] = await db.select().from(portalNotices).where(and(eq(portalNotices.id, id), eq(portalNotices.test, false), isNull(portalNotices.deletedAt))).limit(1);
  if (!a) throw new NotFound('Aviso');
  const gente = await genteDoPublico(db, publicoDe(a));
  const visitas = await visitasDosAvisos(db, [a], gente.clientes);
  return relatorioDeQuemViu({ titulo: a.title, soSupervisores: a.onlySupervisors, ...gente, visitas: visitas.get(a.id) ?? [], avisoId: situacaoDoAviso({ ativo: a.active, fim: a.endsAt }) === 'no_ar' ? a.id : null });
}
