/**
 * Patch 2.6.1 — a logo da empresa no portal. O Luan (21/12): "é um login da Clínica SOS, porém a foto do perfil está
 * aparecendo do Lab Checkup". O endereço da logo era o mesmo para todo cliente (`portal/logo`), com cache de uma hora:
 * quem saiu de um login e entrou em outro, no mesmo navegador, via a logo do cliente de antes (e a logo trocada demorava a
 * aparecer). Agora o endereço tem o cliente e a versão da logo, como o do Gestão (`clients/<id>/logo?v=…`).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, type App } from './helpers.js';
import { montarCenario, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;

const PNG_1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const bytes = (d: string) => Buffer.from(d.split(',')[1]!, 'base64');

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
  expect((await c.s.put(`/clients/${c.aurora}/logo`, { dataUrl: PNG_1 })).statusCode).toBe(200);
  expect((await c.s.put(`/clients/${c.norte}/logo`, { dataUrl: PNG_2 })).statusCode).toBe(200);
});
afterAll(async () => { await app.close(); });

describe('a logo da empresa no portal', () => {
  it('cada cliente tem o seu endereço da logo, e ele mostra a logo dele', async () => {
    const daMaria = (await c.maria.get('/portal/eu')).json().cliente.logo as string;
    const daJoana = (await c.joana.get('/portal/eu')).json().cliente.logo as string;
    expect(daMaria).toMatch(/^portal\/logo\?/);
    // o mesmo navegador, saindo de um login e entrando no outro, não pode reaproveitar a imagem guardada do outro
    expect(daMaria).not.toBe(daJoana);
    const m = await c.maria.get(`/${daMaria}`);
    expect(m.statusCode).toBe(200);
    expect(Buffer.from(m.rawPayload).equals(bytes(PNG_1))).toBe(true);
    const j = await c.joana.get(`/${daJoana}`);
    expect(Buffer.from(j.rawPayload).equals(bytes(PNG_2))).toBe(true);
  });

  it('a logo trocada no Gestão muda o endereço (não fica a antiga guardada no navegador)', async () => {
    const antes = (await c.maria.get('/portal/eu')).json().cliente.logo as string;
    await new Promise((ok) => setTimeout(ok, 5));
    expect((await c.s.put(`/clients/${c.aurora}/logo`, { dataUrl: PNG_2 })).statusCode).toBe(200);
    const depois = (await c.maria.get('/portal/eu')).json().cliente.logo as string;
    expect(depois).not.toBe(antes);
    expect(Buffer.from((await c.maria.get(`/${depois}`)).rawPayload).equals(bytes(PNG_2))).toBe(true);
  });

  it('o endereço com o cliente de outro não mostra a logo do outro: vale a sessão', async () => {
    const daJoana = (await c.joana.get('/portal/eu')).json().cliente.logo as string;
    const r = await c.maria.get(`/${daJoana}`);
    expect(Buffer.from(r.rawPayload).equals(bytes(PNG_2))).toBe(true); // a da Maria (trocada acima para a PNG_2)
    expect((await c.s.put(`/clients/${c.aurora}/logo`, { dataUrl: PNG_1 })).statusCode).toBe(200);
    expect(Buffer.from((await c.maria.get(`/${daJoana}`)).rawPayload).equals(bytes(PNG_1))).toBe(true);
  });
});
