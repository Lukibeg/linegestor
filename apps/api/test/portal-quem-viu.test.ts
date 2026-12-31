/**
 * Patch 2.6.6 (decisão 0082) — quem viu cada notícia e cada aviso do portal, quem ainda não, e mandar só para quem falta. O pedido do
 * Luan (31/12): "nas noticias eu consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n
 * visualizou".
 *
 * Quem falta é só quem tem acesso ao portal ("eu quero q os que n viram sejam apenas os usuários que tem acesso ao portal e ainda n
 * visualizaram"), e a mensagem vai só para quem tem acesso (decisão 0084: "eu quero que vá apenas para quem tem o acesso ao portal por
 * enquanto"). As contas estão em `packages/shared/src/quem-viu.test.ts`. Aqui: o que conta como visita, o relatório que a tela recebe, e a
 * quem a mensagem vai. O LineChat é de mentira: nada sai do servidor.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, desc, eq } from 'drizzle-orm';
import { auditLog, clientContacts, newId, portalNoticeViews, portalNotices } from '@gestor/db';
import { AVISOS_CHAMADOS_PADRAO, EVENTOS_AVISO_PADRAO } from '@gestor/shared';
import { makeApp, type App } from './helpers.js';
import { Cliente, linechatDeMentira, montarCenario, type Cenario } from './portal-apoio.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';
import { trocarFerramentasWhatsApp } from '../src/services/atendimento/whatsapp.js';

let app: App;
let c: Cenario;
let l: ReturnType<typeof linechatDeMentira>;
const recusar = (async () => { throw new Error('os testes não saem do servidor'); }) as unknown as typeof fetch;

const PELO_WHATSAPP = { mandarWhatsapp: true, whatsapp: { numero: '(71) 3034-8350', modeloId: 'modelo-aviso', variaveis: { LINK: '{link}' } } };
/** Os três contatos com WhatsApp: a Maria (com login), o João (da mesma empresa, sem login: não recebe) e a Joana (com login, de outra). */
const [MARIA, JOAO, JOANA] = ['5571999990001', '5571999990002', '5571999990003'];
const paraQuem = () => l.enviadas.map((e) => e.corpo.to).sort();
const noticia = async (titulo = 'O LinePBX ganhou o relatório de filas') => {
  const { numero } = (await c.operador.post('/portal-admin/tutoriais', { tipo: 'noticia', titulo, texto: 'Abra **Relatórios › Filas**.', publicar: true })).json();
  return (await c.leitor.get(`/portal-admin/tutoriais/${numero}`)).json() as { id: string; numero: number; caminho: string };
};
const publicar = async (o: Record<string, unknown> = {}) => {
  const r = await c.operador.post('/portal-admin/avisos', { titulo: 'Manutenção no sábado', texto: 'Das 22h às 23h.', ...o });
  expect(r.statusCode, r.body).toBe(201);
  await esperarSegundoPlano();
  const a = r.json();
  return { id: a.id as string, codigo: (a.link as string).split('/').pop()! };
};
const naLista = async (id: string) => ((await c.leitor.get('/portal-admin/avisos')).json().items as any[]).find((a) => a.id === id);
const quemViuAviso = async (id: string) => (await c.leitor.get(`/portal-admin/avisos/${id}/quem-viu`)).json();
const mandar = async (id: string, o: Record<string, unknown> = {}) => { const r = await c.operador.post(`/portal-admin/avisos/${id}/mandar`, { ...PELO_WHATSAPP, ...o }); await esperarSegundoPlano(); return r; };

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
  await app.db.insert(clientContacts).values([
    { id: newId(), clientId: c.aurora, name: 'MARIA SOUZA', phone: MARIA }, { id: newId(), clientId: c.aurora, name: 'João Lima', phone: JOAO }, { id: newId(), clientId: c.norte, name: 'Joana Prado', phone: JOANA },
  ]);
  const ligado = await c.s.put('/atendimento/ajustes/avisos', {
    ativo: true, url: 'https://api.exemplo.com.br/chat/v1/message/send', usarChaveDoLineChat: false, chave: 'chave-falsa-do-teste', numeroCliente: '(71) 3034-8350', numeroEquipe: '71 99999-0000',
    envioCliente: 'modelo', modeloCliente: AVISOS_CHAMADOS_PADRAO.modeloCliente, template: null, eventos: EVENTOS_AVISO_PADRAO,
  });
  expect(ligado.statusCode, ligado.body).toBe(200);
});
beforeEach(() => { l = linechatDeMentira(); trocarFerramentasWhatsApp({ fetchFn: l.fetchFn }); });
afterAll(async () => {
  await esperarSegundoPlano();
  trocarFerramentasWhatsApp({ fetchFn: recusar });
  await app.close();
});

describe('quem viu uma notícia', () => {
  it('quem abriu, com a empresa e quantas vezes, e quem tem acesso e ainda não abriu; o contato sem acesso e a equipe não entram', async () => {
    const n = await noticia();
    const relatorio = async () => (await c.leitor.get(`/portal-admin/tutoriais/${n.numero}/quem-viu`)).json();
    const antes = await relatorio();
    expect(antes).toMatchObject({ titulo: 'O LinePBX ganhou o relatório de filas', viram: [], clientes: 2, semAcesso: [], avisoId: null });
    expect(antes.naoViram).toEqual([
      { nome: 'Joana Prado', login: expect.any(String), cliente: 'Distribuidora Norte', email: false, whatsapp: true }, { nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', email: true, whatsapp: true },
    ]);

    expect((await c.equipe.get(`/portal/noticias/${n.numero}`)).statusCode).toBe(200);
    await c.maria.get(`/portal/noticias/${n.numero}`);
    await c.maria.get(`/portal/noticias/${n.numero}`);
    const r = await relatorio();
    expect(r.viram).toEqual([{ nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', vezes: 2, primeira: expect.any(String), ultima: expect.any(String) }]);
    expect(r.naoViram.map((x: any) => x.nome)).toEqual(['Joana Prado']);
    expect(r.envio).toMatchObject({ todos: { emails: 1, whatsapps: 2 }, naoViram: { emails: 0, whatsapps: 1 } });
  });

  it('o aviso no ar que leva à notícia vem junto (é ele que se manda de novo); a notícia que não existe responde 404', async () => {
    const n = await noticia('A central mudou de endereço');
    const a = await publicar({ artigoId: n.id });
    const ver = async () => (await c.leitor.get(`/portal-admin/tutoriais/${n.numero}/quem-viu`)).json().avisoId;
    expect(await ver()).toBe(a.id);
    await c.operador.post(`/portal-admin/avisos/${a.id}/encerrar`);
    expect(await ver()).toBeNull();
    expect((await c.leitor.get('/portal-admin/tutoriais/99999/quem-viu')).statusCode).toBe(404);
  });
});

describe('quem viu um aviso', () => {
  it('conta quem abriu a página dele e quem fechou a faixa; a equipe, não', async () => {
    const a = await publicar();
    expect((await naLista(a.id)).viram).toEqual({ pessoas: 0, de: 2 });
    await c.equipe.get(`/portal/avisos/${a.codigo}`);
    await c.equipe.post(`/portal/avisos/${a.codigo}/visto`);
    expect((await quemViuAviso(a.id)).viram).toEqual([]);

    await c.maria.get(`/portal/avisos/${a.codigo}`);
    await c.maria.post(`/portal/avisos/${a.codigo}/visto`);
    const fechou = await c.joana.post(`/portal/avisos/${a.codigo}/visto`);
    expect(fechou.statusCode, fechou.body).toBe(204);
    const r = await quemViuAviso(a.id);
    expect(r.viram.map((v: any) => [v.nome, v.cliente, v.vezes])).toEqual([['Joana Prado', 'Distribuidora Norte', 1], ['Maria Souza', 'Clínica Aurora', 2]]);
    expect(r).toMatchObject({ titulo: 'Manutenção no sábado', naoViram: [], avisoId: a.id });
    expect((await naLista(a.id)).viram).toEqual({ pessoas: 2, de: 2 });
  });

  it('o público é o do aviso, e quem não é dele não consegue marcar', async () => {
    const a = await publicar({ publico: 'clientes', clientes: [c.norte] });
    expect((await c.maria.post(`/portal/avisos/${a.codigo}/visto`)).statusCode).toBe(404);
    expect((await new Cliente(app).post(`/portal/avisos/${a.codigo}/visto`)).statusCode).toBe(401);
    expect(await quemViuAviso(a.id)).toMatchObject({ clientes: 1, naoViram: [{ cliente: 'Distribuidora Norte', nome: 'Joana Prado' }] });
    expect(await app.db.select().from(portalNoticeViews).where(eq(portalNoticeViews.noticeId, a.id))).toEqual([]);
  });

  it('no aviso que leva a uma notícia, vale quem abriu a notícia, venha de onde vier; fechar a faixa não é ler a notícia', async () => {
    const n = await noticia('Novo horário do suporte');
    const a = await publicar({ artigoId: n.id });
    await c.joana.post(`/portal/avisos/${a.codigo}/visto`);
    await c.maria.get(`/portal/noticias/${n.numero}`);
    expect((await quemViuAviso(a.id)).viram.map((v: any) => v.nome)).toEqual(['Maria Souza']);
    expect((await naLista(a.id)).viram).toEqual({ pessoas: 1, de: 2 });
    // abrir o link da mensagem conta uma vez só, mesmo passando pela página do aviso
    await c.joana.get(`/portal/avisos/${a.codigo}`);
    await c.joana.get(`/portal/noticias/${n.numero}`);
    expect((await quemViuAviso(a.id)).viram.map((v: any) => [v.nome, v.vezes])).toEqual([['Joana Prado', 1], ['Maria Souza', 1]]);
  });
});

describe('mandar de novo', () => {
  it('só para quem tem acesso e ainda não viu, com o mesmo link; a lista guarda os dois envios', async () => {
    const a = await publicar(PELO_WHATSAPP);
    // o João é contato, mas não tem acesso ao portal: não recebe
    expect(paraQuem()).toEqual([MARIA, JOANA]);
    await c.maria.get(`/portal/avisos/${a.codigo}`);
    l.enviadas = [];

    const r = await mandar(a.id);
    expect(r.statusCode, r.body).toBe(200);
    expect(paraQuem()).toEqual([JOANA]);
    expect(l.enviadas[0]!.corpo.body.parameters.LINK).toBe(`http://localhost:5173/portal/aviso/${a.codigo}`);
    const na = await naLista(a.id);
    expect(na.envio).toMatchObject({ soQuemNaoViu: true, por: 'Marina Costa', email: null, whatsapp: { total: 1, enviados: 1, falhas: [] }, terminouEm: expect.any(String) });
    expect(na.enviosAnteriores).toMatchObject([{ whatsapp: { total: 2, enviados: 2 } }]);
    // no portal nada muda: o aviso é o mesmo
    expect((await c.joana.get('/portal/avisos')).json().items.filter((x: any) => x.id === a.id)).toHaveLength(1);
    const [reg] = await app.db.select({ resumo: auditLog.summary }).from(auditLog).where(and(eq(auditLog.entityId, a.id), eq(auditLog.action, 'update'))).orderBy(desc(auditLog.createdAt)).limit(1);
    expect(reg!.resumo).toBe('Mandou de novo o aviso "Manutenção no sábado" pelo WhatsApp, só para quem ainda não viu (1 mensagem)');
  });

  it('dá para mandar de novo para todos os que têm acesso, também a quem já viu', async () => {
    const a = await publicar();
    await c.maria.get(`/portal/avisos/${a.codigo}`);
    expect((await mandar(a.id, { soQuemNaoViu: false })).statusCode).toBe(200);
    expect(paraQuem()).toEqual([MARIA, JOANA]);
    expect((await naLista(a.id)).envio).toMatchObject({ soQuemNaoViu: false, whatsapp: { total: 2, enviados: 2 } });
  });

  it('sem ninguém faltando, com o aviso encerrado, sem escolher por onde ou com um envio saindo, nada é mandado', async () => {
    const a = await publicar({ publico: 'clientes', clientes: [c.norte] });
    await c.joana.get(`/portal/avisos/${a.codigo}`);
    const recusa = async (o: Record<string, unknown>, mensagem: string) => { const r = await mandar(a.id, o); expect([r.statusCode, r.json().details?.[0]?.message ?? r.json().error]).toEqual([400, mensagem]); };
    await recusa({}, 'Todo mundo com acesso ao portal já viu: não há para quem mandar.');
    await recusa({ mandarWhatsapp: false }, 'Marque por onde mandar: o WhatsApp, o e-mail ou os dois.');
    await app.db.update(portalNotices).set({ deliveries: { email: null, whatsapp: null, comecouEm: new Date().toISOString(), terminouEm: null } }).where(eq(portalNotices.id, a.id));
    await recusa({ soQuemNaoViu: false }, 'Este aviso ainda está sendo enviado: espere terminar.');
    await app.db.update(portalNotices).set({ deliveries: null }).where(eq(portalNotices.id, a.id));
    await c.operador.post(`/portal-admin/avisos/${a.id}/encerrar`);
    await recusa({ soQuemNaoViu: false }, 'Este aviso já saiu do ar: publique outro para mandar.');
    expect((await c.leitor.post(`/portal-admin/avisos/${a.id}/mandar`, PELO_WHATSAPP)).statusCode).toBe(403);
    expect(l.enviadas).toEqual([]);
  });
});

describe('publicar um aviso com uma notícia, só para quem ainda não a viu', () => {
  it('a tela sabe quantos faltam; a mensagem vai só para quem tem acesso e não abriu, e o aviso aparece no portal para todos', async () => {
    const n = await noticia('Gravações por WhatsApp');
    const conta = async (o: Record<string, unknown> = {}) => (await c.leitor.post('/portal-admin/avisos/destinatarios', { publico: 'todos', artigoId: n.id, ...o })).json();
    expect(await conta()).toMatchObject({ whatsapps: 2, jaViram: 0, naoViram: { emails: 1, whatsapps: 2 } });
    await c.maria.get(`/portal/noticias/${n.numero}`);
    expect(await conta()).toMatchObject({ whatsapps: 2, jaViram: 1, naoViram: { emails: 0, whatsapps: 1 } });
    expect(await conta({ artigoId: null })).toMatchObject({ jaViram: 0, naoViram: null });

    const a = await publicar({ ...PELO_WHATSAPP, artigoId: n.id, soQuemNaoViu: true });
    expect(paraQuem()).toEqual([JOANA]);
    expect((await naLista(a.id)).envio).toMatchObject({ soQuemNaoViu: true, whatsapp: { total: 1, enviados: 1 } });
    expect((await c.maria.get('/portal/avisos')).json().items.map((x: any) => x.id)).toContain(a.id);
  });

  it('com a notícia que ninguém abriu ainda, vai para todos os que têm acesso', async () => {
    const n = await noticia('Ninguém abriu ainda');
    await publicar({ ...PELO_WHATSAPP, artigoId: n.id, soQuemNaoViu: true });
    expect(paraQuem()).toEqual([MARIA, JOANA]);
  });

  it('sem uma notícia não há quem já tenha visto: vai para todos; com todos já tendo visto, não publica à toa', async () => {
    await publicar({ ...PELO_WHATSAPP, soQuemNaoViu: true });
    expect(paraQuem()).toEqual([MARIA, JOANA]);
    l.enviadas = [];
    const n = await noticia('Só para a Norte');
    await c.joana.get(`/portal/noticias/${n.numero}`);
    const r = await c.operador.post('/portal-admin/avisos', { titulo: 'Só para a Norte', ...PELO_WHATSAPP, artigoId: n.id, soQuemNaoViu: true, publico: 'clientes', clientes: [c.norte] });
    expect([r.statusCode, r.json().error]).toEqual([400, 'Todo mundo com acesso ao portal já viu: não há para quem mandar.']);
    expect(l.enviadas).toEqual([]);
  });
});
