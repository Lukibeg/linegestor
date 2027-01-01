/**
 * A IA nas Propostas (2.6.1): o "Preencher com IA" (o PROMPT do pacote, §7: um texto vira os campos da ficha; o que não está no
 * texto fica vazio, sem inventar) e o "mudar_ficha" da conversa (a IA muda campos da ficha por nome). As duas leem o que a IA
 * devolve com as mesmas regras: só campo que existe, do tipo certo; o resto é ignorado e dito.
 */
import { describe, expect, it } from 'vitest';
import { FichaDaPropostaSchema } from './propostas.js';
import { aplicarCamposNaFicha, CAMPOS_DA_FICHA, fichaParaAIa, mudancasDaFicha, PedidoNaConversaSchema, pedidoDoPreenchimento, problemaDaImagemDoPedido } from './propostasIa.js';

const vazia = () => FichaDaPropostaSchema.parse({});

describe('o pedido do Preencher com IA', () => {
  it('leva o texto colado e a lista dos campos, pede JSON e diz para não inventar', () => {
    const p = pedidoDoPreenchimento('00.793.490/0001-20 / CDTO - CLINICA DE DIAGNOSE / Rua Senador Theotonio Vilela 190');
    expect(p.sistema).toMatch(/JSON/);
    expect(p.sistema).toMatch(/não invente|Não invente/);
    expect(p.texto).toContain('CDTO - CLINICA DE DIAGNOSE');
    for (const c of ['geral.cnpj', 'geral.razao', 'pbx.ramais', 'ativ.cheio', 'vn.operadora']) expect(p.sistema).toContain(c);
  });
  it('a lista dos campos cobre a ficha toda, menos o e-mail de envio e o número da proposta (que é sempre o Luan quem escreve)', () => {
    const nomes = CAMPOS_DA_FICHA.map((c) => c.campo);
    expect(nomes).toContain('prod.pbx');
    expect(nomes).toContain('vn.docs');
    expect(nomes).not.toContain('geral.numero');
    expect(nomes.some((n) => n.startsWith('email.'))).toBe(false);
  });
});

describe('os campos que a IA devolve entram na ficha', () => {
  it('no formato aninhado ou com o nome do campo; os valores ficam como vieram (só o CNPJ ganha a máscara)', () => {
    const r = aplicarCamposNaFicha(vazia(), {
      geral: { razao: 'CDTO - CLINICA DE DIAGNOSE LTDA', cnpj: '00793490000120' },
      'pbx.ramais': '40', prod: { pbx: true }, ativ: { cheio: '1.673' },
    });
    expect(r.ficha.geral.razao).toBe('CDTO - CLINICA DE DIAGNOSE LTDA');
    expect(r.ficha.geral.cnpj).toBe('00.793.490/0001-20');
    expect(r.ficha.pbx.ramais).toBe('40');
    expect(r.ficha.prod.pbx).toBe(true);
    expect(r.ficha.ativ.cheio).toBe('1.673');
    expect(r.preenchidos.sort()).toEqual(['ativ.cheio', 'geral.cnpj', 'geral.razao', 'pbx.ramais', 'prod.pbx']);
    expect(r.ignorados).toEqual([]);
  });
  it('número vira texto; vazio, nulo e campo que não existe ficam de fora (e são ditos); o número da proposta não muda', () => {
    const f = vazia();
    f.geral.numero = 'PES.002';
    const r = aplicarCamposNaFicha(f, { pbx: { ramais: 25, cheio: '' }, geral: { numero: 'X.1', cliente: null }, chat: { cor: 'azul' }, 'prod.vn': 'sim' });
    expect(r.ficha.pbx.ramais).toBe('25');
    expect(r.ficha.geral.numero).toBe('PES.002');
    expect(r.preenchidos).toEqual(['pbx.ramais']);
    expect(r.ignorados.sort()).toEqual(['chat.cor', 'geral.numero', 'prod.vn']);
  });
});

describe('a ficha que vai com o pedido da conversa (2.6.5)', () => {
  it('cada campo preenchido com o nome que o mudar_ficha usa, o valor e o que é; os vazios, só os nomes, no fim', () => {
    const f = vazia();
    Object.assign(f.geral, { numero: 'PES.002', cliente: 'Hospital Exemplo' });
    f.prod.pbx = true;
    Object.assign(f.pbx, { ramais: '25', cheio: '4.150,10', valor: '3.150,10' });
    const linhas = fichaParaAIa(f).split('\n');
    expect(linhas).toContain('pbx.cheio = "4.150,10" (LinePBX: mensalidade, valor cheio)');
    expect(linhas).toContain('prod.pbx = true (tem LinePBX (central telefônica em nuvem))');
    expect(linhas).toContain('prod.chat = false (tem LineChat (atendimento por WhatsApp e outros canais))');
    expect(linhas.at(-1)).toMatch(/^Vazios: .*geral\.razao.*chat\.licencas/);
    expect(linhas.at(-1)).not.toContain('pbx.cheio');
    // o número não muda pela IA: não entra na lista
    expect(linhas.join('\n')).not.toContain('geral.numero');
  });

  it('o que mudou de uma ficha para a outra, campo a campo (o resultado de antes, ainda não aplicado)', () => {
    const antes = vazia();
    Object.assign(antes.pbx, { ramais: '25', cheio: '4.150,10', valor: '3.150,10' });
    const depois = FichaDaPropostaSchema.parse(JSON.parse(JSON.stringify(antes)));
    Object.assign(depois.pbx, { valor: '1.650,10' });
    depois.ativ.isento = true;
    expect(mudancasDaFicha(antes, depois)).toEqual([
      { campo: 'pbx.valor', antes: '3.150,10', depois: '1.650,10' },
      { campo: 'ativ.isento', antes: false, depois: true },
    ]);
    expect(mudancasDaFicha(antes, antes)).toEqual([]);
  });

  it('na conversa, o texto vazio limpa o campo (desfazer um desconto); no Preencher com IA, o vazio continua não mudando nada', () => {
    const f = vazia();
    Object.assign(f.pbx, { cheio: '4.150,10', valor: '3.150,10' });
    const r = aplicarCamposNaFicha(f, { 'pbx.valor': '', 'pbx.cheio': null }, { limpar: true });
    expect(r.ficha.pbx).toMatchObject({ cheio: '', valor: '' });
    expect(r.preenchidos).toEqual(['pbx.valor', 'pbx.cheio']);
    expect(aplicarCamposNaFicha(f, { 'pbx.valor': '' }).ficha.pbx.valor).toBe('3.150,10');
  });
});

describe('o pedido com imagens (2.6.5)', () => {
  const imagem = { nome: 'print.png', conteudo: 'iVBORw0KGgo=' };
  it('as imagens são opcionais, até 6 por pedido; o texto continua obrigatório (diz o que fazer com elas)', () => {
    expect(PedidoNaConversaSchema.parse({ texto: 'Mude a capa.' })).toEqual({ texto: 'Mude a capa.', imagens: [] });
    expect(PedidoNaConversaSchema.parse({ texto: 'Ponha esta logo na capa.', imagens: [imagem] }).imagens).toEqual([imagem]);
    expect(PedidoNaConversaSchema.safeParse({ texto: 'Assim.', imagens: Array(7).fill(imagem) }).error?.issues[0]?.message).toBe('Até 6 imagens por pedido.');
    expect(PedidoNaConversaSchema.safeParse({ texto: '', imagens: [imagem] }).success).toBe(false);
  });
  it('só imagem de verdade (pelo conteúdo, não pelo nome), até 5 MB', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(problemaDaImagemDoPedido({ nome: 'print.png', bytes: 1000, inicio: png })).toBeNull();
    expect(problemaDaImagemDoPedido({ nome: 'foto.png', bytes: 1000, inicio: new TextEncoder().encode('%PDF-1.7') })).toBe('"foto.png" não é uma imagem que a IA lê (PNG, JPG ou WEBP).');
    expect(problemaDaImagemDoPedido({ nome: 'print.png', bytes: 5 * 1024 * 1024 + 1, inicio: png })).toBe('"print.png" passa de 5 MB. Mande uma menor.');
  });
});
