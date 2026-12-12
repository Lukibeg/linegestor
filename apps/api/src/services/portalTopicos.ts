/**
 * Os tópicos dos tutoriais do portal (Patch 2.6, decisão 0071). O Luan, em 10/12: "dentro dos produtos tem os tópicos […] no
 * LinePBX tem a parte de equipamento, que é um tópico, uma parte sobre o Omniboard, que é um tópico, qualquer outra coisa que eu
 * queira colocar como tópico".
 *
 *  - Uma lista por produto (nulo = os tutoriais gerais), na ordem que a equipe escolhe; o novo entra no fim.
 *  - O nome não repete no mesmo produto, nem mudando só a maiúscula, o acento ou os espaços (`chaveDoNomeDoTopico`).
 *  - Tirar manda para a lixeira; os tutoriais guardam o tópico e, até restaurar, aparecem em "Outros".
 *  - O tópico só organiza: quem vê o tutorial continua sendo o produto e o módulo. A notícia não tem tópico.
 */
import { and, eq, isNull } from 'drizzle-orm';
import { newId, portalArticles, portalTopics, products, type Db } from '@gestor/db';
import {
  chaveDoNomeDoTopico, type TipoDeArtigoDoPortal, type TopicoCriar, type TopicoDoPortal, type TopicoNoCartao, type TopicoRenomear, type TopicosOrdem,
} from '@gestor/shared';
import { BadRequest, Conflict, NotFound } from '../plugins/errors.js';
import type { Quem } from './portal.js';

type LinhaTopico = typeof portalTopics.$inferSelect;

const mesmoProduto = (produtoId: string | null) => (produtoId ? eq(portalTopics.productId, produtoId) : isNull(portalTopics.productId));
const vivosDoProduto = (db: Db, produtoId: string | null) =>
  db.select().from(portalTopics).where(and(mesmoProduto(produtoId), isNull(portalTopics.deletedAt))).orderBy(portalTopics.position, portalTopics.name);

/** "no LinePBX" ou "nos tutoriais gerais" (as frases e a auditoria). */
export async function ondeDoTopico(db: Db, produtoId: string | null): Promise<{ no: string; nome: string }> {
  if (!produtoId) return { no: 'nos tutoriais gerais', nome: 'Geral' };
  const [p] = await db.select({ nome: products.name }).from(products).where(eq(products.id, produtoId)).limit(1);
  return { no: `no ${p?.nome ?? 'produto'}`, nome: p?.nome ?? 'produto' };
}

async function conferirNomeLivre(db: Db, produtoId: string | null, nome: string, menosId?: string) {
  const chave = chaveDoNomeDoTopico(nome);
  const igual = (await vivosDoProduto(db, produtoId)).find((t) => t.id !== menosId && chaveDoNomeDoTopico(t.name) === chave);
  if (igual) throw new Conflict(`Já existe o tópico “${igual.name}” ${(await ondeDoTopico(db, produtoId)).no}.`);
}

async function topicoVivoOu404(db: Db, id: string): Promise<LinhaTopico> {
  const [t] = await db.select().from(portalTopics).where(and(eq(portalTopics.id, id), isNull(portalTopics.deletedAt))).limit(1);
  if (!t) throw new NotFound('Tópico');
  return t;
}

/** Os tópicos vivos, na ordem do catálogo dos produtos (o Geral por último) e, dentro, na da equipe, com quantos tutoriais cada um tem. */
export async function listarTopicos(db: Db): Promise<TopicoDoPortal[]> {
  const [topicos, ps, artigos] = await Promise.all([
    db.select().from(portalTopics).where(isNull(portalTopics.deletedAt)),
    db.select({ id: products.id, ordem: products.sortOrder }).from(products),
    db.select({ topicId: portalArticles.topicId }).from(portalArticles).where(and(isNull(portalArticles.deletedAt), eq(portalArticles.kind, 'tutorial'))),
  ]);
  const ordemDoProduto = new Map(ps.map((p) => [p.id, p.ordem]));
  const conta = new Map<string, number>();
  for (const a of artigos) if (a.topicId) conta.set(a.topicId, (conta.get(a.topicId) ?? 0) + 1);
  const posicao = (produtoId: string | null) => (produtoId ? ordemDoProduto.get(produtoId) ?? 0 : Number.MAX_SAFE_INTEGER);
  return topicos
    .sort((a, b) => posicao(a.productId) - posicao(b.productId) || (a.productId ?? '').localeCompare(b.productId ?? '') || a.position - b.position || a.name.localeCompare(b.name, 'pt-BR'))
    .map((t) => ({ id: t.id, produtoId: t.productId, nome: t.name, ordem: t.position, tutoriais: conta.get(t.id) ?? 0 }));
}

const umDaLista = async (db: Db, id: string) => (await listarTopicos(db)).find((x) => x.id === id)!;

export async function criarTopico(db: Db, d: TopicoCriar, quem: Quem): Promise<TopicoDoPortal> {
  if (d.produtoId) {
    const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.id, d.produtoId), isNull(products.deletedAt))).limit(1);
    if (!p) throw new BadRequest('O produto escolhido não existe (ou está na lixeira).');
  }
  await conferirNomeLivre(db, d.produtoId, d.nome);
  const vivos = await vivosDoProduto(db, d.produtoId);
  const id = newId();
  await db.insert(portalTopics).values({ id, productId: d.produtoId, name: d.nome, position: vivos.length ? Math.max(...vivos.map((t) => t.position)) + 1 : 0, createdById: quem.id });
  return umDaLista(db, id);
}

export async function renomearTopico(db: Db, id: string, d: TopicoRenomear): Promise<{ antes: string; depois: TopicoDoPortal }> {
  const t = await topicoVivoOu404(db, id);
  await conferirNomeLivre(db, t.productId, d.nome, t.id);
  await db.update(portalTopics).set({ name: d.nome, updatedAt: new Date() }).where(eq(portalTopics.id, id));
  return { antes: t.name, depois: await umDaLista(db, id) };
}

/** A ordem nova: a lista tem de ser exatamente a dos tópicos vivos do produto (senão alguém mexeu no meio). */
export async function ordenarTopicos(db: Db, d: TopicosOrdem): Promise<TopicoDoPortal[]> {
  const vivos = await vivosDoProduto(db, d.produtoId);
  const iguais = vivos.length === d.ids.length && new Set(d.ids).size === d.ids.length && vivos.every((t) => d.ids.includes(t.id));
  if (!iguais) throw new BadRequest('A lista de tópicos mudou enquanto você arrumava. Abra de novo.');
  await db.transaction(async (tx) => {
    for (const [i, id] of d.ids.entries()) await tx.update(portalTopics).set({ position: i, updatedAt: new Date() }).where(eq(portalTopics.id, id));
  });
  return (await listarTopicos(db)).filter((t) => t.produtoId === d.produtoId);
}

/** Para a lixeira: os tutoriais guardam o tópico (voltam a ele se for restaurado); até lá, aparecem em "Outros". */
export async function apagarTopico(db: Db, id: string): Promise<LinhaTopico> {
  const t = await topicoVivoOu404(db, id);
  await db.update(portalTopics).set({ deletedAt: new Date() }).where(eq(portalTopics.id, id));
  return t;
}

export async function restaurarTopico(db: Db, id: string): Promise<LinhaTopico> {
  const [t] = await db.select().from(portalTopics).where(eq(portalTopics.id, id)).limit(1);
  if (!t) throw new NotFound('Tópico');
  const chave = chaveDoNomeDoTopico(t.name);
  if ((await vivosDoProduto(db, t.productId)).some((x) => x.id !== t.id && chaveDoNomeDoTopico(x.name) === chave)) {
    throw new Conflict(`Já existe outro tópico “${t.name}” neste produto: renomeie antes de restaurar.`);
  }
  const [row] = await db.update(portalTopics).set({ deletedAt: null, updatedAt: new Date() }).where(eq(portalTopics.id, id)).returning();
  return row!;
}

/** Os tópicos da lixeira (Administração › Lixeira). */
export async function topicosNaLixeira(db: Db) {
  const rows = await db.select().from(portalTopics);
  const fora = rows.filter((t) => t.deletedAt);
  return Promise.all(fora.map(async (t) => ({ id: t.id, label: `Tópico "${t.name}" (${(await ondeDoTopico(db, t.productId)).nome})`, deletedAt: t.deletedAt! })));
}

/**
 * O tópico que o tutorial vai guardar: `undefined` (a tela antiga, sem o campo) fica como estava; a notícia não tem tópico; o
 * tópico tem de estar vivo e ser do mesmo produto (o Geral com o Geral).
 */
export async function conferirTopico(db: Db, topicoId: string | null | undefined, produtoId: string | null, tipo: TipoDeArtigoDoPortal, atual: string | null): Promise<string | null> {
  if (tipo === 'noticia') return null;
  if (topicoId === undefined) {
    if (!atual) return null;
    const [t] = await db.select({ productId: portalTopics.productId }).from(portalTopics).where(eq(portalTopics.id, atual)).limit(1);
    // trocou o produto sem mandar o tópico: o tópico de antes não vale mais
    return t && t.productId === produtoId ? atual : null;
  }
  if (!topicoId) return null;
  const [t] = await db.select().from(portalTopics).where(and(eq(portalTopics.id, topicoId), isNull(portalTopics.deletedAt))).limit(1);
  if (!t || t.productId !== produtoId) throw new BadRequest('O tópico escolhido não é deste produto.');
  return t.id;
}

/** Os tópicos vivos, para o cartão do tutorial. */
export async function topicosNoCartao(db: Pick<Db, 'select'>): Promise<Map<string, TopicoNoCartao>> {
  const rows = await db.select({ id: portalTopics.id, nome: portalTopics.name, ordem: portalTopics.position }).from(portalTopics).where(isNull(portalTopics.deletedAt));
  return new Map(rows.map((t) => [t.id, t]));
}
