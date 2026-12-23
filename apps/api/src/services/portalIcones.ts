/**
 * O ícone de cada produto no portal do cliente (Patch 2.6.4, decisão 0078). O Luan, em 23/12, em cima do "L" e do "V" da Minha
 * empresa: "eu quero poder alterar o inone dos produtos dentro do painel do cliente".
 *
 *  - Um ícone por produto do catálogo, igual para todos os clientes. Sem ícone, o portal mostra a primeira letra na cor do produto.
 *  - O tipo é conferido pelos bytes (`tipoDaImagem`), e não pelo que o pedido diz: a imagem é mostrada para os clientes.
 *  - O endereço leva a versão (`?v=`): trocou o ícone, o navegador do cliente busca o novo.
 *  - O produto na lixeira sai da lista e do portal, com o ícone guardado: restaurado, volta com ele.
 */
import { and, asc, eq, isNull } from 'drizzle-orm';
import { productIcons, products, type Db } from '@gestor/db';
import { FORMATO_DO_ICONE, LIMITE_DO_ICONE, type ProdutoComIcone } from '@gestor/shared';
import { BadRequest, NotFound } from '../plugins/errors.js';
import { tipoDaImagem } from './portal.js';

const TIPOS_DO_ICONE = ['image/png', 'image/jpeg', 'image/webp'];
const endereco = (de: 'portal' | 'portal-admin', id: string, versao: Date) => `${de}/produtos/${id}/icone?v=${versao.getTime()}`;

/** Os produtos do catálogo, na ordem dele, com o endereço do ícone de quem tem (a tela da equipe). */
export async function listarIcones(db: Db): Promise<ProdutoComIcone[]> {
  const linhas = await db.select({ id: products.id, nome: products.name, cor: products.color, versao: productIcons.updatedAt })
    .from(products).leftJoin(productIcons, eq(productIcons.productId, products.id)).where(isNull(products.deletedAt)).orderBy(asc(products.sortOrder), asc(products.name));
  return linhas.map((p) => ({ id: p.id, nome: p.nome, cor: p.cor, icone: p.versao ? endereco('portal-admin', p.id, p.versao) : null }));
}

/** Para o portal: o endereço do ícone de cada produto que tem um. */
export async function iconesNoPortal(db: Db): Promise<Record<string, string>> {
  const linhas = await db.select({ id: productIcons.productId, versao: productIcons.updatedAt })
    .from(productIcons).innerJoin(products, eq(productIcons.productId, products.id)).where(isNull(products.deletedAt));
  return Object.fromEntries(linhas.map((l) => [l.id, endereco('portal', l.id, l.versao)]));
}

async function produtoOu404(db: Db, id: string) {
  const [p] = await db.select({ id: products.id, nome: products.name, cor: products.color }).from(products).where(and(eq(products.id, id), isNull(products.deletedAt))).limit(1);
  if (!p) throw new NotFound('Produto');
  return p;
}

/** Guarda (ou troca) o ícone. `trocou`: já havia um. */
export async function guardarIcone(db: Db, produtoId: string, dataUrl: string): Promise<{ produto: ProdutoComIcone; trocou: boolean }> {
  const p = await produtoOu404(db, produtoId);
  const conteudo = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  const tipo = tipoDaImagem(conteudo);
  if (!tipo || !TIPOS_DO_ICONE.includes(tipo)) throw new BadRequest(FORMATO_DO_ICONE);
  if (conteudo.length > LIMITE_DO_ICONE) throw new BadRequest('O ícone é grande demais (máximo 300 KB). Escolha uma imagem menor.');
  const [antes] = await db.select({ id: productIcons.productId }).from(productIcons).where(eq(productIcons.productId, produtoId)).limit(1);
  const agora = new Date();
  const novo = { mimeType: tipo, dataBase64: conteudo.toString('base64'), sizeBytes: conteudo.length, updatedAt: agora };
  await db.insert(productIcons).values({ productId: produtoId, ...novo }).onConflictDoUpdate({ target: productIcons.productId, set: novo });
  return { produto: { ...p, icone: endereco('portal-admin', p.id, agora) }, trocou: !!antes };
}

/** Tira o ícone: o portal volta a mostrar a primeira letra do nome. */
export async function tirarIcone(db: Db, produtoId: string): Promise<ProdutoComIcone> {
  const p = await produtoOu404(db, produtoId);
  const [tirado] = await db.delete(productIcons).where(eq(productIcons.productId, produtoId)).returning({ id: productIcons.productId });
  if (!tirado) throw new NotFound('Ícone');
  return { ...p, icone: null };
}

export async function lerIcone(db: Db, produtoId: string) {
  const [i] = await db.select().from(productIcons).where(eq(productIcons.productId, produtoId)).limit(1);
  if (!i) throw new NotFound('Ícone');
  return { mimeType: i.mimeType, buffer: Buffer.from(i.dataBase64, 'base64') };
}
