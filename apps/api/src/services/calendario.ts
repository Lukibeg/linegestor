/**
 * O CALENDÁRIO (Patch 2.0.1, decisão 0049): as visitas, as viradas de sistema e para a nuvem, as folgas,
 * os home offices e as ações no cliente de cada equipe. Desde o 2.0.2, os LEMBRETES: cada evento diz quanto
 * tempo antes avisar e quem; o relógio dos chamados (`relogio.ts`) chama `mandarLembretes` a cada minuto, e o
 * aviso vai pelo sininho e pelo WhatsApp de cada pessoa (`avisarDoCalendario`), como os avisos dos chamados.
 *
 * Quem vê um evento é quem vê um dos painéis dele — a mesma regra dos chamados (`podeVerPainel`: o "Quem
 * vê" do painel; quem cuida dos chamados vê todos). O evento que a pessoa não vê não existe para ela (404,
 * nunca 403), como o chamado. Quem edita não tira o evento de um painel que não vê, nem põe num; as
 * pessoas do evento são as que veem um dos painéis dele. As regras de tela (os tipos, a janela, os dias)
 * estão em `@gestor/shared/calendario.ts` — as mesmas da prévia.
 *
 * Desde o 2.4.6, REPETIR: o evento que se repete é uma série (`calendar_series`), e cada data é um evento de verdade, com o
 * `series_id`. Criar gera as datas até a data para acabar (ou 12 meses à frente, sem data); o relógio estende as séries sem
 * data (`estenderRepeticoes`). Mudar e mandar para a lixeira têm o escopo: só este, ou este e os próximos.
 */
import type { FastifyInstance } from 'fastify';
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { calendarEvents, calendarSeries, clients, newId, roles, tickets, users, type Db } from '@gestor/db';
import {
  datasDaRepeticao, diasEntre, diasParaGuardar, limiteDaRepeticao, planoDosProximos, textoDaRepeticao, HORIZONTE_DA_REPETICAO,
  type EscopoDaSerie, type FrequenciaDaRepeticao, type Repeticao,
  chaveDoLembrete, comecoDoEvento, eventoVisivel, hojeNoCalendario, lembretesAoGravar, lembretesDevidos, NOME_SITUACAO_DO_EVENTO, paineisDepoisDaEdicao,
  quemRecebeOLembrete, somarDias, textoDoLembrete, textoDoPeriodo, textoDosLembretes, tipoDoEvento, tiposDoCalendario, TiposDoCalendarioSchema, valoresDoLembrete,
  quemRecebeAInclusao, textoDaInclusao, valoresDaInclusao,
  MAX_ANTES_DO_LEMBRETE, painelContaPrazo, prazosDoCalendario,
  type CalendarioOpcoes, type ChamadoParaOsPrazos, type EventoDoCalendario, type EventoGravar, type Painel, type PrazoNoCalendario, type QuemRecebeOLembrete, type SituacaoDoEvento, type TipoDeEvento,
  type TiposDoCalendario,
} from '@gestor/shared';
import { BadRequest, Forbidden, NotFound } from '../plugins/errors.js';
import { avisarDoCalendario } from './atendimento/avisos.js';
import { atorDaPessoa, baseDoPrazoDaLinha, carregarContexto, carregarPaineis, podeCuidar, podeTrabalhar, podeVerPainel, type Ator } from './atendimento/contexto.js';
import { enderecoPublico } from './envio.js';
import * as integ from './integracoes.js';

type Linha = typeof calendarEvents.$inferSelect;

// =====================================================================
//  OS TIPOS
// =====================================================================

export async function lerTipos(db: Db): Promise<TipoDeEvento[]> {
  const { valor } = await integ.ler<{ tipos?: unknown }>(db, 'calendario');
  return tiposDoCalendario(valor);
}

/**
 * Grava os tipos (quem cuida dos chamados). O tipo que tem evento não sai da lista: desativa (os eventos
 * dele continuam com o nome e a cor).
 */
export async function gravarTipos(db: Db, ator: Ator, entrada: TiposDoCalendario): Promise<{ tipos: TipoDeEvento[]; resumo: string; antes: TipoDeEvento[] }> {
  if (!podeCuidar(ator)) throw new Forbidden('Esta ação exige a permissão "tickets.manage"');
  const { tipos } = TiposDoCalendarioSchema.parse(entrada);
  const antes = await lerTipos(db);
  const sairam = antes.filter((t) => !tipos.some((x) => x.id === t.id));
  if (sairam.length) {
    const usados = await db.selectDistinct({ tipo: calendarEvents.typeId }).from(calendarEvents)
      .where(and(inArray(calendarEvents.typeId, sairam.map((t) => t.id)), isNull(calendarEvents.deletedAt)));
    const comEvento = sairam.filter((t) => usados.some((u) => u.tipo === t.id));
    if (comEvento.length) throw new BadRequest(`${comEvento.map((t) => t.nome).join(', ')} já ${comEvento.length === 1 ? 'tem' : 'têm'} eventos: desative em vez de tirar.`);
  }
  await integ.gravar(db, 'calendario', { tipos }, { userId: ator.tipo === 'pessoa' ? ator.id : null });
  const mudou: string[] = [];
  for (const t of tipos) {
    const a = antes.find((x) => x.id === t.id);
    if (!a) mudou.push(`incluiu ${t.nome}`);
    else if (a.nome !== t.nome || a.cor !== t.cor || a.daEquipe !== t.daEquipe || a.ativo !== t.ativo || a.lembretes.join() !== t.lembretes.join()) {
      mudou.push(a.ativo !== t.ativo ? `${t.ativo ? 'reativou' : 'desativou'} ${t.nome}`
        : a.nome === t.nome && a.cor === t.cor && a.daEquipe === t.daEquipe ? `mudou os lembretes de ${t.nome} (${textoDosLembretes(t.lembretes)})`
          : `mudou ${a.nome === t.nome ? t.nome : `${a.nome} (agora ${t.nome})`}`);
    }
  }
  for (const t of sairam) mudou.push(`tirou ${t.nome}`);
  return { tipos, antes, resumo: `Mudou os tipos do calendário: ${mudou.join(', ') || 'a ordem'}` };
}

// =====================================================================
//  OS PAINÉIS E AS PESSOAS (quem vê o quê)
// =====================================================================

type PessoaAtiva = { id: string; nome: string; permissoes: string[] };

async function pessoasAtivas(db: Db): Promise<PessoaAtiva[]> {
  const us = await db.select({ id: users.id, name: users.name, permissions: roles.permissions }).from(users)
    .innerJoin(roles, eq(roles.id, users.roleId)).where(eq(users.active, true)).orderBy(asc(users.name));
  return us.map((u) => ({ id: u.id, nome: u.name, permissoes: u.permissions }));
}

/** Os painéis que a pessoa vê (inclusive os desativados: os eventos deles continuam lá). */
async function paineisDe(db: Db, ator: Ator): Promise<{ todos: Painel[]; visiveis: Painel[] }> {
  const { paineis } = await carregarPaineis(db);
  return { todos: paineis, visiveis: paineis.filter((p) => podeVerPainel(p, ator)) };
}

/** Quem (das pessoas ativas) vê o painel. */
const quemVe = (p: Painel, pessoas: PessoaAtiva[]) =>
  pessoas.filter((u) => podeVerPainel(p, atorDaPessoa({ id: u.id, name: u.nome, permissions: u.permissoes }))).map((u) => u.id);

export async function opcoes(db: Db, ator: Ator, agora = new Date()): Promise<CalendarioOpcoes> {
  const [{ visiveis }, pessoas, tipos] = await Promise.all([paineisDe(db, ator), pessoasAtivas(db), lerTipos(db)]);
  return {
    tipos,
    // o tipo e se conta prazo (2.4.12): o botão Prazos dos chamados oferece os de Gestão
    paineis: visiveis.map((p) => ({ id: p.id, nome: p.nome, sigla: p.sigla, cor: p.cor, ativo: p.ativo, pessoas: quemVe(p, pessoas), donoId: p.donoId, tipo: p.tipo, contaPrazo: painelContaPrazo(p.ajustes) })),
    pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nome })),
    podeEditar: podeTrabalhar(ator),
    podeCuidar: podeCuidar(ator),
    hoje: hojeNoCalendario(agora),
  };
}

// =====================================================================
//  LER
// =====================================================================

/** As linhas viram eventos da tela: com o nome do cliente, o código do chamado e quem criou e mudou. */
async function paraTela(db: Db, linhas: Linha[]): Promise<EventoDoCalendario[]> {
  if (!linhas.length) return [];
  const clientesIds = [...new Set(linhas.map((l) => l.clientId).filter((x): x is string => !!x))];
  const chamadosIds = [...new Set(linhas.map((l) => l.ticketId).filter((x): x is string => !!x))];
  const pessoasIds = [...new Set(linhas.flatMap((l) => [l.createdById, l.updatedById]).filter((x): x is string => !!x))];
  const seriesIds = [...new Set(linhas.map((l) => l.seriesId).filter((x): x is string => !!x))];
  const [cs, ts, us, ss] = await Promise.all([
    clientesIds.length ? db.select({ id: clients.id, nome: clients.tradeName }).from(clients).where(inArray(clients.id, clientesIds)) : [],
    chamadosIds.length ? db.select({ id: tickets.id, codigo: tickets.code }).from(tickets).where(inArray(tickets.id, chamadosIds)) : [],
    pessoasIds.length ? db.select({ id: users.id, nome: users.name }).from(users).where(inArray(users.id, pessoasIds)) : [],
    seriesIds.length ? db.select().from(calendarSeries).where(inArray(calendarSeries.id, seriesIds)) : [],
  ]);
  const serie = new Map(ss.map((x) => [x.id, x]));
  const cliente = new Map(cs.map((c) => [c.id, c.nome]));
  const chamado = new Map(ts.map((t) => [t.id, t.codigo]));
  const pessoa = new Map(us.map((u) => [u.id, u.nome]));
  return linhas.map((l) => ({
    id: l.id, titulo: l.title, tipoId: l.typeId, paineis: l.panelIds, pessoas: l.participantIds,
    clienteId: l.clientId, clienteNome: l.clientId ? cliente.get(l.clientId) ?? null : null,
    chamadoId: l.ticketId, chamadoCodigo: l.ticketId ? chamado.get(l.ticketId) ?? null : null,
    inicio: l.startsOn, fim: l.endsOn, diaInteiro: l.allDay, horaInicio: l.startTime, horaFim: l.endTime,
    local: l.location ?? '', observacao: l.notes ?? '', situacao: l.status as SituacaoDoEvento,
    lembretes: [...l.reminders].sort((a, b) => b - a), lembrarQuem: l.remindWho as QuemRecebeOLembrete,
    repeticao: repeticaoDaLinha(l, serie),
    criadoPor: l.createdById ? pessoa.get(l.createdById) ?? null : null, criadoEm: l.createdAt.toISOString(),
    alteradoPor: l.updatedById ? pessoa.get(l.updatedById) ?? null : null, alteradoEm: l.updatedAt.toISOString(),
  }));
}

/** A regra da série do evento, como a tela recebe (o evento avulso: nula). */
function repeticaoDaLinha(l: Linha, series: ReadonlyMap<string, typeof calendarSeries.$inferSelect>): EventoDoCalendario['repeticao'] {
  const s = l.seriesId ? series.get(l.seriesId) : undefined;
  return s ? { serieId: s.id, frequencia: s.frequency as FrequenciaDaRepeticao, ate: s.untilOn, ancora: s.anchorOn, dias: s.weekdays ?? null } : null;
}

/**
 * Os prazos dos chamados no calendário (2.4.12, decisão 0067): dos painéis de Gestão escolhidos que a pessoa vê, os chamados em
 * aberto (o Novo e o Em andamento) com o prazo de solução vencendo — ou vencido — no período. A conta é a do quadro
 * (`baseDoPrazoDaLinha` e `prazosDoCalendario`); o painel que a pessoa não vê fica de fora sem erro (a escolha guardada pode ter um
 * painel que ela deixou de ver).
 */
export async function prazos(db: Db, ator: Ator, de: string, ate: string, paineisIds: readonly string[]): Promise<PrazoNoCalendario[]> {
  if (!paineisIds.length) return [];
  const ctx = await carregarContexto(db);
  const escolhidos = ctx.paineis.filter((p) => paineisIds.includes(p.id) && p.tipo !== 'vendas' && podeVerPainel(p, ator)).map((p) => p.id);
  if (!escolhidos.length) return [];
  const abertas = [...ctx.etapas].filter(([, v]) => v.etapa.tipo === 'entrada' || v.etapa.tipo === 'andamento').map(([id]) => id);
  if (!abertas.length) return [];
  const linhas = await db.select().from(tickets)
    .where(and(inArray(tickets.panelId, escolhidos), inArray(tickets.stageId, abertas), isNull(tickets.deletedAt)));
  const chamados: ChamadoParaOsPrazos[] = linhas.map((t) => ({
    id: t.id, codigo: t.code, titulo: t.title, painelId: t.panelId,
    responsavelId: t.assigneeId, responsavel: t.assigneeId ? ctx.pessoas.get(t.assigneeId)?.nome ?? null : null,
    cliente: t.clientId ? ctx.clientes.get(t.clientId) ?? null : t.prospect ?? null,
    base: baseDoPrazoDaLinha(t, ctx),
  }));
  return prazosDoCalendario(chamados, ctx.prazos, de, ate, ctx.agora);
}

/** Os eventos que a pessoa vê e que tocam o período (o mês da tela, com as pontas da grade). */
export async function listar(db: Db, ator: Ator, de: string, ate: string): Promise<EventoDoCalendario[]> {
  const [{ visiveis }, linhas] = await Promise.all([
    paineisDe(db, ator),
    db.select().from(calendarEvents).where(and(isNull(calendarEvents.deletedAt), lte(calendarEvents.startsOn, ate), gte(calendarEvents.endsOn, de))),
  ]);
  const ids = new Set(visiveis.map((p) => p.id));
  return paraTela(db, linhas.filter((l) => eventoVisivel({ paineis: l.panelIds }, ids)));
}

/** Os eventos ligados a um chamado (a ficha do chamado): o chamado que a pessoa não vê não existe. */
export async function doChamado(db: Db, ator: Ator, chamadoId: string): Promise<EventoDoCalendario[]> {
  const [{ todos, visiveis }, [t]] = await Promise.all([
    paineisDe(db, ator),
    db.select({ id: tickets.id, panelId: tickets.panelId }).from(tickets).where(and(eq(tickets.id, chamadoId), isNull(tickets.deletedAt))).limit(1),
  ]);
  const painel = t ? todos.find((p) => p.id === t.panelId) : undefined;
  if (!t || !painel || !podeVerPainel(painel, ator)) throw new NotFound('Chamado não encontrado');
  const ids = new Set(visiveis.map((p) => p.id));
  const linhas = await db.select().from(calendarEvents)
    .where(and(eq(calendarEvents.ticketId, chamadoId), isNull(calendarEvents.deletedAt))).orderBy(asc(calendarEvents.startsOn));
  return paraTela(db, linhas.filter((l) => eventoVisivel({ paineis: l.panelIds }, ids)));
}

/** O evento (que a pessoa vê); o que ela não vê dá 404. */
async function linhaVisivel(db: Db, ator: Ator, id: string, visiveis: Painel[]): Promise<Linha> {
  const [l] = await db.select().from(calendarEvents).where(and(eq(calendarEvents.id, id), isNull(calendarEvents.deletedAt))).limit(1);
  if (!l || !eventoVisivel({ paineis: l.panelIds }, new Set(visiveis.map((p) => p.id)))) throw new NotFound('Evento não encontrado');
  return l;
}

// =====================================================================
//  GRAVAR
// =====================================================================

/**
 * Confere o evento antes de gravar: o tipo (ativo, ou o mesmo de antes), os painéis (que a pessoa vê;
 * no novo, ativos), as pessoas (ativas e que veem um dos painéis — quem já estava e saiu da empresa
 * fica), o cliente e o chamado (que a pessoa vê). Devolve os nomes, para o resumo da auditoria.
 */
async function conferir(db: Db, ator: Ator, e: EventoGravar & { paineis: string[] }, antes: Linha | null, todos: Painel[], visiveis: Painel[]) {
  const tipos = await lerTipos(db);
  const tipo = tipos.find((t) => t.id === e.tipoId);
  if (!tipo) throw new BadRequest('Esse tipo não existe mais: escolha outro.');
  if (!tipo.ativo && antes?.typeId !== tipo.id) throw new BadRequest(`O tipo ${tipo.nome} foi desativado: escolha outro.`);

  const idsVisiveis = new Set(visiveis.map((p) => p.id));
  const paineis = e.paineis.map((id) => todos.find((p) => p.id === id));
  if (paineis.some((p) => !p)) throw new BadRequest('Um dos painéis não existe mais: escolha outro.');
  for (const p of paineis as Painel[]) {
    const jaEstava = !!antes?.panelIds.includes(p.id);
    if (!idsVisiveis.has(p.id) && !jaEstava) throw new BadRequest(`O painel ${p.nome} não é seu: escolha um dos painéis que você vê.`);
    if (!p.ativo && !jaEstava) throw new BadRequest(`O painel ${p.nome} foi desativado: escolha outro.`);
  }
  if (!paineis.some((p) => idsVisiveis.has(p!.id))) throw new BadRequest('Deixe pelo menos um painel que você vê.');

  const ativas = await pessoasAtivas(db);
  const podem = new Set((paineis as Painel[]).flatMap((p) => quemVe(p, ativas)));
  const nomes: string[] = [];
  for (const id of e.pessoas) {
    const ativa = ativas.find((u) => u.id === id);
    const jaEstava = !!antes?.participantIds.includes(id);
    if (!ativa) {
      if (jaEstava) continue;
      throw new BadRequest('Uma das pessoas não está mais ativa: tire-a do evento.');
    }
    if (!podem.has(id) && !jaEstava) throw new BadRequest(`${ativa.nome} não vê nenhum dos painéis do evento: inclua o painel dela ou tire a pessoa.`);
    nomes.push(ativa.nome);
  }

  let clienteNome: string | null = null;
  if (e.clienteId) {
    const [c] = await db.select({ nome: clients.tradeName }).from(clients).where(and(eq(clients.id, e.clienteId), isNull(clients.deletedAt))).limit(1);
    if (!c && antes?.clientId !== e.clienteId) throw new BadRequest('Cliente não encontrado.');
    clienteNome = c?.nome ?? null;
  }
  let chamadoCodigo: string | null = null;
  if (e.chamadoId) {
    const [t] = await db.select({ code: tickets.code, panelId: tickets.panelId }).from(tickets).where(and(eq(tickets.id, e.chamadoId), isNull(tickets.deletedAt))).limit(1);
    const painel = t ? todos.find((p) => p.id === t.panelId) : undefined;
    if ((!t || !painel || !podeVerPainel(painel, ator)) && antes?.ticketId !== e.chamadoId) throw new BadRequest('Chamado não encontrado.');
    chamadoCodigo = t?.code ?? null;
  }
  return { tipo, paineis: paineis as Painel[], nomes, clienteNome, chamadoCodigo };
}

const valores = (e: EventoGravar & { paineis: string[] }) => ({
  title: e.titulo, typeId: e.tipoId, panelIds: e.paineis, participantIds: e.pessoas, clientId: e.clienteId, ticketId: e.chamadoId,
  startsOn: e.inicio, endsOn: e.fim, allDay: e.diaInteiro, startTime: e.horaInicio, endTime: e.horaFim,
  location: e.local || null, notes: e.observacao || null, status: e.situacao, reminders: e.lembretes, remindWho: e.lembrarQuem,
});

/** O evento como as contas dos lembretes leem (a linha do banco). */
const paraLembrete = (l: Pick<Linha, 'startsOn' | 'allDay' | 'startTime' | 'status' | 'reminders'>) => ({
  inicio: l.startsOn, diaInteiro: l.allDay, horaInicio: l.startTime, situacao: l.status as SituacaoDoEvento, lembretes: l.reminders,
});
/** Os lembretes "já saíram" depois de gravar (os que já passaram ficam pulados; mudar o dia vale de novo). */
const lembretesGravados = (l: Pick<Linha, 'startsOn' | 'allDay' | 'startTime' | 'status' | 'reminders'>, antes: unknown, agora: Date) =>
  lembretesAoGravar(paraLembrete(l), (antes ?? {}) as Record<string, string>, agora);

export type Gravado = { evento: EventoDoCalendario; resumo: string; antes?: unknown; depois: unknown };

export async function criar(db: Db, ator: Ator, e: EventoGravar, agora = new Date()): Promise<Gravado> {
  if (!podeTrabalhar(ator)) throw new Forbidden('Esta ação exige a permissão "tickets.work"');
  const { todos, visiveis } = await paineisDe(db, ator);
  const c = await conferir(db, ator, e, null, todos, visiveis);
  const id = newId();
  const quem = ator.tipo === 'pessoa' ? ator.id : null;
  const v = valores(e);
  let repete = '';
  await db.transaction(async (tx) => {
    const serieId = e.repetir ? await novaSerie(tx, e.repetir, v, quem, agora) : null;
    await tx.insert(calendarEvents).values({ id, ...v, seriesId: serieId, remindersSent: lembretesGravados(v, {}, agora), createdById: quem, updatedById: quem });
    if (e.repetir && serieId) repete = await gerarAsDatas(tx, serieId, e.repetir, v, quem, agora);
  });
  const [linha] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, id));
  const [evento] = await paraTela(db, [linha!]);
  const onde = [textoDoPeriodo(e), c.paineis.map((p) => p.nome).join(', '), c.clienteNome].filter(Boolean).join(', ');
  return { evento: evento!, depois: { ...valores(e), repetir: e.repetir }, resumo: `Pôs no calendário: "${e.titulo}" (${c.tipo.nome}, ${onde})${repete}` };
}

// =====================================================================
//  A SÉRIE (2.4.6): o evento que se repete
// =====================================================================

type Valores = ReturnType<typeof valores>;
/** O modelo das datas que ainda vão nascer: o evento sem o dia (e quantos dias ele dura). */
type Molde = Omit<Valores, 'startsOn' | 'endsOn' | 'status'> & { duracao: number };
const moldeDe = (v: Valores): Molde => {
  const { startsOn, endsOn, status: _status, ...resto } = v;
  return { ...resto, duracao: diasEntre(startsOn, endsOn) };
};
/** O evento de uma data da série (agendado; a situação de quem já existia é dela). */
const doMolde = (m: Molde, dia: string): Valores => {
  const { duracao, ...resto } = m;
  return { ...resto, startsOn: dia, endsOn: somarDias(dia, duracao), status: 'agendado' };
};
/** "Todo dia útil (segunda a sexta), sem data para acabar" → ", todo dia útil (…), sem data para acabar: 262 datas até 10/11/2027". */
const textoDaSerie = (r: Repeticao, ancora: string, n: number, ultimo: string) =>
  `, ${textoDaRepeticao(r, ancora).replace(/^./, (x) => x.toLocaleLowerCase('pt-BR'))}: ${n === 1 ? '1 data' : `${n} datas`} até ${ultimo.slice(8, 10)}/${ultimo.slice(5, 7)}/${ultimo.slice(0, 4)}`;

/** Cria a série (a regra e o modelo), ancorada no primeiro dia do evento. */
async function novaSerie(db: Db, r: Repeticao, v: Valores, quem: string | null, agora: Date): Promise<string> {
  const serieId = newId();
  await db.insert(calendarSeries).values({
    id: serieId, frequency: r.frequencia, anchorOn: v.startsOn, untilOn: r.ate, weekdays: diasParaGuardar(r, v.startsOn),
    generatedUntil: limiteDaRepeticao(r, v.startsOn, hojeNoCalendario(agora)), template: moldeDe(v), createdById: quem,
  });
  return serieId;
}

/** Os eventos das datas, de uma vez (em pedaços: uma série de um ano todo dia tem 365). */
async function inserirDatas(db: Db, serieId: string, m: Molde, datas: readonly string[], quem: string | null, agora: Date): Promise<void> {
  const linhas = datas.map((dia) => {
    const v = doMolde(m, dia);
    return { id: newId(), ...v, seriesId: serieId, remindersSent: lembretesGravados(v, {}, agora), createdById: quem, updatedById: quem, createdAt: agora, updatedAt: agora };
  });
  for (let i = 0; i < linhas.length; i += 200) await db.insert(calendarEvents).values(linhas.slice(i, i + 200));
}

/** As datas depois do primeiro dia, até o limite de agora; devolve o pedaço do resumo da auditoria. */
async function gerarAsDatas(db: Db, serieId: string, r: Repeticao, v: Valores, quem: string | null, agora: Date): Promise<string> {
  const limite = limiteDaRepeticao(r, v.startsOn, hojeNoCalendario(agora));
  const datas = datasDaRepeticao(v.startsOn, r, limite, v.startsOn);
  await inserirDatas(db, serieId, moldeDe(v), datas, quem, agora);
  return textoDaSerie(r, v.startsOn, datas.length + 1, datas.at(-1) ?? v.startsOn);
}

/**
 * O relógio (a cada minuto) estende as séries sem data para acabar: as datas vão sempre até 12 meses à frente — um dia a mais por
 * dia. A série com data para acabar já nasceu inteira. Devolve quantos eventos nasceram.
 */
export async function estenderRepeticoes(db: Db, agora: Date = new Date()): Promise<number> {
  const hoje = hojeNoCalendario(agora);
  const series = await db.select().from(calendarSeries).where(and(
    sql`${calendarSeries.generatedUntil} < ${somarDias(hoje, HORIZONTE_DA_REPETICAO)}`,
    sql`(${calendarSeries.untilOn} is null or ${calendarSeries.untilOn} > ${calendarSeries.generatedUntil})`,
  ));
  let n = 0;
  for (const s of series) {
    const limite = limiteDaRepeticao({ ate: s.untilOn }, s.anchorOn, hoje);
    if (limite <= s.generatedUntil) continue;
    const datas = datasDaRepeticao(s.anchorOn, { frequencia: s.frequency as FrequenciaDaRepeticao, dias: s.weekdays }, limite, s.generatedUntil);
    // a vez é reservada antes de gerar (só se ninguém estendeu no meio): duas voltas não dobram as datas
    const [reservado] = await db.update(calendarSeries).set({ generatedUntil: limite, updatedAt: agora })
      .where(and(eq(calendarSeries.id, s.id), eq(calendarSeries.generatedUntil, s.generatedUntil))).returning({ id: calendarSeries.id });
    if (!reservado || !datas.length) continue;
    await inserirDatas(db, s.id, s.template as Molde, datas, s.createdById, agora);
    n += datas.length;
  }
  return n;
}

/**
 * O aviso de que o evento entrou (2.0.2, opcional; o pedido do Luan: "uma notificação de inclusão… com as
 * opções as pessoas do evento ou todos que veem o evento"): na hora de pôr o evento, no sininho e no
 * WhatsApp de quem o evento avisa — menos quem pôs. Devolve quantas pessoas receberam.
 */
export async function avisarDaInclusao(app: FastifyInstance, ator: Ator, id: string, quem: QuemRecebeOLembrete, agora = new Date()): Promise<number> {
  const [l] = await app.db.select().from(calendarEvents).where(and(eq(calendarEvents.id, id), isNull(calendarEvents.deletedAt))).limit(1);
  if (!l) return 0;
  const [{ paineis }, pessoas, tipos] = await Promise.all([carregarPaineis(app.db), pessoasAtivas(app.db), lerTipos(app.db)]);
  const para = quemRecebeAInclusao(
    { paineis: l.panelIds, pessoas: l.participantIds, avisar: quem }, new Map(paineis.map((p) => [p.id, quemVe(p, pessoas)])), ator.tipo === 'pessoa' ? ator.id : null,
  );
  if (!para.length) return 0;
  // o que se repete (2.4.6): o aviso diz a regra
  const [serie] = l.seriesId ? await app.db.select().from(calendarSeries).where(eq(calendarSeries.id, l.seriesId)).limit(1) : [];
  const repeticao = serie ? { frequencia: serie.frequency as FrequenciaDaRepeticao, ate: serie.untilOn, ancora: serie.anchorOn, dias: serie.weekdays ?? null } : null;
  const evento = { id: l.id, titulo: l.title, inicio: l.startsOn, fim: l.endsOn, diaInteiro: l.allDay, horaInicio: l.startTime, local: l.location, observacao: l.notes, repeticao };
  const nomes = await nomesDoLembrete(app.db, l, { nomeDoPainel: new Map(paineis.map((p) => [p.id, p.nome])), tipos }, linkDoEvento(app, evento));
  return avisarDoCalendario(app, {
    qual: 'evento_novo', para, evento: { id: l.id, titulo: l.title },
    texto: textoDaInclusao(ator.nome, evento, agora), valores: valoresDaInclusao(evento, nomes, agora, ator.nome),
  });
}

/** O que mudou, nas palavras da tela (para a auditoria). */
function oQueMudou(a: Linha, d: ReturnType<typeof valores>): string[] {
  const out: string[] = [];
  if (a.title !== d.title) out.push('Título');
  if (a.typeId !== d.typeId) out.push('Tipo');
  if ([...a.panelIds].sort().join() !== [...d.panelIds].sort().join()) out.push('Painéis');
  if ([...a.participantIds].sort().join() !== [...d.participantIds].sort().join()) out.push('Pessoas');
  if (a.clientId !== d.clientId) out.push('Cliente');
  if (a.ticketId !== d.ticketId) out.push('Chamado');
  if (a.startsOn !== d.startsOn || a.endsOn !== d.endsOn || a.allDay !== d.allDay || a.startTime !== d.startTime || a.endTime !== d.endTime) out.push('Quando');
  if ((a.location ?? null) !== d.location) out.push('Local');
  if ((a.notes ?? null) !== d.notes) out.push('Observação');
  if (a.status !== d.status) out.push(`Situação (${NOME_SITUACAO_DO_EVENTO[d.status as SituacaoDoEvento]})`);
  if ([...a.reminders].sort().join() !== [...d.reminders].sort().join() || a.remindWho !== d.remindWho) out.push('Lembretes');
  return out;
}

export async function alterar(db: Db, ator: Ator, id: string, e: EventoGravar, agora = new Date()): Promise<Gravado> {
  if (!podeTrabalhar(ator)) throw new Forbidden('Esta ação exige a permissão "tickets.work"');
  const { todos, visiveis } = await paineisDe(db, ator);
  const antes = await linhaVisivel(db, ator, id, visiveis);
  const comPaineis = { ...e, paineis: paineisDepoisDaEdicao(antes.panelIds, e.paineis, new Set(visiveis.map((p) => p.id))) };
  await conferir(db, ator, comPaineis, antes, todos, visiveis);
  const d = valores(comPaineis);
  const mudou = oQueMudou(antes, d);
  const quem = ator.tipo === 'pessoa' ? ator.id : null;
  let serie = '';
  await db.transaction(async (tx) => {
    await tx.update(calendarEvents).set({ ...d, remindersSent: lembretesGravados(d, antes.remindersSent, agora), updatedById: quem, updatedAt: agora })
      .where(eq(calendarEvents.id, id));
    if (antes.seriesId && e.escopo === 'proximos') serie = await mudarOsProximos(tx, antes, d, e.repetir, quem, agora);
    else if (!antes.seriesId && e.repetir) {
      // o evento avulso que passa a se repetir: a série nasce nele
      const serieId = await novaSerie(tx, e.repetir, d, quem, agora);
      await tx.update(calendarEvents).set({ seriesId: serieId }).where(eq(calendarEvents.id, id));
      serie = ` e passou a repetir${await gerarAsDatas(tx, serieId, e.repetir, d, quem, agora)}`;
    }
  });
  const [linha] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, id));
  const [evento] = await paraTela(db, [linha!]);
  const so = antes.seriesId && e.escopo === 'este' ? ' (só este, da repetição)' : '';
  return { evento: evento!, antes, depois: { ...d, ...(e.repetir || antes.seriesId ? { repetir: e.repetir, escopo: e.escopo } : {}) }, resumo: `Mudou no calendário "${d.title}"${so}: ${mudou.join(', ') || 'nada'}${serie}` };
}

/**
 * "Este e os próximos" (2.4.6): o evento já foi gravado; aqui vão as datas seguintes, pelo `planoDosProximos` (o mesmo da prévia).
 * A mesma regra: cada data fica no dia e na situação dela, e o resto muda. Outra regra: o feito e o cancelado ficam onde estão,
 * as agendadas andam para as datas novas, as que sobram saem (fora da lixeira: `dropped_by_series`) e as que faltam nascem.
 * Sem repetir, a série para nesta data. Devolve o pedaço do resumo da auditoria.
 */
async function mudarOsProximos(db: Db, antes: Linha, d: Valores, r: Repeticao | null, quem: string | null, agora: Date): Promise<string> {
  const [serie] = await db.select().from(calendarSeries).where(eq(calendarSeries.id, antes.seriesId!)).limit(1);
  const proximos = await db.select().from(calendarEvents)
    .where(and(eq(calendarEvents.seriesId, antes.seriesId!), isNull(calendarEvents.deletedAt), sql`${calendarEvents.startsOn} > ${antes.startsOn}`, sql`${calendarEvents.id} <> ${antes.id}`))
    .orderBy(asc(calendarEvents.startsOn));
  if (!serie) return '';
  const limite = r ? limiteDaRepeticao(r, d.startsOn, hojeNoCalendario(agora)) : d.startsOn;
  const plano = planoDosProximos(
    proximos.map((p) => ({ id: p.id, inicio: p.startsOn, situacao: p.status as SituacaoDoEvento })),
    { inicio: antes.startsOn, frequencia: serie.frequency as FrequenciaDaRepeticao, ate: serie.untilOn, dias: serie.weekdays },
    { inicio: d.startsOn, repetir: r, limite },
  );
  const m = moldeDe(d);
  const porId = new Map(proximos.map((p) => [p.id, p]));
  for (const x of plano.mudar) {
    const p = porId.get(x.id)!;
    // a situação é de cada data (a cancelada continua cancelada); o dia, o do plano
    const { status: _status, ...v } = doMolde(m, x.inicio);
    await db.update(calendarEvents).set({ ...v, remindersSent: lembretesGravados({ ...v, status: p.status }, p.remindersSent, agora), updatedById: quem, updatedAt: agora })
      .where(eq(calendarEvents.id, p.id));
  }
  if (plano.descartar.length) {
    await db.update(calendarEvents).set({ deletedAt: agora, droppedBySeries: true, updatedById: quem }).where(inArray(calendarEvents.id, plano.descartar));
  }
  await inserirDatas(db, serie.id, m, plano.criar, quem, agora);
  if (plano.mesmaRegra) {
    await db.update(calendarSeries).set({ template: m, updatedAt: agora }).where(eq(calendarSeries.id, serie.id));
    return proximos.length ? ` e ${proximos.length === 1 ? 'a data seguinte' : `as ${proximos.length} datas seguintes`}` : '';
  }
  if (!r) {
    await db.update(calendarSeries).set({ untilOn: d.startsOn, generatedUntil: d.startsOn, template: m, undo: null, updatedAt: agora }).where(eq(calendarSeries.id, serie.id));
    const saiu = plano.descartar.length;
    return ` e parou de repetir${saiu ? ` (${saiu === 1 ? 'a data seguinte saiu' : `as ${saiu} datas seguintes saíram`})` : ''}`;
  }
  await db.update(calendarSeries).set({ frequency: r.frequencia, anchorOn: d.startsOn, untilOn: r.ate, weekdays: diasParaGuardar(r, d.startsOn), generatedUntil: limite, template: m, undo: null, updatedAt: agora })
    .where(eq(calendarSeries.id, serie.id));
  const datas = [d.startsOn, ...plano.mudar.map((x) => x.inicio), ...plano.criar].sort();
  return ` e os próximos${textoDaSerie(r, d.startsOn, datas.length, datas.at(-1)!)}`;
}

/** O Feito e o Cancelado (e o voltar a Agendado), sem abrir a janela. */
export async function mudarSituacao(db: Db, ator: Ator, id: string, situacao: SituacaoDoEvento, agora = new Date()): Promise<Gravado> {
  if (!podeTrabalhar(ator)) throw new Forbidden('Esta ação exige a permissão "tickets.work"');
  const { visiveis } = await paineisDe(db, ator);
  const antes = await linhaVisivel(db, ator, id, visiveis);
  // o que voltou a agendado não lembra o que passou enquanto estava cancelado
  const remindersSent = lembretesGravados({ ...antes, status: situacao }, antes.remindersSent, agora);
  await db.update(calendarEvents).set({ status: situacao, remindersSent, updatedById: ator.tipo === 'pessoa' ? ator.id : null, updatedAt: agora }).where(eq(calendarEvents.id, id));
  const [linha] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, id));
  const [evento] = await paraTela(db, [linha!]);
  const verbo = situacao === 'feito' ? 'Marcou como feito' : situacao === 'cancelado' ? 'Cancelou' : 'Voltou a agendado';
  return { evento: evento!, antes: { status: antes.status }, depois: { status: situacao }, resumo: `${verbo} no calendário: "${antes.title}" (${textoDoPeriodo({ inicio: antes.startsOn, fim: antes.endsOn })})` };
}

/**
 * A lixeira: o evento sai do calendário e volta pela Administração › Lixeira. No evento que se repete (2.4.6), "este e os próximos"
 * leva junto as datas seguintes (na lixeira, uma linha só) e a série para antes dele.
 */
export async function mandarParaLixeira(db: Db, ator: Ator, id: string, escopo: EscopoDaSerie = 'este', agora = new Date()): Promise<{ id: string; resumo: string }> {
  if (!podeTrabalhar(ator)) throw new Forbidden('Esta ação exige a permissão "tickets.work"');
  const { visiveis } = await paineisDe(db, ator);
  const l = await linhaVisivel(db, ator, id, visiveis);
  const quem = ator.tipo === 'pessoa' ? ator.id : null;
  const tipos = await lerTipos(db);
  const qual = `"${l.title}" (${tipoDoEvento(tipos, l.typeId).nome}, ${textoDoPeriodo({ inicio: l.startsOn, fim: l.endsOn })})`;
  if (!l.seriesId || escopo === 'este') {
    await db.update(calendarEvents).set({ deletedAt: agora, updatedById: quem }).where(eq(calendarEvents.id, id));
    return { id, resumo: `Mandou para a lixeira do calendário: ${qual}${l.seriesId ? ' (só este, da repetição)' : ''}` };
  }
  const levados = await db.transaction(async (tx) => {
    const r = await tx.update(calendarEvents).set({ deletedAt: agora, updatedById: quem })
      .where(and(eq(calendarEvents.seriesId, l.seriesId!), isNull(calendarEvents.deletedAt), sql`(${calendarEvents.startsOn} >= ${l.startsOn} or ${calendarEvents.id} = ${id})`))
      .returning({ id: calendarEvents.id });
    // a série para antes desta data; o fim de antes fica guardado, para a lixeira desfazer (`restaurar`)
    const [serie] = await tx.select().from(calendarSeries).where(eq(calendarSeries.id, l.seriesId!)).limit(1);
    const ultimo = somarDias(l.startsOn, -1);
    const undo: CorteDaSerie | null = serie ? { deletedAt: agora.toISOString(), untilOn: serie.untilOn, generatedUntil: serie.generatedUntil, cortadoEm: ultimo } : null;
    await tx.update(calendarSeries).set({ untilOn: ultimo, generatedUntil: ultimo, undo, updatedAt: agora }).where(eq(calendarSeries.id, l.seriesId!));
    return r.length;
  });
  return { id, resumo: `Mandou para a lixeira do calendário: ${qual} e os próximos da repetição (${levados === 1 ? '1 data' : `${levados} datas`})` };
}

/** O fim da série antes do "excluir este e os próximos" (para a lixeira devolver a repetição como estava). */
type CorteDaSerie = { deletedAt: string; untilOn: string | null; generatedUntil: string; cortadoEm: string };

/**
 * Tirar da lixeira (Administração › Lixeira). O lembrete que passou enquanto estava lá não sai. As datas de uma repetição que foram
 * juntas para a lixeira (2.4.6, "este e os próximos") voltam juntas — e a repetição volta a ser como era (o fim de antes; sem data
 * para acabar, ela continua sozinha), se ninguém mudou a regra no meio.
 */
export async function restaurar(db: Db, id: string, agora = new Date()): Promise<Linha & { juntos: number }> {
  const [l] = await db.select().from(calendarEvents).where(and(eq(calendarEvents.id, id), isNotNull(calendarEvents.deletedAt))).limit(1);
  if (!l) throw new NotFound('Evento não encontrado na lixeira');
  const linhas = l.seriesId
    ? await db.select().from(calendarEvents).where(and(eq(calendarEvents.seriesId, l.seriesId), eq(calendarEvents.deletedAt, l.deletedAt!), eq(calendarEvents.droppedBySeries, false)))
    : [l];
  if (l.seriesId) {
    const [serie] = await db.select().from(calendarSeries).where(eq(calendarSeries.id, l.seriesId)).limit(1);
    const corte = serie?.undo as CorteDaSerie | null | undefined;
    if (serie && corte && corte.deletedAt === l.deletedAt!.toISOString() && serie.untilOn === corte.cortadoEm) {
      await db.update(calendarSeries).set({ untilOn: corte.untilOn, generatedUntil: corte.generatedUntil, undo: null, updatedAt: agora }).where(eq(calendarSeries.id, serie.id));
    }
  }
  for (const x of linhas) {
    await db.update(calendarEvents).set({ deletedAt: null, remindersSent: lembretesGravados(x, x.remindersSent, agora), updatedAt: agora }).where(eq(calendarEvents.id, x.id));
  }
  return { ...l, juntos: linhas.length };
}

// =====================================================================
//  OS LEMBRETES (2.0.2): o relógio dos chamados chama a cada minuto
// =====================================================================

/** O endereço do evento no Gestor (vai no WhatsApp): o calendário abre no dia, com o evento na janela. */
export const linkDoEvento = (app: FastifyInstance, e: { id: string; inicio: string }) =>
  `${enderecoPublico(app)}/calendario?mes=${e.inicio.slice(0, 7)}&dia=${e.inicio}&evento=${encodeURIComponent(e.id)}`;

/** Os nomes do lembrete no WhatsApp: o tipo, o cliente, o chamado, as pessoas e os painéis do evento. */
async function nomesDoLembrete(db: Db, l: Linha, volta: { nomeDoPainel: Map<string, string>; tipos: TipoDeEvento[] }, link: string) {
  const [cliente, chamado, pessoas] = await Promise.all([
    l.clientId ? db.select({ nome: clients.tradeName }).from(clients).where(eq(clients.id, l.clientId)).limit(1) : [],
    l.ticketId ? db.select({ codigo: tickets.code }).from(tickets).where(eq(tickets.id, l.ticketId)).limit(1) : [],
    l.participantIds.length ? db.select({ id: users.id, nome: users.name }).from(users).where(inArray(users.id, l.participantIds)) : [],
  ]);
  const nomeDaPessoa = new Map(pessoas.map((p) => [p.id, p.nome]));
  return {
    tipo: tipoDoEvento(volta.tipos, l.typeId).nome, cliente: cliente[0]?.nome ?? null, chamado: chamado[0]?.codigo ?? null,
    pessoas: l.participantIds.map((id) => nomeDaPessoa.get(id)).filter((x): x is string => !!x),
    paineis: l.panelIds.map((id) => volta.nomeDoPainel.get(id)).filter((x): x is string => !!x),
    link,
  };
}

/**
 * Os lembretes que chegaram na hora: os eventos agendados que começam de ontem a daqui a 4 semanas, com
 * lembrete. Grava primeiro que saiu (só se ninguém gravou no meio: duas voltas não mandam o mesmo lembrete)
 * e avisa depois: se o aviso falhar, ele não sai de novo a cada minuto. Devolve quantos lembretes saíram.
 */
export async function mandarLembretes(app: FastifyInstance, agora: Date = new Date()): Promise<{ lembretes: number; erros: number }> {
  const hoje = hojeNoCalendario(agora);
  const candidatos = await app.db.select().from(calendarEvents).where(and(
    isNull(calendarEvents.deletedAt), eq(calendarEvents.status, 'agendado'),
    gte(calendarEvents.startsOn, somarDias(hoje, -1)), lte(calendarEvents.startsOn, somarDias(hoje, Math.ceil(MAX_ANTES_DO_LEMBRETE / 1440) + 1)),
    sql`cardinality(${calendarEvents.reminders}) > 0`,
  ));
  let lembretes = 0;
  let erros = 0;
  let daVolta: { quemVePorPainel: Map<string, string[]>; nomeDoPainel: Map<string, string>; tipos: TipoDeEvento[] } | null = null;
  for (const l of candidatos) {
    try {
      const enviados = (l.remindersSent ?? {}) as Record<string, string>;
      const devidos = lembretesDevidos(paraLembrete(l), enviados, agora);
      if (!devidos.length) continue;
      const comeco = comecoDoEvento(paraLembrete(l));
      const novos = Object.fromEntries(devidos.map((m) => [chaveDoLembrete(m, comeco), agora.toISOString()]));
      // a vez é reservada antes de avisar: só se nenhuma das chaves já estava lá (outra volta no meio)
      const [reservado] = await app.db.update(calendarEvents)
        .set({ remindersSent: sql`${calendarEvents.remindersSent} || ${JSON.stringify(novos)}::jsonb` })
        .where(and(eq(calendarEvents.id, l.id), isNull(calendarEvents.deletedAt), eq(calendarEvents.status, 'agendado'),
          // (a lista vai como array[...]: o drizzle abre a lista do JavaScript em vários parâmetros)
          sql`not (${calendarEvents.remindersSent} ?| array[${sql.join(Object.keys(novos).map((k) => sql`${k}`), sql`, `)}]::text[])`))
        .returning({ id: calendarEvents.id });
      if (!reservado) continue;
      // quem vê cada painel, o nome dele e os tipos: lidos uma vez por volta, só quando algum lembrete sai
      if (!daVolta) {
        const [{ paineis }, pessoas, tipos] = await Promise.all([carregarPaineis(app.db), pessoasAtivas(app.db), lerTipos(app.db)]);
        daVolta = { quemVePorPainel: new Map(paineis.map((p) => [p.id, quemVe(p, pessoas)])), nomeDoPainel: new Map(paineis.map((p) => [p.id, p.nome])), tipos };
      }
      const para = quemRecebeOLembrete(
        { paineis: l.panelIds, pessoas: l.participantIds, lembrarQuem: l.remindWho as QuemRecebeOLembrete, criadoPorId: l.createdById }, daVolta.quemVePorPainel,
      );
      const evento = { id: l.id, titulo: l.title, inicio: l.startsOn, diaInteiro: l.allDay, horaInicio: l.startTime, local: l.location, observacao: l.notes };
      const texto = textoDoLembrete(evento, agora);
      // o WhatsApp sai pela mensagem do lembrete (Painéis › Ajustes › Avisos e WhatsApp), com as variáveis do evento
      const valores = valoresDoLembrete(evento, await nomesDoLembrete(app.db, l, daVolta, linkDoEvento(app, evento)), agora);
      await avisarDoCalendario(app, { para, evento: { id: l.id, titulo: l.title }, texto, valores });
      lembretes += devidos.length;
    } catch (err) {
      erros++;
      app.log.error({ err, evento: l.id }, 'calendário: o lembrete falhou');
    }
  }
  return { lembretes, erros };
}
