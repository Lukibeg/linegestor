/**
 * 2.6.1 — a IA nas Propostas (decisão 0074). A conversa (o pedido do Luan, 18/12: "eu quero que ela possa alterar qualquer
 * coisa… inclusive a estrutura de como é feita a proposta"), as observações do e-mail e o Preencher com IA.
 *
 * Aqui a IA é a OpenAI de mentira (a resposta de cada volta, em roteiro) e a pasta de trabalho do contêiner também (a de verdade
 * é conferida pelo `servicos/propostas/teste_sessoes.py`): o que se testa é o Gestão em volta — o laço, as ferramentas, o que fica
 * guardado, o Aplicar e o Descartar, a ficha, o uso e quem pode o quê.
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { proposalAiTurns } from '@gestor/db';
import { fichaNova, type DadosDaProposta, type FichaDaProposta } from '@gestor/shared';
import { makeApp, Session, type App } from './helpers.js';
import { usarFerramentasDasPropostas, type RespostaDoGerador } from '../src/services/propostas.js';
import { esperarConversas, esquecerLimitesDasPropostas } from '../src/services/propostasIa.js';
import { trocarFerramentasIa } from '../src/services/baseIa.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';

let app: App;
let s: Session;
let camila: Session;
let lia: Session;
let pasta: string;
const PNG = 'iVBORw0KGgo=';
const b64 = (t: string) => Buffer.from(t).toString('base64');
const de64 = (t: string) => Buffer.from(t, 'base64').toString();

// ---------- o gerador e a pasta de trabalho de mentira ----------

const geracoes: Array<{ dados: DadosDaProposta; ajustes: string[] }> = [];
const gerador = async (d: DadosDaProposta, ajustes: Array<{ nome: string; base64: string }> = []): Promise<RespostaDoGerador> => {
  geracoes.push({ dados: d, ajustes: ajustes.map((a) => `${a.nome}=${de64(a.base64)}`) });
  return {
    ok: true, gerador: 'b'.repeat(64),
    resumo: { modelo_contrato: 'contrato_linepbx.docx', paginas_proposta: 7, paginas_contrato: 9, contrato_layout: 'tema da proposta', total_mensal: 'R$ 750,00', ativacao: 'R$ 2.500,00' },
    arquivos: [{ nome: `PropostaContrato_Ingline_${d.numero_proposta}.pdf`, tipo: 'pdf', empresa: 'Ingline', base64: b64('%PDF normal') }],
  };
};
type PastaFalsa = { ajustes: Map<string, string>; bom: Map<string, string> | null; dados: DadosDaProposta; gerou: boolean; fechada: boolean; voltou: boolean };
const pastas = new Map<string, PastaFalsa>();
const aberturas: Array<{ dados: DadosDaProposta; ajustes: string[]; imagens: string[] }> = [];
let nPasta = 0;
/** o gerar de mentira devolve as páginas que mudaram, como o de verdade (desligado, para os roteiros simples) */
let mostraPaginas = false;
/** a pasta que sumiu (o contêiner reiniciou no meio) */
let semPasta = false;
/** o gerador de mentira para com erro quando um ajuste diz "quebrado" */
const sessao = {
  abrir: async (dados: DadosDaProposta, ajustes: Array<{ nome: string; base64: string }>, imagens: Array<{ nome: string; base64: string }> = []) => {
    const id = `p${++nPasta}`;
    pastas.set(id, { ajustes: new Map(ajustes.map((a) => [a.nome, de64(a.base64)])), bom: null, dados, gerou: false, fechada: false, voltou: false });
    aberturas.push({ dados, ajustes: ajustes.map((a) => `${a.nome}=${de64(a.base64)}`), imagens: imagens.map((i) => i.nome) });
    return { ok: true as const, sessao: id };
  },
  ferramenta: async (id: string, nome: string, args: Record<string, any>) => {
    const p = pastas.get(id)!;
    if (semPasta) return { ok: false, texto: 'A pasta de trabalho dessa conversa não existe mais (passou de 30 minutos parada).' };
    if (nome === 'panorama') return { ok: true, texto: 'A PROPOSTA DE AGORA, saida/x.pdf: 16 páginas\nO GERADOR, gerador/gerar_proposta.py' };
    if (nome === 'trocar_texto') { p.ajustes.set(String(args.caminho).replace(/^gerador\//, ''), String(args.novo)); return { ok: true, texto: 'Trocado.' }; }
    if (nome === 'gerar_proposta') {
      if ([...p.ajustes.values()].some((t) => t.includes('quebrado'))) return { ok: false, texto: 'O gerador parou com erro:\nNameError: totalx' };
      p.gerou = true;
      p.bom = new Map(p.ajustes);
      return { ok: true, texto: 'Gerou.', arquivos: ['x.pdf'], ...(mostraPaginas ? { imagens: [PNG] } : {}) };
    }
    if (nome === 'ver_paginas') return { ok: true, texto: 'Páginas 1 a 1.', imagens: [PNG] };
    if (nome === 'ler_arquivo') return { ok: true, texto: '1\timport os' };
    return { ok: false, texto: `Não existe a ferramenta ${nome}.` };
  },
  dados: async (id: string, dados: DadosDaProposta) => { pastas.get(id)!.dados = dados; return { ok: true as const }; },
  fim: async (id: string, voltar = false) => {
    const p = pastas.get(id)!;
    p.fechada = true;
    p.voltou = voltar;
    return {
      ok: true as const,
      ajustes: [...(voltar ? p.bom ?? [] : p.ajustes)].map(([nome, t]) => ({ nome, base64: b64(t) })),
      arquivos: p.gerou ? [
        { nome: `PropostaContrato_Ingline_${p.dados.numero_proposta}.pdf`, tipo: 'pdf' as const, empresa: 'Ingline' as const, base64: b64(`%PDF da IA ${p.dados.cliente}`) },
        { nome: `PropostaContrato_Ingline_${p.dados.numero_proposta}.docx`, tipo: 'docx' as const, empresa: 'Ingline' as const, base64: b64('PK') },
      ] : [],
      resumo: p.gerou ? { total_mensal: 'R$ 750,00', ativacao: 'R$ 2.500,00', contrato_layout: 'tema da proposta' } : null,
    };
  },
};

/** o relógio e a espera da conversa, de mentira: os testes não esperam de verdade, e podem pular minutos */
const esperas: number[] = [];
let agora: (() => number) | null = null;

// ---------- a OpenAI de mentira: uma resposta por volta, em roteiro ----------

type Fala = { texto?: string; chamadas?: Array<[string, Record<string, unknown>]> };
type Volta = Fala | Error | (() => Promise<Response>);
let roteiro: Volta[] = [];
/** o que ela responde quando o roteiro acaba */
let depois: Volta = { texto: 'Acabou o roteiro.' };
const corpos: any[] = [];
function responderCom(...voltas: Volta[]) { roteiro = voltas; corpos.length = 0; esperas.length = 0; depois = { texto: 'Acabou o roteiro.' }; }
/** o erro do provedor, com o status e os cabeçalhos dele */
const recusa = (status: number, mensagem: string, headers: Record<string, string> = {}) => async () => new Response(JSON.stringify({ error: { message: mensagem } }), { status, headers });
const fala = (v: Fala, i: number) => ({
  choices: [{
    message: { role: 'assistant', content: v.texto ?? null, ...(v.chamadas ? { tool_calls: v.chamadas.map(([nome, args], j) => ({ id: `c${i}_${j}`, type: 'function', function: { name: nome, arguments: JSON.stringify(args) } })) } : {}) },
    finish_reason: v.chamadas ? 'tool_calls' : 'stop',
  }],
  usage: { prompt_tokens: 1000, completion_tokens: 100 },
});

function ficha(numero: string, mudar: (f: FichaDaProposta) => void = () => {}): FichaDaProposta {
  const f = fichaNova('2026-12-18');
  Object.assign(f.geral, { numero, cliente: 'Escritório Exemplo', razao: 'ESCRITÓRIO EXEMPLO LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua Exemplo, 123, Centro, Salvador - BA, CEP 40000-000', email_com: 'contato@exemplo.com.br' });
  f.prod.pbx = true;
  Object.assign(f.pbx, { ramais: '25', agentes: '0', servidores: '1', cheio: '750,00' });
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
  return sessao;
}
const criar = async (numero: string) => {
  const r = await camila.post('/comercial/propostas', { ficha: ficha(numero) });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
};
const conversa = async (id: string) => (await camila.get(`/comercial/propostas/${id}/conversa`)).json();
async function pedir(id: string, texto: string, imagens?: Array<{ nome: string; conteudo: string }>) {
  const r = await camila.post(`/comercial/propostas/${id}/conversa`, { texto, ...(imagens ? { imagens } : {}) });
  expect(r.statusCode, r.body).toBe(202);
  await esperarConversas();
  return (await conversa(id)).pedidos.at(-1);
}
const auditoria = async () => ((await s.get('/admin/audit?pageSize=100&entityType=proposal')).json().items as Array<{ summary: string }>).map((a) => a.summary);

beforeAll(async () => {
  app = await makeApp();
  pasta = await mkdtemp(join(tmpdir(), 'propostas-ia-'));
  usarFerramentasDasPropostas({ pasta: () => pasta, gerar: gerador, sessao, esperar: async (ms) => { esperas.push(ms); }, agora: () => agora?.() ?? Date.now() });
  trocarFerramentasIa({
    fetchFn: (async (_url: string, init: RequestInit) => {
      const corpo = JSON.parse(String(init.body));
      corpos.push(corpo);
      const v = roteiro.shift() ?? depois;
      if (typeof v === 'function') return v();
      if (v instanceof Error) return new Response(JSON.stringify({ error: { message: v.message } }), { status: 500 });
      return new Response(JSON.stringify(fala(v, corpos.length)), { status: 200 });
    }) as unknown as typeof fetch,
  });
  s = new Session(app);
  await s.login();
  camila = await pessoa('Camila Souza', 'camila@gestor.local', 'comercial');
  const leitura = await s.post('/admin/roles', { name: 'Leitor do Comercial', description: 'só lê', permissions: ['records.read', 'support.read', 'sales.read'] });
  expect(leitura.statusCode, leitura.body).toBe(201);
  lia = await pessoa('Lia Rocha', 'lia@gestor.local', 'Leitor do Comercial');
});
beforeEach(() => esquecerLimitesDasPropostas());
afterAll(async () => {
  usarFerramentasDasPropostas(null);
  trocarFerramentasIa({ fetchFn: (...a) => fetch(...a) });
  await esperarSegundoPlano();
  await rm(pasta, { recursive: true, force: true });
  await app.close();
});

describe('a conversa com a IA na proposta', () => {
  it('sem a IA da base ligada, o pedido diz onde ligar', async () => {
    const id = await criar('IA.000');
    const r = await camila.post(`/comercial/propostas/${id}/conversa`, { texto: 'Tire a página do call center.' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/Administração › Ajustes › IA da base/);
    expect((await conversa(id)).ia).toMatchObject({ ativa: false });
  });

  it('liga a IA da base (OpenAI) e quem só lê não pede', async () => {
    const r = await s.put('/base/ia/ajustes', { ativo: true, provedor: 'openai', modelo: 'gpt-teste', modeloNome: 'GPT Teste', chave: 'sk-falsa' });
    expect(r.statusCode, r.body).toBe(200);
    const id = await criar('IA.001');
    expect((await conversa(id)).ia).toMatchObject({ ativa: true, modelo: 'GPT Teste' });
    expect((await lia.post(`/comercial/propostas/${id}/conversa`, { texto: 'Mude o rodapé.' })).statusCode).toBe(403);
    expect((await lia.get(`/comercial/propostas/${id}/conversa`)).statusCode).toBe(200);
  });

  let id = '';
  it('a IA muda o gerador, gera, vê a página e conclui: o resultado fica pronto para aplicar, com os passos e o uso', async () => {
    id = await criar('IA.002');
    responderCom(
      { texto: 'Vou ler o gerador.', chamadas: [['ler_arquivo', { caminho: 'gerador/gerar_proposta.py' }]] },
      { chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'rodapé', novo: 'rodapé com o Natal' }], ['gerar_proposta', {}]] },
      { chamadas: [['ver_paginas', { arquivo: 'x.pdf', de: 1 }]] },
      { chamadas: [['concluir', { resposta: 'Coloquei a frase do Natal no rodapé de todas as páginas.' }]] },
    );
    const p = await pedir(id, 'Coloque "válida até o Natal" no rodapé.');
    expect(p).toMatchObject({
      n: 1, texto: 'Coloque "válida até o Natal" no rodapé.', situacao: 'pronto', resposta: 'Coloquei a frase do Natal no rodapé de todas as páginas.',
      ajustes: ['gerar_proposta.py'], mudouFicha: false, erro: null, versao: null, por: 'Camila Souza', resumo: { total_mensal: 'R$ 750,00' },
    });
    expect(p.passos).toEqual(['Lendo a proposta e o gerador', 'Lendo gerador/gerar_proposta.py', 'Mudando gerador/gerar_proposta.py', 'Gerando a proposta', 'Conferindo as páginas']);
    // um arquivo só (2.6.5): o PDF, com a proposta e o contrato
    expect(p.arquivos.map((a: any) => a.nome)).toEqual(['PropostaContrato_Ingline_IA.002.pdf']);
    const pdf = await camila.get(p.arquivos[0].url.replace(/^comercial/, '/comercial'));
    expect(pdf.statusCode).toBe(200);
    expect(pdf.body).toBe('%PDF da IA Escritório Exemplo');
    // a 1ª volta leva as instruções, o pedido e as ferramentas; o resultado de ver_paginas leva a imagem
    expect(corpos[0].model).toBe('gpt-teste');
    expect(corpos[0].messages[0].content).toMatch(/qualquer coisa/);
    expect(corpos[0].messages[0].content).toMatch(/O vendedor recebe só o PDF/);
    expect(corpos[0].messages[1].content).toContain('válida até o Natal');
    expect(corpos[0].tools.map((t: any) => t.function.name)).toEqual(['listar_arquivos', 'ler_arquivo', 'buscar', 'trocar_texto', 'escrever_arquivo', 'rodar_python', 'mudar_ficha', 'gerar_proposta', 'ler_texto_pdf', 'ver_paginas', 'concluir']);
    expect(corpos[3].messages.at(-1).content[1]).toEqual({ type: 'image_url', image_url: { url: `data:image/png;base64,${PNG}` } });
    expect(pastas.get(`p${nPasta}`)!.fechada).toBe(true);
    // o uso do mês conta o pedido e os tokens
    expect((await s.get('/base/ia/ajustes')).json().uso).toMatchObject({ propostas: 1, entrada: 4000, saida: 400 });
    expect(await auditoria()).toEqual(expect.arrayContaining([expect.stringContaining('Pediu à IA na proposta IA.002: Coloque "válida até o Natal" no rodapé.')]));
  });

  it('um pedido por vez em cada proposta', async () => {
    // soltar só depois que a IA (falsa) foi chamada: o pedido roda em segundo plano e pode demorar a chegar nela
    let soltar: () => void = () => {};
    let chamada: () => void = () => {};
    const chamou = new Promise<void>((ok) => { chamada = ok; });
    responderCom(() => new Promise((ok) => { soltar = () => ok(new Response(JSON.stringify({ error: { message: 'Incorrect API key provided' } }), { status: 401 })); chamada(); }));
    const r1 = await camila.post(`/comercial/propostas/${id}/conversa`, { texto: 'Mais uma coisa.' });
    expect(r1.statusCode).toBe(202);
    const r2 = await camila.post(`/comercial/propostas/${id}/conversa`, { texto: 'E outra.' });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().error).toMatch(/ainda está trabalhando/);
    await chamou;
    soltar();
    await esperarConversas();
    const p = (await conversa(id)).pedidos.at(-1);
    expect(p).toMatchObject({ n: 2, situacao: 'erro' });
    expect(p.erro).toMatch(/A chave da IA foi recusada/);
    // o resultado pronto de antes continua valendo
    expect((await conversa(id)).pedidos[0].situacao).toBe('pronto');
  });

  it('a pergunta que não muda nada é só respondida (não tem o que aplicar)', async () => {
    responderCom({ texto: 'A proposta tem 7 páginas e o contrato, 9.' });
    const p = await pedir(id, 'Quantas páginas tem?');
    expect(p).toMatchObject({ n: 3, situacao: 'respondido', resposta: 'A proposta tem 7 páginas e o contrato, 9.', arquivos: [], ajustes: ['gerar_proposta.py'] });
    const r = await camila.post(`/comercial/propostas/${id}/conversa/${p.id}/aplicar`, {});
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/não tem o que aplicar/);
  });

  it('o pedido seguinte continua do resultado ainda não aplicado; ao ficar pronto, o de antes vira "continuado"', async () => {
    responderCom(
      { chamadas: [['trocar_texto', { caminho: 'gerador/contrato.txt', antigo: 'a', novo: 'cláusula nova' }]] },
      { texto: 'Incluí a cláusula.' },
    );
    const p = await pedir(id, 'Inclua a cláusula de fidelidade de 12 meses.');
    expect(aberturas.at(-1)!.ajustes).toEqual(['gerar_proposta.py=rodapé com o Natal']);
    // mudou e não gerou: o Gestão gera no fim, sozinho
    expect(p).toMatchObject({ situacao: 'pronto', ajustes: ['contrato.txt', 'gerar_proposta.py'], resposta: 'Incluí a cláusula.' });
    expect(p.passos.at(-1)).toBe('Gerando a proposta');
    const pedidos = (await conversa(id)).pedidos;
    expect(pedidos.map((x: any) => `${x.n}:${x.situacao}`)).toEqual(['1:substituido', '2:erro', '3:respondido', '4:pronto']);
  });

  it('Aplicar: vira a versão, a proposta guarda o gerador ajustado e o Gerar da ficha usa os ajustes', async () => {
    const p = (await conversa(id)).pedidos.at(-1);
    // o resultado que ficou pronto antes do 2.6.5 ainda tem o .docx guardado: não aparece e não vai para a versão
    const [turno] = await app.db.select().from(proposalAiTurns).where(eq(proposalAiTurns.id, p.id));
    const pdf = (turno!.files as any[])[0];
    await app.db.update(proposalAiTurns).set({ files: [{ ...pdf, id: 'docx-de-antes', nome: 'PropostaContrato_Ingline_IA.002.docx', tipo: 'docx' }, pdf] }).where(eq(proposalAiTurns.id, p.id));
    expect((await conversa(id)).pedidos.at(-1).arquivos.map((a: any) => a.nome)).toEqual(['PropostaContrato_Ingline_IA.002.pdf']);
    const r = await camila.post(`/comercial/propostas/${id}/conversa/${p.id}/aplicar`, {});
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ versao: 1, coluna: 'gerada' });
    expect(r.json().versoes[0]).toMatchObject({ n: 1, gerador: 'ajustado pela IA (pedido 4)', resumo: { total_mensal: 'R$ 750,00' } });
    expect(r.json().versoes[0].arquivos.map((a: any) => a.nome)).toEqual(['PropostaContrato_Ingline_IA.002.pdf']);
    expect(await readdir(join(pasta, id, 'v1'))).toEqual(['PropostaContrato_Ingline_IA.002.pdf']);
    expect((await conversa(id)).pedidos.at(-1)).toMatchObject({ situacao: 'aplicado', versao: 1 });
    // aplicar de novo não vale
    expect((await camila.post(`/comercial/propostas/${id}/conversa/${p.id}/aplicar`, {})).statusCode).toBe(400);
    // o Gerar normal (pela ficha) leva os ajustes da IA
    geracoes.length = 0;
    const g = await camila.post(`/comercial/propostas/${id}/gerar`, {});
    expect(g.statusCode, g.body).toBe(200);
    expect(geracoes[0]!.ajustes.sort()).toEqual(['contrato.txt=cláusula nova', 'gerar_proposta.py=rodapé com o Natal']);
    expect(g.json().versoes[0]).toMatchObject({ n: 2, gerador: 'bbbbbbbbbbbb + ajustes da IA' });
    expect(await auditoria()).toEqual(expect.arrayContaining([expect.stringContaining('Aplicou o pedido 4 da IA na proposta IA.002 (virou a v1)')]));
  });

  it('a IA muda a ficha pelo mudar_ficha; Descartar volta ao que estava', async () => {
    responderCom(
      { chamadas: [['mudar_ficha', { campos_json: JSON.stringify({ 'pbx.ramais': '40', 'geral.numero': 'X', 'pbx.cor': 'azul' }) }]] },
      { chamadas: [['gerar_proposta', {}]] },
      { texto: 'Passei para 40 ramais.' },
    );
    const p = await pedir(id, 'Passe para 40 ramais.');
    expect(p).toMatchObject({ situacao: 'pronto', mudouFicha: true });
    const dadosDaPasta = pastas.get(`p${nPasta}`)!.dados as any;
    expect(dadosDaPasta.linepbx.ramais).toBe(40);
    // o que a IA não pode (o número) ou não existe volta dito para ela
    const resultado = corpos[1].messages.find((m: any) => m.role === 'tool').content;
    expect(resultado).toMatch(/pbx\.ramais/);
    expect(resultado).toMatch(/geral\.numero, pbx\.cor/);
    const d = await camila.post(`/comercial/propostas/${id}/conversa/${p.id}/descartar`, {});
    expect(d.statusCode, d.body).toBe(200);
    expect(d.json().pedidos.at(-1).situacao).toBe('descartado');
    expect((await camila.get(`/comercial/propostas/${id}`)).json().ficha.pbx.ramais).toBe('25');
    // o próximo pedido parte do que a proposta tem (os ajustes aplicados), não do descartado
    responderCom({ texto: 'Ok.' });
    await pedir(id, 'Confere a ficha.');
    expect(aberturas.at(-1)!.dados.linepbx!.ramais).toBe(25);
  });

  it('Aplicar com a ficha mudada depois do pedido: com a ficha mexida pela IA, recusa; sem, aplica e gera com a ficha de agora', async () => {
    responderCom({ chamadas: [['mudar_ficha', { campos_json: '{"pbx.ramais": "30"}' }]] }, { texto: 'Feito.' });
    const p1 = await pedir(id, 'Passe para 30 ramais.');
    await camila.put(`/comercial/propostas/${id}`, { ficha: ficha('IA.002', (f) => { f.pbx.agentes = '2'; }) });
    const r1 = await camila.post(`/comercial/propostas/${id}/conversa/${p1.id}/aplicar`, {});
    expect(r1.statusCode).toBe(409);
    expect(r1.json().error).toMatch(/A ficha mudou depois do pedido/);
    // o pedido seguinte continuaria do resultado de antes (com a ficha mexida): descarta, para partir da proposta
    expect((await camila.post(`/comercial/propostas/${id}/conversa/${p1.id}/descartar`, {})).statusCode).toBe(200);
    responderCom({ chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'rodapé de Ano Novo' }]] }, { texto: 'Troquei.' });
    const p2 = await pedir(id, 'Troque o rodapé para Ano Novo.');
    await camila.put(`/comercial/propostas/${id}`, { ficha: ficha('IA.002', (f) => { f.pbx.agentes = '3'; }) });
    geracoes.length = 0;
    const r2 = await camila.post(`/comercial/propostas/${id}/conversa/${p2.id}/aplicar`, {});
    expect(r2.statusCode, r2.body).toBe(200);
    expect((geracoes[0]!.dados as any).linepbx.agentes_voz).toBe(3);
    expect(geracoes[0]!.ajustes).toContain('gerar_proposta.py=rodapé de Ano Novo');
  });

  it('a IA que cai de vez: o Gestão tenta de novo por uns minutos; só depois o pedido fica com o erro, e a pasta é fechada', async () => {
    responderCom();
    depois = new Error('a OpenAI caiu');
    const p = await pedir(id, 'Mude a capa.');
    expect(p.situacao).toBe('erro');
    expect(p.erro).toMatch(/OpenAI está sobrecarregada ou fora do ar/);
    expect(p.passos).toEqual(['Lendo a proposta e o gerador', 'O provedor da IA está cheio agora: esperando para continuar']);
    expect(corpos).toHaveLength(7);
    expect(esperas.reduce((a, b) => a + b, 0)).toBeGreaterThan(120_000);
    expect(pastas.get(`p${nPasta}`)!.fechada).toBe(true);
  });
});

/**
 * O Luan, 29/12: "veja esse erro na hora de gerar uma alteração na proposta, n quero isso" ("A IA passou de 40 passos sem terminar").
 * A IA gastava os passos lendo o gerador aos pedaços e o pedido parava com tudo perdido. Agora ela começa sabendo a proposta, e nada do
 * que já ficou pronto se perde.
 */
describe('a conversa que não para no meio (2.6.5)', () => {
  let id = '';
  const MUDAR: Fala = { chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'desconto no total' }], ['gerar_proposta', {}]] };
  beforeAll(async () => { id = await criar('IA.100'); });

  it('a 1ª fala já leva o pedido, a ficha, a proposta de agora e o gerador', async () => {
    responderCom(MUDAR, { chamadas: [['concluir', { resposta: 'Pus o desconto embaixo do total.' }]] });
    const p = await pedir(id, 'Desconto de 1500 por dez meses no total.');
    expect(p).toMatchObject({ situacao: 'pronto', resposta: 'Pus o desconto embaixo do total.' });
    const primeira = corpos[0].messages[1].content as string;
    expect(primeira).toMatch(/^O PEDIDO:\nDesconto de 1500 por dez meses no total\./);
    expect(primeira).toContain('pbx.cheio = "750,00" (LinePBX: mensalidade, valor cheio)');
    expect(primeira).toContain('O GERADOR, gerador/gerar_proposta.py');
    // a regra que faltava: condição sobre o total não mexe no preço de um produto
    expect(corpos[0].messages[0].content).toMatch(/desconto ou condição sobre o TOTAL/i);
    // saiu em duas voltas
    expect(corpos).toHaveLength(2);
  });

  it('o pedido que continua de um resultado não aplicado diz o que ele mexeu na ficha (para ela poder voltar)', async () => {
    responderCom({ chamadas: [['mudar_ficha', { campos_json: '{"pbx.valor": "600,00"}' }]] }, { chamadas: [['concluir', { resposta: 'Baixei o LinePBX.' }]] });
    expect(await pedir(id, 'Quero 150 de desconto.')).toMatchObject({ situacao: 'pronto', mudouFicha: true });
    responderCom({ chamadas: [['mudar_ficha', { campos_json: '{"pbx.valor": ""}' }]] }, { chamadas: [['concluir', { resposta: 'Voltei o preço e pus o desconto no total.' }]] });
    const p = await pedir(id, 'Não no LinePBX: no total.');
    expect(corpos[0].messages[1].content).toContain('pbx.valor: "" na ficha salva, "600,00" agora');
    // o texto vazio limpa o campo: o desconto sai do produto
    expect(corpos[1].messages.at(-1).content).toMatch(/Mudou: pbx\.valor/);
    expect((pastas.get(`p${nPasta}`)!.dados as any).linepbx.valor_mensal).toBe('750,00');
    expect(p.situacao).toBe('pronto');
  });

  it('o provedor cheio ou fora do ar: espera o que ele pediu (ou um pouco mais a cada vez) e continua', async () => {
    responderCom(recusa(429, 'Rate limit reached', { 'retry-after': '25' }), recusa(503, 'overloaded'), MUDAR, { chamadas: [['concluir', { resposta: 'Feito.' }]] });
    const p = await pedir(id, 'Mude o título.');
    expect(p).toMatchObject({ situacao: 'pronto', resposta: 'Feito.' });
    expect(esperas[0]).toBeGreaterThanOrEqual(25_000);
    expect(esperas).toHaveLength(2);
    expect(p.passos).toContain('O provedor da IA está cheio agora: esperando para continuar');
  });

  it('o provedor que pede para esperar demais (horas) não segura o pedido: o erro vem na hora', async () => {
    responderCom(recusa(429, 'Rate limit reached', { 'retry-after': '7200' }));
    const p = await pedir(id, 'Mude o título.');
    expect(p.situacao).toBe('erro');
    expect(esperas).toEqual([]);
  });

  it('a resposta vazia ou cortada não é o fim: o Gestão pede para continuar', async () => {
    const cortada = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'Vou mudar o' }, finish_reason: 'length' }], usage: {} }), { status: 200 });
    responderCom({ texto: '' }, cortada, MUDAR, { chamadas: [['concluir', { resposta: 'Feito.' }]] });
    const p = await pedir(id, 'Mude o título.');
    expect(p).toMatchObject({ situacao: 'pronto', resposta: 'Feito.' });
    // nenhuma fala vazia da IA volta para o provedor (a Anthropic e o Google recusam)
    expect(corpos[2].messages.map((m: any) => m.role)).toEqual(['system', 'user']);
    expect(corpos[2].messages[1].content).toMatch(/\[Gestão\] A sua última resposta veio vazia ou cortada/);
  });

  it('disse que terminou sem ter mudado nada: o Gestão cobra uma vez; se era só uma resposta, vale', async () => {
    responderCom({ texto: 'Vou ajustar o total.' }, MUDAR, { chamadas: [['concluir', { resposta: 'Ajustei.' }]] });
    expect(await pedir(id, 'Ajuste o total.')).toMatchObject({ situacao: 'pronto', resposta: 'Ajustei.' });
    expect(corpos[1].messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringMatching(/Nada mudou na proposta neste pedido/) });
    responderCom({ chamadas: [['concluir', { resposta: 'O desconto já está lá.' }]] }, { chamadas: [['concluir', { resposta: 'O desconto já está na página 6.' }]] });
    expect(await pedir(id, 'Confira se o desconto entrou.')).toMatchObject({ situacao: 'respondido', resposta: 'O desconto já está na página 6.' });
    expect(corpos[1].messages.at(-1)).toMatchObject({ role: 'tool', content: expect.stringMatching(/Nada mudou na proposta neste pedido/) });
    // a pergunta é respondida na hora, sem cobrança
    responderCom({ texto: 'São 16 páginas.' });
    expect(await pedir(id, 'Quantas páginas tem?')).toMatchObject({ situacao: 'respondido', resposta: 'São 16 páginas.' });
    expect(corpos).toHaveLength(1);
  });

  it('só termina depois de ver as páginas que mudaram: concluir junto com o gerar (ou sem gerar) volta com as imagens', async () => {
    mostraPaginas = true;
    responderCom({ chamadas: [...MUDAR.chamadas!, ['concluir', { resposta: 'Feito.' }]] }, { chamadas: [['concluir', { resposta: 'Conferi: ficou certo.' }]] });
    expect(await pedir(id, 'Mude o cartão.')).toMatchObject({ situacao: 'pronto', resposta: 'Conferi: ficou certo.' });
    expect(corpos).toHaveLength(2);
    expect(corpos[1].messages.filter((m: any) => m.role === 'tool').at(-1).content).toMatch(/olhe as imagens das páginas que mudaram/);
    expect(corpos[1].messages.at(-1).content[1].type).toBe('image_url');
    // mudou e concluiu sem gerar: o Gestão gera, mostra e só então ela termina
    responderCom({ chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'cartão maior' }], ['concluir', { resposta: 'Feito.' }]] }, { texto: 'Conferi no fim.' });
    expect(await pedir(id, 'Mude o cartão de novo.')).toMatchObject({ situacao: 'pronto', resposta: 'Conferi no fim.' });
    expect(corpos).toHaveLength(2);
    expect(corpos[1].messages.at(-1).content[1].type).toBe('image_url');
    mostraPaginas = false;
  });

  it('a pasta que some no meio (o contêiner reiniciou): para na hora, com o porquê, sem gastar as voltas', async () => {
    responderCom(async () => { semPasta = true; return new Response(JSON.stringify(fala({ chamadas: [['ler_arquivo', { caminho: 'gerador/gerar_proposta.py' }]] }, 1)), { status: 200 }); });
    const p = await pedir(id, 'Mude o rodapé.');
    semPasta = false;
    expect(p).toMatchObject({ situacao: 'erro', erro: expect.stringMatching(/pasta de trabalho dessa conversa não existe mais/) });
    expect(corpos).toHaveLength(1);
  });

  it('o modelo que não aceita respostas tão longas: tenta com o limite menor', async () => {
    responderCom(recusa(400, 'max_tokens is too large: 16000. This model supports at most 8192 completion tokens'), { texto: 'São 16.' });
    expect(await pedir(id, 'Quantas páginas?')).toMatchObject({ situacao: 'respondido', resposta: 'São 16.' });
    expect(corpos.map((c) => c.max_completion_tokens)).toEqual([16000, 8000]);
    expect(esperas).toEqual([]);
  });

  it('terminou com o gerador quebrado: o erro volta para ela consertar, em vez de o pedido falhar', async () => {
    responderCom(
      { chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'quebrado' }], ['concluir', { resposta: 'Mudei.' }]] },
      { chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'consertado' }], ['concluir', { resposta: 'Mudei e conferi.' }]] },
    );
    const p = await pedir(id, 'Mude o rodapé.');
    expect(p).toMatchObject({ situacao: 'pronto', resposta: 'Mudei e conferi.', ajustes: ['gerar_proposta.py'] });
    expect(corpos[1].messages.at(-1).content).toMatch(/o gerador parou com erro[\s\S]*NameError: totalx/);
  });

  it('não consegue consertar: volta ao último que gerou e entrega o que ficou pronto', async () => {
    const quebrar: Fala = { chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'quebrado' }], ['concluir', { resposta: 'Pus a tabela; falta alinhar.' }]] };
    responderCom(MUDAR, quebrar, quebrar, quebrar, quebrar);
    const p = await pedir(id, 'Ponha uma tabela.');
    expect(p).toMatchObject({ situacao: 'pronto', erro: null });
    expect(p.resposta).toMatch(/A última mudança deixou o gerador com erro/);
    expect(pastas.get(`p${nPasta}`)!.voltou).toBe(true);
    const [t] = await app.db.select().from(proposalAiTurns).where(eq(proposalAiTurns.id, p.id));
    const { readFile } = await import('node:fs/promises');
    expect(await readFile(join(pasta, (t!.aiFiles as any[])[0].caminho), 'utf8')).toBe('desconto no total');
  });

  it('a IA que se perde: no limite, o que ficou pronto é entregue com a explicação dela, e nunca o erro dos passos', async () => {
    responderCom(MUDAR);
    const ler: Fala = { chamadas: [['ler_arquivo', { caminho: 'gerador/gerar_proposta.py' }]] };
    // só ao fim do tempo ela recebe a última chance, com o concluir e mais nada
    depois = async () => new Response(JSON.stringify(fala(corpos.at(-1).tools.length === 1 ? { chamadas: [['concluir', { resposta: 'Pus o desconto; faltou conferir o contrato.' }]] } : ler, corpos.length)), { status: 200 });
    const p = await pedir(id, 'Mude tudo.');
    expect(p).toMatchObject({ situacao: 'pronto', erro: null });
    expect(p.resposta).toBe('Pus o desconto; faltou conferir o contrato.');
    expect(corpos).toHaveLength(121);
    expect(corpos.at(-1).tools.map((t: any) => t.function.name)).toEqual(['concluir']);
    // antes do fim, o aviso para ela terminar
    expect(corpos.some((c) => /\[Gestão\] Falta pouco/.test(JSON.stringify(c.messages.at(-1))))).toBe(true);
    expect(JSON.stringify(p)).not.toMatch(/passos sem terminar/);
  });

  it('o limite sem nada pronto: diz que a proposta continua como estava, com a explicação da IA', async () => {
    const t0 = Date.now();
    let passou = 0;
    agora = () => t0 + passou;
    responderCom(async () => { passou = 26 * 60_000; return new Response(JSON.stringify(fala({ chamadas: [['ler_arquivo', { caminho: 'gerador/gerar_proposta.py' }]] }, 1)), { status: 200 }); },
      { chamadas: [['concluir', { resposta: 'Não achei a cláusula pedida.' }]] });
    const p = await pedir(id, 'Mude a cláusula 99.');
    agora = null;
    expect(p).toMatchObject({ situacao: 'erro', resposta: 'Não achei a cláusula pedida.', arquivos: [] });
    expect(p.erro).toMatch(/a proposta continua como estava/);
  });

  it('o provedor cai de vez depois de já ter gerado: o que ficou pronto não se perde', async () => {
    responderCom(MUDAR);
    depois = new Error('caiu');
    const p = await pedir(id, 'Mude o subtítulo.');
    expect(p).toMatchObject({ situacao: 'pronto', erro: null });
    expect(p.resposta).toMatch(/confira o PDF antes de aplicar/i);
  });

  it('a conversa não cresce sem fim: só as últimas imagens das páginas e o texto recente vão de novo', async () => {
    const ver: Fala = { chamadas: Array.from({ length: 4 }, () => ['ver_paginas', { arquivo: 'x.pdf', de: 1 }] as [string, Record<string, unknown>]) };
    responderCom(MUDAR, ver, ver, ver, { chamadas: [['concluir', { resposta: 'Conferi.' }]] });
    await pedir(id, 'Confira página por página.');
    const imagens = corpos.at(-1).messages.flatMap((m: any) => (Array.isArray(m.content) ? m.content : [])).filter((c: any) => c.type === 'image_url');
    expect(imagens).toHaveLength(8);
  });
});

describe('as imagens no pedido (2.6.5)', () => {
  const PNG_DE_VERDADE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
  let id = '';
  beforeAll(async () => { id = await criar('IA.200'); });

  it('vão para a IA ver (com o tipo de verdade) e para a pasta de trabalho, ficam com o pedido e abrem na conversa', async () => {
    responderCom({ chamadas: [['trocar_texto', { caminho: 'gerador/gerar_proposta.py', antigo: 'x', novo: 'logo na capa' }]] }, { chamadas: [['concluir', { resposta: 'Pus a logo.' }]] });
    const p = await pedir(id, 'Ponha esta logo na capa, como no exemplo.', [{ nome: 'logo do cliente.png', conteudo: `data:image/png;base64,${PNG_DE_VERDADE}` }, { nome: 'exemplo.jpg', conteudo: JPG }]);
    expect(p.situacao).toBe('pronto');
    expect(p.imagens.map((i: any) => [i.nome, i.bytes])).toEqual([['logo do cliente.png', 70], ['exemplo.jpg', 7]]);
    const fala1 = corpos[0].messages[1].content;
    expect(fala1[0].text).toContain('1. imagens/logo do cliente.png\n2. imagens/exemplo.jpg');
    expect(fala1.slice(1).map((c: any) => c.image_url.url)).toEqual([`data:image/png;base64,${PNG_DE_VERDADE}`, `data:image/jpeg;base64,${JPG}`]);
    expect(aberturas.at(-1)!.imagens).toEqual(['logo do cliente.png', 'exemplo.jpg']);
    const r = await lia.get(p.imagens[1].url.replace(/^comercial/, '/comercial'));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['content-type']).toBe('image/jpeg');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.rawPayload).toEqual(Buffer.from(JPG, 'base64'));
    expect(await auditoria()).toEqual(expect.arrayContaining([expect.stringContaining('Pediu à IA na proposta IA.200, com 2 imagens: Ponha esta logo')]));
  });

  it('o pedido seguinte ainda enxerga as imagens dos pedidos de antes ("um pouco maior")', async () => {
    responderCom({ texto: 'Está na capa.' });
    await pedir(id, 'Onde ficou a logo?');
    expect(aberturas.at(-1)!.imagens).toEqual(['pedido-1-logo do cliente.png', 'pedido-1-exemplo.jpg']);
    expect(corpos[0].messages[1].content[0].text).toContain('imagens/pedido-1-exemplo.jpg (do pedido 1, de antes)');
  });

  it('só imagem de verdade (PNG, JPG ou WEBP), até 5 MB; o que não serve é dito e o pedido não começa', async () => {
    const mandar = (nome: string, conteudo: string) => camila.post(`/comercial/propostas/${id}/conversa`, { texto: 'Use isto.', imagens: [{ nome, conteudo }] });
    const pdf = await mandar('foto.png', b64('%PDF-1.7'));
    expect(pdf.statusCode).toBe(400);
    expect(pdf.json().error).toMatch(/"foto\.png" não é uma imagem que a IA lê \(PNG, JPG ou WEBP\)/);
    const grande = await mandar('grande.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024)]).toString('base64'));
    expect(grande.statusCode).toBe(400);
    expect(grande.json().error).toMatch(/passa de 5 MB/);
    expect((await conversa(id)).pedidos).toHaveLength(2);
  });
});

describe('parar um pedido (2.6.5)', () => {
  it('Parar encerra o pedido na hora: a proposta fica como estava e dá para pedir de novo', async () => {
    const id = await criar('IA.300');
    let chamada: () => void = () => {};
    const chamou = new Promise<void>((ok) => { chamada = ok; });
    responderCom(() => new Promise(() => { chamada(); }));
    const r = await camila.post(`/comercial/propostas/${id}/conversa`, { texto: 'Mude a capa.' });
    const pedidoId = r.json().pedidos.at(-1).id;
    await chamou;
    expect((await lia.post(`/comercial/propostas/${id}/conversa/${pedidoId}/parar`, {})).statusCode).toBe(403);
    const parou = await camila.post(`/comercial/propostas/${id}/conversa/${pedidoId}/parar`, {});
    expect(parou.statusCode, parou.body).toBe(200);
    expect(parou.json().pedidos.at(-1)).toMatchObject({ situacao: 'parado', erro: null, arquivos: [] });
    await esperarConversas();
    expect(pastas.get(`p${nPasta}`)!.fechada).toBe(true);
    expect((await conversa(id)).pedidos.at(-1).situacao).toBe('parado');
    expect((await camila.post(`/comercial/propostas/${id}/conversa/${pedidoId}/parar`, {})).statusCode).toBe(400);
    responderCom({ texto: 'São 7.' });
    expect(await pedir(id, 'Quantas páginas?')).toMatchObject({ n: 2, situacao: 'respondido' });
    expect(await auditoria()).toEqual(expect.arrayContaining([expect.stringContaining('Parou o pedido 1 da IA na proposta IA.300')]));
  });
});

describe('as observações do e-mail e o Preencher com IA', () => {
  it('as observações: a IA reescreve o e-mail e a resposta passa pela limpeza', async () => {
    responderCom({ texto: '```html\n<p style="margin:0 0 12px">Olá, Rosa.</p><script>alert(1)</script><p>A visita fica para <span class="ph">[data]</span>.</p>\n```' });
    const r = await camila.post('/comercial/propostas/email-ia', { html: '<p>Olá, Rosa.</p>', obs: 'diga que a visita fica para a semana que vem' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().html).toBe('<p style="margin:0 0 12px">Olá, Rosa.</p><p>A visita fica para <span class="ph">[data]</span>.</p>');
    const pedido = corpos[0].messages.map((m: any) => m.content).join('\n');
    expect(pedido).toContain('<instrucoes>\ndiga que a visita fica para a semana que vem\n</instrucoes>');
    expect((await lia.post('/comercial/propostas/email-ia', { html: '<p>x</p>', obs: 'y' })).statusCode).toBe(403);
  });

  it('o Preencher com IA: os campos que vieram, o CNPJ com máscara e o que não existe dito à parte', async () => {
    responderCom({ texto: '{"geral.cnpj": "00793490000120", "geral": {"razao": "CDTO - CLINICA DE DIAGNOSE LTDA"}, "pbx.ramais": 40, "prod.pbx": true, "geral.numero": "Z"}' });
    const r = await camila.post('/comercial/propostas/preencher', { texto: '00.793.490/0001-20 / CDTO - CLINICA DE DIAGNOSE LTDA / 40 ramais' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({
      campos: { 'geral.cnpj': '00.793.490/0001-20', 'geral.razao': 'CDTO - CLINICA DE DIAGNOSE LTDA', 'pbx.ramais': '40', 'prod.pbx': true },
      preenchidos: ['geral.cnpj', 'geral.razao', 'pbx.ramais', 'prod.pbx'], ignorados: ['geral.numero'],
    });
    expect(corpos[0].response_format).toEqual({ type: 'json_object' });
    expect((await camila.post('/comercial/propostas/preencher', { texto: 'oi' })).statusCode).toBe(400);
  });
});
