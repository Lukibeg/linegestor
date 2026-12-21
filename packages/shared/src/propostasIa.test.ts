/**
 * A IA nas Propostas (2.6.1): o "Preencher com IA" (o PROMPT do pacote, §7: um texto vira os campos da ficha; o que não está no
 * texto fica vazio, sem inventar) e o "mudar_ficha" da conversa (a IA muda campos da ficha por nome). As duas leem o que a IA
 * devolve com as mesmas regras: só campo que existe, do tipo certo; o resto é ignorado e dito.
 */
import { describe, expect, it } from 'vitest';
import { FichaDaPropostaSchema } from './propostas.js';
import { aplicarCamposNaFicha, CAMPOS_DA_FICHA, pedidoDoPreenchimento } from './propostasIa.js';

const vazia = () => FichaDaPropostaSchema.parse({});

describe('o pedido do Preencher com IA', () => {
  it('leva o texto colado e a lista dos campos, pede JSON e diz para não inventar', () => {
    const p = pedidoDoPreenchimento('00.793.490/0001-20 / CDTO - CLINICA DE DIAGNOSE / Rua Senador Theotonio Vilela 190');
    expect(p.sistema).toMatch(/JSON/);
    expect(p.sistema).toMatch(/não invente|Não invente/);
    expect(p.texto).toContain('CDTO - CLINICA DE DIAGNOSE');
    for (const c of ['geral.cnpj', 'geral.razao', 'pbx.ramais', 'ativ.cheio', 'vn.operadora']) expect(p.sistema).toContain(c);
  });
  it('a lista dos campos cobre a ficha toda, menos o e-mail de envio e o número da proposta (que é sempre o Luan quem escreve)', () => {
    const nomes = CAMPOS_DA_FICHA.map((c) => c.campo);
    expect(nomes).toContain('prod.pbx');
    expect(nomes).toContain('vn.docs');
    expect(nomes).not.toContain('geral.numero');
    expect(nomes.some((n) => n.startsWith('email.'))).toBe(false);
  });
});

describe('os campos que a IA devolve entram na ficha', () => {
  it('no formato aninhado ou com o nome do campo; os valores ficam como vieram (só o CNPJ ganha a máscara)', () => {
    const r = aplicarCamposNaFicha(vazia(), {
      geral: { razao: 'CDTO - CLINICA DE DIAGNOSE LTDA', cnpj: '00793490000120' },
      'pbx.ramais': '40', prod: { pbx: true }, ativ: { cheio: '1.673' },
    });
    expect(r.ficha.geral.razao).toBe('CDTO - CLINICA DE DIAGNOSE LTDA');
    expect(r.ficha.geral.cnpj).toBe('00.793.490/0001-20');
    expect(r.ficha.pbx.ramais).toBe('40');
    expect(r.ficha.prod.pbx).toBe(true);
    expect(r.ficha.ativ.cheio).toBe('1.673');
    expect(r.preenchidos.sort()).toEqual(['ativ.cheio', 'geral.cnpj', 'geral.razao', 'pbx.ramais', 'prod.pbx']);
    expect(r.ignorados).toEqual([]);
  });
  it('número vira texto; vazio, nulo e campo que não existe ficam de fora (e são ditos); o número da proposta não muda', () => {
    const f = vazia();
    f.geral.numero = 'PES.002';
    const r = aplicarCamposNaFicha(f, { pbx: { ramais: 25, cheio: '' }, geral: { numero: 'X.1', cliente: null }, chat: { cor: 'azul' }, 'prod.vn': 'sim' });
    expect(r.ficha.pbx.ramais).toBe('25');
    expect(r.ficha.geral.numero).toBe('PES.002');
    expect(r.preenchidos).toEqual(['pbx.ramais']);
    expect(r.ignorados.sort()).toEqual(['chat.cor', 'geral.numero', 'prod.vn']);
  });
});
