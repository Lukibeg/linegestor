/**
 * As Propostas do Comercial na PRÉVIA (Patch 2.6, decisão 0072) — o espelho de `apps/api/src/services/propostas.ts`: o quadro
 * (Rascunhos, Geradas, No Comercial), o número que é o nome, a ficha que é o rascunho, as versões, a ligação com a negociação
 * (a parte Propostas do card, 2.6.1, e a anotação no histórico) e a proposta feita fora, anexada.
 *
 * O que é diferente aqui: o gerador é Python e roda no servidor, então o "Gerar" da prévia devolve sempre os arquivos de
 * exemplo da Padaria Estrela (`propostas-demo-midia.ts`, feitos pelo gerador de verdade), com o resumo contado pelas contas da
 * ficha (o contrato, as páginas, o total e a ativação, como o script escreveria). Os arquivos carregam só quando as Propostas
 * abrem (não pesam na prévia inteira).
 */
import {
  AnexarPropostaSchema, FichaDaPropostaSchema, LigarPropostaSchema, MAX_BYTES_DO_ANEXO_DA_PROPOSTA, NovaVersaoAnexadaSchema, PropostaGravarSchema, SubstituirArquivoSchema, brlDaProposta,
  chaveDoNumeroDaProposta, clientesParaEscolher, colunaDaProposta, dadosDoCadastro, dadosDoClienteDaFicha, diaEmBrasilia, juntarDadosDoCliente, montarProposta, paraBusca,
  tipoDoArquivoAnexado, type FonteDoCliente, type OrigemDaProposta, type PropostaDoCard,
  PedidoNaConversaSchema, aplicarCamposNaFicha, cnpjDaPropostaLimpo, limparHtmlDoEmail, problemaDaImagemDoPedido, tipoDoRecibo, type PedidoDaConversa, type ResultadoDoPreenchimento,
  nomeDoArquivoDaProposta, nomeDoSubstituto, paginasDaPropostaIngline, produtosDaFicha, totalMensalDaFicha, trocarValores, voltarValores,
  type ArquivoDaProposta, type EmailDaProposta, type FichaDaProposta, type NegociacaoDaProposta, type NegociacaoParaLigar, type Proposta, type PropostaNaLista,
  type ResumoDoGerador, type ValoresDeAntes, type VersaoDaProposta, type DadosDaProposta,
} from '@gestor/shared';
import type { Api } from './index.js';
import { ApiError, type TrashItem } from './types.js';
import { acessoDoCalendarioDemo, type AtorDemo, type EstadoDaPrevia } from './demo-atendimento.js';
import { EMAIL_DA_PESSOA } from './demo-atendimento-exemplos.js';

export type ContextoPropostasDemo = {
  S: EstadoDaPrevia;
  id: () => string;
  wait: (ms?: number) => Promise<unknown>;
  audit: (action: string, entityType: string, summary: string, entityId?: string | null) => void;
  requirePerm: (perm: string) => void;
  agora?: () => Date;
};

type ArquivoRow = Omit<ArquivoDaProposta, 'url' | 'troca'> & {
  conteudo: string;
  /** o arquivo da pessoa no lugar do original (2.6.5) */
  troca?: { porId: string; em: string; enviado: string; original: ArquivoRow; valores: ValoresDeAntes };
};
type VersaoRow = { id: string; n: number; dados: DadosDaProposta; resumo: ResumoDoGerador; gerador: string; arquivos: ArquivoRow[]; criadoPorId: string | null; criadoEm: string };
/** um pedido da conversa com a IA (2.6.1): na prévia, a IA não roda; o resultado é o exemplo */
type PedidoRow = Omit<PedidoDaConversa, 'arquivos' | 'por' | 'versao'> & { arquivos: ArquivoRow[]; criadoPorId: string | null; versaoId: string | null };
type PropostaRow = {
  id: string; numero: string; chave: string; clienteId: string | null; negociacaoId: string | null; origem: OrigemDaProposta; ficha: FichaDaProposta;
  email: (EmailDaProposta & { assinatura: string; ia: boolean }) | null; versoes: VersaoRow[]; pedidos: PedidoRow[];
  criadoPorId: string | null; alteradoPorId: string | null; criadoEm: string; alteradoEm: string; deletedAt: string | null;
};
type Midia = typeof import('./propostas-demo-midia.js');

export type PropostasDemo = Api['propostas'] & {
  lixeira: () => TrashItem[];
  restaurarDaLixeira: (id: string) => { ok: boolean };
};

const erro = (status: number, mensagem: string) => new ApiError(status, mensagem, null as never);
const bad = (m: string) => erro(400, m);
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const GERADOR_DA_PREVIA = 'prévia (o PDF é o de exemplo)';
const GERADOR_DA_ANEXADA = 'anexada (feita fora)';
/** as conversas da prévia em andamento (os testes esperam) */
const conversas = new Set<Promise<void>>();
export async function esperarConversasDemo() { while (conversas.size) await Promise.allSettled([...conversas]); }
const PASSOS_DA_PREVIA = ['Lendo a proposta e o gerador', 'Mudando gerador/gerar_proposta.py', 'Gerando a proposta', 'Conferindo as páginas'];
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** o arquivo que chegou em base64 (com ou sem o "data:…"): o tamanho e os primeiros bytes (o tipo de verdade) */
function lerBase64(conteudo: string) {
  const base64 = conteudo.startsWith('data:') ? conteudo.slice(conteudo.indexOf(',') + 1) : conteudo;
  return {
    base64, bytes: Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0),
    inicio: Uint8Array.from(atob(base64.slice(0, 16)), (c) => c.charCodeAt(0)),
  };
}

export function criarPropostasDemo(ctx: ContextoPropostasDemo): PropostasDemo {
  const { S } = ctx;
  const agora = ctx.agora ?? (() => new Date());
  const X = { semeado: false, midia: null as Midia | null, propostas: [] as PropostaRow[] };
  const x = () => acessoDoCalendarioDemo();
  const eu = (): AtorDemo => x().eu();
  const pessoa = (email: string) => S.users.find((u) => u.email === email)?.id ?? null;
  const nomeDe = (id: string | null) => (id ? S.users.find((u) => u.id === id)?.name ?? null : null);

  async function preparar() {
    x().preparar();
    if (!X.midia) X.midia = await import('./propostas-demo-midia.js');
    if (X.semeado) return;
    X.semeado = true;
    semear();
  }
  function exigirVer() { ctx.requirePerm('sales.read'); }
  function exigirTrabalhar() { ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.work'); }

  // ---------- ler ----------

  function negociacaoVisivel(id: string | null, a: AtorDemo): NegociacaoDaProposta | null {
    if (!id) return null;
    const n = x().negociacoesParaAsPropostas(a).find((t) => t.id === id);
    return n ? { id: n.id, codigo: n.codigo, titulo: n.titulo, empresa: n.empresa, etapa: n.etapa, resultado: n.resultado } : null;
  }
  function naLista(r: PropostaRow, a: AtorDemo): PropostaNaLista {
    const ultima = r.versoes[r.versoes.length - 1];
    const soma = totalMensalDaFicha(montarProposta(r.ficha, diaEmBrasilia(agora())).resumo);
    return {
      id: r.id, numero: r.numero, cliente: r.ficha.geral.cliente.trim() || r.ficha.geral.razao.trim(), produtos: produtosDaFicha(r.ficha.prod),
      coluna: colunaDaProposta({ versoes: r.versoes.length, negociacaoId: r.negociacaoId }), origem: r.origem,
      totalMensal: ultima?.resumo.total_mensal ?? (soma.total > 0 ? brlDaProposta(soma.total) : null),
      versao: ultima?.n ?? 0, alteradaEm: r.alteradoEm, criadaPor: nomeDe(r.criadoPorId), negociacao: negociacaoVisivel(r.negociacaoId, a),
    };
  }
  const arquivoParaTela = ({ conteudo, troca, ...f }: ArquivoRow): ArquivoDaProposta => ({
    ...f, url: conteudo, ...(troca ? { troca: { por: nomeDe(troca.porId), em: troca.em, enviado: troca.enviado } } : {}),
  });
  function paraTela(r: PropostaRow, a: AtorDemo): Proposta {
    const versoes: VersaoDaProposta[] = [...r.versoes].reverse().map((v) => ({
      id: v.id, n: v.n, em: v.criadoEm, por: nomeDe(v.criadoPorId), resumo: copia(v.resumo), gerador: v.gerador,
      layoutAntigo: !!v.resumo.contrato_layout && v.resumo.contrato_layout !== 'tema da proposta',
      arquivos: v.arquivos.map(arquivoParaTela),
    }));
    return { ...naLista(r, a), ficha: copia(r.ficha), versoes, email: r.email ? copia(r.email) : null };
  }
  /** a feita fora não tem ficha, Gerar nem IA */
  function exigirDoGestao(r: PropostaRow) {
    if (r.origem === 'fora') throw bad(`A proposta ${r.numero} foi feita fora do Gestão e anexada: ela não tem ficha, Gerar nem IA. Para mudar, anexe uma versão nova.`);
  }
  function negociacaoParaLigar(id: string, a: AtorDemo) {
    const n = x().negociacoesParaAsPropostas(a).find((t) => t.id === id);
    if (!n) throw bad('Essa negociação não existe ou é de um painel de Vendas que você não vê.');
    return n;
  }
  /** os arquivos anexados: só PDF ou Word (.docx), até 20 MB (o mesmo que o servidor confere) */
  function conferirAnexos(arquivos: Array<{ nome: string; conteudo: string }>): ArquivoRow[] {
    return arquivos.map((f) => {
      const nome = f.nome.replace(/[\\/]+/g, '-').trim().slice(0, 200);
      const { base64, bytes, inicio } = lerBase64(f.conteudo);
      if (bytes > MAX_BYTES_DO_ANEXO_DA_PROPOSTA) throw bad(`"${nome}" passa de 20 MB.`);
      const tipo = tipoDoArquivoAnexado(nome, inicio);
      if (!tipo) throw bad(`"${nome}" não é PDF nem Word (.docx). Anexe a proposta em PDF ou em Word.`);
      const mime = tipo === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      return { id: ctx.id(), nome, tipo, empresa: 'Ingline' as const, bytes, conteudo: f.conteudo.startsWith('data:') ? f.conteudo : `data:${mime};base64,${base64}` };
    });
  }
  const umOuMais = (n: number) => (n === 1 ? '1 arquivo' : `${n} arquivos`);
  // a conversa com a IA (2.6.1)
  const ajustesDe = (r: PropostaRow) => (r.pedidos.some((p) => p.situacao === 'aplicado' || p.situacao === 'pronto') ? ['gerar_proposta.py'] : []);
  function conversaDe(r: PropostaRow) {
    return {
      ia: { ativa: true, modelo: 'prévia (a IA não roda aqui)', provedor: 'Prévia' },
      pedidos: r.pedidos.map(({ arquivos, criadoPorId, versaoId, ...p }): PedidoDaConversa => ({
        ...copia(p), arquivos: arquivos.map(arquivoParaTela), por: nomeDe(criadoPorId),
        versao: versaoId ? r.versoes.find((v) => v.id === versaoId)?.n ?? null : null,
      })),
    };
  }
  function linhaOu404(id: string): PropostaRow {
    const r = X.propostas.find((p) => p.id === id && !p.deletedAt);
    if (!r) throw erro(404, 'Proposta não encontrado');
    return r;
  }

  // ---------- os dados do cliente na Nova proposta (2.6.5, decisão 0079) ----------

  /** as propostas com ficha, da mexida por último para a mais antiga */
  const propostasComoFontes = () => X.propostas.filter((p) => !p.deletedAt && p.origem === 'gestao').sort((p, q) => q.alteradoEm.localeCompare(p.alteradoEm))
    .map((p) => ({ numero: p.numero, negociacaoId: p.negociacaoId, clienteId: p.clienteId, dados: dadosDoClienteDaFicha(p.ficha.geral) }));
  /** o cadastro, com o endereço da matriz e os contatos ativos */
  const cadastroComoFontes = (quais: (c: EstadoDaPrevia['clients'][number]) => boolean): FonteDoCliente[] => S.clients.filter((c) => !c.deletedAt && quais(c))
    .sort((a, b) => a.tradeName.localeCompare(b.tradeName, 'pt-BR')).map((c) => ({
      numero: null, cadastro: true,
      dados: dadosDoCadastro({
        nome: c.tradeName, razao: c.legalName ?? '', cnpj: c.cnpj ?? '', endereco: S.units.find((u) => u.clientId === c.id && u.isMain && !u.deletedAt)?.address ?? null,
        contatos: S.contatos.filter((x) => x.clientId === c.id && x.ativo),
      }),
    }));

  // ---------- criar e gravar ----------

  function conferirNumero(numero: string, menos: string | null): string {
    const chave = chaveDoNumeroDaProposta(numero);
    if (!chave) throw bad('Escreva o número da proposta (como PDS.004): ele é o nome dela.');
    const ja = X.propostas.find((p) => !p.deletedAt && p.chave === chave && p.id !== menos);
    if (ja) {
      const quem = ja.ficha.geral.cliente.trim() || ja.ficha.geral.razao.trim();
      throw erro(409, `Já existe a proposta ${ja.numero}${quem ? ` (${quem})` : ''}. Abra ela para gerar uma versão nova, ou use outro número.`);
    }
    return chave;
  }
  function lerFicha(v: unknown): FichaDaProposta {
    const r = PropostaGravarSchema.safeParse(v);
    if (!r.success) throw bad('Dados inválidos');
    return r.data.ficha;
  }
  function criarLinha(ficha: FichaDaProposta, quem: string | null, quando: string): PropostaRow {
    const r: PropostaRow = {
      id: ctx.id(), numero: ficha.geral.numero.trim(), chave: conferirNumero(ficha.geral.numero, null), clienteId: null, negociacaoId: null, origem: 'gestao',
      ficha, email: null, versoes: [], pedidos: [], criadoPorId: quem, alteradoPorId: quem, criadoEm: quando, alteradoEm: quando, deletedAt: null,
    };
    X.propostas.push(r);
    return r;
  }

  // ---------- gerar (os arquivos de exemplo, com o resumo que o script escreveria) ----------

  function resumoNaPrevia(f: FichaDaProposta): ResumoDoGerador {
    const m = montarProposta(f, diaEmBrasilia(agora()));
    const P = f.prod, R = m.resumo;
    const vnDocs = P.vn && f.vn.docs && R.vn;
    return {
      modelo_contrato: P.pbx && P.chat ? 'contrato_linepbx_linechat.docx' : P.pbx ? 'contrato_linepbx.docx' : 'contrato_linechat.docx',
      paginas_proposta: paginasDaPropostaIngline(P, R), paginas_contrato: P.pbx && P.chat ? 15 : P.pbx ? 9 : 7,
      contrato_layout: 'tema da proposta', contrato_palavras_conferidas: P.pbx && P.chat ? 6869 : 3900,
      total_mensal: brlDaProposta(totalMensalDaFicha(R).total), ativacao: R.ativ ? (R.ativ.isento ? 'ISENTO' : brlDaProposta(R.ativ.final)) : '—',
      ...(vnDocs ? { voicenet: { total_mensal: brlDaProposta(R.vn!.mens), ativacao: R.vn!.isento ? 'ISENTO' : brlDaProposta(R.vn!.ativFinal ?? 0) } } : {}),
    };
  }
  /** um arquivo só (2.6.5): o PDF com a proposta e o contrato e, com os documentos próprios da VoiceNet, o dela */
  function arquivosNaPrevia(f: FichaDaProposta, numero: string): ArquivoRow[] {
    const m = X.midia!;
    const vnNumero = f.vn.numero.trim() || numero;
    return [
      { id: ctx.id(), nome: nomeDoArquivoDaProposta(numero, 'Ingline'), tipo: 'pdf', empresa: 'Ingline', bytes: m.BYTES_DOS_ARQUIVOS_DEMO.ingline, conteudo: m.PROPOSTA_INGLINE_DEMO },
      ...(f.prod.vn && f.vn.docs ? [
        { id: ctx.id(), nome: nomeDoArquivoDaProposta(vnNumero, 'VoiceNet'), tipo: 'pdf' as const, empresa: 'VoiceNet' as const, bytes: m.BYTES_DOS_ARQUIVOS_DEMO.voicenet, conteudo: m.PROPOSTA_VOICENET_DEMO },
      ] : []),
    ];
  }
  /** a versão no card (2.6.1): os arquivos ficam na parte Propostas; o histórico ganha só a anotação (sem o PDF) */
  function levarAoCard(r: PropostaRow, v: VersaoRow, a: AtorDemo): null {
    if (!r.negociacaoId) return null;
    const como = r.origem === 'fora' ? 'feita fora do Gestão e anexada. Os arquivos estão' : 'gerada nas Propostas do Comercial. O PDF está';
    x().anotarNaNegociacao(a, r.negociacaoId, `Proposta ${r.numero} (v${v.n}), ${como} na parte Propostas deste card.`);
    return null;
  }
  /** o arquivo de uma versão (2.6.5: para trocar), ou 404 */
  function arquivoOu404(id: string, versaoId: string, arquivoId: string) {
    const r = linhaOu404(id);
    const v = r.versoes.find((y) => y.id === versaoId);
    const i = v ? v.arquivos.findIndex((y) => y.id === arquivoId) : -1;
    if (!v || i < 0) throw erro(404, 'Arquivo não encontrado');
    return { r, v, i };
  }
  function anotarTroca(r: PropostaRow, v: VersaoRow, a: AtorDemo, oQue: string) {
    if (r.negociacaoId) x().anotarNaNegociacao(a, r.negociacaoId, `Proposta ${r.numero} (v${v.n}): ${oQue}. Está na parte Propostas deste card.`);
  }
  function gerarLinha(r: PropostaRow, a: AtorDemo, quando: string): VersaoRow {
    const m = montarProposta(r.ficha, diaEmBrasilia(agora()));
    if (m.faltas.length) throw bad(`Falta preencher: ${m.faltas.join('; ')}.`);
    const v: VersaoRow = {
      id: ctx.id(), n: (r.versoes[r.versoes.length - 1]?.n ?? 0) + 1, dados: m.dados, resumo: resumoNaPrevia(r.ficha), gerador: GERADOR_DA_PREVIA,
      arquivos: arquivosNaPrevia(r.ficha, r.numero), criadoPorId: a.id, criadoEm: quando,
    };
    r.versoes.push(v);
    r.alteradoEm = quando; r.alteradoPorId = a.id;
    return v;
  }

  // ---------- os exemplos ----------

  function semear() {
    const camila = pessoa(EMAIL_DA_PESSOA.camila);
    const atorCamila = (camila ? x().atorDaPessoa(camila) : eu()) as AtorDemo;
    const dias = (n: number) => new Date(agora().getTime() - n * 86_400_000).toISOString();
    const base = (numero: string, geral: Partial<FichaDaProposta['geral']>) => {
      const f = FichaDaPropostaSchema.parse({});
      Object.assign(f.geral, { numero, data: diaEmBrasilia(agora()), ...geral });
      return f;
    };
    // a Padaria Estrela: a proposta revisada, ligada à negociação (o PDF no campo Proposta do card)
    const estrela = base('PES.002', { cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua das Flores, 120, Pituba, Salvador - BA, CEP 41810-000', email_com: 'rosa@padariaestrela.exemplo.com.br', email_fin: 'contas@padariaestrela.exemplo.com.br' });
    Object.assign(estrela.prod, { pbx: true, vn: true });
    Object.assign(estrela.pbx, { ramais: '40', agentes: '0', eq_tel: '32', eq_head: '8', cheio: '980,00' });
    Object.assign(estrela.vn, { canais: '10', ddr: '40', cheio: '270,00', docs: true, numero: 'BA-PES.002', operadora: 'Vivo', ativ_cheio: '600,00', isento: true });
    Object.assign(estrela.ativ, { cheio: '1.900,00', final: '1.710,00', parcelas: '2' });
    Object.assign(estrela.email, { contato: 'Rosa', saudacao: 'boa tarde' });
    const pes = criarLinha(estrela, camila, dias(3));
    gerarLinha(pes, atorCamila, dias(3));
    const n = x().negociacoesParaAsPropostas(atorCamila).find((t) => t.titulo === 'PABX em nuvem — 40 ramais' && t.empresa === 'Padaria Estrela');
    if (n) {
      pes.negociacaoId = n.id; pes.clienteId = n.clienteId;
      levarAoCard(pes, pes.versoes[0]!, atorCamila);
    }
    // a Clínica Vida: a proposta feita fora (no Word), anexada no card (2.6.1)
    const vida = x().negociacoesParaAsPropostas(atorCamila).find((t) => t.titulo === 'LineChat — 5 atendentes' && t.empresa === 'Clínica Vida');
    if (vida) {
      const f = FichaDaPropostaSchema.parse({});
      Object.assign(f.geral, { numero: 'CLV.001', cliente: 'Clínica Vida', data: diaEmBrasilia(agora()) });
      const clv = criarLinha(f, camila, dias(2));
      Object.assign(clv, { origem: 'fora', negociacaoId: vida.id, clienteId: vida.clienteId });
      const v: VersaoRow = {
        id: ctx.id(), n: 1, dados: {} as DadosDaProposta, resumo: { total_mensal: 'R$ 490,00' }, gerador: GERADOR_DA_ANEXADA, criadoPorId: camila, criadoEm: dias(2),
        arquivos: [{ id: ctx.id(), nome: 'Proposta LineChat - Clinica Vida.pdf', tipo: 'pdf', empresa: 'Ingline', bytes: X.midia!.BYTES_DOS_ARQUIVOS_DEMO.ingline, conteudo: X.midia!.PROPOSTA_INGLINE_DEMO }],
      };
      clv.versoes.push(v);
      levarAoCard(clv, v, atorCamila);
    }
    // a Clínica Aurora: o LineChat, gerada e em espera
    const aurora = base('CLA.003', { cliente: 'Clínica Aurora', razao: 'CLÍNICA AURORA SERVIÇOS MÉDICOS LTDA', cnpj: '12.ABC.345/01DE-35', endereco: 'Av. Tancredo Neves, 1632, Caminho das Árvores, Salvador - BA, CEP 41820-020', email_com: 'contato@clinicaaurora.com.br', email_fin: 'financeiro@clinicaaurora.com.br' });
    aurora.prod.chat = true;
    Object.assign(aurora.chat, { licencas: '6', canais: '2', cheio: '690,00', valor: '620,00' });
    Object.assign(aurora.ativ, { cheio: '1.500,00', isento: true });
    const cla = criarLinha(aurora, camila, dias(1));
    gerarLinha(cla, atorCamila, dias(1));
    // a Ótica Visão Clara: o rascunho, sem a ativação ainda
    const otica = base('OVC.001', { cliente: 'Ótica Visão Clara', razao: 'ÓTICA VISÃO CLARA LTDA' });
    Object.assign(otica.prod, { pbx: true, vn: true });
    Object.assign(otica.pbx, { ramais: '15', cheio: '610' });
    Object.assign(otica.vn, { canais: '4', cheio: '160' });
    criarLinha(otica, camila, dias(0));
  }

  // ---------- a API ----------

  return {
    async listar() { await ctx.wait(120); exigirVer(); await preparar(); const a = eu(); return X.propostas.filter((p) => !p.deletedAt).sort((p, q) => q.alteradoEm.localeCompare(p.alteradoEm)).map((p) => naLista(p, a)); },
    async negociacoes(busca = '') {
      await ctx.wait(100); exigirVer(); await preparar();
      const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const q = chave(busca.trim());
      return x().negociacoesParaAsPropostas(eu())
        .filter((t) => !q || chave(`${t.codigo} ${t.titulo} ${t.empresa ?? ''}`).includes(q))
        .sort((p, q2) => Number(!!p.resultado) - Number(!!q2.resultado) || q2.atualizadoEm.localeCompare(p.atualizadoEm))
        .slice(0, 40)
        .map((t): NegociacaoParaLigar => ({ id: t.id, codigo: t.codigo, titulo: t.titulo, empresa: t.empresa, etapa: t.etapa, resultado: t.resultado, painel: t.painel }));
    },
    async clienteDaNegociacao(negociacaoId) {
      await ctx.wait(90); exigirVer(); await preparar();
      const n = x().negociacoesParaAsPropostas(eu()).find((t) => t.id === negociacaoId);
      if (!n) throw erro(404, 'Negociação não encontrado');
      const propostas = propostasComoFontes();
      const doMesmo = (p: (typeof propostas)[number]) => (p.clienteId && n.clienteId ? p.clienteId === n.clienteId : !!n.empresa && paraBusca(p.dados.cliente) === paraBusca(n.empresa));
      return juntarDadosDoCliente([
        ...propostas.filter((p) => p.negociacaoId === n.id), ...propostas.filter((p) => p.negociacaoId !== n.id && doMesmo(p)),
        ...(n.clienteId ? cadastroComoFontes((c) => c.id === n.clienteId) : []),
        { numero: null, dados: { cliente: n.empresa ?? '', razao: '', cnpj: '', endereco: '', email_com: '', email_fin: '' } },
      ])!;
    },
    async clientes(busca) {
      await ctx.wait(120); exigirVer(); await preparar();
      if (busca.trim().length < 2) return [];
      return clientesParaEscolher([...propostasComoFontes(), ...cadastroComoFontes((c) => !c.archived && !c.isInternal)], busca);
    },
    async criar(ficha, negociacaoId = null) {
      await ctx.wait(150); const f = lerFicha({ ficha }); exigirTrabalhar(); await preparar();
      const quando = agora().toISOString();
      conferirNumero(f.geral.numero, null);
      // a Nova proposta do card (2.6.1) já nasce ligada a ele
      const n = negociacaoId ? negociacaoParaLigar(negociacaoId, eu()) : null;
      const r = criarLinha(f, eu().id, quando);
      if (n) Object.assign(r, { negociacaoId: n.id, clienteId: n.clienteId });
      ctx.audit('create', 'proposal', `Criou a proposta ${r.numero}${n ? `, ligada à ${n.codigo}` : ''}`, r.id);
      return paraTela(r, eu());
    },
    async daNegociacao(negociacaoId) {
      await ctx.wait(90); exigirVer(); await preparar();
      const a = eu();
      if (!negociacaoVisivel(negociacaoId, a)) throw erro(404, 'Negociação não encontrado');
      return X.propostas.filter((p) => !p.deletedAt && p.negociacaoId === negociacaoId).sort((p, q) => q.alteradoEm.localeCompare(p.alteradoEm))
        .map((p): PropostaDoCard => {
          const ultima = p.versoes[p.versoes.length - 1];
          return { ...naLista(p, a), arquivos: ultima ? ultima.arquivos.map(arquivoParaTela) : [] };
        });
    },
    async anexar(d) {
      await ctx.wait(700);
      const dados = AnexarPropostaSchema.safeParse(d);
      if (!dados.success) throw bad(dados.error.issues[0]?.message ?? 'Dados inválidos');
      exigirTrabalhar(); await preparar();
      const a = eu();
      const chave = conferirNumero(dados.data.numero, null);
      const n = dados.data.negociacaoId ? negociacaoParaLigar(dados.data.negociacaoId, a) : null;
      const arquivos = conferirAnexos(dados.data.arquivos);
      const quando = agora().toISOString();
      const f = FichaDaPropostaSchema.parse({});
      Object.assign(f.geral, { numero: dados.data.numero, cliente: dados.data.cliente || n?.empresa || '', data: diaEmBrasilia(agora()) });
      const r = criarLinha(f, a.id, quando);
      Object.assign(r, { chave, origem: 'fora', negociacaoId: n?.id ?? null, clienteId: n?.clienteId ?? null });
      const v: VersaoRow = { id: ctx.id(), n: 1, dados: {} as DadosDaProposta, resumo: dados.data.totalMensal ? { total_mensal: dados.data.totalMensal } : {}, gerador: GERADOR_DA_ANEXADA, arquivos, criadoPorId: a.id, criadoEm: quando };
      r.versoes.push(v);
      if (n) levarAoCard(r, v, a);
      ctx.audit('attach', 'proposal', `Anexou a proposta ${r.numero} (feita fora; ${umOuMais(arquivos.length)})${n ? `, na ${n.codigo}` : ''}`, r.id);
      return paraTela(r, a);
    },
    async anexarVersao(id, d) {
      await ctx.wait(600);
      const dados = NovaVersaoAnexadaSchema.safeParse(d);
      if (!dados.success) throw bad(dados.error.issues[0]?.message ?? 'Dados inválidos');
      exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      if (r.origem !== 'fora') throw bad(`A proposta ${r.numero} foi gerada no Gestão: a versão nova sai do Gerar. Para pôr um arquivo seu, use o Substituir, na versão.`);
      const a = eu();
      const arquivos = conferirAnexos(dados.data.arquivos);
      const quando = agora().toISOString();
      const v: VersaoRow = {
        id: ctx.id(), n: (r.versoes[r.versoes.length - 1]?.n ?? 0) + 1, dados: {} as DadosDaProposta, resumo: dados.data.totalMensal ? { total_mensal: dados.data.totalMensal } : {},
        gerador: GERADOR_DA_ANEXADA, arquivos, criadoPorId: a.id, criadoEm: quando,
      };
      r.versoes.push(v);
      Object.assign(r, { alteradoEm: quando, alteradoPorId: a.id });
      if (r.negociacaoId) levarAoCard(r, v, a);
      ctx.audit('attach', 'proposal', `Anexou a v${v.n} da proposta ${r.numero} (feita fora; ${umOuMais(arquivos.length)})`, id);
      return paraTela(r, a);
    },
    // ---------- o arquivo da pessoa no lugar do de uma versão (2.6.5, decisão 0080) ----------
    async substituirArquivo(id, versaoId, arquivoId, d) {
      await ctx.wait(500); exigirTrabalhar(); await preparar();
      const dados = SubstituirArquivoSchema.parse(d);
      const { r, v, i } = arquivoOu404(id, versaoId, arquivoId);
      const [chegou] = conferirAnexos([dados.arquivo]) as [ArquivoRow];
      const { troca, ...antes } = v.arquivos[i]!;
      const a = eu();
      const quando = agora().toISOString();
      const t = trocarValores(v.resumo, dados, troca?.valores);
      v.arquivos[i] = {
        ...chegou, nome: nomeDoSubstituto(r.origem, antes.nome, chegou.nome, chegou.tipo), empresa: antes.empresa,
        troca: { porId: a.id, em: quando, enviado: chegou.nome, original: troca?.original ?? antes, valores: t.valores },
      };
      v.resumo = t.resumo;
      Object.assign(r, { alteradoEm: quando, alteradoPorId: a.id });
      anotarTroca(r, v, a, troca ? 'o arquivo trocado mudou de novo' : `o ${antes.tipo === 'pdf' ? 'PDF' : 'Word'} foi trocado por um feito fora do Gestão`);
      ctx.audit('replace_file', 'proposal', `Substituiu o arquivo da v${v.n} da proposta ${r.numero} (${antes.nome}) por "${chegou.nome}"`, id);
      return paraTela(r, a);
    },
    async voltarAoOriginal(id, versaoId, arquivoId) {
      await ctx.wait(200); exigirTrabalhar(); await preparar();
      const { r, v, i } = arquivoOu404(id, versaoId, arquivoId);
      const { troca } = v.arquivos[i]!;
      if (!troca) throw bad('Este arquivo já é o original da versão.');
      const a = eu();
      v.arquivos[i] = troca.original;
      v.resumo = voltarValores(v.resumo, troca.valores);
      Object.assign(r, { alteradoEm: agora().toISOString(), alteradoPorId: a.id });
      anotarTroca(r, v, a, `voltou o ${troca.original.tipo === 'pdf' ? 'PDF' : 'Word'} original`);
      ctx.audit('restore_file', 'proposal', `Voltou ao arquivo original da v${v.n} da proposta ${r.numero} (${troca.original.nome})`, id);
      return paraTela(r, a);
    },
    async ler(id) { await ctx.wait(100); exigirVer(); await preparar(); return paraTela(linhaOu404(id), eu()); },
    async gravar(id, ficha) {
      await ctx.wait(120); const f = lerFicha({ ficha }); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      exigirDoGestao(r);
      const antes = r.numero;
      r.chave = conferirNumero(f.geral.numero, id);
      Object.assign(r, { numero: f.geral.numero.trim(), ficha: f, alteradoEm: agora().toISOString(), alteradoPorId: eu().id });
      ctx.audit('update', 'proposal', antes !== r.numero ? `Mudou o número da proposta ${antes} para ${r.numero}` : `Mudou a ficha da proposta ${r.numero}`, id);
      return paraTela(r, eu());
    },
    async gerar(id) {
      // o gerador de verdade leva de 1 a 4 segundos
      await ctx.wait(1800); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      exigirDoGestao(r);
      const a = eu();
      const v = gerarLinha(r, a, agora().toISOString());
      let noCard: string | null = null;
      if (r.negociacaoId) { try { noCard = levarAoCard(r, v, a); } catch (e) { noCard = `A v${v.n} não entrou no card: ${(e as Error).message}`; } }
      ctx.audit('generate', 'proposal', `Gerou a v${v.n} da proposta ${r.numero} (${v.resumo.total_mensal} por mês; gerador da prévia)${noCard ? `; ${noCard}` : ''}`, id);
      return paraTela(r, a);
    },
    async ligar(id, d) {
      await ctx.wait(250);
      const dados = LigarPropostaSchema.safeParse(d);
      if (!dados.success) throw bad('Dados inválidos');
      exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      const a = eu();
      const n = negociacaoParaLigar(dados.data.negociacaoId, a);
      Object.assign(r, { negociacaoId: n.id, clienteId: n.clienteId ?? r.clienteId, alteradoEm: agora().toISOString(), alteradoPorId: a.id });
      const ultima = r.versoes[r.versoes.length - 1];
      if (ultima) levarAoCard(r, ultima, a);
      ctx.audit('link', 'proposal', `Ligou a proposta ${r.numero} à ${n.codigo}`, id);
      return paraTela(r, a);
    },
    async desligar(id) {
      await ctx.wait(120); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      const n = negociacaoVisivel(r.negociacaoId, eu());
      if (r.negociacaoId) {
        Object.assign(r, { negociacaoId: null, alteradoEm: agora().toISOString(), alteradoPorId: eu().id });
        ctx.audit('unlink', 'proposal', `Desligou a proposta ${r.numero} da ${n?.codigo ?? 'negociação'}`, id);
      }
      return paraTela(r, eu());
    },
    async apagar(id) {
      await ctx.wait(120); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      r.deletedAt = agora().toISOString();
      ctx.audit('delete', 'proposal', `Mandou a proposta ${r.numero} para a lixeira`, id);
    },
    // ---------- a IA (2.6.1): na prévia ela não roda; o resultado é o exemplo, e a resposta diz ----------
    async conversa(id) { await ctx.wait(80); exigirVer(); await preparar(); return conversaDe(linhaOu404(id)); },
    async pedirIa(id, pedido) {
      await ctx.wait(150); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      exigirDoGestao(r);
      const lido = PedidoNaConversaSchema.safeParse(pedido);
      if (!lido.success) throw bad(lido.error.issues[0]!.message);
      const t = lido.data.texto;
      const imagens = lido.data.imagens.map(({ nome, conteudo }) => {
        const { base64, bytes, inicio } = lerBase64(conteudo);
        const problema = problemaDaImagemDoPedido({ nome, bytes, inicio });
        if (problema) throw bad(problema);
        return { id: ctx.id(), nome, bytes, url: `data:${tipoDoRecibo(inicio)};base64,${base64}` };
      });
      if (r.pedidos.some((p) => p.situacao === 'trabalhando')) throw erro(409, 'A IA ainda está trabalhando no pedido anterior desta proposta. Espere ela terminar.');
      const a = eu();
      const p: PedidoRow = {
        id: ctx.id(), n: r.pedidos.length + 1, texto: t, imagens, situacao: 'trabalhando', resposta: null, passos: [], arquivos: [], ajustes: ajustesDe(r), mudouFicha: false,
        resumo: null, erro: null, criadoPorId: a.id, versaoId: null, em: agora().toISOString(), fim: null,
      };
      r.pedidos.push(p);
      const comImagens = imagens.length ? `, com ${imagens.length} ${imagens.length === 1 ? 'imagem' : 'imagens'}` : '';
      ctx.audit('ai_request', 'proposal', `Pediu à IA na proposta ${r.numero}${comImagens}: ${t.slice(0, 160)}`, id);
      const pergunta = /\?\s*$/.test(t);
      const job = (async () => {
        for (const passo of pergunta ? PASSOS_DA_PREVIA.slice(0, 1) : PASSOS_DA_PREVIA) {
          await ctx.wait(450);
          if (p.situacao === 'parado') return;
          p.passos = [...p.passos, passo];
        }
        await ctx.wait(400);
        if (p.situacao === 'parado') return;
        p.fim = agora().toISOString();
        if (pergunta) {
          p.situacao = 'respondido';
          p.resposta = 'Na prévia, a IA não roda de verdade. No servidor, ela lê a proposta e o gerador e responde aqui, sem mudar nada.';
          return;
        }
        p.situacao = 'pronto';
        p.ajustes = ['gerar_proposta.py'];
        p.arquivos = arquivosNaPrevia(r.ficha, r.numero);
        p.resumo = { total_mensal: resumoNaPrevia(r.ficha).total_mensal, ativacao: resumoNaPrevia(r.ficha).ativacao };
        p.resposta = `Na prévia, a IA não roda de verdade: este é um exemplo do resultado. No servidor, ela ${imagens.length ? `vê ${imagens.length === 1 ? 'a imagem' : 'as imagens'}, ` : ''}faz o que você pediu ("${t.slice(0, 120)}"), gera a proposta e confere as páginas antes de devolver.`;
        for (const o of r.pedidos) if (o !== p && o.situacao === 'pronto') o.situacao = 'substituido';
      })();
      conversas.add(job);
      void job.finally(() => conversas.delete(job));
      return conversaDe(r);
    },
    async pararIa(id, pedidoId) {
      await ctx.wait(80); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      const p = r.pedidos.find((x) => x.id === pedidoId);
      if (!p) throw erro(404, 'Pedido não encontrado');
      if (p.situacao !== 'trabalhando') throw bad('Esse pedido já terminou.');
      Object.assign(p, { situacao: 'parado', fim: agora().toISOString() });
      ctx.audit('ai_stop', 'proposal', `Parou o pedido ${p.n} da IA na proposta ${r.numero}`, id);
      return conversaDe(r);
    },
    async aplicarIa(id, pedidoId) {
      await ctx.wait(250); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      const p = r.pedidos.find((x) => x.id === pedidoId);
      if (!p) throw erro(404, 'Pedido não encontrado');
      if (p.situacao !== 'pronto') throw bad(p.situacao === 'respondido' ? 'Esse pedido foi só uma resposta: não tem o que aplicar.' : p.situacao === 'aplicado' ? 'Esse pedido já foi aplicado.' : 'Só o último resultado pronto da conversa se aplica.');
      const a = eu();
      const quando = agora().toISOString();
      const v: VersaoRow = {
        id: ctx.id(), n: (r.versoes[r.versoes.length - 1]?.n ?? 0) + 1, dados: montarProposta(r.ficha, diaEmBrasilia(agora())).dados, resumo: resumoNaPrevia(r.ficha),
        gerador: `ajustado pela IA (pedido ${p.n})`, arquivos: p.arquivos.map((x) => ({ ...x, id: ctx.id() })), criadoPorId: a.id, criadoEm: quando,
      };
      r.versoes.push(v);
      Object.assign(r, { alteradoEm: quando, alteradoPorId: a.id });
      Object.assign(p, { situacao: 'aplicado', versaoId: v.id });
      let noCard: string | null = null;
      if (r.negociacaoId) { try { noCard = levarAoCard(r, v, a); } catch (e) { noCard = `A v${v.n} não entrou no card: ${(e as Error).message}`; } }
      ctx.audit('ai_apply', 'proposal', `Aplicou o pedido ${p.n} da IA na proposta ${r.numero} (virou a v${v.n})${noCard ? `; ${noCard}` : ''}`, id);
      return paraTela(r, a);
    },
    async descartarIa(id, pedidoId) {
      await ctx.wait(120); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      const p = r.pedidos.find((x) => x.id === pedidoId);
      if (!p) throw erro(404, 'Pedido não encontrado');
      if (p.situacao !== 'pronto') throw bad('Só dá para descartar um resultado pronto (ainda não aplicado).');
      p.situacao = 'descartado';
      ctx.audit('ai_discard', 'proposal', `Descartou o pedido ${p.n} da IA na proposta ${r.numero}`, id);
      return conversaDe(r);
    },
    async emailIa(d) {
      await ctx.wait(1200); exigirTrabalhar();
      const paragrafo = `<p style="margin:0 0 12px">${esc(d.obs.trim())} <span class="ph">[na prévia, a IA não reescreve: o pedido entra aqui, como exemplo]</span></p>`;
      return { html: limparHtmlDoEmail(d.html + paragrafo) };
    },
    async preencher(texto) {
      await ctx.wait(900); exigirTrabalhar();
      if (texto.trim().length < 10) throw bad('Cole o texto do cliente (o CNPJ, a razão social, o que ele pediu).');
      return preencherNaPrevia(texto);
    },
    lixeira: () => X.propostas.filter((p) => p.deletedAt).map((p) => {
      const quem = p.ficha.geral.cliente.trim() || p.ficha.geral.razao.trim();
      return { type: 'proposal', id: p.id, label: `Proposta ${p.numero}${quem ? ` · ${quem}` : ''}`, deletedAt: p.deletedAt! } as TrashItem;
    }),
    restaurarDaLixeira: (id) => {
      const r = X.propostas.find((p) => p.id === id && p.deletedAt);
      if (!r) throw erro(404, 'Proposta na lixeira não encontrado');
      if (X.propostas.some((p) => !p.deletedAt && p.chave === r.chave)) throw erro(409, `Já existe outra proposta ${r.numero}: mude o número dela antes de restaurar esta.`);
      r.deletedAt = null;
      ctx.audit('restore', 'proposal', `Restaurou a proposta ${r.numero} do Comercial da lixeira`, id);
      return { ok: true };
    },
  };
}

/**
 * O Preencher com IA da prévia: sem IA, umas regras simples (o CNPJ, a razão social em maiúsculas, o e-mail, a linha com o CEP e
 * as quantidades) e o mesmo caminho do servidor para entrar na ficha (`aplicarCamposNaFicha`).
 */
export function preencherNaPrevia(texto: string): ResultadoDoPreenchimento {
  const linhas = texto.split(/\n|\s[-/–]\s/).map((l) => l.trim()).filter(Boolean);
  const achados: Record<string, string | boolean> = {};
  const cnpj = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/.exec(texto)?.[0];
  if (cnpj && cnpjDaPropostaLimpo(cnpj).length === 14) achados['geral.cnpj'] = cnpj;
  const razao = linhas.find((l) => /\b(LTDA|EIRELI|S\/A|S\.A\.|ME|EPP)\b/.test(l) && l === l.toUpperCase());
  if (razao) achados['geral.razao'] = razao;
  const email = /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(texto)?.[0];
  if (email) achados['geral.email_com'] = email;
  const endereco = linhas.find((l) => /\b\d{5}-?\d{3}\b/.test(l) && !/@/.test(l));
  if (endereco) achados['geral.endereco'] = endereco;
  const ramais = /(\d+)\s*ramais/i.exec(texto)?.[1];
  if (ramais) Object.assign(achados, { 'prod.pbx': true, 'pbx.ramais': ramais });
  const licencas = /(\d+)\s*licen[cç]as?(?:\s+de)?\s*(?:linechat|atendente)/i.exec(texto)?.[1];
  if (licencas) Object.assign(achados, { 'prod.chat': true, 'chat.licencas': licencas });
  const canais = /(\d+)\s*canais/i.exec(texto)?.[1];
  if (canais) Object.assign(achados, { 'prod.vn': true, 'vn.canais': canais });
  const a = aplicarCamposNaFicha(FichaDaPropostaSchema.parse({}), achados);
  const campos: Record<string, string | boolean> = {};
  for (const nome of a.preenchidos) {
    const [secao, chave] = nome.split('.') as [keyof FichaDaProposta, string];
    campos[nome] = (a.ficha[secao] as Record<string, string | boolean>)[chave]!;
  }
  return { campos, preenchidos: a.preenchidos, ignorados: a.ignorados };
}
