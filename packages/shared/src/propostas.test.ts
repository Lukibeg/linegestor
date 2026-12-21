/**
 * As Propostas (Patch 2.6): as contas da ficha portadas para o Gestão dão o MESMO que a ficha de hoje. Os casos esperados
 * (`propostas.ficha.json`) saem do código da própria ficha (`scripts/fixtures-da-ficha-de-proposta.mjs`): o JSON do gerador,
 * o que falta, os avisos, o resumo e o e-mail sem observações (o critério de aceite 3 e 4 do pedido).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AnexarPropostaSchema, CriarPropostaSchema, FichaDaPropostaSchema, LigarPropostaSchema, NovaVersaoAnexadaSchema, assinaturaDoEmail, cnpjNaMascara, cnpjDaPropostaValido, colunaDaProposta, chaveDoNumeroDaProposta, dicaDoValor, fichaNova, tipoDoArquivoAnexado,
  lerValorDaProposta, limparHtmlDoEmail, montarEmailDaProposta, montarProposta, nomeDoArquivoDaProposta, paginasDaPropostaIngline, pedidoDasObservacoes,
  produtosDaFicha, totalMensalDaFicha, type FichaDaProposta,
} from './propostas.js';

type Caso = { ficha: Record<string, unknown>; dados: unknown; faltas: string[]; avisos: string[]; resumo: unknown; email: { html: string; assunto: string } };
const FICHA = JSON.parse(readFileSync(new URL('./propostas.ficha.json', import.meta.url), 'utf8')) as Record<string, Caso> & { 'pedido das observações': { obs: string; html: string; pedido: string } };
const casos = Object.entries(FICHA).filter(([nome]) => nome !== 'pedido das observações') as Array<[string, Caso]>;
/** A ficha do claude.ai tem chaves que o Gestão não guarda nela (o e-mail gerado, a versão): o schema tira. */
const daFicha = (s: Record<string, unknown>): FichaDaProposta => FichaDaPropostaSchema.parse(s);
const HOJE = '2026-12-11';

describe('a ficha portada dá o mesmo que a ficha do claude.ai', () => {
  it.each(casos)('%s: o JSON do gerador, o que falta e os avisos', (_nome, c) => {
    const m = montarProposta(daFicha(c.ficha), HOJE);
    // a mesma ordem de chaves também (o JSON guardado fica igual ao que a ficha mandava)
    expect(JSON.stringify(m.dados)).toBe(JSON.stringify(c.dados));
    expect(m.faltas).toEqual(c.faltas);
    expect(m.avisos).toEqual(c.avisos);
    expect(JSON.parse(JSON.stringify(m.resumo))).toEqual(c.resumo);
  });

  it.each(casos)('%s: o e-mail sem observações e o assunto', (_nome, c) => {
    const f = daFicha(c.ficha);
    expect(montarEmailDaProposta(f, montarProposta(f, HOJE))).toEqual(c.email);
  });

  it('o pedido à IA com as observações é o da ficha', () => {
    const p = FICHA['pedido das observações'];
    expect(pedidoDasObservacoes(p.obs, p.html)).toBe(p.pedido);
  });

  it('os 7 exemplos do pacote: o JSON é o que o gerador recebeu para os PDFs de referência', () => {
    // o 4 tem "parcelas": 1 e o desconto igual ao cheio, que a ficha não manda (o gerador lê igual)
    for (const [nome, arquivo] of [['exemplo 1 completo', 'exemplo1_completo'], ['exemplo 2 LinePBX com comodato', 'exemplo2_linepbx_comodato'],
      ['exemplo 3 só LineChat', 'exemplo3_so_linechat'], ['exemplo 5 VoiceNet com documentos', 'exemplo5_voicenet_docs'],
      ['exemplo 6 ativação isenta', 'exemplo6_ativacao_isenta'], ['exemplo 7 desconto na mensalidade', 'exemplo7_desconto_mensalidade']] as const) {
      const esperado = JSON.parse(readFileSync(new URL(`../../../servicos/propostas/exemplos/${arquivo}.json`, import.meta.url), 'utf8'));
      expect(montarProposta(daFicha(FICHA[nome]!.ficha), HOJE).dados, nome).toEqual(esperado);
    }
  });
});

describe('os detalhes da ficha', () => {
  it('a ficha nova: os padrões da ficha e a data de hoje', () => {
    const f = fichaNova('2026-12-11');
    expect(f.geral.data).toBe('2026-12-11');
    expect(f.pbx).toMatchObject({ servidores: '1', comodato: true });
    expect(f.chat.canais).toBe('1');
    expect(f.ativ).toMatchObject({ parcelas: '1', isento: false });
    expect(f.email.topicos).toEqual({ visita: true, erp: false, desconto: true, implantacao: true, suporte: true, multa: true, clientes: true });
  });

  it('sem a data, vai a de hoje (DD/MM/AAAA)', () => {
    const f = fichaNova('');
    expect(montarProposta(f, '2026-12-11').dados.data_emissao).toBe('11/12/2026');
  });

  it('a leitura dos valores é a do gerador; a dica diz como foi lido', () => {
    expect(lerValorDaProposta('1673')).toBe(1673);
    expect(lerValorDaProposta('1.673,00')).toBe(1673);
    expect(lerValorDaProposta('R$ 1.673,00')).toBe(1673);
    expect(lerValorDaProposta('1673.50')).toBe(1673.5);
    expect(lerValorDaProposta('1.673')).toBe(1.673);
    expect(lerValorDaProposta('mil')).toBeNaN();
    expect(dicaDoValor('1.673,00', 'std')).toEqual({ tom: 'ok', texto: 'Lido como R$ 1.673,00.' });
    expect(dicaDoValor('1.673', 'std')).toEqual({ tom: 'warn', texto: 'Vai ser lido como R$ 1,67. Se for milhar, escreva 1.673,00.' });
    expect(dicaDoValor('abc', 'std')?.tom).toBe('bad');
    expect(dicaDoValor('ISENTO', 'ing')).toEqual({ tom: 'ok', texto: 'Lido como isento.' });
    expect(dicaDoValor('isento', 'std')?.tom).toBe('bad');
    expect(dicaDoValor('  ', 'std')).toBeNull();
  });

  it('o CNPJ: a máscara entra sozinha (também no alfanumérico) e o dígito confere', () => {
    expect(cnpjNaMascara('00793490000120')).toBe('00.793.490/0001-20');
    expect(cnpjNaMascara('12ABC34501DE35')).toBe('12.ABC.345/01DE-35');
    expect(cnpjNaMascara('123')).toBe('123');
    expect(cnpjDaPropostaValido('00793490000120')).toBe(true);
    expect(cnpjDaPropostaValido('12ABC34501DE35')).toBe(true);
    expect(cnpjDaPropostaValido('11222333000100')).toBe(false);
    expect(cnpjDaPropostaValido('11111111111111')).toBe(false);
  });

  it('o nome dos arquivos e as páginas, como o script', () => {
    expect(nomeDoArquivoDaProposta('PDS.004', 'Ingline')).toBe('PropostaContrato_Ingline_PDS.004.pdf');
    expect(nomeDoArquivoDaProposta('BA/PDS 1', 'VoiceNet', 'docx')).toBe('PropostaContrato_VoiceNet_BA-PDS1.docx');
    expect(nomeDoArquivoDaProposta('', 'Ingline')).toBe('PropostaContrato_Ingline_….pdf');
    const R = (agentes: number) => ({ pbx: { valor: 1, cheio: 1, ramais: 1, agentes, servidores: 1, comodato: true, eq: null } });
    expect(paginasDaPropostaIngline({ pbx: true, chat: true, vn: true }, R(12))).toBe(10);
    expect(paginasDaPropostaIngline({ pbx: true, chat: false, vn: false }, R(0))).toBe(7);
    expect(paginasDaPropostaIngline({ pbx: false, chat: true, vn: false }, {})).toBe(6);
  });

  it('o total mensal soma o cobrado; o cheio soma o maior de cada um', () => {
    const f = daFicha(FICHA['exemplo 7 desconto na mensalidade']!.ficha);
    expect(totalMensalDaFicha(montarProposta(f, HOJE).resumo)).toEqual({ total: 4440.4, cheio: 4980, partes: 3 });
    expect(produtosDaFicha(f.prod)).toEqual(['LinePBX', 'SIP Trunk', 'LineChat']);
  });

  it('o e-mail fica desatualizado quando a ficha muda (não quando muda o que não entra nele)', () => {
    const f = fichaNova('2026-12-11');
    const a = assinaturaDoEmail(f);
    expect(assinaturaDoEmail({ ...f, pbx: { ...f.pbx, ramais: '10' } })).not.toBe(a);
    expect(assinaturaDoEmail({ ...f, email: { ...f.email, obs: '  ' } })).toBe(a);
  });
});

describe('a limpeza do e-mail que volta da IA', () => {
  it('deixa as marcas do modelo e o amarelo; tira o resto, com o que tem dentro quando é perigoso', () => {
    const sujo = [
      '```html', '<email><p style="margin:0 0 12px" onclick="x()">Olá, <b>Ana</b> <span class="ph">[data]</span> <span class="outra">x</span></p>',
      '<script>alert(1)</script><style>p{}</style><img src="x" onerror="y()"><a href="https://mal">link</a>',
      '<p style="background:url(https://mal)">fundo</p><!-- nota --><ul><li>um</li></ul><div>fim &amp; 1 < 2</div></email>', '```',
    ].join('\n');
    expect(limparHtmlDoEmail(sujo)).toBe([
      '<p style="margin:0 0 12px">Olá, <b>Ana</b> <span class="ph">[data]</span> <span>x</span></p>',
      'link',
      '<p>fundo</p><ul><li>um</li></ul><div>fim &amp; 1 &lt; 2</div>',
    ].join('\n'));
  });
  it('texto sem marca vira parágrafos; vazio, vazio', () => {
    expect(limparHtmlDoEmail('Olá, Ana\nTudo bem?\n\nAbraço & até')).toBe('<p style="margin:0 0 12px">Olá, Ana<br>Tudo bem?</p><p style="margin:0 0 12px">Abraço &amp; até</p>');
    // com um "<" no texto vai pelo caminho das marcas (como na ficha): o "<" sai escapado
    expect(limparHtmlDoEmail('1 < 2')).toBe('1 &lt; 2');
    expect(limparHtmlDoEmail('   ')).toBe('');
    expect(limparHtmlDoEmail('<script>só isso</script>')).toBe('');
  });
});

describe('o quadro e a ligação com a negociação', () => {
  it('a coluna sai do que a proposta tem', () => {
    expect(colunaDaProposta({ versoes: 0, negociacaoId: null })).toBe('rascunho');
    expect(colunaDaProposta({ versoes: 2, negociacaoId: null })).toBe('gerada');
    expect(colunaDaProposta({ versoes: 1, negociacaoId: 't1' })).toBe('comercial');
  });
  it('o mesmo número é a mesma proposta (sem ligar para maiúscula e espaços)', () => {
    expect(chaveDoNumeroDaProposta(' pds.004 ')).toBe(chaveDoNumeroDaProposta('PDS.004'));
    expect(chaveDoNumeroDaProposta('PDS.004')).not.toBe(chaveDoNumeroDaProposta('PDS.005'));
  });
});

describe('a proposta feita fora, anexada (2.6.1, decisão 0075)', () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]); // %PDF-1
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]); // PK..
  it('só PDF ou Word (.docx), pelo começo do arquivo (o nome sozinho não basta)', () => {
    expect(tipoDoArquivoAnexado('Proposta ATK.pdf', pdf)).toBe('pdf');
    expect(tipoDoArquivoAnexado('proposta', pdf)).toBe('pdf');
    expect(tipoDoArquivoAnexado('Contrato.DOCX', zip)).toBe('docx');
    expect(tipoDoArquivoAnexado('planilha.xlsx', zip)).toBeNull();
    expect(tipoDoArquivoAnexado('falso.pdf', new Uint8Array([0x3c, 0x68, 0x74, 0x6d]))).toBeNull();
    expect(tipoDoArquivoAnexado('vazio.pdf', new Uint8Array([]))).toBeNull();
  });
  it('o Anexar: o número, o arquivo (até 4), o total por mês e a negociação são opcionais', () => {
    const arquivo = { nome: 'Proposta.pdf', conteudo: 'data:application/pdf;base64,JVBERi0=' };
    expect(AnexarPropostaSchema.parse({ numero: ' ATK.001 ', arquivos: [arquivo] })).toEqual({ numero: 'ATK.001', cliente: '', totalMensal: '', negociacaoId: null, arquivos: [arquivo] });
    expect(AnexarPropostaSchema.safeParse({ numero: '', arquivos: [arquivo] }).success).toBe(false);
    expect(AnexarPropostaSchema.safeParse({ numero: 'ATK.001', arquivos: [] }).success).toBe(false);
    expect(AnexarPropostaSchema.safeParse({ numero: 'ATK.001', arquivos: [arquivo, arquivo, arquivo, arquivo, arquivo] }).success).toBe(false);
    expect(NovaVersaoAnexadaSchema.parse({ arquivos: [arquivo], totalMensal: 'R$ 1.490,00' })).toEqual({ arquivos: [arquivo], totalMensal: 'R$ 1.490,00' });
    // nascer ligada ao card (a Nova proposta do card) e ligar só com a negociação (o campo do card saiu)
    expect(CriarPropostaSchema.parse({ ficha: fichaNova('2026-12-21'), negociacaoId: 't1' }).negociacaoId).toBe('t1');
    expect(CriarPropostaSchema.parse({ ficha: fichaNova('2026-12-21') }).negociacaoId).toBeNull();
    expect(LigarPropostaSchema.parse({ negociacaoId: 't1', campoId: 'c1' })).toEqual({ negociacaoId: 't1' });
  });
});
