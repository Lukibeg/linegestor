/**
 * O relatório de Uso do portal do cliente (Patch 2.5): o que a equipe aprende com o que os clientes fazem lá.
 *
 *  - **quem entrou** no período (as pessoas e as empresas delas);
 *  - **os tutoriais que não resolvem**: o "Isso resolveu?" de cada um (a última resposta de cada pessoa), primeiro os que
 *    mais disseram "não" — os próximos a melhorar;
 *  - **o que os clientes procuram e não acham**: as buscas enviadas, juntas pelo termo (sem acento nem maiúscula), primeiro
 *    as que ficaram sem resultado — os próximos tutoriais a escrever;
 *  - quantos chamados nasceram pelo portal e quantas mensagens os clientes escreveram.
 *
 * A equipe que entra no portal com o login do Gestor não conta em nada disso. As visualizações são o total de cada tutorial
 * (elas não têm data); quem viu (08/12) vem de `portal_views`, uma linha por pessoa: o detalhe de cada tutorial (`quemNoTutorial`)
 * diz quem respondeu o "Isso resolveu?" e quem abriu, com a empresa, quando e quantas vezes.
 */
import { and, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { clients, portalArticles, portalFeedback, portalSearches, portalUsers, portalViews, products, ticketPortalComments, tickets, type Db } from '@gestor/db';
import { arrumarQuemNoTutorial, resumoDasBuscas, tutoriaisNoUso, type QuemNoTutorial, type UsoDoPortal } from '@gestor/shared';
import { NotFound } from '../plugins/errors.js';

export async function usoDoPortal(db: Db, dias: number): Promise<UsoDoPortal> {
  const desde = new Date(Date.now() - dias * 86_400_000);
  const [avaliacoes, visitas, buscas, entraram, abertos, mensagens, artigos, produtos] = await Promise.all([
    db.select({ articleId: portalFeedback.articleId, resolveu: portalFeedback.helped }).from(portalFeedback).where(gt(portalFeedback.updatedAt, desde)),
    db.select({ articleId: portalViews.articleId, portalUserId: portalViews.portalUserId }).from(portalViews).where(gt(portalViews.lastAt, desde)),
    db.select({ q: portalSearches.query, termo: portalSearches.term, resultados: portalSearches.results, clienteId: portalSearches.clientId, em: portalSearches.createdAt })
      .from(portalSearches).where(gt(portalSearches.createdAt, desde)),
    db.select({ id: portalUsers.id, clientId: portalUsers.clientId }).from(portalUsers).where(gt(portalUsers.lastLoginAt, desde)),
    db.select({ n: sql<number>`count(*)::int` }).from(tickets).where(and(eq(tickets.origin, 'portal'), gt(tickets.createdAt, desde), isNull(tickets.deletedAt))),
    db.select({ n: sql<number>`count(*)::int` }).from(ticketPortalComments)
      .where(and(isNotNull(ticketPortalComments.portalUserId), gt(ticketPortalComments.createdAt, desde), isNull(ticketPortalComments.deletedAt))),
    // os tutoriais (a notícia não tem "Isso resolveu?")
    db.select({ id: portalArticles.id, numero: portalArticles.number, titulo: portalArticles.title, productId: portalArticles.productId, views: portalArticles.views })
      .from(portalArticles).where(and(isNull(portalArticles.deletedAt), eq(portalArticles.kind, 'tutorial'))),
    db.select({ id: products.id, nome: products.name }).from(products),
  ]);
  const nomeDoProduto = new Map(produtos.map((p) => [p.id, p.nome]));
  // os tutoriais com resposta ou com alguém que viu no período (o que está na lixeira não entra)
  const tutoriais = tutoriaisNoUso(
    artigos.map((t) => ({ id: t.id, numero: t.numero, titulo: t.titulo, produto: t.productId ? nomeDoProduto.get(t.productId) ?? null : null, visualizacoes: t.views })),
    avaliacoes.map((a) => ({ tutorialId: a.articleId, resolveu: a.resolveu })),
    visitas.map((v) => ({ tutorialId: v.articleId, portalUserId: v.portalUserId })),
  );
  return {
    dias,
    pessoasQueEntraram: entraram.length, clientesQueEntraram: new Set(entraram.map((u) => u.clientId)).size,
    chamadosPeloPortal: Number(abertos[0]?.n ?? 0), mensagensDoCliente: Number(mensagens[0]?.n ?? 0),
    tutoriais,
    buscas: resumoDasBuscas(buscas.map((b) => ({ ...b, em: b.em.toISOString() }))),
  };
}

/**
 * O detalhe de um tutorial no Uso (08/12): quem respondeu o "Isso resolveu?" (a última resposta de cada pessoa) e quem o abriu,
 * no período — o nome, o login, a empresa, quando e quantas vezes. Primeiro quem disse "não".
 */
export async function quemNoTutorial(db: Db, numero: number, dias: number): Promise<QuemNoTutorial> {
  const [t] = await db.select().from(portalArticles)
    .where(and(eq(portalArticles.number, numero), eq(portalArticles.kind, 'tutorial'), isNull(portalArticles.deletedAt))).limit(1);
  if (!t) throw new NotFound('Tutorial');
  const desde = new Date(Date.now() - dias * 86_400_000);
  const [produto, respostas, visitas] = await Promise.all([
    t.productId ? db.select({ nome: products.name }).from(products).where(eq(products.id, t.productId)).limit(1) : Promise.resolve([]),
    db.select({ nome: portalUsers.name, login: portalUsers.login, cliente: clients.tradeName, resolveu: portalFeedback.helped, em: portalFeedback.updatedAt })
      .from(portalFeedback).innerJoin(portalUsers, eq(portalUsers.id, portalFeedback.portalUserId)).leftJoin(clients, eq(clients.id, portalUsers.clientId))
      .where(and(eq(portalFeedback.articleId, t.id), gt(portalFeedback.updatedAt, desde))),
    db.select({ nome: portalUsers.name, login: portalUsers.login, cliente: clients.tradeName, vezes: portalViews.times, primeira: portalViews.firstAt, ultima: portalViews.lastAt })
      .from(portalViews).innerJoin(portalUsers, eq(portalUsers.id, portalViews.portalUserId)).leftJoin(clients, eq(clients.id, portalUsers.clientId))
      .where(and(eq(portalViews.articleId, t.id), gt(portalViews.lastAt, desde))),
  ]);
  const arrumado = arrumarQuemNoTutorial(
    respostas.map((r) => ({ nome: r.nome, login: r.login, cliente: r.cliente ?? '—', resolveu: r.resolveu, em: r.em.toISOString() })),
    visitas.map((v) => ({ nome: v.nome, login: v.login, cliente: v.cliente ?? '—', vezes: v.vezes, primeira: v.primeira.toISOString(), ultima: v.ultima.toISOString() })),
  );
  return { numero: t.number, titulo: t.title, produto: produto[0]?.nome ?? null, dias, ...arrumado };
}
