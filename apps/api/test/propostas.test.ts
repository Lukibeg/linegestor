/**
 * Patch 2.6 — as Propostas do Comercial (decisão 0072): a ficha de proposta dentro do Gestão, com o gerador do projeto
 * "Luan - Propostas" no contêiner próprio. Aqui o gerador é trocado por um de mentira (o de verdade é conferido pelo
 * `servicos/propostas/testar_exemplos.py`, com os 7 exemplos): o que se testa é o Gestão em volta dele — o número que é o
 * nome, o JSON que vai, as versões, os arquivos, a ligação com a negociação (a parte Propostas do card, 2.6.1), a proposta feita
 * fora e anexada, e quem pode o quê.
 */
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { clientContacts, clientUnits, clients, newId, proposalVersions } from '@gestor/db';
import { fichaNova, type DadosDaProposta, type DadosDoCliente, type FichaDaProposta, type Painel } from '@gestor/shared';
import { makeApp, Session, type App } from './helpers.js';
import { usarFerramentasDasPropostas, type RespostaDoGerador } from '../src/services/propostas.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';

let app: App;
let s: Session;        // a administração
let camila: Session;   // Comercial
let lia: Session;      // só lê o Comercial
let marina: Session;   // só o Suporte: não vê as propostas
const ids = { camila: '', lia: '' };
let com: Painel;
let pasta: string;
const pedidos: DadosDaProposta[] = [];
let respostaDoGerador: (d: DadosDaProposta) => RespostaDoGerador = (d) => ({
  ok: true, gerador: 'a'.repeat(64),
  resumo: { modelo_contrato: 'contrato_linepbx.docx', paginas_proposta: 7, paginas_contrato: 9, contrato_layout: 'tema da proposta', total_mensal: 'R$ 750,00', ativacao: 'R$ 2.500,00' },
  arquivos: [
    { nome: `PropostaContrato_Ingline_${d.numero_proposta}.pdf`, tipo: 'pdf', empresa: 'Ingline', base64: Buffer.from(`%PDF-1.4 proposta ${d.numero_proposta}`).toString('base64') },
    { nome: `PropostaContrato_Ingline_${d.numero_proposta}.docx`, tipo: 'docx', empresa: 'Ingline', base64: Buffer.from('PK docx').toString('base64') },
  ],
});

/** A ficha do exemplo 2 do pacote (LinePBX com comodato), como a tela preenche. */
function ficha(numero: string, mudar: (f: FichaDaProposta) => void = () => {}): FichaDaProposta {
  const f = fichaNova('2026-12-10');
  Object.assign(f.geral, { numero, cliente: 'Escritório Exemplo', razao: 'ESCRITÓRIO EXEMPLO LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua Exemplo, 123, Centro, Salvador - BA, CEP 40000-000', email_com: 'contato@exemplo.com.br' });
  f.prod.pbx = true;
  Object.assign(f.pbx, { ramais: '25', agentes: '0', servidores: '1', eq_tel: '20', eq_head: '5', cheio: '750,00' });
  f.ativ.cheio = '2.500,00';
  mudar(f);
  return f;
}
async function pessoa(nome: string, email: string, papel: string) {
  const papeis = (await s.get('/admin/roles')).json();
  const r = await s.post('/admin/users', { name: nome, email, password: 'SenhaDeTeste!123', roleId: papeis.find((x: any) => x.key === papel || x.name === papel).id });
  expect(r.statusCode, r.body).toBe(201);
  const sessao = new Session(app);
  await sessao.login(email, 'SenhaDeTeste!123');
  return { id: r.json().id as string, sessao };
}
const auditoria = async () => ((await s.get('/admin/audit?pageSize=100&entityType=proposal')).json().items as Array<{ summary: string }>).map((a) => a.summary);
const criar = async (f: FichaDaProposta, quem = camila) => quem.post('/comercial/propostas', { ficha: f });

beforeAll(async () => {
  app = await makeApp();
  pasta = await mkdtemp(join(tmpdir(), 'propostas-'));
  usarFerramentasDasPropostas({ pasta: () => pasta, gerar: async (d) => { pedidos.push(d); return respostaDoGerador(d); } });
  s = new Session(app);
  await s.login();
  const c = await pessoa('Camila Souza', 'camila@gestor.local', 'comercial');
  const leitura = await s.post('/admin/roles', { name: 'Leitor do Comercial', description: 'só lê', permissions: ['records.read', 'support.read', 'sales.read'] });
  expect(leitura.statusCode, leitura.body).toBe(201);
  const l = await pessoa('Lia Rocha', 'lia@gestor.local', 'Leitor do Comercial');
  const m = await pessoa('Marina Costa', 'marina@gestor.local', 'operador');
  camila = c.sessao; lia = l.sessao; marina = m.sessao;
  Object.assign(ids, { camila: c.id, lia: l.id });
  const r = await s.post('/atendimento/paineis', { nome: 'Comercial', sigla: 'com', descricao: 'As negociações', cor: 'ok', tipo: 'vendas', acesso: 'escolhidos', pessoas: [ids.camila, ids.lia], ajustes: {} });
  expect(r.statusCode, r.body).toBe(201);
  com = r.json();
});
afterAll(async () => {
  usarFerramentasDasPropostas(null);
  await esperarSegundoPlano();
  await rm(pasta, { recursive: true, force: true });
  await app.close();
});

describe('as propostas: o número é o nome, a ficha é o rascunho', () => {
  let id = '';
  it('cria pelo número e guarda a ficha; o mesmo número (sem ligar para maiúscula e espaços) é recusado', async () => {
    const r = await criar(ficha('EXE.002'));
    expect(r.statusCode, r.body).toBe(201);
    id = r.json().id;
    expect(r.json()).toMatchObject({ numero: 'EXE.002', cliente: 'Escritório Exemplo', produtos: ['LinePBX'], coluna: 'rascunho', versao: 0, totalMensal: 'R$ 750,00', negociacao: null, versoes: [] });
    expect(r.json().ficha.pbx).toMatchObject({ ramais: '25', eq_tel: '20', cheio: '750,00' });
    const dup = await criar(ficha(' exe.002 '));
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toBe('Já existe a proposta EXE.002 (Escritório Exemplo). Abra ela para gerar uma versão nova, ou use outro número.');
    const sem = await criar(ficha('  '));
    expect(sem.statusCode).toBe(400);
    expect(sem.json().error).toMatch(/Escreva o número da proposta/);
    expect(await auditoria()).toEqual([expect.stringContaining('Criou a proposta EXE.002')]);
  });

  it('grava o rascunho (o valor fica como foi escrito) e lista no quadro', async () => {
    const r = await camila.put(`/comercial/propostas/${id}`, { ficha: ficha('EXE.002', (f) => { f.pbx.cheio = 'R$ 1.673'; }) });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().ficha.pbx.cheio).toBe('R$ 1.673');
    const lista = (await lia.get('/comercial/propostas')).json();
    expect(lista).toEqual([expect.objectContaining({ id, numero: 'EXE.002', coluna: 'rascunho', criadaPor: 'Camila Souza' })]);
  });

  it('quem não tem o Comercial não vê; quem só lê não muda', async () => {
    expect((await marina.get('/comercial/propostas')).statusCode).toBe(403);
    expect((await marina.get(`/comercial/propostas/${id}`)).statusCode).toBe(403);
    expect((await lia.get(`/comercial/propostas/${id}`)).statusCode).toBe(200);
    expect((await lia.put(`/comercial/propostas/${id}`, { ficha: ficha('EXE.002') })).statusCode).toBe(403);
    expect((await lia.post(`/comercial/propostas/${id}/gerar`, {})).statusCode).toBe(403);
    expect((await criar(ficha('EXE.900'), lia)).statusCode).toBe(403);
  });
});

describe('gerar: o JSON da ficha vai ao gerador, sem mudar o que foi escrito', () => {
  let id = '';
  it('com o que falta, nem chama o gerador', async () => {
    id = (await criar(ficha('EXE.010', (f) => { f.geral.cnpj = ''; f.pbx.ramais = ''; }))).json().id;
    const r = await camila.post(`/comercial/propostas/${id}/gerar`, {});
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('Falta preencher: CNPJ; LinePBX: licenças de ramal.');
    expect(pedidos).toEqual([]);
  });

  it('o erro do script volta com a mensagem dele, em português', async () => {
    await camila.put(`/comercial/propostas/${id}`, { ficha: ficha('EXE.010') });
    respostaDoGerador = (() => { const antes = respostaDoGerador; return (d: DadosDaProposta) => { respostaDoGerador = antes; return { ok: false, erro: 'Campo obrigatório vazio: cnpj' }; }; })();
    const r = await camila.post(`/comercial/propostas/${id}/gerar`, {});
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('Campo obrigatório vazio: cnpj');
  });

  it('a pasta das propostas sem permissão no servidor: a mensagem diz o que é, e nenhuma versão é criada (o caso de 14/12)', async () => {
    // o volume "propostas" nasceu do root, e o sistema (o usuário node) não gravava: a tela dizia só "Erro interno"
    const arquivo = join(pasta, 'nao-e-pasta');
    await writeFile(arquivo, 'x');
    usarFerramentasDasPropostas({ pasta: () => join(arquivo, 'dentro'), gerar: async (d) => respostaDoGerador(d) });
    try {
      const r = await camila.post(`/comercial/propostas/${id}/gerar`, {});
      expect(r.statusCode).toBe(500);
      expect(r.json().error).toBe('A proposta saiu do gerador, mas o servidor não deixou guardar os arquivos na pasta das propostas. Quem cuida do servidor resolve com o comando do servicos/propostas/LEIA-ME.md (a permissão da pasta /propostas). Depois, é só gerar de novo.');
      expect((await camila.get(`/comercial/propostas/${id}`)).json().versoes).toEqual([]);
    } finally {
      usarFerramentasDasPropostas({ pasta: () => pasta, gerar: async (d) => { pedidos.push(d); return respostaDoGerador(d); } });
    }
  });

  it('gera a v1 e a v2: o JSON é o da ficha, os arquivos ficam guardados e baixam', async () => {
    pedidos.length = 0;
    const v1 = await camila.post(`/comercial/propostas/${id}/gerar`, {});
    expect(v1.statusCode, v1.body).toBe(200);
    expect(pedidos[0]).toEqual({
      numero_proposta: 'EXE.010', cliente: 'Escritório Exemplo', razao_social: 'ESCRITÓRIO EXEMPLO LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua Exemplo, 123, Centro, Salvador - BA, CEP 40000-000',
      email_comunicacoes: 'contato@exemplo.com.br', data_emissao: '10/12/2026',
      linepbx: { ramais: 25, agentes_voz: 0, servidores: 1, comodato: { telefones_ip: 20, headsets: 5 }, valor_mensal: '750,00' },
      ativacao: { valor_cheio: '2.500,00' },
    });
    const p = v1.json();
    expect(p).toMatchObject({ coluna: 'gerada', versao: 1, totalMensal: 'R$ 750,00' });
    expect(p.versoes[0]).toMatchObject({ n: 1, por: 'Camila Souza', gerador: 'aaaaaaaaaaaa', layoutAntigo: false, resumo: { paginas_proposta: 7, modelo_contrato: 'contrato_linepbx.docx' } });
    // um arquivo só (2.6.5, o Luan: "tem 2 arquivos, deveria ter só um"): o PDF, com a proposta e o contrato; o .docx do gerador não é guardado
    expect(p.versoes[0].arquivos.map((a: any) => `${a.empresa} ${a.tipo} ${a.nome}`)).toEqual(['Ingline pdf PropostaContrato_Ingline_EXE.010.pdf']);
    expect(await readdir(join(pasta, id, 'v1'))).toEqual(['PropostaContrato_Ingline_EXE.010.pdf']);
    const pdf = await lia.get(`/api/${p.versoes[0].arquivos[0].url}`.replace('/api/', '/'));
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(String(pdf.headers['content-disposition'])).toMatch(/^inline;.*PropostaContrato_Ingline_EXE\.010\.pdf/);
    expect(pdf.body).toContain('proposta EXE.010');
    const baixar = await lia.get(`/${p.versoes[0].arquivos[0].url}?baixar=1`);
    expect(String(baixar.headers['content-disposition'])).toMatch(/^attachment;/);
    expect((await marina.get(`/${p.versoes[0].arquivos[0].url}`)).statusCode).toBe(403);
    const v2 = (await camila.post(`/comercial/propostas/${id}/gerar`, {})).json();
    expect(v2.versoes.map((v: any) => v.n)).toEqual([2, 1]);
    expect(v2.versao).toBe(2);
    expect(await auditoria()).toEqual(expect.arrayContaining([expect.stringContaining('Gerou a v2 da proposta EXE.010 (R$ 750,00 por mês; gerador aaaaaaaaaaaa)')]));
  });

  it('com os documentos próprios da VoiceNet, um PDF de cada empresa (e nenhum .docx)', async () => {
    const antes = respostaDoGerador;
    respostaDoGerador = (d) => {
      const r = antes(d) as Extract<RespostaDoGerador, { ok: true }>;
      return { ...r, arquivos: [...r.arquivos, ...r.arquivos.map((a) => ({ ...a, nome: a.nome.replace('_Ingline_', '_VoiceNet_'), empresa: 'VoiceNet' as const }))] };
    };
    const outra = (await criar(ficha('EXE.011'))).json().id;
    const v = (await camila.post(`/comercial/propostas/${outra}/gerar`, {})).json();
    respostaDoGerador = antes;
    expect(v.versoes[0].arquivos.map((a: any) => `${a.empresa} ${a.nome}`)).toEqual(['Ingline PropostaContrato_Ingline_EXE.011.pdf', 'VoiceNet PropostaContrato_VoiceNet_EXE.011.pdf']);
  });

  it('o contrato no layout do Word (o Chrome falhou no servidor) é marcado', async () => {
    const antes = respostaDoGerador;
    respostaDoGerador = (d) => { const r = antes(d) as Extract<RespostaDoGerador, { ok: true }>; return { ...r, resumo: { ...r.resumo, contrato_layout: 'Word (LibreOffice)', avisos: ['O Chrome falhou'] } }; };
    const v = (await camila.post(`/comercial/propostas/${id}/gerar`, {})).json();
    respostaDoGerador = antes;
    expect(v.versoes[0]).toMatchObject({ n: 3, layoutAntigo: true, resumo: { avisos: ['O Chrome falhou'] } });
  });
});

describe('ligar a uma negociação: a proposta entra na parte Propostas do card (2.6.1, decisão 0075)', () => {
  let id = '';
  let negociacao = { id: '', codigo: '' };
  let campo = '';
  const doCard = async (quem = camila) => (await quem.get(`/comercial/propostas/da-negociacao/${negociacao.id}`)).json();
  const notas = async () => ((await camila.get(`/atendimento/chamados/${negociacao.codigo}`)).json().anotacoesLista as any[]).filter((a) => /^Proposta /.test(a.texto));
  beforeAll(async () => {
    // o campo personalizado que o Luan tinha criado para a proposta: não recebe mais nada
    const c = await s.post(`/atendimento/paineis/${com.id}/campos`, { nome: 'Proposta', tipo: 'documento', parte: 'Detalhes da proposta' });
    expect(c.statusCode, c.body).toBe(201);
    campo = c.json().id;
    const n = await camila.post('/atendimento/chamados', { painelId: com.id, titulo: 'PABX em nuvem — 25 ramais', empresa: 'Escritório Exemplo' });
    expect(n.statusCode, n.body).toBe(201);
    negociacao = n.json();
    id = (await criar(ficha('EXE.020'))).json().id;
    await camila.post(`/comercial/propostas/${id}/gerar`, {});
  });

  it('a lista das negociações: as dos painéis de Vendas que a pessoa vê, e a busca', async () => {
    const r = (await camila.get('/comercial/propostas/negociacoes?busca=escritorio')).json();
    expect(r).toEqual([{ id: negociacao.id, codigo: negociacao.codigo, titulo: 'PABX em nuvem — 25 ramais', empresa: 'Escritório Exemplo', painel: 'Comercial', etapa: 'Lead', resultado: null }]);
    expect((await camila.get('/comercial/propostas/negociacoes?busca=nada-disso')).json()).toEqual([]);
    expect((await marina.get('/comercial/propostas/negociacoes')).statusCode).toBe(403);
  });

  it('liga: a proposta aparece no card com os arquivos da última versão; o histórico só anota (sem o PDF e sem o campo)', async () => {
    expect(await doCard()).toEqual([]);
    // quem ainda manda o campo (a tela do 2.6) não muda nada: o campo é ignorado
    const r = await camila.post(`/comercial/propostas/${id}/ligar`, { negociacaoId: negociacao.id, campoId: campo });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ coluna: 'comercial', origem: 'gestao', negociacao: { codigo: negociacao.codigo, etapa: 'Lead', resultado: null } });
    expect(r.json()).not.toHaveProperty('campoId');
    const lista = await doCard(lia);
    expect(lista).toEqual([expect.objectContaining({ id, numero: 'EXE.020', origem: 'gestao', versao: 1, totalMensal: 'R$ 750,00' })]);
    expect(lista[0].arquivos.map((a: any) => a.nome)).toEqual(['PropostaContrato_Ingline_EXE.020.pdf']);
    expect((await lia.get(`/${lista[0].arquivos[0].url}`)).body).toContain('proposta EXE.020');
    // a v2: o card mostra a v2; o histórico anota cada versão, só com o texto
    await camila.post(`/comercial/propostas/${id}/gerar`, {});
    expect((await doCard())[0]).toMatchObject({ versao: 2 });
    const card = (await camila.get(`/atendimento/chamados/${negociacao.codigo}`)).json();
    expect(card.anexosDosCampos.filter((a: any) => a.campoId === campo)).toEqual([]);
    expect((await notas()).map((a) => `${a.texto} | ${a.anexos.length}`)).toEqual(expect.arrayContaining([
      'Proposta EXE.020 (v1), gerada nas Propostas do Comercial. O PDF está na parte Propostas deste card. | 0',
      'Proposta EXE.020 (v2), gerada nas Propostas do Comercial. O PDF está na parte Propostas deste card. | 0',
    ]));
    expect(await auditoria()).toEqual(expect.arrayContaining([expect.stringContaining(`Ligou a proposta EXE.020 à ${negociacao.codigo}`)]));
  });

  it('a versão gerada antes do 2.6.5, com o .docx guardado, mostra só o PDF: na proposta e no card', async () => {
    const [v2] = (await camila.get(`/comercial/propostas/${id}`)).json().versoes;
    const [linha] = await app.db.select().from(proposalVersions).where(eq(proposalVersions.id, v2.id));
    const pdf = (linha!.files as any[])[0];
    const docx = { ...pdf, id: 'docx-de-antes', nome: 'PropostaContrato_Ingline_EXE.020.docx', tipo: 'docx', caminho: pdf.caminho.replace(/pdf$/, 'docx') };
    await app.db.update(proposalVersions).set({ files: [docx, pdf] }).where(eq(proposalVersions.id, v2.id));
    const so = ['PropostaContrato_Ingline_EXE.020.pdf'];
    expect((await camila.get(`/comercial/propostas/${id}`)).json().versoes[0].arquivos.map((a: any) => a.nome)).toEqual(so);
    expect((await doCard())[0].arquivos.map((a: any) => a.nome)).toEqual(so);
  });

  it('a Nova proposta do card nasce ligada a ele (o rascunho já aparece no card)', async () => {
    const r = await camila.post('/comercial/propostas', { ficha: ficha('EXE.022'), negociacaoId: negociacao.id });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({ numero: 'EXE.022', coluna: 'comercial', versao: 0, negociacao: { codigo: negociacao.codigo } });
    expect((await doCard()).map((p: any) => `${p.numero} v${p.versao}`)).toEqual(expect.arrayContaining(['EXE.022 v0', 'EXE.020 v2']));
    const sup = await s.post('/atendimento/chamados', { painelId: 'painel-suporte', titulo: 'Ramal mudo' });
    const fora = await camila.post('/comercial/propostas', { ficha: ficha('EXE.023'), negociacaoId: sup.json().id });
    expect(fora.statusCode).toBe(400);
    expect(fora.json().error).toMatch(/não existe ou é de um painel de Vendas que você não vê/);
    // nada foi criado pela metade
    expect((await camila.get('/comercial/propostas')).json().some((p: any) => p.numero === 'EXE.023')).toBe(false);
  });

  it('a parte Propostas do card: quem não tem o Comercial não vê; um card de outro painel é 404', async () => {
    expect((await marina.get(`/comercial/propostas/da-negociacao/${negociacao.id}`)).statusCode).toBe(403);
    const sup = await s.post('/atendimento/chamados', { painelId: 'painel-suporte', titulo: 'Outro ramal mudo' });
    expect((await camila.get(`/comercial/propostas/da-negociacao/${sup.json().id}`)).statusCode).toBe(404);
  });

  it('uma negociação que a pessoa não vê é recusada; desligar tira a proposta do card', async () => {
    const sup = await s.post('/atendimento/chamados', { painelId: 'painel-suporte', titulo: 'Ramal mudo de novo' });
    expect((await camila.post(`/comercial/propostas/${id}/ligar`, { negociacaoId: sup.json().id })).json().error).toMatch(/não existe ou é de um painel de Vendas que você não vê/);
    const d = await camila.post(`/comercial/propostas/${id}/desligar`, {});
    expect(d.json()).toMatchObject({ coluna: 'gerada', negociacao: null });
    expect((await doCard()).map((p: any) => p.numero)).toEqual(['EXE.022']);
  });
});

describe('a Nova proposta já vem com os dados do cliente (2.6.5, decisão 0079)', () => {
  const boaVista: DadosDoCliente = {
    cliente: 'Clínica Boa Vista', razao: 'CLÍNICA BOA VISTA LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua da Paz, 10, Centro, Salvador - BA, CEP 40000-000',
    email_com: 'contato@boavista.exemplo', email_fin: 'financeiro@boavista.exemplo',
  };
  const vazio: DadosDoCliente = { cliente: '', razao: '', cnpj: '', endereco: '', email_com: '', email_fin: '' };
  let card = { id: '', codigo: '' };
  const negociacao = async (d: object) => {
    const r = await camila.post('/atendimento/chamados', { painelId: com.id, titulo: 'PABX em nuvem', ...d });
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as { id: string; codigo: string };
  };
  const doCliente = async (id: string, quem = camila) => (await quem.get(`/comercial/propostas/cliente-da-negociacao/${id}`)).json();
  const com6 = (numero: string, d: Partial<DadosDoCliente>, negociacaoId: string | null = card.id) => camila.post('/comercial/propostas', { ficha: ficha(numero, (f) => { Object.assign(f.geral, vazio, d); }), negociacaoId });
  beforeAll(async () => { card = await negociacao({ empresa: 'Clínica Boa Vista' }); });

  it('na primeira proposta da negociação, só o nome da empresa dela', async () => {
    expect(await doCliente(card.id)).toEqual({ dados: { ...vazio, cliente: 'Clínica Boa Vista' }, origem: 'negociacao', numero: null });
  });

  it('na segunda, os seis campos da anterior; o que ele trocou na mais nova vale para a próxima', async () => {
    expect((await com6('CBV.001', boaVista)).statusCode).toBe(201);
    expect(await doCliente(card.id)).toEqual({ dados: boaVista, origem: 'proposta', numero: 'CBV.001' });
    // a mais nova trocou o endereço e ficou sem os e-mails: eles vêm da anterior
    expect((await com6('CBV.002', { ...boaVista, endereco: 'Av. Nova, 99', email_com: '', email_fin: '' })).statusCode).toBe(201);
    expect(await doCliente(card.id)).toEqual({ dados: { ...boaVista, endereco: 'Av. Nova, 99' }, origem: 'proposta', numero: 'CBV.002' });
  });

  it('noutra negociação do mesmo cliente também; a proposta na lixeira não conta', async () => {
    const outra = await negociacao({ empresa: 'clinica boa vista', titulo: 'LineChat' });
    expect(await doCliente(outra.id)).toMatchObject({ numero: 'CBV.002', dados: { cnpj: boaVista.cnpj, endereco: 'Av. Nova, 99' } });
    const cbv2 = (await camila.get('/comercial/propostas')).json().find((p: any) => p.numero === 'CBV.002');
    expect((await camila.del(`/comercial/propostas/${cbv2.id}`)).statusCode).toBe(204);
    expect(await doCliente(outra.id)).toEqual({ dados: boaVista, origem: 'proposta', numero: 'CBV.001' });
    // outra empresa não puxa nada
    expect(await doCliente((await negociacao({ empresa: 'Clínica Boa Vista Sul' })).id)).toMatchObject({ origem: 'negociacao', dados: { cliente: 'Clínica Boa Vista Sul', cnpj: '' } });
  });

  it('o cliente do cadastro, sem proposta ainda: a razão social, o CNPJ, o endereço da matriz e o e-mail do Financeiro', async () => {
    const porto = newId();
    await app.db.insert(clients).values({ id: porto, tradeName: 'Porto Seguro Peças', legalName: 'PORTO COMÉRCIO DE PEÇAS LTDA', cnpj: '11444777000161' });
    await app.db.insert(clientUnits).values([
      { id: newId(), clientId: porto, name: 'Loja 2', address: 'Rua da Loja 2' }, { id: newId(), clientId: porto, name: 'Matriz', isMain: true, address: 'Av. do Porto, 500, Salvador - BA' },
    ]);
    await app.db.insert(clientContacts).values([
      { id: newId(), clientId: porto, name: 'Rita', role: 'TI', email: 'ti@porto.exemplo' }, { id: newId(), clientId: porto, name: 'Saiu', role: 'Financeiro', email: 'antigo@porto.exemplo', active: false },
      { id: newId(), clientId: porto, name: 'Ana', role: 'Financeiro', email: 'contas@porto.exemplo' },
    ]);
    const n = await negociacao({ clienteId: porto });
    const cadastro = { cliente: 'Porto Seguro Peças', razao: 'PORTO COMÉRCIO DE PEÇAS LTDA', cnpj: '11.444.777/0001-61', endereco: 'Av. do Porto, 500, Salvador - BA', email_com: '', email_fin: 'contas@porto.exemplo' };
    expect(await doCliente(n.id)).toEqual({ dados: cadastro, origem: 'cadastro', numero: null });
    // com uma proposta, valem os dados dela, e o cadastro completa o que ficou vazio
    expect((await com6('PSP.001', { ...cadastro, cliente: 'Porto Peças', endereco: '', email_com: 'oi@porto.exemplo' }, n.id)).statusCode).toBe(201);
    expect(await doCliente(n.id)).toEqual({ dados: { ...cadastro, cliente: 'Porto Peças', email_com: 'oi@porto.exemplo' }, origem: 'proposta', numero: 'PSP.001' });
    // quem não consulta os clientes não recebe o cadastro por aqui
    const papel = await s.post('/admin/roles', { name: 'Só vendas', description: 'sem os clientes', permissions: ['sales.read', 'tickets.work'] });
    expect(papel.statusCode, papel.body).toBe(201);
    const { id: brunoId, sessao: bruno } = await pessoa('Bruno Lima', 'bruno@gestor.local', 'Só vendas');
    expect((await s.put(`/atendimento/paineis/${com.id}`, { nome: 'Comercial', sigla: 'com', descricao: 'As negociações', cor: 'ok', tipo: 'vendas', acesso: 'escolhidos', pessoas: [ids.camila, ids.lia, brunoId], ajustes: {} })).statusCode).toBe(200);
    const n2 = await negociacao({ clienteId: porto, titulo: 'Só o cadastro' });
    const psp = (await camila.get('/comercial/propostas')).json().find((p: any) => p.numero === 'PSP.001');
    expect((await camila.del(`/comercial/propostas/${psp.id}`)).statusCode).toBe(204);
    expect(await doCliente(n2.id)).toMatchObject({ origem: 'cadastro' });
    expect(await doCliente(n2.id, bruno)).toEqual({ dados: { ...vazio, cliente: 'Porto Seguro Peças' }, origem: 'negociacao', numero: null });
    expect((await bruno.get('/comercial/propostas/clientes?busca=porto')).json()).toEqual([]);
  });

  it('na tela das Propostas, os clientes para escolher pelo começo do nome, da razão social ou do CNPJ', async () => {
    const busca = async (q: string, quem = camila) => (await quem.get(`/comercial/propostas/clientes?busca=${encodeURIComponent(q)}`)).json();
    expect(await busca('boa vista')).toEqual([{ dados: boaVista, origem: 'proposta', numero: 'CBV.001' }]);
    expect((await busca('porto')).map((c: any) => `${c.dados.cliente} ${c.origem} ${c.dados.endereco}`)).toEqual(['Porto Seguro Peças cadastro Av. do Porto, 500, Salvador - BA']);
    expect((await busca('11.444')).map((c: any) => c.dados.cnpj)).toEqual(['11.444.777/0001-61']);
    expect(await busca('ninguém assim')).toEqual([]);
  });

  it('quem não tem o Comercial não vê; um card de outro painel é 404', async () => {
    expect((await marina.get(`/comercial/propostas/cliente-da-negociacao/${card.id}`)).statusCode).toBe(403);
    expect((await marina.get('/comercial/propostas/clientes?busca=boa')).statusCode).toBe(403);
    const sup = await s.post('/atendimento/chamados', { painelId: 'painel-suporte', titulo: 'Mais um ramal mudo' });
    expect((await camila.get(`/comercial/propostas/cliente-da-negociacao/${sup.json().id}`)).statusCode).toBe(404);
  });
});

describe('a proposta feita fora, anexada (2.6.1, decisão 0075)', () => {
  let negociacao = { id: '', codigo: '' };
  let id = '';
  const PDF = Buffer.from('%PDF-1.7 a proposta da ATAKAI feita no Word');
  const DOCX = Buffer.from('PK\x03\x04 o contrato da ATAKAI');
  const arq = (nome: string, b: Buffer, tipo = 'application/pdf') => ({ nome, conteudo: `data:${tipo};base64,${b.toString('base64')}` });
  beforeAll(async () => {
    negociacao = (await camila.post('/atendimento/chamados', { painelId: com.id, titulo: 'LineChat 5 licenças', empresa: 'ATAKAI' })).json();
  });

  it('anexa no card: vira uma proposta (origem fora) com a v1, aparece no card e no quadro, e o histórico anota', async () => {
    const r = await camila.post('/comercial/propostas/anexar', {
      numero: 'ATK.001', totalMensal: 'R$ 1.490,00', negociacaoId: negociacao.id,
      arquivos: [arq('PropostaContrato_LineChat-ATK.pdf', PDF), arq('Contrato ATK.docx', DOCX, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')],
    });
    expect(r.statusCode, r.body).toBe(201);
    id = r.json().id;
    // sem cliente escrito, fica a empresa do card
    expect(r.json()).toMatchObject({ numero: 'ATK.001', origem: 'fora', cliente: 'ATAKAI', coluna: 'comercial', versao: 1, totalMensal: 'R$ 1.490,00', produtos: [], negociacao: { codigo: negociacao.codigo } });
    const v = r.json().versoes[0];
    expect(v).toMatchObject({ n: 1, por: 'Camila Souza', gerador: 'anexada (feita fora)', resumo: { total_mensal: 'R$ 1.490,00' } });
    expect(v.arquivos.map((a: any) => `${a.tipo} ${a.nome} ${a.bytes}`)).toEqual([`pdf PropostaContrato_LineChat-ATK.pdf ${PDF.length}`, `docx Contrato ATK.docx ${DOCX.length}`]);
    const baixado = await lia.get(`/${v.arquivos[0].url}`);
    expect(Buffer.from(baixado.rawPayload).equals(PDF)).toBe(true);
    expect((await camila.get(`/comercial/propostas/da-negociacao/${negociacao.id}`)).json()).toEqual([expect.objectContaining({ id, origem: 'fora', versao: 1 })]);
    expect((await lia.get('/comercial/propostas')).json()).toEqual(expect.arrayContaining([expect.objectContaining({ id, origem: 'fora', coluna: 'comercial' })]));
    const card = (await camila.get(`/atendimento/chamados/${negociacao.codigo}`)).json();
    expect((card.anotacoesLista as any[]).map((a) => a.texto)).toContain('Proposta ATK.001 (v1), feita fora do Gestão e anexada. Os arquivos estão na parte Propostas deste card.');
    expect(await auditoria()).toEqual(expect.arrayContaining([`Anexou a proposta ATK.001 (feita fora; 2 arquivos), na ${negociacao.codigo}`]));
  });

  it('a versão nova é outro Anexar; a feita fora não tem ficha, Gerar nem IA', async () => {
    const r = await camila.post(`/comercial/propostas/${id}/anexar`, { totalMensal: 'R$ 1.290,00', arquivos: [arq('PropostaContrato_LineChat-ATK v2.pdf', PDF)] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ versao: 2, totalMensal: 'R$ 1.290,00' });
    expect(r.json().versoes.map((v: any) => v.n)).toEqual([2, 1]);
    expect((await camila.post(`/comercial/propostas/${id}/gerar`, {})).json().error).toMatch(/feita fora/);
    expect((await camila.put(`/comercial/propostas/${id}`, { ficha: ficha('ATK.001') })).json().error).toMatch(/feita fora/);
    expect((await camila.post(`/comercial/propostas/${id}/conversa`, { texto: 'Troque o prazo.' })).json().error).toMatch(/feita fora/);
    // e uma gerada no Gestão não recebe arquivo de fora
    const gestao = (await criar(ficha('EXE.040'))).json().id;
    expect((await camila.post(`/comercial/propostas/${gestao}/anexar`, { arquivos: [arq('x.pdf', PDF)] })).json().error).toMatch(/gerada no Gestão.*Substituir/);
  });

  it('confere: o número livre, só PDF ou Word, até 20 MB; quem só lê não anexa', async () => {
    const dup = await camila.post('/comercial/propostas/anexar', { numero: 'atk.001', arquivos: [arq('a.pdf', PDF)] });
    expect(dup.statusCode).toBe(409);
    const html = await camila.post('/comercial/propostas/anexar', { numero: 'ATK.002', arquivos: [arq('proposta.pdf', Buffer.from('<html>não é pdf</html>'))] });
    expect(html.statusCode).toBe(400);
    expect(html.json().error).toBe('"proposta.pdf" não é PDF nem Word (.docx). Anexe a proposta em PDF ou em Word.');
    const grande = Buffer.concat([Buffer.from('%PDF-1.7 '), Buffer.alloc(20 * 1024 * 1024)]);
    const r = await camila.post('/comercial/propostas/anexar', { numero: 'ATK.002', arquivos: [arq('grande.pdf', grande)] });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('"grande.pdf" passa de 20 MB.');
    expect((await lia.post('/comercial/propostas/anexar', { numero: 'ATK.003', arquivos: [arq('a.pdf', PDF)] })).statusCode).toBe(403);
    // nada ficou pela metade
    expect((await camila.get('/comercial/propostas')).json().filter((p: any) => /^ATK/.test(p.numero)).map((p: any) => p.numero)).toEqual(['ATK.001']);
  });
});

/**
 * O Luan, 29/12: "peguei ela, alterei ela em um outro IA e eu quero substituir ela… mesmo que o gestão tenha gerado HDB.003, aí eu vou,
 * baixo ela, eu faço em outro lugar uma alteração e eu quero poder alterar dentro do sistema".
 */
describe('substituir o arquivo de uma versão por um da pessoa (2.6.5, decisão 0080)', () => {
  const MEU = Buffer.from('%PDF-1.7 a proposta que o Luan mudou noutro lugar');
  const OUTRO = Buffer.from('%PDF-1.7 e a segunda mudança dele');
  const WORD = Buffer.from('PK\x03\x04 a proposta dele em Word');
  const arq = (nome: string, b: Buffer) => ({ nome, conteudo: `data:application/octet-stream;base64,${b.toString('base64')}` });
  const versao = async (id: string, n = 1) => (await camila.get(`/comercial/propostas/${id}`)).json().versoes.find((v: any) => v.n === n);
  const rota = (id: string, v: any, i = 0) => `/comercial/propostas/${id}/versoes/${v.id}/arquivos/${v.arquivos[i].id}`;
  const baixar = async (a: any) => (await lia.get(`/${a.url}`)).rawPayload.toString();
  let id = '';
  let card = { id: '', codigo: '' };
  beforeAll(async () => {
    card = (await camila.post('/atendimento/chamados', { painelId: com.id, titulo: 'LinePBX do hospital', empresa: 'Hospital Exemplo' })).json();
    id = (await camila.post('/comercial/propostas', { ficha: ficha('EXE.060'), negociacaoId: card.id })).json().id;
    expect((await camila.post(`/comercial/propostas/${id}/gerar`, {})).statusCode).toBe(200);
  });

  it('o arquivo dele entra no lugar do gerado, na mesma versão e com o mesmo nome; o total e a ativação, como estão no dele', async () => {
    const antes = await versao(id);
    const r = await camila.post(`${rota(id, antes)}/substituir`, { arquivo: arq('hospital alterada pela outra IA.pdf', MEU), totalMensal: 'R$ 690,00', ativacao: 'ISENTO' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ versao: 1, totalMensal: 'R$ 690,00' });
    const v = r.json().versoes[0];
    expect(r.json().versoes).toHaveLength(1);
    expect(v.resumo).toMatchObject({ total_mensal: 'R$ 690,00', ativacao: 'ISENTO', paginas_proposta: 7 });
    expect(v.arquivos).toEqual([expect.objectContaining({
      nome: 'PropostaContrato_Ingline_EXE.060.pdf', tipo: 'pdf', bytes: MEU.length, troca: { por: 'Camila Souza', em: expect.any(String), enviado: 'hospital alterada pela outra IA.pdf' },
    })]);
    expect(JSON.stringify(v)).not.toMatch(/caminho|original/);
    // o endereço é outro (o navegador guarda o do antigo por uma hora), e o que baixa é o dele
    expect(v.arquivos[0].id).not.toBe(antes.arquivos[0].id);
    expect(await baixar(v.arquivos[0])).toBe(MEU.toString());
    expect((await camila.get('/comercial/propostas')).json().find((p: any) => p.id === id).totalMensal).toBe('R$ 690,00');
    // no card também, e o histórico anota
    expect((await camila.get(`/comercial/propostas/da-negociacao/${card.id}`)).json()[0].arquivos[0]).toMatchObject({ id: v.arquivos[0].id, troca: { por: 'Camila Souza' } });
    const doCard = (await camila.get(`/atendimento/chamados/${card.codigo}`)).json();
    expect((doCard.anotacoesLista as any[]).map((a) => a.texto)).toContain('Proposta EXE.060 (v1): o PDF foi trocado por um feito fora do Gestão. Está na parte Propostas deste card.');
    expect(await auditoria()).toEqual(expect.arrayContaining(['Substituiu o arquivo da v1 da proposta EXE.060 (PropostaContrato_Ingline_EXE.060.pdf) por "hospital alterada pela outra IA.pdf"']));
  });

  it('dá para trocar de novo (até por um Word, que aparece), e Voltar ao original traz o que o Gestão gerou, com os valores de antes', async () => {
    const r = await camila.post(`${rota(id, await versao(id))}/substituir`, { arquivo: arq('proposta final.docx', WORD) });
    expect(r.statusCode, r.body).toBe(200);
    const v = r.json().versoes[0];
    // sem os valores, ficam os que estavam
    expect(v.resumo).toMatchObject({ total_mensal: 'R$ 690,00', ativacao: 'ISENTO' });
    expect(v.arquivos).toEqual([expect.objectContaining({ nome: 'PropostaContrato_Ingline_EXE.060.docx', tipo: 'docx', troca: expect.objectContaining({ enviado: 'proposta final.docx' }) })]);
    expect(await baixar(v.arquivos[0])).toBe(WORD.toString());
    const o = await camila.post(`${rota(id, v)}/voltar`, {});
    expect(o.statusCode, o.body).toBe(200);
    const original = o.json().versoes[0];
    expect(original.resumo).toMatchObject({ total_mensal: 'R$ 750,00', ativacao: 'R$ 2.500,00' });
    expect(original.arquivos[0]).toMatchObject({ nome: 'PropostaContrato_Ingline_EXE.060.pdf', tipo: 'pdf' });
    expect(original.arquivos[0].troca).toBeUndefined();
    expect(await baixar(original.arquivos[0])).toBe('%PDF-1.4 proposta EXE.060');
    expect((await camila.post(`${rota(id, original)}/voltar`, {})).json().error).toMatch(/já é o original/);
    expect(await auditoria()).toEqual(expect.arrayContaining(['Voltou ao arquivo original da v1 da proposta EXE.060 (PropostaContrato_Ingline_EXE.060.pdf)']));
  });

  it('o próximo Gerar faz a v2 pela ficha; a v1 continua com o arquivo dele', async () => {
    await camila.post(`${rota(id, await versao(id))}/substituir`, { arquivo: arq('minha.pdf', OUTRO) });
    expect((await camila.post(`/comercial/propostas/${id}/gerar`, {})).json().versoes.map((v: any) => [v.n, !!v.arquivos[0].troca])).toEqual([[2, false], [1, true]]);
    expect(await baixar((await versao(id, 1)).arquivos[0])).toBe(OUTRO.toString());
  });

  it('com os documentos da VoiceNet, troca só o PDF escolhido; na feita fora, fica o nome do arquivo novo', async () => {
    const vn = (await criar(ficha('EXE.061', (f) => { f.prod.vn = true; Object.assign(f.vn, { canais: '10', cheio: '300,00', docs: true, numero: 'BA-EXE.061', operadora: 'Vivo', ddr: '10', ativ_cheio: '100,00' }); }))).json().id;
    const padrao = respostaDoGerador;
    respostaDoGerador = (d) => {
      const r = padrao(d) as Extract<RespostaDoGerador, { ok: true }>;
      return { ...r, arquivos: [...r.arquivos, { nome: 'PropostaContrato_VoiceNet_BA-EXE.061.pdf', tipo: 'pdf', empresa: 'VoiceNet', base64: Buffer.from('%PDF voicenet').toString('base64') }] };
    };
    const g = await camila.post(`/comercial/propostas/${vn}/gerar`, {});
    respostaDoGerador = padrao;
    expect(g.statusCode, g.body).toBe(200);
    const r = await camila.post(`${rota(vn, g.json().versoes[0], 1)}/substituir`, { arquivo: arq('vn.pdf', MEU) });
    expect(r.json().versoes[0].arquivos.map((a: any) => [a.nome, a.empresa, !!a.troca])).toEqual([
      ['PropostaContrato_Ingline_EXE.061.pdf', 'Ingline', false], ['PropostaContrato_VoiceNet_BA-EXE.061.pdf', 'VoiceNet', true],
    ]);
    const fora = (await camila.post('/comercial/propostas/anexar', { numero: 'EXE.062', arquivos: [arq('proposta v1.pdf', MEU)] })).json();
    const f = await camila.post(`${rota(fora.id, fora.versoes[0])}/substituir`, { arquivo: arq('proposta corrigida.pdf', OUTRO), totalMensal: 'R$ 100,00' });
    expect(f.json()).toMatchObject({ versao: 1, totalMensal: 'R$ 100,00' });
    expect(f.json().versoes[0].arquivos[0]).toMatchObject({ nome: 'proposta corrigida.pdf', troca: { enviado: 'proposta corrigida.pdf' } });
  });

  it('confere: só PDF ou Word, até 20 MB; quem só lê não troca; o arquivo que não é da versão é 404', async () => {
    const v = await versao(id);
    const html = await camila.post(`${rota(id, v)}/substituir`, { arquivo: arq('x.pdf', Buffer.from('<html>')) });
    expect(html.statusCode).toBe(400);
    expect(html.json().error).toMatch(/não é PDF nem Word/);
    const grande = await camila.post(`${rota(id, v)}/substituir`, { arquivo: arq('g.pdf', Buffer.concat([Buffer.from('%PDF-1.7 '), Buffer.alloc(20 * 1024 * 1024)])) });
    expect(grande.json().error).toBe('"g.pdf" passa de 20 MB.');
    expect((await lia.post(`${rota(id, v)}/substituir`, { arquivo: arq('x.pdf', MEU) })).statusCode).toBe(403);
    expect((await lia.post(`${rota(id, v)}/voltar`, {})).statusCode).toBe(403);
    expect((await camila.post(`/comercial/propostas/${id}/versoes/${v.id}/arquivos/nada/substituir`, { arquivo: arq('x.pdf', MEU) })).statusCode).toBe(404);
    expect((await versao(id)).arquivos[0].id).toBe(v.arquivos[0].id);
  });
});

describe('a lixeira', () => {
  it('tirar manda para a lixeira; restaurar volta (com o número livre)', async () => {
    const id = (await criar(ficha('EXE.030'))).json().id;
    expect((await camila.del(`/comercial/propostas/${id}`)).statusCode).toBe(204);
    expect((await camila.get(`/comercial/propostas/${id}`)).statusCode).toBe(404);
    expect((await camila.get('/comercial/propostas')).json().some((p: any) => p.id === id)).toBe(false);
    const lixeira = (await s.get('/admin/trash')).json() as Array<{ id: string; type: string; label: string }>;
    expect(lixeira).toEqual(expect.arrayContaining([expect.objectContaining({ id, type: 'proposal', label: 'Proposta EXE.030 · Escritório Exemplo' })]));
    // com o número tomado, não restaura
    const outra = (await criar(ficha('EXE.030'))).json().id;
    expect((await s.post(`/admin/trash/proposal/${id}/restore`, {})).statusCode).toBe(409);
    await camila.del(`/comercial/propostas/${outra}`);
    expect((await s.post(`/admin/trash/proposal/${id}/restore`, {})).statusCode).toBe(200);
    expect((await camila.get(`/comercial/propostas/${id}`)).statusCode).toBe(200);
  });
});
