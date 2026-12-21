/**
 * A prévia do calendário (demo-calendario.ts, 2.0.1) vale igual ao servidor: estes testes passam pela
 * mesma `demoApi` que a página publicada usa, entrando como as pessoas da prévia. O Suporte e o
 * Desenvolvimento são de todos; o Administrativo, da Marina e da Camila; o Comercial, da Camila e do Diego.
 */
import { describe, expect, it, vi } from 'vitest';
import { hojeNoCalendario, quemEstaFora, somarDias, TIPOS_DE_EVENTO_PADRAO, type EventoDoCalendario } from '@gestor/shared';
import { demoApi } from './demo.js';
import { ApiError } from './types.js';

const api = demoApi.calendario;
const SENHA_DA_PREVIA = 'demo';
type Quem = 'admin' | 'tecnico' | 'operador' | 'leitor' | 'bruno' | 'camila' | 'diego';
async function entrar(quem: Quem) {
  await demoApi.auth.logout();
  return (await demoApi.auth.login(`${quem}@gestor.local`, SENHA_DA_PREVIA)).user!;
}
async function erroDe(p: Promise<unknown>): Promise<ApiError> {
  try { await p; } catch (e) { if (e instanceof ApiError) return e; throw e; }
  throw new Error('Era para dar erro, e passou.');
}
const hoje = hojeNoCalendario();
const todos = () => api.eventos(somarDias(hoje, -40), somarDias(hoje, 40));
const titulos = async () => (await todos()).map((e) => e.titulo).sort();
const peloTitulo = async (t: string) => (await todos()).find((e) => e.titulo === t)!;
const gravavel = (e: EventoDoCalendario) => ({
  titulo: e.titulo, tipoId: e.tipoId, paineis: e.paineis, pessoas: e.pessoas, clienteId: e.clienteId, chamadoId: e.chamadoId, inicio: e.inicio, fim: e.fim,
  diaInteiro: e.diaInteiro, horaInicio: e.horaInicio, horaFim: e.horaFim, local: e.local, observacao: e.observacao, situacao: e.situacao,
  lembretes: e.lembretes, lembrarQuem: e.lembrarQuem,
});

describe('os exemplos e quem vê o quê', () => {
  it('os exemplos nascem pelas regras do servidor (nenhum recusado)', async () => {
    const aviso = vi.spyOn(console, 'warn');
    await entrar('admin');
    // 17 avulsos e 2 que se repetem (2.4.6): o alinhamento do suporte toda semana e o fechamento do mês todo mês
    const eventos = await todos();
    expect(eventos.filter((e) => !e.repeticao)).toHaveLength(17);
    expect([...new Set(eventos.filter((e) => e.repeticao).map((e) => e.titulo))].sort()).toEqual(['Alinhamento da semana do suporte', 'Fechamento do mês com o financeiro']);
    const alinhamento = eventos.filter((e) => e.titulo === 'Alinhamento da semana do suporte').map((e) => e.inicio).sort();
    expect(alinhamento.every((d, i) => i === 0 || d === somarDias(alinhamento[i - 1]!, 7))).toBe(true);
    expect(aviso.mock.calls.filter((c) => String(c[0]).includes('calendário'))).toEqual([]);
    aviso.mockRestore();
  });

  it('cada um vê os painéis de que participa (a Implantação, 2.3, é de todos); o Luan (cuida dos chamados) vê todos', async () => {
    const nomes = async () => (await api.opcoes()).paineis.map((p) => p.sigla);
    await entrar('admin');
    expect(await nomes()).toEqual(['SUP', 'DEV', 'ADM', 'COM', 'IMP']);
    await entrar('tecnico');
    expect(await nomes()).toEqual(['SUP', 'DEV', 'IMP']);
    expect(await titulos()).not.toContain('Folga — Diego Farias');
    expect(await titulos()).not.toContain('Home office — Marina Costa');
    await entrar('operador');
    expect(await nomes()).toEqual(['SUP', 'DEV', 'ADM', 'IMP']);
    expect(await titulos()).toContain('Home office — Marina Costa');
    expect(await titulos()).not.toContain('Visita comercial — Construtora Horizonte');
    await entrar('diego');
    expect(await nomes()).toEqual(['SUP', 'DEV', 'COM', 'IMP']);
    expect(await titulos()).toContain('Visita comercial — Construtora Horizonte');
    expect(await titulos()).not.toContain('Fechamento do mês com o financeiro');
    await entrar('admin');
    const doAdmin = (await todos()).length;
    await entrar('camila');
    expect((await todos()).length).toBe(doAdmin);
    // o Leitor vê, não mexe
    await entrar('leitor');
    const ol = await api.opcoes();
    expect([ol.paineis.map((p) => p.sigla), ol.podeEditar, ol.podeCuidar]).toEqual([['SUP', 'DEV', 'IMP'], false, false]);
  });

  it('hoje, fora do escritório: cada um vê quem está fora nas equipes que vê', async () => {
    const fora = async () => quemEstaFora(await api.eventos(hoje, hoje), (await api.opcoes()).tipos, hoje).map((f) => `${f.tipo.nome}: ${f.pessoas.length}`);
    await entrar('tecnico');
    expect(await fora()).toEqual(['Home office: 1']);
    await entrar('admin');
    expect(await fora()).toEqual(['Home office: 1', 'Folga: 1']);
  });
});

describe('mexer no calendário', () => {
  it('o painel que não é da pessoa é recusado; quem edita não tira o evento de um painel que não vê', async () => {
    const marina = await entrar('operador');
    const op = await api.opcoes();
    const com = 'painel-comercial';
    expect((await erroDe(api.criar({ titulo: 'Teste', tipoId: 'reuniao', paineis: [com], inicio: hoje, fim: hoje }))).message)
      .toBe('O painel Comercial não é seu: escolha um dos painéis que você vê.');
    // a folga da Camila é do Administrativo e do Comercial: a Marina troca o Administrativo pelo Suporte, e o Comercial fica
    const folga = await peloTitulo('Folga — Camila Duarte');
    const r = await api.alterar(folga.id, { ...gravavel(folga), paineis: ['painel-suporte'], observacao: 'Combinado com a Marina.' });
    expect(r.paineis).toEqual(['painel-suporte', com]);
    expect(r.alteradoPor).toBe(marina.name);
    // a pessoa do evento vê um dos painéis dele
    const diego = op.pessoas.find((p) => p.nome === 'Diego Farias')!.id;
    expect((await erroDe(api.criar({ titulo: 'Reunião do ADM', tipoId: 'reuniao', paineis: ['painel-administrativo'], pessoas: [diego], inicio: hoje, fim: hoje }))).message)
      .toBe('Diego Farias não vê nenhum dos painéis do evento: inclua o painel dela ou tire a pessoa.');
    expect((await api.criar({ titulo: 'Reunião do ADM', tipoId: 'reuniao', paineis: ['painel-administrativo', 'painel-suporte'], pessoas: [diego], inicio: hoje, fim: hoje })).pessoas).toEqual([diego]);
  });

  it('o evento que a pessoa não vê não existe para ela; o Leitor não muda nada', async () => {
    await entrar('admin');
    const fechamento = await peloTitulo('Fechamento do mês com o financeiro');
    await entrar('tecnico');
    expect((await erroDe(api.remover(fechamento.id))).status).toBe(404);
    expect((await erroDe(api.situacao(fechamento.id, 'feito'))).status).toBe(404);
    await entrar('leitor');
    expect((await erroDe(api.criar({ titulo: 'x', tipoId: 'visita', paineis: ['painel-suporte'], inicio: hoje, fim: hoje }))).status).toBe(403);
  });

  it('feito, cancelado, a lixeira e o restaurar da Administração (com a auditoria)', async () => {
    await entrar('operador');
    const reuniao = await peloTitulo('Reunião do ADM');
    expect((await api.situacao(reuniao.id, 'feito')).situacao).toBe('feito');
    await api.remover(reuniao.id);
    expect(await titulos()).not.toContain('Reunião do ADM');
    await entrar('admin');
    const lixo = (await demoApi.admin.trash()).find((x) => x.id === reuniao.id);
    expect(lixo).toMatchObject({ type: 'calendarEvent', label: expect.stringContaining('· Reunião do ADM') });
    await demoApi.admin.restore('calendarEvent', reuniao.id);
    expect(await titulos()).toContain('Reunião do ADM');
    const resumos = (await demoApi.admin.audit({ entityType: 'calendar_event', pageSize: 50 })).items.map((a) => a.summary);
    expect(resumos.slice(0, 3)).toEqual([
      expect.stringMatching(/^Restaurou o evento do calendário "Reunião do ADM" \(\d\d\/\d\d\) da lixeira$/),
      expect.stringMatching(/^Mandou para a lixeira do calendário: "Reunião do ADM" \(Reunião, \d\d\/\d\d\)$/),
      expect.stringMatching(/^Marcou como feito no calendário: "Reunião do ADM"/),
    ]);
  });

  it('os tipos: só quem cuida; o tipo com evento desativa (não sai)', async () => {
    const tipos = TIPOS_DE_EVENTO_PADRAO.map((t) => ({ ...t }));
    await entrar('operador');
    expect((await erroDe(api.salvarTipos(tipos))).status).toBe(403);
    await entrar('admin');
    expect((await erroDe(api.salvarTipos(tipos.filter((t) => t.id !== 'visita')))).message).toBe('Visita já tem eventos: desative em vez de tirar.');
    const r = await api.salvarTipos(tipos.map((t) => (t.id === 'visita' ? { ...t, ativo: false } : t)));
    expect(r.tipos.find((t) => t.id === 'visita')?.ativo).toBe(false);
    expect((await erroDe(api.criar({ titulo: 'Visita', tipoId: 'visita', paineis: ['painel-suporte'], inicio: hoje, fim: hoje }))).message).toBe('O tipo Visita foi desativado: escolha outro.');
    await api.salvarTipos(tipos);
  });
});

describe('os lembretes na prévia (2.0.2), como no servidor', () => {
  const lembretesNoSininho = async () => (await demoApi.atendimento.avisos()).itens.filter((a) => a.tipo === 'lembrete');

  it('os exemplos já trazem o lembrete que saiu (o Luan, do retorno da Clínica Aurora); os tipos, os lembretes deles', async () => {
    await entrar('admin');
    const ev = await peloTitulo('Retorno — Clínica Aurora (o ramal da recepção)');
    expect([ev.lembretes, ev.lembrarQuem]).toEqual([[120, 15], 'pessoas']);
    const [l] = (await lembretesNoSininho()).filter((a) => a.evento?.id === ev.id);
    expect(l).toMatchObject({ lido: false, chamado: null, evento: { id: ev.id, inicio: ev.inicio }, texto: expect.stringMatching(/^Lembrete: Retorno — Clínica Aurora \(o ramal da recepção\), (hoje|amanhã), /) });
    expect((await api.opcoes()).tipos.find((t) => t.id === 'visita')!.lembretes).toEqual(TIPOS_DE_EVENTO_PADRAO.find((t) => t.id === 'visita')!.lembretes);
    // a visita dos exemplos veio com os lembretes do tipo
    expect((await peloTitulo('Visita técnica — Hospital Vale Verde')).lembretes).toEqual([1440, 60]);
  });

  it('o relógio da prévia manda na hora, uma vez, para as pessoas do evento', async () => {
    const luan = await entrar('admin');
    const dia = somarDias(hoje, 10);
    const e = await api.criar({ titulo: 'Reunião de teste dos lembretes', tipoId: 'reuniao', paineis: ['painel-suporte'], pessoas: [luan.id], inicio: dia, fim: dia, diaInteiro: false, horaInicio: '09:00', horaFim: '10:00', lembretes: [1440] });
    expect(e.lembretes).toEqual([1440]);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // um dia antes, às 09:01 (12:01 em UTC)
      vi.setSystemTime(new Date(`${somarDias(dia, -1)}T12:01:00Z`));
      const doEvento = async () => (await lembretesNoSininho()).filter((a) => a.evento?.id === e.id);
      expect((await doEvento()).map((a) => a.texto)).toEqual([`Lembrete: Reunião de teste dos lembretes, amanhã, ${dia.slice(8, 10)}/${dia.slice(5, 7)}, às 09:00`]);
      vi.setSystemTime(new Date(`${somarDias(dia, -1)}T12:05:00Z`));
      expect(await doEvento()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});


describe('o aviso de que o evento entrou na prévia (2.0.2), como no servidor', () => {
  const doAviso = async (id: string) => (await demoApi.atendimento.avisos()).itens.filter((a) => a.tipo === 'evento_novo' && a.evento?.id === id);

  it('as pessoas do evento recebem na hora; quem pôs, não; sem pedir, ninguém', async () => {
    const luan = await entrar('admin');
    const marina = (await api.opcoes()).pessoas.find((p) => p.nome.startsWith('Marina'))!;
    const dia = somarDias(hoje, 12);
    const com = await api.criar({ titulo: 'Visita com aviso', tipoId: 'visita', paineis: ['painel-suporte'], pessoas: [luan.id, marina.id], inicio: dia, fim: dia, lembretes: [], avisar: 'pessoas' });
    const sem = await api.criar({ titulo: 'Visita sem aviso', tipoId: 'visita', paineis: ['painel-suporte'], pessoas: [luan.id, marina.id], inicio: dia, fim: dia, lembretes: [] });
    expect(await doAviso(com.id)).toEqual([]);
    await entrar('operador');
    const [a] = await doAviso(com.id);
    expect(a).toMatchObject({ lido: false, chamado: null, texto: expect.stringMatching(/^Luan França pôs no calendário: Visita com aviso, /), evento: { id: com.id, inicio: dia } });
    expect(await doAviso(sem.id)).toEqual([]);
    // todos que veem: o Desenvolvimento é de todos (o Lúcio recebe, o Luan não)
    await entrar('admin');
    const todos = await api.criar({ titulo: 'Reunião do Desenvolvimento', tipoId: 'reuniao', paineis: ['painel-desenvolvimento'], inicio: dia, fim: dia, lembretes: [], avisar: 'paineis' });
    expect(await doAviso(todos.id)).toEqual([]);
    await entrar('tecnico');
    expect(await doAviso(todos.id)).toHaveLength(1);
  });
});

describe('repetir na prévia (2.4.6), como o servidor', () => {
  it('toda semana até uma data; só este; este e os próximos; a lixeira junta as datas', async () => {
    await entrar('admin');
    const ate = somarDias(hoje, 7 * 4);
    const e = await api.criar({ titulo: 'Ronda da prévia', tipoId: 'reuniao', paineis: ['painel-suporte'], inicio: hoje, fim: hoje, diaInteiro: false, horaInicio: '09:00', horaFim: '09:30', repetir: { frequencia: 'semanal', ate } });
    expect(e.repeticao).toMatchObject({ frequencia: 'semanal', ate, ancora: hoje });
    const daSerie = async () => (await api.eventos(somarDias(hoje, -1), somarDias(hoje, 60))).filter((x) => x.repeticao?.serieId === e.repeticao!.serieId).sort((a, b) => a.inicio.localeCompare(b.inicio));
    expect((await daSerie()).map((x) => x.inicio)).toEqual([0, 1, 2, 3, 4].map((k) => somarDias(hoje, 7 * k)));
    const terceiro = (await daSerie())[2]!;
    await api.alterar(terceiro.id, { ...gravavel(terceiro), titulo: 'Ronda (só esta)', escopo: 'este' });
    expect((await daSerie()).map((x) => x.titulo).filter((t) => t === 'Ronda (só esta)')).toHaveLength(1);
    const segundo = (await daSerie())[1]!;
    await api.alterar(segundo.id, { ...gravavel(segundo), horaInicio: '14:00', horaFim: '15:00', escopo: 'proximos', repetir: { frequencia: 'semanal', ate } });
    expect((await daSerie()).map((x) => x.horaInicio)).toEqual(['09:00', '14:00', '14:00', '14:00', '14:00']);
    await api.remover((await daSerie())[3]!.id, 'proximos');
    expect(await daSerie()).toHaveLength(3);
    const lixo = (await demoApi.admin.trash()).find((x) => x.label.includes('Ronda da prévia'))!;
    expect(lixo.label).toContain('(2 datas da repetição)');
    await demoApi.admin.restore('calendarEvent', lixo.id);
    expect(await daSerie()).toHaveLength(5);
  });
});

describe('repetir na prévia: a data não troca de dia e a lixeira devolve a repetição (2.4.6)', () => {
  it('outra regra: o cancelado fica no dia dele, e o que sobra não vai para a lixeira', async () => {
    await entrar('admin');
    const e = await api.criar({ titulo: 'Plantão da prévia', tipoId: 'reuniao', paineis: ['painel-suporte'], inicio: hoje, fim: hoje, diaInteiro: false, horaInicio: '08:00', horaFim: '09:00', repetir: { frequencia: 'semanal', ate: null } });
    const daSerie = async () => (await api.eventos(somarDias(hoje, -1), somarDias(hoje, 380))).filter((x) => x.repeticao?.serieId === e.repeticao!.serieId).sort((a, b) => a.inicio.localeCompare(b.inicio));
    const antes = await daSerie();
    await api.situacao(antes[2]!.id, 'cancelado');
    const lixo = (await demoApi.admin.trash()).length;
    await api.alterar(antes[1]!.id, { ...gravavel(antes[1]!), escopo: 'proximos', repetir: { frequencia: 'mensal', ate: null } });
    const depois = await daSerie();
    expect(depois.find((x) => x.id === antes[2]!.id)).toMatchObject({ inicio: antes[2]!.inicio, situacao: 'cancelado' });
    expect(depois.filter((x) => x.situacao === 'agendado').length).toBeLessThan(antes.length / 2);
    expect((await demoApi.admin.trash()).length).toBe(lixo);
  });

  it('restaurar o "este e os próximos" devolve a repetição como era', async () => {
    await entrar('admin');
    const e = await api.criar({ titulo: 'Leitura da prévia', tipoId: 'acao-cliente', paineis: ['painel-suporte'], inicio: hoje, fim: hoje, repetir: { frequencia: 'diaria', ate: null } });
    const daSerie = async () => (await api.eventos(hoje, somarDias(hoje, 30))).filter((x) => x.repeticao?.serieId === e.repeticao!.serieId);
    await api.remover((await daSerie())[5]!.id, 'proximos');
    expect((await daSerie())[0]!.repeticao!.ate).toBe(somarDias(hoje, 4));
    const linha = (await demoApi.admin.trash()).find((x) => x.label.includes('Leitura da prévia'))!;
    await demoApi.admin.restore('calendarEvent', linha.id);
    expect((await daSerie())[0]!.repeticao!.ate).toBeNull();
    expect(await daSerie()).toHaveLength(31);
  });
});


describe('os prazos dos chamados no calendário (2.4.12, o Luan: "quero que tenha uma opção \'prazos chamados\'")', () => {
  it('as opções dizem o tipo e se o painel conta prazo; nada marcado, nada; o Suporte tem os prazos dele, em ordem', async () => {
    await entrar('admin');
    const op = await api.opcoes();
    const sup = op.paineis.find((p) => p.sigla === 'SUP')!;
    const com = op.paineis.find((p) => p.sigla === 'COM')!;
    expect(sup).toMatchObject({ tipo: 'gestao', contaPrazo: true });
    expect(com).toMatchObject({ tipo: 'vendas' });
    const [de, ate] = [somarDias(hoje, -40), somarDias(hoje, 20)];
    expect(await api.prazos(de, ate, [])).toEqual([]);
    const prazos = await api.prazos(de, ate, [sup.id]);
    expect(prazos.length).toBeGreaterThan(0);
    expect(prazos.every((p) => p.painelId === sup.id && p.dia >= de && p.dia <= ate && p.codigo.startsWith('SUP-'))).toBe(true);
    expect(prazos.map((p) => p.vence)).toEqual([...prazos.map((p) => p.vence)].sort());
    expect(new Set(prazos.map((p) => p.situacao)).size).toBeGreaterThanOrEqual(1);
    // o de Vendas não tem prazo; o período longo demais é recusado, como no servidor
    expect(await api.prazos(de, ate, [com.id])).toEqual([]);
    expect((await erroDe(api.prazos(hoje, somarDias(hoje, 90), [sup.id]))).status).toBe(400);
    // quem não vê o painel não recebe (o técnico não vê o Administrativo)
    const adm = op.paineis.find((p) => p.sigla === 'ADM')!;
    await entrar('tecnico');
    expect(await api.prazos(de, ate, [adm.id])).toEqual([]);
  });
});

describe('as sugestões do Chamado ligado na prévia (2.6.3), como o servidor', () => {
  it('pelo começo do código ou pelo nome, do mais novo para o mais antigo, 10 por vez', async () => {
    await entrar('admin');
    const at = demoApi.atendimento;
    const r = await at.sugestoesDeChamado('sup');
    expect(r.itens.length).toBeGreaterThan(0);
    expect(r.itens.length).toBeLessThanOrEqual(10);
    expect(r.itens.every((x) => x.codigo.startsWith('SUP-'))).toBe(true);
    const datas = r.itens.map((x) => x.criadoEm);
    expect(datas).toEqual([...datas].sort().reverse());
    if (r.temMais) {
      const p2 = await at.sugestoesDeChamado('sup', 2);
      expect(p2.itens.every((x) => !r.itens.some((y) => y.id === x.id))).toBe(true);
    }
    // pelo nome: o cliente
    const aurora = await at.sugestoesDeChamado('aurora');
    expect(aurora.itens.length).toBeGreaterThan(0);
    expect(aurora.itens.some((x) => x.cliente?.nome === 'Clínica Aurora')).toBe(true);
    // o código com o número
    const um = r.itens[0]!;
    const n = um.codigo.split('-')[1]!;
    expect((await at.sugestoesDeChamado(`sup ${n}`)).itens.map((x) => x.codigo)).toContain(um.codigo);
  });
});
