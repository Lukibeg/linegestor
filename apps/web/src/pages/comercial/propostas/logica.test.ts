/**
 * As contas da tela das Propostas: o resumo do lado (as mesmas linhas da ficha de proposta, a renderResumo dela) e o que
 * acontece ao soltar um cartão noutra coluna do quadro.
 */
import { describe, expect, it } from 'vitest';
import { FichaDaPropostaSchema, montarProposta, type FichaDaProposta } from '@gestor/shared';
import { linhasDoResumo, soltarNaColuna, textoDaEtapaDoGerar } from './logica.js';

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
