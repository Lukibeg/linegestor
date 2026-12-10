/**
 * A prévia do Simulador do Comercial (demo-simulador.ts, 2.0.2) vale igual ao servidor: estes testes passam
 * pela mesma `demoApi` que a página publicada usa, entrando como as pessoas da prévia. A Camila e o Diego são
 * o Comercial (veem e mexem); o Luan cuida dos painéis (os Ajustes); a Marina (Operador) e o Paulo (Leitor)
 * não veem o Comercial.
 */
import { describe, expect, it } from 'vitest';
import { contasDoCenario, duplicarCenario, lerZipSemCompressao, linhaDaTabela, quadroDoLineChat, somarDias, textoDoSePagaEm, textoDosInclusos, type CenarioDaSimulacao } from '@gestor/shared';
import { demoApi } from './demo.js';
import { ApiError } from './types.js';
import { AJUSTES_DO_SIMULADOR_DEMO } from './demo-simulador.js';

const api = demoApi.simulador;
type Quem = 'admin' | 'operador' | 'leitor' | 'camila' | 'diego';
async function entrar(quem: Quem) {
  await demoApi.auth.logout();
  return (await demoApi.auth.login(`${quem}@gestor.local`, 'demo')).user!;
}
async function erroDe(p: Promise<unknown>): Promise<ApiError> {
  try { await p; } catch (e) { if (e instanceof ApiError) return e; throw e; }
  throw new Error('Era para dar erro, e passou.');
}
/** A auditoria (só quem tem a permissão dela lê: entra como o Luan e volta para quem estava). */
async function auditoria(voltar: Quem = 'camila') {
  await entrar('admin');
  // só as do Simulador (a entrada de cada pessoa também vai para a auditoria)
  const a = ((await demoApi.admin.audit({ pageSize: 50 })).items as Array<{ summary: string; entityType: string }>).filter((x) => x.entityType === 'sales_simulation' || x.entityType === 'settings');
  await entrar(voltar);
  return a;
}

describe('os exemplos e quem vê', () => {
  it('quem não tem o Comercial não vê; o Comercial vê e mexe; os Ajustes são de quem cuida', async () => {
    await entrar('operador');
    expect((await erroDe(api.listar())).status).toBe(403);
    await entrar('leitor');
    expect((await erroDe(api.opcoes())).status).toBe(403);
    await entrar('camila');
    expect(await api.opcoes()).toMatchObject({ podeEditar: true, podeCuidar: false, ajustes: { imposto: 6, verde: 35, vermelho: 20, prazo: 12 } });
    await entrar('admin');
    expect(await api.opcoes()).toMatchObject({ podeEditar: true, podeCuidar: true });
  });

  it('as simulações de exemplo, com o sinal de cada uma; os aparelhos da tabela vêm sem valor', async () => {
    await entrar('camila');
    const lista = await api.listar();
    const com = expect.stringMatching(/^COM-\d+$/);
    expect(lista.map((s) => [s.nome, s.cenarios, s.principal.sinal, s.negociacao?.codigo ?? null])).toEqual([
      ['Padaria Estrela — 40 ramais', 3, 'verde', com],
      ['Hotel Beira Mar — URA, filas e LineChat', 1, 'verde', com],
      // sem a Z-API do não oficial (09/12), a Clínica Vida passou de amarelo a verde e a Academia, de vermelho a amarelo
      ['Clínica Vida — LineChat, 5 atendentes', 1, 'verde', null],
      ['Academia Movimento — LineChat, 12 atendentes', 1, 'amarelo', com],
      ['Construtora Horizonte — renovação da telefonia', 1, 'verde', com],
      ['Ótica Visão Clara — 15 ramais', 1, 'verde', com],
      ['Escola Mundo Kids — contraproposta', 1, 'vermelho', com],
    ]);
    // as das ganhas (a margem no relatório) estão ligadas a negociações ganhas
    expect(lista.filter((s) => s.negociacao?.resultado === 'ganho').map((s) => s.nome.split(' — ')[0])).toEqual(['Academia Movimento', 'Construtora Horizonte', 'Ótica Visão Clara']);
    expect(lista.find((s) => s.nome.startsWith('Escola'))!.negociacao!.resultado).toBe('perdido');
    expect(lista.every((s) => s.principal.faltam === 0)).toBe(true);
    const tabela = (await api.opcoes()).ajustes.custos;
    expect(tabela.filter((c) => c.tipo === 'aparelho').every((c) => c.valor === null)).toBe(true);
    // a tabela da Helena (o LineChat) vem de fábrica, com os usuários por faixas
    expect(tabela.find((c) => c.id === 'helena-usuarios')!.faixas).toEqual([{ ate: 3, valor: 0 }, { ate: 20, valor: 1_990 }, { ate: 100, valor: 1_490 }, { ate: null, valor: 1_290 }]);
    // a Clínica Vida: a licença, 5 usuários, 2 canais oficiais e 1 não oficial (o 3º número, sem a Z-API) = R$ 249,50 da Helena por mês
    const vida = await api.ler(lista.find((s) => s.nome.startsWith('Clínica Vida'))!.id);
    expect(contasDoCenario(vida.cenarios[0]!, AJUSTES_DO_SIMULADOR_DEMO).custoMensalFixo).toBe(24_950);
    // a Padaria Estrela: os três cenários lado a lado contam diferente
    const estrela = await api.ler(lista[0]!.id);
    const contas = estrela.cenarios.map((c) => contasDoCenario(c, AJUSTES_DO_SIMULADOR_DEMO));
    expect(estrela.cenarios.map((c) => c.nome)).toEqual(['Comodato, 24 meses', 'Telefones vendidos, 12 meses', '10% de desconto, 36 meses']);
    expect(contas[1]!.vendaDeAparelhos).toBe(40 * 45_000);
    expect(contas[1]!.parcelas).toHaveLength(3);
    expect(textoDoSePagaEm(contas[0]!.sePagaEm)).toMatch(/^em \d+ meses$/);
  });

  it('o LineChat simples (2.0.3): o quadro das quantidades e o total; os contatos ativos e a transcrição são campos (2.4.8)', async () => {
    await entrar('camila');
    const lista = await api.listar();
    const quadro = async (inicio: string) => {
      const s = await api.ler(lista.find((x) => x.nome.startsWith(inicio))!.id);
      const c = s.cenarios[0]!;
      return quadroDoLineChat(c, contasDoCenario(c, AJUSTES_DO_SIMULADOR_DEMO), AJUSTES_DO_SIMULADOR_DEMO)!;
    };
    // a Clínica Vida: 5 usuários, 2 canais oficiais e 1 não oficial = R$ 249,50 (com a licença; o não oficial paga só o número)
    const vida = await quadro('Clínica Vida');
    expect(vida.campos.map((x) => [x.rotulo, x.qtd])).toEqual([
      ['Usuários', 5], ['Canais oficiais', 2], ['Canais não oficiais', 1], ['Agentes de IA', 0], ['Contatos ativos no mês', 0], ['Transcrição de áudio (usuários)', 0],
    ]);
    expect(vida.total).toBe(24_950);
    // a licença traz 3 usuários, 1 canal (oficial ou não) e 5.000 contatos ativos no mês (as faixas de preço zero)
    expect(textoDosInclusos(vida)).toBe('3 usuários, 1 canal (oficial ou não) e 5.000 contatos ativos no mês');
    // a Academia (de antes de 21/10): os 12.000 contatos custam R$ 315,00, no campo dos contatos
    const academia = await quadro('Academia');
    expect(academia.campos.find((x) => x.custoId === 'helena-contatos')).toMatchObject({ qtd: 12_000, custo: 31_500, incluso: false });
    // o Hotel: o quadro só com o LineChat (o PABX fica na lista)
    expect((await quadro('Hotel')).linhas.length).toBe(6);
    // a Padaria Estrela, sem o LineChat: sem quadro
    const estrela = await api.ler(lista.find((x) => x.nome.startsWith('Padaria'))!.id);
    expect(quadroDoLineChat(estrela.cenarios[0]!, contasDoCenario(estrela.cenarios[0]!, AJUSTES_DO_SIMULADOR_DEMO))).toBeNull();
  });

  it('a negociação ligada aparece na ficha dela; quem não tem o Comercial não vê nada', async () => {
    await entrar('diego');
    const hotel = (await api.listar()).find((s) => s.nome.startsWith('Hotel'))!;
    const daFicha = await api.daNegociacao(hotel.negociacao!.id);
    expect(daFicha).toMatchObject([{ id: hotel.id, nome: hotel.nome, cenarios: 1, principal: { sinal: 'verde' } }]);
  });
});

describe('criar, mudar, duplicar e a lixeira (como o servidor)', () => {
  it('a Camila cria a partir de um modelo, liga a uma negociação e muda; a auditoria conta', async () => {
    await entrar('camila');
    const op = await api.opcoes();
    const modelo = op.ajustes.modelos.find((m) => m.nome === 'LineChat (Helena)')!;
    const estrela = (await api.listar()).find((s) => s.nome.startsWith('Padaria'))!;
    const linhas = modelo.linhas.map((l, i) => linhaDaTabela(op.ajustes.custos.find((x) => x.id === l.custoId)!, { id: `l${i}`, qtd: l.qtd }));
    const a: CenarioDaSimulacao = { id: 'a', nome: 'Cenário A', mensalidade: 50_000, ativacao: 45_000, parcelas: 1, prazo: 12, imposto: 6, linhas, produtos: ['linechat'] };
    const nova = await api.criar({ nome: 'Pousada Sol Nascente', negociacaoId: estrela.negociacao!.id, cenarios: [a], principal: 'a' });
    expect(nova).toMatchObject({ nome: 'Pousada Sol Nascente', criadoPor: 'Camila Duarte', negociacao: { codigo: estrela.negociacao!.codigo } });
    expect((await auditoria())[0]!.summary).toBe(`Criou a simulação "Pousada Sol Nascente" (ligada à ${estrela.negociacao!.codigo})`);
    // um segundo cenário, 10% mais barato, e o principal passa a ser ele
    const b = { ...duplicarCenario(a, { id: 'b', nome: 'Cenário B' }), mensalidade: 45_000 };
    const mudada = await api.alterar(nova.id, { nome: 'Pousada Sol Nascente', negociacaoId: null, cenarios: [a, b], principal: 'b' });
    expect(mudada).toMatchObject({ principal: 'b', negociacao: null });
    expect((await auditoria())[0]!.summary).toBe('Mudou a simulação "Pousada Sol Nascente": incluiu o Cenário B; o principal passou a ser o Cenário B; desligou da negociação');
    // o que não fecha: a mesma frase do servidor
    const e = await erroDe(api.alterar(nova.id, { nome: 'Pousada Sol Nascente', negociacaoId: null, cenarios: [{ ...a, prazo: 2, parcelas: 6 }], principal: 'a' }));
    expect(e.status).toBe(400);
    expect((e.details as Array<{ message: string }>)[0]!.message).toBe('Cenário A: a ativação vai em até 2 vezes (o prazo do contrato).');
    // duplicar e mandar para a lixeira; volta pela Administração › Lixeira
    const copia = await api.duplicar(nova.id);
    expect(copia.nome).toBe('Pousada Sol Nascente (cópia)');
    await api.remover(copia.id);
    expect((await api.listar()).some((s) => s.id === copia.id)).toBe(false);
    expect((await erroDe(api.ler(copia.id))).status).toBe(404);
    await entrar('admin');
    const lixo = (await demoApi.admin.trash()).find((x) => x.id === copia.id);
    expect(lixo).toMatchObject({ type: 'salesSimulation', label: 'Simulação · Pousada Sol Nascente (cópia)' });
    await demoApi.admin.restore('salesSimulation', copia.id);
    expect((await api.ler(copia.id)).nome).toBe('Pousada Sol Nascente (cópia)');
    expect((await auditoria('admin'))[0]!.summary).toBe('Restaurou a simulação "Pousada Sol Nascente (cópia)" do Comercial da lixeira');
  });

  it('ligar uma negociação que a pessoa não vê, ou um chamado do Suporte, não dá', async () => {
    await entrar('camila');
    const s = (await api.listar()).find((x) => x.nome.startsWith('Clínica Vida'))!;
    const vida = await api.ler(s.id);
    const corpo = (negociacaoId: string) => ({ nome: vida.nome, negociacaoId, cenarios: vida.cenarios, principal: vida.principal });
    const e = await erroDe(api.alterar(vida.id, corpo('nao-existe')));
    expect(e.message).toBe('Essa negociação não existe ou é de um painel que você não vê: confira o código (COM-12).');
    const sup = await demoApi.atendimento.chamado('SUP-12');
    expect((await erroDe(api.alterar(vida.id, corpo(sup.id)))).status).toBe(400);
    // o Diego não vê o painel de escolhidos de outra pessoa; a Camila vê o Comercial: a negociação do Hotel (do Diego) ela vê
    const hotel = (await api.listar()).find((x) => x.nome.startsWith('Hotel'))!;
    expect(hotel.negociacao).not.toBeNull();
  });

  it('o Leitor do Comercial não existe na prévia; quem só vê o Comercial (sem trabalhar) não cria', async () => {
    await entrar('admin');
    const papeis = await demoApi.admin.roles();
    const so = await demoApi.admin.createRole({ name: 'Só o Comercial', description: 'lê', permissions: ['records.read', 'sales.read'] });
    await demoApi.admin.createUser({ name: 'Rita Lima', email: 'rita@gestor.local', password: 'demo', roleId: so.id });
    expect(papeis.length).toBeGreaterThan(0);
    await demoApi.auth.logout();
    await demoApi.auth.login('rita@gestor.local', 'demo');
    expect((await api.opcoes()).podeEditar).toBe(false);
    expect((await api.listar()).length).toBeGreaterThan(0);
    const e = await erroDe(api.duplicar((await api.listar())[0]!.id));
    expect([e.status, e.message]).toEqual([403, 'Esta ação exige a permissão "tickets.work"']);
  });

  it('os Ajustes: quem cuida grava; a validação e a auditoria do servidor', async () => {
    await entrar('camila');
    const op = await api.opcoes();
    expect((await erroDe(api.salvarAjustes(op.ajustes))).status).toBe(403);
    await entrar('admin');
    const e = await erroDe(api.salvarAjustes({ ...op.ajustes, verde: 10, vermelho: 30 }));
    expect((e.details as Array<{ message: string }>)[0]!.message).toBe('O vermelho começa abaixo do verde: o amarelo fica entre os dois.');
    const r = await api.salvarAjustes({ ...op.ajustes, imposto: 8 });
    expect(r.imposto).toBe(8);
    expect((await auditoria('admin'))[0]!.summary).toBe('Mudou nos Ajustes do Simulador: o imposto de 6% para 8%');
    await api.salvarAjustes({ ...op.ajustes, imposto: 6 });
  });
});

describe('a principal da negociação preenche o card (2.3, como o servidor)', () => {
  it('o salvamento da principal põe os valores no card, sem linha no histórico; a cópia só depois do "Tornar a principal"', async () => {
    await entrar('camila');
    const op = await api.opcoes();
    const idDo = (codigo: string) => op.produtos.find((x) => x.codigo === codigo)!.id;
    const hotel = (await api.listar()).find((x) => x.nome.startsWith('Hotel'))!;
    const neg = hotel.negociacao!.id;
    const antes = await demoApi.atendimento.chamado(neg);
    // a de exemplo ainda está com R$ 1.580 (a conta refeita pede R$ 1.690: R$ 1.190 do LinePBX e R$ 500 do LineChat)
    expect(antes.valor).toBe(158_000);
    const s = await api.ler(hotel.id);
    expect(s.principalDaNegociacao).toBe(true);
    const salva = await api.alterar(s.id, { nome: s.nome, negociacaoId: s.negociacaoId, cenarios: s.cenarios, principal: s.principal });
    expect(salva.levouParaANegociacao).toBe(true);
    const f = await demoApi.atendimento.chamado(neg);
    expect(f).toMatchObject({ valor: 169_000, valoresDosProdutos: { [idDo('linepbx')]: 119_000, [idDo('linechat')]: 50_000 } });
    // a ativação é uma só, a do cenário (2.4.12): o preço por produto só tem a mensalidade, e a ativação vai inteira para o card
    expect(s.cenarios[0]!.porProduto).toEqual([{ produto: 'linepbx', mensalidade: 119_000 }, { produto: 'linechat', mensalidade: 50_000 }]);
    expect(f.ativacao).toBe(contasDoCenario(s.cenarios[0]!, AJUSTES_DO_SIMULADOR_DEMO).entradaTotal);
    expect(f.historico.length).toBe(antes.historico.length);
    // a cópia não é a principal: mudar nela não mexe no card
    const copia = await api.duplicar(s.id);
    expect(copia.principalDaNegociacao).toBe(false);
    const c0 = copia.cenarios[0]!;
    const barata = { ...c0, porProduto: c0.porProduto!.map((x) => ({ ...x, mensalidade: x.produto === 'linepbx' ? 99_000 : 40_000 })) };
    expect((await api.alterar(copia.id, { nome: copia.nome, negociacaoId: neg, cenarios: [barata], principal: copia.principal })).levouParaANegociacao).toBe(false);
    expect((await demoApi.atendimento.chamado(neg)).valor).toBe(169_000);
    // marcar a cópia: os valores dela vão para o card; a ficha mostra a principal primeiro
    const t = await api.tornarPrincipal(copia.id);
    expect(t).toMatchObject({ principalDaNegociacao: true, levouParaANegociacao: true });
    expect((await demoApi.atendimento.chamado(neg)).valor).toBe(139_000);
    expect((await api.daNegociacao(neg)).map((x) => [x.id, x.principalDaNegociacao])).toEqual([[copia.id, true], [s.id, false]]);
    expect((await auditoria())[0]!.summary).toBe(`Marcou a simulação "${copia.nome}" como a principal da ${hotel.negociacao!.codigo}`);
    // a principal na lixeira: a outra volta a ser a principal, e o card fica como está
    await api.remover(copia.id);
    expect((await api.ler(s.id)).principalDaNegociacao).toBe(true);
    expect((await demoApi.atendimento.chamado(neg)).valor).toBe(139_000);
  });
});

describe('a margem no relatório do Comercial (a prévia)', () => {
  it('as ganhas do período com simulação: no total e por produto', async () => {
    await entrar('camila');
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    // os últimos 28 dias (e não o mês: no primeiro dia do mês ainda não há ganha nele — as de exemplo acabaram de 1 a 27 dias atrás)
    const r = await demoApi.atendimento.relatorioDeVendas({ painel: 'COM', de: somarDias(hoje, -28), ate: hoje });
    expect(r.margem).not.toBeNull();
    const m = r.margem!;
    expect(m.comSimulacao).toBeGreaterThanOrEqual(1);
    expect(m.comSimulacao).toBeLessThanOrEqual(m.ganhas);
    expect(m.geral.qtd).toBe(m.comSimulacao);
    // cada produto com as ganhas dele (a que tem dois produtos conta nos dois); sem o "por vendedor"
    expect(m.porProduto.length).toBeGreaterThanOrEqual(1);
    expect(m.porProduto.every((g) => g.qtd >= 1 && g.qtd <= m.comSimulacao)).toBe(true);
    expect('porVendedor' in m).toBe(false);
  });
});

describe('o Excel (a prévia)', () => {
  it('a mesma planilha do servidor: uma folha por cenário e a "Lado a lado"; a auditoria conta; sem o Comercial, não', async () => {
    await entrar('camila');
    const estrela = (await api.listar()).find((s) => s.nome.startsWith('Padaria Estrela'))!;
    const r = await api.planilha(estrela.id);
    expect(r.nome).toMatch(/^simulacao-padaria-estrela-40-ramais-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const workbook = new TextDecoder().decode(lerZipSemCompressao(r.bytes).get('xl/workbook.xml'));
    const s = await api.ler(estrela.id);
    expect([...workbook.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual(['Lado a lado', ...s.cenarios.map((c) => c.nome)]);
    expect((await auditoria())[0]!.summary).toBe('Exportou a simulação "Padaria Estrela — 40 ramais" para o Excel');
    await entrar('operador');
    expect((await erroDe(api.planilha(estrela.id))).status).toBe(403);
  });
});
