/**
 * As contas da tela das Propostas: o resumo do lado (as mesmas linhas da ficha de proposta, a renderResumo dela) e o que
 * acontece ao soltar um cartão noutra coluna do quadro.
 */
import { describe, expect, it } from 'vitest';
import { FichaDaPropostaSchema, fichaNova, montarProposta, type FichaDaProposta, type PedidoDaConversa } from '@gestor/shared';
import { deOndeVeioOCliente, estadoDaConversa, linhasDoResumo, mesclarPreenchimento, passosNaTela, rotuloDoPedido, soltarNaColuna, textoDaEtapaDoGerar, versaoTrocada } from './logica.js';

function ficha(mudar: (f: FichaDaProposta) => void): FichaDaProposta {
  const f = FichaDaPropostaSchema.parse({});
  Object.assign(f.geral, { numero: 'PES.002', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua A, 1, Salvador - BA, CEP 40000-000' });
  mudar(f);
  return f;
}
const resumo = (f: FichaDaProposta) => linhasDoResumo(f, montarProposta(f, '2026-12-11'));

describe('o resumo do lado (as linhas da ficha)', () => {
  it('sem produto, o aviso de marcar um', () => {
    expect(resumo(ficha(() => {}))).toEqual([]);
  });

  it('LinePBX e SIP Trunk com desconto: as linhas, o cheio riscado, o total e a ativação em parcelas', () => {
    const f = ficha((f) => {
      Object.assign(f.prod, { pbx: true, vn: true });
      Object.assign(f.pbx, { ramais: '40', eq_tel: '32', eq_head: '8', cheio: '1.200,00', valor: '980,00' });
      Object.assign(f.vn, { canais: '10', cheio: '270,00' });
      Object.assign(f.ativ, { cheio: '1.900,00', final: '1.710,00', parcelas: '2' });
    });
    const [ing, ...resto] = resumo(f);
    expect(resto).toEqual([]);
    expect(ing!.titulo).toBe('Ingline');
    expect(ing!.arquivo).toBe('PropostaContrato_Ingline_PES.002.pdf');
    expect(ing!.linhas).toEqual([
      { rotulo: 'Contrato', valor: 'LinePBX' },
      { rotulo: 'Páginas da proposta', valor: '8' },
      { rotulo: 'Comodato', valor: '32 tel. IP, 8 headsets' },
      { rotulo: 'LinePBX / mês', valor: 'R$ 980,00', riscado: 'R$ 1.200,00' },
      { rotulo: 'SIP Trunk / mês', valor: 'R$ 270,00' },
      { rotulo: 'Total mensal', valor: 'R$ 1.250,00', riscado: 'R$ 1.470,00', total: true },
      { rotulo: 'Ativação', valor: 'R$ 1.710,00', riscado: 'R$ 1.900,00' },
      { rotulo: 'Pagamento', valor: '2× de R$ 855,00' },
    ]);
  });

  it('o comodato sem quantidades, o desmarcado, a ativação isenta e o valor que falta (—)', () => {
    const f = ficha((f) => {
      f.prod.pbx = true;
      Object.assign(f.pbx, { ramais: '10' });
      Object.assign(f.ativ, { cheio: '900', isento: true });
    });
    expect(resumo(f)[0]!.linhas).toEqual([
      { rotulo: 'Contrato', valor: 'LinePBX' },
      { rotulo: 'Páginas da proposta', valor: '7' },
      { rotulo: 'Comodato', valor: 'Sim, sem quantidades' },
      { rotulo: 'LinePBX / mês', valor: '—' },
      { rotulo: 'Ativação', valor: 'ISENTA', riscado: 'R$ 900,00' },
    ]);
    f.pbx.comodato = false;
    expect(resumo(f)[0]!.linhas[2]).toEqual({ rotulo: 'Comodato', valor: 'Não' });
  });

  it('os documentos da VoiceNet: a segunda caixa, com o serviço, a operadora e a ativação', () => {
    const f = ficha((f) => {
      f.prod.vn = true;
      Object.assign(f.vn, { canais: '10', ddr: '40', cheio: '270,00', docs: true, numero: 'BA-PES.002', operadora: 'Vivo', ativ_cheio: '600,00', ativ_final: '450', parcelas: '3' });
    });
    const caixas = resumo(f);
    expect(caixas.map((c) => c.titulo)).toEqual(['VoiceNet']);
    expect(caixas[0]).toEqual({
      titulo: 'VoiceNet', arquivo: 'PropostaContrato_VoiceNet_BA-PES.002.pdf', linhas: [
        { rotulo: 'Serviço', valor: '10 canais · 40 DDR' },
        { rotulo: 'Operadora doadora', valor: 'Vivo' },
        { rotulo: 'Mensal', valor: 'R$ 270,00' },
        { rotulo: 'Ativação', valor: 'R$ 450,00', riscado: 'R$ 600,00' },
        { rotulo: 'Pagamento', valor: '3× de R$ 150,00' },
      ],
    });
    f.vn.isento = true;
    expect(resumo(f)[0]!.linhas.slice(3)).toEqual([{ rotulo: 'Ativação', valor: 'ISENTO', riscado: 'R$ 600,00' }]);
  });
});

describe('os dados do cliente que já vieram (2.6.5)', () => {
  const dados = { cliente: 'Padaria Estrela', razao: '', cnpj: '', endereco: '', email_com: '', email_fin: '' };
  it('a tela diz de onde vieram: a proposta anterior ou o cadastro; só o nome da negociação, nada', () => {
    expect(deOndeVeioOCliente({ dados, origem: 'proposta', numero: 'PES.002' })).toBe('Os dados do cliente vieram da PES.002: troque o que precisar.');
    expect(deOndeVeioOCliente({ dados, origem: 'cadastro', numero: null })).toBe('Os dados do cliente vieram do cadastro dele: confira e troque o que precisar.');
    expect(deOndeVeioOCliente({ dados, origem: 'negociacao', numero: null })).toBeNull();
    expect(deOndeVeioOCliente(null)).toBeNull();
  });
});

describe('soltar um cartão noutra coluna do quadro', () => {
  it('em No Comercial: abre a janela de ligar (também do rascunho)', () => {
    expect(soltarNaColuna('gerada', 'comercial', 1)).toEqual({ acao: 'ligar' });
    expect(soltarNaColuna('rascunho', 'comercial', 0)).toEqual({ acao: 'ligar' });
  });
  it('de No Comercial para Geradas: desliga (o PDF fica no card)', () => {
    expect(soltarNaColuna('comercial', 'gerada', 2)).toEqual({ acao: 'desligar' });
  });
  it('o que a coluna não deixa: o rascunho só vira gerada pelo Gerar; a gerada não volta a rascunho', () => {
    expect(soltarNaColuna('rascunho', 'gerada', 0)).toEqual({ acao: 'recusa', texto: 'Ela vai para Geradas quando o PDF sair: abra a proposta e clique em Gerar.' });
    expect(soltarNaColuna('gerada', 'rascunho', 1)).toEqual({ acao: 'recusa', texto: 'Uma proposta gerada não volta a rascunho: as versões ficam guardadas. Para mudar, abra e gere a próxima versão.' });
    expect(soltarNaColuna('comercial', 'rascunho', 0)).toEqual({ acao: 'recusa', texto: 'Para tirar da negociação, solte em Geradas (ou use Desligar, na proposta).' });
    expect(soltarNaColuna('gerada', 'gerada', 1)).toEqual({ acao: 'nada' });
  });
});

describe('o Gerar, enquanto o servidor trabalha', () => {
  it('as etapas pelos segundos (o gerador leva de 1 a 4 segundos; o contrato é o mais demorado)', () => {
    expect(textoDaEtapaDoGerar(0)).toBe('Montando a proposta…');
    expect(textoDaEtapaDoGerar(1.2)).toBe('Montando o contrato…');
    expect(textoDaEtapaDoGerar(3)).toBe('Conferindo o texto do contrato…');
    expect(textoDaEtapaDoGerar(9)).toBe('Quase lá…');
  });
});

describe('a última versão com um arquivo da pessoa (2.6.5)', () => {
  const v = (n: number, troca: boolean) => ({ n, arquivos: [{ id: `a${n}`, ...(troca ? { troca: { por: 'Luan', em: '2026-12-29T19:00:00.000Z', enviado: 'x.pdf' } } : {}) }] });
  it('diz qual é (o Gerar e a IA não partem dela); só a última conta', () => {
    expect(versaoTrocada({ versoes: [v(2, true), v(1, false)] as never })).toBe(2);
    expect(versaoTrocada({ versoes: [v(2, false), v(1, true)] as never })).toBeNull();
    expect(versaoTrocada({ versoes: [] })).toBeNull();
    expect(versaoTrocada(null)).toBeNull();
  });
});

describe('a conversa com a IA (2.6.1)', () => {
  const p = (n: number, situacao: PedidoDaConversa['situacao']): PedidoDaConversa => ({
    id: `p${n}`, n, texto: `pedido ${n}`, imagens: [], situacao, resposta: null, passos: [], arquivos: [], ajustes: [], mudouFicha: false,
    resumo: null, erro: null, versao: null, por: 'Luan', em: '2026-12-18T12:00:00.000Z', fim: null,
  });
  it('acha o pedido que trabalha e o resultado pronto (o último), e diz em palavras a situação', () => {
    expect(estadoDaConversa([])).toEqual({ trabalhando: null, pronto: null });
    const lista = [p(1, 'substituido'), p(2, 'pronto'), p(3, 'trabalhando')];
    expect(estadoDaConversa(lista)).toEqual({ trabalhando: lista[2], pronto: lista[1] });
    expect(rotuloDoPedido(p(1, 'pronto'))).toEqual({ texto: 'Pronto para aplicar', tom: 'ok' });
    expect(rotuloDoPedido({ ...p(1, 'aplicado'), versao: 4 })).toEqual({ texto: 'Virou a v4', tom: 'neutro' });
    expect(rotuloDoPedido(p(1, 'erro')).tom).toBe('bad');
    expect(rotuloDoPedido(p(1, 'trabalhando')).tom).toBe('signal');
    expect(rotuloDoPedido(p(1, 'parado'))).toEqual({ texto: 'Parado', tom: 'neutro' });
  });
  it('os passos na tela (2.6.5): enquanto trabalha, os últimos 5; depois, recolhidos, com quantos foram', () => {
    const passos = Array.from({ length: 12 }, (_, i) => `passo ${i + 1}`);
    expect(passosNaTela({ ...p(1, 'trabalhando'), passos }, false)).toEqual({ antes: 7, mostra: ['passo 8', 'passo 9', 'passo 10', 'passo 11', 'passo 12'] });
    expect(passosNaTela({ ...p(1, 'trabalhando'), passos: passos.slice(0, 3) }, false)).toEqual({ antes: 0, mostra: ['passo 1', 'passo 2', 'passo 3'] });
    expect(passosNaTela({ ...p(1, 'pronto'), passos }, false)).toEqual({ antes: 12, mostra: [] });
    expect(passosNaTela({ ...p(1, 'pronto'), passos }, true)).toEqual({ antes: 0, mostra: passos });
  });
  it('o Preencher com IA põe na ficha só o que veio (o número não muda) e diz quais campos', () => {
    const f = fichaNova('2026-12-18');
    f.geral.numero = 'PES.009'; f.geral.cliente = 'Padaria';
    const r = mesclarPreenchimento(f, { 'geral.numero': 'X', 'geral.razao': 'PADARIA ESTRELA LTDA', 'pbx.ramais': '40', 'prod.pbx': true });
    expect(r.ficha.geral.numero).toBe('PES.009');
    expect(r.ficha.geral.cliente).toBe('Padaria');
    expect(r.ficha.geral.razao).toBe('PADARIA ESTRELA LTDA');
    expect(r.ficha.prod.pbx).toBe(true);
    expect(r.ficha.pbx.ramais).toBe('40');
    expect(r.nomes).toEqual(['Razão social', 'LinePBX', 'Licenças de ramal']);
  });
});
