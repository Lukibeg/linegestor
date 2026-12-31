/**
 * Patch 2.5 — os avisos do portal do cliente (a faixa no alto do portal) e o envio deles por e-mail e pelo WhatsApp (o
 * pedido do Luan: "tem que ter a opção de, além desses avisos, enviar notificação por e-mail e por WhatsApp também").
 *
 * As contas (para quem o aviso vale, a quem vai, a mensagem) estão em `packages/shared/src/portal-novo.test.ts`. Aqui: quem
 * publica, o que cada cliente vê, o e-mail de envio (a senha no cofre, nunca de volta) e o envio de verdade — com o
 * transporte de e-mail e o fetch do WhatsApp trocados (nada sai do servidor nos testes). Desde o 2.6.6, o WhatsApp sai pelo
 * número e pelo modelo escolhidos no aviso, com o link dele: o resto disso está em `portal-avisos-link.test.ts`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { clientContacts, clients, newId, portalNotices, portalUsers, secrets, settings, subscriptions } from '@gestor/db';
import { AVISOS_CHAMADOS_PADRAO, EVENTOS_AVISO_PADRAO } from '@gestor/shared';
import { makeApp, type App } from './helpers.js';
import { linechatDeMentira, montarCenario, type Cenario, type Cliente } from './portal-apoio.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';
import { trocarFerramentasWhatsApp } from '../src/services/atendimento/whatsapp.js';
import { trocarFerramentasDoEmail } from '../src/services/email.js';

let app: App;
let c: Cenario;
let arquivada = '';

const SENHA_DO_SMTP = `senha-falsa-do-smtp-${Math.random()}`;
const CHAVE_DO_WHATSAPP = `chave-falsa-${Math.random()}`;
/** o que "saiu": os e-mails e as mensagens do WhatsApp (nada sai de verdade: o LineChat é de mentira) */
const emails: Array<{ from: string; to: string; subject: string; text: string }> = [];
const conexoes: Array<{ host: string; port: number; secure: boolean; requireTLS: boolean; auth?: { user: string; pass: string } }> = [];
const linechat = linechatDeMentira();
const whatsapps = linechat.enviadas;
const PELO_WHATSAPP = { mandarWhatsapp: true, whatsapp: { numero: '(71) 3034-8350', modeloId: 'modelo-aviso', variaveis: { LINK: '{link}' } } };
let emailQueFalha: string | null = null;
const recusar = (async () => { throw new Error('os testes não saem do servidor'); }) as unknown as typeof fetch;

const aviso = (o: Record<string, unknown> = {}) => ({ titulo: 'Manutenção no sábado', texto: 'Das 22h às 23h o LinePBX fica fora do ar.', tom: 'manutencao', ...o });
const vistos = async (quem: Cliente) => ((await quem.get('/portal/avisos')).json().items as Array<{ id: string; titulo: string }>).map((a) => a.titulo);
const daEquipe = async () => (await c.leitor.get('/portal-admin/avisos')).json() as { items: any[]; canais: { email: string | null; whatsapp: string | null } };
const smtp = (o: Record<string, unknown> = {}) => ({
  ativo: true, servidor: 'smtp.exemplo.com.br', porta: 587, seguranca: 'starttls', usuario: 'avisos@exemplo.com.br', remetenteNome: 'Ingline', remetenteEmail: 'avisos@exemplo.com.br', ...o,
});

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
  await app.db.insert(clientContacts).values([
    // o e-mail da Maria é também o login dela no portal: recebe uma vez só
    { id: newId(), clientId: c.aurora, name: 'Maria Souza', phone: '5571999990000', email: 'Maria@Aurora.com.br' },
    { id: newId(), clientId: c.aurora, name: 'Financeiro da Aurora', email: 'financeiro@aurora.com.br' },
    // contato sem acesso ao portal: não recebe (2.6.6, decisão 0084)
    { id: newId(), clientId: c.aurora, name: 'João Lima', phone: '5571955550000', email: 'joao@aurora.com.br' },
    { id: newId(), clientId: c.aurora, name: 'Saiu da empresa', phone: '5571977770000', email: 'saiu@aurora.com.br', active: false },
    { id: newId(), clientId: c.norte, name: 'Joana Prado', phone: '(71) 98888-7777' },
  ]);
  await c.operador.post(`/portal-admin/clientes/${c.aurora}/acessos`, { nome: 'Financeiro da Aurora', login: 'financeiro.aurora', senha: 'Aurora2026!' });
  // um cliente que saiu da base (arquivado, e sem produto ativo): o aviso não chega nele
  arquivada = (await c.s.post('/clients', { tradeName: 'Farmácia Central', legalName: 'Central LTDA', cnpj: '33.444.555/0001-81' })).json().id;
  await app.db.insert(subscriptions).values({ id: newId(), clientId: arquivada, productId: c.ids.linepbx, activatedAt: new Date('2023-01-01') });
  await app.db.insert(clientContacts).values({ id: newId(), clientId: arquivada, name: 'Pedro Alves', phone: '5571966660000', email: 'pedro@central.com.br' });
  await app.db.insert(portalUsers).values({ id: newId(), clientId: arquivada, name: 'Pedro Alves', login: 'pedro.central', passwordHash: 'de-mentira' });
  await app.db.update(clients).set({ archived: true }).where(eq(clients.id, arquivada));

  trocarFerramentasDoEmail({
    criarTransporte: (o) => {
      conexoes.push(o);
      return {
        sendMail: async (m) => {
          if (m.to === emailQueFalha) throw Object.assign(new Error('550 Mailbox unavailable'), { code: 'EENVELOPE' });
          emails.push({ from: String(m.from), to: String(m.to), subject: String(m.subject), text: String(m.text) });
        },
        close: () => {},
      };
    },
  });
  trocarFerramentasWhatsApp({ fetchFn: linechat.fetchFn });
});
afterAll(async () => {
  await esperarSegundoPlano();
  trocarFerramentasWhatsApp({ fetchFn: recusar });
  await app.close();
});

describe('o e-mail de envio', () => {
  it('só quem administra configura; a senha vai para o cofre e nunca volta', async () => {
    expect((await c.leitor.get('/portal-admin/email')).json()).toMatchObject({ ativo: false, temSenha: false, servidor: '' });
    expect((await c.leitor.get('/portal-admin/email')).json().falta).toMatch(/desligado/);
    expect((await c.operador.put('/portal-admin/email', smtp({ senha: SENHA_DO_SMTP }))).statusCode).toBe(403);
    expect((await c.s.put('/portal-admin/email', smtp({ servidor: '' }))).statusCode).toBe(400);
    // com usuário e sem senha, ainda falta a senha
    const semSenha = await c.s.put('/portal-admin/email', smtp());
    expect(semSenha.statusCode, semSenha.body).toBe(200);
    expect(semSenha.json()).toMatchObject({ ativo: true, temSenha: false });
    expect(semSenha.json().falta).toMatch(/senha/);

    const r = await c.s.put('/portal-admin/email', smtp({ senha: SENHA_DO_SMTP }));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ ativo: true, servidor: 'smtp.exemplo.com.br', porta: 587, temSenha: true, falta: null });
    expect(r.body).not.toContain(SENHA_DO_SMTP);
    expect(r.json()).not.toHaveProperty('senha');
    const [linha] = await app.db.select().from(settings).where(eq(settings.id, 'email'));
    expect(linha!.value).not.toContain(SENHA_DO_SMTP);
    const [cofre] = await app.db.select().from(secrets).where(eq(secrets.id, linha!.secretId!));
    expect(cofre!.ciphertext).not.toContain(SENHA_DO_SMTP);
    // salvar de novo sem a senha mantém a guardada
    expect((await c.s.put('/portal-admin/email', smtp({ remetenteNome: 'Suporte Ingline' }))).json()).toMatchObject({ temSenha: true, remetenteNome: 'Suporte Ingline' });
    const auditoria = (await c.s.get('/admin/audit?pageSize=50')).body;
    expect(auditoria).not.toContain(SENHA_DO_SMTP);
    expect(auditoria).toContain('Mudou o e-mail de envio dos avisos do portal');
  });

  it('o teste manda um e-mail de verdade pela conta configurada e guarda o resultado', async () => {
    expect((await c.operador.post('/portal-admin/email/testar', { para: 'luan@exemplo.com.br' })).statusCode).toBe(403);
    expect((await c.s.post('/portal-admin/email/testar', { para: 'nao-e-email' })).statusCode).toBe(400);
    const r = await c.s.post('/portal-admin/email/testar', { para: 'luan@exemplo.com.br' });
    expect(r.json()).toMatchObject({ ok: true });
    expect(conexoes.at(-1)).toEqual({ host: 'smtp.exemplo.com.br', port: 587, secure: false, requireTLS: true, auth: { user: 'avisos@exemplo.com.br', pass: SENHA_DO_SMTP } });
    expect(emails.at(-1)).toMatchObject({ to: 'luan@exemplo.com.br', from: '"Suporte Ingline" <avisos@exemplo.com.br>' });
    expect(emails.at(-1)!.subject).toMatch(/Teste/);
    expect((await c.leitor.get('/portal-admin/email')).json().ultimoTeste).toMatchObject({ ok: true });
    // o servidor que recusa: a tela mostra o motivo em português, e o resultado fica guardado
    emailQueFalha = 'luan@exemplo.com.br';
    const falhou = (await c.s.post('/portal-admin/email/testar', { para: 'luan@exemplo.com.br' })).json();
    expect(falhou.ok).toBe(false);
    expect(falhou.mensagem).toMatch(/recusou o destinatário/);
    emailQueFalha = null;
    // SSL na 465: a conexão já nasce cifrada
    await c.s.put('/portal-admin/email', smtp({ porta: 465, seguranca: 'ssl', remetenteNome: 'Suporte Ingline' }));
    await c.s.post('/portal-admin/email/testar', { para: 'luan@exemplo.com.br' });
    expect(conexoes.at(-1)).toMatchObject({ port: 465, secure: true, requireTLS: false });
    await c.s.put('/portal-admin/email', smtp({ remetenteNome: 'Suporte Ingline' }));
  });
});

describe('os avisos no portal', () => {
  it('quem escreve no portal publica; cada cliente vê os que valem para ele', async () => {
    expect((await c.leitor.post('/portal-admin/avisos', aviso())).statusCode).toBe(403);
    expect((await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'a' }))).statusCode).toBe(400);
    expect((await c.operador.post('/portal-admin/avisos', aviso({ publico: 'produtos', produtos: ['nao-existe'] }))).statusCode).toBe(400);
    expect((await c.operador.post('/portal-admin/avisos', aviso({ publico: 'clientes', clientes: ['nao-existe'] }))).statusCode).toBe(400);
    const todos = await c.operador.post('/portal-admin/avisos', aviso());
    expect(todos.statusCode, todos.body).toBe(201);
    expect(todos.json()).toMatchObject({ titulo: 'Manutenção no sábado', tom: 'manutencao', publico: 'todos', situacao: 'no_ar', envio: null, criadoPor: 'Marina Costa', fim: null });
    await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'LineChat instável', tom: 'atencao', publico: 'produtos', produtos: [c.ids.linechat] }));
    await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Sua visita técnica é amanhã', tom: 'info', publico: 'clientes', clientes: [c.aurora] }));
    await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Já passou', fim: new Date(Date.now() - 60_000).toISOString() }));
    expect((await vistos(c.maria)).sort()).toEqual(['Manutenção no sábado', 'Sua visita técnica é amanhã']);
    expect((await vistos(c.joana)).sort()).toEqual(['LineChat instável', 'Manutenção no sábado']);
    // a equipe, olhando o portal, vê todos os que estão no ar
    expect(await vistos(c.equipe)).toHaveLength(3);
    const visto = (await c.maria.get('/portal/avisos')).json().items[0];
    expect(Object.keys(visto).sort()).toEqual(['artigo', 'caminho', 'desde', 'fim', 'id', 'soSupervisores', 'texto', 'titulo', 'tom']);
    // a lista da equipe: os no ar primeiro, com para quem é
    const lista = (await daEquipe()).items;
    expect(lista.map((a: any) => [a.titulo, a.situacao])).toEqual([
      ['Sua visita técnica é amanhã', 'no_ar'], ['LineChat instável', 'no_ar'], ['Manutenção no sábado', 'no_ar'], ['Já passou', 'encerrado'],
    ]);
    expect(lista[0].clientes).toEqual([{ id: c.aurora, nome: 'Clínica Aurora' }]);
    expect(lista[1].produtos).toEqual([{ id: c.ids.linechat, nome: 'LineChat' }]);
  });

  it('corrigir, encerrar e mandar para a lixeira (nada se apaga de verdade)', async () => {
    const lista = (await daEquipe()).items;
    const visita = lista.find((a: any) => a.titulo === 'Sua visita técnica é amanhã');
    const instavel = lista.find((a: any) => a.titulo === 'LineChat instável');
    expect((await c.leitor.put(`/portal-admin/avisos/${visita.id}`, aviso())).statusCode).toBe(403);
    const corrigido = await c.operador.put(`/portal-admin/avisos/${visita.id}`, aviso({ titulo: 'Sua visita técnica é na quinta', tom: 'info', publico: 'clientes', clientes: [c.aurora] }));
    expect(corrigido.statusCode, corrigido.body).toBe(200);
    expect(await vistos(c.maria)).toContain('Sua visita técnica é na quinta');
    expect((await c.operador.post(`/portal-admin/avisos/${instavel.id}/encerrar`)).json()).toMatchObject({ situacao: 'encerrado' });
    expect(await vistos(c.joana)).toEqual(['Manutenção no sábado']);
    expect((await c.operador.del(`/portal-admin/avisos/${visita.id}`)).statusCode).toBe(200);
    expect(await vistos(c.maria)).toEqual(['Manutenção no sábado']);
    expect((await daEquipe()).items.map((a: any) => a.titulo)).not.toContain('Sua visita técnica é na quinta');
    const [linha] = await app.db.select().from(portalNotices).where(eq(portalNotices.id, visita.id));
    expect(linha!.deletedAt).toBeTruthy();
    expect((await c.operador.put('/portal-admin/avisos/nao-existe', aviso())).statusCode).toBe(404);
    const auditoria = (await c.s.get('/admin/audit?pageSize=80')).json().items.map((a: any) => a.summary) as string[];
    expect(auditoria).toEqual(expect.arrayContaining([
      'Publicou o aviso "Manutenção no sábado" no portal (todos os clientes)',
      'Publicou o aviso "LineChat instável" no portal (quem tem LineChat)',
      'Corrigiu o aviso "Sua visita técnica é na quinta" do portal', 'Encerrou o aviso "LineChat instável" do portal',
      'Mandou o aviso "Sua visita técnica é na quinta" do portal para a lixeira',
    ]));
  });
});

describe('o aviso por e-mail e pelo WhatsApp', () => {
  const ligarWhatsApp = () => c.s.put('/atendimento/ajustes/avisos', {
    ativo: true, url: 'https://api.exemplo.com.br/chat/v1/message/send', usarChaveDoLineChat: false, chave: CHAVE_DO_WHATSAPP,
    numeroCliente: '(71) 3034-8350', numeroEquipe: '71 99999-0000', envioCliente: 'modelo', modeloCliente: AVISOS_CHAMADOS_PADRAO.modeloCliente, template: null, eventos: EVENTOS_AVISO_PADRAO,
  });

  it('antes de publicar, a conta de a quem vai: as pessoas dos clientes da base com acesso ao portal, sem repetir', async () => {
    const conta = (o: Record<string, unknown>) => c.operador.post('/portal-admin/avisos/destinatarios', o).then((r) => r.json());
    const financeiro = { nome: 'Financeiro da Aurora', login: 'financeiro.aurora', cliente: 'Clínica Aurora', email: true, whatsapp: false };
    const joana = { nome: 'Joana Prado', login: 'joana.prado', cliente: 'Distribuidora Norte', email: false, whatsapp: true };
    // a Maria (contato e login com o mesmo e-mail) conta uma vez; o João é contato e não tem acesso: não recebe
    const maria = { nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', email: true, whatsapp: true };
    const semNovidade = { semAcesso: [], jaViram: 0, naoViram: null };
    expect(await conta({ publico: 'todos' })).toEqual({ clientes: 2, emails: 2, whatsapps: 2, pessoas: [financeiro, joana, maria], ...semNovidade });
    expect(await conta({ publico: 'produtos', produtos: [c.ids.linechat] })).toEqual({ clientes: 1, emails: 0, whatsapps: 1, pessoas: [joana], ...semNovidade });
    expect(await conta({ publico: 'clientes', clientes: [c.aurora, arquivada] })).toEqual({ clientes: 1, emails: 2, whatsapps: 1, pessoas: [financeiro, maria], ...semNovidade });
    // o cliente que não tem ninguém com acesso ao portal aparece pelo nome: fica de fora
    const semNada = (await c.s.post('/clients', { tradeName: 'Padaria Sol', legalName: 'Sol LTDA', cnpj: '44.555.666/0001-81' })).json().id;
    await app.db.insert(subscriptions).values({ id: newId(), clientId: semNada, productId: c.ids.linechat, activatedAt: new Date('2025-01-01') });
    expect(await conta({ publico: 'produtos', produtos: [c.ids.linechat] })).toEqual({ clientes: 2, emails: 0, whatsapps: 1, pessoas: [joana], ...semNovidade, semAcesso: ['Padaria Sol'] });
    // o acesso sem senha (o convite do 1.8 que não foi usado) não entra no portal: não conta
    await app.db.insert(portalUsers).values({ id: newId(), clientId: semNada, name: 'Rosa Lima', login: 'rosa@sol.com.br' });
    expect(await conta({ publico: 'produtos', produtos: [c.ids.linechat] })).toMatchObject({ emails: 0, pessoas: [joana], semAcesso: ['Padaria Sol'] });
    // o acesso bloqueado não conta, e sem ninguém para receber o aviso não é publicado
    await app.db.update(portalUsers).set({ active: false }).where(eq(portalUsers.id, c.joanaId));
    expect(await conta({ publico: 'produtos', produtos: [c.ids.linechat] })).toMatchObject({ pessoas: [], semAcesso: ['Distribuidora Norte', 'Padaria Sol'] });
    const r = await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Não sai', publico: 'produtos', produtos: [c.ids.linechat], mandarEmail: true }));
    expect([r.statusCode, r.json().error]).toEqual([400, 'Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.']);
    await app.db.update(portalUsers).set({ active: true }).where(eq(portalUsers.id, c.joanaId));
    expect((await c.leitor.post('/portal-admin/avisos/destinatarios', { publico: 'todos' })).statusCode).toBe(200);
  });

  it('sem o canal pronto, o aviso não é publicado pela metade', async () => {
    const semWhats = await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Não sai', ...PELO_WHATSAPP }));
    expect(semWhats.statusCode).toBe(400);
    expect(semWhats.json().error).toMatch(/O WhatsApp está desligado/);
    await c.s.put('/portal-admin/email', smtp({ ativo: false }));
    const semEmail = await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Não sai', mandarEmail: true }));
    expect(semEmail.statusCode).toBe(400);
    expect(semEmail.json().error).toMatch(/e-mail de envio está desligado/);
    expect((await daEquipe()).items.some((a: any) => a.titulo === 'Não sai')).toBe(false);
    expect((await daEquipe()).canais.email).toMatch(/desligado/);
    await c.s.put('/portal-admin/email', smtp({ remetenteNome: 'Suporte Ingline' }));
    expect((await ligarWhatsApp()).statusCode).toBe(200);
    expect((await daEquipe()).canais).toEqual({ email: null, whatsapp: null });
  });

  it('publicar com e-mail e WhatsApp manda a cada pessoa com acesso ao portal, uma vez, e guarda como foi', async () => {
    emails.length = 0; whatsapps.length = 0;
    emailQueFalha = 'financeiro@aurora.com.br';
    const r = await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Operadora X instável', texto: 'As ligações de fora podem falhar.\nJá estamos em contato.', tom: 'atencao', mandarEmail: true, ...PELO_WHATSAPP }));
    expect(r.statusCode, r.body).toBe(201);
    const { link } = r.json();
    expect(r.json()).toMatchObject({ mandarEmail: true, mandarWhatsapp: true });
    await esperarSegundoPlano();
    // o e-mail: da conta configurada, com o assunto do tom, o texto e o link da página do aviso no portal (o mesmo do WhatsApp)
    expect(emails.map((e) => e.to)).toEqual(['maria@aurora.com.br']);
    expect(emails[0]).toMatchObject({ from: '"Suporte Ingline" <avisos@exemplo.com.br>', subject: 'Atenção: Operadora X instável' });
    expect(emails[0]!.text).toBe(`Operadora X instável\n\nAs ligações de fora podem falhar.\nJá estamos em contato.\n\nVeja no portal: ${link}\n\nCentral de ajuda Ingline`);
    // o WhatsApp: pelo número oficial e pelo modelo escolhidos no aviso, com o link
    expect(whatsapps.map((w) => w.corpo.to).sort()).toEqual(['5571988887777', '5571999990000']);
    expect(whatsapps[0]!.corpo).toMatchObject({ from: '557130348350', body: { templateId: 'modelo-aviso', parameters: { LINK: link } } });
    // o contato sem acesso ao portal, o inativo e o cliente fora da base não receberam nada
    expect(JSON.stringify([emails, whatsapps])).not.toMatch(/joao@aurora|5571955550000|saiu@aurora|5571977770000|pedro@central|5571966660000/);
    // a falha de um não derruba os outros, e fica na conta
    const guardado = (await daEquipe()).items.find((a: any) => a.titulo === 'Operadora X instável');
    expect(guardado.envio.email).toEqual({ total: 2, enviados: 1, falhas: [{ para: 'financeiro@aurora.com.br', erro: 'O servidor de e-mail recusou o destinatário.' }] });
    expect(guardado.envio.whatsapp).toEqual({ total: 2, enviados: 2, falhas: [] });
    expect(guardado.envio.terminouEm).toBeTruthy();
    emailQueFalha = null;
    const auditoria = (await c.s.get('/admin/audit?pageSize=30')).json().items.map((a: any) => a.summary) as string[];
    expect(auditoria).toContain('Publicou o aviso "Operadora X instável" no portal (todos os clientes), com envio por e-mail e pelo WhatsApp');
  });

  it('corrigir o aviso não manda de novo; só o WhatsApp manda só o WhatsApp', async () => {
    emails.length = 0; whatsapps.length = 0;
    const guardado = (await daEquipe()).items.find((a: any) => a.titulo === 'Operadora X instável');
    await c.operador.put(`/portal-admin/avisos/${guardado.id}`, aviso({ titulo: 'Operadora X normalizada', tom: 'resolvido', mandarEmail: true, ...PELO_WHATSAPP }));
    await esperarSegundoPlano();
    expect([emails.length, whatsapps.length]).toEqual([0, 0]);
    const depois = (await daEquipe()).items.find((a: any) => a.id === guardado.id);
    expect(depois).toMatchObject({ titulo: 'Operadora X normalizada', tom: 'resolvido' });
    expect(depois.envio.whatsapp.enviados).toBe(2);
    await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Só para o LineChat', publico: 'produtos', produtos: [c.ids.linechat], ...PELO_WHATSAPP }));
    await esperarSegundoPlano();
    expect(emails).toHaveLength(0);
    expect(whatsapps.map((w) => w.corpo.to)).toEqual(['5571988887777']);
    const so = (await daEquipe()).items.find((a: any) => a.titulo === 'Só para o LineChat');
    expect(so.envio).toMatchObject({ email: null, whatsapp: { total: 1, enviados: 1 } });
  });
});
