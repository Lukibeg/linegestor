/**
 * Patch 2.6.3 — o pedido do Luan (21/12, print da aba Unidades da Clínica EVAB): "quero poder trocar
 * quem é a unidade padrão". A estrela passa para outra unidade; os aparelhos ficam onde estavam, e o
 * aparelho movimentado sem unidade escolhida vai para a padrão nova.
 */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clientUnits, devices } from '@gestor/db';
import { makeApp, Session, type App } from './helpers.js';

let app: App;
let s: Session;
let clientId: string;
let modelo: string;
beforeAll(async () => {
  app = await makeApp();
  s = new Session(app);
  await s.login();
  clientId = (await s.post('/clients', { tradeName: 'Clínica EVAB', legalName: 'Clinica EVAB LTDA', cnpj: '14.610.029/0001-08' })).json().id;
  await s.put(`/clients/${clientId}/subscriptions`, { productCode: 'equipamentos' });
  modelo = (await s.post('/inventory/models', { code: 'gxp1625', name: 'Grandstream GXP1625', valueCents: 30000 })).json().id;
});
afterAll(async () => { await app.close(); });

const unidades = async (cid = clientId) => (await s.get(`/clients/${cid}/units`)).json() as Array<{ id: string; name: string; isMain: boolean; deviceCount: number }>;
const aparelho = async (mac: string) => (await s.post('/inventory/devices', { modelId: modelo, mac })).json().id as string;

describe('trocar a unidade padrão', () => {
  it('a estrela passa para a outra unidade, que sobe para o topo, e os aparelhos ficam onde estavam', async () => {
    const matriz = (await unidades())[0]!;
    await s.patch(`/clients/${clientId}/units/${matriz.id}`, { name: 'Hangar' });
    const itaigara = (await s.post(`/clients/${clientId}/units`, { name: 'Unidade Itaigara' })).json().id as string;

    // sem unidade escolhida, vai para a padrão pelo nome que ela tem agora (não "Matriz")
    const a = await aparelho('EC:74:D7:00:00:01');
    expect((await s.post('/inventory/movements', { modality: 'comodato', toClientId: clientId, items: [{ deviceId: a }] })).json().unit).toBe('Hangar');
    // um aparelho antigo, sem unidade marcada, conta na padrão
    const b = await aparelho('EC:74:D7:00:00:02');
    await s.post('/inventory/movements', { modality: 'comodato', toClientId: clientId, unit: 'Hangar', items: [{ deviceId: b }] });
    await app.db.update(devices).set({ unit: null }).where(eq(devices.id, b));
    expect((await unidades()).find((u) => u.name === 'Hangar')!.deviceCount).toBe(2);

    const r = await s.post(`/clients/${clientId}/units/${itaigara}/padrao`, {});
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ id: itaigara, name: 'Unidade Itaigara', isMain: true });

    const depois = await unidades();
    expect(depois.map((u) => [u.name, u.isMain, u.deviceCount])).toEqual([['Unidade Itaigara', true, 0], ['Hangar', false, 2]]);
    // o aparelho sem unidade ficou no Hangar, onde estava
    expect((await s.get(`/inventory/devices/${b}`)).json().unit).toBe('Hangar');
    // uma padrão só
    const marcadas = await app.db.select().from(clientUnits).where(and(eq(clientUnits.clientId, clientId), eq(clientUnits.isMain, true)));
    expect(marcadas).toHaveLength(1);

    // daqui para frente, sem unidade escolhida, vai para a padrão nova
    const c = await aparelho('EC:74:D7:00:00:03');
    expect((await s.post('/inventory/movements', { modality: 'comodato', toClientId: clientId, items: [{ deviceId: c }] })).json().unit).toBe('Unidade Itaigara');

    // a padrão não sai; a antiga já pode sair (se não tiver aparelho)
    const tirar = await s.del(`/clients/${clientId}/units/${itaigara}`);
    expect(tirar.statusCode).toBe(400);
    expect(tirar.json().error).toMatch(/padrão/);

    // vai para a auditoria
    const log = (await s.get(`/admin/audit?entityId=${clientId}&pageSize=50`)).json().items as Array<{ summary: string }>;
    expect(log.map((l) => l.summary)).toContain('Tornou "Unidade Itaigara" a unidade padrão de Clínica EVAB (antes era "Hangar")');

    // de novo na mesma: nada muda
    const deNovo = await s.post(`/clients/${clientId}/units/${itaigara}/padrao`, {});
    expect(deNovo.statusCode).toBe(200);
    expect((await unidades()).filter((u) => u.isMain).map((u) => u.name)).toEqual(['Unidade Itaigara']);
  });

  it('unidade de outro cliente não vira padrão deste', async () => {
    const outro = (await s.post('/clients', { tradeName: 'Lab Checkup', legalName: 'Lab Checkup LTDA', cnpj: '11.222.333/0001-81' })).json().id as string;
    const deOutro = (await unidades(outro))[0]!.id;
    expect((await s.post(`/clients/${clientId}/units/${deOutro}/padrao`, {})).statusCode).toBe(404);
  });

  it('só quem edita o cadastro troca a padrão', async () => {
    const papeis = (await s.get('/admin/roles')).json() as Array<{ id: string; name: string }>;
    const papel = papeis.find((p) => p.name === 'Só olha') ?? (await s.post('/admin/roles', { name: 'Só olha', permissions: ['records.read'] })).json() as { id: string };
    await s.post('/admin/users', { name: 'Quem só olha', email: 'olha@gestor.local', password: 'SenhaDeTeste!123', roleId: papel.id });
    const olha = new Session(app);
    await olha.login('olha@gestor.local', 'SenhaDeTeste!123');
    const hangar = (await unidades()).find((u) => u.name === 'Hangar')!.id;
    expect((await olha.post(`/clients/${clientId}/units/${hangar}/padrao`, {})).statusCode).toBe(403);
  });
});
