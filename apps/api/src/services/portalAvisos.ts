/**
 * Os avisos do portal do cliente (Patch 2.5): a faixa no alto do portal — a operadora instável, a manutenção marcada — e o
 * envio do mesmo aviso por e-mail e pelo WhatsApp (o pedido do Luan: "tem que ter a opção de, além desses avisos, enviar
 * notificação por e-mail e por WhatsApp também").
 *
 * As regras (as contas estão em `@gestor/shared/portal.ts`, as mesmas da prévia):
 *  - **para quem vale**: todos os clientes da base, os que têm certos produtos ativos, ou os clientes escolhidos; do momento
 *    em que é publicado até o `fim` — ou até alguém encerrar;
 *  - **a quem vai** por e-mail e WhatsApp: os contatos ativos (a aba Contatos) dos clientes do público que estão na base, e os
 *    logins do portal que são um e-mail — sem repetir endereço nem número. O cliente arquivado, na lixeira ou sem produto ativo
 *    não recebe; o cliente interno (a própria Ingline) também não;
 *  - **o envio** sai uma vez, ao publicar, em segundo plano (a tela não espera); a falha de um destinatário não derruba os
 *    outros, e o resultado fica guardado no aviso (`deliveries`). Corrigir o aviso não manda de novo. Sem o canal pronto, o
 *    aviso nem é publicado: a pessoa fica sabendo na hora;
 *  - **o WhatsApp** sai pelo número do cliente (o oficial) já configurado em Painéis › Ajustes › Avisos: no texto livre, o
 *    aviso como ele é; pelo modelo aprovado, o aviso vai nas variáveis do modelo ({texto}, {titulo}, {contato}…);
 *  - nada se apaga de verdade: o aviso vai para a lixeira (marcado), e tudo fica na auditoria.
 */
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { clientContacts, clients, newId, portalNotices, portalUsers, products, subscriptions, users, type Db } from '@gestor/db';
import {
  avisoValePara, destinatariosDoAviso, mensagemDoAvisoDoPortal, situacaoDoAviso,
  type AvisoDoPortal, type AvisoDoPortalGravar, type AvisoDoPortalNaEquipe, type ContatoParaAviso, type DestinatariosDoAviso, type EnvioDoAviso, type EnvioDoCanal,
  type PublicoDoAviso, type TomDoAviso,
} from '@gestor/shared';
import { BadRequest, NotFound } from '../plugins/errors.js';
import { emSegundoPlano } from './atendimento/avisos.js';
import { mandarWhatsApp, whatsAppPronto } from './atendimento/whatsapp.js';
import * as email from './email.js';
import { enderecoPublico } from './envio.js';
import { lerAjustes, type SessaoPortal } from './portal.js';

type App = FastifyInstance;
type Linha = typeof portalNotices.$inferSelect;
export type Quem = { id: string; name: string };
type Publico = { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[] };

const WHATSAPP_NAO_PRONTO = 'O WhatsApp para o cliente não está pronto (Painéis › Ajustes › Avisos e WhatsApp): sem ele, o aviso não vai pelo WhatsApp.';
/** Quantas falhas ficam guardadas em cada canal (o resto só conta). */
const MAX_FALHAS_GUARDADAS = 100;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const publicoDe = (a: Linha): Publico => ({ publico: a.audience as PublicoDoAviso, produtos: a.productIds, clientes: a.clientIds });
const paraOCliente = (a: Linha): AvisoDoPortal => ({ id: a.id, titulo: a.title, texto: a.body, tom: a.tone as TomDoAviso, desde: a.startsAt.toISOString(), fim: iso(a.endsAt) });

// =====================================================================
//  O QUE O CLIENTE VÊ
// =====================================================================

/** Os avisos no ar para esta sessão. A equipe (o login do Gestor) vê todos os que estão no ar: é como ela confere a faixa. */
export async function vigentes(db: Db, s: SessaoPortal): Promise<{ items: AvisoDoPortal[] }> {
  const agora = new Date();
  const linhas = await db.select().from(portalNotices).where(and(isNull(portalNotices.deletedAt), eq(portalNotices.active, true))).orderBy(desc(portalNotices.startsAt), desc(portalNotices.id));
  return {
    items: linhas
      .filter((a) => situacaoDoAviso({ ativo: a.active, fim: a.endsAt }, agora) === 'no_ar')
      .filter((a) => s.equipe || avisoValePara(publicoDe(a), { clienteId: s.cliente.id, produtos: s.ativos.produtos }))
      .map(paraOCliente),
  };
}

// =====================================================================
//  A EQUIPE: LISTAR, PUBLICAR, CORRIGIR, ENCERRAR
// =====================================================================

async function paraAEquipe(db: Db, linhas: Linha[]): Promise<AvisoDoPortalNaEquipe[]> {
  const idsDe = (pega: (a: Linha) => Array<string | null>) => [...new Set(linhas.flatMap(pega).filter((x): x is string => !!x))];
  const [ps, cs, us] = await Promise.all([
    (async () => { const ids = idsDe((a) => a.productIds); return ids.length ? db.select({ id: products.id, nome: products.name }).from(products).where(inArray(products.id, ids)) : []; })(),
    (async () => { const ids = idsDe((a) => a.clientIds); return ids.length ? db.select({ id: clients.id, nome: clients.tradeName }).from(clients).where(inArray(clients.id, ids)) : []; })(),
    (async () => { const ids = idsDe((a) => [a.createdById]); return ids.length ? db.select({ id: users.id, nome: users.name }).from(users).where(inArray(users.id, ids)) : []; })(),
  ]);
  const nome = (lista: Array<{ id: string; nome: string }>) => new Map(lista.map((x) => [x.id, x.nome]));
  const [produtos, clientesPorId, pessoas] = [nome(ps), nome(cs), nome(us)];
  const agora = new Date();
  return linhas.map((a) => ({
    ...paraOCliente(a),
    publico: a.audience as PublicoDoAviso,
    produtos: a.productIds.map((id) => ({ id, nome: produtos.get(id) ?? '(produto removido)' })),
    clientes: a.clientIds.map((id) => ({ id, nome: clientesPorId.get(id) ?? '(cliente removido)' })),
    situacao: situacaoDoAviso({ ativo: a.active, fim: a.endsAt }, agora),
    mandarEmail: a.sendEmail, mandarWhatsapp: a.sendWhatsapp, envio: (a.deliveries as EnvioDoAviso | null) ?? null,
    criadoPor: a.createdById ? pessoas.get(a.createdById) ?? null : null, criadoEm: a.createdAt.toISOString(),
  }));
}

/** O que falta em cada canal para o aviso sair por ele (nulo: pronto) — o formulário mostra antes de a pessoa marcar. */
export async function canais(db: Db): Promise<{ email: string | null; whatsapp: string | null }> {
  const [e, w] = await Promise.all([email.lerAjustes(db), whatsAppPronto(db)]);
  return { email: e.falta, whatsapp: w.cliente ? null : WHATSAPP_NAO_PRONTO };
}

/** Os avisos (fora da lixeira): os que estão no ar primeiro, do mais novo para o mais antigo; os 200 mais recentes. */
export async function listar(db: Db): Promise<{ items: AvisoDoPortalNaEquipe[]; canais: Awaited<ReturnType<typeof canais>> }> {
  const linhas = await db.select().from(portalNotices).where(isNull(portalNotices.deletedAt)).orderBy(desc(portalNotices.createdAt), desc(portalNotices.id)).limit(200);
  const items = await paraAEquipe(db, linhas);
  return { items: [...items.filter((a) => a.situacao === 'no_ar'), ...items.filter((a) => a.situacao !== 'no_ar')], canais: await canais(db) };
}

async function avisoOu404(db: Db, id: string): Promise<Linha> {
  const [a] = await db.select().from(portalNotices).where(and(eq(portalNotices.id, id), isNull(portalNotices.deletedAt))).limit(1);
  if (!a) throw new NotFound('Aviso');
  return a;
}

/** Os produtos e os clientes escolhidos existem (fora da lixeira). */
async function conferirPublico(db: Db, p: Publico) {
  if (p.publico === 'produtos') {
    const achados = await db.select({ id: products.id }).from(products).where(and(inArray(products.id, [...p.produtos]), isNull(products.deletedAt)));
    if (achados.length < p.produtos.length) throw new BadRequest('Um dos produtos escolhidos não existe (ou está na lixeira).');
  }
  if (p.publico === 'clientes') {
    const achados = await db.select({ id: clients.id }).from(clients).where(and(inArray(clients.id, [...p.clientes]), isNull(clients.deletedAt)));
    if (achados.length < p.clientes.length) throw new BadRequest('Um dos clientes escolhidos não existe (ou está na lixeira).');
  }
}

/** Para quem é, numa frase (a auditoria): "todos os clientes", "quem tem LineChat", "Clínica Aurora". */
function publicoPorExtenso(a: AvisoDoPortalNaEquipe): string {
  if (a.publico === 'todos') return 'todos os clientes';
  if (a.publico === 'produtos') return `quem tem ${a.produtos.map((p) => p.nome).join(' ou ')}`;
  return a.clientes.length <= 3 ? a.clientes.map((c) => c.nome).join(', ') : `${a.clientes.length} clientes`;
}

const doFormulario = (d: AvisoDoPortalGravar) => ({
  title: d.titulo, body: d.texto, tone: d.tom, audience: d.publico,
  productIds: d.publico === 'produtos' ? d.produtos : [], clientIds: d.publico === 'clientes' ? d.clientes : [],
  endsAt: d.fim ? new Date(d.fim) : null,
});

/**
 * Publica o aviso: aparece no portal na hora. Com o e-mail ou o WhatsApp marcados, o canal tem de estar pronto (senão nada é
 * publicado) e o envio sai em segundo plano.
 */
export async function criar(app: App, d: AvisoDoPortalGravar, quem: Quem): Promise<{ aviso: AvisoDoPortalNaEquipe; resumo: string }> {
  const db = app.db;
  await conferirPublico(db, d);
  if (d.mandarEmail || d.mandarWhatsapp) {
    const falta = await canais(db);
    if (d.mandarEmail && falta.email) throw new BadRequest(falta.email);
    if (d.mandarWhatsapp && falta.whatsapp) throw new BadRequest(falta.whatsapp);
  }
  const id = newId();
  await db.insert(portalNotices).values({ id, ...doFormulario(d), sendEmail: d.mandarEmail, sendWhatsapp: d.mandarWhatsapp, createdById: quem.id, updatedById: quem.id });
  if (d.mandarEmail || d.mandarWhatsapp) emSegundoPlano(app, () => enviar(app, id));
  const [aviso] = await paraAEquipe(db, [await avisoOu404(db, id)]);
  const envio = d.mandarEmail && d.mandarWhatsapp ? ', com envio por e-mail e pelo WhatsApp' : d.mandarEmail ? ', com envio por e-mail' : d.mandarWhatsapp ? ', com envio pelo WhatsApp' : '';
  return { aviso: aviso!, resumo: `Publicou o aviso "${aviso!.titulo}" no portal (${publicoPorExtenso(aviso!)})${envio}` };
}

/** Corrige o aviso (o título, o texto, o tom, para quem é, até quando). Não manda de novo o e-mail nem o WhatsApp. */
export async function atualizar(db: Db, id: string, d: AvisoDoPortalGravar, quem: Quem): Promise<{ aviso: AvisoDoPortalNaEquipe; antes: AvisoDoPortalNaEquipe; resumo: string }> {
  const linha = await avisoOu404(db, id);
  await conferirPublico(db, d);
  const [antes] = await paraAEquipe(db, [linha]);
  await db.update(portalNotices).set({ ...doFormulario(d), updatedById: quem.id, updatedAt: new Date() }).where(eq(portalNotices.id, id));
  const [aviso] = await paraAEquipe(db, [await avisoOu404(db, id)]);
  return { aviso: aviso!, antes: antes!, resumo: `Corrigiu o aviso "${aviso!.titulo}" do portal` };
}

/** Encerra o aviso: sai do portal na hora (continua na lista da equipe, como encerrado). */
export async function encerrar(db: Db, id: string, quem: Quem): Promise<{ aviso: AvisoDoPortalNaEquipe; resumo: string }> {
  await avisoOu404(db, id);
  await db.update(portalNotices).set({ active: false, updatedById: quem.id, updatedAt: new Date() }).where(eq(portalNotices.id, id));
  const [aviso] = await paraAEquipe(db, [await avisoOu404(db, id)]);
  return { aviso: aviso!, resumo: `Encerrou o aviso "${aviso!.titulo}" do portal` };
}

/** Manda o aviso para a lixeira: some do portal e da lista (a linha fica, marcada). */
export async function apagar(db: Db, id: string, quem: Quem): Promise<{ id: string; resumo: string }> {
  const a = await avisoOu404(db, id);
  await db.update(portalNotices).set({ deletedAt: new Date(), updatedById: quem.id }).where(eq(portalNotices.id, id));
  return { id, resumo: `Mandou o aviso "${a.title}" do portal para a lixeira` };
}

// =====================================================================
//  A QUEM VAI
// =====================================================================

const ativaAgora = () => or(isNull(subscriptions.deactivatedAt), gt(subscriptions.deactivatedAt, new Date()));

/**
 * Os clientes do público que estão na base (fora do arquivo e da lixeira, com produto ativo; o interno não entra) e os
 * contatos deles: os da aba Contatos que estão ativos, e os logins ativos do portal que são um e-mail.
 */
async function contatosDoPublico(db: Db, p: Publico): Promise<{ clientes: Array<{ id: string; nome: string }>; contatos: ContatoParaAviso[] }> {
  const [base, subs] = await Promise.all([
    db.select({ id: clients.id, nome: clients.tradeName }).from(clients).where(and(eq(clients.archived, false), eq(clients.isInternal, false), isNull(clients.deletedAt))),
    db.select({ clientId: subscriptions.clientId, productId: subscriptions.productId }).from(subscriptions).where(ativaAgora()),
  ]);
  const produtosDe = new Map<string, Set<string>>();
  for (const s of subs) produtosDe.set(s.clientId, (produtosDe.get(s.clientId) ?? new Set()).add(s.productId));
  const alvo = base.filter((c) => produtosDe.has(c.id) && avisoValePara(p, { clienteId: c.id, produtos: produtosDe.get(c.id)! }));
  if (!alvo.length) return { clientes: [], contatos: [] };
  const ids = alvo.map((c) => c.id);
  const [contatos, logins] = await Promise.all([
    db.select({ clienteId: clientContacts.clientId, nome: clientContacts.name, email: clientContacts.email, whatsapp: clientContacts.phone }).from(clientContacts)
      .where(and(inArray(clientContacts.clientId, ids), eq(clientContacts.active, true))).orderBy(asc(clientContacts.name), asc(clientContacts.id)),
    db.select({ clienteId: portalUsers.clientId, nome: portalUsers.name, login: portalUsers.login }).from(portalUsers)
      .where(and(inArray(portalUsers.clientId, ids), eq(portalUsers.active, true))).orderBy(asc(portalUsers.name)),
  ]);
  return {
    clientes: alvo,
    contatos: [...contatos, ...logins.filter((l) => l.login.includes('@')).map((l) => ({ clienteId: l.clienteId, nome: l.nome, email: l.login, whatsapp: null }))],
  };
}

/** A conta de a quem o aviso vai, antes de publicar; `semContato`: os clientes do público sem e-mail e sem WhatsApp cadastrados. */
export async function destinatarios(db: Db, p: Publico): Promise<DestinatariosDoAviso> {
  const { clientes, contatos } = await contatosDoPublico(db, p);
  const d = destinatariosDoAviso(contatos);
  const comContato = new Set([...d.emails, ...d.whatsapps].map((x) => x.clienteId));
  return {
    clientes: clientes.length, emails: d.emails.length, whatsapps: d.whatsapps.length,
    semContato: clientes.filter((c) => !comContato.has(c.id)).map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };
}

// =====================================================================
//  O ENVIO (em segundo plano)
// =====================================================================

const guardar = (canal: EnvioDoCanal): EnvioDoCanal => ({ ...canal, falhas: canal.falhas.slice(0, MAX_FALHAS_GUARDADAS) });

/**
 * Manda o aviso por e-mail e pelo WhatsApp (o que estiver marcado) a cada contato do público, um por vez. A falha de um
 * destinatário entra na conta e os outros seguem. O resultado fica no aviso: quantos eram, quantos foram, quem falhou e por quê.
 */
async function enviar(app: App, id: string): Promise<void> {
  const db = app.db;
  const [a] = await db.select().from(portalNotices).where(eq(portalNotices.id, id)).limit(1);
  if (!a) return;
  const { clientes, contatos } = await contatosDoPublico(db, publicoDe(a));
  const d = destinatariosDoAviso(contatos);
  const nomeDoCliente = new Map(clientes.map((c) => [c.id, c.nome]));
  const portal = (await lerAjustes(db)).titulo;
  const link = `${enderecoPublico(app)}/portal`;
  const msg = mensagemDoAvisoDoPortal({ titulo: a.title, texto: a.body, tom: a.tone as TomDoAviso }, { portal, link });
  const envio: EnvioDoAviso = { email: null, whatsapp: null, comecouEm: new Date().toISOString(), terminouEm: null };
  // enquanto manda, a lista da equipe diz "enviando…"
  await db.update(portalNotices).set({ deliveries: envio }).where(eq(portalNotices.id, id));

  if (a.sendEmail) {
    const canal: EnvioDoCanal = { total: d.emails.length, enviados: 0, falhas: [] };
    const conta = await email.abrirEnvio(db, app.vault);
    if ('falta' in conta) canal.falhas = d.emails.map((e) => ({ para: e.para, erro: conta.falta }));
    else {
      // o e-mail é texto puro: o título, o texto e o endereço do portal
      const corpo = `${a.title}${a.body ? `\n\n${a.body}` : ''}\n\n${portal}: ${link}`;
      for (const e of d.emails) {
        const r = await conta.mandar({ para: e.para, assunto: msg.assunto, texto: corpo });
        if (r.ok) canal.enviados++; else canal.falhas.push({ para: e.para, erro: r.mensagem });
      }
      conta.fechar();
    }
    envio.email = guardar(canal);
  }

  if (a.sendWhatsapp) {
    const canal: EnvioDoCanal = { total: d.whatsapps.length, enviados: 0, falhas: [] };
    for (const w of d.whatsapps) {
      const r = await mandarWhatsApp(db, app.vault, {
        de: 'cliente', para: w.para, texto: msg.texto, cru: true,
        // pelo modelo aprovado, o aviso vai nas variáveis do modelo
        valores: { contato: w.nome, cliente: nomeDoCliente.get(w.clienteId) ?? null, titulo: a.title, texto: [a.title, a.body].filter(Boolean).join(': '), codigo: 'Aviso', eu: portal, responsavel: null },
      });
      if (r.ok) canal.enviados++; else canal.falhas.push({ para: w.para, erro: r.mensagem });
    }
    envio.whatsapp = guardar(canal);
  }

  envio.terminouEm = new Date().toISOString();
  await db.update(portalNotices).set({ deliveries: envio }).where(eq(portalNotices.id, id));
  const falhas = (envio.email?.falhas.length ?? 0) + (envio.whatsapp?.falhas.length ?? 0);
  if (falhas) app.log.warn({ aviso: id, falhas }, 'aviso do portal: nem todos os destinatários receberam');
}
