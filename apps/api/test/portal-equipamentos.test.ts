/**
 * Patch 2.6 — a página Equipamentos do portal: os aparelhos da Ingline com a empresa, por modelo, com a foto do modelo e os
 * recibos de entrega.
 *
 * O que não pode acontecer nunca, e está testado aqui: o cliente ver o aparelho, a foto de um modelo que não tem, ou o recibo
 * de outro cliente; o valor, o IP, a anotação ou o login do aparelho irem para o portal; a equipe (o login do Gestor) passar
 * por cliente; a página desligada nos ajustes responder.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clientDeviceLogins, deviceCategories, deviceModelImages, deviceModels, deviceMovementItems, deviceMovementReceipts, deviceMovements, devices, newId,
} from '@gestor/db';
import { makeApp, type App } from './helpers.js';
import { montarCenario, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PDF_B64 = Buffer.from('%PDF-1.4\n% recibo de teste\n').toString('base64');
const id = { gxp: '', hs: '', base: '', a: '', b: '', fone: '', apagado: '', daNorte: '', reciboAurora: '', reciboApagado: '', reciboNorte: '' };
const dias = (n: number) => new Date(Date.now() - n * 86_400_000);
const mudarAjustes = async (mostrar: Record<string, boolean>) => {
  const a = (await c.s.get('/portal-admin/ajustes')).json();
  const r = await c.s.put('/portal-admin/ajustes', { ...a, mostrar: { ...a.mostrar, ...mostrar } });
  expect(r.statusCode, r.body).toBe(200);
};

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
});
afterAll(async () => { await app.close(); });

describe('os equipamentos no portal', () => {
  it('sem aparelho, a página fica vazia e o Início diz nulo (ela nem entra no menu)', async () => {
    expect((await c.maria.get('/portal/resumo')).json().equipamentos).toBeNull();
    const e = await c.maria.get('/portal/equipamentos');
    expect(e.statusCode, e.body).toBe(200);
    expect(e.json()).toEqual({ total: 0, desativados: 0, modalidades: [], unidades: [], modelos: [], recibos: [] });
  });

  it('os aparelhos da empresa por modelo, desde a última entrega, com os recibos dela — e nada do que é só da equipe', async () => {
    const cat = newId();
    await app.db.insert(deviceCategories).values({ id: cat, name: 'Telefone IP (portal)' });
    [id.gxp, id.hs, id.base] = [newId(), newId(), newId()];
    await app.db.insert(deviceModels).values([
      { id: id.gxp, code: 'gxp-portal', name: 'Grandstream GXP1610', categoryId: cat, valueCents: 45000 },
      { id: id.hs, code: 'hs-portal', name: 'Headset Genérico' },
      { id: id.base, code: 'base-portal', name: 'Base DP752' },
    ]);
    await app.db.insert(deviceModelImages).values([
      { modelId: id.gxp, mimeType: 'image/png', dataBase64: PNG_B64, sizeBytes: 70 },
      { modelId: id.base, mimeType: 'image/png', dataBase64: PNG_B64, sizeBytes: 70 },
    ]);
    [id.a, id.b, id.fone, id.apagado, id.daNorte] = [newId(), newId(), newId(), newId(), newId()];
    await app.db.insert(devices).values([
      { id: id.a, modelId: id.gxp, mac: '000B82A1B2C3', clientId: c.aurora, unit: 'Matriz', currentModality: 'locacao', ip: '10.0.0.20', valueCents: 47000, note: 'Tela piscando' },
      { id: id.b, modelId: id.gxp, mac: '000B82A1B2C4', clientId: c.aurora, unit: 'Recepção', currentModality: 'comodato', condition: 'inativo' },
      { id: id.fone, modelId: id.hs, clientId: c.aurora, currentModality: 'comodato' },
      { id: id.apagado, modelId: id.gxp, mac: '000B82A1B2C9', clientId: c.aurora, unit: 'Matriz', currentModality: 'locacao', deletedAt: new Date() },
      { id: id.daNorte, modelId: id.base, serialNumber: 'DP752SN0007', clientId: c.norte, unit: 'Sede', currentModality: 'venda' },
    ]);
    await app.db.insert(clientDeviceLogins).values({ id: newId(), clientId: c.aurora, modelId: id.gxp, username: 'admin-do-aparelho' });
    // o B e o headset foram em comodato há 60 dias; o A foi há 90, voltou, e foi de novo em locação há 10
    const [ida, antiga, volta, deNovo, paraANorte] = [newId(), newId(), newId(), newId(), newId()];
    await app.db.insert(deviceMovements).values([
      { id: ida, modality: 'comodato', toClientId: c.aurora, unit: 'Recepção', valueCents: 99900, note: 'Nota da equipe', userId: c.adminId, createdAt: dias(60) },
      { id: antiga, modality: 'locacao', toClientId: c.aurora, unit: 'Matriz', userId: c.adminId, createdAt: dias(90) },
      { id: volta, modality: 'devolucao', fromClientId: c.aurora, userId: c.adminId, createdAt: dias(30) },
      { id: deNovo, modality: 'locacao', toClientId: c.aurora, unit: 'Matriz', userId: c.adminId, createdAt: dias(10) },
      { id: paraANorte, modality: 'venda', toClientId: c.norte, unit: 'Sede', userId: c.adminId, createdAt: dias(5) },
    ]);
    await app.db.insert(deviceMovementItems).values([
      { id: newId(), movementId: ida, modelId: id.gxp, deviceId: id.b },
      { id: newId(), movementId: ida, modelId: id.hs, deviceId: id.fone },
      { id: newId(), movementId: antiga, modelId: id.gxp, deviceId: id.a },
      { id: newId(), movementId: volta, modelId: id.gxp, deviceId: id.a },
      { id: newId(), movementId: deNovo, modelId: id.gxp, deviceId: id.a },
      { id: newId(), movementId: paraANorte, modelId: id.base, deviceId: id.daNorte },
    ]);
    [id.reciboAurora, id.reciboApagado, id.reciboNorte] = [newId(), newId(), newId()];
    await app.db.insert(deviceMovementReceipts).values([
      { id: id.reciboAurora, movementId: ida, fileName: 'Recibo 0145.pdf', mimeType: 'application/pdf', sizeBytes: 30, dataBase64: PDF_B64, uploadedById: c.adminId },
      { id: id.reciboApagado, movementId: deNovo, fileName: 'errado.png', mimeType: 'image/png', sizeBytes: 70, dataBase64: PNG_B64, deletedAt: new Date() },
      { id: id.reciboNorte, movementId: paraANorte, fileName: 'Recibo da Norte.png', mimeType: 'image/png', sizeBytes: 70, dataBase64: PNG_B64 },
    ]);

    const r = await c.maria.get('/portal/equipamentos');
    expect(r.statusCode, r.body).toBe(200);
    const e = r.json();
    expect(e).toMatchObject({ total: 3, desativados: 1, modalidades: [{ modalidade: 'comodato', n: 2 }, { modalidade: 'locacao', n: 1 }] });
    expect(e.unidades).toEqual([{ nome: 'Matriz', n: 1 }, { nome: 'Recepção', n: 1 }, { nome: null, n: 1 }]);
    expect(e.modelos.map((m: { nome: string; quantidade: number }) => [m.nome, m.quantidade])).toEqual([['Grandstream GXP1610', 2], ['Headset Genérico', 1]]);
    const [gxp, hs] = e.modelos;
    expect(gxp).toMatchObject({ id: id.gxp, categoria: 'Telefone IP (portal)', desativados: 1, unidades: ['Matriz', 'Recepção'] });
    expect(gxp.foto).toMatch(new RegExp(`^portal/equipamentos/modelos/${id.gxp}/foto\\?v=\\d+$`));
    expect(hs.foto).toBeNull();
    const [a, b] = gxp.aparelhos;
    expect(a).toMatchObject({ id: id.a, identificacao: { tipo: 'mac', texto: '00:0B:82:A1:B2:C3' }, unidade: 'Matriz', modalidade: 'locacao', ativo: true });
    expect(b).toMatchObject({ id: id.b, unidade: 'Recepção', modalidade: 'comodato', ativo: false });
    // o "desde" é a última entrega para a empresa (o A voltou e foi de novo)
    expect(Math.round((Date.now() - Date.parse(a.desde)) / 86_400_000)).toBe(10);
    expect(Math.round((Date.now() - Date.parse(b.desde)) / 86_400_000)).toBe(60);
    expect(hs.aparelhos[0]).toMatchObject({ identificacao: null, unidade: null });
    // os recibos: só os das entregas para a empresa, fora os tirados; a data é a da entrega
    expect(e.recibos).toEqual([{
      id: id.reciboAurora, nome: 'Recibo 0145.pdf', imagem: false, em: expect.any(String), unidade: 'Recepção', aparelhos: 2, modalidade: 'comodato',
      arquivo: `portal/equipamentos/recibos/${id.reciboAurora}`,
    }]);
    expect(Math.round((Date.now() - Date.parse(e.recibos[0].em)) / 86_400_000)).toBe(60);
    for (const nunca of ['10.0.0.20', '47000', '45000', '99900', 'Tela piscando', 'Nota da equipe', 'admin-do-aparelho', '000B82A1B2C9', 'DP752', '"ip"', 'valueCents']) {
      expect(r.body).not.toContain(nunca);
    }
    // a outra empresa vê só o dela
    const daNorte = (await c.joana.get('/portal/equipamentos')).json();
    expect(daNorte).toMatchObject({ total: 1, modalidades: [{ modalidade: 'venda', n: 1 }] });
    expect(daNorte.modelos[0].aparelhos[0].identificacao).toEqual({ tipo: 'serie', texto: 'DP752SN0007' });
    expect(daNorte.recibos.map((x: { id: string }) => x.id)).toEqual([id.reciboNorte]);
    // o Início: quantos aparelhos (é o que põe a página no menu)
    expect((await c.maria.get('/portal/resumo')).json().equipamentos).toEqual({ total: 3 });
  });

  it('a foto: só de um modelo que a empresa tem', async () => {
    const foto = await c.maria.get(`/portal/equipamentos/modelos/${id.gxp}/foto`);
    expect(foto.statusCode).toBe(200);
    expect(foto.headers['content-type']).toBe('image/png');
    expect((await c.maria.get(`/portal/equipamentos/modelos/${id.base}/foto`)).statusCode).toBe(404);
    expect((await c.maria.get(`/portal/equipamentos/modelos/${id.hs}/foto`)).statusCode).toBe(404);
    expect((await c.joana.get(`/portal/equipamentos/modelos/${id.gxp}/foto`)).statusCode).toBe(404);
    expect((await c.joana.get(`/portal/equipamentos/modelos/${id.base}/foto`)).statusCode).toBe(200);
  });

  it('o recibo: só o de uma entrega para a empresa, e não o tirado; o PDF baixa, a foto abre', async () => {
    const pdf = await c.maria.get(`/portal/equipamentos/recibos/${id.reciboAurora}`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(String(pdf.headers['content-disposition'])).toMatch(/^attachment;.*Recibo 0145\.pdf/);
    expect(pdf.body).toContain('recibo de teste');
    expect((await c.maria.get(`/portal/equipamentos/recibos/${id.reciboNorte}`)).statusCode).toBe(404);
    expect((await c.maria.get(`/portal/equipamentos/recibos/${id.reciboApagado}`)).statusCode).toBe(404);
    expect((await c.joana.get(`/portal/equipamentos/recibos/${id.reciboAurora}`)).statusCode).toBe(404);
    const foto = await c.joana.get(`/portal/equipamentos/recibos/${id.reciboNorte}`);
    expect(foto.statusCode).toBe(200);
    expect(String(foto.headers['content-disposition'])).toMatch(/^inline;/);
  });

  it('a equipe (o login do Gestor) não passa por cliente; desligada nos ajustes, nada responde', async () => {
    expect((await c.equipe.get('/portal/equipamentos')).statusCode).toBe(403);
    expect((await c.equipe.get(`/portal/equipamentos/modelos/${id.gxp}/foto`)).statusCode).toBe(403);
    expect((await c.equipe.get('/portal/resumo')).json().equipamentos).toBeNull();
    expect((await c.equipe.get('/portal/eu')).json().mostra.equipamentos).toBe(false);
    await mudarAjustes({ equipamentos: false });
    expect((await c.maria.get('/portal/eu')).json().mostra.equipamentos).toBe(false);
    expect((await c.maria.get('/portal/equipamentos')).statusCode).toBe(403);
    expect((await c.maria.get(`/portal/equipamentos/modelos/${id.gxp}/foto`)).statusCode).toBe(403);
    expect((await c.maria.get(`/portal/equipamentos/recibos/${id.reciboAurora}`)).statusCode).toBe(403);
    expect((await c.maria.get('/portal/resumo')).json().equipamentos).toBeNull();
    // a Minha empresa continua com a conta dos aparelhos
    expect((await c.maria.get('/portal/empresa')).json().aparelhos).toEqual([{ modelo: 'Grandstream GXP1610', quantidade: 2 }, { modelo: 'Headset Genérico', quantidade: 1 }]);
    await mudarAjustes({ equipamentos: true });
    expect((await c.maria.get('/portal/equipamentos')).statusCode).toBe(200);
  });
});
