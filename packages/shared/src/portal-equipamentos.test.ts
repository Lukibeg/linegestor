/**
 * Patch 2.6 — a página Equipamentos do portal (o Luan, 10/12: "a parte de equipamento aqui eu quero uma página mais bacana,
 * mais trabalhada, e ela deve ficar no painel superior como os outros e ter uma tela só pra ele"). Os aparelhos da Ingline
 * com a empresa, por modelo; cada aparelho com o MAC ou o número de série, a unidade, desde quando e como chegou. Nunca o
 * valor, o IP, a anotação, o login nem a senha do aparelho — eles nem entram na conta.
 */
import { describe, expect, it } from 'vitest';
import {
  equipamentosDoPortal, filtrarOsModelos, NOME_MODALIDADE_NO_PORTAL,
  type AparelhoParaOPortal, type ReciboNoPortal,
} from './portal-equipamentos.js';
import { AJUSTES_PORTAL_PADRAO, ajustesDoPortalCompletos, mostraDoPortal, NOME_SECAO_DO_PORTAL, SECOES_DO_PORTAL } from './portal.js';

let n = 0;
const ap = (x: Partial<AparelhoParaOPortal> = {}): AparelhoParaOPortal => ({
  id: `d${++n}`, modeloId: 'gxp', modelo: 'Grandstream GXP1610', categoria: 'Telefone IP', foto: null,
  mac: null, macSecundario: null, serie: null, unidade: 'Matriz', modalidade: 'comodato', condicao: 'ativo', desde: '2026-10-01T12:00:00.000Z',
  ...x,
});
const recibo = (x: Partial<ReciboNoPortal>): ReciboNoPortal => ({
  id: 'r1', nome: 'recibo.pdf', imagem: false, em: '2026-10-02T12:00:00.000Z', unidade: 'Matriz', aparelhos: 1, modalidade: 'comodato', arquivo: 'portal/equipamentos/recibos/r1', ...x,
});

describe('a seção Equipamentos nos ajustes do portal', () => {
  it('existe, nasce ligada e tem o nome e a explicação para a equipe', () => {
    expect(SECOES_DO_PORTAL).toContain('equipamentos');
    expect(AJUSTES_PORTAL_PADRAO.mostrar.equipamentos).toBe(true);
    expect(NOME_SECAO_DO_PORTAL.equipamentos.titulo).toBe('Equipamentos');
    expect(NOME_SECAO_DO_PORTAL.equipamentos.dica).toMatch(/nunca o valor, o IP, o login nem a senha/i);
  });

  it('os ajustes salvos antes do 2.6 (sem a chave) leem ligada; desligada, fica desligada', () => {
    expect(ajustesDoPortalCompletos({ mostrar: { chamados: true, abrirChamado: false, implantacao: true, empresa: true } }).mostrar.equipamentos).toBe(true);
    expect(ajustesDoPortalCompletos({ mostrar: { equipamentos: false } }).mostrar.equipamentos).toBe(false);
  });

  it('a equipe (o login do Gestor) não vê os equipamentos: são de um cliente', () => {
    expect(mostraDoPortal(AJUSTES_PORTAL_PADRAO, true).equipamentos).toBe(false);
    expect(mostraDoPortal(AJUSTES_PORTAL_PADRAO, false).equipamentos).toBe(true);
  });
});

describe('os equipamentos por modelo', () => {
  it('agrupa por modelo, do que tem mais para o que tem menos (empate: o nome), com a quantidade e os desativados', () => {
    const e = equipamentosDoPortal([
      ap({ modeloId: 'hs', modelo: 'Headset Genérico', categoria: 'Periférico' }),
      ap({ mac: '000B82100001' }), ap({ mac: '000B82100002', condicao: 'inativo' }),
      ap({ modeloId: 'dp', modelo: 'Grandstream DP722', serie: 'DP722SN0041' }),
    ], []);
    expect(e.modelos.map((m) => [m.nome, m.quantidade, m.desativados])).toEqual([
      ['Grandstream GXP1610', 2, 1], ['Grandstream DP722', 1, 0], ['Headset Genérico', 1, 0],
    ]);
    expect(e.total).toBe(4);
    expect(e.desativados).toBe(1);
    expect(e.modelos[2]!.categoria).toBe('Periférico');
  });

  it('cada aparelho: o MAC com os dois-pontos, senão o número de série, senão nada (headset); e o segundo MAC', () => {
    const e = equipamentosDoPortal([
      ap({ mac: '000B82A1B2C3', macSecundario: '000b82a1b2c4' }),
      ap({ serie: 'DP722SN0041' }),
      ap({}),
    ], []);
    const [comMac, comSerie, sem] = e.modelos[0]!.aparelhos.slice().sort((a, b) => (a.identificacao?.tipo ?? 'z').localeCompare(b.identificacao?.tipo ?? 'z'));
    expect(comMac!.identificacao).toEqual({ tipo: 'mac', texto: '00:0B:82:A1:B2:C3' });
    expect(comMac!.macSecundario).toBe('00:0B:82:A1:B2:C4');
    expect(comSerie!.identificacao).toEqual({ tipo: 'serie', texto: 'DP722SN0041' });
    expect(sem!.identificacao).toBeNull();
  });

  it('a modalidade no jeito do cliente (Comodato, Locação, Comprado); o que não for uma das três fica nulo', () => {
    expect(NOME_MODALIDADE_NO_PORTAL).toEqual({ comodato: 'Comodato', locacao: 'Locação', venda: 'Comprado' });
    const e = equipamentosDoPortal([ap({ modalidade: 'venda' }), ap({ modalidade: 'devolucao' }), ap({ modalidade: null }), ap({ modalidade: 'locacao' }), ap({ modalidade: 'locacao' })], []);
    expect(e.modelos[0]!.aparelhos.map((a) => a.modalidade).sort()).toEqual(['locacao', 'locacao', 'venda', null, null].sort());
    // as contas: na ordem fixa (comodato, locação, comprado), só as que têm aparelho
    expect(e.modalidades).toEqual([{ modalidade: 'locacao', n: 2 }, { modalidade: 'venda', n: 1 }]);
    expect(e.modelos[0]!.modalidades).toEqual([{ modalidade: 'locacao', n: 2 }, { modalidade: 'venda', n: 1 }]);
  });

  it('o que o cliente nunca vê não sai, mesmo que chegue junto (o valor, o IP, a anotação)', () => {
    const comSegredo = { ...ap({ mac: '000B82100009' }), valueCents: 45000, ip: '10.0.0.20', note: 'Tela piscando', senha: 'gxp#2026' } as AparelhoParaOPortal;
    const texto = JSON.stringify(equipamentosDoPortal([comSegredo], []));
    for (const nunca of ['45000', '10.0.0.20', 'Tela piscando', 'gxp#2026', 'valueCents', '"ip"', 'note', 'senha']) expect(texto).not.toContain(nunca);
  });

  it('dentro do modelo: pela unidade (sem unidade por último), depois pelo MAC ou série; e as unidades do modelo', () => {
    const e = equipamentosDoPortal([
      ap({ mac: '000B82100003', unidade: 'Matriz' }), ap({ mac: '000B82100001', unidade: null }),
      ap({ mac: '000B82100002', unidade: 'Ambulatório Centro' }), ap({ mac: '000B82100000', unidade: 'Matriz' }),
    ], []);
    const m = e.modelos[0]!;
    expect(m.aparelhos.map((a) => [a.unidade, a.identificacao?.texto])).toEqual([
      ['Ambulatório Centro', '00:0B:82:10:00:02'], ['Matriz', '00:0B:82:10:00:00'], ['Matriz', '00:0B:82:10:00:03'], [null, '00:0B:82:10:00:01'],
    ]);
    expect(m.unidades).toEqual(['Ambulatório Centro', 'Matriz']);
  });

  it('as unidades da empresa: da que tem mais para a que tem menos; a "sem unidade" por último', () => {
    const e = equipamentosDoPortal([ap({ unidade: 'Matriz' }), ap({ unidade: null }), ap({ unidade: 'Simões Filho' }), ap({ unidade: 'Simões Filho' }), ap({ unidade: '  ' })], []);
    expect(e.unidades).toEqual([{ nome: 'Simões Filho', n: 2 }, { nome: 'Matriz', n: 1 }, { nome: null, n: 2 }]);
  });

  it('a foto e o "desde" passam como vieram; o aparelho desativado diz que não está ativo', () => {
    const e = equipamentosDoPortal([ap({ foto: 'portal/equipamentos/modelos/gxp/foto?v=1', condicao: 'inativo', desde: '2026-09-01T10:00:00.000Z' })], []);
    expect(e.modelos[0]!.foto).toBe('portal/equipamentos/modelos/gxp/foto?v=1');
    expect(e.modelos[0]!.aparelhos[0]).toMatchObject({ ativo: false, desde: '2026-09-01T10:00:00.000Z' });
  });

  it('os recibos de entrega: do mais novo para o mais antigo; sem aparelho, tudo vazio', () => {
    const e = equipamentosDoPortal([ap()], [recibo({ id: 'velho', em: '2026-01-01T00:00:00.000Z' }), recibo({ id: 'novo', em: '2026-11-01T00:00:00.000Z' })]);
    expect(e.recibos.map((r) => r.id)).toEqual(['novo', 'velho']);
    expect(equipamentosDoPortal([], [])).toEqual({ total: 0, desativados: 0, modalidades: [], unidades: [], modelos: [], recibos: [] });
  });
});

describe('a busca e o filtro da unidade', () => {
  const e = equipamentosDoPortal([
    ap({ mac: '000B82A1B2C3', unidade: 'Matriz' }), ap({ mac: '000B82FFFFFF', unidade: 'Simões Filho' }),
    ap({ modeloId: 'hs', modelo: 'Headset Genérico', categoria: 'Periférico', unidade: 'Simões Filho' }),
    ap({ modeloId: 'dp', modelo: 'Grandstream DP722', serie: 'DP722SN0041', unidade: null }),
  ], []);
  const ver = (f: Parameters<typeof filtrarOsModelos>[1]) => filtrarOsModelos(e.modelos, f).map((m) => `${m.nome}: ${m.aparelhos.length}`);

  it('sem nada, tudo', () => {
    expect(ver({})).toEqual(['Grandstream GXP1610: 2', 'Grandstream DP722: 1', 'Headset Genérico: 1']);
  });

  it('pelo MAC com ou sem os dois-pontos, em maiúscula ou não; pelo número de série', () => {
    expect(ver({ texto: 'a1:b2' })).toEqual(['Grandstream GXP1610: 1']);
    expect(ver({ texto: '000b82a1' })).toEqual(['Grandstream GXP1610: 1']);
    expect(ver({ texto: 'sn0041' })).toEqual(['Grandstream DP722: 1']);
  });

  it('pelo modelo, pela categoria e pela unidade, sem ligar para o acento', () => {
    expect(ver({ texto: 'headset' })).toEqual(['Headset Genérico: 1']);
    expect(ver({ texto: 'periferico' })).toEqual(['Headset Genérico: 1']);
    expect(ver({ texto: 'simoes' })).toEqual(['Grandstream GXP1610: 1', 'Headset Genérico: 1']);
  });

  it('a unidade: a escolhida, ou nulo para os sem unidade; junto com a busca', () => {
    expect(ver({ unidade: 'Simões Filho' })).toEqual(['Grandstream GXP1610: 1', 'Headset Genérico: 1']);
    expect(ver({ unidade: null })).toEqual(['Grandstream DP722: 1']);
    expect(ver({ unidade: 'Simões Filho', texto: 'gxp' })).toEqual(['Grandstream GXP1610: 1']);
    expect(ver({ texto: 'nada disso' })).toEqual([]);
  });

  it('o modelo filtrado continua com as contas dele inteiras (o cartão diz "1 de 2")', () => {
    const [gxp] = filtrarOsModelos(e.modelos, { unidade: 'Matriz' });
    expect(gxp!.quantidade).toBe(2);
    expect(gxp!.aparelhos).toHaveLength(1);
  });
});
