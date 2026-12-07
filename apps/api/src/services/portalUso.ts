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
 * (elas não têm data).
 */
import { and, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { portalArticles, portalFeedback, portalSearches, portalUsers, products, ticketPortalComments, tickets, type Db } from '@gestor/db';
import { resumoDasBuscas, type TutorialNoUso, type UsoDoPortal } from '@gestor/shared';

export async function usoDoPortal(db: Db, dias: number): Promise<UsoDoPortal> {
  const desde = new Date(Date.now() - dias * 86_400_000);
  const [avaliacoes, buscas, entraram, abertos, mensagens, artigos, produtos] = await Promise.all([
    db.select({ articleId: portalFeedback.articleId, resolveu: portalFeedback.helped }).from(portalFeedback).where(gt(portalFeedback.updatedAt, desde)),
    db.select({ q: portalSearches.query, termo: portalSearches.term, resultados: portalSearches.results, clienteId: portalSearches.clientId, em: portalSearches.createdAt })
      .from(portalSearches).where(gt(portalSearches.createdAt, desde)),
    db.select({ id: portalUsers.id, clientId: portalUsers.clientId }).from(portalUsers).where(gt(portalUsers.lastLoginAt, desde)),
    db.select({ n: sql<number>`count(*)::int` }).from(tickets).where(and(eq(tickets.origin, 'portal'), gt(tickets.createdAt, desde), isNull(tickets.deletedAt))),
    db.select({ n: sql<number>`count(*)::int` }).from(ticketPortalComments)
      .where(and(isNotNull(ticketPortalComments.portalUserId), gt(ticketPortalComments.createdAt, desde), isNull(ticketPortalComments.deletedAt))),
    db.select({ id: portalArticles.id, numero: portalArticles.number, titulo: portalArticles.title, productId: portalArticles.productId, views: portalArticles.views })
      .from(portalArticles).where(isNull(portalArticles.deletedAt)),
    db.select({ id: products.id, nome: products.name }).from(products),
  ]);
  const nomeDoProduto = new Map(produtos.map((p) => [p.id, p.nome]));
  const porTutorial = new Map<string, { sim: number; nao: number }>();
  for (const a of avaliacoes) {
    const conta = porTutorial.get(a.articleId) ?? { sim: 0, nao: 0 };
    if (a.resolveu) conta.sim++; else conta.nao++;
    porTutorial.set(a.articleId, conta);
  }
  // só os tutoriais com resposta no período (o que está na lixeira não entra)
  const tutoriais: TutorialNoUso[] = artigos.filter((t) => porTutorial.has(t.id)).map((t) => ({
    numero: t.numero, titulo: t.titulo, produto: t.productId ? nomeDoProduto.get(t.productId) ?? null : null, visualizacoes: t.views, ...porTutorial.get(t.id)!,
  })).sort((a, b) => b.nao - a.nao || (b.sim + b.nao) - (a.sim + a.nao) || a.numero - b.numero);
  return {
    dias,
    pessoasQueEntraram: entraram.length, clientesQueEntraram: new Set(entraram.map((u) => u.clientId)).size,
    chamadosPeloPortal: Number(abertos[0]?.n ?? 0), mensagensDoCliente: Number(mensagens[0]?.n ?? 0),
    tutoriais,
    buscas: resumoDasBuscas(buscas.map((b) => ({ ...b, em: b.em.toISOString() }))),
  };
}
