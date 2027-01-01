/**
 * AS PROPOSTAS DO COMERCIAL (Patch 2.6, decisão 0072) — a ficha de proposta do claude.ai trazida para o Gestão. O Luan, 11/12:
 * *"eu quero uma opção de gerar proposta dentro do ingline gestao"*, com o pacote do gerador (`servicos/propostas/`) e a ficha
 * de hoje como referência (`docs/propostas/ficha_proposta.html`).
 *
 * Quem faz o documento é o `gerar_proposta.py`, sem mudança: aqui ficam só as contas da ficha, portadas como estão — o que
 * cada campo vira no JSON do gerador (`montarProposta`, a `build()` da ficha), o que falta, os avisos, o resumo do lado e o
 * e-mail de envio (`montarEmailDaProposta`, a `montarEmail()`). Os valores vão ao gerador EXATAMENTE como foram digitados: a
 * leitura (`lerValorDaProposta`, a `num()` da ficha e do script) só serve para conferir e para o resumo.
 *
 * Os testes (`propostas.test.ts`) comparam com o que a própria ficha monta para os mesmos campos
 * (`propostas.ficha.json`, gerado por `scripts/fixtures-da-ficha-de-proposta.mjs`, que roda o código dela).
 */
import { z } from 'zod';
import { paraBusca } from './formatos.js';

// =====================================================================
//  A FICHA (o que a tela preenche; as mesmas chaves da ficha do claude.ai)
// =====================================================================

export const SAUDACOES_DO_EMAIL = ['bom dia', 'boa tarde', 'boa noite'] as const;
export type SaudacaoDoEmail = (typeof SAUDACOES_DO_EMAIL)[number];

const texto = (max = 300) => z.string().max(max).default('');
const marcado = (padrao: boolean) => z.boolean().default(padrao);

export const FichaDaPropostaSchema = z.object({
  geral: z.object({
    numero: texto(60), cliente: texto(200), razao: texto(300), cnpj: texto(40), endereco: texto(500), email_com: texto(200), email_fin: texto(200),
    /** AAAA-MM-DD (vazio: hoje) */
    data: texto(10),
  }).default({}),
  prod: z.object({ pbx: marcado(false), chat: marcado(false), vn: marcado(false) }).default({}),
  pbx: z.object({
    ramais: texto(12), agentes: texto(12), servidores: z.string().max(12).default('1'), comodato: marcado(true),
    eq_tel: texto(12), eq_head: texto(12), eq_gw: texto(12), valor: texto(40), cheio: texto(40),
  }).default({}),
  chat: z.object({ licencas: texto(12), canais: z.string().max(12).default('1'), valor: texto(40), cheio: texto(40) }).default({}),
  ativ: z.object({ cheio: texto(40), final: texto(40), parcelas: z.string().max(12).default('1'), isento: marcado(false) }).default({}),
  vn: z.object({
    canais: texto(12), ddr: texto(12), valor: texto(40), docs: marcado(false), numero: texto(60), operadora: texto(120), cheio: texto(40),
    ativ_cheio: texto(40), isento: marcado(false), ativ_final: texto(40), parcelas: z.string().max(12).default('1'),
  }).default({}),
  email: z.object({
    contato: texto(120), saudacao: z.enum(SAUDACOES_DO_EMAIL).default('bom dia'), obs: texto(4000), erp: texto(120),
    topicos: z.object({
      visita: marcado(true), erp: marcado(false), desconto: marcado(true), implantacao: marcado(true), suporte: marcado(true), multa: marcado(true), clientes: marcado(true),
    }).default({}),
  }).default({}),
});
export type FichaDaProposta = z.infer<typeof FichaDaPropostaSchema>;

/** A ficha vazia (a `novo()` da ficha), com a data de hoje. */
export function fichaNova(hojeISO: string): FichaDaProposta {
  const f = FichaDaPropostaSchema.parse({});
  f.geral.data = hojeISO;
  return f;
}

// =====================================================================
//  OS VALORES (a mesma leitura do gerar_proposta.py)
// =====================================================================

const txt = (s: unknown) => String(s ?? '').trim();
const p2 = (n: number) => String(n).padStart(2, '0');
const isoParaBR = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
/** Hoje, AAAA-MM-DD, no relógio de quem chama. */
export const hojeNaFicha = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** O valor como o gerador lê: aceita 1673, 1673.00, 1.673,00 e R$ 1.673,00; "1.673" (sem vírgula) é R$ 1,67. NaN: não é valor. */
export function lerValorDaProposta(v: unknown): number {
  if (v == null) return 0;
  let s = String(v).split('R$').join('').trim();
  if (s === '') return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(/,/g, '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return parseFloat(s);
}
const FMT = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** R$ 1.673,00 */
export const brlDaProposta = (v: number) => `R$ ${FMT.format(v)}`;
export const ehIsento = (s: unknown) => /^isent[oa]$/i.test(txt(s));
/** "1.673" sem vírgula: o gerador lê R$ 1,67 (e a tela avisa) */
export const ehMilhar = (s: unknown) => { const t = String(s).split('R$').join('').trim(); return !t.includes(',') && /^\d{1,3}(\.\d{3})+$/.test(t); };
const toInt = (s: unknown) => { const n = parseInt(txt(s), 10); return Number.isNaN(n) ? 0 : n; };

/** O que aparece embaixo de um campo de valor: "Lido como R$ X" (ou o aviso do milhar, ou que não reconheceu). */
export function dicaDoValor(t: string, modo: 'std' | 'ing' | 'isento'): { tom: 'ok' | 'warn' | 'bad'; texto: string } | null {
  const v0 = txt(t);
  if (!v0) return null;
  if (ehIsento(v0)) {
    if (modo === 'isento' || modo === 'ing') return { tom: 'ok', texto: 'Lido como isento.' };
    return { tom: 'bad', texto: 'Use um valor, como 1.673,00.' };
  }
  const v = lerValorDaProposta(v0);
  if (Number.isNaN(v)) return { tom: 'bad', texto: 'Não reconhecido. Escreva como 1.673,00 ou 1673.' };
  if (ehMilhar(v0)) return { tom: 'warn', texto: `Vai ser lido como ${brlDaProposta(v)}. Se for milhar, escreva ${v0},00.` };
  return { tom: 'ok', texto: `Lido como ${brlDaProposta(v)}.` };
}

// =====================================================================
//  O CNPJ (também o alfanumérico: o valor de cada caractere é o código ASCII - 48)
// =====================================================================

export const cnpjDaPropostaLimpo = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
export function cnpjDaPropostaValido(c: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c)) return false;
  if (/^(.)\1{13}$/.test(c)) return false;
  const dv = (base: string, pesos: number[]) => { let s = 0; for (let i = 0; i < pesos.length; i++) s += (base.charCodeAt(i) - 48) * pesos[i]!; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = dv(c, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv(c.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return c.charAt(12) === String(d1) && c.charAt(13) === String(d2);
}
export const cnpjComMascara = (c: string) => `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
/** O CNPJ digitado com a máscara, quando os 14 caracteres estão lá (a ficha faz ao sair do campo); senão, como veio. */
export function cnpjNaMascara(s: string): string {
  const c = cnpjDaPropostaLimpo(s);
  return /^[0-9A-Z]{12}\d{2}$/.test(c) ? cnpjComMascara(c) : s;
}

// =====================================================================
//  OS ARQUIVOS E AS PÁGINAS
// =====================================================================

/** O número no nome do arquivo, como o gerar_proposta.py: PropostaContrato_Ingline_PDS.004.pdf */
export const numeroNoArquivo = (numero: string) => String(numero || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '').replace(/^[ .-]+|[ .-]+$/g, '');
export const nomeDoArquivoDaProposta = (numero: string, empresa: 'Ingline' | 'VoiceNet') =>
  `PropostaContrato_${empresa}_${numeroNoArquivo(numero) || '…'}.pdf`;

export type ProdutosDaFicha = FichaDaProposta['prod'];
/** As páginas da proposta Ingline, sem o contrato (a tabela do GUIA_DA_PROPOSTA.md). */
export function paginasDaPropostaIngline(P: ProdutosDaFicha, R: Pick<ResumoDaFicha, 'pbx'>): number {
  let n = 3 + 2;
  if (P.pbx) { n += 2; if (R.pbx && R.pbx.agentes > 0) n += 1; }
  if (P.vn) n += 1;
  if (P.chat) n += 1;
  return n;
}
/** O contrato que o script escolhe. */
export const contratoDaFicha = (P: ProdutosDaFicha) => (P.pbx && P.chat ? 'LinePBX + LineChat' : P.pbx ? 'LinePBX' : 'LineChat');

// =====================================================================
//  DA FICHA PARA O JSON DO GERADOR (a build() da ficha)
// =====================================================================

type Valor = { raw: string; v: number; ok: boolean; vazio?: boolean; isento?: boolean };
function dinheiro(raw: string, rotulo: string, obrig: boolean, F: string[], A: string[], aceitaIsento = false): Valor {
  const t = txt(raw);
  if (!t) { if (obrig) F.push(rotulo); return { raw: '', v: 0, ok: !obrig, vazio: true }; }
  if (aceitaIsento && ehIsento(t)) return { raw: t, v: 0, ok: true, isento: true };
  const v = lerValorDaProposta(t);
  if (Number.isNaN(v)) { F.push(`${rotulo}: valor não reconhecido`); return { raw: t, v: NaN, ok: false }; }
  if (ehMilhar(t)) A.push(`${rotulo}: "${t}" vai ser lido como ${brlDaProposta(v)}. Se for milhar, escreva ${t},00.`);
  return { raw: t, v, ok: true };
}
/** A mensalidade, igual à ativação: cobra o valor com desconto; vazio, cobra o cheio. */
function mensal(s: { cheio: string; valor: string }, label: string, F: string[], A: string[]) {
  const ch = dinheiro(s.cheio, `${label}: valor cheio da mensalidade`, true, F, A);
  if (ch.ok && !ch.vazio && ch.v <= 0) F.push(`${label}: valor cheio da mensalidade precisa ser maior que zero`);
  const de = dinheiro(s.valor, `${label}: mensalidade com desconto`, false, F, A);
  if (de.ok && !de.vazio && de.v <= 0) F.push(`${label}: mensalidade com desconto precisa ser maior que zero (sem desconto, deixe vazio)`);
  if (de.v > 0 && ch.v > 0 && de.v > ch.v) A.push(`${label}: a mensalidade com desconto está maior que a cheia.`);
  const usa = de.vazio ? ch : de;
  return { raw: usa.raw, v: usa.v, cheioRaw: ch.raw, cheio: ch.v, desconto: de.v > 0 && ch.v > de.v };
}

export type ComodatoDaFicha = Partial<Record<'telefones_ip' | 'headsets' | 'gateways', number>>;
/** As contas da ficha, para o resumo do lado e o e-mail (os valores lidos, não o texto). */
export type ResumoDaFicha = {
  pbx?: { valor: number; cheio: number; ramais: number; agentes: number; servidores: number; comodato: boolean; eq: ComodatoDaFicha | null };
  chat?: { valor: number; cheio: number; licencas: number; canais: number };
  ativ?: { cheio: number; final: number; parcelas: number; isento: boolean };
  vn?: {
    canais: number; ddr: number; mens: number; mensCheio: number; docs: boolean; numero: string;
    operadora?: string; ativCheio?: number; ativFinal?: number; isento?: boolean; parcelas?: number;
  };
};
/** O JSON do gerador (o formato do gerar_proposta.py). */
export type DadosDaProposta = {
  numero_proposta: string; cliente: string; razao_social: string; cnpj: string; endereco: string; email_comunicacoes: string; email_financeiro?: string; data_emissao: string;
  linepbx?: { ramais: number; agentes_voz: number; servidores: number; comodato?: false | ComodatoDaFicha; valor_mensal: string; valor_mensal_cheio?: string };
  linechat?: { licencas: number; canais: number; valor_mensal: string; valor_mensal_cheio?: string };
  ativacao?: { valor_cheio: string; valor_final?: string; parcelas?: number };
  voicenet?: {
    canais: number; ddrs?: number; valor_mensal: string; valor_mensal_cheio?: string; numero_proposta?: string; operadora_doadora?: string;
    ativacao?: { valor_cheio: string; valor_final?: string; parcelas?: number };
  };
};
export type PropostaMontada = {
  dados: DadosDaProposta;
  /** o que falta: bloqueia o Gerar */
  faltas: string[];
  /** os avisos: não bloqueiam */
  avisos: string[];
  resumo: ResumoDaFicha;
};

/** A ficha vira o JSON do gerador, com o que falta e os avisos (a `build()` da ficha, linha a linha). */
export function montarProposta(S: FichaDaProposta, hojeISO: string): PropostaMontada {
  const F: string[] = [], A: string[] = [], R: ResumoDaFicha = {}, g = S.geral, P = S.prod;
  ([['numero', 'Nº da proposta'], ['razao', 'Razão social'], ['cnpj', 'CNPJ'], ['endereco', 'Endereço']] as const).forEach(([k, r]) => { if (!txt(g[k])) F.push(r); });
  const o = {
    numero_proposta: txt(g.numero), cliente: txt(g.cliente) || txt(g.razao), razao_social: txt(g.razao), cnpj: txt(g.cnpj), endereco: txt(g.endereco),
    email_comunicacoes: txt(g.email_com),
  } as DadosDaProposta;
  if (txt(g.email_fin)) o.email_financeiro = txt(g.email_fin);
  o.data_emissao = isoParaBR(g.data) || isoParaBR(hojeISO);

  if (!txt(g.cliente) && txt(g.razao)) A.push('Sem nome curto: capa, rodapé e assinatura usam a razão social.');
  if (txt(g.cnpj) && !cnpjDaPropostaValido(cnpjDaPropostaLimpo(g.cnpj))) A.push('CNPJ não confere (formato ou dígito verificador).');
  const em = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (txt(g.email_com) && !em.test(txt(g.email_com))) A.push('E-mail de comunicações parece incompleto.');
  if (txt(g.email_fin) && !em.test(txt(g.email_fin))) A.push('E-mail financeiro parece incompleto.');

  const ing = P.pbx || P.chat, vnDocs = P.vn && !!S.vn.docs;
  if (ing && !txt(g.email_com)) A.push('Sem e-mail de comunicações: o contrato Ingline sai com "-".');
  if (!P.pbx && !P.chat && !P.vn) F.push('Marque ao menos um produto');
  else if (!ing && !vnDocs) F.push('Só SIP Trunk: marque LinePBX ou LineChat, ou gere a proposta e o contrato próprios da VoiceNet');

  if (P.pbx) {
    const p = S.pbx;
    // as chaves na ordem em que a ficha põe (o JSON guardado fica igual ao dela)
    const jp = { ramais: toInt(p.ramais), agentes_voz: toInt(p.agentes), servidores: toInt(p.servidores) } as NonNullable<DadosDaProposta['linepbx']>;
    if (jp.ramais <= 0) F.push('LinePBX: licenças de ramal');
    let eq: ComodatoDaFicha | null = null;
    if (p.comodato === false) jp.comodato = false;
    else {
      const q: ComodatoDaFicha = {};
      ([['eq_tel', 'telefones_ip'], ['eq_head', 'headsets'], ['eq_gw', 'gateways']] as const).forEach(([k, nome]) => { const n = toInt(p[k]); if (n > 0) q[nome] = n; });
      if (Object.keys(q).length) { jp.comodato = q; eq = q; }
    }
    const vp = mensal(p, 'LinePBX', F, A);
    jp.valor_mensal = vp.raw;
    if (vp.desconto) jp.valor_mensal_cheio = vp.cheioRaw;
    if (jp.servidores <= 0) A.push('LinePBX sem servidor em nuvem: o card e a linha do servidor saem da proposta.');
    o.linepbx = jp;
    R.pbx = { valor: vp.v, cheio: vp.cheio, ramais: jp.ramais, agentes: jp.agentes_voz, servidores: jp.servidores, comodato: p.comodato !== false, eq };
  }
  if (P.chat) {
    const c = S.chat;
    const jc = { licencas: toInt(c.licencas), canais: toInt(c.canais) || 1 } as NonNullable<DadosDaProposta['linechat']>;
    if (jc.licencas <= 0) F.push('LineChat: licenças de atendente');
    const vc = mensal(c, 'LineChat', F, A);
    jc.valor_mensal = vc.raw;
    if (vc.desconto) jc.valor_mensal_cheio = vc.cheioRaw;
    o.linechat = jc;
    R.chat = { valor: vc.v, cheio: vc.cheio, licencas: jc.licencas, canais: jc.canais };
  }

  if (ing) {
    const a = S.ativ;
    const ch = dinheiro(a.cheio, 'Ativação do sistema: valor cheio', true, F, A);
    const isentoAt = !!a.isento || ehIsento(a.final);
    const fi: Valor = isentoAt ? { raw: 'ISENTO', v: 0, ok: true } : dinheiro(a.final, 'Ativação do sistema: valor com desconto', false, F, A);
    const pa = isentoAt ? 1 : Math.max(1, toInt(a.parcelas));
    o.ativacao = { valor_cheio: ch.raw };
    if (fi.raw) o.ativacao.valor_final = fi.raw;
    if (pa > 1) o.ativacao.parcelas = pa;
    if (ch.ok && !ch.vazio && ch.v <= 0) F.push('Ativação do sistema: valor cheio precisa ser maior que zero');
    if (!isentoAt && fi.raw && fi.v === 0) A.push('Ativação do sistema com desconto 0: o gerador ignora e cobra o valor cheio. Para não cobrar, marque Isentar a ativação.');
    if (!isentoAt && fi.v > 0 && ch.v > 0 && fi.v > ch.v) A.push('Ativação do sistema: o valor com desconto está maior que o cheio.');
    R.ativ = { cheio: ch.v, final: isentoAt ? 0 : (fi.v > 0 ? fi.v : ch.v), parcelas: pa, isento: isentoAt };
  }

  if (P.vn) {
    const v = S.vn, can = toInt(v.canais), ddr = toInt(v.ddr);
    const j = { canais: can } as NonNullable<DadosDaProposta['voicenet']>;
    if (can <= 0) F.push('SIP Trunk: canais');
    if (ddr > 0) j.ddrs = ddr;
    const m = mensal(v, 'SIP Trunk', F, A);
    j.valor_mensal = m.raw;
    if (m.desconto) j.valor_mensal_cheio = m.cheioRaw;
    R.vn = { canais: can, ddr, mens: m.v, mensCheio: m.cheio, docs: vnDocs, numero: txt(v.numero) || txt(g.numero) };
    if (vnDocs) {
      if (txt(v.numero)) j.numero_proposta = txt(v.numero);
      if (ddr <= 0) F.push('VoiceNet: DDRs (o contrato da VoiceNet pede a faixa portada)');
      if (!txt(v.operadora)) F.push('VoiceNet: operadora doadora');
      j.operadora_doadora = txt(v.operadora);
      const ac = dinheiro(v.ativ_cheio, 'VoiceNet: ativação (valor cheio)', true, F, A, true);
      j.ativacao = { valor_cheio: ac.raw };
      let af = ac.v, vpa = 1;
      if (v.isento) { j.ativacao.valor_final = 'ISENTO'; af = 0; }
      else {
        const vfi = dinheiro(v.ativ_final, 'VoiceNet: ativação com desconto', false, F, A, true);
        if (vfi.raw) { j.ativacao.valor_final = vfi.raw; af = vfi.v; }
        vpa = Math.max(1, toInt(v.parcelas));
        if (vpa > 1) j.ativacao.parcelas = vpa;
      }
      if (ing && af > 0) A.push('Ativação cobrada nos dois PDFs: a da Ingline já cobre o tronco SIP. Confira se a da VoiceNet não devia ser isenta.');
      Object.assign(R.vn, { operadora: txt(v.operadora), ativCheio: ac.v, ativFinal: af, isento: af === 0 && !ac.vazio, parcelas: vpa });
    }
    o.voicenet = j;
  }
  return { dados: o, faltas: F, avisos: A, resumo: R };
}

/** O total mensal do resumo (o cobrado) e a soma dos cheios (para riscar), com dois produtos ou mais. */
export function totalMensalDaFicha(R: ResumoDaFicha): { total: number; cheio: number; partes: number } {
  const partes = [R.pbx ? { v: R.pbx.valor, c: R.pbx.cheio } : null, R.chat ? { v: R.chat.valor, c: R.chat.cheio } : null, R.vn ? { v: R.vn.mens, c: R.vn.mensCheio } : null]
    .filter((x): x is { v: number; c: number } => !!x);
  return {
    total: partes.reduce((s, x) => s + (x.v || 0), 0),
    cheio: partes.reduce((s, x) => s + Math.max(x.c || 0, x.v || 0), 0),
    partes: partes.length,
  };
}

/** Os produtos da ficha, na ordem da capa (para a lista e o quadro). */
export function produtosDaFicha(P: ProdutosDaFicha): string[] {
  return [P.pbx && 'LinePBX', P.vn && 'SIP Trunk', P.chat && 'LineChat'].filter((x): x is string => !!x);
}

// =====================================================================
//  O E-MAIL DE ENVIO (a montarEmail() da ficha; as regras em docs/propostas/modelo_email_proposta.md)
// =====================================================================

const esc = (s: unknown) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CLIENTES_INGLINE = 'A Ingline Systems já atende diversos clientes, entre eles: Labchecap, Clínica de Brotas, Clínica ADS, Clínica Humana, Mercante &amp; Rofe Distribuidora, Mais Saúde, ClivaleMais Pro Saúde, Avanço Distribuidora, Mercante Distribuidora, CMR Pharma, Casa Dez, Hospital HCOE, Maris Distribuidora, JDR, Cabral &amp; Sousa, Apae - Bahia, Clínica Eliz, Clínica da Graça, Oftalmocenter, Distribuidora São Roque, Cedep Distribuidora, Lojas Guaibim, Casa+Facil e Grupo Ramiro Campelo.';
const ph = (t: string) => `<span class="ph">[${esc(t)}]</span>`;
const Pp = (x: string) => `<p style="margin:0 0 12px">${x}</p>`;
const Tt = (x: string) => `<p style="margin:18px 0 8px"><b><span style="font-size:16pt">${esc(x)}</span></b></p>`;
const juntaPt = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);
const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
const ok$ = (v: unknown): v is number => typeof v === 'number' && !Number.isNaN(v) && v > 0;
const vB = (v: unknown) => (ok$(v) ? esc(brlDaProposta(v)) : ph('valor'));
const deVal = (cheio: unknown, v: unknown, desc: boolean) => (desc && ok$(v) && ok$(cheio) && cheio > v ? `de ${esc(brlDaProposta(cheio))} por ` : '');
const pagto = (v: unknown, parc: number) => (ok$(v) ? (parc > 1 ? `, em ${parc} parcelas de ${esc(brlDaProposta(v / parc))}` : ', em parcela única') : '');

export type EmailDaProposta = { html: string; assunto: string };

/** O e-mail que acompanha a proposta, no modelo da Ingline (sem IA). Os trechos que faltam saem em amarelo (`span.ph`). */
export function montarEmailDaProposta(S: FichaDaProposta, B: Pick<PropostaMontada, 'dados' | 'resumo'>): EmailDaProposta {
  const o = B.dados, R = B.resumo, E = S.email, t = E.topicos, Pr = S.prod, ing = Pr.pbx || Pr.chat, vn = Pr.vn && R.vn ? R.vn : null, vnDocs = !!vn && vn.docs;
  if (!ing && !vnDocs) return { html: Pp('Marque um produto para montar o e-mail.'), assunto: '' };
  const cli = o.cliente ? esc(o.cliente) : ph('cliente');
  const num = o.numero_proposta ? esc(o.numero_proposta) : ph('nº da proposta');
  const vnNum = vn && vn.numero ? esc(vn.numero) : num;
  const erp = t.erp ? (txt(E.erp) ? esc(txt(E.erp)) : ph('nome do ERP')) : '';
  let h = '';
  h += Pp(`Olá, ${txt(E.contato) ? esc(txt(E.contato)) : ph('nome do contato')}, ${esc(E.saudacao || 'bom dia')}!!<br>Tudo bem?`);
  if (t.visita) h += Pp(`Queremos começar agradecendo pela visita de hoje e por toda a atenção que você nos dedicou. Foi muito bom conhecer vocês e entender de perto a rotina da ${cli}. Saímos da conversa ainda mais animados com a possibilidade de caminharmos juntos.`);
  else h += Pp(`Agradecemos pela atenção e pelo interesse nas soluções da ${ing ? 'Ingline Systems' : 'VoiceNet Telecom'}.`);
  if (ing && vnDocs) h += Pp(`Como combinado, encaminhamos em anexo a Proposta Comercial ${num} da Ingline Systems e a Proposta Comercial ${vnNum} da VoiceNet Telecom, já com os respectivos contratos. Abaixo, resumimos os principais pontos.`);
  else if (ing) h += Pp(`Como combinado, encaminhamos em anexo a Proposta Comercial ${num} da Ingline Systems, já com o respectivo contrato. Abaixo, resumimos os principais pontos.`);
  else h += Pp(`Como combinado, encaminhamos em anexo a Proposta Comercial ${vnNum} da VoiceNet Telecom, já com o respectivo contrato. Abaixo, resumimos os principais pontos.`);

  if (Pr.pbx && R.pbx) {
    h += Tt('Plataforma de PABX IP – LinePBX');
    const pt: string[] = [];
    if (R.pbx.ramais) pt.push(plural(R.pbx.ramais, 'ramal corporativo', 'ramais corporativos'));
    if (R.pbx.agentes) pt.push(R.pbx.agentes === 1 ? '1 posição de agente de Call Center (voz)' : `${R.pbx.agentes} posições de agentes de Call Center (voz)`);
    let fr = pt.length ? `A proposta contempla ${juntaPt(pt)}. ` : '';
    if (R.pbx.comodato) {
      const eqs: string[] = [];
      if (R.pbx.eq) {
        if (R.pbx.eq.telefones_ip) eqs.push(plural(R.pbx.eq.telefones_ip, 'telefone IP', 'telefones IP'));
        if (R.pbx.eq.headsets) eqs.push(plural(R.pbx.eq.headsets, 'headset', 'headsets'));
        if (R.pbx.eq.gateways) eqs.push(plural(R.pbx.eq.gateways, 'gateway', 'gateways'));
      }
      fr += `${eqs.length ? `Os equipamentos (${juntaPt(eqs)}) ficam` : 'Os telefones IP, headsets e gateways ficam'} em regime de comodato, ou seja, a ${cli} não precisa investir em equipamentos. `;
    }
    h += Pp(`${fr}Entre os principais benefícios:`);
    h += Pp(['• Comunicação unificada: recepção, setores e Call Center se falam de forma rápida e eficiente, agilizando o atendimento aos pacientes.',
      '• Mobilidade: os ramais funcionam de qualquer lugar, por telefone IP ou softphone no computador.',
      '• Solução escalável e segura: a estrutura cresce junto com a clínica, sem complicação.'].join('<br>'));
    if (erp && !Pr.chat) h += Pp(`Também está prevista a integração com o ${erp} para as confirmações automáticas de agendamento.`);
  }
  if (Pr.chat && R.chat) {
    h += Tt('Plataforma de Atendimento Omnichannel – LineChat');
    const pc: string[] = [];
    if (R.chat.licencas) pc.push(plural(R.chat.licencas, 'licença de atendente', 'licenças de atendente'));
    if (R.chat.canais) pc.push(plural(R.chat.canais, 'canal de atendimento', 'canais de atendimento'));
    h += Pp(pc.length ? `A proposta contempla ${juntaPt(pc)} (WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger), com recursos como:` : 'A plataforma traz recursos como:');
    const bl = ['• Atendimento 24/7: os pacientes são atendidos a qualquer hora, inclusive fora do expediente.',
      '• Automação de processos: fluxos automáticos para agendamentos, confirmações, pré-consultas, lembretes e pós-atendimento, reduzindo a carga da equipe.'];
    if (erp) bl.push(`• Integração com o ${erp}: as confirmações automáticas de agendamento saem direto do ${erp}, sem trabalho manual da equipe.`);
    bl.push('• Integração com CRM: acompanhamento completo de cada solicitação e interação dos pacientes.',
      '• Relatórios gerenciais: indicadores como TMA (Tempo Médio de Atendimento) e TME (Tempo Médio de Espera) para acompanhar a performance da equipe.',
      '• Multicanal: WhatsApp, Instagram Direct e Facebook Messenger centralizados em um único ambiente.');
    h += Pp(bl.join('<br>'));
  }
  if (vn) {
    h += Tt('Telefonia SIP Trunk');
    let fv = `${ing ? 'A proposta inclui o SIP Trunk' : 'A proposta da VoiceNet contempla SIP Trunking'} com ${vn.canais ? plural(vn.canais, 'canal simultâneo', 'canais simultâneos') : ph('canais')}${
      vn.ddr ? ` e ${plural(vn.ddr, 'número DDR', 'números DDR')} para a portabilidade` : ''}${
      vnDocs && vn.operadora ? ` (hoje na ${esc(vn.operadora)})` : ''}, com minutagem ilimitada: a conta não muda com o volume de ligações.`;
    if (ing && vnDocs) fv += ` O serviço é prestado pela VoiceNet Telecom, que envia proposta e contrato próprios (${vnNum}), também em anexo.`;
    if (!ing) fv += ' A implantação é feita em até 3 semanas.';
    h += Pp(fv);
  }
  if (ing && t.implantacao) {
    h += Tt('Implantação: estamos com vocês em cada etapa');
    h += Pp(['• Antes: liberamos a plataforma com antecedência para que a equipe possa usar e testar com calma, começando a operação com segurança desde o primeiro dia.',
      `• Durante: uma ou duas pessoas da nossa equipe ficam presencialmente na ${cli} acompanhando a entrada em funcionamento e ajustando na hora ramais, filas e fluxos de atendimento.`,
      '• Depois: seguimos ao lado de vocês pelo tempo que for necessário, até a equipe estar totalmente à vontade com as ferramentas.',
      'O prazo estimado de implantação é de até 15 dias úteis a partir da assinatura do contrato.'].join('<br>'));
  }
  if (ing && t.suporte) {
    h += Tt('Suporte e nível de serviço (SLA)');
    h += Pp('Nosso suporte é feito de forma remota e também presencial sempre que necessário, e o deslocamento da nossa equipe em Salvador é por nossa conta. Manutenção e suporte já estão incluídos na mensalidade, sem nenhum custo extra. Os prazos ficam garantidos em contrato:');
    h += Pp(['• Ocorrências críticas (por exemplo, sistema parado): primeiro atendimento em até 10 minutos e solução em até 4 horas, 24 horas por dia, 7 dias por semana.',
      '• Alta prioridade (falhas parciais): atendimento em até 30 minutos e solução em até 6 horas, também 24/7.',
      '• Solicitações do dia a dia (novos ramais, ajustes em fluxos e URA): atendimento em até 30 minutos e solução em até 24 horas, de segunda a sábado, das 6h às 22h.',
      'Além disso, trabalhamos com meta de disponibilidade de 99,5% ao mês para as plataformas.'].join('<br>'));
  }
  if (ing && t.multa) {
    h += Tt('Sem multa contratual');
    h += Pp(`Nosso contrato não tem multa por cancelamento. Se em algum momento a ${cli} decidir encerrar, basta nos avisar com 60 dias de antecedência, sem taxas adicionais. Acreditamos que um cliente deve ficar pela qualidade do serviço, e não por uma cláusula.`);
  }
  h += Tt('Condições comerciais');
  const cl: string[] = [], d = !!t.desconto;
  if (R.pbx) cl.push(`• LinePBX: ${deVal(R.pbx.cheio, R.pbx.valor, d)}${vB(R.pbx.valor)} por mês`);
  if (R.chat) cl.push(`• LineChat: ${deVal(R.chat.cheio, R.chat.valor, d)}${vB(R.chat.valor)} por mês`);
  if (vn) cl.push(`• SIP Trunk: ${deVal(vn.mensCheio, vn.mens, d)}${vB(vn.mens)} por mês`);
  const mens = [R.pbx ? R.pbx.valor : null, R.chat ? R.chat.valor : null, ing && vn ? vn.mens : null].filter((x): x is number => x != null);
  if (ing && mens.length > 1) cl.push(`• Total mensal: ${vB(mens.reduce((s, x) => s + (x || 0), 0))}`);
  if (R.ativ && R.ativ.isento) cl.push(`• Ativação: isenta${d && ok$(R.ativ.cheio) ? ` (valor cheio de ${esc(brlDaProposta(R.ativ.cheio))})` : ''}`);
  else if (R.ativ) cl.push(`• Ativação: ${deVal(R.ativ.cheio, R.ativ.final, d)}${vB(R.ativ.final)}${pagto(R.ativ.final, R.ativ.parcelas)}`);
  if (vnDocs && vn) {
    const na = ing ? 'Ativação VoiceNet' : 'Ativação';
    if (vn.isento) cl.push(`• ${na}: isenta${d && ok$(vn.ativCheio) ? ` (valor cheio de ${esc(brlDaProposta(vn.ativCheio))})` : ''}`);
    else cl.push(`• ${na}: ${deVal(vn.ativCheio, vn.ativFinal, d)}${vB(vn.ativFinal)}${pagto(vn.ativFinal, vn.parcelas ?? 1)}`);
  }
  cl.push(ing && vnDocs ? 'As propostas são válidas por 10 dias a partir da emissão.' : 'A proposta é válida por 10 dias a partir da emissão.');
  h += Pp(cl.join('<br>'));
  if (ing && t.clientes) { h += Tt('Clientes que confiam em nossas soluções'); h += Pp(CLIENTES_INGLINE); }
  h += Tt('Próximos passos');
  h += Pp(`Ficamos à inteira disposição para esclarecer qualquer dúvida ou marcar uma nova conversa, presencial ou on-line. ${
    t.visita ? 'Mais uma vez, muito obrigado pela atenção e pela receptividade de hoje.' : 'Mais uma vez, muito obrigado pela atenção.'} Será uma alegria ter a ${cli} entre os nossos clientes!`);
  h += Pp('Um grande abraço,');
  const numTxt = ing ? (o.numero_proposta || '[nº da proposta]') : ((vn && vn.numero) || '[nº da proposta]');
  const assunto = `Proposta Comercial ${numTxt} – ${ing ? 'Ingline Systems' : 'VoiceNet Telecom'}`;
  return { html: h, assunto };
}

/** O que, mudando, deixa o e-mail gerado desatualizado (a `assinaturaEmail()` da ficha). */
export function assinaturaDoEmail(S: FichaDaProposta): string {
  const e = S.email;
  return JSON.stringify([S.geral, S.prod, S.pbx, S.chat, S.ativ, S.vn, e.contato, e.saudacao, e.topicos, e.erp, txt(e.obs)]);
}

/** O pedido à IA quando há "Outras observações" (a `promptObs()` da ficha): o modelo montado e as instruções do vendedor. */
export function pedidoDasObservacoes(obs: string, html: string): string {
  return ['Você escreve o e-mail que acompanha uma proposta comercial da Ingline Systems (telefonia em nuvem e atendimento omnichannel). O e-mail é em português do Brasil e vai do vendedor para o cliente.',
    'Abaixo, entre <email> e </email>, está o e-mail montado no modelo da Ingline com os dados da ficha. Aplique a ele as instruções do vendedor que estão entre <instrucoes> e </instrucoes>. Regras:',
    '- Mude só o que as instruções pedem. O resto do texto, a ordem das partes, o tom cordial e a formatação ficam iguais.',
    '- Não invente valores, prazos, quantidades, nomes, números de proposta nem condições comerciais. Use só o que está no e-mail ou nas instruções, e não mude os valores e números que já estão no e-mail.',
    '- Se uma instrução depender de um dado que não foi informado (uma data, por exemplo), escreva <span class="ph">[o que falta]</span> no lugar.',
    '- Mantenha como estão os marcadores <span class="ph">[...]</span> que já existem.',
    '- Parágrafos novos no mesmo formato dos outros: <p style="margin:0 0 12px">...</p>. Título novo, se precisar, no mesmo formato dos títulos que já existem.',
    '- Responda só com o HTML completo do corpo do e-mail, sem explicações, sem comentários e sem ```.',
    '', '<instrucoes>', obs, '</instrucoes>', '', '<email>', html, '</email>'].join('\n');
}

// =====================================================================
//  A LIMPEZA DO E-MAIL QUE VOLTA DA IA (a limparHtmlEmail() da ficha, sem precisar do navegador)
// =====================================================================

const PERMITIDAS = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'span', 'ul', 'ol', 'li', 'div']);
/** tiradas com tudo o que têm dentro */
const FORA = new Set(['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'img', 'svg', 'math', 'template', 'form', 'input', 'button', 'textarea', 'select',
  'video', 'audio', 'canvas', 'noscript', 'base', 'title', 'head']);
const SEM_FECHO = new Set(['br', 'img', 'input', 'meta', 'link', 'base', 'embed']);
const atrSeguro = (v: string) => v.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Só as marcas simples do modelo do e-mail: p, br, b, strong, i, em, u, span (o amarelo é `class="ph"`), ul, ol, li e div; o
 * `style` sem `url()`, `expression`, `javascript:` nem `@import`. As outras marcas saem e o texto delas fica; o script, o
 * estilo, a imagem, o formulário e afins saem com o que têm dentro. Texto sem marca vira parágrafos.
 */
export function limparHtmlDoEmail(entrada: string): string {
  let t = String(entrada || '').trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```\s*$/, '').trim();
  t = t.replace(/^[\s\S]*?<email>/i, '').replace(/<\/email>[\s\S]*$/i, '').trim();
  if (!t) return '';
  if (!t.includes('<')) return t.split(/\n{2,}/).map((p) => Pp(esc(p.trim()).replace(/\n/g, '<br>'))).join('');
  const peca = /<!--[\s\S]*?(?:-->|$)|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;
  let saida = '';
  let pular: string | null = null;
  for (let m = peca.exec(t); m; m = peca.exec(t)) {
    const inteiro = m[0];
    if (pular) {
      if (new RegExp(`^</${pular}\\b`, 'i').test(inteiro)) pular = null;
      continue;
    }
    if (inteiro.startsWith('<!--')) continue;
    if (m[1]) {
      const nome = m[1].toLowerCase();
      const fecha = inteiro.startsWith('</');
      if (FORA.has(nome)) {
        if (!fecha && !SEM_FECHO.has(nome) && !/\/\s*>$/.test(inteiro)) pular = nome;
        continue;
      }
      if (!PERMITIDAS.has(nome)) continue;
      if (fecha) { if (!SEM_FECHO.has(nome)) saida += `</${nome}>`; continue; }
      const attrs: string[] = [];
      const at = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      for (let a = at.exec(m[2] ?? ''); a; a = at.exec(m[2] ?? '')) {
        const n = a[1]!.toLowerCase(), v = a[2] ?? a[3] ?? a[4] ?? '';
        if (n === 'style' && !/url\s*\(|expression|javascript:|@import/i.test(v)) attrs.push(`style="${atrSeguro(v)}"`);
        else if (n === 'class' && nome === 'span' && v === 'ph') attrs.push('class="ph"');
      }
      saida += `<${nome}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`;
      continue;
    }
    saida += inteiro === '<' ? '&lt;' : inteiro;
  }
  return saida.trim();
}

// =====================================================================
//  AS PROPOSTAS GUARDADAS (o quadro, as versões, a ligação com a negociação)
// =====================================================================

/** As colunas do quadro das propostas (11/12, o Luan: "ou ela fica lá em stand-by… como se fosse arquivos, propostas geradas, ou eu vou ter a opção de já relacionar ela com um card da aba de comercial"). */
export const COLUNAS_DAS_PROPOSTAS = ['rascunho', 'gerada', 'comercial'] as const;
export type ColunaDaProposta = (typeof COLUNAS_DAS_PROPOSTAS)[number];
export const NOME_DA_COLUNA_DA_PROPOSTA: Record<ColunaDaProposta, { titulo: string; dica: string }> = {
  rascunho: { titulo: 'Rascunhos', dica: 'Sendo preenchidas, ainda sem PDF.' },
  gerada: { titulo: 'Geradas', dica: 'O PDF saiu e a proposta fica guardada aqui, em espera.' },
  comercial: { titulo: 'No Comercial', dica: 'Ligadas a uma negociação: estão na parte Propostas do card.' },
};
/** A coluna sai do que a proposta tem: sem versão é rascunho; ligada a uma negociação, No Comercial. */
export const colunaDaProposta = (p: { versoes: number; negociacaoId: string | null }): ColunaDaProposta =>
  p.negociacaoId ? 'comercial' : p.versoes > 0 ? 'gerada' : 'rascunho';

/** O número que identifica a proposta (o mesmo número é a mesma proposta): sem espaços nas pontas e sem diferença de maiúscula. */
export const chaveDoNumeroDaProposta = (n: string) => txt(n).toUpperCase().replace(/\s+/g, ' ');

/** Gravar a ficha (o rascunho): a ficha inteira, como a tela tem. */
export const PropostaGravarSchema = z.object({ ficha: FichaDaPropostaSchema });
export type PropostaGravar = z.infer<typeof PropostaGravarSchema>;
/** Criar: a ficha e, pela Nova proposta do card (2.6.1), a negociação em que ela já nasce ligada. */
export const CriarPropostaSchema = PropostaGravarSchema.extend({ negociacaoId: z.string().min(1).nullish().transform((v) => v ?? null) });
export type CriarProposta = z.infer<typeof CriarPropostaSchema>;

/**
 * Ligar a uma negociação (2.6.1, decisão 0075): só qual. As propostas ficam na parte Propostas do card; o campo de arquivo
 * do card saiu (o `campoId` de quem ainda manda é ignorado).
 */
export const LigarPropostaSchema = z.object({ negociacaoId: z.string().min(1) });
export type LigarProposta = z.infer<typeof LigarPropostaSchema>;

// ---------- os dados do cliente na Nova proposta (2.6.5, decisão 0079) ----------

const CAMPOS_DO_CLIENTE = ['cliente', 'razao', 'cnpj', 'endereco', 'email_com', 'email_fin'] as const;
/**
 * O que é do cliente, e não da proposta (o Luan, 29/12: "independente de quantas propostas eu construir, ele vai ficar igual…
 * no momento que eu gerar uma nova proposta, ele já tem que estar ali preenchido. Se eu quiser trocar, eu troco").
 */
export type DadosDoCliente = Pick<FichaDaProposta['geral'], (typeof CAMPOS_DO_CLIENTE)[number]>;
/** De onde eles podem vir: uma proposta (o número dela), o cadastro ou só o nome que está na negociação. */
export type FonteDoCliente = { numero: string | null; cadastro?: boolean; dados: DadosDoCliente };
/** Os dados prontos para a ficha, com a origem (a tela diz de onde vieram). */
export type ClienteParaAFicha = { dados: DadosDoCliente; origem: 'proposta' | 'cadastro' | 'negociacao'; numero: string | null };

/** Só os campos do cliente de uma ficha. */
export const dadosDoClienteDaFicha = (g: FichaDaProposta['geral']) => Object.fromEntries(CAMPOS_DO_CLIENTE.map((c) => [c, txt(g[c])])) as DadosDoCliente;
/** A ficha ainda não tem os dados do cliente: no máximo, o nome curto. */
export const semDadosDoCliente = (d: DadosDoCliente) => CAMPOS_DO_CLIENTE.every((c) => c === 'cliente' || !txt(d[c]));

/**
 * O cadastro do cliente virando os dados da ficha: o CNPJ só quando o dígito confere, e o e-mail do contato do Financeiro. A razão
 * social igual ao nome não é a do contrato: fica vazia, e a ficha cobra.
 */
export function dadosDoCadastro(c: { nome: string; razao: string; cnpj: string; endereco: string | null; contatos: Array<{ cargo: string | null; email: string | null }> }): DadosDoCliente {
  return {
    cliente: c.nome, razao: paraBusca(c.razao) === paraBusca(c.nome) ? '' : c.razao, cnpj: cnpjDaPropostaValido(c.cnpj) ? cnpjComMascara(c.cnpj) : '',
    endereco: c.endereco ?? '', email_com: '', email_fin: c.contatos.find((x) => x.email && paraBusca(x.cargo).startsWith('financeir'))?.email ?? '',
  };
}

type ChavesDaEmpresa = { cnpj: string; razao: string; cliente: string };
const chavesDaEmpresa = (d: DadosDoCliente): ChavesDaEmpresa => ({ cnpj: cnpjDaPropostaLimpo(d.cnpj), razao: paraBusca(d.razao), cliente: paraBusca(d.cliente) });
/** A mesma empresa: pelo CNPJ, quando as duas têm; senão, pela razão social ou pelo nome curto. */
const mesmaEmpresa = (a: ChavesDaEmpresa, b: ChavesDaEmpresa) =>
  (a.cnpj && b.cnpj ? a.cnpj === b.cnpj : (!!a.razao && a.razao === b.razao) || (!!a.cliente && a.cliente === b.cliente));

/**
 * Os dados do cliente, das fontes na ordem (a proposta mais nova primeiro, o cadastro depois): vale a primeira que tem a razão
 * social ou o CNPJ, e o que está vazio nela vem das outras da mesma empresa. Duas empresas nunca se misturam.
 */
export function juntarDadosDoCliente(fontes: FonteDoCliente[]): ClienteParaAFicha | null {
  const base = fontes.find((f) => txt(f.dados.razao) || txt(f.dados.cnpj)) ?? fontes[0];
  if (!base) return null;
  const dados = { ...base.dados }, chaves = chavesDaEmpresa(base.dados);
  for (const f of fontes) {
    if (f === base || !mesmaEmpresa(chaves, chavesDaEmpresa(f.dados))) continue;
    for (const c of CAMPOS_DO_CLIENTE) if (!txt(dados[c])) dados[c] = f.dados[c];
  }
  return { dados, origem: base.numero ? 'proposta' : base.cadastro ? 'cadastro' : 'negociacao', numero: base.numero };
}

/** Os clientes para escolher na ficha enquanto a pessoa escreve: um por empresa, pelo nome, pela razão social ou pelo CNPJ. */
export function clientesParaEscolher(fontes: FonteDoCliente[], busca: string, max = 8): ClienteParaAFicha[] {
  const empresas: Array<{ fontes: FonteDoCliente[]; chaves: ChavesDaEmpresa[] }> = [];
  for (const f of fontes) {
    if (semDadosDoCliente(f.dados)) continue;
    const k = chavesDaEmpresa(f.dados);
    const ja = empresas.find((e) => e.chaves.some((x) => mesmaEmpresa(x, k)));
    if (ja) { ja.fontes.push(f); ja.chaves.push(k); } else empresas.push({ fontes: [f], chaves: [k] });
  }
  const q = paraBusca(busca), cnpj = cnpjDaPropostaLimpo(busca);
  return empresas
    .filter((e) => e.chaves.some((k) => `${k.cliente} ${k.razao}`.includes(q) || (cnpj.length >= 3 && k.cnpj.includes(cnpj))))
    .slice(0, max).map((e) => juntarDadosDoCliente(e.fontes)!);
}

// ---------- a proposta feita fora, anexada (2.6.1, decisão 0075) ----------

/** De onde veio a proposta: gerada no Gestão, ou feita fora e anexada (sem ficha, sem Gerar). */
export const ORIGENS_DA_PROPOSTA = ['gestao', 'fora'] as const;
export type OrigemDaProposta = (typeof ORIGENS_DA_PROPOSTA)[number];
/** Até quanto cada arquivo anexado pode ter (20 MB), e até quantos de uma vez. */
export const MAX_BYTES_DO_ANEXO_DA_PROPOSTA = 20 * 1024 * 1024;
export const MAX_ANEXOS_DA_PROPOSTA = 4;
/** Um arquivo que chega (o nome e o conteúdo em data URL ou base64); o tamanho e o tipo são conferidos no servidor. */
const AnexoDaPropostaSchema = z.object({ nome: z.string().trim().min(1).max(200), conteudo: z.string().min(1).max(28_500_000) });
const ArquivosAnexadosSchema = z.array(AnexoDaPropostaSchema).min(1, 'Escolha o arquivo da proposta').max(MAX_ANEXOS_DA_PROPOSTA, `Até ${MAX_ANEXOS_DA_PROPOSTA} arquivos de uma vez`);
/** Anexar a proposta feita fora: o número (o nome dela, como as outras), o cliente, o total por mês (como está escrito nela). */
export const AnexarPropostaSchema = z.object({
  numero: z.string().trim().min(1, 'Escreva o número da proposta').max(60),
  cliente: z.string().trim().max(120).default(''),
  totalMensal: z.string().trim().max(40).default(''),
  negociacaoId: z.string().min(1).nullish().transform((v) => v ?? null),
  arquivos: ArquivosAnexadosSchema,
});
export type AnexarProposta = z.infer<typeof AnexarPropostaSchema>;
/** A versão nova de uma feita fora: os arquivos e o total por mês dela. */
export const NovaVersaoAnexadaSchema = z.object({ totalMensal: z.string().trim().max(40).default(''), arquivos: ArquivosAnexadosSchema });
export type NovaVersaoAnexada = z.infer<typeof NovaVersaoAnexadaSchema>;

// ---------- o arquivo da pessoa no lugar do de uma versão (2.6.5, decisão 0080) ----------

/** O arquivo que entra no lugar e, se mudaram, o total por mês e a ativação como estão nele (vazio: ficam os que estavam). */
export const SubstituirArquivoSchema = z.object({
  arquivo: AnexoDaPropostaSchema, totalMensal: z.string().trim().max(40).default(''), ativacao: z.string().trim().max(40).default(''),
});
export type SubstituirArquivo = z.infer<typeof SubstituirArquivoSchema>;
/** O nome dele na versão: na gerada, o de sempre (o cliente recebe a proposta com o nome dela); na feita fora, o do arquivo novo. */
export const nomeDoSubstituto = (origem: OrigemDaProposta, deAntes: string, enviado: string, tipo: 'pdf' | 'docx') =>
  (origem === 'fora' ? enviado : `${deAntes.replace(/\.(pdf|docx)$/i, '')}.${tipo}`);

/** Os valores do resumo que uma troca mudou, como eram antes (nulo: não havia), para o Voltar ao original */
export type ValoresDeAntes = Partial<Record<'total_mensal' | 'ativacao', string | null>>;
/** O resumo da versão com o total e a ativação do arquivo novo, e como eram os que mudaram (de uma troca para a outra, valem os primeiros). */
export function trocarValores(resumo: ResumoDoGerador, d: { totalMensal: string; ativacao: string }, antes: ValoresDeAntes = {}): { resumo: ResumoDoGerador; valores: ValoresDeAntes } {
  const novos = { ...(d.totalMensal ? { total_mensal: d.totalMensal } : {}), ...(d.ativacao ? { ativacao: d.ativacao } : {}) };
  const mudaram = (Object.keys(novos) as Array<keyof ValoresDeAntes>).filter((k) => novos[k] !== resumo[k]);
  return { resumo: { ...resumo, ...novos }, valores: { ...Object.fromEntries(mudaram.map((k) => [k, resumo[k] ?? null])), ...antes } };
}
/** O resumo de volta ao que era, só no que a troca mudou. */
export function voltarValores(resumo: ResumoDoGerador, valores: ValoresDeAntes): ResumoDoGerador {
  const volta = { ...resumo };
  for (const [k, v] of Object.entries(valores) as Array<[keyof ValoresDeAntes, string | null]>) { if (v === null) delete volta[k]; else volta[k] = v; }
  return volta;
}

/** O tipo do arquivo anexado, pelo começo dele: o PDF começa com "%PDF"; o Word (.docx) é um zip com o nome .docx. Outro: nulo. */
export function tipoDoArquivoAnexado(nome: string, inicio: Uint8Array): 'pdf' | 'docx' | null {
  const b = (i: number) => inicio[i] ?? -1;
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return 'pdf';
  if (b(0) === 0x50 && b(1) === 0x4b && b(2) === 0x03 && b(3) === 0x04 && /\.docx$/i.test(nome.trim())) return 'docx';
  return null;
}

/** Um arquivo de uma versão: na gerada, o PDF com a proposta e o contrato (um da Ingline e, com os documentos dela, um da VoiceNet); na feita fora, o PDF ou o .docx anexado. */
export type ArquivoDaProposta = {
  id: string; nome: string; tipo: 'pdf' | 'docx'; empresa: 'Ingline' | 'VoiceNet'; bytes: number; url: string;
  /** a pessoa pôs um arquivo dela no lugar deste (2.6.5): quem, quando e o nome que ele tinha; o original fica guardado */
  troca?: { por: string | null; em: string; enviado: string };
};
/** O resumo que o script imprime (as chaves que a tela usa; o resto fica guardado). */
export type ResumoDoGerador = {
  modelo_contrato?: string; paginas_proposta?: number; paginas_contrato?: number; contrato_layout?: string; contrato_palavras_conferidas?: number;
  total_mensal?: string; ativacao?: string; avisos?: string[];
  voicenet?: { total_mensal?: string; ativacao?: string; paginas_proposta?: number; paginas_contrato?: number };
};
export type VersaoDaProposta = {
  id: string; n: number; em: string; por: string | null;
  resumo: ResumoDoGerador; arquivos: ArquivoDaProposta[];
  /** a versão do gerador (o começo do sha256 dele) */
  gerador: string;
  /** o contrato saiu no layout do Word: o Chrome falhou no servidor (o aviso em destaque) */
  layoutAntigo: boolean;
};
/** A negociação ligada, como o quadro mostra. */
export type NegociacaoDaProposta = { id: string; codigo: string; titulo: string; empresa: string | null; etapa: string | null; resultado: 'ganho' | 'perdido' | null };
export type PropostaNaLista = {
  id: string; numero: string; cliente: string; produtos: string[]; coluna: ColunaDaProposta;
  /** gerada no Gestão, ou feita fora e anexada (2.6.1) */
  origem: OrigemDaProposta;
  /** o total mensal da última versão (como o script escreveu) ou, sem versão, o que a ficha soma */
  totalMensal: string | null; versao: number; alteradaEm: string; criadaPor: string | null;
  negociacao: NegociacaoDaProposta | null;
};
export type Proposta = PropostaNaLista & {
  ficha: FichaDaProposta;
  versoes: VersaoDaProposta[];
  email: (EmailDaProposta & { assinatura: string; ia: boolean }) | null;
};
/** Uma proposta na parte Propostas do card (2.6.1): a da lista e os arquivos da última versão. */
export type PropostaDoCard = PropostaNaLista & { arquivos: ArquivoDaProposta[] };
/** Uma negociação que dá para ligar: as abertas dos painéis de Vendas que a pessoa vê. */
export type NegociacaoParaLigar = NegociacaoDaProposta & { painel: string };
