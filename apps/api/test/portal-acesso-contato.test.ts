/**
 * Patch 2.6.6 (decisão 0083) — o acesso ao portal leva o WhatsApp e o e-mail da pessoa. O Luan, 31/12: "no caso como vamos fazer essa questão
 * dos avisos, todos os acesso na hora de cadastrar vamos ter que colocar o o email e o whatsapp".
 *
 * O acesso é ligado a um contato do cliente, e os dois dados moram lá. A regra (ligar, criar, completar) está em
 * `packages/shared/src/acesso-contato.test.ts`; aqui, o que fica gravado, o que a lista mostra e a quem a mensagem vai.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { clientContacts, portalUsers } from '@gestor/db';
import { makeApp, type App } from './helpers.js';
import { montarCenario, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;
beforeAll(async () => { app = await makeApp(); c = await montarCenario(app); });
afterAll(async () => { await app.close(); });

const [FONE_CARLA, FONE_BIA, FONE_NOVO] = ['5571999990101', '5571999990102', '5571999990103'];
const contatos = async (cliente = c.aurora) => (await c.leitor.get(`/clients/${cliente}/contatos`)).json() as Array<{ id: string; nome: string; whatsapp: string | null; email: string | null; cargo: string | null; ativo: boolean }>;
const contato = async (nome: string) => (await contatos()).find((x) => x.nome === nome);
const acessos = async (cliente = c.aurora) => (await c.leitor.get(`/portal-admin/clientes/${cliente}/acessos`)).json().acessos as any[];
const acesso = async (login: string) => (await acessos()).find((a) => a.login === login);
const dar = (login: string, nome: string, contato?: Record<string, unknown>, cliente = c.aurora) => c.operador.post(`/portal-admin/clientes/${cliente}/acessos`, { nome, login, senha: 'mabeto38', contato });
const criarContato = async (nome: string, o: Record<string, unknown> = {}, cliente = c.aurora) => { const r = await c.operador.post(`/clients/${cliente}/contatos`, { nome, ...o }); expect(r.statusCode, r.body).toBe(201); return r.json().id as string; };
const auditoria = async (n: number) => ((await c.s.get(`/admin/audit?pageSize=${n}`)).json().items as any[]).map((a) => a.summary as string);

describe('dar acesso com o WhatsApp e o e-mail', () => {
  it('a pessoa dos Contatos: o acesso fica ligado a ela, e a lista mostra o que está lá', async () => {
    const carla = await criarContato('Carla Menezes', { whatsapp: FONE_CARLA, email: 'carla@aurora.com.br' });
    const antes = (await contatos()).length;
    const r = await dar('carla', 'Carla Menezes', { id: carla, whatsapp: '(71) 99999-0101', email: 'carla@aurora.com.br' });
    expect(r.statusCode, r.body).toBe(201);
    expect(await acesso('carla')).toMatchObject({ contato: { id: carla, nome: 'Carla Menezes' }, whatsapp: FONE_CARLA, email: 'carla@aurora.com.br' });
    expect(await contatos()).toHaveLength(antes);
    // nada mudou no contato: a auditoria só fala do acesso
    expect((await auditoria(1))[0]).toBe('Deu acesso ao portal a Carla Menezes (login carla), de Clínica Aurora');
    const [u] = await app.db.select().from(portalUsers).where(eq(portalUsers.login, 'carla'));
    expect(u!.contactId).toBe(carla);
  });

  it('a pessoa nova, escrita à mão: entra nos Contatos do cliente, e a auditoria diz os dois', async () => {
    const r = await dar('bia.torres', 'Bia Torres', { whatsapp: '71 99999-0102', email: 'Bia@Aurora.com.br' });
    expect(r.statusCode, r.body).toBe(201);
    const bia = (await contato('Bia Torres'))!;
    expect(bia).toMatchObject({ whatsapp: FONE_BIA, email: 'bia@aurora.com.br', cargo: null, ativo: true });
    expect(await acesso('bia.torres')).toMatchObject({ contato: { id: bia.id }, whatsapp: FONE_BIA, email: 'bia@aurora.com.br' });
    expect((await auditoria(2)).sort()).toEqual(['Deu acesso ao portal a Bia Torres (login bia.torres), de Clínica Aurora', 'Incluiu o contato Bia Torres em Clínica Aurora']);
  });

  it('o WhatsApp de quem já está nos Contatos: liga nela e completa o e-mail, sem repetir o contato', async () => {
    const id = await criarContato('Duda', { whatsapp: '71999990104', cargo: null });
    const r = await dar('duda.alves', 'Eduarda Alves', { whatsapp: '71999990104', email: 'duda@aurora.com.br' });
    expect(r.statusCode, r.body).toBe(201);
    expect((await contatos()).filter((x) => x.whatsapp === '5571999990104')).toEqual([expect.objectContaining({ id, nome: 'Duda', email: 'duda@aurora.com.br' })]);
    expect(await acesso('duda.alves')).toMatchObject({ nome: 'Eduarda Alves', contato: { id, nome: 'Duda' }, email: 'duda@aurora.com.br' });
    expect(await auditoria(2)).toContain('Alterou o contato Duda de Clínica Aurora: E-mail');
  });

  it('sem WhatsApp e sem e-mail (a recepção), o acesso sai do mesmo jeito, e a lista diz que não tem', async () => {
    expect((await dar('recepcao.aurora', 'Recepção', { id: null, whatsapp: '', email: '' })).statusCode).toBe(201);
    expect((await dar('portaria', 'Portaria')).statusCode).toBe(201);
    for (const login of ['recepcao.aurora', 'portaria']) expect(await acesso(login)).toMatchObject({ contato: null, whatsapp: null, email: null });
    expect(await contato('Recepção')).toBeUndefined();
  });

  it('o que não confere não cria nada: nem o acesso, nem o contato', async () => {
    const outra = await criarContato('Contato da Norte', { whatsapp: '71999990105' }, c.norte);
    const quantos = (await contatos()).length;
    const recusa = async (login: string, x: Record<string, unknown>) => { const r = await dar(login, 'Fulana Teste', x); expect(await acesso(login)).toBeUndefined(); return [r.statusCode, r.json().error]; };
    expect(await recusa('fulana1', { id: outra, whatsapp: '71999990105' })).toEqual([409, 'Esse contato não está mais na lista do cliente. Escolha de novo.']);
    expect(await recusa('fulana2', { whatsapp: FONE_CARLA, email: 'fulana@aurora.com.br' })).toEqual([409, 'O contato Carla Menezes já tem esse WhatsApp, com outro e-mail (carla@aurora.com.br). Escolha esse contato na lista ou confira o número.']);
    expect((await recusa('fulana3', { whatsapp: '123' }))[0]).toBe(400);
    // o login de outra pessoa: o contato novo também não entra
    expect((await dar('carla', 'Fulana Teste', { whatsapp: FONE_NOVO })).statusCode).toBe(409);
    expect(await contatos()).toHaveLength(quantos);
  });
});

describe('um lugar só: a aba Contatos', () => {
  it('trocar o WhatsApp nos Contatos muda o do acesso; desativar o contato tira', async () => {
    const carla = (await contato('Carla Menezes'))!;
    const gravar = (o: Record<string, unknown>) => c.operador.put(`/clients/${c.aurora}/contatos/${carla.id}`, { nome: 'Carla M. Dias', whatsapp: FONE_NOVO, email: null, ...o });
    expect((await gravar({})).statusCode).toBe(200);
    // o nome mudou também: a ligação não depende dele
    expect(await acesso('carla')).toMatchObject({ nome: 'Carla Menezes', contato: { id: carla.id, nome: 'Carla M. Dias' }, whatsapp: FONE_NOVO, email: null });
    await gravar({ ativo: false });
    expect(await acesso('carla')).toMatchObject({ contato: null, whatsapp: null });
    await gravar({ ativo: true });
    expect(await acesso('carla')).toMatchObject({ whatsapp: FONE_NOVO });
  });

  it('corrigir o acesso: troca o número no contato; sem falar do contato, ele fica como está', async () => {
    const { id } = await acesso('carla');
    const corrigir = (o: Record<string, unknown>) => c.operador.put(`/portal-admin/acessos/${id}`, { nome: 'Carla Menezes', login: 'carla', ...o });
    expect((await corrigir({ login: 'carla.menezes' })).statusCode).toBe(200);
    expect(await acesso('carla.menezes')).toMatchObject({ whatsapp: FONE_NOVO });
    const carla = (await contato('Carla M. Dias'))!;
    expect((await corrigir({ contato: { id: carla.id, whatsapp: FONE_CARLA, email: 'carla@aurora.com.br' } })).statusCode).toBe(200);
    expect(await contato('Carla M. Dias')).toMatchObject({ id: carla.id, whatsapp: FONE_CARLA, email: 'carla@aurora.com.br', cargo: carla.cargo });
    expect((await auditoria(2)).sort()).toEqual(['Alterou o contato Carla M. Dias de Clínica Aurora: WhatsApp, E-mail', 'Corrigiu o acesso de Carla Menezes ao portal']);
    // o número de outra pessoa: nada muda
    expect((await corrigir({ login: 'outro', contato: { id: carla.id, whatsapp: FONE_BIA } })).json().error).toBe('O contato Bia Torres já tem esse WhatsApp neste cliente.');
    expect(await acesso('carla')).toMatchObject({ whatsapp: FONE_CARLA });
    expect(await acesso('outro')).toBeUndefined();
  });

  it('completar um acesso de antes: escreve o WhatsApp no Corrigir, e a pessoa entra nos Contatos; tirar a pessoa desliga', async () => {
    const { id } = await acesso('portaria');
    const corrigir = (contato: Record<string, unknown>) => c.operador.put(`/portal-admin/acessos/${id}`, { nome: 'Portaria', login: 'portaria', contato });
    expect((await corrigir({ whatsapp: '71 99999-0106' })).statusCode).toBe(200);
    const novo = (await contato('Portaria'))!;
    expect(await acesso('portaria')).toMatchObject({ contato: { id: novo.id }, whatsapp: '5571999990106' });
    // some a ligação, e não o contato
    await app.db.update(clientContacts).set({ name: 'Seu Zé da portaria' }).where(eq(clientContacts.id, novo.id));
    expect((await corrigir({ id: null, whatsapp: null, email: null })).statusCode).toBe(200);
    expect(await acesso('portaria')).toMatchObject({ contato: null, whatsapp: null });
    expect(await contato('Seu Zé da portaria')).toMatchObject({ whatsapp: '5571999990106' });
  });

  it('o acesso de antes, sem ligação, continua achando o contato pelo nome, e a lista de todos mostra também', async () => {
    await criarContato('Joana Prado', { whatsapp: '71999990107' }, c.norte);
    expect((await acessos(c.norte)).find((a) => a.login === 'joana.prado')).toMatchObject({ contato: { nome: 'Joana Prado' }, whatsapp: '5571999990107', email: null });
    const todos = (await c.leitor.get('/portal-admin/acessos')).json() as any[];
    expect(todos.find((a) => a.login === 'joana.prado')).toMatchObject({ whatsapp: '5571999990107' });
    expect(todos.find((a) => a.login === 'maria@aurora.com.br')).toMatchObject({ contato: null, whatsapp: null, email: 'maria@aurora.com.br' });
  });
});

describe('a mensagem do aviso vai para o contato ligado', () => {
  it('mesmo com o nome do acesso diferente do nome do contato', async () => {
    const { id } = await acesso('recepcao.aurora');
    const antes = (await c.operador.post('/portal-admin/avisos', { titulo: 'Manutenção no sábado', texto: 'Das 22h às 23h.' })).json();
    const falta = async () => ((await c.leitor.get(`/portal-admin/avisos/${antes.id}/quem-viu`)).json().naoViram as any[]).find((x) => x.login === 'recepcao.aurora');
    expect(await falta()).toMatchObject({ whatsapp: false });
    const duda = (await contato('Duda'))!;
    await c.operador.put(`/portal-admin/acessos/${id}`, { nome: 'Recepção', login: 'recepcao.aurora', contato: { id: duda.id, whatsapp: duda.whatsapp, email: duda.email } });
    expect(await falta()).toMatchObject({ whatsapp: true, email: true });
  });
});
