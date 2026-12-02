/**
 * Patch 2.4.12 (decisão 0067), os pedidos do Luan de 01/12: a condição especial sem prazo muda a mensalidade que conta, os prazos dos
 * chamados no calendário (o botão Prazos dos chamados) e o filtro dos painéis do calendário sem os pessoais dos outros nem o
 * desativado; e, em 02/12, a ativação uma só. (Os anexos do relato e da descrição e os papéis com a contagem certa estão nos testes
 * da API e da prévia.)
 */
import { describe, expect, it } from 'vitest';
import { AJUSTES_PRAZOS_PADRAO, instanteLocal, type BaseDoPrazo } from './atendimento-prazos.js';
import { FILTRO_DO_CALENDARIO_VAZIO, filtrarEventos, paineisDoFiltro, pessoaisDosOutros, type EventoDoCalendario } from './calendario.js';
import {
  arrumarNoDiaComPrazos, filtrarPrazos, prazosDoCalendario, PrazosDoCalendarioSchema, quandoVenceOPrazo, textoDoPrazoNoCalendario,
  type ChamadoParaOsPrazos, type PrazoNoCalendario,
} from './calendario-prazos.js';
import { CondicoesDaNegociacaoSchema, descontoSemPrazo, mensalidadeNaTela, mensalidadeQueConta } from './negociacao.js';
import { ativacaoDoPedido, ChamadoAlterarSchema, ChamadoCriarSchema, MAX_VALOR_EM_CENTAVOS, VALOR_E_A_SOMA, valorPorProduto } from './atendimento.js';

const em = (dia: string, hora: string) => instanteLocal(dia, hora);

describe('a condição especial sem prazo muda a mensalidade (o Luan: "nesse caso 1290 em amarelo")', () => {
  const condicoes = (descontos: Array<{ valor: number; ate: string | null }>) => CondicoesDaNegociacaoSchema.parse({ descontos });

  it('o exemplo do print: R$ 1.450 com R$ 160 sem prazo conta R$ 1.290', () => {
    const c = condicoes([{ valor: 16_000, ate: null }]);
    expect(descontoSemPrazo(c)).toBe(16_000);
    expect(mensalidadeQueConta(145_000, c)).toBe(129_000);
    expect(mensalidadeNaTela(145_000, c)).toEqual({ valor: 129_000, cheia: 145_000, desconto: 16_000, comDesconto: true });
  });

  it('o desconto com prazo não muda o que conta; depois dele, só o sem prazo (o último)', () => {
    expect(mensalidadeQueConta(145_000, condicoes([{ valor: 20_000, ate: '2027-03' }]))).toBe(145_000);
    expect(mensalidadeNaTela(145_000, condicoes([{ valor: 20_000, ate: '2027-03' }])).comDesconto).toBe(false);
    const emSequencia = condicoes([{ valor: 20_000, ate: '2027-03' }, { valor: 10_000, ate: null }]);
    expect(descontoSemPrazo(emSequencia)).toBe(10_000);
    expect(mensalidadeQueConta(145_000, emSequencia)).toBe(135_000);
  });

  it('sem condição, sem mensalidade, ou com o desconto maior que a mensalidade', () => {
    expect(mensalidadeQueConta(145_000, null)).toBe(145_000);
    expect(mensalidadeQueConta(null, condicoes([{ valor: 16_000, ate: null }]))).toBeNull();
    expect(mensalidadeNaTela(null, null)).toEqual({ valor: null, cheia: null, desconto: 0, comDesconto: false });
    // nunca abaixo de zero (o desconto de tudo deixa a mensalidade que conta em zero)
    expect(mensalidadeQueConta(10_000, condicoes([{ valor: 16_000, ate: null }]))).toBe(0);
  });
});

describe('o filtro dos painéis do calendário (o Luan: "Aqui ta aparecendo os painéis pessoais e o \'comercial\' que já foi excluido")', () => {
  const p = (id: string, extra: { ativo?: boolean; donoId?: string | null } = {}) => ({ id, ativo: extra.ativo ?? true, donoId: extra.donoId ?? null });
  const paineis = [p('sup'), p('com'), p('comercial-velho', { ativo: false }), p('luan', { donoId: 'u-luan' }), p('miguel', { donoId: 'u-miguel' })];

  it('a lista: os ativos da equipe e o pessoal de quem olha; o desativado e o pessoal dos outros só se já marcados', () => {
    expect(paineisDoFiltro(paineis, [], 'u-luan').map((x) => x.id)).toEqual(['sup', 'com', 'luan']);
    expect(paineisDoFiltro(paineis, ['miguel', 'comercial-velho'], 'u-luan').map((x) => x.id)).toEqual(['sup', 'com', 'comercial-velho', 'luan', 'miguel']);
    expect(pessoaisDosOutros(paineis, 'u-luan')).toEqual(['miguel']);
  });

  const evento = (id: string, paineisDoEvento: string[], pessoas: string[] = []): EventoDoCalendario => ({
    id, titulo: id, tipoId: 'reuniao', paineis: paineisDoEvento, pessoas, clienteId: null, clienteNome: null, chamadoId: null, chamadoCodigo: null,
    inicio: '2026-12-01', fim: '2026-12-01', diaInteiro: false, horaInicio: '10:00', horaFim: '11:00', local: '', observacao: '', situacao: 'agendado',
    lembretes: [], lembrarQuem: 'pessoas', repeticao: null, criadoPor: null, criadoEm: '2026-12-01T00:00:00.000Z', alteradoPor: null, alteradoEm: '2026-12-01T00:00:00.000Z',
  });
  const eventos = [evento('do-suporte', ['sup']), evento('so-do-miguel', ['miguel']), evento('miguel-comigo', ['miguel'], ['u-luan']), evento('miguel-e-suporte', ['miguel', 'sup']), evento('velho', ['comercial-velho'])];

  it('nada marcado: o evento que está só no pessoal de outra pessoa sai (a não ser o que tem você); o do desativado continua', () => {
    const f = { ...FILTRO_DO_CALENDARIO_VAZIO, pessoaisDosOutros: pessoaisDosOutros(paineis, 'u-luan'), eu: 'u-luan' };
    expect(filtrarEventos(eventos, f).map((e) => e.id)).toEqual(['do-suporte', 'miguel-comigo', 'miguel-e-suporte', 'velho']);
    // sem a regra (o Meu dia, a ficha do chamado), tudo o que a pessoa vê
    expect(filtrarEventos(eventos, FILTRO_DO_CALENDARIO_VAZIO)).toHaveLength(5);
    // marcado um painel, valem os marcados (como antes)
    expect(filtrarEventos(eventos, { ...f, paineis: ['sup'] }).map((e) => e.id)).toEqual(['do-suporte', 'miguel-e-suporte']);
  });
});

describe('os prazos dos chamados no calendário (o Luan: "quero que tenha uma opção \'prazos chamados\'")', () => {
  // segunda a sexta, das 8h às 18h (a semana de 30/11/2026 não tem feriado)
  const a = AJUSTES_PRAZOS_PADRAO;
  const base = (extra: Partial<BaseDoPrazo> = {}): BaseDoPrazo => ({
    criadoEm: em('2026-11-30', '09:00').toISOString(), resolvidoEm: null, esperas: [], contaPrazo: true, assuntoId: 'a1', prazoSolucao: 120, ...extra,
  });

  it('o que corre: quando vai vencer (a conta do quadro); o perto de vencer', () => {
    expect(quandoVenceOPrazo(base(), a, em('2026-11-30', '09:30'))).toEqual({ vence: em('2026-11-30', '11:00'), situacao: 'no_prazo' });
    expect(quandoVenceOPrazo(base(), a, em('2026-11-30', '10:45'))?.situacao).toBe('perto');
    // aberto na sexta às 17h, 2 h úteis: 1 h na sexta e 1 h na segunda (o sábado e o domingo não abrem)
    expect(quandoVenceOPrazo(base({ criadoEm: em('2026-12-04', '17:00').toISOString() }), a, em('2026-12-04', '17:30'))?.vence).toEqual(em('2026-12-07', '09:00'));
  });

  it('o vencido: quando venceu — as esperas do cliente empurram; o parado e o resolvido não entram', () => {
    expect(quandoVenceOPrazo(base(), a, em('2026-11-30', '15:00'))).toEqual({ vence: em('2026-11-30', '11:00'), situacao: 'vencido' });
    // meia hora esperando o cliente antes de vencer: vence meia hora depois
    const meiaHora = [{ tipo: 'cliente' as const, motivo: null, inicio: em('2026-11-30', '09:30').toISOString(), fim: em('2026-11-30', '10:00').toISOString(), porId: null }];
    expect(quandoVenceOPrazo(base({ esperas: meiaHora }), a, em('2026-11-30', '15:00'))?.vence).toEqual(em('2026-11-30', '11:30'));
    // duas esperas, a segunda logo depois de onde venceria sem ela: as duas empurram
    const duas = [...meiaHora, { tipo: 'cliente' as const, motivo: null, inicio: em('2026-11-30', '11:15').toISOString(), fim: em('2026-11-30', '13:15').toISOString(), porId: null }];
    expect(quandoVenceOPrazo(base({ esperas: duas }), a, em('2026-11-30', '17:00'))?.vence).toEqual(em('2026-11-30', '13:30'));
    // a espera longa que começa a um minuto de vencer: falta 1 minuto quando ela acaba (no dia seguinte, às 17h)
    const longa = [{ tipo: 'cliente' as const, motivo: null, inicio: em('2026-11-30', '10:59').toISOString(), fim: em('2026-12-01', '17:00').toISOString(), porId: null }];
    expect(quandoVenceOPrazo(base({ esperas: longa }), a, em('2026-12-02', '09:00'))?.vence).toEqual(em('2026-12-01', '17:01'));
    // esperando a operadora, o prazo continua
    const operadora = [{ tipo: 'operadora' as const, motivo: null, inicio: em('2026-11-30', '09:30').toISOString(), fim: null, porId: null }];
    expect(quandoVenceOPrazo(base({ esperas: operadora }), a, em('2026-11-30', '15:00'))?.vence).toEqual(em('2026-11-30', '11:00'));
    // parado esperando o cliente (antes de vencer): sem hora para vencer
    const parado = [{ tipo: 'cliente' as const, motivo: null, inicio: em('2026-11-30', '10:30').toISOString(), fim: null, porId: null }];
    expect(quandoVenceOPrazo(base({ esperas: parado }), a, em('2026-11-30', '15:00'))).toBeNull();
    expect(quandoVenceOPrazo(base({ resolvidoEm: em('2026-11-30', '10:00').toISOString() }), a, em('2026-11-30', '15:00'))).toBeNull();
    expect(quandoVenceOPrazo(base({ prazoSolucao: null }), a, em('2026-11-30', '15:00'))).toBeNull();
    expect(quandoVenceOPrazo(base({ contaPrazo: false }), a, em('2026-11-30', '15:00'))).toBeNull();
  });

  it('o prazo escrito no chamado (2.4.11): o dia escrito, vencido ou não', () => {
    const escrito = base({ prazoManual: true, prazoEscrito: em('2026-12-02', '18:00').toISOString() });
    expect(quandoVenceOPrazo(escrito, a, em('2026-12-01', '10:00'))).toEqual({ vence: em('2026-12-02', '18:00'), situacao: 'no_prazo' });
    expect(quandoVenceOPrazo(escrito, a, em('2026-12-03', '10:00'))).toEqual({ vence: em('2026-12-02', '18:00'), situacao: 'vencido' });
    expect(quandoVenceOPrazo(base({ prazoManual: true, prazoEscrito: null }), a, em('2026-12-01', '10:00'))).toBeNull();
  });

  const chamado = (codigo: string, b: BaseDoPrazo, extra: Partial<ChamadoParaOsPrazos> = {}): ChamadoParaOsPrazos => ({
    id: codigo.toLowerCase(), codigo, titulo: `Título de ${codigo}`, painelId: 'sup', responsavelId: null, responsavel: null, cliente: null, base: b, ...extra,
  });

  it('a lista do período, em ordem de quando vence, com o dia e a hora de Brasília', () => {
    const lista = prazosDoCalendario([
      chamado('SUP-3', base({ criadoEm: em('2026-12-04', '17:00').toISOString() }), { responsavelId: 'u-lucio', responsavel: 'Lúcio', cliente: 'Clínica Aurora' }),
      chamado('SUP-1', base()),
      chamado('SUP-2', base({ prazoManual: true, prazoEscrito: em('2026-12-20', '10:00').toISOString() })),
    ], a, '2026-11-30', '2026-12-06', em('2026-12-04', '17:30'));
    expect(lista.map((p) => [p.codigo, p.dia, p.hora, p.situacao])).toEqual([['SUP-1', '2026-11-30', '11:00', 'vencido']]);
    // a semana seguinte: o da sexta vence na segunda, às 9h
    const seguinte = prazosDoCalendario([chamado('SUP-3', base({ criadoEm: em('2026-12-04', '17:00').toISOString() }))], a, '2026-12-07', '2026-12-13', em('2026-12-04', '17:30'));
    expect(seguinte).toMatchObject([{ codigo: 'SUP-3', dia: '2026-12-07', hora: '09:00', situacao: 'no_prazo', escrito: false, vence: em('2026-12-07', '09:00').toISOString() }]);
    expect(textoDoPrazoNoCalendario(seguinte[0]!)).toBe('Vence às 09:00');
    expect(textoDoPrazoNoCalendario({ hora: '11:00', situacao: 'vencido', escrito: true })).toBe('Venceu às 11:00 (o prazo escrito no chamado)');
  });

  it('o "Só os meus" e a busca', () => {
    const p = (codigo: string, responsavelId: string | null, cliente: string | null): PrazoNoCalendario => ({
      chamadoId: codigo, codigo, titulo: 'Ramal sem áudio', painelId: 'sup', vence: '', dia: '2026-12-01', hora: '10:00', situacao: 'no_prazo', escrito: false,
      responsavelId, responsavel: responsavelId ? 'Lúcio Andrade' : null, cliente,
    });
    const todos = [p('SUP-1', 'u-lucio', 'Clínica Aurora'), p('SUP-2', null, 'Hotel Beira Mar')];
    expect(filtrarPrazos(todos, { pessoa: 'u-lucio', busca: '' }).map((x) => x.codigo)).toEqual(['SUP-1']);
    expect(filtrarPrazos(todos, { pessoa: null, busca: 'beira' }).map((x) => x.codigo)).toEqual(['SUP-2']);
    expect(filtrarPrazos(todos, { pessoa: null, busca: 'sup-1' }).map((x) => x.codigo)).toEqual(['SUP-1']);
    expect(filtrarPrazos(todos, { pessoa: null, busca: 'lucio' }).map((x) => x.codigo)).toEqual(['SUP-1']);
  });

  it('na Semana, o prazo fica ao lado do evento que se encontra com ele', () => {
    const evento = { id: 'e1', inicio: '2026-12-01', fim: '2026-12-01', diaInteiro: false, horaInicio: '14:00', horaFim: '15:00' } as EventoDoCalendario;
    const prazo = { chamadoId: 'x', codigo: 'SUP-9', dia: '2026-12-01', hora: '14:30' } as PrazoNoCalendario;
    const longe = { chamadoId: 'y', codigo: 'SUP-8', dia: '2026-12-01', hora: '17:00' } as PrazoNoCalendario;
    const r = arrumarNoDiaComPrazos([evento], [prazo, longe, { ...prazo, chamadoId: 'z', dia: '2026-12-02' }], '2026-12-01');
    expect(r.map((x) => [x.item.evento?.id ?? x.item.prazo?.codigo, x.inicio, x.fim, x.coluna, x.colunas])).toEqual([
      ['e1', 14 * 60, 15 * 60, 0, 2], ['SUP-9', 14 * 60 + 30, 15 * 60, 1, 2], ['SUP-8', 17 * 60, 17 * 60 + 30, 0, 1],
    ]);
  });

  it('o pedido da tela: os painéis numa linha, até 62 dias', () => {
    expect(PrazosDoCalendarioSchema.parse({ de: '2026-11-30', ate: '2026-12-06', paineis: 'sup, dev,,sup' }).paineis).toEqual(['sup', 'dev']);
    expect(PrazosDoCalendarioSchema.parse({ de: '2026-11-30', ate: '2026-12-06' }).paineis).toEqual([]);
    expect(PrazosDoCalendarioSchema.safeParse({ de: '2026-11-30', ate: '2027-03-06', paineis: 'sup' }).success).toBe(false);
    expect(PrazosDoCalendarioSchema.safeParse({ de: '2026-12-06', ate: '2026-11-30', paineis: 'sup' }).success).toBe(false);
  });
});

describe('a ativação é uma só (o Luan, em 02/12: "aqui a ativação eu n divido entre produtos, é uma ativação para todos os produtos")', () => {
  it('a do pedido de abrir: a única; a de cada produto (da tela de antes de atualizar) vira a soma; sem nada, nada', () => {
    expect(ativacaoDoPedido({ ativacao: 300_000 })).toBe(300_000);
    expect(ativacaoDoPedido({ ativacao: null })).toBeNull();
    expect(ativacaoDoPedido({})).toBeUndefined();
    // a tela de antes: a única nula e a de cada produto
    expect(ativacaoDoPedido({ ativacao: null, ativacoesDosProdutos: { chat: 0, pbx: 300_000 } })).toBe(300_000);
    expect(ativacaoDoPedido({ ativacoesDosProdutos: { chat: 100_000, pbx: 200_000 } })).toBe(300_000);
    // a de cada produto vazia: vale a única (ou nada)
    expect(ativacaoDoPedido({ ativacao: 50_000, ativacoesDosProdutos: {} })).toBe(50_000);
    expect(ativacaoDoPedido({ ativacoesDosProdutos: {} })).toBeUndefined();
    // a única manda quando vêm as duas
    expect(ativacaoDoPedido({ ativacao: 250_000, ativacoesDosProdutos: { pbx: 1 } })).toBe(250_000);
    // no Abrir, a de cada produto acima do máximo é recusada; no Alterar, ela fica de fora (a tela de antes mandaria só a do
    // produto mexido, e a soma apagaria a ativação de verdade)
    expect(ChamadoCriarSchema.safeParse({ painelId: 'p', ativacoesDosProdutos: { a: MAX_VALOR_EM_CENTAVOS, b: 1 } }).success).toBe(false);
    expect(ChamadoAlterarSchema.parse({ ativacoesDosProdutos: { a: 1 } })).not.toHaveProperty('ativacoesDosProdutos');
  });

  it('a mensalidade por produto continua: o total, e um total diferente da soma é recusado', () => {
    const r = valorPorProduto({ produtos: ['chat', 'pbx'], valores: {}, valor: null }, { valores: { chat: 66_250, pbx: 56_250 } });
    expect(r).toEqual({ ok: true, produtos: ['chat', 'pbx'], valores: { chat: 66_250, pbx: 56_250 }, valor: 122_500 });
    expect(valorPorProduto({ produtos: ['chat', 'pbx'], valores: { chat: 66_250, pbx: 56_250 }, valor: 122_500 }, { valor: 100_000 })).toEqual({ ok: false, erro: VALOR_E_A_SOMA });
  });
});
