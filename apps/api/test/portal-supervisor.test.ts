/**
 * Patch 2.6.6 (decisão 0084) — o supervisor no portal do cliente. O Luan, 31/12: "tbm quero q vc crie um lógina que na criação eu defino se ele
 * vai ser um supervisor ou n pq vai ter coisas que eu quero que apenas o supervisor receba" e, sobre os avisos, "eu quero que vá apenas para
 * quem tem o acesso ao portal por enquanto".
 *
 * As contas estão em `packages/shared/src/quem-viu.test.ts` e `portal-novo.test.ts`. Aqui: marcar no acesso, e o que é só para supervisores não
 * chegar a mais ninguém — nem na mensagem, nem no portal, nem pelo link, nem pelos arquivos. O LineChat é de mentira: nada sai do servidor.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AVISOS_CHAMADOS_PADRAO, EVENTOS_AVISO_PADRAO } from '@gestor/shared';
import { makeApp, type App } from './helpers.js';
import { Cliente, linechatDeMentira, montarCenario, type Cenario } from './portal-apoio.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';
import { trocarFerramentasWhatsApp } from '../src/services/atendimento/whatsapp.js';

let app: App;
let c: Cenario;
let l: ReturnType<typeof linechatDeMentira>;
/** A Recepção da Clínica Aurora: a mesma empresa da Maria, e não é supervisora. */
let recepcao: Cliente;
const recusar = (async () => { throw new Error('os testes não saem do servidor'); }) as unknown as typeof fetch;
const [MARIA, RECEPCAO, JOANA] = ['5571999990001', '5571999990002', '5571999990003'];
const PELO_WHATSAPP = { mandarWhatsapp: true, whatsapp: { numero: '(71) 3034-8350', modeloId: 'modelo-aviso', variaveis: { LINK: '{link}' } } };

const acesso = async (login: string) => ((await c.leitor.get('/portal-admin/acessos')).json() as any[]).find((a) => a.login === login);
const corrigir = (a: { id: string; nome: string; login: string }, o: Record<string, unknown>) => c.operador.put(`/portal-admin/acessos/${a.id}`, { nome: a.nome, login: a.login, ...o });
const publicar = async (o: Record<string, unknown> = {}) => { const r = await c.operador.post('/portal-admin/avisos', { titulo: 'Treinamento dos supervisores', texto: 'Na terça, às 10h.', soSupervisores: true, ...o }); await esperarSegundoPlano(); return r; };
const codigoDe = (link: string) => link.split('/').pop()!;
const naFaixa = async (quem: Cliente) => ((await quem.get('/portal/avisos')).json().items as any[]).map((a) => a.id);
const naLista = async (quem: Cliente) => ((await quem.get('/portal/avisos/todos')).json().items as any[]).map((a) => a.id);
const quemViu = async (id: string) => (await c.leitor.get(`/portal-admin/avisos/${id}/quem-viu`)).json();
const paraQuem = () => l.enviadas.map((e) => e.corpo.to).sort();
const auditoria = async (n = 5) => ((await c.s.get(`/admin/audit?pageSize=${n}`)).json().items as any[]).map((a) => a.summary as string);

beforeAll(async () => {
  process.env.PORTAL_DIR = await mkdtemp(join(tmpdir(), 'portal-supervisor-'));
  app = await makeApp();
  c = await montarCenario(app);
  const contato = (nome: string, whatsapp: string, cliente = c.aurora) => c.operador.post(`/clients/${cliente}/contatos`, { nome, whatsapp });
  await contato('Maria Souza', MARIA); await contato('Joana Prado', JOANA, c.norte); await contato('João Lima', '71999990009');
  const r = await c.operador.post(`/portal-admin/clientes/${c.aurora}/acessos`, { nome: 'Recepção', login: 'recepcao.aurora', senha: 'mabeto38', contato: { whatsapp: RECEPCAO } });
  expect(r.statusCode, r.body).toBe(201);
  recepcao = new Cliente(app); await recepcao.entrar('recepcao.aurora', 'mabeto38');
  await c.s.put('/atendimento/ajustes/avisos', {
    ativo: true, url: 'https://api.exemplo.com.br/chat/v1/message/send', usarChaveDoLineChat: false, chave: 'chave-falsa-do-teste', numeroCliente: '(71) 3034-8350', numeroEquipe: '71 99999-0000',
    envioCliente: 'modelo', modeloCliente: AVISOS_CHAMADOS_PADRAO.modeloCliente, template: null, eventos: EVENTOS_AVISO_PADRAO,
  });
});
beforeEach(() => { l = linechatDeMentira(); trocarFerramentasWhatsApp({ fetchFn: l.fetchFn }); });
afterAll(async () => { await esperarSegundoPlano(); trocarFerramentasWhatsApp({ fetchFn: recusar }); await app.close(); });

describe('marcar quem é supervisor', () => {
  it('ao dar o acesso, e no Corrigir; quem não diz nada não muda nada', async () => {
    const r = await c.operador.post(`/portal-admin/clientes/${c.norte}/acessos`, { nome: 'Carla Menezes', login: 'carla', senha: 'mabeto38', supervisor: true });
    expect(r.statusCode, r.body).toBe(201);
    expect(await acesso('carla')).toMatchObject({ supervisor: true });
    expect((await auditoria(1))[0]).toBe('Deu acesso ao portal a Carla Menezes (login carla), de Distribuidora Norte, como supervisor');
    expect(await acesso('recepcao.aurora')).toMatchObject({ supervisor: false });

    const maria = await acesso('maria@aurora.com.br');
    expect(maria.supervisor).toBe(false);
    expect((await c.leitor.put(`/portal-admin/acessos/${maria.id}`, { nome: maria.nome, login: maria.login, supervisor: true })).statusCode).toBe(403);
    expect((await corrigir(maria, { supervisor: true })).statusCode).toBe(200);
    expect((await auditoria(1))[0]).toBe('Corrigiu o acesso de Maria Souza ao portal: agora é supervisor');
    expect((await corrigir(maria, {})).statusCode).toBe(200);
    expect(await acesso('maria@aurora.com.br')).toMatchObject({ supervisor: true });
    expect((await auditoria(1))[0]).toBe('Corrigiu o acesso de Maria Souza ao portal');
    // a Carla deixa de ser: a Norte fica sem supervisor
    await corrigir(await acesso('carla'), { supervisor: false });
    expect((await auditoria(1))[0]).toBe('Corrigiu o acesso de Carla Menezes ao portal: não é mais supervisor');
    expect(await acesso('carla')).toMatchObject({ supervisor: false });
  });
});

describe('o aviso só para supervisores', () => {
  it('a mensagem vai só para eles, e no portal só eles veem: na faixa, na lista e pelo link', async () => {
    const r = await publicar(PELO_WHATSAPP);
    expect(r.statusCode, r.body).toBe(201);
    const { id, link } = r.json();
    expect(r.json()).toMatchObject({ soSupervisores: true, viram: { pessoas: 0, de: 1 } });
    expect(paraQuem()).toEqual([MARIA]);
    expect((await auditoria(1))[0]).toBe('Publicou o aviso "Treinamento dos supervisores" no portal (todos os clientes, só supervisores), com envio pelo WhatsApp');

    expect([await naFaixa(c.maria), await naLista(c.maria)]).toEqual([[id], [id]]);
    for (const quem of [recepcao, c.joana]) {
      expect([await naFaixa(quem), await naLista(quem)]).toEqual([[], []]);
      const pagina = await quem.get(`/portal/avisos/${codigoDe(link)}`);
      expect([pagina.statusCode, pagina.json().error]).toEqual([404, 'Este aviso saiu do ar ou não é para o seu acesso.']);
      expect((await quem.post(`/portal/avisos/${codigoDe(link)}/visto`)).statusCode).toBe(404);
    }
    // a equipe, com o login do Gestão, vê, e a marca diz para quem é
    expect((await c.equipe.get('/portal/avisos')).json().items).toMatchObject([{ id, soSupervisores: true }]);
    expect((await c.maria.get(`/portal/avisos/${codigoDe(link)}`)).json()).toMatchObject({ soSupervisores: true });

    const rel = await quemViu(id);
    expect(rel).toMatchObject({ soSupervisores: true, viram: [{ nome: 'Maria Souza' }], naoViram: [], semAcesso: ['Distribuidora Norte'], envio: { todos: { whatsapps: 1 } } });
    const denovo = await c.operador.post(`/portal-admin/avisos/${id}/mandar`, PELO_WHATSAPP);
    expect([denovo.statusCode, denovo.json().error]).toEqual([400, 'Todos os supervisores já viram: não há para quem mandar.']);
    await c.operador.post(`/portal-admin/avisos/${id}/encerrar`);
  });

  it('a conta de antes de publicar é só dos supervisores, e diz qual cliente não tem um', async () => {
    const conta = async (o: Record<string, unknown> = {}) => (await c.leitor.post('/portal-admin/avisos/destinatarios', { publico: 'todos', ...o })).json();
    expect(await conta({ soSupervisores: true })).toEqual({
      clientes: 2, emails: 1, whatsapps: 1, pessoas: [{ nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', email: true, whatsapp: true }], semAcesso: ['Distribuidora Norte'], jaViram: 0, naoViram: null,
    });
    expect((await conta()).pessoas.map((x: any) => x.nome)).toEqual(['Carla Menezes', 'Joana Prado', 'Maria Souza', 'Recepção']);
  });

  it('sem nenhum supervisor no público, não publica: ninguém receberia', async () => {
    const antes = ((await c.leitor.get('/portal-admin/avisos')).json().items as any[]).length;
    const r = await publicar({ ...PELO_WHATSAPP, publico: 'clientes', clientes: [c.norte] });
    expect([r.statusCode, r.json().error]).toEqual([400, 'Nenhum cliente deste público tem um supervisor ainda: não há para quem mandar.']);
    expect((await c.leitor.get('/portal-admin/avisos')).json().items).toHaveLength(antes);
    expect(l.enviadas).toEqual([]);
  });

  it('corrigir muda na hora quem vê, e sem dizer nada fica como estava; tirar o supervisor de uma pessoa também vale na hora', async () => {
    const { id } = (await publicar({ soSupervisores: false })).json();
    expect(await naFaixa(recepcao)).toEqual([id]);
    const gravar = (o: Record<string, unknown>) => c.operador.put(`/portal-admin/avisos/${id}`, { titulo: 'Treinamento dos supervisores', texto: null, ...o });
    await gravar({ soSupervisores: true });
    expect([await naFaixa(recepcao), await naFaixa(c.maria)]).toEqual([[], [id]]);
    await gravar({ titulo: 'Outro título' });
    expect([await naFaixa(recepcao), await naFaixa(c.maria)]).toEqual([[], [id]]);
    const maria = await acesso('maria@aurora.com.br');
    await corrigir(maria, { supervisor: false });
    expect(await naFaixa(c.maria)).toEqual([]);
    await corrigir(maria, { supervisor: true });
    expect(await naFaixa(c.maria)).toEqual([id]);
    await c.operador.post(`/portal-admin/avisos/${id}/encerrar`);
  });
});

describe('a notícia só para supervisores', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const subir = async () => {
    const limite = 'limite-do-teste';
    const corpo = Buffer.concat([Buffer.from(`--${limite}\r\nContent-Disposition: form-data; name="arquivo"; filename="tela.png"\r\nContent-Type: image/png\r\n\r\n`), PNG, Buffer.from(`\r\n--${limite}--\r\n`)]);
    const r = await app.inject({ method: 'POST', url: '/api/portal-admin/arquivos?tipo=imagem', payload: corpo, headers: { cookie: c.operador.cookie, 'content-type': `multipart/form-data; boundary=${limite}` } });
    expect(r.statusCode, r.body).toBe(201);
    return r.json().id as string;
  };
  const gravar = (o: Record<string, unknown> = {}) => ({ tipo: 'noticia', titulo: 'O painel novo dos supervisores', texto: 'Abra **Supervisão**.', publicar: true, soSupervisores: true, ...o });
  const noticia = async (o: Record<string, unknown> = {}) => (await c.operador.get(`/portal-admin/tutoriais/${(await c.operador.post('/portal-admin/tutoriais', gravar(o))).json().numero}`)).json();
  const noInicio = async (quem: Cliente) => ((await quem.get('/portal/inicio')).json().noticias as any[]).map((n) => n.numero);
  const noFeed = async (quem: Cliente) => ((await quem.get('/portal/noticias')).json().items as any[]).map((n) => n.numero);

  it('para os outros ela não existe: nem no Início, nem nas Notícias, nem pelo link, nem os arquivos dela', async () => {
    const print = await subir();
    const n = await noticia({ texto: `Abra **Supervisão**.\n[print:${print}]` });
    expect(n).toMatchObject({ soSupervisores: true });
    for (const quem of [c.maria, c.equipe]) {
      expect([await noInicio(quem), await noFeed(quem)]).toEqual([[n.numero], [n.numero]]);
      expect((await quem.get(`/portal/noticias/${n.numero}`)).json()).toMatchObject({ numero: n.numero, soSupervisores: true });
      expect((await quem.get(`/portal/arquivos/${print}`)).statusCode).toBe(200);
    }
    for (const quem of [recepcao, c.joana]) {
      expect([await noInicio(quem), await noFeed(quem)]).toEqual([[], []]);
      expect((await quem.get(`/portal/noticias/${n.numero}`)).statusCode).toBe(404);
      expect((await quem.get(`/portal/arquivos/${print}`)).statusCode).toBe(404);
    }
    expect(((await c.leitor.get('/portal-admin/tutoriais?tipo=noticia')).json().items as any[]).find((x) => x.numero === n.numero)).toMatchObject({ soSupervisores: true });
    const rel = (await c.leitor.get(`/portal-admin/tutoriais/${n.numero}/quem-viu`)).json();
    expect(rel).toMatchObject({ soSupervisores: true, viram: [{ nome: 'Maria Souza' }], naoViram: [], semAcesso: ['Distribuidora Norte'] });
    await c.operador.del(`/portal-admin/tutoriais/${n.numero}`);
  });

  it('salvar sem dizer nada deixa como estava; no tutorial não vale: todo mundo vê', async () => {
    const n = await noticia();
    expect((await auditoria(1))[0]).toBe(`Publicou a notícia ${n.numero} "O painel novo dos supervisores", só para supervisores`);
    const salvar = (o: Record<string, unknown>) => c.operador.put(`/portal-admin/tutoriais/${n.numero}`, o);
    const { soSupervisores: _s, ...semDizer } = gravar({ titulo: 'Com outro título', versao: n.versao });
    expect((await salvar(semDizer)).statusCode).toBe(200);
    const agora = (await c.operador.get(`/portal-admin/tutoriais/${n.numero}`)).json();
    expect(agora).toMatchObject({ titulo: 'Com outro título', soSupervisores: true });
    expect((await auditoria(1))[0]).toBe(`Editou a notícia ${n.numero} "Com outro título"`);
    expect(await noFeed(recepcao)).toEqual([]);
    await salvar(gravar({ soSupervisores: false, versao: agora.versao }));
    expect(await noFeed(recepcao)).toEqual([n.numero]);
    expect((await auditoria(1))[0]).toBe(`Editou a notícia ${n.numero} "O painel novo dos supervisores": agora é para todo mundo`);
    await salvar(gravar({ versao: agora.versao + 1 }));
    expect(await noFeed(recepcao)).toEqual([]);
    expect((await auditoria(1))[0]).toBe(`Editou a notícia ${n.numero} "O painel novo dos supervisores": agora é só para supervisores`);
    await c.operador.del(`/portal-admin/tutoriais/${n.numero}`);

    const t = (await c.operador.post('/portal-admin/tutoriais', gravar({ tipo: 'tutorial', titulo: 'Como ouvir uma ligação' }))).json();
    expect((await recepcao.get(`/portal/tutoriais/${t.numero}`)).statusCode).toBe(200);
  });

  it('o aviso que leva a ela também é só deles; e a que virou só deles depois some do aviso que já era de todos', async () => {
    const n = await noticia();
    const paraTodos = await publicar({ artigoId: n.id, soSupervisores: false });
    expect([paraTodos.statusCode, paraTodos.json().error]).toEqual([400, 'Esta notícia é só para supervisores: o aviso também tem de ser só para eles.']);
    const so = (await publicar({ artigoId: n.id })).json();
    expect((await c.maria.get(`/portal/avisos/${codigoDe(so.link)}`)).json()).toMatchObject({ artigo: { titulo: n.titulo } });
    expect((await c.leitor.get(`/portal-admin/tutoriais/${n.numero}/quem-viu`)).json().avisoId).toBe(so.id);

    const geral = await noticia({ titulo: 'Novo horário do suporte', soSupervisores: false });
    const aviso = (await publicar({ titulo: 'Novo horário', artigoId: geral.id, soSupervisores: false })).json();
    expect((await recepcao.get(`/portal/avisos/${codigoDe(aviso.link)}`)).json()).toMatchObject({ artigo: { titulo: 'Novo horário do suporte' } });
    await c.operador.put(`/portal-admin/tutoriais/${geral.numero}`, gravar({ titulo: 'Novo horário do suporte', versao: geral.versao }));
    // quem não pode abrir a notícia vê só o aviso, e fechar a faixa volta a contar
    expect((await recepcao.get(`/portal/avisos/${codigoDe(aviso.link)}`)).json()).toMatchObject({ titulo: 'Novo horário', artigo: null });
    expect((await c.maria.get(`/portal/avisos/${codigoDe(aviso.link)}`)).json()).toMatchObject({ artigo: { titulo: 'Novo horário do suporte' } });
  });
});

describe('o aviso de alguns que leva a uma notícia de todos', () => {
  it('conta só as pessoas do público dele que abriram a notícia', async () => {
    const { numero } = (await c.operador.post('/portal-admin/tutoriais', { tipo: 'noticia', titulo: 'A central mudou', texto: 'Texto.', publicar: true })).json();
    const { id } = (await c.leitor.get(`/portal-admin/tutoriais/${numero}`)).json();
    for (const quem of [c.maria, recepcao, c.joana]) await quem.get(`/portal/noticias/${numero}`);
    const nomes = async (o: Record<string, unknown>) => { const a = (await publicar({ artigoId: id, ...o })).json(); const r = await quemViu(a.id); expect(a.viram.pessoas).toBe(r.viram.length); return r.viram.map((v: any) => v.nome).sort(); };
    expect(await nomes({ soSupervisores: false })).toEqual(['Joana Prado', 'Maria Souza', 'Recepção']);
    expect(await nomes({ soSupervisores: false, publico: 'clientes', clientes: [c.norte] })).toEqual(['Joana Prado']);
    expect(await nomes({ soSupervisores: true })).toEqual(['Maria Souza']);
  });
});
