/**
 * Patch 2.6.4 — o ícone de cada produto no portal do cliente. O Luan (23/12, na Empresa do portal, em cima do "L" e do "V"):
 * "eu quero poder alterar o inone dos produtos dentro do painel do cliente". Quem administra escolhe a imagem em Base dos clientes ›
 * Ajustes; o portal mostra no lugar da primeira letra. Sem imagem, continua a letra na cor do produto.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { auditLog, products } from '@gestor/db';
import { makeApp, type App } from './helpers.js';
import { Cliente, montarCenario, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;

const PNG_1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const bytes = (d: string) => Buffer.from(d.split(',')[1]!, 'base64');
const naEquipe = async (id: string) => ((await c.leitor.get('/portal-admin/icones')).json() as Array<{ id: string; nome: string; cor: string; icone: string | null }>).find((p) => p.id === id)!;
const noPortal = async (quem: Cliente) => (await quem.get('/portal/eu')).json().icones as Record<string, string>;

beforeAll(async () => { app = await makeApp(); c = await montarCenario(app); });
afterAll(async () => { await app.close(); });

describe('o ícone dos produtos no portal', () => {
  it('sem ícone: a equipe vê os produtos do catálogo sem imagem, e o portal não recebe endereço nenhum', async () => {
    const r = await c.leitor.get('/portal-admin/icones');
    expect(r.statusCode).toBe(200);
    const lista = r.json() as Array<{ id: string; nome: string; icone: string | null }>;
    expect(lista.map((p) => p.nome)).toEqual(expect.arrayContaining(['LinePBX', 'LineChat', 'VoiceNet']));
    expect(lista.every((p) => p.icone === null)).toBe(true);
    expect(await noPortal(c.maria)).toEqual({});
    expect((await c.maria.get(`/portal/produtos/${c.ids.linepbx}/icone`)).statusCode).toBe(404);
  });

  it('só quem administra troca; a imagem aparece para o cliente e para a equipe, e fica na auditoria', async () => {
    expect((await c.operador.put(`/portal-admin/produtos/${c.ids.linepbx}/icone`, { dataUrl: PNG_1 })).statusCode).toBe(403);
    const r = await c.s.put(`/portal-admin/produtos/${c.ids.linepbx}/icone`, { dataUrl: PNG_1 });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ id: c.ids.linepbx, nome: 'LinePBX' });
    const endereco = (await noPortal(c.maria))[c.ids.linepbx]!;
    expect(endereco).toMatch(/^portal\/produtos\/.+\/icone\?v=\d+$/);
    const img = await c.maria.get(`/${endereco}`);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(img.rawPayload).equals(bytes(PNG_1))).toBe(true);
    // é o ícone do produto, e não do cliente: a outra empresa e a equipe que entra no portal veem o mesmo
    expect((await noPortal(c.joana))[c.ids.linepbx]).toBe(endereco);
    expect((await noPortal(c.equipe))[c.ids.linepbx]).toBe(endereco);
    const daEquipe = (await naEquipe(c.ids.linepbx)).icone!;
    expect(daEquipe).toMatch(/^portal-admin\/produtos\/.+\/icone\?v=\d+$/);
    expect(Buffer.from((await c.leitor.get(`/${daEquipe}`)).rawPayload).equals(bytes(PNG_1))).toBe(true);
    const linhas = await app.db.select({ s: auditLog.summary }).from(auditLog).where(eq(auditLog.entityType, 'portal'));
    expect(linhas.map((l) => l.s)).toContain('Pôs um ícone no produto LinePBX do portal do cliente');
  });

  it('trocado, o endereço muda (o navegador não fica com a imagem antiga)', async () => {
    const antes = (await noPortal(c.maria))[c.ids.linepbx]!;
    await new Promise((ok) => setTimeout(ok, 5));
    expect((await c.s.put(`/portal-admin/produtos/${c.ids.linepbx}/icone`, { dataUrl: PNG_2 })).statusCode).toBe(200);
    const depois = (await noPortal(c.maria))[c.ids.linepbx]!;
    expect(depois).not.toBe(antes);
    expect(Buffer.from((await c.maria.get(`/${depois}`)).rawPayload).equals(bytes(PNG_2))).toBe(true);
    const linhas = await app.db.select({ s: auditLog.summary }).from(auditLog).where(eq(auditLog.entityType, 'portal'));
    expect(linhas.map((l) => l.s)).toContain('Trocou o ícone do produto LinePBX no portal do cliente');
  });

  it('só entra imagem de verdade, e pequena: o SVG, o arquivo disfarçado e o grande demais são recusados', async () => {
    const mandar = (dataUrl: string) => c.s.put(`/portal-admin/produtos/${c.ids.linechat}/icone`, { dataUrl });
    expect((await mandar(`data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`)).statusCode).toBe(400);
    const disfarcado = await mandar(`data:image/png;base64,${Buffer.from('<html><script>alert(1)</script></html>').toString('base64')}`);
    expect(disfarcado.statusCode).toBe(400);
    expect(disfarcado.json().error).toMatch(/PNG, JPG ou WEBP/);
    expect((await mandar(`data:image/png;base64,${Buffer.concat([bytes(PNG_1), Buffer.alloc(320 * 1024)]).toString('base64')}`)).statusCode).toBe(400);
    expect((await c.s.put('/portal-admin/produtos/nao-existe/icone', { dataUrl: PNG_1 })).statusCode).toBe(404);
    expect((await naEquipe(c.ids.linechat)).icone).toBeNull();
  });

  it('sem sessão no portal, a imagem não abre', async () => {
    expect((await new Cliente(app).get(`/portal/produtos/${c.ids.linepbx}/icone`)).statusCode).toBe(401);
  });

  it('o produto na lixeira sai das duas listas; restaurado, volta com o ícone', async () => {
    await app.db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, c.ids.linepbx));
    expect(await noPortal(c.maria)).toEqual({});
    expect(await naEquipe(c.ids.linepbx)).toBeUndefined();
    expect((await c.s.put(`/portal-admin/produtos/${c.ids.linepbx}/icone`, { dataUrl: PNG_1 })).statusCode).toBe(404);
    await app.db.update(products).set({ deletedAt: null }).where(eq(products.id, c.ids.linepbx));
    expect((await noPortal(c.maria))[c.ids.linepbx]).toBeTruthy();
  });

  it('tirar volta para a primeira letra; só quem administra', async () => {
    expect((await c.operador.del(`/portal-admin/produtos/${c.ids.linepbx}/icone`)).statusCode).toBe(403);
    expect((await c.s.del(`/portal-admin/produtos/${c.ids.linepbx}/icone`)).json()).toMatchObject({ id: c.ids.linepbx, icone: null });
    expect(await noPortal(c.maria)).toEqual({});
    expect((await c.maria.get(`/portal/produtos/${c.ids.linepbx}/icone`)).statusCode).toBe(404);
    expect((await c.s.del(`/portal-admin/produtos/${c.ids.linepbx}/icone`)).statusCode).toBe(404);
    const linhas = await app.db.select({ s: auditLog.summary }).from(auditLog).where(eq(auditLog.entityType, 'portal'));
    expect(linhas.map((l) => l.s)).toContain('Tirou o ícone do produto LinePBX do portal do cliente');
  });
});
