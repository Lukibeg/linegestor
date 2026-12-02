/**
 * Patch 2.4.12 (decisão 0067), os pedidos do Luan de 01/12:
 *
 *  - os papéis com "0 usuário(s)" ("Aqui ta aparecendo 0 usuários sendo que tem usuários com essas funções");
 *  - o arquivo na descrição ("Em descrição tem q ter a opção de eu colocar um arquivo tbm anexado") — o resto está no patch2411;
 *  - a condição especial sem prazo muda a mensalidade que conta ("nesse caso 1290 em amarelo");
 *  - os prazos dos chamados no calendário ("quero que tenha uma opção 'prazos chamados'") e o tipo de cada painel nas opções.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { diaLocal, horaLocal, somarDias, type CalendarioOpcoes, type CartaoChamado, type FichaChamado, type Painel, type PrazoNoCalendario, type QuadroAtendimento, type RelatorioDeVendas } from '@gestor/shared';
import { makeApp, Session, type App } from './helpers.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';

let app: App;
let s: Session;
const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64')}`;
const DOCX = `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${Buffer.from('PK\u0003\u0004 proposta').toString('base64')}`;

beforeAll(async () => {
  app = await makeApp();
  s = new Session(app);
  await s.login();
});
afterAll(async () => { await esperarSegundoPlano(); await app.close(); });

type Papel = { id: string; key: string | null; userCount: number; inactiveCount: number };

describe('os papéis (o Luan: "Aqui ta aparecendo 0 usuários sendo que tem usuários com essas funções")', () => {
  it('cada papel conta as pessoas ativas com ele e, à parte, as desativadas', async () => {
    const papeis: Papel[] = (await s.get('/admin/roles')).json();
    expect(papeis.find((p) => p.key === 'administrador')).toMatchObject({ userCount: 1, inactiveCount: 0 });
    const operador = papeis.find((p) => p.key === 'operador')!;
    expect(operador).toMatchObject({ userCount: 0, inactiveCount: 0 });
    const ana = await s.post('/admin/users', { name: 'Ana Operadora', email: 'ana@gestor.local', password: 'SenhaDeTeste!123', roleId: operador.id });
    const beto = await s.post('/admin/users', { name: 'Beto Operador', email: 'beto@gestor.local', password: 'SenhaDeTeste!123', roleId: operador.id });
    expect([ana.statusCode, beto.statusCode]).toEqual([201, 201]);
    expect((await s.patch(`/admin/users/${beto.json().id}`, { active: false })).statusCode).toBe(200);
    const depois: Papel[] = (await s.get('/admin/roles')).json();
    expect(depois.find((p) => p.key === 'operador')).toMatchObject({ userCount: 1, inactiveCount: 1 });
    // o papel criado pela tela, sem ninguém
    const novo = await s.post('/admin/roles', { name: 'Dashboard', permissions: [] });
    expect(novo.statusCode, novo.body).toBe(201);
    expect(((await s.get('/admin/roles')).json() as Papel[]).find((p) => p.id === novo.json().id)).toMatchObject({ userCount: 0, inactiveCount: 0 });
  });
});

describe('o arquivo na descrição (o Luan: "Em descrição tem q ter a opção de eu colocar um arquivo tbm anexado")', () => {
  it('no abrir e na ficha: o PDF e o Word entram no relato e na descrição; a imagem continua', async () => {
    const r = await s.post('/atendimento/chamados', {
      painelId: 'painel-suporte', titulo: 'Proposta do ramal novo', descricao: 'Segue a proposta',
      imagens: [{ campo: 'descricao', fileName: 'proposta.pdf', conteudo: PDF }],
    });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().id as string;
    const f = await s.post(`/atendimento/chamados/${id}/textos/relato/imagens`, { imagens: [{ fileName: 'pedido.docx', conteudo: DOCX }] });
    expect(f.statusCode, f.body).toBe(200);
    const ficha = f.json() as FichaChamado;
    expect(ficha.imagensDosTextos.map((i) => [i.campo, i.nome, i.imagem])).toEqual([['descricao', 'proposta.pdf', false], ['relato', 'pedido.docx', false]]);
    expect(ficha.historico.map((e) => e.texto)).toEqual(expect.arrayContaining(['anexou proposta.pdf em Descrição', 'anexou pedido.docx em Relato do cliente']));
    // o arquivo baixa (não abre na tela como imagem)
    const baixa = await s.get(`/atendimento/anexos/${ficha.imagensDosTextos[0]!.id}`);
    expect(baixa.statusCode).toBe(200);
    expect(baixa.headers['content-disposition']).toMatch(/^attachment/);
    const auditoria = ((await s.get('/admin/audit?pageSize=50')).json().items as Array<{ summary: string }>).map((a) => a.summary);
    expect(auditoria.some((x) => x.startsWith('Anexou pedido.docx em Relato do cliente'))).toBe(true);
  });
});

describe('a condição especial sem prazo muda a mensalidade (o Luan: "nesse caso 1290 em amarelo")', () => {
  let vendas: Painel;
  let neg = { id: '', codigo: '' };
  const etapa = (nome: string) => vendas.etapas.find((e) => e.nome === nome)!;
  const quadro = async () => (await s.get(`/atendimento/quadro?painel=${vendas.id}`)).json() as QuadroAtendimento;
  const coluna = async (nome: string) => (await quadro()).colunas.find((c) => c.etapa.nome === nome)!;

  it('o quadro soma a mensalidade com o desconto sem prazo; o cartão leva as condições (a tela pinta de amarelo)', async () => {
    const p = await s.post('/atendimento/paineis', {
      nome: 'Ingline - Comercial', sigla: 'cig', descricao: '', cor: 'signal', tipo: 'vendas', ajustes: {},
      etapas: [{ nome: 'Lead', tipo: 'entrada' }, { nome: 'Proposta', tipo: 'andamento' }, { nome: 'Ganho', tipo: 'fechado', resultado: 'ganho' }, { nome: 'Perdido', tipo: 'fechado', resultado: 'perdido' }],
    });
    expect(p.statusCode, p.body).toBe(201);
    vendas = p.json();
    const r = await s.post('/atendimento/chamados', { painelId: vendas.id, titulo: 'Link Sip', empresa: 'Cabral e Sousa - Distribuidora', valor: 145_000 });
    expect(r.statusCode, r.body).toBe(201);
    neg = r.json();
    const outra = await s.post('/atendimento/chamados', { painelId: vendas.id, titulo: 'PABX', empresa: 'Padaria Estrela', valor: 50_000 });
    expect(outra.statusCode, outra.body).toBe(201);
    expect((await coluna('Lead')).valor).toBe(195_000);

    // o desconto com prazo não muda o que conta
    expect((await s.patch(`/atendimento/chamados/${neg.id}`, { condicoes: { descontos: [{ valor: 20_000, ate: '2027-03' }] } })).statusCode).toBe(200);
    expect((await coluna('Lead')).valor).toBe(195_000);
    // o sem prazo, sim: R$ 1.450 − R$ 160 = R$ 1.290
    const m = await s.patch(`/atendimento/chamados/${neg.id}`, { condicoes: { descontos: [{ valor: 16_000, ate: null }] } });
    expect(m.statusCode, m.body).toBe(200);
    const lead = await coluna('Lead');
    expect(lead.valor).toBe(129_000 + 50_000);
    const cartao = lead.chamados.find((c) => c.id === neg.id) as CartaoChamado;
    // a mensalidade da negociação continua a cheia (é dela que o desconto sai); as condições vão junto
    expect(cartao.valor).toBe(145_000);
    expect(cartao.condicoes?.descontos).toEqual([{ valor: 16_000, ate: null }]);
  });

  it('o relatório conta a mensalidade com o desconto no Ganho; tirar a condição volta a cheia', async () => {
    const g = await s.post(`/atendimento/chamados/${neg.id}/mover`, { etapaId: etapa('Ganho').id });
    expect(g.statusCode, g.body).toBe(200);
    const hoje = diaLocal(new Date());
    const rel = async () => (await s.get(`/atendimento/vendas?painel=${vendas.id}&de=${somarDias(hoje, -1)}&ate=${hoje}`)).json() as RelatorioDeVendas;
    let r = await rel();
    expect(r.numeros.ganhos).toMatchObject({ qtd: 1, valor: 129_000 });
    expect((await coluna('Ganho')).valor).toBe(129_000);
    expect((await s.patch(`/atendimento/chamados/${neg.id}`, { condicoes: null })).statusCode).toBe(200);
    r = await rel();
    expect(r.numeros.ganhos.valor).toBe(145_000);
    expect((await coluna('Ganho')).valor).toBe(145_000);
  });
});

describe('os prazos dos chamados no calendário (o Luan: "quero que tenha uma opção \'prazos chamados\'")', () => {
  let prj: Painel;
  let escondido: Painel;
  const minuto = (d: Date) => { d.setUTCSeconds(0, 0); return d; };
  const daqui = (horas: number) => minuto(new Date(Date.now() + horas * 3_600_000));
  const hoje = diaLocal(new Date());
  const periodo = `de=${somarDias(hoje, -3)}&ate=${somarDias(hoje, 5)}`;
  const prazos = async (sess: Session, paineis: string[], q = periodo) => {
    const r = await sess.get(`/calendario/prazos?${q}&paineis=${paineis.join(',')}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as PrazoNoCalendario[];
  };

  it('as opções do calendário dizem o tipo de cada painel e se ele conta prazo', async () => {
    const p = await s.post('/atendimento/paineis', {
      nome: 'Projetos', sigla: 'prj', descricao: '', cor: 'roxo', tipo: 'gestao', ajustes: { contaPrazo: true, prazoManual: true, camposDesligados: ['assunto', 'alcance'] },
    });
    expect(p.statusCode, p.body).toBe(201);
    prj = p.json();
    const e = await s.post('/atendimento/paineis', { nome: 'Diretoria', sigla: 'dir', descricao: '', cor: 'roxo', tipo: 'gestao', acesso: 'escolhidos', pessoas: [], ajustes: { contaPrazo: true, prazoManual: true } });
    expect(e.statusCode, e.body).toBe(201);
    escondido = e.json();
    const op: CalendarioOpcoes = (await s.get('/calendario/opcoes')).json();
    expect(op.paineis.find((x) => x.id === prj.id)).toMatchObject({ tipo: 'gestao', contaPrazo: true });
    expect(op.paineis.find((x) => x.sigla === 'CIG')).toMatchObject({ tipo: 'vendas' });
  });

  it('dos painéis marcados, os chamados em aberto com o prazo no período: o que vai vencer e o que venceu; sem painel, nada', async () => {
    const vai = daqui(26);
    const venceu = daqui(-20);
    const abre = async (titulo: string, prazo: Date | null, painelId = prj.id) => {
      const r = await s.post('/atendimento/chamados', { painelId, titulo, prazo: prazo ? prazo.toISOString() : null });
      expect(r.statusCode, r.body).toBe(201);
      return r.json() as { id: string; codigo: string };
    };
    const a = await abre('Migração do PABX', vai);
    const b = await abre('Treinamento da recepção', venceu);
    await abre('Sem prazo ainda', null);
    const longe = await abre('Para o ano que vem', daqui(24 * 60));
    const fora = await abre('Da diretoria', vai, escondido.id);
    // o que foi para a lixeira sai
    const lixo = await abre('Aberto por engano', vai);
    expect((await s.del(`/atendimento/chamados/${lixo.id}`)).statusCode).toBe(200);

    expect(await prazos(s, [])).toEqual([]);
    const lista = await prazos(s, [prj.id]);
    expect(lista.map((p) => [p.codigo, p.situacao, p.escrito])).toEqual([[b.codigo, 'vencido', true], [a.codigo, 'no_prazo', true]]);
    expect(lista[1]).toMatchObject({ chamadoId: a.id, titulo: 'Migração do PABX', painelId: prj.id, vence: vai.toISOString(), dia: diaLocal(vai), hora: horaLocal(vai), responsavel: null });
    expect(lista.some((p) => p.codigo === longe.codigo)).toBe(false);
    // o painel de quem cuida dos chamados (o administrador vê todos) entra quando marcado
    expect((await prazos(s, [escondido.id])).map((p) => p.codigo)).toEqual([fora.codigo]);
  });

  it('quem não vê o painel não recebe os prazos dele (sem erro); o de Vendas não tem prazo', async () => {
    const papeis: Papel[] = (await s.get('/admin/roles')).json();
    const u = await s.post('/admin/users', { name: 'Carla Técnica', email: 'carla@gestor.local', password: 'SenhaDeTeste!123', roleId: papeis.find((p) => p.key === 'tecnico')!.id });
    expect(u.statusCode, u.body).toBe(201);
    const carla = new Session(app);
    await carla.login('carla@gestor.local', 'SenhaDeTeste!123');
    expect((await prazos(carla, [prj.id])).length).toBe(2);
    expect(await prazos(carla, [escondido.id])).toEqual([]);
    const cig = ((await s.get('/calendario/opcoes')).json() as CalendarioOpcoes).paineis.find((x) => x.sigla === 'CIG')!;
    expect(await prazos(s, [cig.id])).toEqual([]);
    // o pedido malformado (o período longo demais) dá 400
    expect((await s.get(`/calendario/prazos?de=${hoje}&ate=${somarDias(hoje, 90)}&paineis=${prj.id}`)).statusCode).toBe(400);
  });
});
