/**
 * As contas da tela das Propostas do Comercial (Patch 2.6, decisão 0072), sem React: o resumo do lado (as mesmas linhas
 * da renderResumo da ficha de proposta) e o que acontece ao soltar um cartão noutra coluna do quadro.
 */
import {
  CAMPOS_DA_FICHA, aplicarCamposNaFicha, brlDaProposta, contratoDaFicha, nomeDoArquivoDaProposta, paginasDaPropostaIngline, totalMensalDaFicha,
  type ClienteParaAFicha, type ColunaDaProposta, type FichaDaProposta, type PedidoDaConversa, type Proposta, type PropostaMontada,
} from '@gestor/shared';

export type LinhaDoResumo = { rotulo: string; valor: string; riscado?: string; total?: true };
export type CaixaDoResumo = { titulo: 'Ingline' | 'VoiceNet'; linhas: LinhaDoResumo[]; arquivo: string };

const positivo = (v: unknown): v is number => typeof v === 'number' && !Number.isNaN(v) && v > 0;
const val = (v: unknown) => (positivo(v) ? brlDaProposta(v) : '—');
/** uma linha de valor: o cheio sai riscado quando é maior que o cobrado */
function linha(rotulo: string, v: number, cheio?: number, total = false): LinhaDoResumo {
  const l: LinhaDoResumo = { rotulo, valor: val(v) };
  if (positivo(cheio) && positivo(v) && cheio > v) l.riscado = brlDaProposta(cheio);
  if (total) l.total = true;
  return l;
}
const pagamento = (final: number, parcelas: number): LinhaDoResumo =>
  ({ rotulo: 'Pagamento', valor: parcelas > 1 ? `${parcelas}× de ${brlDaProposta(final / parcelas)}` : 'Parcela única' });
const isenta = (rotulo: string, palavra: string, cheio: number | undefined): LinhaDoResumo =>
  (positivo(cheio) ? { rotulo, valor: palavra, riscado: brlDaProposta(cheio) } : { rotulo, valor: palavra });

/** As caixas do resumo do lado da ficha (Ingline e, com os documentos dela, VoiceNet). Sem produto marcado, nenhuma. */
export function linhasDoResumo(S: FichaDaProposta, B: Pick<PropostaMontada, 'dados' | 'resumo'>): CaixaDoResumo[] {
  const P = S.prod, R = B.resumo, caixas: CaixaDoResumo[] = [];
  if (P.pbx || P.chat) {
    const l: LinhaDoResumo[] = [
      { rotulo: 'Contrato', valor: contratoDaFicha(P) },
      { rotulo: 'Páginas da proposta', valor: String(paginasDaPropostaIngline(P, R)) },
    ];
    if (R.pbx) {
      const eq = R.pbx.eq;
      const comodato = !R.pbx.comodato ? 'Não'
        : eq ? ([['telefones_ip', 'tel. IP'], ['headsets', 'headsets'], ['gateways', 'gateways']] as const).filter(([k]) => eq[k]).map(([k, n]) => `${eq[k]} ${n}`).join(', ')
          : 'Sim, sem quantidades';
      l.push({ rotulo: 'Comodato', valor: comodato }, linha('LinePBX / mês', R.pbx.valor, R.pbx.cheio));
    }
    if (R.chat) l.push(linha('LineChat / mês', R.chat.valor, R.chat.cheio));
    if (R.vn) l.push(linha('SIP Trunk / mês', R.vn.mens, R.vn.mensCheio));
    const t = totalMensalDaFicha(R);
    if (t.partes > 1) l.push(linha('Total mensal', t.total, t.cheio, true));
    if (R.ativ?.isento) l.push(isenta('Ativação', 'ISENTA', R.ativ.cheio));
    else if (R.ativ) {
      l.push(linha('Ativação', R.ativ.final, R.ativ.cheio));
      if (R.ativ.final > 0) l.push(pagamento(R.ativ.final, R.ativ.parcelas));
    }
    caixas.push({ titulo: 'Ingline', linhas: l, arquivo: nomeDoArquivoDaProposta(B.dados.numero_proposta, 'Ingline') });
  }
  if (P.vn && R.vn?.docs) {
    const v = R.vn;
    const l: LinhaDoResumo[] = [{ rotulo: 'Serviço', valor: `${v.canais || '—'} canais · ${v.ddr || '—'} DDR` }];
    if (v.operadora) l.push({ rotulo: 'Operadora doadora', valor: v.operadora });
    l.push(linha('Mensal', v.mens, v.mensCheio));
    if (v.isento) l.push(isenta('Ativação', 'ISENTO', v.ativCheio));
    else {
      l.push(linha('Ativação', v.ativFinal ?? 0, v.ativCheio));
      if ((v.ativFinal ?? 0) > 0) l.push(pagamento(v.ativFinal!, v.parcelas ?? 1));
    }
    caixas.push({ titulo: 'VoiceNet', linhas: l, arquivo: nomeDoArquivoDaProposta(v.numero, 'VoiceNet') });
  }
  return caixas;
}

/** De onde vieram os dados do cliente que a ficha já trouxe (2.6.5); só com o nome da negociação, nada a dizer. */
export function deOndeVeioOCliente(c: ClienteParaAFicha | null): string | null {
  if (c?.origem === 'proposta') return `Os dados do cliente vieram da ${c.numero}: troque o que precisar.`;
  if (c?.origem === 'cadastro') return 'Os dados do cliente vieram do cadastro dele: confira e troque o que precisar.';
  return null;
}

export type Soltar = { acao: 'ligar' } | { acao: 'desligar' } | { acao: 'nada' } | { acao: 'recusa'; texto: string };

/** O cartão solto noutra coluna: a coluna sai do que a proposta tem, então só ligar e desligar mudam pelo quadro. */
export function soltarNaColuna(de: ColunaDaProposta, para: ColunaDaProposta, _versao: number): Soltar {
  if (de === para) return { acao: 'nada' };
  if (para === 'comercial') return { acao: 'ligar' };
  if (de === 'comercial' && para === 'gerada') return { acao: 'desligar' };
  if (de === 'comercial') return { acao: 'recusa', texto: 'Para tirar da negociação, solte em Geradas (ou use Desligar, na proposta).' };
  if (para === 'gerada') return { acao: 'recusa', texto: 'Ela vai para Geradas quando o PDF sair: abra a proposta e clique em Gerar.' };
  return { acao: 'recusa', texto: 'Uma proposta gerada não volta a rascunho: as versões ficam guardadas. Para mudar, abra e gere a próxima versão.' };
}

/** O que o botão Gerar diz enquanto espera (o gerador leva de 1 a 4 segundos; o contrato é o mais demorado). */
export function textoDaEtapaDoGerar(segundos: number): string {
  if (segundos < 1) return 'Montando a proposta…';
  if (segundos < 2.5) return 'Montando o contrato…';
  if (segundos < 6) return 'Conferindo o texto do contrato…';
  return 'Quase lá…';
}

/** A última versão tem um arquivo que a pessoa pôs no lugar (2.6.5): qual é. O Gerar e a IA não partem dele, e a tela avisa. */
export function versaoTrocada(p: Pick<Proposta, 'versoes'> | null | undefined): number | null {
  const v = p?.versoes[0];
  return v?.arquivos.some((a) => a.troca) ? v.n : null;
}

// ---------- a conversa com a IA (2.6.1, decisão 0074) ----------

/** O pedido em que a IA trabalha agora (um por vez) e o resultado pronto que o Aplicar usa (o último). */
export function estadoDaConversa(pedidos: PedidoDaConversa[]): { trabalhando: PedidoDaConversa | null; pronto: PedidoDaConversa | null } {
  const trabalhando = pedidos.find((p) => p.situacao === 'trabalhando') ?? null;
  const pronto = [...pedidos].reverse().find((p) => p.situacao === 'pronto') ?? null;
  return { trabalhando, pronto };
}

export type TomDoPedido = 'ok' | 'signal' | 'bad' | 'neutro';
/** A situação do pedido, em palavras, para o selo do lado dele. */
export function rotuloDoPedido(p: PedidoDaConversa): { texto: string; tom: TomDoPedido } {
  switch (p.situacao) {
    case 'trabalhando': return { texto: 'A IA está trabalhando', tom: 'signal' };
    case 'pronto': return { texto: 'Pronto para aplicar', tom: 'ok' };
    case 'respondido': return { texto: 'Respondido', tom: 'neutro' };
    case 'erro': return { texto: 'Não deu certo', tom: 'bad' };
    case 'parado': return { texto: 'Parado', tom: 'neutro' };
    case 'aplicado': return { texto: p.versao ? `Virou a v${p.versao}` : 'Aplicado', tom: 'neutro' };
    case 'descartado': return { texto: 'Descartado', tom: 'neutro' };
    case 'substituido': return { texto: 'Veio um pedido depois', tom: 'neutro' };
  }
}

/** Os passos de um pedido na tela (2.6.5): enquanto trabalha, os últimos 5; depois, recolhidos (`antes`: quantos ficam de fora). */
export function passosNaTela(p: PedidoDaConversa, aberto: boolean): { antes: number; mostra: string[] } {
  if (aberto) return { antes: 0, mostra: p.passos };
  const mostra = p.situacao === 'trabalhando' ? p.passos.slice(-5) : [];
  return { antes: p.passos.length - mostra.length, mostra };
}

/** Os nomes dos campos como estão na tela (o aviso do Preencher com IA diz quais mudaram). */
const NOME_DO_CAMPO: Record<string, string> = {
  'geral.cliente': 'Nome curto do cliente', 'geral.razao': 'Razão social', 'geral.cnpj': 'CNPJ', 'geral.endereco': 'Endereço',
  'geral.email_com': 'E-mail de comunicações', 'geral.email_fin': 'E-mail financeiro', 'geral.data': 'Data de emissão',
  'prod.pbx': 'LinePBX', 'prod.chat': 'LineChat', 'prod.vn': 'SIP Trunk',
  'pbx.ramais': 'Licenças de ramal', 'pbx.agentes': 'Licenças de agente', 'pbx.servidores': 'Servidores em nuvem', 'pbx.comodato': 'Comodato',
  'pbx.eq_tel': 'Telefones IP', 'pbx.eq_head': 'Headsets', 'pbx.eq_gw': 'Gateways', 'pbx.cheio': 'Mensalidade do LinePBX (cheia)', 'pbx.valor': 'Mensalidade do LinePBX',
  'chat.licencas': 'Licenças de atendente', 'chat.canais': 'Canais de atendimento', 'chat.cheio': 'Mensalidade do LineChat (cheia)', 'chat.valor': 'Mensalidade do LineChat',
  'ativ.cheio': 'Ativação (cheia)', 'ativ.final': 'Ativação com desconto', 'ativ.parcelas': 'Parcelas da ativação', 'ativ.isento': 'Ativação isenta',
  'vn.canais': 'Canais simultâneos', 'vn.ddr': 'DDRs', 'vn.cheio': 'Mensalidade do SIP Trunk (cheia)', 'vn.valor': 'Mensalidade do SIP Trunk',
  'vn.docs': 'Documentos da VoiceNet', 'vn.numero': 'Nº da proposta VoiceNet', 'vn.operadora': 'Operadora doadora',
  'vn.ativ_cheio': 'Ativação da VoiceNet (cheia)', 'vn.ativ_final': 'Ativação da VoiceNet com desconto', 'vn.parcelas': 'Parcelas da VoiceNet', 'vn.isento': 'Ativação da VoiceNet isenta',
};
const ORDEM = new Map(CAMPOS_DA_FICHA.map((c, i) => [c.campo, i]));

/** O Preencher com IA na ficha aberta: entra só o que veio (o número nunca muda), na ordem da tela. */
export function mesclarPreenchimento(ficha: FichaDaProposta, campos: Record<string, string | boolean>): { ficha: FichaDaProposta; campos: string[]; nomes: string[] } {
  const r = aplicarCamposNaFicha(ficha, campos);
  const ordem = [...r.preenchidos].sort((a, b) => (ORDEM.get(a) ?? 99) - (ORDEM.get(b) ?? 99));
  return { ficha: r.ficha, campos: ordem, nomes: ordem.map((c) => NOME_DO_CAMPO[c] ?? c) };
}
