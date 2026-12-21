/**
 * AS RESPOSTAS DO PORTAL (Patch 2.6.3) — o que o cliente manda para um campo do card da implantação espera a equipe conferir. O
 * pedido do Luan (21/12): "quando ele fizer alguma alteração, vai aparecer para mim lá no card da implantação o que ele fez, e eu
 * vou ter a opção de aprovar ou então de editar antes de aprovar e de fato ela ser incluída no campo personalizado".
 *
 * Aqui fica a leitura que o portal e a ficha dividem: as respostas de cada card e os arquivos delas. Mandar mora no
 * `portalChamados.ts`; aprovar e descartar, no `chamados.ts` (passam pelo `alterar`, como a ficha).
 */
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { ticketAttachments, ticketPortalAnswers, type Db } from '@gestor/db';
import { enderecoDoArquivoNoPortal, type AnexoChamado, type ArquivoNoPortal, type RespostaNaFicha, type RespostaNoPortal, type ValorDoCampo } from '@gestor/shared';
import { IMAGENS_NA_TELA } from './leitura.js';

/** O que fica na coluna `value`: o valor mandado (`valor: null` limpa o campo); nulo quando só veio arquivo. */
export type ValorGuardado = { valor: ValorDoCampo | null } | null;
export const valorGuardado = (v: unknown): ValorGuardado =>
  (v && typeof v === 'object' && 'valor' in (v as object) ? { valor: ((v as { valor: ValorDoCampo | null }).valor ?? null) } : null);

export type LinhaResposta = typeof ticketPortalAnswers.$inferSelect;
type LinhaArquivo = { id: string; respostaId: string; nome: string; tipo: string; tamanho: number; em: Date };

/** As respostas dos cards, na ordem em que mudaram (a última de cada campo é a que vale para o portal). */
export async function respostasDe(db: Db, ids: string[]): Promise<Map<string, LinhaResposta[]>> {
  const m = new Map<string, LinhaResposta[]>();
  if (!ids.length) return m;
  const linhas = await db.select().from(ticketPortalAnswers).where(inArray(ticketPortalAnswers.ticketId, ids)).orderBy(asc(ticketPortalAnswers.updatedAt));
  for (const l of linhas) m.set(l.ticketId, [...(m.get(l.ticketId) ?? []), l]);
  return m;
}

/** Os arquivos das respostas (os que não foram para a lixeira), na ordem em que chegaram. */
export async function arquivosDasRespostas(db: Db, respostas: readonly string[]): Promise<Map<string, LinhaArquivo[]>> {
  const m = new Map<string, LinhaArquivo[]>();
  if (!respostas.length) return m;
  const linhas = await db.select({
    id: ticketAttachments.id, respostaId: ticketAttachments.portalAnswerId, nome: ticketAttachments.fileName, tipo: ticketAttachments.mimeType,
    tamanho: ticketAttachments.sizeBytes, em: ticketAttachments.createdAt,
  }).from(ticketAttachments)
    .where(and(inArray(ticketAttachments.portalAnswerId, [...respostas]), isNull(ticketAttachments.deletedAt))).orderBy(asc(ticketAttachments.createdAt), asc(ticketAttachments.id));
  for (const l of linhas) m.set(l.respostaId!, [...(m.get(l.respostaId!) ?? []), { ...l, respostaId: l.respostaId! }]);
  return m;
}

const paraOPortal = (codigo: string) => (a: LinhaArquivo): ArquivoNoPortal => ({ id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, em: a.em.toISOString(), url: enderecoDoArquivoNoPortal(codigo, a.id) });
const paraAFicha = (a: LinhaArquivo): AnexoChamado => ({
  id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, imagem: IMAGENS_NA_TELA.includes(a.tipo), url: `atendimento/anexos/${a.id}`,
});

/**
 * A resposta de cada campo que o portal mostra: a que espera a equipe, ou a descartada (até ele mandar outra); a aprovada já é o
 * valor do campo, e não aparece.
 */
export function respostasNoPortal(codigo: string, linhas: readonly LinhaResposta[], arquivos: ReadonlyMap<string, LinhaArquivo[]>): Map<string, RespostaNoPortal> {
  const ultima = new Map<string, LinhaResposta>();
  for (const l of linhas) ultima.set(l.fieldId, l);
  const m = new Map<string, RespostaNoPortal>();
  for (const [campoId, l] of ultima) {
    if (l.status !== 'esperando' && l.status !== 'descartada') continue;
    m.set(campoId, {
      situacao: l.status, valor: valorGuardado(l.value)?.valor ?? null, mandouValor: !!valorGuardado(l.value), arquivos: (arquivos.get(l.id) ?? []).map(paraOPortal(codigo)),
      por: l.authorName.replace(/\s+\([^)]*\)$/, ''), em: l.updatedAt.toISOString(),
    });
  }
  return m;
}

/** As respostas que esperam a equipe, como a ficha mostra (uma por campo). */
export async function respostasDaFicha(db: Db, ticketId: string): Promise<RespostaNaFicha[]> {
  const linhas = await db.select().from(ticketPortalAnswers)
    .where(and(eq(ticketPortalAnswers.ticketId, ticketId), eq(ticketPortalAnswers.status, 'esperando'))).orderBy(asc(ticketPortalAnswers.createdAt));
  const arquivos = await arquivosDasRespostas(db, linhas.map((l) => l.id));
  return linhas.map((l) => ({
    id: l.id, campoId: l.fieldId, valor: valorGuardado(l.value)?.valor ?? null, mandouValor: !!valorGuardado(l.value), arquivos: (arquivos.get(l.id) ?? []).map(paraAFicha),
    por: l.authorName, em: l.updatedAt.toISOString(),
  }));
}

/** Quantas respostas esperam a equipe em cada card (o selo do cartão). `ids` nulo: todos. */
export async function respostasParaConferirDe(db: Db, ids: string[] | null): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (ids && !ids.length) return m;
  const linhas = await db.select({ ticketId: ticketPortalAnswers.ticketId }).from(ticketPortalAnswers)
    .where(and(eq(ticketPortalAnswers.status, 'esperando'), ...(ids ? [inArray(ticketPortalAnswers.ticketId, ids)] : [])));
  for (const l of linhas) m.set(l.ticketId, (m.get(l.ticketId) ?? 0) + 1);
  return m;
}
