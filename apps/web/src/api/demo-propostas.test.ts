/**
 * As Propostas do Comercial na prévia (Patch 2.6): o mesmo que o servidor (apps/api/test/propostas.test.ts) — o quadro, o
 * número que é o nome, o Gerar com o que falta bloqueando, as versões, a ligação com a negociação (a parte Propostas do card,
 * 2.6.1), a feita fora anexada e quem pode o quê. O gerador da prévia devolve os arquivos de exemplo, com o resumo contado pela ficha.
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
  it('os exemplos: uma em cada coluna e uma feita fora; a da Padaria Estrela ligada, na parte Propostas do card', async () => {
    await entrar('camila');
    const lista = await api.listar();
    expect(lista.map((p) => `${p.numero}:${p.coluna}:${p.origem}`).sort()).toEqual(['CLA.003:gerada:gestao', 'CLV.001:comercial:fora', 'OVC.001:rascunho:gestao', 'PES.002:comercial:gestao']);
    const pes = lista.find((p) => p.numero === 'PES.002')!;
    expect(pes).toMatchObject({ cliente: 'Padaria Estrela', produtos: ['LinePBX', 'SIP Trunk'], totalMensal: 'R$ 1.250,00', versao: 1, negociacao: { titulo: 'PABX em nuvem — 40 ramais', empresa: 'Padaria Estrela' } });
    const p = await api.ler(pes.id);
    // um PDF de cada empresa, com a proposta e o contrato juntos (2.6.5): o .docx do contrato saiu
    expect(p.versoes[0]!.arquivos.map((a) => `${a.empresa} ${a.tipo} ${a.nome}`)).toEqual([
      'Ingline pdf PropostaContrato_Ingline_PES.002.pdf', 'VoiceNet pdf PropostaContrato_VoiceNet_BA-PES.002.pdf',
    ]);
    expect(p.versoes[0]!.arquivos[0]!.url).toMatch(/^data:application\/pdf;base64,JVBER/);
    expect(p.versoes[0]!.resumo).toMatchObject({ modelo_contrato: 'contrato_linepbx.docx', paginas_proposta: 8, total_mensal: 'R$ 1.250,00', ativacao: 'R$ 1.710,00', voicenet: { total_mensal: 'R$ 270,00', ativacao: 'ISENTO' } });
    const doCard = await api.daNegociacao(p.negociacao!.id);
    expect(doCard.map((x) => `${x.numero} v${x.versao}`)).toEqual(['PES.002 v1']);
    expect(doCard[0]!.arquivos.map((a) => a.nome)).toEqual(['PropostaContrato_Ingline_PES.002.pdf', 'PropostaContrato_VoiceNet_BA-PES.002.pdf']);
    // o histórico do card anota a versão, sem o PDF (ele está na parte Propostas)
    const card = await demoApi.atendimento.chamado(p.negociacao!.codigo);
    const nota = card.anotacoesLista.find((a) => /^Proposta PES\.002/.test(a.texto))!;
    expect([nota.texto, nota.anexos.length]).toEqual(['Proposta PES.002 (v1), gerada nas Propostas do Comercial. O PDF está na parte Propostas deste card.', 0]);
    expect(card.anexosDosCampos).toEqual([]);
    // a feita fora do exemplo: a Clínica Vida, com o PDF anexado
    const clv = await api.ler(lista.find((x) => x.numero === 'CLV.001')!.id);
    expect(clv).toMatchObject({ origem: 'fora', cliente: 'Clínica Vida', totalMensal: 'R$ 490,00', negociacao: { titulo: 'LineChat — 5 atendentes' } });
    expect(clv.versoes[0]).toMatchObject({ n: 1, gerador: 'anexada (feita fora)' });
    expect(clv.versoes[0]!.arquivos.map((a) => `${a.tipo} ${a.nome}`)).toEqual(['pdf Proposta LineChat - Clinica Vida.pdf']);
  }, DEMORA);

  it('a Nova proposta com os dados do cliente (2.6.5): os da proposta anterior do card; sem ela, o cadastro ou só o nome; e a busca', async () => {
    await entrar('camila');
    const estrela = (await api.negociacoes('estrela'))[0]!;
    const daEstrela = { cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua das Flores, 120, Pituba, Salvador - BA, CEP 41810-000', email_com: 'rosa@padariaestrela.exemplo.com.br', email_fin: 'contas@padariaestrela.exemplo.com.br' };
    expect(await api.clienteDaNegociacao(estrela.id)).toEqual({ dados: daEstrela, origem: 'proposta', numero: 'PES.002' });
    // sem proposta: o Hospital Vale Verde é cliente do cadastro; o Hotel Mar Azul ainda não é, e só tem o nome
    const hospital = (await api.negociacoes('60 canais'))[0]!;
    expect(await api.clienteDaNegociacao(hospital.id)).toMatchObject({ origem: 'cadastro', numero: null, dados: { cliente: 'Hospital Vale Verde', razao: 'Associação Hospitalar Vale Verde', endereco: 'Rua das Hortênsias, 45 — Salvador/BA' } });
    const hotel = (await api.negociacoes('mar azul'))[0]!;
    expect(await api.clienteDaNegociacao(hotel.id)).toEqual({ dados: { cliente: 'Hotel Mar Azul', razao: '', cnpj: '', endereco: '', email_com: '', email_fin: '' }, origem: 'negociacao', numero: null });
    // fora do card: os clientes para escolher
    expect(await api.clientes('estrel')).toEqual([{ dados: daEstrela, origem: 'proposta', numero: 'PES.002' }]);
    expect((await api.clientes('vale verde')).map((c) => `${c.dados.cliente} ${c.origem}`)).toEqual(['Hospital Vale Verde cadastro']);
    expect(await api.clientes('e')).toEqual([]);
    expect((await erroDe(api.clienteDaNegociacao('nao-existe'))).status).toBe(404);
  }, DEMORA);

  it('quem não tem o Comercial não vê; quem só lê não muda', async () => {
    await entrar('operador');
    expect((await erroDe(api.listar())).status).toBe(403);
    expect((await erroDe(api.clientes('estrela'))).status).toBe(403);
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
    expect(v1.versoes[0]!.arquivos.map((a) => a.nome)).toEqual(['PropostaContrato_Ingline_EXE.010.pdf']);
    const negs = await api.negociacoes('estrela');
    expect(negs).toEqual([expect.objectContaining({ titulo: 'PABX em nuvem — 40 ramais', empresa: 'Padaria Estrela', painel: 'Comercial' })]);
    expect(negs[0]).not.toHaveProperty('campos');
    const n = negs[0]!;
    const ligada = await api.ligar(p.id, { negociacaoId: n.id });
    expect(ligada).toMatchObject({ coluna: 'comercial', negociacao: { codigo: n.codigo } });
    expect((await api.gerar(p.id)).versoes.map((v) => v.n)).toEqual([2, 1]);
    expect((await api.daNegociacao(n.id)).find((x) => x.id === p.id)).toMatchObject({ versao: 2 });
    const notas = (await demoApi.atendimento.chamado(n.codigo)).anotacoesLista.filter((a) => /^Proposta EXE\.010/.test(a.texto)).map((a) => a.texto);
    expect(notas).toEqual(expect.arrayContaining(['Proposta EXE.010 (v1), gerada nas Propostas do Comercial. O PDF está na parte Propostas deste card.', 'Proposta EXE.010 (v2), gerada nas Propostas do Comercial. O PDF está na parte Propostas deste card.']));
    expect(await api.desligar(p.id)).toMatchObject({ coluna: 'gerada', negociacao: null });
    expect((await api.daNegociacao(n.id)).some((x) => x.id === p.id)).toBe(false);
    // a Nova proposta do card: nasce ligada
    const doCard = await api.criar(ficha('EXE.011'), n.id);
    expect(doCard).toMatchObject({ coluna: 'comercial', versao: 0, negociacao: { codigo: n.codigo } });
    expect((await api.daNegociacao(n.id)).map((x) => x.numero)).toContain('EXE.011');
    expect((await erroDe(api.criar(ficha('EXE.012'), 'nao-existe'))).message).toBe('Essa negociação não existe ou é de um painel de Vendas que você não vê.');
    expect((await api.listar()).some((x) => x.numero === 'EXE.012')).toBe(false);
  }, DEMORA);

  it('a feita fora: anexar no card, a versão nova, e o que ela não tem (ficha, Gerar, IA)', async () => {
    await entrar('camila');
    const n = (await api.negociacoes('mar azul'))[0]!;
    const pdf = `data:application/pdf;base64,${btoa('%PDF-1.7 a proposta do hotel')}`;
    const p = await api.anexar({ numero: 'HMA.001', cliente: '', totalMensal: 'R$ 1.100,00', negociacaoId: n.id, arquivos: [{ nome: 'Proposta Hotel.pdf', conteudo: pdf }] });
    expect(p).toMatchObject({ origem: 'fora', cliente: 'Hotel Mar Azul', coluna: 'comercial', versao: 1, totalMensal: 'R$ 1.100,00', negociacao: { codigo: n.codigo } });
    expect(p.versoes[0]!.arquivos[0]).toMatchObject({ nome: 'Proposta Hotel.pdf', tipo: 'pdf', url: pdf });
    expect((await api.daNegociacao(n.id)).map((x) => `${x.numero} ${x.origem}`)).toEqual(['HMA.001 fora']);
    expect((await demoApi.atendimento.chamado(n.codigo)).anotacoesLista.map((a) => a.texto)).toContain('Proposta HMA.001 (v1), feita fora do Gestão e anexada. Os arquivos estão na parte Propostas deste card.');
    const v2 = await api.anexarVersao(p.id, { totalMensal: '', arquivos: [{ nome: 'Proposta Hotel v2.pdf', conteudo: pdf }] });
    expect(v2.versoes.map((v) => v.n)).toEqual([2, 1]);
    expect((await erroDe(api.gerar(p.id))).message).toMatch(/feita fora/);
    expect((await erroDe(api.gravar(p.id, ficha('HMA.001')))).message).toMatch(/feita fora/);
    expect((await erroDe(api.pedirIa(p.id, { texto: 'Troque o prazo.' }))).message).toMatch(/feita fora/);
    expect((await erroDe(api.anexar({ numero: 'hma.001', cliente: '', totalMensal: '', negociacaoId: null, arquivos: [{ nome: 'a.pdf', conteudo: pdf }] }))).status).toBe(409);
    const html = await erroDe(api.anexar({ numero: 'HMA.002', cliente: '', totalMensal: '', negociacaoId: null, arquivos: [{ nome: 'proposta.pdf', conteudo: `data:application/pdf;base64,${btoa('<html>')}` }] }));
    expect(html.message).toBe('"proposta.pdf" não é PDF nem Word (.docx). Anexe a proposta em PDF ou em Word.');
    const gestao = await api.criar(ficha('EXE.060'));
    expect((await erroDe(api.anexarVersao(gestao.id, { totalMensal: '', arquivos: [{ nome: 'a.pdf', conteudo: pdf }] }))).message).toMatch(/gerada no Gestão/);
    await entrar('leitor');
    expect((await erroDe(api.anexar({ numero: 'HMA.003', cliente: '', totalMensal: '', negociacaoId: null, arquivos: [{ nome: 'a.pdf', conteudo: pdf }] }))).status).toBe(403);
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

describe('substituir o arquivo de uma versão, na prévia (2.6.5: como o servidor)', () => {
  it('o arquivo da pessoa entra na mesma versão, com o nome de sempre e os valores dele; Voltar ao original traz o gerado; quem só lê não troca', async () => {
    await entrar('camila');
    const p = await api.gerar((await api.criar(ficha('EXE.070'))).id);
    const v = p.versoes[0]!, a = v.arquivos[0]!;
    const meu = `data:application/pdf;base64,${btoa('%PDF-1.7 mudada noutro lugar')}`;
    const t = await api.substituirArquivo(p.id, v.id, a.id, { arquivo: { nome: 'mudada.pdf', conteudo: meu }, totalMensal: 'R$ 700,00', ativacao: '' });
    expect(t.totalMensal).toBe('R$ 700,00');
    expect(t.versoes).toHaveLength(1);
    expect(t.versoes[0]!.resumo.ativacao).toBe(v.resumo.ativacao);
    expect(t.versoes[0]!.arquivos).toEqual([expect.objectContaining({ nome: a.nome, url: meu, troca: { por: 'Camila Duarte', em: expect.any(String), enviado: 'mudada.pdf' } })]);
    expect(t.versoes[0]!.arquivos[0]!.id).not.toBe(a.id);
    // trocar de novo (por um Word) não perde o original
    const w = await api.substituirArquivo(p.id, v.id, t.versoes[0]!.arquivos[0]!.id, { arquivo: { nome: 'final.docx', conteudo: `data:application/octet-stream;base64,${btoa('PK\x03\x04 word')}` }, totalMensal: 'R$ 650,00', ativacao: '' });
    expect(w.versoes[0]!.arquivos[0]).toMatchObject({ nome: 'PropostaContrato_Ingline_EXE.070.docx', tipo: 'docx' });
    const o = await api.voltarAoOriginal(p.id, v.id, w.versoes[0]!.arquivos[0]!.id);
    expect(o.versoes[0]).toEqual(v);
    expect((await erroDe(api.voltarAoOriginal(p.id, v.id, a.id))).message).toBe('Este arquivo já é o original da versão.');
    expect((await erroDe(api.substituirArquivo(p.id, v.id, a.id, { arquivo: { nome: 'x.pdf', conteudo: btoa('<html>') }, totalMensal: '', ativacao: '' }))).message).toMatch(/não é PDF nem Word/);
    await entrar('leitor');
    expect((await erroDe(api.substituirArquivo(p.id, v.id, a.id, { arquivo: { nome: 'x.pdf', conteudo: meu }, totalMensal: '', ativacao: '' }))).status).toBe(403);
  }, DEMORA);
});

describe('a IA nas Propostas, na prévia (2.6.1: a IA não roda de verdade, e a tela diz)', () => {
  it('o pedido trabalha, fica pronto com o PDF de exemplo e o Aplicar vira a versão', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.050'));
    const c = await api.pedirIa(p.id, { texto: 'Coloque "válida até o Natal" no rodapé.' });
    expect(c.ia).toMatchObject({ ativa: true });
    expect(c.pedidos).toEqual([expect.objectContaining({ n: 1, situacao: 'trabalhando' })]);
    expect((await erroDe(api.pedirIa(p.id, { texto: 'Outra coisa.' }))).status).toBe(409);
    await esperarConversasDemo();
    const pronto = (await api.conversa(p.id)).pedidos[0]!;
    expect(pronto).toMatchObject({ situacao: 'pronto', ajustes: ['gerar_proposta.py'], passos: ['Lendo a proposta e o gerador', 'Mudando gerador/gerar_proposta.py', 'Gerando a proposta', 'Conferindo as páginas'] });
    expect(pronto.resposta).toMatch(/Na prévia, a IA não roda de verdade/);
    expect(pronto.arquivos.map((a) => a.nome)).toEqual(['PropostaContrato_Ingline_EXE.050.pdf']);
    const v = await api.aplicarIa(p.id, pronto.id);
    expect(v.versoes[0]).toMatchObject({ n: 1, gerador: 'ajustado pela IA (pedido 1)' });
    expect((await api.conversa(p.id)).pedidos[0]).toMatchObject({ situacao: 'aplicado', versao: 1 });
    expect((await erroDe(api.aplicarIa(p.id, pronto.id))).status).toBe(400);
  }, DEMORA);

  it('a pergunta é só respondida; o Descartar volta ao que estava; quem só lê não pede', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.051'));
    await api.pedirIa(p.id, { texto: 'Quantas páginas tem a proposta?' });
    await esperarConversasDemo();
    expect((await api.conversa(p.id)).pedidos[0]).toMatchObject({ situacao: 'respondido', arquivos: [] });
    await api.pedirIa(p.id, { texto: 'Tire a página do call center.' });
    await esperarConversasDemo();
    const segundo = (await api.conversa(p.id)).pedidos[1]!;
    expect((await api.descartarIa(p.id, segundo.id)).pedidos[1]!.situacao).toBe('descartado');
    await entrar('leitor');
    expect((await erroDe(api.pedirIa(p.id, { texto: 'Mude a capa.' }))).status).toBe(403);
  }, DEMORA);

  it('as imagens vão com o pedido e aparecem na conversa; o que não é imagem é recusado (2.6.5)', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.052'));
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const c = await api.pedirIa(p.id, { texto: 'Ponha esta logo na capa.', imagens: [{ nome: 'logo.png', conteudo: png }] });
    expect(c.pedidos[0]!.imagens).toEqual([expect.objectContaining({ nome: 'logo.png', bytes: 70, url: png })]);
    await esperarConversasDemo();
    expect((await erroDe(api.pedirIa(p.id, { texto: 'E esta.', imagens: [{ nome: 'foto.png', conteudo: `data:image/png;base64,${btoa('%PDF-1.7')}` }] }))).message).toMatch(/não é uma imagem que a IA lê/);
  }, DEMORA);

  it('Parar encerra o pedido na hora, sem resultado; o que já terminou não se para (2.6.5)', async () => {
    await entrar('camila');
    const p = await api.criar(ficha('EXE.053'));
    const pedido = (await api.pedirIa(p.id, { texto: 'Mude a capa.' })).pedidos[0]!;
    expect((await api.pararIa(p.id, pedido.id)).pedidos[0]).toMatchObject({ situacao: 'parado', arquivos: [] });
    await esperarConversasDemo();
    expect((await api.conversa(p.id)).pedidos[0]).toMatchObject({ situacao: 'parado', arquivos: [], resposta: null });
    expect((await erroDe(api.pararIa(p.id, pedido.id))).message).toBe('Esse pedido já terminou.');
  }, DEMORA);

  it('o e-mail com observações ganha o parágrafo marcado, e o Preencher com IA lê o CNPJ, a razão social e as quantidades', async () => {
    await entrar('camila');
    const e = await api.emailIa({ html: '<p>Olá, Rosa.</p>', obs: 'diga que a visita fica para segunda' });
    expect(e.html).toContain('<p>Olá, Rosa.</p>');
    expect(e.html).toContain('diga que a visita fica para segunda');
    expect(e.html).toContain('class="ph"');
    const r = await api.preencher('00793490000120\nCDTO - CLINICA DE DIAGNOSE LTDA\nRua Senador Theotonio Vilela 190, Brotas, Salvador BA 40279-435\ncontato@cdto.com.br\n40 ramais e 6 licenças de LineChat');
    expect(r.campos).toMatchObject({
      'geral.cnpj': '00.793.490/0001-20', 'geral.razao': 'CLINICA DE DIAGNOSE LTDA', 'geral.email_com': 'contato@cdto.com.br',
      'geral.endereco': 'Rua Senador Theotonio Vilela 190, Brotas, Salvador BA 40279-435', 'pbx.ramais': '40', 'prod.pbx': true, 'chat.licencas': '6', 'prod.chat': true,
    });
  }, DEMORA);
});
