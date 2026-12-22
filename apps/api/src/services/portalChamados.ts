/**
 * O portal do cliente novo (Patch 2.5): os Meus chamados, o Abrir chamado, a conversa com a equipe, a Implantação e a
 * Minha empresa.
 *
 * As regras que vivem aqui (as contas estão em `@gestor/shared/portal.ts`, as mesmas da prévia):
 *  - **o cliente só vê o que é dele**: todo pedido confere `ticket.clientId === sessão.cliente.id`; o chamado de outro
 *    cliente, o de um painel fora dos ajustes, o problema e o da lixeira respondem 404 — nem dizem que existem;
 *  - **o que ele vê de um chamado**: o código, o título, a situação (recebido, em atendimento, aguardando você, resolvido,
 *    encerrado — nunca o nome da etapa), as datas, os produtos e as mensagens do portal. O relato, só do chamado que ele mesmo
 *    abriu pelo portal. As anotações, a descrição, a solução, a causa, os anexos e o motivo da espera ficam com a equipe;
 *  - **o chamado aberto pelo portal** nasce pelo `criarChamado` de sempre, na entrada do primeiro painel dos ajustes, com a
 *    origem `portal`; quem age é a pessoa do cliente (uma "integração" com o nome dela: o histórico diz "Maria Souza (portal)");
 *  - **a Implantação**: os cards do cliente no painel da implantação; o formulário são os campos marcados "O cliente preenche
 *    no portal", e gravar passa pelo `alterar` de sempre — o valor é o mesmo da ficha (o pedido do Luan: "isso já deve
 *    refletir no campo de curadoria");
 *  - **a equipe fica sabendo** pelo aviso `portal` (Painéis › Ajustes › Avisos decide a tela e o WhatsApp): o responsável e
 *    os observadores; sem ninguém, os supervisores do painel;
 *  - **a equipe (o login do Gestor) não é cliente**: nada daqui abre para ela (403);
 *  - **o relatório dos Meus chamados** (08/12): os chamados da empresa nos painéis dos Meus chamados, no tempo, por assunto (o
 *    de cima) e por tipo — as contas em `relatorioDosChamadosNoPortal`, as mesmas da prévia.
 */
import type { FastifyInstance } from 'fastify';
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import {
  clientContacts, clients, deviceModels, devices, dids, newId, portalUsers, productModules, products, subscriptionModules, subscriptions,
  ticketAttachments, ticketEvents, ticketPortalAnswers, ticketPortalComments, tickets, type Db,
} from '@gestor/db';
import {
  campoAparece, campoPodeReceber, campoRecebeArquivoDoCliente, enderecoDoArquivoNoPortal, lerCamposDoPedido, pendentesDoCliente, LIMITES_PORTAL, MAX_ANEXOS_DO_CAMPO, mesmoValorDoCampo, modoDoCampo, nomeCompletoDoCampo, quandoDosCampos,
  type ArquivoNoPortal, type MarcasDosCampos, type PortalCampos, type RespostaNoPortal,
  caminhoDoAssuntoNoPortal, camposDoPortal, campoLigado, chamadoEmAbertoNoPortal, ChamadoCriarSchema, fasesDaImplantacao, itensDasPartesNoPortal, lerCodigo, MAX_BYTES_DA_IMAGEM_DO_PORTAL,
  type ListasDosCampos, type PassagemPelaEtapa,
  mostraDoPortal, periodoDoRelatorioDoPortal, relatorioDosChamadosNoPortal, situacaoNoPortal, valorPreenchido,
  type PeriodoDoRelatorioDoPortal, type RelatorioDosChamadosNoPortal,
  type CampoNoPortal, type CampoPersonalizado, type ChamadoDoPortal, type ChamadoDoPortalInteiro, type EmpresaNoPortal, type Espera, type ImplantacaoNoPortal, type Painel,
  type PortalAbrirChamado, type PortalAjustes, type ResumoDoPortal, type SecaoDoPortal, type SituacaoNoPortal, type ValoresDosCampos,
} from '@gestor/shared';
import { BadRequest, Forbidden, NotFound } from '../plugins/errors.js';
import { avisarEquipe, avisarObservadores, trecho } from './atendimento/avisos.js';
import { alterar, criarChamado, esperar, type Feito } from './atendimento/chamados.js';
import {
  camposComAnexoDe, camposDoPainel, carregarContexto, chamadoVisivel, esperaAberta, exigirTrabalhar, pessoaDoAtor, podeCuidar, registrarEvento, tocar,
  type Ator, type Contexto, type LinhaChamado,
} from './atendimento/contexto.js';
import { foraDeLinkCancelado } from './dids.js';
import { lerAjustes, tipoDaImagem, type SessaoPortal } from './portal.js';
import { comentarioParaOCliente, comentariosDe, deQuem, ondeDoPainel, ondeNoPortal, type LinhaComentario, type OndeNoPortal } from './portalNaFicha.js';
import { lerConteudo } from './projects.js';
import { IMAGENS_NA_TELA } from './atendimento/leitura.js';
import { arquivosDasRespostas, respostasDe, respostasNoPortal, valorGuardado, type ValorGuardado } from './atendimento/respostasDoPortal.js';

type App = FastifyInstance;

// =====================================================================
//  QUEM PEDE
// =====================================================================

const SO_PARA_O_CLIENTE = 'Você entrou com o login da equipe: os chamados, a implantação e a empresa aparecem só para o cliente.';

/** A sessão é de um cliente (a equipe, com o login do Gestor, só vê os tutoriais). */
function exigirCliente(s: SessaoPortal) {
  if (s.equipe) throw new Forbidden(SO_PARA_O_CLIENTE);
}

/** A sessão é de um cliente e os ajustes do portal ligam esta parte. */
export async function exigir(db: Db, s: SessaoPortal, secao: SecaoDoPortal): Promise<PortalAjustes> {
  exigirCliente(s);
  const ajustes = await lerAjustes(db);
  if (!mostraDoPortal(ajustes, false)[secao]) throw new Forbidden('Esta parte do portal não está disponível. Fale com o suporte da Ingline.');
  return ajustes;
}

/**
 * A pessoa do cliente agindo num chamado: para as regras dos chamados, uma integração com o nome dela (não tem usuário no
 * Gestor). O histórico e a auditoria guardam "Maria Souza (portal)".
 */
const atorDoPortal = (s: SessaoPortal): Ator => ({ tipo: 'integracao', id: `portal:${s.usuario.id}`, nome: `${s.usuario.nome} (portal)` });
/** "Maria Souza (Clínica Aurora)": quem é, nos avisos da equipe e na auditoria. */
const quemE = (s: SessaoPortal) => `${s.usuario.nome} (${s.cliente.nome})`;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

// =====================================================================
//  LER OS CHAMADOS DO CLIENTE
// =====================================================================

/** Os chamados deste cliente que aparecem no portal por `onde` (os Meus chamados ou a Implantação), do mais novo para o mais antigo. */
async function linhasDoCliente(db: Db, s: SessaoPortal, ctx: Contexto, ajustes: PortalAjustes, onde: OndeNoPortal): Promise<LinhaChamado[]> {
  const paineis = ctx.paineis.filter((p) => ondeDoPainel(p, ctx.paineis, ajustes) === onde).map((p) => p.id);
  if (!paineis.length) return [];
  return db.select().from(tickets)
    .where(and(eq(tickets.clientId, s.cliente.id), inArray(tickets.panelId, paineis), eq(tickets.kind, 'chamado'), isNull(tickets.deletedAt)))
    .orderBy(desc(tickets.createdAt)).limit(300);
}

/** Um chamado deste cliente, pelo código, se ele o acompanha por um dos `ondes`. O que não é dele não existe (404). */
async function umDoCliente(db: Db, s: SessaoPortal, ctx: Contexto, ajustes: PortalAjustes, codigo: string, ondes: OndeNoPortal[]): Promise<{ t: LinhaChamado; onde: OndeNoPortal; painel: Painel }> {
  const lido = lerCodigo(codigo);
  const [t] = lido ? await db.select().from(tickets).where(eq(tickets.code, `${lido.sigla}-${lido.numero}`)).limit(1) : [];
  const onde = t && t.clientId === s.cliente.id ? ondeNoPortal(t, ctx.paineis, ajustes) : null;
  if (!t || !onde || !ondes.includes(onde)) throw new NotFound('Chamado');
  return { t, onde, painel: ctx.paineis.find((p) => p.id === t.panelId)! };
}

const tipoDaEtapa = (t: LinhaChamado, ctx: Contexto) => ctx.etapas.get(t.stageId)?.etapa.tipo ?? 'andamento';

function situacaoDaLinha(t: LinhaChamado, ctx: Contexto): SituacaoNoPortal {
  return situacaoNoPortal({
    tipoDaEtapa: tipoDaEtapa(t, ctx), temResponsavel: !!t.assigneeId,
    esperaDoCliente: esperaAberta((t.waits as Espera[] | null) ?? [])?.tipo === 'cliente',
  });
}

const produtosDaLinha = (t: LinhaChamado, ctx: Contexto) => t.productIds.flatMap((id) => {
  const p = ctx.produtos.get(id);
  return p ? [{ id, nome: p.nome, cor: p.cor }] : [];
});

/** Os nomes de quem abriu pelo portal (pelo id do acesso). */
async function nomesDeQuemAbriu(db: Db, linhas: LinhaChamado[]): Promise<Map<string, string>> {
  const ids = [...new Set(linhas.map((t) => t.portalUserId).filter((x): x is string => !!x))];
  if (!ids.length) return new Map();
  const rows = await db.select({ id: portalUsers.id, nome: portalUsers.name }).from(portalUsers).where(inArray(portalUsers.id, ids));
  return new Map(rows.map((r) => [r.id, r.nome]));
}

function chamadoNaLista(t: LinhaChamado, ctx: Contexto, comentarios: LinhaComentario[], quemAbriu: Map<string, string>): ChamadoDoPortal {
  const situacao = situacaoDaLinha(t, ctx);
  const ultima = comentarios.at(-1);
  return {
    codigo: t.code, titulo: t.title, situacao,
    abertoEm: t.createdAt.toISOString(), atualizadoEm: (t.lastActivityAt ?? t.updatedAt).toISOString(),
    encerradoEm: situacao === 'fechado' ? iso(t.closedAt ?? t.updatedAt) : situacao === 'resolvido' ? iso(t.resolvedAt ?? t.updatedAt) : null,
    produtos: produtosDaLinha(t, ctx),
    abertoPeloPortal: t.origin === 'portal', abertoPor: t.portalUserId ? quemAbriu.get(t.portalUserId) ?? null : null,
    mensagens: comentarios.length, ultimaDe: ultima ? deQuem(ultima) : null,
  };
}

/** Em aberto primeiro (o que mexeu por último antes); depois os resolvidos e encerrados. */
const naOrdemDoPortal = (a: ChamadoDoPortal, b: ChamadoDoPortal) =>
  Number(chamadoEmAbertoNoPortal(b.situacao)) - Number(chamadoEmAbertoNoPortal(a.situacao)) || (a.atualizadoEm < b.atualizadoEm ? 1 : a.atualizadoEm > b.atualizadoEm ? -1 : 0);

async function chamadosDoCliente(db: Db, s: SessaoPortal, ctx: Contexto, ajustes: PortalAjustes): Promise<ChamadoDoPortal[]> {
  const linhas = await linhasDoCliente(db, s, ctx, ajustes, 'chamados');
  const [porChamado, quemAbriu] = await Promise.all([comentariosDe(db, linhas.map((t) => t.id)), nomesDeQuemAbriu(db, linhas)]);
  return linhas.map((t) => chamadoNaLista(t, ctx, porChamado.get(t.id) ?? [], quemAbriu)).sort(naOrdemDoPortal);
}

/** Os Meus chamados: os chamados da empresa nos painéis dos ajustes do portal. */
export async function listar(app: App, s: SessaoPortal): Promise<{ items: ChamadoDoPortal[] }> {
  const ajustes = await exigir(app.db, s, 'chamados');
  return { items: await chamadosDoCliente(app.db, s, await carregarContexto(app.db), ajustes) };
}

/**
 * O relatório dos Meus chamados (08/12): os chamados da empresa nos painéis dos Meus chamados abertos no período — no tempo,
 * por assunto (até o 3º nível, 2.6) e por tipo, com a lista dos chamados de cada número (2.6). O assunto e o tipo só contam no painel que usa o campo; sem nenhum painel com ele, o
 * gráfico não vem. Todos os do período (e não só os 300 mais recentes da lista).
 */
export async function relatorio(app: App, s: SessaoPortal, dias: PeriodoDoRelatorioDoPortal, agora: Date = new Date()): Promise<RelatorioDosChamadosNoPortal> {
  const db = app.db;
  const ajustes = await exigir(db, s, 'chamados');
  const ctx = await carregarContexto(db);
  const paineis = ctx.paineis.filter((p) => ondeDoPainel(p, ctx.paineis, ajustes) === 'chamados');
  const usa = (painelId: string, campo: 'assunto' | 'tipo') => { const p = paineis.find((x) => x.id === painelId); return !!p && campoLigado(p.ajustes, campo); };
  // a meia-noite UTC do primeiro dia vem antes da de Brasília: a conta do dia certo fica com o relatorioDosChamadosNoPortal
  const desde = new Date(`${periodoDoRelatorioDoPortal(dias, agora).de}T00:00:00Z`);
  // a linha inteira: a janela de cada número (2.6) mostra o código, o título e a situação nas palavras do cliente
  const linhas = paineis.length
    ? await db.select().from(tickets)
      .where(and(eq(tickets.clientId, s.cliente.id), inArray(tickets.panelId, paineis.map((p) => p.id)), eq(tickets.kind, 'chamado'), isNull(tickets.deletedAt), gte(tickets.createdAt, desde)))
    : [];
  return relatorioDosChamadosNoPortal(linhas.map((t) => ({
    codigo: t.code, titulo: t.title, situacao: situacaoDaLinha(t, ctx), abertoEm: t.createdAt.toISOString(),
    // o assunto até o 3º nível (2.6: "até o terceiro nível dos assuntos")
    assunto: usa(t.panelId, 'assunto') ? caminhoDoAssuntoNoPortal(t.subjectId, ctx.assuntos) : null,
    tipo: usa(t.panelId, 'tipo') ? t.type : null,
  })), { dias, agora, usaAssunto: paineis.some((p) => campoLigado(p.ajustes, 'assunto')), usaTipo: paineis.some((p) => campoLigado(p.ajustes, 'tipo')) });
}

/** Um chamado: a situação, o relato (só do que ele abriu pelo portal) e a conversa. */
export async function ler(app: App, s: SessaoPortal, codigo: string): Promise<ChamadoDoPortalInteiro> {
  const db = app.db;
  const ajustes = await exigir(db, s, 'chamados');
  const ctx = await carregarContexto(db);
  const { t } = await umDoCliente(db, s, ctx, ajustes, codigo, ['chamados']);
  const peloPortal = t.origin === 'portal';
  const [porChamado, quemAbriu, imagens] = await Promise.all([
    comentariosDe(db, [t.id]), nomesDeQuemAbriu(db, [t]),
    peloPortal
      ? db.select({ n: sql<number>`count(*)::int` }).from(ticketAttachments)
        .where(and(eq(ticketAttachments.ticketId, t.id), eq(ticketAttachments.textField, 'relato'), isNull(ticketAttachments.deletedAt)))
      : Promise.resolve([{ n: 0 }]),
  ]);
  const comentarios = porChamado.get(t.id) ?? [];
  const naLista = chamadoNaLista(t, ctx, comentarios, quemAbriu);
  return {
    ...naLista, relato: peloPortal ? t.customerReport : null, imagens: Number(imagens[0]?.n ?? 0),
    comentarios: comentarios.map(comentarioParaOCliente), podeComentar: naLista.situacao !== 'fechado',
  };
}

// =====================================================================
//  ABRIR UM CHAMADO
// =====================================================================

/** O print do chamado: uma imagem de verdade (pelos primeiros bytes), de até 5 MB. */
function conferirImagem(i: { fileName: string; conteudo: string }) {
  const { dataBase64 } = lerConteudo(i.conteudo, MAX_BYTES_DA_IMAGEM_DO_PORTAL);
  if (!tipoDaImagem(Buffer.from(dataBase64, 'base64'))) throw new BadRequest('O print precisa ser uma imagem PNG, JPG, WEBP ou GIF.');
  return { campo: 'relato' as const, fileName: i.fileName, conteudo: i.conteudo };
}

/** Quem recebe o aviso do portal neste chamado: o responsável e os observadores; sem ninguém, os supervisores do painel. */
function paraQuemAvisar(t: Pick<LinhaChamado, 'assigneeId' | 'watcherIds'>, painel: Painel): string[] {
  const doChamado = [t.assigneeId, ...t.watcherIds].filter((x): x is string => !!x);
  return doChamado.length ? doChamado : painel.ajustes.supervisores;
}

/**
 * Abre o chamado do cliente: na entrada do primeiro painel dos ajustes que recebe chamados de cliente, com o cliente, a
 * pessoa como contato (o e-mail, quando o login é um e-mail), o relato e os prints. Os supervisores do painel são avisados.
 */
export async function abrir(app: App, s: SessaoPortal, d: PortalAbrirChamado): Promise<{ id: string; codigo: string; resumo: string }> {
  const db = app.db;
  const ajustes = await exigir(db, s, 'abrirChamado');
  const ctx = await carregarContexto(db);
  const painel = ajustes.paineisDosChamados.map((id) => ctx.paineis.find((p) => p.id === id))
    .find((p): p is Painel => !!p && p.ativo && ondeDoPainel(p, ctx.paineis, ajustes) === 'chamados' && campoLigado(p.ajustes, 'cliente'));
  if (!painel) throw new BadRequest('O portal ainda não tem um painel para receber chamados. Fale com o suporte pelo WhatsApp.');
  if (d.produtoId && !s.ativos.produtos.includes(d.produtoId)) throw new BadRequest('Este produto não é da sua empresa.');
  const imagens = d.imagens.map(conferirImagem);
  const pedido = ChamadoCriarSchema.parse({
    painelId: painel.id, titulo: d.titulo, relato: d.relato, clienteId: s.cliente.id,
    contatoNome: s.usuario.nome, contatoTelefone: d.telefone, contatoEmail: s.usuario.login.includes('@') ? s.usuario.login : null,
    produtos: d.produtoId ? [d.produtoId] : [], imagens,
  });
  const criado = await criarChamado(app, atorDoPortal(s), pedido, { origem: 'portal', portalUserId: s.usuario.id });
  const quem = quemE(s);
  await avisarEquipe(app, {
    evento: 'portal', tipo: 'portal', para: painel.ajustes.supervisores, chamado: criado,
    texto: `${quem} abriu o ${criado.codigo} pelo portal: "${trecho(d.titulo, 140)}"`, quem: s.usuario.nome, nota: d.relato, aviso: `${quem} abriu o ${criado.codigo} pelo portal`,
  });
  return { id: criado.id, codigo: criado.codigo, resumo: `${quem} abriu o chamado ${criado.codigo} pelo portal` };
}

// =====================================================================
//  A CONVERSA
// =====================================================================

/**
 * A mensagem do cliente num chamado ou num card da implantação. Fica em `ticket_portal_comments` (nunca vira anotação),
 * entra no histórico ("escreveu pelo portal do cliente"), tira a marca "aguardando o cliente" — ele respondeu — e avisa a
 * equipe. No chamado encerrado (e na implantação concluída) não entra.
 */
export async function comentar(app: App, s: SessaoPortal, codigo: string, texto: string): Promise<{ id: string; chamadoId: string; resumo: string }> {
  const db = app.db;
  exigirCliente(s);
  const ajustes = await lerAjustes(db);
  const ctx = await carregarContexto(db);
  const { t, onde, painel } = await umDoCliente(db, s, ctx, ajustes, codigo, ['chamados', 'implantacao']);
  if (tipoDaEtapa(t, ctx) === 'fechado') {
    throw new BadRequest(onde === 'implantacao'
      ? 'Esta implantação já foi concluída. Para falar com a equipe, use o WhatsApp do suporte.'
      : 'Este chamado está encerrado. Se o problema voltou, abra um novo chamado.');
  }
  const ator = atorDoPortal(s);
  const agora = new Date();
  const id = newId();
  await db.transaction(async (tx) => {
    await tx.insert(ticketPortalComments).values({ id, ticketId: t.id, portalUserId: s.usuario.id, authorName: s.usuario.nome, body: texto, createdAt: agora });
    await registrarEvento(tx, t.id, 'portal', ator, { acao: 'comentou', de: 'cliente' }, agora);
    await tocar(tx, t.id, agora);
  });
  // a espera era do cliente, e o cliente respondeu: a marca sai (como quando a equipe tira)
  if (esperaAberta((t.waits as Espera[] | null) ?? [])?.tipo === 'cliente') await esperar(app, ator, t.id, { tipo: null });
  const quem = quemE(s);
  await avisarEquipe(app, {
    evento: 'portal', tipo: 'portal', para: paraQuemAvisar(t, painel), chamado: { id: t.id, codigo: t.code, titulo: t.title },
    texto: `${quem} escreveu pelo portal no ${t.code}: "${trecho(texto.replace(/\s+/g, ' '), 140)}"`, quem: s.usuario.nome, nota: texto, aviso: `${quem} escreveu pelo portal no ${t.code}`,
  });
  return { id, chamadoId: t.id, resumo: `${quem} escreveu pelo portal em ${t.code}` };
}

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;

/**
 * A equipe responde ao cliente, pela ficha do chamado. O cliente lê no portal, com o primeiro nome de quem respondeu. Só no
 * chamado que o cliente acompanha pelo portal; conta como primeira resposta, como a anotação.
 */
export async function responder(app: App, ator: Ator, ref: string, texto: string): Promise<Feito> {
  exigirTrabalhar(ator);
  const db = app.db;
  const agora = new Date();
  const ctx = await carregarContexto(db, agora);
  const t = await chamadoVisivel(db, ref, ator, ctx);
  if (!ondeNoPortal(t, ctx.paineis, await lerAjustes(db))) {
    throw new BadRequest('O cliente não acompanha este chamado pelo portal (o painel não está nos ajustes do portal, ou o chamado não tem cliente).');
  }
  const pessoa = pessoaDoAtor(ator);
  await db.transaction(async (tx) => {
    await tx.insert(ticketPortalComments).values({ id: newId(), ticketId: t.id, userId: pessoa, authorName: primeiroNome(ator.nome), body: texto, createdAt: agora });
    await registrarEvento(tx, t.id, 'portal', ator, { acao: 'comentou', de: 'equipe' }, agora);
    await tx.update(tickets).set({ updatedAt: agora, lastActivityAt: agora, ...(ator.tipo === 'pessoa' && !t.firstResponseAt ? { firstResponseAt: agora } : {}) }).where(eq(tickets.id, t.id));
  });
  await avisarObservadores(app, {
    chamado: { id: t.id, codigo: t.code, titulo: t.title }, observadores: t.watcherIds, menos: pessoa,
    texto: `${ator.nome} respondeu ao cliente pelo portal no ${t.code}: "${trecho(texto.replace(/\s+/g, ' '), 140)}"`,
    quem: ator.nome, nota: texto, novidade: 'Respondeu ao cliente pelo portal', aviso: `${ator.nome} respondeu ao cliente pelo portal no ${t.code}`,
  });
  return { id: t.id, codigo: t.code, titulo: t.title, resumo: `Respondeu ao cliente pelo portal em ${t.code}`, depois: { texto } };
}

/** Apagar uma mensagem do portal: quem escreveu apaga a sua; a do cliente, só quem cuida dos chamados. A linha fica, marcada. */
export async function apagarComentario(app: App, ator: Ator, ref: string, comentarioId: string): Promise<Feito> {
  exigirTrabalhar(ator);
  const db = app.db;
  const agora = new Date();
  const ctx = await carregarContexto(db, agora);
  const t = await chamadoVisivel(db, ref, ator, ctx);
  const [c] = await db.select().from(ticketPortalComments)
    .where(and(eq(ticketPortalComments.id, comentarioId), eq(ticketPortalComments.ticketId, t.id), isNull(ticketPortalComments.deletedAt))).limit(1);
  if (!c) throw new NotFound('Mensagem');
  const minha = ator.tipo === 'pessoa' && !!c.userId && c.userId === ator.id;
  if (!minha && !podeCuidar(ator)) throw new Forbidden('Só quem escreveu a mensagem (ou quem cuida dos chamados) apaga.');
  await db.transaction(async (tx) => {
    await tx.update(ticketPortalComments).set({ deletedAt: agora }).where(eq(ticketPortalComments.id, c.id));
    await registrarEvento(tx, t.id, 'portal', ator, { acao: 'apagou', de: deQuem(c) }, agora);
    await tocar(tx, t.id, agora);
  });
  return { id: t.id, codigo: t.code, titulo: t.title, resumo: `Apagou uma mensagem do portal em ${t.code}`, antes: { texto: c.body, de: deQuem(c), autor: c.authorName } };
}

// =====================================================================
//  A IMPLANTAÇÃO
// =====================================================================

function campoNoPortal(
  c: CampoPersonalizado, valor: ValoresDosCampos[string] | null, ctx: Contexto,
  extra: { em: string | null; arquivos: ArquivoNoPortal[]; resposta: RespostaNoPortal | null },
): CampoNoPortal {
  const escolhidas = new Set(Array.isArray(valor) ? valor : typeof valor === 'string' ? [valor] : []);
  // as opções que a resposta escolheu também aparecem com o nome (a que saiu depois que ele mandou)
  const daResposta = extra.resposta?.valor;
  for (const id of Array.isArray(daResposta) ? daResposta : typeof daResposta === 'string' ? [daResposta] : []) escolhidas.add(id);
  const p = c.produtoId ? ctx.produtos.get(c.produtoId) : null;
  return {
    id: c.id, nome: c.nome, tipo: c.tipo, dica: c.dica,
    // as opções ativas, e a desativada que já estava escolhida
    opcoes: c.opcoes.filter((o) => o.ativa || escolhidas.has(o.id)).map((o) => ({ id: o.id, nome: o.nome })),
    valor, grupo: c.parte, produto: p && c.produtoId ? { id: c.produtoId, nome: p.nome, cor: p.cor } : null,
    modo: modoDoCampo(c) === 'preenche' ? 'preenche' : 've', recebeArquivo: campoRecebeArquivoDoCliente(c), ...extra,
  };
}

/**
 * As passagens de cada card pelas etapas (2.6.2): o histórico — onde nasceu e cada mudança de etapa —, para as datas de cada
 * fase no portal.
 */
async function passagensDe(db: Db, ids: string[]): Promise<Map<string, PassagemPelaEtapa[]>> {
  const m = new Map<string, PassagemPelaEtapa[]>();
  if (!ids.length) return m;
  const linhas = await db.select({ ticketId: ticketEvents.ticketId, kind: ticketEvents.kind, data: ticketEvents.data, em: ticketEvents.createdAt }).from(ticketEvents)
    .where(and(inArray(ticketEvents.ticketId, ids), inArray(ticketEvents.kind, ['criado', 'etapa']))).orderBy(asc(ticketEvents.createdAt));
  for (const l of linhas) {
    const d = (l.data ?? {}) as { etapaId?: string; para?: { id?: string } | null };
    const etapaId = l.kind === 'criado' ? d.etapaId : d.para?.id;
    if (etapaId) m.set(l.ticketId, [...(m.get(l.ticketId) ?? []), { etapaId, em: l.em.toISOString() }]);
  }
  return m;
}

/**
 * O que o card da implantação precisa além da linha (2.6.3): as mudanças dos campos (a data de cada item), os anexos dos campos
 * (os arquivos que o cliente vê e a data do documento) e as respostas dele com os arquivos.
 */
type ExtrasDoCard = {
  comentarios: LinhaComentario[]; passagens: PassagemPelaEtapa[]; comAnexo: string[];
  eventos: Array<{ data: Record<string, unknown>; em: string }>;
  anexos: Array<{ id: string; campoId: string; nome: string; tipo: string; tamanho: number; em: string }>;
  respostas: Map<string, RespostaNoPortal>;
};
async function extrasDosCards(db: Db, linhas: ReadonlyArray<Pick<LinhaChamado, 'id' | 'code'>>): Promise<Map<string, ExtrasDoCard>> {
  const ids = linhas.map((t) => t.id);
  const m = new Map<string, ExtrasDoCard>();
  if (!ids.length) return m;
  const [comentarios, passagens, comAnexo, eventos, anexos, respostas] = await Promise.all([
    comentariosDe(db, ids), passagensDe(db, ids), camposComAnexoDe(db, ids),
    db.select({ ticketId: ticketEvents.ticketId, data: ticketEvents.data, em: ticketEvents.createdAt }).from(ticketEvents)
      .where(and(inArray(ticketEvents.ticketId, ids), eq(ticketEvents.kind, 'campo'))).orderBy(asc(ticketEvents.createdAt)),
    db.select({
      id: ticketAttachments.id, ticketId: ticketAttachments.ticketId, campoId: ticketAttachments.fieldId, nome: ticketAttachments.fileName, tipo: ticketAttachments.mimeType,
      tamanho: ticketAttachments.sizeBytes, em: ticketAttachments.createdAt,
    }).from(ticketAttachments)
      .where(and(inArray(ticketAttachments.ticketId, ids), isNotNull(ticketAttachments.fieldId), isNull(ticketAttachments.optionId), isNull(ticketAttachments.noteId), isNull(ticketAttachments.deletedAt)))
      .orderBy(asc(ticketAttachments.createdAt), asc(ticketAttachments.id)),
    respostasDe(db, ids),
  ]);
  const arquivos = await arquivosDasRespostas(db, [...respostas.values()].flat().map((r) => r.id));
  for (const { id, code } of linhas) {
    m.set(id, {
      comentarios: comentarios.get(id) ?? [], passagens: passagens.get(id) ?? [], comAnexo: comAnexo.get(id) ?? [],
      eventos: eventos.filter((e) => e.ticketId === id).map((e) => ({ data: (e.data ?? {}) as Record<string, unknown>, em: e.em.toISOString() })),
      anexos: anexos.filter((a) => a.ticketId === id).map((a) => ({ id: a.id, campoId: a.campoId!, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, em: a.em.toISOString() })),
      respostas: respostasNoPortal(code, respostas.get(id) ?? [], arquivos),
    });
  }
  return m;
}

function cardDaImplantacao(t: LinhaChamado, ctx: Contexto, x: ExtrasDoCard): ImplantacaoNoPortal {
  const painel = ctx.paineis.find((p) => p.id === t.panelId)!;
  const etapa = ctx.etapas.get(t.stageId)?.etapa ?? null;
  const encerrada = etapa?.tipo === 'fechado';
  const valores = (t.customFields as ValoresDosCampos | null) ?? {};
  const todos = camposDoPainel(ctx, painel.id, true);
  // quando cada campo mudou pela última vez, e o último anexo de cada um (2.6.3)
  const quandoMudou = quandoDosCampos(x.eventos, todos, ctx.produtos);
  const ultimoAnexo = new Map<string, string>();
  for (const a of x.anexos) ultimoAnexo.set(a.campoId, a.em);
  // o que o cliente vê e o que ele preenche: o valor, a data, os arquivos e a resposta dele (o "Só se está feito" nunca vem)
  const campos = camposDoPortal(todos, t.productIds).map((c) => campoNoPortal(c, valores[c.id] ?? null, ctx, {
    em: maisRecenteDe(quandoMudou.get(c.id), ultimoAnexo.get(c.id)),
    arquivos: x.anexos.filter((a) => a.campoId === c.id).map(({ id, nome, tipo, tamanho, em }) => ({ id, nome, tipo, tamanho, em, url: enderecoDoArquivoNoPortal(t.code, id) })),
    resposta: x.respostas.get(c.id) ?? null,
  }));
  // o que a equipe fez em cada fase: os nomes, se está feito e quando (o valor vai só nos campos acima)
  const nomes = new Map([...ctx.produtos].map(([id, p]) => [id, p.nome]));
  const partes = itensDasPartesNoPortal(todos, t.productIds, valores, painel.ajustes.partes, x.comAnexo, t.fieldLists as ListasDosCampos | null, nomes, {
    campos: quandoMudou, marcas: t.fieldMarks as MarcasDosCampos | null, anexos: ultimoAnexo,
  });
  return {
    codigo: t.code, titulo: t.title, produtos: produtosDaLinha(t, ctx),
    abertaEm: t.createdAt.toISOString(), atualizadaEm: (t.lastActivityAt ?? t.updatedAt).toISOString(),
    encerrada, etapa: etapa?.nome ?? '—', fases: fasesDaImplantacao(painel.etapas, t.stageId, x.passagens, partes),
    campos, preenchidos: campos.filter((c) => c.modo === 'preenche' && valorPreenchido(c.valor)).length, podePreencher: !encerrada,
    comentarios: x.comentarios.map(comentarioParaOCliente), podeComentar: !encerrada,
  };
}
const maisRecenteDe = (...datas: Array<string | undefined>) => datas.filter((d): d is string => !!d).sort().at(-1) ?? null;

async function cardsDoCliente(db: Db, s: SessaoPortal, ctx: Contexto, ajustes: PortalAjustes): Promise<ImplantacaoNoPortal[]> {
  const linhas = await linhasDoCliente(db, s, ctx, ajustes, 'implantacao');
  const extras = await extrasDosCards(db, linhas);
  // as que estão andando primeiro; depois as concluídas
  return linhas.map((t) => cardDaImplantacao(t, ctx, extras.get(t.id)!)).sort((a, b) => Number(a.encerrada) - Number(b.encerrada));
}

/** A implantação do cliente: os cards dele no painel da implantação, com as fases, o formulário e a conversa. */
export async function implantacoes(app: App, s: SessaoPortal): Promise<{ items: ImplantacaoNoPortal[] }> {
  const ajustes = await exigir(app.db, s, 'implantacao');
  return { items: await cardsDoCliente(app.db, s, await carregarContexto(app.db), ajustes) };
}

/**
 * O valor que veio do formulário, conferido antes de ir para o `alterar`: nas listas, só uma opção que existe (o cliente não
 * inclui opção nova, nem na lista que a equipe inclui na hora); o resto, o `alterar` confere como na ficha.
 */
function valorDoFormulario(c: CampoPersonalizado, v: unknown, atual: ValoresDosCampos[string] | null): unknown {
  if (c.tipo !== 'lista' && c.tipo !== 'lista_varios') return v;
  const ja = new Set(Array.isArray(atual) ? atual : typeof atual === 'string' ? [atual] : []);
  const vale = (id: unknown): id is string => typeof id === 'string' && c.opcoes.some((o) => o.id === id && (o.ativa || ja.has(o.id)));
  if (v === null || v === undefined || v === '') return null;
  if (c.tipo === 'lista') {
    if (!vale(v)) throw new BadRequest(`Escolha uma das opções de ${c.nome}.`);
    return v;
  }
  if (!Array.isArray(v) || !v.every(vale)) throw new BadRequest(`Escolha entre as opções de ${c.nome}.`);
  return v;
}

/**
 * O cliente preenche o formulário da implantação: só os campos marcados "O cliente preenche no portal" que aparecem no card.
 * Grava pelo `alterar` (o histórico diz o que mudou, com o nome dele) e avisa o responsável e os observadores num aviso só.
 * Devolve o card atualizado e o que foi feito (para a auditoria).
 */
/**
 * O que o cliente manda pelo portal (2.6.3, o Luan: "quando ele fizer alguma alteração, vai aparecer para mim lá no card da
 * implantação o que ele fez, e eu vou ter a opção de aprovar"): cada campo vira uma resposta que espera a equipe — o campo do card
 * não muda. Uma por campo: mandar de novo troca o valor e junta os arquivos. O que já está no campo, sem resposta esperando e sem
 * arquivo, não vira resposta. Os valores são conferidos como na ficha (as opções que existem, o tamanho, o número, a data).
 */
export async function preencher(
  app: App, s: SessaoPortal, codigo: string, campos: Record<string, unknown>, arquivos: PortalCampos['arquivos'] = [],
): Promise<{ card: ImplantacaoNoPortal; feito: Feito | null }> {
  const db = app.db;
  const ajustes = await exigir(db, s, 'implantacao');
  const ctx = await carregarContexto(db);
  const { t, painel } = await umDoCliente(db, s, ctx, ajustes, codigo, ['implantacao']);
  if (tipoDaEtapa(t, ctx) === 'fechado') throw new BadRequest('Esta implantação já foi concluída: para mudar alguma informação, fale com a equipe.');
  const doPainel = camposDoPainel(ctx, painel.id);
  const recebe = (id: string) => {
    const c = doPainel.find((x) => x.id === id);
    if (!c || !c.ativo || !campoPodeReceber(c) || !campoAparece(c, t.productIds)) {
      // o nome do campo em "Não aparece" (2.6.4) não vai nem na recusa
      throw new BadRequest(c && modoDoCampo(c) !== 'oculto' ? `O campo ${c.nome} não é preenchido pelo portal.` : 'Um dos campos não é preenchido pelo portal.');
    }
    return c;
  };
  const atuais = (t.customFields as ValoresDosCampos | null) ?? {};
  const pedido: Record<string, unknown> = {};
  for (const [id, v] of Object.entries(campos)) {
    const c = recebe(id);
    // o documento é só arquivo
    if (c.tipo !== 'documento') pedido[c.id] = valorDoFormulario(c, v, atuais[c.id] ?? null);
  }
  const lidos = lerCamposDoPedido(doPainel, painel.nome, pedido, atuais);
  if (!lidos.ok) throw new BadRequest(lidos.erro);
  const guardar = arquivos.map((a) => {
    const c = recebe(a.campoId);
    if (!campoRecebeArquivoDoCliente(c)) throw new BadRequest(`O campo ${c.nome} não recebe arquivo: escreva a resposta, ou mande o arquivo pela conversa.`);
    return { c, ...arquivoParaGuardar(a) };
  });
  const agora = new Date();
  const nomes: string[] = [];
  await db.transaction(async (tx) => {
    // o card travado: duas pessoas do cliente ao mesmo tempo não criam duas respostas para o mesmo campo
    await tx.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, t.id)).for('update');
    const esperando = new Map((await tx.select().from(ticketPortalAnswers)
      .where(and(eq(ticketPortalAnswers.ticketId, t.id), eq(ticketPortalAnswers.status, 'esperando')))).map((r) => [r.fieldId, r]));
    const tocados = new Set<string>();
    const resposta = async (c: CampoPersonalizado, valor?: ValorGuardado) => {
      const ja = esperando.get(c.id);
      const quem = { portalUserId: s.usuario.id, authorName: quemE(s), updatedAt: agora };
      if (ja) {
        await tx.update(ticketPortalAnswers).set({ ...quem, ...(valor ? { value: valor } : {}) }).where(eq(ticketPortalAnswers.id, ja.id));
        if (valor) ja.value = valor;
        return ja.id;
      }
      const [nova] = await tx.insert(ticketPortalAnswers).values({ id: newId(), ticketId: t.id, fieldId: c.id, value: valor ?? null, ...quem, createdAt: agora }).returning();
      esperando.set(c.id, nova!);
      return nova!.id;
    };
    for (const { campo: c, valor } of lidos.itens) {
      const ja = esperando.get(c.id);
      const antes = ja ? valorGuardado(ja.value) : { valor: atuais[c.id] ?? null };
      if (antes && mesmoValorDoCampo(antes.valor, valor)) continue;
      await resposta(c, { valor });
      tocados.add(c.id);
    }
    for (const [i, a] of guardar.entries()) {
      const id = await resposta(a.c);
      const [ja] = await tx.select({ n: count() }).from(ticketAttachments).where(and(eq(ticketAttachments.portalAnswerId, id), isNull(ticketAttachments.deletedAt)));
      if (Number(ja?.n ?? 0) >= MAX_ANEXOS_DO_CAMPO) throw new BadRequest(`O campo ${a.c.nome} já tem ${MAX_ANEXOS_DO_CAMPO} arquivos esperando a equipe.`);
      const { c: _c, ...arquivo } = a;
      await tx.insert(ticketAttachments).values({
        id: newId(), ticketId: t.id, noteId: null, fieldId: null, optionId: null, ...arquivo, uploadedById: null, portalAnswerId: id, createdAt: new Date(agora.getTime() + i),
      });
      tocados.add(a.c.id);
    }
    if (!tocados.size) return;
    nomes.push(...doPainel.filter((c) => tocados.has(c.id)).map((c) => nomeCompletoDoCampo(c, ctx.produtos)));
    await registrarEvento(tx, t.id, 'portal', atorDoPortal(s), { acao: 'mandou', campos: nomes }, agora);
    await tocar(tx, t.id, agora);
  });
  if (nomes.length) {
    const quem = quemE(s);
    await avisarEquipe(app, {
      evento: 'portal', tipo: 'portal', para: paraQuemAvisar(t, painel), chamado: { id: t.id, codigo: t.code, titulo: t.title },
      texto: `${quem} mandou pelo portal para conferir no ${t.code}: ${nomes.join(' · ')}`, quem: s.usuario.nome, nota: `Mandou para conferir: ${nomes.join(' · ')}`,
      aviso: `${quem} mandou pelo portal para conferir no ${t.code}`,
    });
  }
  const depois = await carregarContexto(db);
  const [linha] = await db.select().from(tickets).where(eq(tickets.id, t.id)).limit(1);
  const card = cardDaImplantacao(linha!, depois, (await extrasDosCards(db, [t])).get(t.id)!);
  return {
    card,
    feito: nomes.length ? { id: t.id, codigo: t.code, titulo: t.title, resumo: `${quemE(s)} mandou pelo portal para conferir em ${t.code}: ${nomes.join(', ')}`, depois: { campos: nomes } } : null,
  };
}

/** O arquivo do portal (2.6.3): o tipo conferido pelos bytes; o tamanho, o do portal (20 MB). */
function arquivoParaGuardar(a: { fileName: string; conteudo: string }) {
  const { mimeType, dataBase64 } = lerConteudo(a.conteudo, LIMITES_PORTAL.arquivo);
  const buffer = Buffer.from(dataBase64, 'base64');
  const real = tipoDaImagem(buffer);
  return {
    fileName: a.fileName.trim().slice(0, 200) || 'arquivo', mimeType: real ?? (IMAGENS_NA_TELA.includes(mimeType) ? 'application/octet-stream' : mimeType),
    sizeBytes: buffer.length, dataBase64: buffer.toString('base64'),
  };
}

/**
 * Um arquivo da implantação no portal (2.6.3): o de um campo que o cliente vê ou preenche (do campo todo, não o de uma caixinha),
 * ou o que alguém da empresa mandou numa resposta. O resto não existe para ele.
 */
export async function arquivoDoPortal(app: App, s: SessaoPortal, codigo: string, id: string) {
  const db = app.db;
  const ajustes = await exigir(db, s, 'implantacao');
  const ctx = await carregarContexto(db);
  const { t, painel } = await umDoCliente(db, s, ctx, ajustes, codigo, ['implantacao']);
  const [a] = await db.select().from(ticketAttachments).where(and(eq(ticketAttachments.id, id), eq(ticketAttachments.ticketId, t.id), isNull(ticketAttachments.deletedAt))).limit(1);
  if (!a || a.noteId || a.optionId || a.textField) throw new NotFound('Arquivo');
  const daResposta = !!a.portalAnswerId && !a.fieldId;
  const c = a.fieldId ? camposDoPainel(ctx, painel.id).find((x) => x.id === a.fieldId) : undefined;
  if (!daResposta && !(c && camposDoPortal([c], t.productIds).length)) throw new NotFound('Arquivo');
  const buffer = Buffer.from(a.dataBase64, 'base64');
  const real = tipoDaImagem(buffer);
  return { fileName: a.fileName, mimeType: real ?? a.mimeType, buffer, imagem: !!real && IMAGENS_NA_TELA.includes(real) };
}

// =====================================================================
//  A MINHA EMPRESA E O INÍCIO
// =====================================================================

const ativaAgora = (coluna: typeof subscriptions.deactivatedAt | typeof subscriptionModules.deactivatedAt) => or(isNull(coluna), gt(coluna, new Date()));

/** Os números do cliente. O de um link cancelado (2.4.6) fica de fora, como no cadastro que a equipe vê: é história, não o que ele tem. */
async function numerosDoCliente(db: Db, clientId: string): Promise<string[]> {
  const rows = await db.select({ numero: dids.number }).from(dids).where(and(eq(dids.clientId, clientId), isNull(dids.deletedAt), foraDeLinkCancelado)).orderBy(asc(dids.number));
  return rows.map((r) => r.numero);
}

/** A Minha empresa: o que o cadastro diz do próprio cliente — os produtos e módulos ativos, os números, os aparelhos e os contatos. */
export async function empresa(app: App, s: SessaoPortal): Promise<EmpresaNoPortal> {
  const db = app.db;
  await exigir(db, s, 'empresa');
  const id = s.cliente.id;
  const [[cliente], subs, numeros, aparelhos, contatos] = await Promise.all([
    db.select({ nome: clients.tradeName, razaoSocial: clients.legalName, cnpj: clients.cnpj }).from(clients).where(eq(clients.id, id)).limit(1),
    db.select({ id: subscriptions.id, produtoId: products.id, nome: products.name, cor: products.color, ordem: products.sortOrder, desde: subscriptions.activatedAt })
      .from(subscriptions).innerJoin(products, eq(products.id, subscriptions.productId))
      .where(and(eq(subscriptions.clientId, id), ativaAgora(subscriptions.deactivatedAt))),
    numerosDoCliente(db, id),
    db.select({ modelo: deviceModels.name, quantidade: sql<number>`count(*)::int` }).from(devices).innerJoin(deviceModels, eq(deviceModels.id, devices.modelId))
      .where(and(eq(devices.clientId, id), isNull(devices.deletedAt))).groupBy(deviceModels.name).orderBy(asc(deviceModels.name)),
    db.select({ nome: clientContacts.name, cargo: clientContacts.role, email: clientContacts.email, whatsapp: clientContacts.phone }).from(clientContacts)
      .where(and(eq(clientContacts.clientId, id), eq(clientContacts.active, true))).orderBy(asc(clientContacts.name)),
  ]);
  if (!cliente) throw new NotFound('Cliente');
  const modulos = subs.length
    ? await db.select({ subscriptionId: subscriptionModules.subscriptionId, nome: productModules.name, ordem: productModules.sortOrder }).from(subscriptionModules)
      .innerJoin(productModules, eq(productModules.id, subscriptionModules.moduleId))
      .where(and(inArray(subscriptionModules.subscriptionId, subs.map((x) => x.id)), ativaAgora(subscriptionModules.deactivatedAt)))
    : [];
  return {
    nome: cliente.nome, razaoSocial: cliente.razaoSocial || null, cnpj: cliente.cnpj || null,
    produtos: subs.sort((a, b) => a.ordem - b.ordem).map((x) => ({
      id: x.produtoId, nome: x.nome, cor: x.cor, desde: iso(x.desde),
      modulos: modulos.filter((m) => m.subscriptionId === x.id).sort((a, b) => a.ordem - b.ordem).map((m) => m.nome),
    })),
    numeros,
    aparelhos: aparelhos.map((a) => ({ modelo: a.modelo, quantidade: Number(a.quantidade) })),
    contatos,
  };
}

/** O que o Início mostra de cada parte: os chamados em aberto, a implantação que está andando e o tamanho da empresa no cadastro. */
export async function resumo(app: App, s: SessaoPortal): Promise<ResumoDoPortal> {
  if (s.equipe) return { chamados: null, implantacao: null, empresa: null, equipamentos: null };
  const db = app.db;
  const ajustes = await lerAjustes(db);
  const mostra = mostraDoPortal(ajustes, false);
  const ctx = mostra.chamados || mostra.implantacao ? await carregarContexto(db) : null;
  const [chamados, cards, numeros, aparelhos] = await Promise.all([
    mostra.chamados ? chamadosDoCliente(db, s, ctx!, ajustes) : Promise.resolve(null),
    mostra.implantacao ? cardsDoCliente(db, s, ctx!, ajustes) : Promise.resolve([]),
    mostra.empresa ? numerosDoCliente(db, s.cliente.id) : Promise.resolve(null),
    // os Equipamentos (2.6): quantos aparelhos da Ingline estão com a empresa — sem nenhum, a página nem entra no menu
    mostra.equipamentos
      ? db.select({ n: sql<number>`count(*)::int` }).from(devices).where(and(eq(devices.clientId, s.cliente.id), isNull(devices.deletedAt))).then(([r]) => Number(r?.n ?? 0))
      : Promise.resolve(0),
  ]);
  const abertos = chamados?.filter((x) => chamadoEmAbertoNoPortal(x.situacao)) ?? [];
  const card = cards[0];
  return {
    chamados: chamados ? { abertos: abertos.length, aguardandoVoce: abertos.filter((x) => x.situacao === 'aguardando_voce').length, ultimo: abertos[0] ?? null } : null,
    implantacao: card ? { codigo: card.codigo, titulo: card.titulo, etapa: card.etapa, fases: card.fases, pendentes: pendentesDoCliente(card.campos), encerrada: card.encerrada } : null,
    empresa: numeros ? { produtos: s.ativos.produtos.length, numeros: numeros.length } : null,
    equipamentos: aparelhos > 0 ? { total: aparelhos } : null,
  };
}
