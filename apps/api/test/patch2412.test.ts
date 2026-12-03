/**
 * Patch 2.4.12 (decisão 0067), os pedidos do Luan de 01/12:
 *
 *  - os papéis com "0 usuário(s)" ("Aqui ta aparecendo 0 usuários sendo que tem usuários com essas funções");
 *  - o arquivo na descrição ("Em descrição tem q ter a opção de eu colocar um arquivo tbm anexado") — o resto está no patch2411;
 *  - a condição especial sem prazo muda a mensalidade que conta ("nesse caso 1290 em amarelo");
 *  - os prazos dos chamados no calendário ("quero que tenha uma opção 'prazos chamados'") e o tipo de cada painel nas opções;
 *  - e, em 02/12, a ativação uma só ("aqui a ativação eu n divido entre produtos, é uma ativação para todos os produtos") e o
 *    usuário que não recebe as Novidades ("quero que o usuário dashboard n receba as notas de atualização").
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { tickets, users } from '@gestor/db';
import { diaLocal, horaLocal, MAX_VALOR_EM_CENTAVOS, reais, somarDias, type CalendarioOpcoes, type CartaoChamado, type FichaChamado, type Painel, type PrazoNoCalendario, type QuadroAtendimento, type RelatorioDeVendas } from '@gestor/shared';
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

describe('a ativação é uma só (o Luan, em 02/12: "aqui a ativação eu n divido entre produtos, é uma ativação para todos os produtos")', () => {
  type Produto = { id: string; code: string; name: string };
  let chat: Produto;
  let pbx: Produto;
  let painelId = '';
  let neg = { id: '', codigo: '' };
  const ficha = async () => (await s.get(`/atendimento/chamados/${neg.codigo}`)).json() as FichaChamado;
  const linha = async () => (await app.db.select().from(tickets).where(eq(tickets.id, neg.id)))[0]!;

  beforeAll(async () => {
    const catalogo = (await s.get('/admin/products')).json() as Produto[];
    chat = catalogo.find((p) => p.code === 'linechat')!;
    pbx = catalogo.find((p) => p.code === 'linepbx')!;
    const p = await s.post('/atendimento/paineis', { nome: 'Comercial das ativações', sigla: 'cat', descricao: '', cor: 'ok', tipo: 'vendas', ajustes: {} });
    expect(p.statusCode, p.body).toBe(201);
    painelId = p.json().id;
  });

  it('por produto: a mensalidade de cada um e uma ativação, que muda direto; o produto que sai não leva a ativação', async () => {
    const r = await s.post('/atendimento/chamados', {
      painelId, titulo: 'LineChat e LinePBX', empresa: 'Grupo Ativação Única', produtos: [chat.id, pbx.id],
      valoresDosProdutos: { [chat.id]: 66_250, [pbx.id]: 56_250 }, ativacao: 300_000,
    });
    expect(r.statusCode, r.body).toBe(201);
    neg = r.json();
    const f = await ficha();
    // a de cada produto vai vazia, só para a tela de antes do 2.4.12 ainda aberta (sem ela, a tela quebrava)
    expect(f).toMatchObject({ valor: 122_500, valoresDosProdutos: { [chat.id]: 66_250, [pbx.id]: 56_250 }, ativacao: 300_000, ativacoesDosProdutos: {} });
    expect((await linha()).productSetup).toEqual({});
    // a ativação muda direto, com a mensalidade dividida
    const m = await s.patch(`/atendimento/chamados/${neg.id}`, { ativacao: 320_000 });
    expect(m.statusCode, m.body).toBe(200);
    expect(m.json()).toMatchObject({ valor: 122_500, ativacao: 320_000 });
    // o produto que sai leva a mensalidade dele; a ativação é da negociação inteira
    const saiu = (await s.patch(`/atendimento/chamados/${neg.id}`, { produtos: [pbx.id] })).json() as FichaChamado;
    expect(saiu).toMatchObject({ valor: 56_250, valoresDosProdutos: { [pbx.id]: 56_250 }, ativacao: 320_000 });
    expect(saiu.historico.map((e) => e.texto).join('\n')).not.toContain('Ativação por produto');
    // na planilha, a coluna Produtos leva só a mensalidade de cada um; a ativação fica na coluna dela
    const csv = (await s.get(`/atendimento/chamados/exportar?painel=${painelId}&situacao=todos`)).body as string;
    const daqui = csv.split('\r\n').find((l) => l.includes('LineChat e LinePBX'))!;
    expect(daqui).toContain(';562,50;3200,00;');
    expect(daqui).toContain(`${pbx.name} (${reais(56_250)}/mês)`);
    expect(daqui).not.toContain(`ativação ${reais(300_000).slice(0, 2)}`);
  });

  it('a negociação de antes, com a ativação por produto guardada: fica a soma, que muda direto; a de cada produto fica sem uso', async () => {
    // como o 2.4.11 deixava: a de cada produto e a da negociação, a soma
    await app.db.update(tickets).set({ productIds: [chat.id, pbx.id], productValues: { [chat.id]: 66_250, [pbx.id]: 56_250 }, valueCents: 122_500, setupCents: 300_000, productSetup: { [chat.id]: 0, [pbx.id]: 300_000 } })
      .where(eq(tickets.id, neg.id));
    expect(await ficha()).toMatchObject({ valor: 122_500, ativacao: 300_000, ativacoesDosProdutos: {} });
    const m = await s.patch(`/atendimento/chamados/${neg.id}`, { ativacao: 280_000 });
    expect(m.statusCode, m.body).toBe(200);
    expect(m.json()).toMatchObject({ ativacao: 280_000 });
    // tirar um produto não mexe na ativação, e a de antes fica guardada como estava (ninguém lê)
    expect((await s.patch(`/atendimento/chamados/${neg.id}`, { produtos: [chat.id] })).json()).toMatchObject({ valor: 66_250, ativacao: 280_000 });
    expect((await linha()).productSetup).toEqual({ [chat.id]: 0, [pbx.id]: 300_000 });
  });

  it('a tela de antes do 2.4.12 (aberta antes de atualizar): no Abrir, a ativação de cada produto vira a soma; no Alterar, fica de fora', async () => {
    const r = await s.post('/atendimento/chamados', {
      painelId, titulo: 'Tela antiga', empresa: 'Grupo Ativação Única', produtos: [chat.id, pbx.id],
      valor: null, valoresDosProdutos: { [chat.id]: 50_000, [pbx.id]: 40_000 }, ativacao: null, ativacoesDosProdutos: { [chat.id]: 100_000, [pbx.id]: 200_000 },
    });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().id as string;
    const [l] = await app.db.select().from(tickets).where(eq(tickets.id, id));
    expect(l).toMatchObject({ valueCents: 90_000, setupCents: 300_000, productSetup: {} });
    // no Alterar, só a única: a tela de antes mandaria só a do produto mexido, e a soma apagaria a ativação de verdade
    const m = await s.patch(`/atendimento/chamados/${id}`, { ativacao: 250_000, ativacoesDosProdutos: { [pbx.id]: 1 } });
    expect(m.json()).toMatchObject({ ativacao: 250_000 });
    const so = await s.patch(`/atendimento/chamados/${id}`, { ativacoesDosProdutos: { [pbx.id]: 1_000 } });
    expect(so.statusCode, so.body).toBe(200);
    expect(so.json()).toMatchObject({ ativacao: 250_000, ativacoesDosProdutos: {} });
    // no Abrir, a soma acima do máximo é recusada
    const alto = await s.post('/atendimento/chamados', {
      painelId, titulo: 'Alta demais', empresa: 'Grupo Ativação Única', produtos: [chat.id, pbx.id], ativacoesDosProdutos: { [chat.id]: MAX_VALOR_EM_CENTAVOS, [pbx.id]: 1 },
    });
    expect(alto.statusCode).toBe(400);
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

describe('quem não recebe as Novidades (o Luan, em 02/12: "quero que o usuário dashboard n receba as notas de atualização, não precisa")', () => {
  let dash: Session;
  let dashId = '';
  let notaId = '';

  beforeAll(async () => {
    const papeis = (await s.get('/admin/roles')).json() as Array<{ id: string; name: string }>;
    let papel = papeis.find((p) => p.name === 'Dashboard');
    if (!papel) papel = (await s.post('/admin/roles', { name: 'Dashboard', permissions: ['records.read'] })).json() as { id: string; name: string };
    const u = await s.post('/admin/users', { name: 'TV do Suporte', email: 'tv@gestor.local', password: 'SenhaDeTeste!123', roleId: papel.id });
    expect(u.statusCode, u.body).toBe(201);
    dashId = u.json().id;
    // sem o campo, recebe (como todo mundo)
    expect(u.json()).toMatchObject({ recebeNovidades: true });
    dash = new Session(app);
    await dash.login('tv@gestor.local', 'SenhaDeTeste!123');
    const n = await s.post('/release-notes', { version: '9.9.9', title: 'Uma atualização', items: [{ kind: 'novo', title: 'Algo novo', text: 'O texto.' }] });
    expect(n.statusCode, n.body).toBe(201);
    notaId = n.json().id;
    expect((await s.post(`/release-notes/${notaId}/publish`, { publicar: true })).statusCode).toBe(200);
  });

  it('ligado, a nota abre no login; desligado em Administração › Usuários, não abre, o menu não marca e ele sai da conta de quem leu', async () => {
    expect((await dash.get('/release-notes/pending')).json()).toMatchObject({ version: '9.9.9' });
    expect((await dash.get('/release-notes')).json().naoLidas).toBe(1);
    const antes = (await s.get('/release-notes')).json().items.find((x: { id: string }) => x.id === notaId) as { pessoas: number };

    const m = await s.patch(`/admin/users/${dashId}`, { recebeNovidades: false });
    expect(m.statusCode, m.body).toBe(200);
    expect(m.json()).toMatchObject({ recebeNovidades: false });
    expect(((await s.get('/admin/users')).json() as Array<{ id: string; recebeNovidades: boolean }>).find((x) => x.id === dashId)).toMatchObject({ recebeNovidades: false });
    // a auditoria guarda o antes e o depois
    const auditoria = (await s.get('/admin/audit?pageSize=20')).json().items as Array<{ entityId: string; before: { recebeNovidades?: boolean } | null; after: { recebeNovidades?: boolean } | null }>;
    expect(auditoria.find((x) => x.entityId === dashId && x.after?.recebeNovidades === false)?.before?.recebeNovidades).toBe(true);

    expect((await dash.get('/release-notes/pending')).json()).toBeNull();
    const lista = (await dash.get('/release-notes')).json();
    expect(lista.naoLidas).toBe(0);
    // a página continua aberta para ele
    expect(lista.items.some((x: { id: string }) => x.id === notaId)).toBe(true);
    // a conta de quem leu é de quem recebe
    const depois = (await s.get('/release-notes')).json().items.find((x: { id: string }) => x.id === notaId) as { pessoas: number };
    expect(depois.pessoas).toBe(antes.pessoas - 1);
    const quem = (await s.get(`/release-notes/${notaId}/reads`)).json() as { pessoas: Array<{ id: string }> };
    expect(quem.pessoas.some((p) => p.id === dashId)).toBe(false);

    // ligar de novo: volta a abrir
    expect((await s.patch(`/admin/users/${dashId}`, { recebeNovidades: true })).statusCode).toBe(200);
    expect((await dash.get('/release-notes/pending')).json()).toMatchObject({ version: '9.9.9' });
  });

  it('a migração 0038 desliga o usuário do papel Dashboard (ou chamado Dashboard), e mais ninguém', async () => {
    const pasta = join(fileURLToPath(new URL('.', import.meta.url)), '../../../packages/db/drizzle');
    const arquivo = readdirSync(pasta).find((x) => x.startsWith('0038_'))!;
    const atualizar = readFileSync(join(pasta, arquivo), 'utf8').split('--> statement-breakpoint').map((x) => x.trim()).find((x) => /^update/im.test(x.replace(/^--.*$/gm, '').trim()))!;
    expect(atualizar).toBeTruthy();
    await app.db.update(users).set({ receivesReleaseNotes: true });
    const outro = await s.post('/admin/users', { name: ' dashboard ', email: 'painel-da-recepcao@gestor.local', password: 'SenhaDeTeste!123', roleId: (await s.get('/admin/roles')).json().find((p: { key: string | null }) => p.key === 'leitor').id });
    expect(outro.statusCode, outro.body).toBe(201);
    await app.db.execute(sql.raw(atualizar));
    const todos = await app.db.select({ id: users.id, email: users.email, recebe: users.receivesReleaseNotes }).from(users);
    expect(todos.filter((x) => !x.recebe).map((x) => x.email).sort()).toEqual(['painel-da-recepcao@gestor.local', 'tv@gestor.local']);
  });
});
