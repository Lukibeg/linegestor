/**
 * As Propostas (Patch 2.6): as contas da ficha portadas para o Gestão dão o MESMO que a ficha de hoje. Os casos esperados
 * (`propostas.ficha.json`) saem do código da própria ficha (`scripts/fixtures-da-ficha-de-proposta.mjs`): o JSON do gerador,
 * o que falta, os avisos, o resumo e o e-mail sem observações (o critério de aceite 3 e 4 do pedido).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AnexarPropostaSchema, CriarPropostaSchema, FichaDaPropostaSchema, LigarPropostaSchema, NovaVersaoAnexadaSchema, assinaturaDoEmail, cnpjNaMascara, cnpjDaPropostaValido, colunaDaProposta, chaveDoNumeroDaProposta, dicaDoValor, fichaNova, tipoDoArquivoAnexado,
  clientesParaEscolher, dadosDoCadastro, juntarDadosDoCliente, lerValorDaProposta, limparHtmlDoEmail, montarEmailDaProposta, montarProposta, nomeDoArquivoDaProposta, paginasDaPropostaIngline, pedidoDasObservacoes, semDadosDoCliente,
  nomeDoSubstituto, produtosDaFicha, totalMensalDaFicha, trocarValores, voltarValores, type FichaDaProposta,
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
    expect(nomeDoArquivoDaProposta('BA/PDS 1', 'VoiceNet')).toBe('PropostaContrato_VoiceNet_BA-PDS1.pdf');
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

describe('os dados do cliente na Nova proposta (2.6.5)', () => {
  const padaria = { cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua das Flores, 120, Salvador - BA', email_com: 'rosa@estrela.exemplo', email_fin: 'contas@estrela.exemplo' };
  const vazio = { cliente: '', razao: '', cnpj: '', endereco: '', email_com: '', email_fin: '' };

  it('vêm da proposta mais nova do cliente, os seis campos', () => {
    expect(juntarDadosDoCliente([
      { numero: 'PES.003', dados: { ...padaria, endereco: 'Rua Nova, 9' } },
      { numero: 'PES.002', dados: padaria },
    ])).toEqual({ dados: { ...padaria, endereco: 'Rua Nova, 9' }, origem: 'proposta', numero: 'PES.003' });
  });

  it('o que está vazio na mais nova vem das outras da mesma empresa', () => {
    const r = juntarDadosDoCliente([
      { numero: 'PES.003', dados: { ...vazio, cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA LTDA', cnpj: '00793490000120' } },
      { numero: 'PES.002', dados: padaria },
    ])!;
    expect(r.numero).toBe('PES.003');
    expect(r.dados).toEqual({ ...padaria, cnpj: '00793490000120' });
  });

  it('nunca mistura duas empresas: com o CNPJ diferente, o vazio fica vazio', () => {
    const filial = { ...vazio, cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA FILIAL LTDA', cnpj: '11.444.777/0001-61' };
    expect(juntarDadosDoCliente([{ numero: 'PES.004', dados: filial }, { numero: 'PES.002', dados: padaria }])!.dados).toEqual(filial);
  });

  it('a proposta só com o nome (a que ele acabou de começar) não esconde a que tem os dados', () => {
    expect(juntarDadosDoCliente([{ numero: 'PES.003', dados: { ...vazio, cliente: 'Estrela' } }, { numero: 'PES.002', dados: padaria }])).toEqual({ dados: padaria, origem: 'proposta', numero: 'PES.002' });
  });

  it('sem proposta com os dados, o cadastro; sem cadastro, só o nome da negociação; sem nada, nulo', () => {
    const cadastro = { ...vazio, cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20' };
    expect(juntarDadosDoCliente([{ numero: null, cadastro: true, dados: cadastro }, { numero: null, dados: { ...vazio, cliente: 'Padaria' } }])).toEqual({ dados: cadastro, origem: 'cadastro', numero: null });
    expect(juntarDadosDoCliente([{ numero: null, dados: { ...vazio, cliente: 'Padaria' } }])).toEqual({ dados: { ...vazio, cliente: 'Padaria' }, origem: 'negociacao', numero: null });
    expect(juntarDadosDoCliente([])).toBeNull();
  });

  it('para escolher: um por empresa, pelo nome, pela razão social ou pelo CNPJ (sem ligar para acento e pontuação)', () => {
    const otica = { ...vazio, cliente: 'Ótica Clara', razao: 'ÓTICA CLARA LTDA', cnpj: '11.444.777/0001-61' };
    const fontes = [
      { numero: 'PES.003', dados: { ...padaria, email_com: '' } }, { numero: 'OTC.001', dados: otica }, { numero: 'PES.002', dados: padaria },
      { numero: null, cadastro: true, dados: { ...vazio, cliente: 'Padaria Estrela (matriz)', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20' } },
      { numero: null, cadastro: true, dados: { ...vazio, cliente: 'Padaria do Porto', razao: 'PORTO PANIFICADORA LTDA', cnpj: '12.ABC.345/01DE-35' } },
    ];
    expect(clientesParaEscolher(fontes, 'padaria').map((c) => `${c.dados.cliente} ${c.numero ?? c.origem}`)).toEqual(['Padaria Estrela PES.003', 'Padaria do Porto cadastro']);
    expect(clientesParaEscolher(fontes, 'padaria')[0]!.dados.email_com).toBe('rosa@estrela.exemplo');
    expect(clientesParaEscolher(fontes, 'otica').map((c) => c.numero)).toEqual(['OTC.001']);
    expect(clientesParaEscolher(fontes, '11444777').map((c) => c.numero)).toEqual(['OTC.001']);
    expect(clientesParaEscolher(fontes, 'panific').map((c) => c.origem)).toEqual(['cadastro']);
    expect(clientesParaEscolher(fontes, 'nada disso')).toEqual([]);
    expect(clientesParaEscolher(fontes, 'padaria', 1)).toHaveLength(1);
  });

  it('o cadastro: o CNPJ que confere, com a máscara, e o e-mail do Financeiro; a razão social igual ao nome fica vazia (a ficha cobra)', () => {
    const c = { nome: 'Porto Peças', razao: 'PORTO COMÉRCIO DE PEÇAS LTDA', cnpj: '11444777000161', endereco: 'Av. do Porto, 500', contatos: [{ cargo: 'TI', email: 'ti@porto.exemplo' }, { cargo: 'Financeiro', email: null }, { cargo: 'financeira', email: 'contas@porto.exemplo' }] };
    expect(dadosDoCadastro(c)).toEqual({ cliente: 'Porto Peças', razao: 'PORTO COMÉRCIO DE PEÇAS LTDA', cnpj: '11.444.777/0001-61', endereco: 'Av. do Porto, 500', email_com: '', email_fin: 'contas@porto.exemplo' });
    expect(dadosDoCadastro({ nome: 'Academia Ação', razao: 'ACADEMIA ACAO', cnpj: '11444777000100', endereco: null, contatos: [] })).toEqual({ ...vazio, cliente: 'Academia Ação' });
  });

  it('só com o nome curto, ainda não tem os dados do cliente', () => {
    expect(semDadosDoCliente({ ...vazio, cliente: 'Padaria Estrela' })).toBe(true);
    expect(semDadosDoCliente({ ...vazio, cnpj: '00.793.490/0001-20' })).toBe(false);
    expect(semDadosDoCliente({ ...vazio, email_com: 'rosa@estrela.exemplo' })).toBe(false);
  });
});

describe('o arquivo da pessoa no lugar do de uma versão (2.6.5, decisão 0080)', () => {
  it('na gerada, o nome de sempre com a extensão do arquivo novo; na feita fora, o nome do arquivo novo', () => {
    expect(nomeDoSubstituto('gestao', 'PropostaContrato_Ingline_EXE.001.pdf', 'mudada.pdf', 'pdf')).toBe('PropostaContrato_Ingline_EXE.001.pdf');
    expect(nomeDoSubstituto('gestao', 'PropostaContrato_Ingline_EXE.001.pdf', 'mudada.docx', 'docx')).toBe('PropostaContrato_Ingline_EXE.001.docx');
    expect(nomeDoSubstituto('fora', 'proposta v1.pdf', 'corrigida.pdf', 'pdf')).toBe('corrigida.pdf');
  });
  it('o total e a ativação do arquivo novo entram; o Voltar desfaz só o que ele mudou, com os valores da primeira troca', () => {
    const gerado = { paginas_proposta: 7, total_mensal: 'R$ 750,00', ativacao: 'R$ 2.500,00' };
    const t1 = trocarValores(gerado, { totalMensal: 'R$ 690,00', ativacao: 'R$ 2.500,00' });
    expect(t1).toEqual({ resumo: { ...gerado, total_mensal: 'R$ 690,00' }, valores: { total_mensal: 'R$ 750,00' } });
    const t2 = trocarValores(t1.resumo, { totalMensal: 'R$ 600,00', ativacao: 'ISENTO' }, t1.valores);
    expect(t2.valores).toEqual({ total_mensal: 'R$ 750,00', ativacao: 'R$ 2.500,00' });
    expect(voltarValores(t2.resumo, t2.valores)).toEqual(gerado);
    // vazio: ficam os que estavam; o que não existia sai no Voltar
    expect(trocarValores(gerado, { totalMensal: '', ativacao: '' })).toEqual({ resumo: gerado, valores: {} });
    const semTotal = trocarValores({}, { totalMensal: 'R$ 100,00', ativacao: '' });
    expect(voltarValores(semTotal.resumo, semTotal.valores)).toEqual({});
  });
});
