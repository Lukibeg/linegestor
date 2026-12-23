/**
 * O portal do cliente na ficha do chamado (Patch 2.5): se o cliente acompanha o chamado por lá, por onde (os Meus chamados
 * ou a Implantação) e as mensagens trocadas com ele.
 *
 * As mensagens do portal moram em `ticket_portal_comments`, à parte das anotações: a anotação é da equipe e o cliente nunca a
 * lê; o portal só lê daqui. Este arquivo é pequeno de propósito — a ficha (`atendimento/leitura.ts`) o usa, e ele não depende
 * dos serviços que mudam o chamado.
 */
import { and, asc, inArray, isNull } from 'drizzle-orm';
import { ticketPortalComments, type Db } from '@gestor/db';
import { ehPainelDaImplantacao, mostraDoPortal, type ComentarioDoPortal, type Painel, type PortalAjustes, type PortalNaFicha } from '@gestor/shared';
import { podeCuidar, type Ator, type Contexto, type LinhaChamado } from './atendimento/contexto.js';
import { lerAjustes } from './portal.js';

export type OndeNoPortal = 'chamados' | 'implantacao';
export type LinhaComentario = typeof ticketPortalComments.$inferSelect;

/**
 * Por onde o cliente acompanha o que está neste painel: a Implantação (o painel da implantação: as fases e o formulário) ou
 * os Meus chamados (o painel está nos ajustes do portal). Nulo: os chamados deste painel não aparecem no portal.
 */
export function ondeDoPainel(painel: Painel | undefined, paineis: readonly Painel[], ajustes: PortalAjustes): OndeNoPortal | null {
  if (!painel || painel.tipo !== 'gestao' || painel.donoId) return null;
  const mostra = mostraDoPortal(ajustes, false);
  if (mostra.implantacao && ehPainelDaImplantacao(painel, paineis)) return 'implantacao';
  if (mostra.chamados && ajustes.paineisDosChamados.includes(painel.id) && !ehPainelDaImplantacao(painel, paineis)) return 'chamados';
  return null;
}

/** Por onde o cliente acompanha este chamado (nulo: não acompanha): só o chamado com cliente, fora da lixeira, que não é um problema. */
export function ondeNoPortal(t: Pick<LinhaChamado, 'clientId' | 'kind' | 'panelId' | 'deletedAt'>, paineis: readonly Painel[], ajustes: PortalAjustes): OndeNoPortal | null {
  if (!t.clientId || t.kind !== 'chamado' || t.deletedAt) return null;
  return ondeDoPainel(paineis.find((p) => p.id === t.panelId), paineis, ajustes);
}

/** As mensagens do portal de cada chamado (as que não foram apagadas), da mais antiga para a mais nova. */
export async function comentariosDe(db: Db, ticketIds: string[]): Promise<Map<string, LinhaComentario[]>> {
  const porChamado = new Map<string, LinhaComentario[]>();
  if (!ticketIds.length) return porChamado;
  const linhas = await db.select().from(ticketPortalComments)
    .where(and(inArray(ticketPortalComments.ticketId, ticketIds), isNull(ticketPortalComments.deletedAt)))
    .orderBy(asc(ticketPortalComments.createdAt), asc(ticketPortalComments.id));
  for (const l of linhas) porChamado.set(l.ticketId, [...(porChamado.get(l.ticketId) ?? []), l]);
  return porChamado;
}

/** De quem é a mensagem: da equipe (alguém respondeu pela ficha) ou do cliente. */
export const deQuem = (c: Pick<LinhaComentario, 'userId'>): 'cliente' | 'equipe' => (c.userId ? 'equipe' : 'cliente');

/** A mensagem como o cliente lê: de quem é da equipe, só o primeiro nome (o que ficou guardado na mensagem). */
export const comentarioParaOCliente = (c: LinhaComentario): ComentarioDoPortal => ({
  id: c.id, texto: c.body, de: deQuem(c), autor: c.authorName, em: c.createdAt.toISOString(),
});

/**
 * A conversa do portal na ficha: nula quando o cliente não acompanha o chamado e não há mensagem nenhuma. A implantação não tem conversa
 * pelo portal (2.6.4: é o grupo do WhatsApp); a que houve antes fica guardada, só para ler.
 */
export async function portalDaFicha(db: Db, ctx: Contexto, t: LinhaChamado, ator: Ator): Promise<PortalNaFicha | null> {
  const [ajustes, porChamado] = await Promise.all([lerAjustes(db), comentariosDe(db, [t.id])]);
  const onde = ondeNoPortal(t, ctx.paineis, ajustes);
  const cuida = podeCuidar(ator);
  const comentarios = (porChamado.get(t.id) ?? []).map((c): ComentarioDoPortal => ({
    ...comentarioParaOCliente(c),
    // para a equipe, o nome inteiro de quem respondeu
    autor: c.userId ? ctx.pessoas.get(c.userId)?.nome ?? c.authorName : c.authorName,
    podeApagar: cuida || (ator.tipo === 'pessoa' && !!c.userId && c.userId === ator.id),
  }));
  const visivel = onde === 'chamados';
  return visivel || comentarios.length ? { visivel, onde, comentarios } : null;
}
