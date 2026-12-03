/**
 * A PRÉVIA DO SIMULADOR DO COMERCIAL (Patch 2.0.2, decisão 0052): o Simulador sem servidor.
 *
 * Copia o servidor (`apps/api/src/services/simulador.ts` e a rota `routes/simulador.ts`): as mesmas
 * permissões, as mesmas mensagens de erro e as mesmas frases na auditoria. As contas e a validação vêm do
 * `@gestor/shared` (as mesmas do servidor). As negociações, os painéis e quem vê cada um vêm da prévia dos
 * chamados (demo-atendimento.ts): o painel Comercial (COM) é da Camila e do Diego.
 *
 * Os exemplos: a tabela de custos — a da Helena (o LineChat, por faixas: a de fábrica) e a do PABX (os
 * aparelhos sem valor: o Luan preenche em cada simulação, "pq pode alterar esses valores por data") —, os
 * modelos LinePBX em nuvem, LineChat (Helena) e VoiceNet (a simulação nova marca quantos quiser: "uma proposta
 * separada, porém uma negociação única"), e as simulações: a Padaria Estrela com três cenários (comodato em 24
 * meses, os telefones vendidos em 12 meses e 10% de desconto), o Hotel Beira Mar (o LinePBX e o LineChat, cada
 * um com o seu preço; os telefones comprados em 10 vezes; a ativação em 3 vezes), a Clínica Vida no amarelo
 * (sem negociação), as três ganhas do mês (a margem no relatório) e a contraproposta da Escola Mundo Kids no
 * vermelho (a negociação perdida).
 *
 * O LineChat (2.0.3): as simulações com o LineChat mostram o quadro das quatro quantidades nos Custos mensais. A
 * Clínica Vida é o quadro limpo; o Hotel e a Academia são como as de antes de 21/10, com os contatos ativos acima
 * de 5.000 (que aparecem no quadro porque custam algo).
 *
 * A principal da negociação (2.3, como o servidor): cada negociação com simulações tem uma, e a cada salvamento dela
 * o cenário principal vai para o card (`levarDaSimulacao`), sem a linha no histórico. As de exemplo são todas a
 * principal da sua negociação (uma por negociação).
 */
import {
  AJUSTES_DO_SIMULADOR_PADRAO, AjustesDoSimuladorSchema, CUSTOS_DA_HELENA, MODELO_DA_HELENA, SimulacaoGravarSchema, cenarioNovo, cenarioPrincipal, condicoesNoSimulador, linhaDaTabela, mudancasDaSimulacao,
  mudancasDosAjustes, planilhaDaSimulacao, resumoDoCenario, valoresParaANegociacao,
  type AjustesDoSimulador, type CenarioDaSimulacao, type CustoDaTabela, type LinhaDoCenario, type MargemDaNegociacao, type ModeloDeSimulacao, type NegociacaoDaSimulacao,
  type Simulacao, type SimulacaoGravar,
} from '@gestor/shared';
import type { Api } from './index.js';
import { ApiError, type TrashItem } from './types.js';
import { acessoDoCalendarioDemo, fonteDasMargensDemo, fonteDoPrincipalDemo, type AtorDemo, type EstadoDaPrevia } from './demo-atendimento.js';
import { EMAIL_DA_PESSOA, type Pessoa } from './demo-atendimento-exemplos.js';

export type ContextoSimuladorDemo = {
  S: EstadoDaPrevia;
  id: () => string;
  wait: (ms?: number) => Promise<unknown>;
  audit: (action: string, entityType: string, summary: string, entityId?: string | null, extra?: { before?: unknown; after?: unknown }) => void;
  requirePerm: (perm: string) => void;
  /** a hora de agora (os testes podem adiantar o relógio) */
  agora?: () => Date;
};

/** A simulação como o servidor guarda (a tabela `sales_simulations`). */
type SimulacaoRow = {
  id: string; nome: string; negociacaoId: string | null; cenarios: CenarioDaSimulacao[]; principal: string;
  /** a principal da negociação ligada (2.3): a que preenche o card */
  principalDaNegociacao: boolean;
  criadoPorId: string | null; alteradoPorId: string | null; criadoEm: string; alteradoEm: string; deletedAt: string | null;
};

type Esquema<T> = { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } } };

const erro = (status: number, mensagem: string) => new ApiError(status, mensagem, null as never);
const bad = (mensagem: string) => erro(400, mensagem);
/** O pedido conferido como a rota confere (antes da permissão): "Dados inválidos" com a lista de campos. */
function ler<T>(esquema: Esquema<T>, v: unknown): T {
  const r = esquema.safeParse(v);
  if (!r.success) throw new ApiError(400, 'Dados inválidos', r.error.issues.map((i) => ({ field: i.path.join('.') || '(geral)', message: i.message })));
  return r.data;
}
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// =====================================================================
//  OS EXEMPLOS: a tabela de custos e os modelos
// =====================================================================

const sem = { faixas: null, unidade: null } as const;
/** Os custos do PABX e as comissões (a tabela da Helena, o LineChat, vem de fábrica). */
const CUSTOS_DO_PABX: CustoDaTabela[] = [
  { id: 't31p', nome: 'Telefone IP Yealink T31P', tipo: 'aparelho', valor: null, modalidade: 'comodato', ...sem },
  { id: 't43u', nome: 'Telefone IP Yealink T43U', tipo: 'aparelho', valor: null, modalidade: 'comodato', ...sem },
  { id: 'headset', nome: 'Headset USB', tipo: 'aparelho', valor: null, modalidade: 'comodato', ...sem },
  { id: 'nuvem', nome: 'Nuvem do PABX', tipo: 'mensal', valor: 900, modalidade: null, faixas: null, unidade: 'ramal' },
  { id: 'did', nome: 'Número (DID) da operadora', tipo: 'mensal', valor: 1_500, modalidade: null, faixas: null, unidade: 'número' },
  { id: 'canal', nome: 'Canal de voz da operadora', tipo: 'mensal', valor: 2_500, modalidade: null, faixas: null, unidade: 'canal' },
  { id: 'comissao', nome: 'Comissão do vendedor', tipo: 'pct_ativacao', valor: 10, modalidade: null, ...sem },
  { id: 'recorrente', nome: 'Comissão recorrente', tipo: 'pct_mensalidade', valor: 2, modalidade: null, ...sem },
];
const l = (custoId: string, qtd = 1) => ({ custoId, qtd });
const COMISSOES = [l('comissao'), l('recorrente')];
const MODELOS_DE_EXEMPLO: ModeloDeSimulacao[] = [
  { id: 'linepbx', nome: 'LinePBX em nuvem', produto: 'linepbx', linhas: [l('t31p'), l('nuvem'), l('did', 2), l('canal', 2), ...COMISSOES] },
  { ...MODELO_DA_HELENA, linhas: [...MODELO_DA_HELENA.linhas, ...COMISSOES] },
  { id: 'voicenet', nome: 'VoiceNet (os canais de voz)', produto: 'voicenet', linhas: [l('canal', 10), l('did', 4), ...COMISSOES] },
];
export const AJUSTES_DO_SIMULADOR_DEMO: AjustesDoSimulador = { ...AJUSTES_DO_SIMULADOR_PADRAO, custos: [...CUSTOS_DA_HELENA, ...CUSTOS_DO_PABX], modelos: MODELOS_DE_EXEMPLO };

/** O Simulador da prévia, mais a lixeira (a Administração › Lixeira do demo.ts chama estas duas). */
export type SimuladorDemo = Api['simulador'] & { lixeira: () => TrashItem[]; restaurarDaLixeira: (id: string) => { ok: boolean } };

export function criarSimuladorDemo(ctx: ContextoSimuladorDemo): SimuladorDemo {
  const { S } = ctx;
  const agora = ctx.agora ?? (() => new Date());
  const X = { semeado: false, ajustes: copia(AJUSTES_DO_SIMULADOR_DEMO), simulacoes: [] as SimulacaoRow[] };
  const x = () => acessoDoCalendarioDemo();

  function preparar() {
    x().preparar();
    if (X.semeado) return;
    X.semeado = true;
    semear();
  }

  // a margem das ganhas no relatório do Comercial: de cada negociação, a principal (2.3; antes, a mexida por último)
  fonteDasMargensDemo(() => {
    preparar();
    const margens = new Map<string, MargemDaNegociacao>();
    for (const r of [...X.simulacoes].filter((s) => !s.deletedAt && s.negociacaoId)
      .sort((p, q) => Number(q.principalDaNegociacao) - Number(p.principalDaNegociacao) || q.alteradoEm.localeCompare(p.alteradoEm))) {
      if (margens.has(r.negociacaoId!)) continue;
      // com as Condições especiais da negociação (2.4.4), como o servidor
      const k = resumoDoCenario(cenarioPrincipal(r), X.ajustes, condicoesDa(r.negociacaoId!));
      margens.set(r.negociacaoId!, { simulacaoId: r.id, simulacao: r.nome, mensalTotal: k.mensalComDesconto, sobraMensal: k.sobraMensal });
    }
    return { margens, faixas: X.ajustes };
  });
  // a simulação principal da negociação, para o card de faturamento (2.4.11; como `principalDaNegociacao` do servidor)
  fonteDoPrincipalDemo((negociacaoId) => {
    preparar();
    const r = [...X.simulacoes].filter((s) => !s.deletedAt && s.negociacaoId === negociacaoId)
      .sort((p, q) => Number(q.principalDaNegociacao) - Number(p.principalDaNegociacao) || q.alteradoEm.localeCompare(p.alteradoEm))[0];
    return r ? { nome: r.nome, cenario: cenarioPrincipal(r) } : null;
  });
  /** Os produtos do catálogo (ativos, fora da lixeira), com o código. */
  const produtos = () => [...S.products].filter((p) => p.active && !p.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'))
    .map((p) => ({ id: p.id, codigo: p.code, nome: p.name }));

  const pessoa = (p: Pessoa) => S.users.find((u) => u.email === EMAIL_DA_PESSOA[p])?.id ?? null;
  const nomeDe = (id: string | null) => (id ? S.users.find((u) => u.id === id)?.name ?? null : null);
  const podeEditar = (a: AtorDemo) => a.tipo === 'pessoa' && a.permissoes.includes('sales.read') && a.permissoes.includes('tickets.work');
  const podeCuidar = (a: AtorDemo) => a.tipo === 'pessoa' && a.permissoes.includes('sales.read') && a.permissoes.includes('tickets.manage');

  /** As Condições especiais da negociação, como o Simulador conta (2.4.4; como o servidor). */
  function condicoesDa(id: string) {
    const n = x().negociacao(id);
    return n && n.id === id ? condicoesNoSimulador({ condicoes: n.condicoes, resultado: n.resultado, fechadoEm: n.fechadoEm }, agora()) : null;
  }
  /** A negociação, como a pessoa vê: só a de um painel de Vendas que ela vê (como `negociacoesVisiveis` do servidor). */
  function negociacaoVisivel(id: string, a: AtorDemo): NegociacaoDaSimulacao | null {
    const n = x().negociacao(id);
    if (!n || n.id !== id) return null;
    const p = x().paineis().find((pp) => pp.id === n.painelId);
    if (!p || p.tipo !== 'vendas' || !x().podeVerPainel(p, a)) return null;
    return { id: n.id, codigo: n.codigo, titulo: n.titulo, empresa: n.empresa, resultado: n.resultado, condicoes: condicoesDa(id) };
  }
  function conferirNegociacao(id: string, a: AtorDemo): NegociacaoDaSimulacao {
    const n = negociacaoVisivel(id, a);
    if (!n) throw bad('Essa negociação não existe ou é de um painel que você não vê: confira o código (COM-12).');
    return n;
  }

  function paraTela(r: SimulacaoRow, a: AtorDemo): Simulacao {
    return {
      id: r.id, nome: r.nome, negociacaoId: r.negociacaoId, negociacao: r.negociacaoId ? negociacaoVisivel(r.negociacaoId, a) : null,
      cenarios: copia(r.cenarios), principal: r.principal, principalDaNegociacao: !!r.negociacaoId && r.principalDaNegociacao,
      criadoPor: nomeDe(r.criadoPorId), criadoEm: r.criadoEm, alteradoPor: nomeDe(r.alteradoPorId), alteradoEm: r.alteradoEm,
    };
  }
  const gravarDaLinha = (r: SimulacaoRow): SimulacaoGravar => ({ nome: r.nome, negociacaoId: r.negociacaoId, cenarios: copia(r.cenarios), principal: r.principal });
  /** A negociação com simulações tem sempre uma principal: sem nenhuma, a mexida por último (como o servidor). */
  function garantirPrincipal(negociacaoId: string | null) {
    if (!negociacaoId) return;
    const delas = X.simulacoes.filter((r) => r.negociacaoId === negociacaoId && !r.deletedAt);
    if (!delas.length || delas.some((r) => r.principalDaNegociacao)) return;
    delas.sort((p, q) => q.alteradoEm.localeCompare(p.alteradoEm) || q.criadoEm.localeCompare(p.criadoEm))[0]!.principalDaNegociacao = true;
  }
  /** O cenário principal da principal vai para o card da negociação (como o servidor): devolve se o card mudou. */
  function levarParaANegociacao(r: SimulacaoRow, a: AtorDemo): boolean {
    if (r.deletedAt || !r.negociacaoId || !r.principalDaNegociacao || !negociacaoVisivel(r.negociacaoId, a)) return false;
    return x().levarDaSimulacao(r.negociacaoId, (usaProdutos) => valoresParaANegociacao(cenarioPrincipal(r), X.ajustes, produtos(), usaProdutos));
  }
  function linhaOu404(id: string): SimulacaoRow {
    const r = X.simulacoes.find((s) => s.id === id && !s.deletedAt);
    if (!r) throw erro(404, 'Simulação não encontrado');
    return r;
  }

  // =====================================================================
  //  OS EXEMPLOS: quatro simulações
  // =====================================================================

  function semear() {
    const a = X.ajustes;
    const modelo = (id: string) => a.modelos.find((m) => m.id === id)!;
    /** O cenário de um modelo, com os números e os valores dos aparelhos (o que o vendedor preencheu). */
    const cenario = (id: string, nome: string, modeloId: string | string[], n: Partial<CenarioDaSimulacao>, mudar: (l: LinhaDoCenario) => LinhaDoCenario | null = (x2) => x2): CenarioDaSimulacao => {
      const c = cenarioNovo(a, { id, nome, modelos: (Array.isArray(modeloId) ? modeloId : [modeloId]).map(modelo) });
      return { ...c, ...n, linhas: c.linhas.map(mudar).filter((x2): x2 is LinhaDoCenario => !!x2) };
    };
    const telefone = (valor: number, extra: Partial<LinhaDoCenario> = {}) => (x2: LinhaDoCenario) => (x2.custoId === 't31p' ? { ...x2, valor, ...extra } : x2);
    /** A quantidade de cada linha (pelo custo da tabela de onde veio). */
    const quantidade = (x2: LinhaDoCenario, q: Record<string, number>) => (x2.custoId && q[x2.custoId] !== undefined ? { ...x2, qtd: q[x2.custoId]! } : x2);
    /** Os contatos ativos no mês (fora do modelo do LineChat desde 21/10): as simulações de antes os tinham. */
    const comContatos = (c: CenarioDaSimulacao, qtd: number): CenarioDaSimulacao =>
      ({ ...c, linhas: [...c.linhas, { ...linhaDaTabela(a.custos.find((y) => y.id === 'helena-contatos')!, { id: `${c.id}-contatos`, qtd }), produto: 'linechat' }] });
    const negociacao = (titulo: string) => x().chamados().find((t) => t.titulo === titulo && x().paineis().find((p) => p.id === t.painelId)?.tipo === 'vendas')?.id ?? null;
    const dias = (n: number, hora = 10) => { const d = new Date(agora()); d.setDate(d.getDate() - n); d.setHours(hora, 15, 0, 0); return d.toISOString(); };
    const nova = (r: Omit<SimulacaoRow, 'id' | 'deletedAt' | 'alteradoPorId' | 'alteradoEm' | 'principalDaNegociacao'> & { alteradoEm?: string }) => {
      // uma simulação por negociação nos exemplos: cada uma é a principal da sua
      X.simulacoes.push({ ...r, id: ctx.id(), principalDaNegociacao: !!r.negociacaoId, alteradoPorId: r.criadoPorId, alteradoEm: r.alteradoEm ?? r.criadoEm, deletedAt: null });
    };

    // a Padaria Estrela: 40 ramais (40 telefones e a nuvem de 40); a mesma venda em três versões
    const quarenta = (x2: LinhaDoCenario) => quantidade(x2, { t31p: 40, nuvem: 40, did: 4, canal: 4 });
    nova({
      nome: 'Padaria Estrela — 40 ramais', negociacaoId: negociacao('PABX em nuvem — 40 ramais'), principal: 'a',
      criadoPorId: pessoa('camila'), criadoEm: dias(9), alteradoEm: dias(1, 16),
      cenarios: [
        cenario('a', 'Comodato, 24 meses', 'linepbx', { mensalidade: 125_000, ativacao: 190_000, prazo: 24 }, (x2) => telefone(39_000)(quarenta(x2))),
        cenario('b', 'Telefones vendidos, 12 meses', 'linepbx', { mensalidade: 125_000, ativacao: 190_000, prazo: 12, parcelas: 3 },
          (x2) => telefone(39_000, { modalidade: 'venda', preco: 45_000 })(quarenta(x2))),
        cenario('c', '10% de desconto, 36 meses', 'linepbx', { mensalidade: 112_500, ativacao: 171_000, prazo: 36 }, (x2) => telefone(39_000)(quarenta(x2))),
      ],
    });
    // o Hotel Beira Mar: o PABX e o LineChat; 20 telefones e a nuvem de 30 ramais, os telefones comprados em 10 vezes (o custo se
    // dilui); a ativação em 3 vezes. A conta refeita pede R$ 1.690 (a negociação ainda está com R$ 1.580): no
    // primeiro salvamento (2.3), o card fica com o valor de cada produto
    nova({
      nome: 'Hotel Beira Mar — URA, filas e LineChat', negociacaoId: negociacao('Atendimento com URA e filas'), principal: 'a',
      criadoPorId: pessoa('diego'), criadoEm: dias(12), alteradoEm: dias(4, 11),
      cenarios: [
        // os dois produtos, cada um com o seu preço (a proposta de cada um, numa negociação só): R$ 1.190 + R$ 500
        comContatos(cenario('a', 'Cenário A', ['linepbx', 'linechat-helena'], {
          mensalidade: 169_000, ativacao: 250_000, prazo: 36, parcelas: 3, produtos: ['linepbx', 'linechat'],
          // a ativação é uma só, a do cenário (2.4.12)
          porProduto: [{ produto: 'linepbx', mensalidade: 119_000 }, { produto: 'linechat', mensalidade: 50_000 }],
        },
          (x2) => (x2.custoId === 't31p' ? { ...x2, qtd: 20, valor: 39_000, parcelas: 10 } : quantidade(x2, { nuvem: 30, 'helena-usuarios': 4, 'helena-canais': 2, 'helena-zapi': 1 }))), 8_000),
      ],
    });
    // a Clínica Vida: o LineChat, sem negociação ligada (a conta de antes de abrir o lead); no amarelo
    nova({
      nome: 'Clínica Vida — LineChat, 5 atendentes', negociacaoId: null, principal: 'a',
      criadoPorId: pessoa('camila'), criadoEm: dias(6, 15),
      cenarios: [cenario('a', 'Cenário A', 'linechat-helena', { mensalidade: 49_000, ativacao: 0, prazo: 12 },
        (x2) => quantidade(x2, { 'helena-usuarios': 5, 'helena-canais': 2, 'helena-zapi': 1 }))],
    });
    // as ganhas do mês (a margem no relatório do Comercial): a Ótica (Camila) e a Construtora (Camila) no verde, a
    // Academia (Diego, o LineChat com 12 usuários) no vermelho
    nova({
      nome: 'Ótica Visão Clara — 15 ramais', negociacaoId: negociacao('PABX em nuvem — 15 ramais'), principal: 'a',
      criadoPorId: pessoa('camila'), criadoEm: dias(16, 11),
      cenarios: [cenario('a', 'Cenário A', 'linepbx', { mensalidade: 61_000, ativacao: 110_000, produtos: ['linepbx', 'voicenet'] }, (x2) => telefone(39_000)(quantidade(x2, { t31p: 15, nuvem: 15 })))],
    });
    nova({
      nome: 'Academia Movimento — LineChat, 12 atendentes', negociacaoId: negociacao('LineChat — 12 atendentes'), principal: 'a',
      criadoPorId: pessoa('diego'), criadoEm: dias(6, 14),
      cenarios: [comContatos(cenario('a', 'Cenário A', 'linechat-helena', { mensalidade: 99_000, ativacao: 90_000, prazo: 12 },
        (x2) => quantidade(x2, { 'helena-usuarios': 12, 'helena-canais': 2, 'helena-zapi': 1 })), 12_000)],
    });
    nova({
      nome: 'Construtora Horizonte — renovação da telefonia', negociacaoId: negociacao('Renovação do contrato de telefonia'), principal: 'a',
      criadoPorId: pessoa('camila'), criadoEm: dias(12, 10),
      cenarios: [cenario('a', 'Cenário A', 'voicenet', { mensalidade: 84_000, ativacao: 0 })],
    });
    // a Escola Mundo Kids: a contraproposta que ficou no vermelho (a negociação foi perdida)
    nova({
      nome: 'Escola Mundo Kids — contraproposta', negociacaoId: negociacao('PABX para a escola'), principal: 'a',
      criadoPorId: pessoa('diego'), criadoEm: dias(41, 9),
      cenarios: [cenario('a', 'Cenário A', 'linepbx', { mensalidade: 39_000, ativacao: 0 }, (x2) => telefone(39_000)(quantidade(x2, { t31p: 25, nuvem: 25 })))],
    });
  }

  // =====================================================================
  //  A API
  // =====================================================================

  const api: SimuladorDemo = {
    async opcoes() {
      await ctx.wait(60);
      ctx.requirePerm('sales.read'); preparar();
      const a = x().eu();
      return { ajustes: copia(X.ajustes), podeEditar: podeEditar(a), podeCuidar: podeCuidar(a), produtos: produtos() };
    },
    async listar() {
      await ctx.wait(80);
      ctx.requirePerm('sales.read'); preparar();
      const a = x().eu();
      return X.simulacoes.filter((r) => !r.deletedAt).sort((p, q) => q.alteradoEm.localeCompare(p.alteradoEm)).map((r) => {
        const s = paraTela(r, a);
        return {
          id: s.id, nome: s.nome, negociacao: s.negociacao, negociacaoOculta: !!r.negociacaoId && !s.negociacao, cenarios: s.cenarios.length,
          principal: resumoDoCenario(cenarioPrincipal(s), X.ajustes, s.negociacao?.condicoes), criadoPor: s.criadoPor, alteradoPor: s.alteradoPor, alteradoEm: s.alteradoEm,
        };
      });
    },
    async ler(id) {
      await ctx.wait(60);
      ctx.requirePerm('sales.read'); preparar();
      return paraTela(linhaOu404(id), x().eu());
    },
    async daNegociacao(negociacaoId) {
      await ctx.wait(60);
      ctx.requirePerm('sales.read'); preparar();
      const n = negociacaoVisivel(negociacaoId, x().eu());
      if (!n) return [];
      return X.simulacoes.filter((r) => r.negociacaoId === negociacaoId && !r.deletedAt).sort((p, q) => q.alteradoEm.localeCompare(p.alteradoEm))
        .sort((p, q) => Number(q.principalDaNegociacao) - Number(p.principalDaNegociacao))
        .map((r) => ({ id: r.id, nome: r.nome, cenarios: r.cenarios.length, principal: resumoDoCenario(cenarioPrincipal(r), X.ajustes, n.condicoes), principalDaNegociacao: r.principalDaNegociacao }));
    },
    async criar(d) {
      await ctx.wait(200);
      const s = ler(SimulacaoGravarSchema, d);
      ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.work'); preparar();
      const a = x().eu();
      const n = s.negociacaoId ? conferirNegociacao(s.negociacaoId, a) : null;
      const quem = a.tipo === 'pessoa' ? a.id : null;
      const quando = agora().toISOString();
      const r: SimulacaoRow = {
        id: ctx.id(), nome: s.nome, negociacaoId: s.negociacaoId, cenarios: copia(s.cenarios), principal: s.principal, principalDaNegociacao: false,
        criadoPorId: quem, alteradoPorId: quem, criadoEm: quando, alteradoEm: quando, deletedAt: null,
      };
      X.simulacoes.push(r);
      // a primeira da negociação é a principal, e os valores dela vão para o card (2.3)
      garantirPrincipal(s.negociacaoId);
      const levou = levarParaANegociacao(r, a);
      const k = s.cenarios.length;
      ctx.audit('create', 'sales_simulation', `Criou a simulação "${s.nome}"${k > 1 ? ` (${k} cenários)` : ''}${n ? ` (ligada à ${n.codigo})` : ''}`, r.id, { after: s });
      return { ...paraTela(r, a), levouParaANegociacao: levou };
    },
    async alterar(id, d) {
      await ctx.wait(200);
      const s = ler(SimulacaoGravarSchema, d);
      ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.work'); preparar();
      const a = x().eu();
      const r = linhaOu404(id);
      // a negociação que a pessoa não vê fica como estava (ela manda o mesmo id que leu); a nova, ela tem de ver
      const n = s.negociacaoId && s.negociacaoId !== r.negociacaoId ? conferirNegociacao(s.negociacaoId, a) : null;
      const antes = gravarDaLinha(r);
      // trocou de negociação: deixa de ser a principal da de antes e, na nova, só é se não houver outra (2.3)
      const trocou = r.negociacaoId !== s.negociacaoId;
      Object.assign(r, {
        nome: s.nome, negociacaoId: s.negociacaoId, cenarios: copia(s.cenarios), principal: s.principal, ...(trocou ? { principalDaNegociacao: false } : {}),
        alteradoPorId: a.tipo === 'pessoa' ? a.id : null, alteradoEm: agora().toISOString(),
      });
      if (trocou) { garantirPrincipal(antes.negociacaoId); garantirPrincipal(s.negociacaoId); }
      const levou = levarParaANegociacao(r, a);
      const tela = { ...paraTela(r, a), levouParaANegociacao: levou };
      const mudou = mudancasDaSimulacao(antes, s);
      if (antes.negociacaoId !== s.negociacaoId) mudou.push(s.negociacaoId ? `ligou à ${n?.codigo ?? tela.negociacao?.codigo ?? 'negociação'}` : 'desligou da negociação');
      ctx.audit('update', 'sales_simulation', mudou.length ? `Mudou a simulação "${s.nome}": ${mudou.join('; ')}` : `Salvou a simulação "${s.nome}" (sem mudança)`, id, { before: antes, after: s });
      return tela;
    },
    async duplicar(id) {
      await ctx.wait(150);
      ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.work'); preparar();
      const a = x().eu();
      const o = linhaOu404(id);
      const nome = `${o.nome} (cópia)`.slice(0, 120);
      const quem = a.tipo === 'pessoa' ? a.id : null;
      const quando = agora().toISOString();
      // a cópia não é a principal da negociação (2.3)
      const r: SimulacaoRow = { ...copia(o), id: ctx.id(), nome, principalDaNegociacao: false, criadoPorId: quem, alteradoPorId: quem, criadoEm: quando, alteradoEm: quando, deletedAt: null };
      X.simulacoes.push(r);
      ctx.audit('create', 'sales_simulation', `Duplicou a simulação "${o.nome}" em "${nome}"`, r.id, { after: gravarDaLinha(r) });
      return paraTela(r, a);
    },
    async tornarPrincipal(id) {
      await ctx.wait(150);
      ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.work'); preparar();
      const a = x().eu();
      const r = linhaOu404(id);
      if (!r.negociacaoId) throw bad('A simulação não está ligada a uma negociação: ligue antes (o código, como COM-12).');
      const n = negociacaoVisivel(r.negociacaoId, a);
      if (!n) throw bad('A negociação desta simulação é de um painel que você não vê.');
      for (const o of X.simulacoes) if (o.negociacaoId === r.negociacaoId) o.principalDaNegociacao = o.id === r.id;
      const levou = levarParaANegociacao(r, a);
      ctx.audit('update', 'sales_simulation', `Marcou a simulação "${r.nome}" como a principal da ${n.codigo}`, id);
      return { ...paraTela(r, a), levouParaANegociacao: levou };
    },
    async remover(id) {
      await ctx.wait(120);
      ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.work'); preparar();
      const a = x().eu();
      const r = linhaOu404(id);
      r.deletedAt = agora().toISOString();
      r.alteradoPorId = a.tipo === 'pessoa' ? a.id : null;
      // a principal foi para a lixeira: outra fica no lugar (o card continua com os valores que tem)
      r.principalDaNegociacao = false;
      garantirPrincipal(r.negociacaoId);
      ctx.audit('delete', 'sales_simulation', `Mandou a simulação "${r.nome}" para a lixeira`, id);
      return { ok: true };
    },
    async planilha(id) {
      // a mesma planilha do servidor (o `planilhaDaSimulacao` do shared), montada aqui; a mesma frase na auditoria
      await ctx.wait(150);
      ctx.requirePerm('sales.read'); preparar();
      const a = x().eu();
      const s = paraTela(linhaOu404(id), a);
      const nomesDosProdutos = Object.fromEntries(produtos().map((x) => [x.codigo, x.nome]));
      const r = planilhaDaSimulacao({ simulacao: s, faixas: X.ajustes, quem: a.tipo === 'pessoa' ? nomeDe(a.id) : null, quando: agora(), nomesDosProdutos });
      ctx.audit('export', 'sales_simulation', `Exportou a simulação "${s.nome}" para o Excel`, id);
      return r;
    },
    async salvarAjustes(entrada) {
      await ctx.wait(200);
      const ajustes = ler(AjustesDoSimuladorSchema, entrada);
      ctx.requirePerm('sales.read'); ctx.requirePerm('tickets.manage'); preparar();
      const antes = X.ajustes;
      X.ajustes = copia(ajustes);
      const mudou = mudancasDosAjustes(antes, ajustes);
      ctx.audit('settings_simulador', 'settings', mudou.length ? `Mudou nos Ajustes do Simulador: ${mudou.join('; ')}` : 'Salvou os Ajustes do Simulador (sem mudança)', 'comercial-simulador', { before: antes, after: ajustes });
      return copia(X.ajustes);
    },
    lixeira: () => X.simulacoes.filter((r) => r.deletedAt).map((r) => ({ type: 'salesSimulation', id: r.id, label: `Simulação · ${r.nome}`, deletedAt: r.deletedAt! })),
    restaurarDaLixeira: (id) => {
      const r = X.simulacoes.find((s) => s.id === id && s.deletedAt);
      if (!r) throw erro(404, 'Simulação não encontrado');
      r.deletedAt = null;
      r.principalDaNegociacao = false;
      garantirPrincipal(r.negociacaoId);
      ctx.audit('restore', 'sales_simulation', `Restaurou a simulação "${r.nome}" do Comercial da lixeira`, id);
      return { ok: true };
    },
  };
  return api;
}
