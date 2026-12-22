/**
 * Patch 2.6.3: trocar a unidade padrão na prévia vale igual ao servidor (`apps/api/test/unidade-padrao.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { demoApi } from './demo.js';
import { ApiError } from './types.js';

const api = demoApi.clients;
const DEMORA = 30_000;

async function entrar(quem: 'admin' | 'leitor') {
  await demoApi.auth.logout();
  await demoApi.auth.login(`${quem}@gestor.local`, 'demo');
}
async function erro(p: Promise<unknown>) {
  try { await p; } catch (e) { return e as ApiError; }
  throw new Error('era para dar erro');
}

describe('trocar a unidade padrão (2.6.3)', () => {
  it('a estrela passa para a outra unidade, que sobe para o topo, e os aparelhos ficam onde estavam', async () => {
    await entrar('admin');
    const hosp = (await api.list({ q: 'Hospital Vale Verde' })).items[0]!;
    const antes = await api.units(hosp.id);
    const padrao = antes.find((u) => u.isMain)!;
    const outra = antes.find((u) => !u.isMain)!;

    const r = await api.tornarPadrao(hosp.id, outra.id);
    expect(r).toMatchObject({ id: outra.id, isMain: true });

    const depois = await api.units(hosp.id);
    expect(depois[0]).toMatchObject({ id: outra.id, isMain: true });
    expect(depois.filter((u) => u.isMain)).toHaveLength(1);
    // cada unidade com os mesmos aparelhos
    for (const u of antes) expect(depois.find((x) => x.id === u.id)!.deviceCount).toBe(u.deviceCount);

    // a padrão não sai
    expect((await erro(api.removeUnit(hosp.id, outra.id))).message).toMatch(/padrão/);
    // vai para o histórico do cliente
    const hist = (await api.history(hosp.id)).items.map((a) => a.summary);
    expect(hist).toContain(`Tornou "${outra.name}" a unidade padrão de Hospital Vale Verde (antes era "${padrao.name}")`);

    // volta: de novo na mesma, nada muda
    await api.tornarPadrao(hosp.id, padrao.id);
    await api.tornarPadrao(hosp.id, padrao.id);
    expect((await api.units(hosp.id)).filter((u) => u.isMain).map((u) => u.id)).toEqual([padrao.id]);
  }, DEMORA);

  it('só quem edita o cadastro troca a padrão', async () => {
    await entrar('admin');
    const hosp = (await api.list({ q: 'Hospital Vale Verde' })).items[0]!;
    const outra = (await api.units(hosp.id)).find((u) => !u.isMain)!;
    await entrar('leitor');
    expect((await erro(api.tornarPadrao(hosp.id, outra.id))).status).toBe(403);
    await entrar('admin');
  }, DEMORA);
});
