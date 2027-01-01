/**
 * A conversa com ferramentas (2.6.1: a IA da conversa das Propostas), em cada provedor: o que vai no pedido (as ferramentas, as
 * chamadas de volta, os resultados e as imagens das páginas) e o que se lê da resposta. Sem provedor de verdade.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { conversarComFerramentas, ErroDaIa, trocarFerramentasIa, type ConfigDaIa, type PedidoDoAgente } from '../src/services/baseIa.js';

let pedidos: Array<{ url: string; corpo: any; cabecalhos: Record<string, string> }> = [];
function responder(...respostas: unknown[]) {
  pedidos = [];
  trocarFerramentasIa({
    fetchFn: (async (url: string, init: RequestInit) => {
      pedidos.push({ url: String(url), corpo: JSON.parse(String(init.body)), cabecalhos: init.headers as Record<string, string> });
      return new Response(JSON.stringify(respostas.shift()), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch,
  });
}
afterEach(() => trocarFerramentasIa({ fetchFn: (...a) => fetch(...a) }));

const PNG = 'iVBORw0KGgo=';
const JPG = '/9j/4AAQSkZJRg==';
const WEBP = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1').toString('base64');
const PEDIDO: PedidoDoAgente = {
  sistema: 'Você ajusta propostas.',
  maxTokens: 4000,
  ferramentas: [{ nome: 'ler_arquivo', descricao: 'Lê um arquivo', parametros: { type: 'object', properties: { caminho: { type: 'string' } }, required: ['caminho'] } }],
  mensagens: [
    { papel: 'user', texto: 'Tire a página do call center.' },
    { papel: 'assistant', texto: 'Vou ler o gerador.', chamadas: [{ id: 'c1', nome: 'ler_arquivo', args: { caminho: 'gerador/gerar_proposta.py' } }] },
    { papel: 'tool', resultados: [{ id: 'c1', nome: 'ler_arquivo', texto: '1\timport os', imagens: [PNG] }] },
  ],
};

describe('a conversa com ferramentas', () => {
  it('OpenAI: tools no formato de função, a chamada e o resultado como mensagem "tool", as imagens numa mensagem da pessoa logo depois', async () => {
    responder({
      choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c2', type: 'function', function: { name: 'ler_arquivo', arguments: '{"caminho":"gerador/x.py"}' } }] }, finish_reason: 'tool_calls' }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    });
    const r = await conversarComFerramentas({ provedor: 'openai', modelo: 'gpt-x', endereco: null, chave: 'sk-1' }, PEDIDO);
    expect(r.chamadas).toEqual([{ id: 'c2', nome: 'ler_arquivo', args: { caminho: 'gerador/x.py' } }]);
    expect(r.uso).toEqual({ entrada: 100, saida: 20 });
    const { url, corpo, cabecalhos } = pedidos[0]!;
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(cabecalhos.authorization).toBe('Bearer sk-1');
    expect(corpo.tools[0]).toEqual({ type: 'function', function: { name: 'ler_arquivo', description: 'Lê um arquivo', parameters: PEDIDO.ferramentas[0]!.parametros } });
    expect(corpo.messages.map((m: any) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'user']);
    expect(corpo.messages[2].tool_calls[0]).toEqual({ id: 'c1', type: 'function', function: { name: 'ler_arquivo', arguments: '{"caminho":"gerador/gerar_proposta.py"}' } });
    expect(corpo.messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '1\timport os' });
    expect(corpo.messages[4].content[1]).toEqual({ type: 'image_url', image_url: { url: `data:image/png;base64,${PNG}` } });
    expect(corpo.max_completion_tokens).toBe(4000);
  });

  it('OpenAI: o texto final sem chamada encerra; argumento que não é JSON vira um aviso para a IA', async () => {
    responder({ choices: [{ message: { content: 'Pronto.', tool_calls: [{ id: 'c9', type: 'function', function: { name: 'ler_arquivo', arguments: '{quebrado' } }] }, finish_reason: 'stop' }], usage: {} });
    const r = await conversarComFerramentas({ provedor: 'openai', modelo: 'gpt-x', endereco: null, chave: 'sk-1' }, PEDIDO);
    expect(r.texto).toBe('Pronto.');
    expect(r.chamadas).toEqual([{ id: 'c9', nome: 'ler_arquivo', args: { __erro: 'Os argumentos não vieram em JSON válido: {quebrado' } }]);
  });

  it('Anthropic: tool_use e tool_result (com a imagem dentro do resultado), o conteúdo da resposta volta igual na próxima vez', async () => {
    const bloco = [{ type: 'text', text: 'Vou ver.' }, { type: 'tool_use', id: 'tu2', name: 'ler_arquivo', input: { caminho: 'a' } }];
    responder({ content: bloco, stop_reason: 'tool_use', usage: { input_tokens: 50, output_tokens: 5 } });
    const r = await conversarComFerramentas({ provedor: 'anthropic', modelo: 'claude-x', endereco: null, chave: 'ak' }, PEDIDO);
    expect(r.texto).toBe('Vou ver.');
    expect(r.chamadas).toEqual([{ id: 'tu2', nome: 'ler_arquivo', args: { caminho: 'a' } }]);
    expect(r.bruto).toEqual(bloco);
    const { url, corpo } = pedidos[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(corpo.tools[0]).toEqual({ name: 'ler_arquivo', description: 'Lê um arquivo', input_schema: PEDIDO.ferramentas[0]!.parametros });
    expect(corpo.messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(corpo.messages[1].content).toEqual([{ type: 'text', text: 'Vou ler o gerador.' }, { type: 'tool_use', id: 'c1', name: 'ler_arquivo', input: { caminho: 'gerador/gerar_proposta.py' } }]);
    // o começo (as instruções, as ferramentas e a proposta) e a conversa até aqui ficam no cache da Anthropic: a volta seguinte paga um décimo
    const cache = { cache_control: { type: 'ephemeral' } };
    expect(corpo.messages[0].content).toEqual([{ type: 'text', text: 'Tire a página do call center.', ...cache }]);
    expect(corpo.messages[2].content[0]).toEqual({
      type: 'tool_result', tool_use_id: 'c1', ...cache,
      content: [{ type: 'text', text: '1\timport os' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }],
    });
    // com o bruto, a fala da IA volta como veio
    responder({ content: [{ type: 'text', text: 'Feito.' }], stop_reason: 'end_turn', usage: {} });
    await conversarComFerramentas({ provedor: 'anthropic', modelo: 'claude-x', endereco: null, chave: 'ak' }, {
      ...PEDIDO, mensagens: [PEDIDO.mensagens[0]!, { papel: 'assistant', texto: 'Vou ver.', chamadas: r.chamadas, bruto: r.bruto }, { papel: 'tool', resultados: [{ id: 'tu2', nome: 'ler_arquivo', texto: 'ok' }] }],
    });
    expect(pedidos[0]!.corpo.messages[1].content).toEqual(bloco);
  });

  it('Google: functionDeclarations, a functionCall volta com o que veio (a assinatura do pensamento junto) e o functionResponse leva a imagem', async () => {
    const partes = [{ functionCall: { name: 'ler_arquivo', args: { caminho: 'b' } }, thoughtSignature: 'xyz' }];
    responder({ candidates: [{ content: { parts: partes }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 3 } });
    const r = await conversarComFerramentas({ provedor: 'google', modelo: 'gemini-x', endereco: null, chave: 'gk' }, PEDIDO);
    expect(r.chamadas).toEqual([{ id: 'g0', nome: 'ler_arquivo', args: { caminho: 'b' } }]);
    expect(r.bruto).toEqual(partes);
    const { url, corpo } = pedidos[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
    expect(corpo.tools[0].functionDeclarations[0]).toEqual({ name: 'ler_arquivo', description: 'Lê um arquivo', parameters: PEDIDO.ferramentas[0]!.parametros });
    expect(corpo.contents.map((c: any) => c.role)).toEqual(['user', 'model', 'user']);
    expect(corpo.contents[1].parts).toEqual([{ text: 'Vou ler o gerador.' }, { functionCall: { name: 'ler_arquivo', args: { caminho: 'gerador/gerar_proposta.py' } } }]);
    expect(corpo.contents[2].parts).toEqual([
      { functionResponse: { name: 'ler_arquivo', response: { resultado: '1\timport os' } } },
      { inlineData: { mimeType: 'image/png', data: PNG } },
    ]);
  });

  it('Google: a chamada que veio com id (Gemini 3) volta com o mesmo id no resultado; sem id, nada é inventado', async () => {
    responder({ candidates: [{ content: { parts: [{ functionCall: { id: 'fc-7', name: 'ler_arquivo', args: { caminho: 'b' } } }] }, finishReason: 'STOP' }], usageMetadata: {} });
    const cfg: ConfigDaIa = { provedor: 'google', modelo: 'gemini-x', endereco: null, chave: 'gk' };
    const r = await conversarComFerramentas(cfg, PEDIDO);
    expect(r.chamadas[0]!.id).toBe('fc-7');
    responder({ candidates: [{ content: { parts: [{ text: 'Ok' }] }, finishReason: 'STOP' }], usageMetadata: {} });
    await conversarComFerramentas(cfg, { ...PEDIDO, mensagens: [PEDIDO.mensagens[0]!, { papel: 'assistant', texto: '', chamadas: r.chamadas, bruto: r.bruto }, { papel: 'tool', resultados: [{ id: 'fc-7', nome: 'ler_arquivo', texto: 'ok' }] }] });
    expect(pedidos[0]!.corpo.contents[2].parts).toEqual([{ functionResponse: { id: 'fc-7', name: 'ler_arquivo', response: { resultado: 'ok' } } }]);
    responder({ candidates: [{ content: { parts: [{ functionCall: { name: 'ler_arquivo', args: {} } }] }, finishReason: 'STOP' }], usageMetadata: {} });
    const semId = await conversarComFerramentas(cfg, PEDIDO);
    responder({ candidates: [{ content: { parts: [{ text: 'Ok' }] }, finishReason: 'STOP' }], usageMetadata: {} });
    await conversarComFerramentas(cfg, { ...PEDIDO, mensagens: [PEDIDO.mensagens[0]!, { papel: 'assistant', texto: '', chamadas: semId.chamadas, bruto: semId.bruto }, { papel: 'tool', resultados: [{ id: semId.chamadas[0]!.id, nome: 'ler_arquivo', texto: 'ok' }] }] });
    expect(pedidos[0]!.corpo.contents[2].parts).toEqual([{ functionResponse: { name: 'ler_arquivo', response: { resultado: 'ok' } } }]);
  });

  it('Google: a chamada que ele não conseguiu montar (MALFORMED_FUNCTION_CALL) conta como resposta cortada, e não como o fim', async () => {
    responder({ candidates: [{ content: { parts: [{ text: 'Vou mudar o total.' }] }, finishReason: 'MALFORMED_FUNCTION_CALL' }], usageMetadata: {} });
    const r = await conversarComFerramentas({ provedor: 'google', modelo: 'gemini-x', endereco: null, chave: 'gk' }, PEDIDO);
    expect(r).toMatchObject({ texto: 'Vou mudar o total.', chamadas: [], cortada: true });
  });

  it('as imagens da pessoa vão com o tipo de verdade (JPG, WEBP), na fala dela, em cada provedor', async () => {
    const pedido: PedidoDoAgente = { ...PEDIDO, mensagens: [{ papel: 'user', texto: 'Ponha esta logo.', imagens: [JPG, WEBP] }] };
    responder({ choices: [{ message: { content: 'Ok' }, finish_reason: 'stop' }], usage: {} });
    await conversarComFerramentas({ provedor: 'openai', modelo: 'gpt-x', endereco: null, chave: 'sk-1' }, pedido);
    expect(pedidos[0]!.corpo.messages[1].content.slice(1)).toEqual([
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${JPG}` } }, { type: 'image_url', image_url: { url: `data:image/webp;base64,${WEBP}` } },
    ]);
    responder({ content: [{ type: 'text', text: 'Ok' }], stop_reason: 'end_turn', usage: {} });
    await conversarComFerramentas({ provedor: 'anthropic', modelo: 'claude-x', endereco: null, chave: 'ak' }, pedido);
    expect(pedidos[0]!.corpo.messages[0].content[1].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: JPG });
    responder({ candidates: [{ content: { parts: [{ text: 'Ok' }] }, finishReason: 'STOP' }], usageMetadata: {} });
    await conversarComFerramentas({ provedor: 'google', modelo: 'gemini-x', endereco: null, chave: 'gk' }, pedido);
    expect(pedidos[0]!.corpo.contents[0].parts.slice(1)).toEqual([{ inlineData: { mimeType: 'image/jpeg', data: JPG } }, { inlineData: { mimeType: 'image/webp', data: WEBP } }]);
  });
});

/** O que a conversa das propostas usa para esperar e tentar de novo, em vez de parar (2.6.5). */
describe('o erro do provedor diz se é passageiro e quanto esperar', () => {
  const GOOGLE: ConfigDaIa = { provedor: 'google', modelo: 'gemini-x', endereco: null, chave: 'gk' };
  const OPENAI: ConfigDaIa = { provedor: 'openai', modelo: 'gpt-x', endereco: null, chave: 'sk-1' };
  async function erroDe(cfg: ConfigDaIa, resposta: (() => Response) | Error): Promise<ErroDaIa> {
    trocarFerramentasIa({ fetchFn: (async () => { if (resposta instanceof Error) throw resposta; return resposta(); }) as unknown as typeof fetch });
    const e = await conversarComFerramentas(cfg, PEDIDO).then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(ErroDaIa);
    return e as ErroDaIa;
  }
  const json = (status: number, corpo: unknown, headers: Record<string, string> = {}) => () => new Response(JSON.stringify(corpo), { status, headers });

  it('passageiro: o limite por minuto (com o tempo que o provedor pediu), fora do ar, sem resposta e a demora', async () => {
    expect(await erroDe(GOOGLE, json(429, { error: { code: 429, message: 'You exceeded your current quota. Please retry in 36.1s.', details: [
      { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateContentInputTokensPerModelPerMinute-FreeTier' }] },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '36s' }] } }))).toMatchObject({ passageiro: true, esperarMs: 36_000 });
    expect(await erroDe(OPENAI, json(429, { error: { message: 'Rate limit reached for gpt-x' } }, { 'retry-after': '20' }))).toMatchObject({ passageiro: true, esperarMs: 20_000 });
    expect(await erroDe(OPENAI, json(429, { error: { message: 'Rate limit reached. Please try again in 1.5s.' } }))).toMatchObject({ passageiro: true, esperarMs: 1500 });
    expect(await erroDe(GOOGLE, json(503, { error: { message: 'The model is overloaded.' } }))).toMatchObject({ passageiro: true, esperarMs: null });
    expect(await erroDe(GOOGLE, json(200, { candidates: [] }))).toMatchObject({ passageiro: true });
    expect(await erroDe(GOOGLE, new TypeError('fetch failed'))).toMatchObject({ passageiro: true });
    expect(await erroDe(GOOGLE, Object.assign(new Error('demorou'), { name: 'TimeoutError' }))).toMatchObject({ passageiro: true });
  });

  it('não é passageiro: a chave recusada, sem crédito, o limite do dia, o pedido grande demais, o modelo que não existe', async () => {
    expect(await erroDe(OPENAI, json(401, { error: { message: 'Incorrect API key provided' } }))).toMatchObject({ passageiro: false, message: expect.stringMatching(/chave da IA foi recusada/) });
    expect(await erroDe(OPENAI, json(429, { error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } }))).toMatchObject({ passageiro: false, message: expect.stringMatching(/sem crédito/) });
    expect(await erroDe(GOOGLE, json(429, { error: { message: 'Quota exceeded', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }, { retryDelay: '40s' }] } })))
      .toMatchObject({ passageiro: false, message: expect.stringMatching(/limite de hoje/) });
    expect(await erroDe(OPENAI, json(429, { error: { message: 'Request too large for gpt-x on tokens per min (TPM): Limit 30000, Requested 41000.' } }))).toMatchObject({ passageiro: false, message: expect.stringMatching(/grande demais/) });
    expect(await erroDe(GOOGLE, json(404, { error: { message: 'models/x is not found' } }))).toMatchObject({ passageiro: false });
    expect(await erroDe(GOOGLE, json(400, { error: { message: 'Invalid argument' } }))).toMatchObject({ passageiro: false });
  });
});
