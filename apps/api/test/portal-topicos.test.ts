/**
 * Patch 2.6 — os tópicos dos tutoriais do portal. O Luan, em 10/12: "quero que fique separado por produto, que é o que já tem
 * hoje […] e dentro dos produtos tem os tópicos". Uma lista por produto (o Geral também), na ordem da equipe; o tópico só
 * organiza (quem vê continua sendo o produto e o módulo); tirar manda para a lixeira, e os tutoriais vão para "Outros".
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId, portalArticles } from '@gestor/db';
import { makeApp, type App } from './helpers.js';
import { montarCenario, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;
const t = { equipamento: '', web: '', campanhas: '', chatEquipamento: '' };

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
});
afterAll(async () => { await app.close(); });

const resumo = (lista: any[]) => lista.map((x) => [x.produtoId === c.ids.linepbx ? 'LinePBX' : x.produtoId === c.ids.linechat ? 'LineChat' : x.produtoId, x.nome, x.ordem]);
const cartaoDaEquipe = async (numero: number) => (await c.leitor.get(`/portal-admin/tutoriais/${numero}`)).json();
const daMaria = async (numero: number) => ((await c.maria.get(`/portal/tutoriais?produto=${c.ids.linepbx}`)).json().items as any[]).find((x) => x.numero === numero);

describe('a equipe cria, lista e ordena os tópicos', () => {
  it('um por produto (o Geral também), na ordem em que foram criados; a leitora lê, mas não cria', async () => {
    const criar = (produtoId: string | null, nome: string) => c.operador.post('/portal-admin/topicos', { produtoId, nome });
    const e = await criar(c.ids.linepbx, 'Equipamento');
    expect(e.statusCode, e.body).toBe(201);
    expect(e.json()).toMatchObject({ produtoId: c.ids.linepbx, nome: 'Equipamento', ordem: 0, tutoriais: 0 });
    t.equipamento = e.json().id;
    t.web = (await criar(c.ids.linepbx, 'LinePBX Web')).json().id;
    t.campanhas = (await criar(null, '  Campanhas ')).json().id;
    expect(resumo((await c.leitor.get('/portal-admin/topicos')).json())).toEqual([['LinePBX', 'Equipamento', 0], ['LinePBX', 'LinePBX Web', 1], [null, 'Campanhas', 0]]);
    expect((await c.leitor.post('/portal-admin/topicos', { produtoId: null, nome: 'Outro' })).statusCode).toBe(403);
  });

  it('mudar a ordem: a lista inteira do produto; uma lista diferente é recusada', async () => {
    const r = await c.operador.put('/portal-admin/topicos/ordem', { produtoId: c.ids.linepbx, ids: [t.web, t.equipamento] });
    expect(r.statusCode, r.body).toBe(200);
    expect(resumo(r.json())).toEqual([['LinePBX', 'LinePBX Web', 0], ['LinePBX', 'Equipamento', 1]]);
    const errado = await c.operador.put('/portal-admin/topicos/ordem', { produtoId: c.ids.linepbx, ids: [t.web] });
    expect(errado.statusCode).toBe(400);
    expect(errado.json().error).toBe('A lista de tópicos mudou enquanto você arrumava. Abra de novo.');
    await c.operador.put('/portal-admin/topicos/ordem', { produtoId: c.ids.linepbx, ids: [t.equipamento, t.web] });
  });

  it('o nome não repete no mesmo produto (nem mudando a maiúscula ou o acento); em outro produto, pode', async () => {
    const igual = await c.operador.post('/portal-admin/topicos', { produtoId: c.ids.linepbx, nome: 'equipamento' });
    expect(igual.statusCode).toBe(409);
    expect(igual.json().error).toBe('Já existe o tópico “Equipamento” no LinePBX.');
    const geral = await c.operador.post('/portal-admin/topicos', { produtoId: null, nome: 'CAMPANHAS' });
    expect(geral.json().error).toBe('Já existe o tópico “Campanhas” nos tutoriais gerais.');
    const noChat = await c.operador.post('/portal-admin/topicos', { produtoId: c.ids.linechat, nome: 'Equipamento' });
    expect(noChat.statusCode).toBe(201);
    t.chatEquipamento = noChat.json().id;
    const renomear = await c.operador.put(`/portal-admin/topicos/${t.web}`, { nome: 'EQUIPAMENTO' });
    expect(renomear.statusCode).toBe(409);
    expect((await c.leitor.get('/portal-admin/topicos')).json().find((x: any) => x.id === t.web).nome).toBe('LinePBX Web');
    const certo = await c.operador.put(`/portal-admin/topicos/${t.web}`, { nome: 'LinePBX Web (Omniboard)' });
    expect(certo.statusCode, certo.body).toBe(200);
    expect(certo.json().nome).toBe('LinePBX Web (Omniboard)');
  });
});

describe('o tutorial com o tópico', () => {
  const salvar = (numero: number, o: Record<string, unknown>) => c.operador.put(`/portal-admin/tutoriais/${numero}`, {
    titulo: 'Como transferir uma ligação', texto: '1. Aperte TRANSF.\n2. Digite o ramal.', produtoId: c.ids.linepbx, publicar: true, ...o,
  });

  it('vai no cartão da equipe e no do cliente; o tópico de outro produto é recusado', async () => {
    const r = await salvar(c.numeros.linepbx, { topicoId: t.equipamento });
    expect(r.statusCode, r.body).toBe(200);
    expect((await cartaoDaEquipe(c.numeros.linepbx)).topico).toMatchObject({ id: t.equipamento, nome: 'Equipamento', ordem: 0 });
    expect((await daMaria(c.numeros.linepbx)).topico).toMatchObject({ nome: 'Equipamento', ordem: 0 });
    expect((await c.leitor.get('/portal-admin/topicos')).json().find((x: any) => x.id === t.equipamento).tutoriais).toBe(1);
    const errado = await salvar(c.numeros.linepbx, { topicoId: t.chatEquipamento });
    expect(errado.statusCode).toBe(400);
    expect(errado.json().error).toBe('O tópico escolhido não é deste produto.');
  });

  it('sem o campo, fica; nulo tira; a busca acha pelo nome do tópico', async () => {
    await salvar(c.numeros.linepbx, {});
    expect((await cartaoDaEquipe(c.numeros.linepbx)).topico?.id).toBe(t.equipamento);
    const busca = (await c.maria.get('/portal/tutoriais?q=equipamento')).json().items.map((x: any) => x.numero);
    expect(busca).toContain(c.numeros.linepbx);
    await salvar(c.numeros.linepbx, { topicoId: null });
    expect((await cartaoDaEquipe(c.numeros.linepbx)).topico).toBeNull();
    await salvar(c.numeros.linepbx, { topicoId: t.equipamento });
  });

  it('a notícia não tem tópico (o que vier é ignorado)', async () => {
    const r = await c.operador.post('/portal-admin/tutoriais', { tipo: 'noticia', titulo: 'Novidade do LinePBX', texto: 'Texto.', produtoId: c.ids.linepbx, topicoId: t.equipamento, publicar: true });
    expect(r.statusCode, r.body).toBe(201);
    expect((await c.leitor.get(`/portal-admin/tutoriais/${r.json().numero}`)).json().topico).toBeNull();
  });
});

describe('tirar e restaurar o tópico', () => {
  it('na lixeira, os tutoriais dele vão para Outros; restaurar traz de volta', async () => {
    expect((await c.operador.del(`/portal-admin/topicos/${t.equipamento}`)).statusCode).toBe(200);
    expect((await cartaoDaEquipe(c.numeros.linepbx)).topico).toBeNull();
    expect((await daMaria(c.numeros.linepbx)).topico).toBeNull();
    expect((await c.leitor.get('/portal-admin/topicos')).json().map((x: any) => x.id)).not.toContain(t.equipamento);
    const lixo = (await c.s.get('/admin/trash')).json();
    expect(lixo.find((x: any) => x.type === 'portalTopic' && x.id === t.equipamento)?.label).toBe('Tópico "Equipamento" (LinePBX)');
    const r = await c.s.post(`/admin/trash/portalTopic/${t.equipamento}/restore`);
    expect(r.statusCode, r.body).toBe(200);
    expect((await cartaoDaEquipe(c.numeros.linepbx)).topico?.nome).toBe('Equipamento');
  });

  it('restaurar com o nome já usado por outro tópico vivo é recusado', async () => {
    await c.operador.del(`/portal-admin/topicos/${t.equipamento}`);
    const novo = (await c.operador.post('/portal-admin/topicos', { produtoId: c.ids.linepbx, nome: 'Equipamento' })).json().id;
    const r = await c.s.post(`/admin/trash/portalTopic/${t.equipamento}/restore`);
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('Já existe outro tópico “Equipamento” neste produto: renomeie antes de restaurar.');
    await c.operador.del(`/portal-admin/topicos/${novo}`);
    expect((await c.s.post(`/admin/trash/portalTopic/${t.equipamento}/restore`)).statusCode).toBe(200);
  });
});

describe('a migração 0043 traz os tópicos dos módulos', () => {
  it('o tutorial vivo de um módulo, sem tópico, ganha o tópico com o nome do módulo', async () => {
    const id = newId();
    await app.db.insert(portalArticles).values({ id, title: 'O painel do FOP2', productId: c.ids.linepbx, moduleId: c.ids.fop2, status: 'publicado', kind: 'tutorial' });
    const arquivo = readFileSync(fileURLToPath(new URL('../../../packages/db/drizzle/0043_portal_topicos.sql', import.meta.url)), 'utf8');
    const marca = '-- os tópicos que vêm dos módulos';
    expect(arquivo).toContain(marca);
    for (const comando of arquivo.slice(arquivo.indexOf(marca)).split('--> statement-breakpoint').map((x) => x.trim()).filter(Boolean)) {
      await app.db.execute(sql.raw(comando));
    }
    const [linha] = (await app.db.execute(sql`SELECT t.name AS nome, t.product_id AS produto FROM portal_articles a JOIN portal_topics t ON t.id = a.topic_id WHERE a.id = ${id}`)).rows as Array<{ nome: string; produto: string }>;
    expect(linha).toEqual({ nome: 'FOP2', produto: c.ids.linepbx });
  });
});
