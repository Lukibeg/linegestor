/**
 * O calendário do painel (04/12): só os prazos daquele painel, com os filtros do quadro que valem para um prazo (o responsável
 * — Meus, Sem dono ou a pessoa — e a busca), a conta por situação do alto e o endereço da aba, que leva a busca e o responsável.
 */
import { describe, expect, it } from 'vitest';
import type { PrazoNoCalendario } from '@gestor/shared';
import { contarPorSituacao, prazosDoFiltro } from './CalendarioDoPainel.js';
import { enderecoDoCalendarioDoPainel } from './painel.js';

const prazo = (codigo: string, m: Partial<PrazoNoCalendario> = {}): PrazoNoCalendario => ({
  chamadoId: `c-${codigo}`, codigo, titulo: 'Ramal mudo', painelId: 'p-sup', vence: '2026-12-04T18:00:00.000Z', dia: '2026-12-04', hora: '15:00',
  situacao: 'no_prazo', escrito: false, responsavelId: null, responsavel: null, cliente: null, ...m,
});

const prazos = [
  prazo('SUP-1', { responsavelId: 'u-luan', responsavel: 'Luan França', cliente: 'Clínica Aurora', situacao: 'vencido' }),
  prazo('SUP-2', { responsavelId: 'u-lucio', responsavel: 'Lúcio Andrade', titulo: 'Fila sem música', situacao: 'perto' }),
  prazo('SUP-3', { titulo: 'URA não atende' }),
  prazo('SUP-4', { responsavelId: 'u-luan', responsavel: 'Luan França', titulo: 'Gravação falhando' }),
];
const codigos = (xs: PrazoNoCalendario[]) => xs.map((p) => p.codigo);

describe('o calendário do painel', () => {
  it('o responsável é o do quadro: Meus, Sem dono ou a pessoa; sem filtro, todos', () => {
    expect(codigos(prazosDoFiltro(prazos, { responsavel: '', busca: '', eu: 'u-luan' }))).toEqual(['SUP-1', 'SUP-2', 'SUP-3', 'SUP-4']);
    expect(codigos(prazosDoFiltro(prazos, { responsavel: 'eu', busca: '', eu: 'u-luan' }))).toEqual(['SUP-1', 'SUP-4']);
    expect(codigos(prazosDoFiltro(prazos, { responsavel: 'ninguem', busca: '', eu: 'u-luan' }))).toEqual(['SUP-3']);
    expect(codigos(prazosDoFiltro(prazos, { responsavel: 'u-lucio', busca: '', eu: 'u-luan' }))).toEqual(['SUP-2']);
  });

  it('a busca acha pelo código, pelo título, pelo cliente e pelo responsável, sem acento e junto com o responsável', () => {
    expect(codigos(prazosDoFiltro(prazos, { responsavel: '', busca: 'clinica', eu: null }))).toEqual(['SUP-1']);
    expect(codigos(prazosDoFiltro(prazos, { responsavel: '', busca: 'lucio', eu: null }))).toEqual(['SUP-2']);
    expect(codigos(prazosDoFiltro(prazos, { responsavel: '', busca: 'sup-3', eu: null }))).toEqual(['SUP-3']);
    expect(codigos(prazosDoFiltro(prazos, { responsavel: 'eu', busca: 'gravação', eu: 'u-luan' }))).toEqual(['SUP-4']);
  });

  it('a conta do alto: quantos vencidos, perto de vencer e no prazo', () => {
    expect(contarPorSituacao(prazos)).toEqual({ vencido: 1, perto: 1, no_prazo: 2 });
    expect(contarPorSituacao([])).toEqual({ vencido: 0, perto: 0, no_prazo: 0 });
  });

  it('o endereço da aba leva o painel, a busca e o responsável (o vazio fica de fora)', () => {
    expect(enderecoDoCalendarioDoPainel('p-sup')).toBe('/atendimento/calendario?painel=p-sup');
    expect(enderecoDoCalendarioDoPainel('p-sup', { q: 'ramal', responsavel: 'eu' })).toBe('/atendimento/calendario?painel=p-sup&q=ramal&responsavel=eu');
    expect(enderecoDoCalendarioDoPainel('p-sup', { q: '', responsavel: undefined })).toBe('/atendimento/calendario?painel=p-sup');
  });
});
