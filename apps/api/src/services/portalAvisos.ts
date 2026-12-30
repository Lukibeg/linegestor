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
 *  - **o WhatsApp** (2.6.6, decisão 0081) sai pelo número oficial e pelo modelo aprovado que quem publica escolhe, os dois lidos do
 *    LineChat na hora. O modelo leva o link do aviso;
 *  - **a página do aviso** (`/portal/aviso/<codigo>`, 2.6.6) é o link da mensagem: fica dentro do portal, com login, como a de um
 *    blog, e a lista mostra todos os da empresa. O aviso pode levar a uma notícia (ou a um tutorial), que é o que o link abre;
 *  - nada se apaga de verdade: o aviso vai para a lixeira (marcado), e tudo fica na auditoria.
 */
import { randomInt } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import { clientContacts, clients, newId, portalNotices, portalUsers, products, subscriptions, users, type Db } from '@gestor/db';
import {
  avisoValePara, caminhoDoAviso, destinatariosDoAviso, emailDoAviso, parametrosDoAviso, problemaDoAvisoPeloModelo, situacaoDoAviso, telefoneLegivel,
  type AvisoDoPortal, type AvisoDoPortalGravar, type AvisoDoPortalNaEquipe, type ContatoParaAviso, type DestinatariosDoAviso, type EnvioDoAviso,
  type EnvioDoCanal, type ModeloDoLineChat, type OpcoesDoWhatsAppNoAviso, type PaginaDoAviso, type PublicoDoAviso, type TestarAviso, type TomDoAviso, type DadosDoAviso, type VariaveisEscolhidas,
  type WhatsAppDoAviso,
} from '@gestor/shared';
import { AppError, BadRequest, NotFound } from '../plugins/errors.js';
import { emSegundoPlano } from './atendimento/avisos.js';
import { faltaNoWhatsApp, mandarModelo, numerosOficiais, type ResultadoWhatsApp } from './atendimento/whatsapp.js';
import * as email from './email.js';
import { enderecoPublico } from './envio.js';
import { artigosDosAvisos, lerAjustes, type SessaoPortal } from './portal.js';

type App = FastifyInstance;
type Linha = typeof portalNotices.$inferSelect;
export type Quem = { id: string; name: string };
type Publico = { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[] };

/** O que fica guardado do WhatsApp de um aviso: o número, o modelo como estava no LineChat e o que foi em cada variável. */
type WhatsAppGuardado = { numero: string; modelo: ModeloDoLineChat; variaveis: VariaveisEscolhidas };
type Artigos = Awaited<ReturnType<typeof artigosDosAvisos>>;

/** Quantas mensagens saem ao mesmo tempo (cada uma espera o WhatsApp responder, até 25 s). */
const ENVIOS_JUNTOS = 5;
/** De quantas em quantas mensagens o andamento fica guardado (a lista da equipe mostra "10 de 50"). */
const GUARDAR_A_CADA = 10;
/** Quantas falhas ficam guardadas em cada canal (o resto só conta). */
const MAX_FALHAS_GUARDADAS = 100;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const publicoDe = (a: Linha): Publico => ({ publico: a.audience as PublicoDoAviso, produtos: a.productIds, clientes: a.clientIds });
const doAviso = (a: Linha) => ({ id: a.id, titulo: a.title, texto: a.body, tom: a.tone as TomDoAviso, desde: a.startsAt.toISOString(), fim: iso(a.endsAt) });
const artigosDe = (db: Db, linhas: Linha[]) => artigosDosAvisos(db, linhas.map((a) => a.articleId));
/** O aviso para o cliente: a novidade ligada só aparece com ela no ar. */
function paraOCliente(a: Linha, artigos: Artigos): AvisoDoPortal {
  const n = a.articleId ? artigos.get(a.articleId) : null;
  return { ...doAviso(a), caminho: caminhoDoAviso(a.linkCode), artigo: n?.noAr ? { tipo: n.tipo, titulo: n.titulo, caminho: n.caminho } : null };
}

/** O código do link: 12 letras e números sorteados, sem os que se confundem (o i, o l, o o, o 0 e o 1). */
const LETRAS_DO_CODIGO = 'abcdefghjkmnpqrstuvwxyz23456789';
const novoCodigo = () => Array.from({ length: 12 }, () => LETRAS_DO_CODIGO[randomInt(LETRAS_DO_CODIGO.length)]).join('');
const linkDoCodigo = (app: App, codigo: string) => `${enderecoPublico(app)}${caminhoDoAviso(codigo)}`;

// =====================================================================
//  O QUE O CLIENTE VÊ
// =====================================================================

/** O aviso é para esta sessão? A equipe (o login do Gestor) vê todos: é como ela confere o que os clientes veem. */
const vale = (a: Linha, s: SessaoPortal) => s.equipe || avisoValePara(publicoDe(a), { clienteId: s.cliente.id, produtos: s.ativos.produtos });
const situacaoDe = (a: Linha) => situacaoDoAviso({ ativo: a.active, fim: a.endsAt });

/** Os avisos desta sessão, do mais novo para o mais antigo (fora da lixeira, e sem os testes). */
async function daSessao(db: Db, s: SessaoPortal): Promise<Linha[]> {
  const linhas = await db.select().from(portalNotices).where(and(isNull(portalNotices.deletedAt), eq(portalNotices.test, false))).orderBy(desc(portalNotices.startsAt), desc(portalNotices.id));
  return linhas.filter((a) => vale(a, s));
}

/** Os avisos no ar para esta sessão: a faixa do alto do portal. */
export async function vigentes(db: Db, s: SessaoPortal): Promise<{ items: AvisoDoPortal[] }> {
  const linhas = (await daSessao(db, s)).filter((a) => situacaoDe(a) === 'no_ar');
  const artigos = await artigosDe(db, linhas);
  return { items: linhas.map((a) => paraOCliente(a, artigos)) };
}

/** Quantos avisos a lista mostra (os mais recentes). */
const MAX_NA_LISTA = 100;
/** A lista dos avisos no portal (2.6.6), como a de um blog: os da empresa, os encerrados também. */
export async function todos(db: Db, s: SessaoPortal): Promise<{ items: PaginaDoAviso[] }> {
  const linhas = (await daSessao(db, s)).slice(0, MAX_NA_LISTA);
  const artigos = await artigosDe(db, linhas);
  return { items: linhas.map((a) => ({ ...paraOCliente(a, artigos), situacao: situacaoDe(a), teste: false })) };
}

/**
 * A página de um aviso (2.6.6), que é o link da mensagem. O de outra empresa, o da lixeira e o código que não existe respondem igual.
 * O teste (o "Mandar um teste") só a equipe abre.
 */
export async function pagina(db: Db, s: SessaoPortal, codigo: string): Promise<PaginaDoAviso> {
  const [a] = await db.select().from(portalNotices).where(and(eq(portalNotices.linkCode, codigo), isNull(portalNotices.deletedAt))).limit(1);
  if (!a || !(a.test ? s.equipe : vale(a, s))) throw new AppError(404, 'Este aviso saiu do ar ou não é da sua empresa.');
  return { ...paraOCliente(a, await artigosDe(db, [a])), situacao: a.test ? 'no_ar' : situacaoDe(a), teste: a.test };
}

// =====================================================================
//  A EQUIPE: LISTAR, PUBLICAR, CORRIGIR, ENCERRAR
// =====================================================================

async function paraAEquipe(app: App, linhas: Linha[]): Promise<AvisoDoPortalNaEquipe[]> {
  const db = app.db;
  const idsDe = (pega: (a: Linha) => Array<string | null>) => [...new Set(linhas.flatMap(pega).filter((x): x is string => !!x))];
  const [artigos, ps, cs, us] = await Promise.all([
    artigosDe(db, linhas),
    (async () => { const ids = idsDe((a) => a.productIds); return ids.length ? db.select({ id: products.id, nome: products.name }).from(products).where(inArray(products.id, ids)) : []; })(),
    (async () => { const ids = idsDe((a) => a.clientIds); return ids.length ? db.select({ id: clients.id, nome: clients.tradeName }).from(clients).where(inArray(clients.id, ids)) : []; })(),
    (async () => { const ids = idsDe((a) => [a.createdById]); return ids.length ? db.select({ id: users.id, nome: users.name }).from(users).where(inArray(users.id, ids)) : []; })(),
  ]);
  const nome = (lista: Array<{ id: string; nome: string }>) => new Map(lista.map((x) => [x.id, x.nome]));
  const [produtos, clientesPorId, pessoas] = [nome(ps), nome(cs), nome(us)];
  const agora = new Date();
  return linhas.map((a) => ({
    ...doAviso(a), link: linkDoCodigo(app, a.linkCode), artigo: (a.articleId && artigos.get(a.articleId)) || null,
    whatsapp: a.whatsapp ? { numero: (a.whatsapp as WhatsAppGuardado).numero, modelo: (a.whatsapp as WhatsAppGuardado).modelo.nome } : null,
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
  const [e, whatsapp] = await Promise.all([email.lerAjustes(db), faltaNoWhatsApp(db)]);
  return { email: e.falta, whatsapp };
}

/** Os avisos (fora da lixeira): os que estão no ar primeiro, do mais novo para o mais antigo; os 200 mais recentes. */
export async function listar(app: App): Promise<{ items: AvisoDoPortalNaEquipe[]; canais: Awaited<ReturnType<typeof canais>> }> {
  const linhas = await app.db.select().from(portalNotices).where(and(isNull(portalNotices.deletedAt), eq(portalNotices.test, false))).orderBy(desc(portalNotices.createdAt), desc(portalNotices.id)).limit(200);
  const items = await paraAEquipe(app, linhas);
  return { items: [...items.filter((a) => a.situacao === 'no_ar'), ...items.filter((a) => a.situacao !== 'no_ar')], canais: await canais(app.db) };
}

/**
 * O que dá para escolher no Novo aviso: os números oficiais ligados no LineChat e os modelos de cada um, lidos na hora. O que
 * impede (o WhatsApp desligado, o LineChat fora do ar) vem escrito, para a tela dizer. `escolha`: a do último aviso (ou teste).
 */
export async function opcoesDoWhatsApp(app: App): Promise<OpcoesDoWhatsAppNoAviso> {
  const db = app.db;
  const linkDeExemplo = linkDoCodigo(app, 'exemplo');
  const [ultimo] = await db.select({ whatsapp: portalNotices.whatsapp }).from(portalNotices).where(isNotNull(portalNotices.whatsapp)).orderBy(desc(portalNotices.createdAt), desc(portalNotices.id)).limit(1);
  const g = ultimo?.whatsapp as WhatsAppGuardado | undefined;
  const escolha = g ? { numero: g.numero, modeloId: g.modelo.id, variaveis: g.variaveis } : null;
  try { return { falta: null, numeros: await numerosOficiais(db, app.vault), escolha, linkDeExemplo }; } catch (e) {
    if (e instanceof AppError) return { falta: e.message, numeros: [], escolha, linkDeExemplo };
    throw e;
  }
}

async function avisoOu404(db: Db, id: string): Promise<Linha> {
  const [a] = await db.select().from(portalNotices).where(and(eq(portalNotices.id, id), isNull(portalNotices.deletedAt), eq(portalNotices.test, false))).limit(1);
  if (!a) throw new NotFound('Aviso');
  return a;
}
const umParaAEquipe = async (app: App, id: string) => (await paraAEquipe(app, [await avisoOu404(app.db, id)]))[0]!;

/** A novidade ligada tem de estar no ar (a que já estava no aviso e saiu do ar pode ficar: corrigir o texto não obriga a trocar). */
async function conferirArtigo(db: Db, id: string | null, jaEstava?: string | null) {
  if (!id || id === jaEstava) return;
  if (!(await artigosDosAvisos(db, [id])).get(id)?.noAr) throw new BadRequest('A novidade escolhida não está publicada no portal.');
}

/** O número e o modelo escolhidos, conferidos no LineChat na hora: o número é oficial, o modelo está aprovado e leva tudo de que precisa. */
async function conferirWhatsApp(app: App, w: WhatsAppDoAviso | null, link: string): Promise<WhatsAppGuardado> {
  if (!w) throw new BadRequest('Escolha o número e o modelo da mensagem do WhatsApp.');
  const n = (await numerosOficiais(app.db, app.vault)).find((x) => x.numero === w.numero);
  if (!n) throw new BadRequest(`O número ${telefoneLegivel(w.numero)} não está entre os oficiais ligados no LineChat.`);
  const modelo = n.modelos.find((m) => m.id === w.modeloId);
  if (!modelo) throw new BadRequest(`O modelo escolhido não está entre os aprovados do número ${telefoneLegivel(w.numero)}.`);
  const problema = problemaDoAvisoPeloModelo(modelo, w.variaveis, link);
  if (problema) throw new BadRequest(problema);
  return { numero: w.numero, modelo, variaveis: w.variaveis };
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
  title: d.titulo, body: d.texto, tone: d.tom, articleId: d.artigoId, audience: d.publico,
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
  await conferirArtigo(db, d.artigoId);
  if (d.mandarEmail || d.mandarWhatsapp) {
    const falta = await canais(db);
    if (d.mandarEmail && falta.email) throw new BadRequest(falta.email);
    if (d.mandarWhatsapp && falta.whatsapp) throw new BadRequest(falta.whatsapp);
  }
  const id = newId();
  const linkCode = novoCodigo();
  const whatsapp = d.mandarWhatsapp ? await conferirWhatsApp(app, d.whatsapp, linkDoCodigo(app, linkCode)) : null;
  await db.insert(portalNotices).values({ id, linkCode, ...doFormulario(d), sendEmail: d.mandarEmail, sendWhatsapp: d.mandarWhatsapp, whatsapp, createdById: quem.id, updatedById: quem.id });
  if (d.mandarEmail || d.mandarWhatsapp) emSegundoPlano(app, () => enviar(app, id));
  const aviso = await umParaAEquipe(app, id);
  const envio = d.mandarEmail && d.mandarWhatsapp ? ', com envio por e-mail e pelo WhatsApp' : d.mandarEmail ? ', com envio por e-mail' : d.mandarWhatsapp ? ', com envio pelo WhatsApp' : '';
  return { aviso, resumo: `Publicou o aviso "${aviso.titulo}" no portal (${publicoPorExtenso(aviso)})${envio}` };
}

/**
 * Manda o aviso que está sendo escrito para um WhatsApp só, antes de publicar. O link dele abre a página, para a equipe; o teste fica
 * guardado só para isso (não aparece no portal, nem na lista).
 */
export async function testar(app: App, d: TestarAviso, quem: Quem): Promise<{ resultado: ResultadoWhatsApp; link: string; resumo: string; id: string }> {
  await conferirArtigo(app.db, d.artigoId);
  const id = newId();
  const linkCode = novoCodigo();
  const link = linkDoCodigo(app, linkCode);
  const whatsapp = await conferirWhatsApp(app, d.whatsapp, link);
  await app.db.insert(portalNotices).values({ id, linkCode, title: d.titulo, body: d.texto, tone: d.tom, articleId: d.artigoId, test: true, active: false, sendWhatsapp: true, whatsapp, createdById: quem.id, updatedById: quem.id });
  const resultado = await mandarPeloWhatsApp(app, whatsapp, d.para, { link, contato: quem.name, cliente: 'Empresa de exemplo', titulo: d.titulo, texto: d.texto });
  return { resultado, link, id, resumo: `Mandou um teste do aviso "${d.titulo}" para ${telefoneLegivel(d.para)}${resultado.ok ? '' : ' (não saiu)'}` };
}

/** Corrige o aviso (o título, o texto, o tom, para quem é, até quando, o que o link abre). Não manda de novo o e-mail nem o WhatsApp. */
export async function atualizar(app: App, id: string, d: AvisoDoPortalGravar, quem: Quem): Promise<{ aviso: AvisoDoPortalNaEquipe; antes: AvisoDoPortalNaEquipe; resumo: string }> {
  const db = app.db;
  const linha = await avisoOu404(db, id);
  await conferirPublico(db, d);
  await conferirArtigo(db, d.artigoId, linha.articleId);
  const [antes] = await paraAEquipe(app, [linha]);
  await db.update(portalNotices).set({ ...doFormulario(d), updatedById: quem.id, updatedAt: new Date() }).where(eq(portalNotices.id, id));
  const aviso = await umParaAEquipe(app, id);
  return { aviso, antes: antes!, resumo: `Corrigiu o aviso "${aviso.titulo}" do portal` };
}

/** Encerra o aviso: sai do portal na hora (continua na lista da equipe, como encerrado). */
export async function encerrar(app: App, id: string, quem: Quem): Promise<{ aviso: AvisoDoPortalNaEquipe; resumo: string }> {
  await avisoOu404(app.db, id);
  await app.db.update(portalNotices).set({ active: false, updatedById: quem.id, updatedAt: new Date() }).where(eq(portalNotices.id, id));
  const aviso = await umParaAEquipe(app, id);
  return { aviso, resumo: `Encerrou o aviso "${aviso.titulo}" do portal` };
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
 * contatos deles: os da aba Contatos que estão ativos, e os logins ativos do portal que são um e-mail. `comAcesso`: os clientes que
 * têm alguém com acesso ao portal.
 */
async function contatosDoPublico(db: Db, p: Publico): Promise<{ clientes: Array<{ id: string; nome: string }>; contatos: ContatoParaAviso[]; comAcesso: Set<string> }> {
  const [base, subs] = await Promise.all([
    db.select({ id: clients.id, nome: clients.tradeName }).from(clients).where(and(eq(clients.archived, false), eq(clients.isInternal, false), isNull(clients.deletedAt))),
    db.select({ clientId: subscriptions.clientId, productId: subscriptions.productId }).from(subscriptions).where(ativaAgora()),
  ]);
  const produtosDe = new Map<string, Set<string>>();
  for (const s of subs) produtosDe.set(s.clientId, (produtosDe.get(s.clientId) ?? new Set()).add(s.productId));
  const alvo = base.filter((c) => produtosDe.has(c.id) && avisoValePara(p, { clienteId: c.id, produtos: produtosDe.get(c.id)! }));
  if (!alvo.length) return { clientes: [], contatos: [], comAcesso: new Set() };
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
    comAcesso: new Set(logins.map((l) => l.clienteId)),
  };
}

/** A conta de a quem o aviso vai, antes de publicar, com os clientes sem nenhum contato e os que não têm ninguém com acesso ao portal. */
export async function destinatarios(db: Db, p: Publico): Promise<DestinatariosDoAviso> {
  const { clientes, contatos, comAcesso } = await contatosDoPublico(db, p);
  const d = destinatariosDoAviso(contatos);
  const comContato = new Set([...d.emails, ...d.whatsapps].map((x) => x.clienteId));
  const fora = (tem: Set<string>) => clientes.filter((c) => !tem.has(c.id)).map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return { clientes: clientes.length, emails: d.emails.length, whatsapps: d.whatsapps.length, semContato: fora(comContato), semAcesso: fora(comAcesso) };
}

// =====================================================================
//  O ENVIO (em segundo plano)
// =====================================================================

const guardar = (canal: EnvioDoCanal): EnvioDoCanal => ({ ...canal, falhas: canal.falhas.slice(0, MAX_FALHAS_GUARDADAS) });

/** O aviso para uma pessoa, pelo modelo e pelo número guardados nele. */
const mandarPeloWhatsApp = (app: App, w: WhatsAppGuardado, para: string, valores: DadosDoAviso) =>
  mandarModelo(app.db, app.vault, { de: w.numero, para, modeloId: w.modelo.id, parametros: parametrosDoAviso(w.modelo, w.variaveis, valores) });

/** Faz o trabalho de cada item, com no máximo `juntos` ao mesmo tempo. */
async function deUmEmUm<T>(itens: readonly T[], juntos: number, fazer: (item: T) => Promise<void>): Promise<void> {
  const fila = [...itens];
  await Promise.all(Array.from({ length: Math.min(juntos, fila.length) }, async () => { for (let x = fila.shift(); x !== undefined; x = fila.shift()) await fazer(x); }));
}

/**
 * Manda o aviso por e-mail e pelo WhatsApp (o que estiver marcado) a cada contato do público. A falha de um destinatário entra na
 * conta e os outros seguem. O resultado fica no aviso: quantos eram, quantos foram, quem falhou e por quê.
 */
async function enviar(app: App, id: string): Promise<void> {
  const db = app.db;
  const [a] = await db.select().from(portalNotices).where(eq(portalNotices.id, id)).limit(1);
  if (!a) return;
  const { clientes, contatos } = await contatosDoPublico(db, publicoDe(a));
  const d = destinatariosDoAviso(contatos);
  const nomeDoCliente = new Map(clientes.map((c) => [c.id, c.nome]));
  const portal = (await lerAjustes(db)).titulo;
  const link = linkDoCodigo(app, a.linkCode);
  const envio: EnvioDoAviso = { email: null, whatsapp: null, comecouEm: new Date().toISOString(), terminouEm: null };
  // enquanto manda, a lista da equipe diz "enviando" e até onde foi
  const guardarNoAviso = () => db.update(portalNotices).set({ deliveries: envio }).where(eq(portalNotices.id, id));
  await guardarNoAviso();

  if (a.sendEmail) {
    const canal: EnvioDoCanal = { total: d.emails.length, enviados: 0, falhas: [] };
    const conta = await email.abrirEnvio(db, app.vault);
    if ('falta' in conta) canal.falhas = d.emails.map((e) => ({ para: e.para, erro: conta.falta }));
    else {
      const msg = emailDoAviso({ titulo: a.title, texto: a.body, tom: a.tone as TomDoAviso }, { portal, link });
      for (const e of d.emails) {
        const r = await conta.mandar({ para: e.para, assunto: msg.assunto, texto: msg.texto });
        if (r.ok) canal.enviados++; else canal.falhas.push({ para: e.para, erro: r.mensagem });
      }
      conta.fechar();
    }
    envio.email = guardar(canal);
  }

  const whatsapp = a.whatsapp as WhatsAppGuardado | null;
  if (a.sendWhatsapp && whatsapp) {
    const canal: EnvioDoCanal = { total: d.whatsapps.length, enviados: 0, falhas: [] };
    await deUmEmUm(d.whatsapps, ENVIOS_JUNTOS, async (w) => {
      const r = await mandarPeloWhatsApp(app, whatsapp, w.para, { link, contato: w.nome, cliente: nomeDoCliente.get(w.clienteId) ?? null, titulo: a.title, texto: a.body });
      if (r.ok) canal.enviados++; else canal.falhas.push({ para: w.para, erro: r.mensagem });
      if ((canal.enviados + canal.falhas.length) % GUARDAR_A_CADA === 0) { envio.whatsapp = guardar(canal); await guardarNoAviso(); }
    });
    envio.whatsapp = guardar(canal);
  }

  envio.terminouEm = new Date().toISOString();
  await guardarNoAviso();
  const falhas = (envio.email?.falhas.length ?? 0) + (envio.whatsapp?.falhas.length ?? 0);
  if (falhas) app.log.warn({ aviso: id, falhas }, 'aviso do portal: nem todos os destinatários receberam');
}
