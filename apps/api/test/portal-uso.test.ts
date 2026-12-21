/**
 * Patch 2.5 — o portal do cliente novo, a parte que não é chamado: o campo que o cliente preenche no portal, o que o portal
 * mostra (os ajustes), o "Isso resolveu?" guardado, as buscas e o relatório de Uso.
 *
 * As contas (o termo da busca, o resumo, os ajustes completos) estão testadas em `packages/shared/src/portal-novo.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { portalFeedback, portalSearches, portalViews, settings } from '@gestor/db';
import { makeApp, type App } from './helpers.js';
import { montarCenario, SUP, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
});
afterAll(async () => { await app.close(); });

describe('o campo que o cliente preenche no portal', () => {
  it('a marca grava e volta; nos tipos que o portal não mostra, não fica', async () => {
    const criado = await c.s.post(`/atendimento/paineis/${SUP}/campos`, { nome: 'Ramais e nomes', tipo: 'texto_longo', parte: 'Curadoria', noPortal: true });
    expect(criado.statusCode).toBe(201);
    expect(criado.json().noPortal).toBe(true);
    const id = criado.json().id as string;
    const noPainel = () => c.s.get('/atendimento/opcoes').then((r) => r.json().campos.find((x: any) => x.id === id));
    expect((await noPainel()).noPortal).toBe(true);
    // desmarcar é mandar o campo sem a marca
    expect((await c.s.put(`/atendimento/campos/${id}`, { nome: 'Ramais e nomes', tipo: 'texto_longo', parte: 'Curadoria' })).json().noPortal).toBe(false);
    expect((await noPainel()).noPortal).toBe(false);
    const caixinhas = await c.s.post(`/atendimento/paineis/${SUP}/campos`, { nome: 'Testes feitos', tipo: 'caixinhas', opcoes: [{ nome: 'Ligação externa' }], noPortal: true });
    expect(caixinhas.json().noPortal).toBe(false);
    // o campo criado sem a marca (o robô, a tela antiga) nasce sem ela
    expect((await c.s.post(`/atendimento/paineis/${SUP}/campos`, { nome: 'Protocolo', tipo: 'texto' })).json().noPortal).toBe(false);
  });
});

describe('o que o portal mostra', () => {
  it('o cliente vê o que os ajustes ligam (o formulário do Abrir chamado nasce desligado); a equipe, só os tutoriais', async () => {
    expect((await c.maria.get('/portal/eu')).json().mostra).toEqual({ chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: true });
    expect((await c.equipe.get('/portal/eu')).json().mostra).toEqual({ chamados: false, abrirChamado: false, implantacao: false, equipamentos: false, empresa: false });
    const ajustes = (await c.s.get('/portal-admin/ajustes')).json();
    expect(ajustes.paineisDosChamados).toEqual([SUP]);
    // quem não administra não muda
    expect((await c.operador.put('/portal-admin/ajustes', { ...ajustes, mostrar: { ...ajustes.mostrar, empresa: false } })).statusCode).toBe(403);
    const salvo = await c.s.put('/portal-admin/ajustes', { ...ajustes, mostrar: { ...ajustes.mostrar, empresa: false, chamados: false, abrirChamado: true } });
    expect(salvo.statusCode).toBe(200);
    // sem os Meus chamados, não há o formulário do Abrir chamado (nem ligado)
    expect((await c.maria.get('/portal/eu')).json().mostra).toEqual({ chamados: false, abrirChamado: false, implantacao: true, equipamentos: true, empresa: false });
    // um painel que não existe não entra
    expect((await c.s.put('/portal-admin/ajustes', { ...ajustes, paineisDosChamados: ['nao-existe'] })).statusCode).toBe(400);
    expect((await c.s.put('/portal-admin/ajustes', ajustes)).statusCode).toBe(200);
    expect((await c.maria.get('/portal/eu')).json().mostra.chamados).toBe(true);
  });

  it('os ajustes guardados antes do 2.5 (sem o "mostrar") leem como os de fábrica', async () => {
    const [antes] = await app.db.select().from(settings).where(eq(settings.id, 'portal'));
    await app.db.update(settings).set({ value: JSON.stringify({ titulo: 'Ajuda da Ingline', whatsapp: '(71) 3034-8350' }) }).where(eq(settings.id, 'portal'));
    const lido = (await c.s.get('/portal-admin/ajustes')).json();
    expect(lido).toMatchObject({ titulo: 'Ajuda da Ingline', mostrar: { chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: true }, paineisDosChamados: [SUP] });
    expect((await c.maria.get('/portal/eu')).json().mostra.implantacao).toBe(true);
    await app.db.update(settings).set({ value: antes!.value }).where(eq(settings.id, 'portal'));
  });

  it('os painéis que podem entrar nos Meus chamados: os de Gestão da equipe', async () => {
    const paineis = (await c.leitor.get('/portal-admin/paineis')).json();
    expect(paineis.map((p: any) => p.id)).toContain(SUP);
    expect(paineis.find((p: any) => p.id === SUP)).toMatchObject({ nome: 'Suporte', sigla: 'SUP', implantacao: false });
    // o painel de Vendas não é de chamados do cliente
    expect(paineis.every((p: any) => p.tipo === undefined || p.tipo === 'gestao')).toBe(true);
  });
});

describe('o "Isso resolveu?" e as buscas', () => {
  it('guarda a última resposta de cada pessoa; a da equipe não conta', async () => {
    const semResposta = (await c.maria.get(`/portal/tutoriais/${c.numeros.linepbx}`)).json();
    expect(semResposta.minhaAvaliacao).toBeNull();
    expect((await c.maria.post(`/portal/tutoriais/${c.numeros.linepbx}/avaliacao`, { resolveu: false })).statusCode).toBe(200);
    expect((await c.maria.get(`/portal/tutoriais/${c.numeros.linepbx}`)).json().minhaAvaliacao).toBe(false);
    // mudou de ideia: fica a última, na mesma linha
    expect((await c.maria.post(`/portal/tutoriais/${c.numeros.linepbx}/avaliacao`, { resolveu: true })).statusCode).toBe(200);
    expect((await c.maria.post(`/portal/tutoriais/${c.numeros.geral}-como-abrir/avaliacao`, { resolveu: false })).statusCode).toBe(200);
    const linhas = await app.db.select().from(portalFeedback);
    expect(linhas).toHaveLength(2);
    expect(linhas.find((l) => l.helped)!.clientId).toBe(c.aurora);
    // o tutorial que não existe não recebe resposta (2.6.1: o de outro produto o cliente vê, e pode responder)
    expect((await c.maria.post('/portal/tutoriais/99999/avaliacao', { resolveu: true })).statusCode).toBe(404);
    // a equipe olha o portal, mas a resposta dela não entra na conta
    expect((await c.equipe.post(`/portal/tutoriais/${c.numeros.linepbx}/avaliacao`, { resolveu: false })).statusCode).toBe(200);
    expect(await app.db.select().from(portalFeedback)).toHaveLength(2);
    expect((await c.equipe.get(`/portal/tutoriais/${c.numeros.linepbx}`)).json().minhaAvaliacao).toBeNull();
    expect((await c.maria.post(`/portal/tutoriais/${c.numeros.linepbx}/avaliacao`, {})).statusCode).toBe(400);
  });

  it('a busca enviada fica guardada uma vez; a digitada, a curta e a da equipe, não', async () => {
    const buscar = (quem: Cenario['maria'], q: string, registrar = true) => quem.get(`/portal/tutoriais?q=${encodeURIComponent(q)}${registrar ? '&registrar=1' : ''}`);
    expect((await buscar(c.maria, 'Siga-me')).json().total).toBe(0);
    // de novo logo em seguida (voltou para a página): não conta duas vezes
    await buscar(c.maria, 'siga me');
    // enquanto digita (a lista do produto), não guarda
    await buscar(c.maria, 'transferir', false);
    await buscar(c.maria, 'a');
    await buscar(c.equipe, 'gravação');
    expect((await buscar(c.joana, 'celular')).json().total).toBe(1);
    const linhas = await app.db.select().from(portalSearches);
    expect(linhas.map((l) => [l.term, l.results, l.clientId]).sort()).toEqual([['celular', 1, c.norte], ['siga me', 0, c.aurora]]);
    expect(linhas.find((l) => l.term === 'siga me')!.query).toBe('Siga-me');
  });
});

describe('o relatório de Uso', () => {
  it('quem lê os cadastros vê: os tutoriais que não resolvem e o que os clientes procuram e não acham', async () => {
    const r = await c.leitor.get('/portal-admin/uso');
    expect(r.statusCode).toBe(200);
    const uso = r.json();
    expect(uso).toMatchObject({ dias: 30, pessoasQueEntraram: 2, clientesQueEntraram: 2, chamadosPeloPortal: 0, mensagensDoCliente: 0 });
    // primeiro o que mais disse "não"
    expect(uso.tutoriais.map((t: any) => [t.numero, t.sim, t.nao])).toEqual([[c.numeros.geral, 0, 1], [c.numeros.linepbx, 1, 0]]);
    expect(uso.tutoriais[1]).toMatchObject({ titulo: 'Como transferir uma ligação', produto: 'LinePBX' });
    expect(uso.tutoriais[0].produto).toBeNull();
    expect(uso.buscas.map((b: any) => [b.termo, b.vezes, b.semResultado, b.clientes])).toEqual([['siga me', 1, 1, 1], ['celular', 1, 0, 1]]);
    expect(uso.buscas[0].exemplo).toBe('Siga-me');
    expect((await c.leitor.get('/portal-admin/uso?dias=90')).json().dias).toBe(90);
    expect((await c.leitor.get('/portal-admin/uso?dias=7')).statusCode).toBe(400);
  });

  it('quem respondeu e quem viu cada tutorial (08/12): a pessoa, a empresa, quando e quantas vezes; a equipe não conta', async () => {
    // até aqui: a Maria abriu o do LinePBX duas vezes e respondeu "sim"; respondeu "não" no Geral sem abrir; a equipe abriu um
    const uso = (await c.leitor.get('/portal-admin/uso')).json();
    expect(uso.tutoriais.map((t: any) => [t.numero, t.nao, t.sim, t.pessoas])).toEqual([[c.numeros.geral, 1, 0, 0], [c.numeros.linepbx, 0, 1, 1]]);
    // a Joana só olhou o do LineChat: entra na tabela pelo "quem viu"
    expect((await c.joana.get(`/portal/tutoriais/${c.numeros.linechat}`)).statusCode).toBe(200);
    const depois = (await c.leitor.get('/portal-admin/uso')).json();
    expect(depois.tutoriais.find((t: any) => t.numero === c.numeros.linechat)).toMatchObject({ sim: 0, nao: 0, pessoas: 1 });

    const r = await c.leitor.get(`/portal-admin/uso/tutoriais/${c.numeros.linepbx}`);
    expect(r.statusCode, r.body).toBe(200);
    const quem = r.json();
    expect(quem).toMatchObject({ numero: c.numeros.linepbx, titulo: 'Como transferir uma ligação', produto: 'LinePBX', dias: 30 });
    expect(quem.respostas).toEqual([{ nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', resolveu: true, em: expect.any(String) }]);
    expect(quem.visitas).toEqual([{ nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', vezes: 2, primeira: expect.any(String), ultima: expect.any(String) }]);
    const geral = (await c.leitor.get(`/portal-admin/uso/tutoriais/${c.numeros.geral}?dias=90`)).json();
    expect(geral).toMatchObject({ dias: 90, visitas: [], respostas: [{ nome: 'Maria Souza', resolveu: false }] });
    expect((await c.leitor.get('/portal-admin/uso/tutoriais/9999')).statusCode).toBe(404);
    expect((await c.leitor.get(`/portal-admin/uso/tutoriais/${c.numeros.geral}?dias=7`)).statusCode).toBe(400);
    expect((await c.maria.get(`/portal-admin/uso/tutoriais/${c.numeros.geral}`)).statusCode).toBe(401);
  });

  it('o que saiu do período não entra', async () => {
    await app.db.update(portalSearches).set({ createdAt: new Date(Date.now() - 40 * 86_400_000) }).where(eq(portalSearches.term, 'celular'));
    await app.db.update(portalFeedback).set({ updatedAt: new Date(Date.now() - 40 * 86_400_000) }).where(eq(portalFeedback.helped, true));
    await app.db.update(portalViews).set({ lastAt: new Date(Date.now() - 40 * 86_400_000) });
    const uso = (await c.leitor.get('/portal-admin/uso')).json();
    expect(uso.buscas.map((b: any) => b.termo)).toEqual(['siga me']);
    expect(uso.tutoriais.map((t: any) => t.numero)).toEqual([c.numeros.geral]);
    const quem = (await c.leitor.get(`/portal-admin/uso/tutoriais/${c.numeros.linepbx}`)).json();
    expect([quem.respostas, quem.visitas]).toEqual([[], []]);
    expect((await c.leitor.get(`/portal-admin/uso/tutoriais/${c.numeros.linepbx}?dias=90`)).json().visitas).toHaveLength(1);
    expect((await c.leitor.get('/portal-admin/uso?dias=90')).json().buscas).toHaveLength(2);
  });
});
