/**
 * As Propostas do Comercial na PRÉVIA (Patch 2.6, decisão 0072) — o espelho de `apps/api/src/services/propostas.ts`: o quadro
 * (Rascunhos, Geradas, No Comercial), o número que é o nome, a ficha que é o rascunho, as versões e a ligação com a negociação
 * (o PDF no campo de arquivo do card, pelas regras de sempre da prévia dos chamados).
 *
 * O que é diferente aqui: o gerador é Python e roda no servidor, então o "Gerar" da prévia devolve sempre os arquivos de
 * exemplo da Padaria Estrela (`propostas-demo-midia.ts`, feitos pelo gerador de verdade), com o resumo contado pelas contas da
 * ficha (o contrato, as páginas, o total e a ativação, como o script escreveria). Os arquivos carregam só quando as Propostas
 * abrem (não pesam na prévia inteira).
 */
import {
  FichaDaPropostaSchema, LigarPropostaSchema, PropostaGravarSchema, brlDaProposta, chaveDoNumeroDaProposta, colunaDaProposta, diaEmBrasilia, montarProposta,
  nomeDoArquivoDaProposta, paginasDaPropostaIngline, produtosDaFicha, totalMensalDaFicha,
  type ArquivoDaProposta, type EmailDaProposta, type FichaDaProposta, type NegociacaoDaProposta, type NegociacaoParaLigar, type Proposta, type PropostaNaLista,
  type ResumoDoGerador, type VersaoDaProposta, type DadosDaProposta,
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

type ArquivoRow = Omit<ArquivoDaProposta, 'url'> & { conteudo: string };
type VersaoRow = { id: string; n: number; dados: DadosDaProposta; resumo: ResumoDoGerador; gerador: string; arquivos: ArquivoRow[]; criadoPorId: string | null; criadoEm: string };
type PropostaRow = {
  id: string; numero: string; chave: string; clienteId: string | null; negociacaoId: string | null; campoId: string | null; ficha: FichaDaProposta;
  email: (EmailDaProposta & { assinatura: string; ia: boolean }) | null; versoes: VersaoRow[];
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
      coluna: colunaDaProposta({ versoes: r.versoes.length, negociacaoId: r.negociacaoId }),
      totalMensal: ultima?.resumo.total_mensal ?? (soma.total > 0 ? brlDaProposta(soma.total) : null),
      versao: ultima?.n ?? 0, alteradaEm: r.alteradoEm, criadaPor: nomeDe(r.criadoPorId), negociacao: negociacaoVisivel(r.negociacaoId, a),
    };
  }
  function paraTela(r: PropostaRow, a: AtorDemo): Proposta {
    const versoes: VersaoDaProposta[] = [...r.versoes].reverse().map((v) => ({
      id: v.id, n: v.n, em: v.criadoEm, por: nomeDe(v.criadoPorId), resumo: copia(v.resumo), gerador: v.gerador,
      layoutAntigo: !!v.resumo.contrato_layout && v.resumo.contrato_layout !== 'tema da proposta',
      arquivos: v.arquivos.map(({ conteudo, ...f }) => ({ ...f, url: conteudo })),
    }));
    return { ...naLista(r, a), ficha: copia(r.ficha), versoes, email: r.email ? copia(r.email) : null, campoId: r.campoId };
  }
  function linhaOu404(id: string): PropostaRow {
    const r = X.propostas.find((p) => p.id === id && !p.deletedAt);
    if (!r) throw erro(404, 'Proposta não encontrado');
    return r;
  }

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
      id: ctx.id(), numero: ficha.geral.numero.trim(), chave: conferirNumero(ficha.geral.numero, null), clienteId: null, negociacaoId: null, campoId: null,
      ficha, email: null, versoes: [], criadoPorId: quem, alteradoPorId: quem, criadoEm: quando, alteradoEm: quando, deletedAt: null,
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
  function arquivosNaPrevia(f: FichaDaProposta, numero: string): ArquivoRow[] {
    const m = X.midia!;
    const vnNumero = f.vn.numero.trim() || numero;
    return [
      { id: ctx.id(), nome: nomeDoArquivoDaProposta(numero, 'Ingline'), tipo: 'pdf', empresa: 'Ingline', bytes: m.BYTES_DOS_ARQUIVOS_DEMO.ingline, conteudo: m.PROPOSTA_INGLINE_DEMO },
      { id: ctx.id(), nome: nomeDoArquivoDaProposta(numero, 'Ingline', 'docx'), tipo: 'docx', empresa: 'Ingline', bytes: m.BYTES_DOS_ARQUIVOS_DEMO.docx, conteudo: m.CONTRATO_DOCX_DEMO },
      ...(f.prod.vn && f.vn.docs ? [
        { id: ctx.id(), nome: nomeDoArquivoDaProposta(vnNumero, 'VoiceNet'), tipo: 'pdf' as const, empresa: 'VoiceNet' as const, bytes: m.BYTES_DOS_ARQUIVOS_DEMO.voicenet, conteudo: m.PROPOSTA_VOICENET_DEMO },
      ] : []),
    ];
  }
  function levarAoCard(r: PropostaRow, v: VersaoRow, a: AtorDemo): string {
    const anexos = v.arquivos.filter((f) => f.tipo === 'pdf').map((f) => ({ fileName: f.nome, conteudo: f.conteudo }));
    if (!r.negociacaoId || !anexos.length) return 'Nenhum PDF para levar ao card.';
    if (r.campoId) return x().anexarNaNegociacao(a, r.negociacaoId, r.campoId, anexos);
    x().anotarNaNegociacao(a, r.negociacaoId, `Proposta ${r.numero} (v${v.n}), gerada nas Propostas do Comercial.`, anexos);
    return `Anotou a proposta ${r.numero} (v${v.n}) na negociação`;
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
    const estrela = base('PES.002', { cliente: 'Padaria Estrela', razao: 'PADARIA ESTRELA LTDA', cnpj: '00.793.490/0001-20', endereco: 'Rua das Flores, 120, Pituba, Salvador - BA, CEP 41810-000', email_com: 'rosa@padariaestrela.exemplo.com.br' });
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
      pes.campoId = n.campos.find((c) => /propost/i.test(c.nome))?.id ?? null;
      levarAoCard(pes, pes.versoes[0]!, atorCamila);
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
        .map((t): NegociacaoParaLigar => ({ id: t.id, codigo: t.codigo, titulo: t.titulo, empresa: t.empresa, etapa: t.etapa, resultado: t.resultado, painel: t.painel, campos: t.campos }));
    },
    async criar(ficha) {
      await ctx.wait(150); const f = lerFicha({ ficha }); exigirTrabalhar(); await preparar();
      const quando = agora().toISOString();
      const r = criarLinha(f, eu().id, quando);
      ctx.audit('create', 'proposal', `Criou a proposta ${r.numero}`, r.id);
      return paraTela(r, eu());
    },
    async ler(id) { await ctx.wait(100); exigirVer(); await preparar(); return paraTela(linhaOu404(id), eu()); },
    async gravar(id, ficha) {
      await ctx.wait(120); const f = lerFicha({ ficha }); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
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
      const n = x().negociacoesParaAsPropostas(a).find((t) => t.id === dados.data.negociacaoId);
      if (!n) throw bad('Essa negociação não existe ou é de um painel de Vendas que você não vê.');
      if (dados.data.campoId && !n.campos.some((c) => c.id === dados.data.campoId)) throw bad('Esse campo não é um campo de arquivo do card desta negociação.');
      const antes = { negociacaoId: r.negociacaoId, campoId: r.campoId, clienteId: r.clienteId };
      Object.assign(r, { negociacaoId: n.id, campoId: dados.data.campoId, clienteId: n.clienteId ?? r.clienteId, alteradoEm: agora().toISOString(), alteradoPorId: a.id });
      let noCard: string | null = null;
      const ultima = r.versoes[r.versoes.length - 1];
      if (ultima) {
        try { noCard = levarAoCard(r, ultima, a); } catch (e) { Object.assign(r, antes); throw bad(`O PDF não entrou na ${n.codigo}: ${(e as Error).message}`); }
      }
      ctx.audit('link', 'proposal', `Ligou a proposta ${r.numero} à ${n.codigo}${noCard ? `; ${noCard}` : ''}`, id);
      return paraTela(r, a);
    },
    async desligar(id) {
      await ctx.wait(120); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      const n = negociacaoVisivel(r.negociacaoId, eu());
      if (r.negociacaoId) {
        Object.assign(r, { negociacaoId: null, campoId: null, alteradoEm: agora().toISOString(), alteradoPorId: eu().id });
        ctx.audit('unlink', 'proposal', `Desligou a proposta ${r.numero} da ${n?.codigo ?? 'negociação'} (o PDF continua no card)`, id);
      }
      return paraTela(r, eu());
    },
    async apagar(id) {
      await ctx.wait(120); exigirTrabalhar(); await preparar();
      const r = linhaOu404(id);
      r.deletedAt = agora().toISOString();
      ctx.audit('delete', 'proposal', `Mandou a proposta ${r.numero} para a lixeira`, id);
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
