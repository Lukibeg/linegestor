/**
 * As Propostas do Comercial na prévia (Patch 2.6): o mesmo que o servidor (apps/api/test/propostas.test.ts) — o quadro, o
 * número que é o nome, o Gerar com o que falta bloqueando, as versões, a ligação com a negociação (o PDF no campo Proposta do
 * card) e quem pode o quê. O gerador da prévia devolve os arquivos de exemplo, com o resumo contado pela ficha.
 */
import { describe, expect, it } from 'vitest';
import { FichaDaPropostaSchema, type FichaDaProposta } from '@gestor/shared';
import { demoApi } from './demo.js';
import { ApiError } from './types.js';
import { esperarConversasDemo } from './demo-propostas.js';

const api = demoApi.propostas;
type Quem = 'admin' | 'operador' | 'leitor' | 'camila';
async function entrar(quem: Quem) {
  await demoApi.auth.logout();
  return (await demoApi.auth.login(`${quem}@gestor.local`, 'demo')).user!;
}
async function erroDe(p: Promise<unknown>): Promise<ApiError> {
  try { await p; } catch (e) { if (e instanceof ApiError) return e; throw e; }
  throw new Error('Era para dar erro, e passou.');
}
const DEMORA = 30_000;
function ficha(numero: string, mudar: (f: FichaDaProposta) => void = () => {}): FichaDaProposta {
  const f = FichaDaPropostaSchema.parse({});
  Object.assign(f.geral, { numero, data: '2026-12-10', cliente: 'Escritório Exemplo', razao: 'ESCRITÓRIO EXEMPLO LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua Exemplo, 123, Centro, Salvador - BA, CEP 40000-000', email_com: 'contato@exemplo.com.br' });
  f.prod.pbx = true;
  Object.assign(f.pbx, { ramais: '25', agentes: '0', eq_tel: '20', eq_head: '5', cheio: '750,00' });
  f.ativ.cheio = '2.500,00';
  mudar(f);
  return f;
}

describe('as Propostas na prévia', () => {
  it('os exemplos: uma em cada coluna; a da Padaria Estrela ligada, com o PDF no campo Proposta do card', async () => {
    await entrar('camila');
    const lista = await api.listar();
    expect(lista.map((p) => `${p.numero}:${p.coluna}`).sort()).toEqual(['CLA.003:gerada', 'OVC.001:rascunho', 'PES.002:comercial']);
    const pes = lista.find((p) => p.numero === 'PES.002')!;
    expect(pes).toMatchObject({ cliente: 'Padaria Estrela', produtos: ['LinePBX', 'SIP Trunk'], totalMensal: 'R$ 1.250,00', versao: 1, negociacao: { titulo: 'PABX em nuvem — 40 ramais', empresa: 'Padaria Estrela' } });
    const p = await api.ler(pes.id);
    expect(p.versoes[0]!.arquivos.map((a) => `${a.empresa} ${a.tipo} ${a.nome}`)).toEqual([
      'Ingline pdf PropostaContrato_Ingline_PES.002.pdf', 'Ingline docx PropostaContrato_Ingline_PES.002.docx', 'VoiceNet pdf PropostaContrato_VoiceNet_BA-PES.002.pdf',
    ]);
    expect(p.versoes[0]!.arquivos[0]!.url).toMatch(/^data:application\/pdf;base64,JVBER/);
    expect(p.versoes[0]!.resumo).toMatchObject({ modelo_contrato: 'contrato_linepbx.docx', paginas_proposta: 8, total_mensal: 'R$ 1.250,00', ativacao: 'R$ 1.710,00', voicenet: { total_mensal: 'R$ 270,00', ativacao: 'ISENTO' } });
    const card = await demoApi.atendimento.chamado(p.negociacao!.codigo);
    const campo = (await demoApi.atendimento.opcoes()).campos.find((c) => c.painelId === card.painelId && c.nome === 'Proposta')!;
    expect(card.anexosDosCampos.filter((a) => a.campoId === campo.id).map((a) => a.nome)).toEqual(['PropostaContrato_Ingline_PES.002.pdf', 'PropostaContrato_VoiceNet_BA-PES.002.pdf']);
    expect(p.campoId).toBe(campo.id);
  }, DEMORA);

  it('quem não tem o Comercial não vê; quem só lê não muda', async () => {
    await entrar('operador');
    expect((await erroDe(api.listar())).status).toBe(403);
    await entrar('leitor');
    expect((await erroDe(api.criar(ficha('EXE.900')))).status).toBe(403);
  }, DEMORA);

  it('o número é o nome: o mesmo número é recusado; sem número, não cria', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.002'));
    expect(p).toMatchObject({ numero: 'EXE.002', coluna: 'rascunho', versao: 0, totalMensal: 'R$ 750,00' });
    const dup = await erroDe(api.criar(ficha(' exe.002 ')));
    expect([dup.status, dup.message]).toEqual([409, 'Já existe a proposta EXE.002 (Escritório Exemplo). Abra ela para gerar uma versão nova, ou use outro número.']);
    expect((await erroDe(api.criar(ficha('')))).message).toMatch(/Escreva o número da proposta/);
    // gravar o rascunho: o valor fica como foi escrito
    expect((await api.gravar(p.id, ficha('EXE.002', (f) => { f.pbx.cheio = 'R$ 1.673'; }))).ficha.pbx.cheio).toBe('R$ 1.673');
  }, DEMORA);

  it('gerar: o que falta bloqueia; depois, a v1 e a v2; ligar põe o PDF no card; desligar deixa', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.010', (f) => { f.geral.cnpj = ''; f.pbx.ramais = ''; }));
    expect((await erroDe(api.gerar(p.id))).message).toBe('Falta preencher: CNPJ; LinePBX: licenças de ramal.');
    await api.gravar(p.id, ficha('EXE.010'));
    const v1 = await api.gerar(p.id);
    expect(v1).toMatchObject({ coluna: 'gerada', versao: 1, totalMensal: 'R$ 750,00' });
    expect(v1.versoes[0]).toMatchObject({ n: 1, por: 'Camila Duarte', layoutAntigo: false, resumo: { modelo_contrato: 'contrato_linepbx.docx', paginas_proposta: 7, ativacao: 'R$ 2.500,00' } });
    expect(v1.versoes[0]!.arquivos.map((a) => a.nome)).toEqual(['PropostaContrato_Ingline_EXE.010.pdf', 'PropostaContrato_Ingline_EXE.010.docx']);
    const negs = await api.negociacoes('estrela');
    expect(negs).toEqual([expect.objectContaining({ titulo: 'PABX em nuvem — 40 ramais', empresa: 'Padaria Estrela', painel: 'Comercial', campos: [expect.objectContaining({ nome: 'Proposta' })] })]);
    const n = negs[0]!;
    const ligada = await api.ligar(p.id, { negociacaoId: n.id, campoId: n.campos[0]!.id });
    expect(ligada).toMatchObject({ coluna: 'comercial', negociacao: { codigo: n.codigo } });
    const antes = (await demoApi.atendimento.chamado(n.codigo)).anexosDosCampos.filter((a) => a.campoId === n.campos[0]!.id).length;
    expect((await api.gerar(p.id)).versoes.map((v) => v.n)).toEqual([2, 1]);
    const depois = (await demoApi.atendimento.chamado(n.codigo)).anexosDosCampos.filter((a) => a.campoId === n.campos[0]!.id);
    expect(depois).toHaveLength(antes + 1);
    expect(depois.at(-1)!.nome).toBe('PropostaContrato_Ingline_EXE.010.pdf');
    expect(await api.desligar(p.id)).toMatchObject({ coluna: 'gerada', negociacao: null });
    expect((await demoApi.atendimento.chamado(n.codigo)).anexosDosCampos.filter((a) => a.campoId === n.campos[0]!.id)).toHaveLength(antes + 1);
    expect((await erroDe(api.ligar(p.id, { negociacaoId: n.id, campoId: 'outro' }))).message).toBe('Esse campo não é um campo de arquivo do card desta negociação.');
  }, DEMORA);

  it('a lixeira: tirar e restaurar (com o número livre)', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.030'));
    await api.apagar(p.id);
    expect((await api.listar()).some((x) => x.id === p.id)).toBe(false);
    await entrar('admin');
    expect((await demoApi.admin.trash()).some((t) => t.type === 'proposal' && t.id === p.id && t.label === 'Proposta EXE.030 · Escritório Exemplo')).toBe(true);
    await demoApi.admin.restore('proposal', p.id);
    await entrar('camila');
    expect((await api.ler(p.id)).numero).toBe('EXE.030');
  }, DEMORA);
});

describe('a IA nas Propostas, na prévia (2.6.1: a IA não roda de verdade, e a tela diz)', () => {
  it('o pedido trabalha, fica pronto com os PDFs de exemplo e o Aplicar vira a versão', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.050'));
    const c = await api.pedirIa(p.id, 'Coloque "válida até o Natal" no rodapé.');
    expect(c.ia).toMatchObject({ ativa: true });
    expect(c.pedidos).toEqual([expect.objectContaining({ n: 1, situacao: 'trabalhando' })]);
    expect((await erroDe(api.pedirIa(p.id, 'Outra coisa.'))).status).toBe(409);
    await esperarConversasDemo();
    const pronto = (await api.conversa(p.id)).pedidos[0]!;
    expect(pronto).toMatchObject({ situacao: 'pronto', ajustes: ['gerar_proposta.py'], passos: ['Lendo gerador/gerar_proposta.py', 'Mudando gerador/gerar_proposta.py', 'Gerando a proposta', 'Conferindo as páginas'] });
    expect(pronto.resposta).toMatch(/Na prévia, a IA não roda de verdade/);
    expect(pronto.arquivos.map((a) => a.nome)).toEqual(['PropostaContrato_Ingline_EXE.050.pdf', 'PropostaContrato_Ingline_EXE.050.docx']);
    const v = await api.aplicarIa(p.id, pronto.id);
    expect(v.versoes[0]).toMatchObject({ n: 1, gerador: 'ajustado pela IA (pedido 1)' });
    expect((await api.conversa(p.id)).pedidos[0]).toMatchObject({ situacao: 'aplicado', versao: 1 });
    expect((await erroDe(api.aplicarIa(p.id, pronto.id))).status).toBe(400);
  }, DEMORA);

  it('a pergunta é só respondida; o Descartar volta ao que estava; quem só lê não pede', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.051'));
    await api.pedirIa(p.id, 'Quantas páginas tem a proposta?');
    await esperarConversasDemo();
    expect((await api.conversa(p.id)).pedidos[0]).toMatchObject({ situacao: 'respondido', arquivos: [] });
    await api.pedirIa(p.id, 'Tire a página do call center.');
    await esperarConversasDemo();
    const segundo = (await api.conversa(p.id)).pedidos[1]!;
    expect((await api.descartarIa(p.id, segundo.id)).pedidos[1]!.situacao).toBe('descartado');
    await entrar('leitor');
    expect((await erroDe(api.pedirIa(p.id, 'Mude a capa.'))).status).toBe(403);
  }, DEMORA);

  it('o e-mail com observações ganha o parágrafo marcado, e o Preencher com IA lê o CNPJ, a razão social e as quantidades', async () => {
    await entrar('camila');
    const e = await api.emailIa({ html: '<p>Olá, Rosa.</p>', obs: 'diga que a visita fica para segunda' });
    expect(e.html).toContain('<p>Olá, Rosa.</p>');
    expect(e.html).toContain('diga que a visita fica para segunda');
    expect(e.html).toContain('class="ph"');
    const r = await api.preencher('00793490000120\nCDTO - CLINICA DE DIAGNOSE LTDA\nRua Senador Theotonio Vilela 190, Brotas, Salvador BA 40279-435\ncontato@cdto.com.br\n40 ramais e 6 licenças de LineChat');
    expect(r.campos).toMatchObject({
      'geral.cnpj': '00.793.490/0001-20', 'geral.razao': 'CDTO - CLINICA DE DIAGNOSE LTDA', 'geral.email_com': 'contato@cdto.com.br',
      'geral.endereco': 'Rua Senador Theotonio Vilela 190, Brotas, Salvador BA 40279-435', 'pbx.ramais': '40', 'prod.pbx': true, 'chat.licencas': '6', 'prod.chat': true,
    });
  }, DEMORA);
});
