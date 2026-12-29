/**
 * A IA nas Propostas do Comercial (2.6.1, decisão 0074): o que o servidor e a prévia dividem.
 *
 *  - o **Preencher com IA** (o PROMPT do pacote, §7): o Luan cola um texto (o CNPJ, a razão social, o endereço, o que o cliente
 *    pediu) e a IA devolve os campos da ficha em JSON; a tela preenche e destaca. O que não está no texto fica vazio, sem inventar.
 *    O número da proposta é sempre ele quem escreve.
 *  - o **mudar_ficha** da conversa: a IA muda campos da ficha pelo nome ("pbx.ramais"), para a ficha e o PDF não se desencontrarem.
 *  - a **conversa com a IA** (o pedido do Luan, 18/12: "eu quero que ela possa alterar qualquer coisa… inclusive a estrutura de como
 *    é feita a proposta"): os tipos da conversa e o que a tela mostra.
 */
import { z } from 'zod';
import { cnpjNaMascara, FichaDaPropostaSchema, type ArquivoDaProposta, type FichaDaProposta } from './propostas.js';
import { tipoDoRecibo } from './recibo.js';

// =====================================================================
//  OS CAMPOS DA FICHA (para o Preencher com IA e o mudar_ficha)
// =====================================================================

type Secao = 'geral' | 'prod' | 'pbx' | 'chat' | 'ativ' | 'vn';
export type CampoDaFicha = { campo: string; tipo: 'texto' | 'marcado'; descricao: string };

export const CAMPOS_DA_FICHA: CampoDaFicha[] = [
  { campo: 'geral.cliente', tipo: 'texto', descricao: 'nome curto do cliente (como ele é chamado no dia a dia)' },
  { campo: 'geral.razao', tipo: 'texto', descricao: 'razão social' },
  { campo: 'geral.cnpj', tipo: 'texto', descricao: 'CNPJ' },
  { campo: 'geral.endereco', tipo: 'texto', descricao: 'endereço completo, com bairro, cidade, UF e CEP' },
  { campo: 'geral.email_com', tipo: 'texto', descricao: 'e-mail de comunicações' },
  { campo: 'geral.email_fin', tipo: 'texto', descricao: 'e-mail financeiro' },
  { campo: 'geral.data', tipo: 'texto', descricao: 'data de emissão, AAAA-MM-DD' },
  { campo: 'prod.pbx', tipo: 'marcado', descricao: 'tem LinePBX (central telefônica em nuvem)' },
  { campo: 'prod.chat', tipo: 'marcado', descricao: 'tem LineChat (atendimento por WhatsApp e outros canais)' },
  { campo: 'prod.vn', tipo: 'marcado', descricao: 'tem SIP Trunk da VoiceNet (linhas, canais e DDRs)' },
  { campo: 'pbx.ramais', tipo: 'texto', descricao: 'LinePBX: licenças de ramal' },
  { campo: 'pbx.agentes', tipo: 'texto', descricao: 'LinePBX: licenças de agente (call center)' },
  { campo: 'pbx.servidores', tipo: 'texto', descricao: 'LinePBX: servidores em nuvem' },
  { campo: 'pbx.comodato', tipo: 'marcado', descricao: 'LinePBX: equipamentos em comodato' },
  { campo: 'pbx.eq_tel', tipo: 'texto', descricao: 'LinePBX: telefones IP em comodato' },
  { campo: 'pbx.eq_head', tipo: 'texto', descricao: 'LinePBX: headsets em comodato' },
  { campo: 'pbx.eq_gw', tipo: 'texto', descricao: 'LinePBX: gateways em comodato' },
  { campo: 'pbx.cheio', tipo: 'texto', descricao: 'LinePBX: mensalidade, valor cheio' },
  { campo: 'pbx.valor', tipo: 'texto', descricao: 'LinePBX: mensalidade com desconto' },
  { campo: 'chat.licencas', tipo: 'texto', descricao: 'LineChat: licenças de atendente' },
  { campo: 'chat.canais', tipo: 'texto', descricao: 'LineChat: canais de atendimento' },
  { campo: 'chat.cheio', tipo: 'texto', descricao: 'LineChat: mensalidade, valor cheio' },
  { campo: 'chat.valor', tipo: 'texto', descricao: 'LineChat: mensalidade com desconto' },
  { campo: 'ativ.cheio', tipo: 'texto', descricao: 'ativação do sistema (Ingline), valor cheio' },
  { campo: 'ativ.final', tipo: 'texto', descricao: 'ativação do sistema, valor com desconto' },
  { campo: 'ativ.parcelas', tipo: 'texto', descricao: 'ativação do sistema, parcelas' },
  { campo: 'ativ.isento', tipo: 'marcado', descricao: 'ativação do sistema isenta' },
  { campo: 'vn.canais', tipo: 'texto', descricao: 'SIP Trunk: canais simultâneos' },
  { campo: 'vn.ddr', tipo: 'texto', descricao: 'SIP Trunk: DDRs (números para a portabilidade)' },
  { campo: 'vn.cheio', tipo: 'texto', descricao: 'SIP Trunk: mensalidade, valor cheio' },
  { campo: 'vn.valor', tipo: 'texto', descricao: 'SIP Trunk: mensalidade com desconto' },
  { campo: 'vn.docs', tipo: 'marcado', descricao: 'gerar também a proposta e o contrato próprios da VoiceNet' },
  { campo: 'vn.numero', tipo: 'texto', descricao: 'número da proposta da VoiceNet' },
  { campo: 'vn.operadora', tipo: 'texto', descricao: 'operadora doadora (de onde vêm os números)' },
  { campo: 'vn.ativ_cheio', tipo: 'texto', descricao: 'ativação da VoiceNet, valor cheio' },
  { campo: 'vn.ativ_final', tipo: 'texto', descricao: 'ativação da VoiceNet, valor com desconto' },
  { campo: 'vn.parcelas', tipo: 'texto', descricao: 'ativação da VoiceNet, parcelas' },
  { campo: 'vn.isento', tipo: 'marcado', descricao: 'ativação da VoiceNet isenta' },
];
const POR_NOME = new Map(CAMPOS_DA_FICHA.map((c) => [c.campo, c]));

/** O pedido do Preencher com IA: as instruções (com a lista dos campos) e o texto colado. */
export function pedidoDoPreenchimento(texto: string): { sistema: string; texto: string } {
  const lista = CAMPOS_DA_FICHA.map((c) => `- ${c.campo} (${c.tipo === 'marcado' ? 'true ou false' : 'texto'}): ${c.descricao}`).join('\n');
  return {
    sistema: [
      'Você preenche a ficha de uma proposta comercial da Ingline Systems (telefonia em nuvem e atendimento omnichannel) a partir de um texto que o vendedor colou.',
      'Responda só com um objeto JSON, sem explicações e sem ```. As chaves são os nomes dos campos abaixo, como "geral.cnpj", e só os que o texto informa.',
      'Não invente: campo que não está no texto fica de fora. Copie valores e números exatamente como estão escritos no texto, sem arredondar nem reformatar.',
      'Marque um produto (prod.pbx, prod.chat, prod.vn) só quando o texto falar dele.',
      '',
      'Os campos:',
      lista,
    ].join('\n'),
    texto,
  };
}

export type CamposAplicados = { ficha: FichaDaProposta; preenchidos: string[]; ignorados: string[] };

/**
 * Os campos que a IA devolveu, na ficha: aceita `{"geral": {"cnpj": …}}` ou `{"geral.cnpj": …}`. Só campo que existe e do tipo
 * certo (número vira texto); vazio e nulo não mudam nada — a não ser na conversa (`limpar`), em que limpam o campo de texto (tirar
 * um desconto); o número da proposta nunca muda por aqui. O CNPJ ganha a máscara.
 */
export function aplicarCamposNaFicha(ficha: FichaDaProposta, campos: unknown, { limpar = false }: { limpar?: boolean } = {}): CamposAplicados {
  const nova = FichaDaPropostaSchema.parse(JSON.parse(JSON.stringify(ficha)));
  const preenchidos: string[] = [], ignorados: string[] = [];
  const pares: Array<[string, unknown]> = [];
  if (campos && typeof campos === 'object' && !Array.isArray(campos)) {
    for (const [k, v] of Object.entries(campos as Record<string, unknown>)) {
      if (k.includes('.')) pares.push([k, v]);
      else if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) pares.push([`${k}.${k2}`, v2]);
      else pares.push([k, v]);
    }
  }
  for (const [nome, v] of pares) {
    const vazio = v === null || v === undefined || v === '';
    if (vazio && !limpar) continue;
    const c = POR_NOME.get(nome);
    if (!c) { ignorados.push(nome); continue; }
    const [secao, chave] = nome.split('.') as [Secao, string];
    const alvo = nova[secao] as Record<string, unknown>;
    if (vazio) {
      if (c.tipo === 'texto') { alvo[chave] = ''; preenchidos.push(nome); }
      continue;
    }
    if (c.tipo === 'marcado') {
      if (typeof v !== 'boolean') { ignorados.push(nome); continue; }
      alvo[chave] = v;
    } else {
      if (typeof v !== 'string' && typeof v !== 'number') { ignorados.push(nome); continue; }
      const t = String(v).trim();
      if (!t) continue;
      alvo[chave] = nome === 'geral.cnpj' ? cnpjNaMascara(t) : t;
    }
    preenchidos.push(nome);
  }
  return { ficha: FichaDaPropostaSchema.parse(nova), preenchidos, ignorados };
}

const valorDoCampo = (f: FichaDaProposta, campo: string) => {
  const [secao, chave] = campo.split('.') as [Secao, string];
  return (f[secao] as Record<string, string | boolean>)[chave]!;
};

/** A ficha no pedido da conversa (2.6.5): cada campo com o nome que o mudar_ficha usa, o valor e o que é; os vazios, só os nomes. */
export function fichaParaAIa(ficha: FichaDaProposta): string {
  const cheios = CAMPOS_DA_FICHA.filter((c) => valorDoCampo(ficha, c.campo) !== '');
  const vazios = CAMPOS_DA_FICHA.filter((c) => valorDoCampo(ficha, c.campo) === '');
  return [
    ...cheios.map((c) => `${c.campo} = ${JSON.stringify(valorDoCampo(ficha, c.campo))} (${c.descricao})`),
    ...(vazios.length ? [`Vazios: ${vazios.map((c) => c.campo).join(', ')}`] : []),
  ].join('\n');
}

/** O que muda de uma ficha para a outra, campo a campo (2.6.5): o que um resultado ainda não aplicado mexeu na ficha salva. */
export function mudancasDaFicha(antes: FichaDaProposta, depois: FichaDaProposta): Array<{ campo: string; antes: string | boolean; depois: string | boolean }> {
  return CAMPOS_DA_FICHA.map((c) => ({ campo: c.campo, antes: valorDoCampo(antes, c.campo), depois: valorDoCampo(depois, c.campo) })).filter((m) => m.antes !== m.depois);
}

export const PreencherComIaSchema = z.object({ texto: z.string().trim().min(10, 'Cole o texto do cliente (o CNPJ, a razão social, o que ele pediu).').max(8000) });
export type PreencherComIa = z.infer<typeof PreencherComIaSchema>;
export type ResultadoDoPreenchimento = { campos: Record<string, string | boolean>; preenchidos: string[]; ignorados: string[] };

export const EmailComIaSchema = z.object({ html: z.string().min(1).max(60000), obs: z.string().trim().min(1).max(4000) });

// =====================================================================
//  A CONVERSA COM A IA
// =====================================================================

/** As imagens de um pedido (2.6.5): um print do que está errado, um exemplo, uma logo para pôr na proposta */
export const MAX_IMAGENS_DO_PEDIDO = 6;
export const MAX_BYTES_DA_IMAGEM_DO_PEDIDO = 5 * 1024 * 1024;
export const PedidoNaConversaSchema = z.object({
  texto: z.string().trim().min(3, 'Escreva o que a IA deve fazer.').max(6000, 'Longo demais (máximo 6.000 letras).'),
  /** PNG, JPG ou WEBP, em base64 */
  imagens: z.array(z.object({ nome: z.string().trim().min(1).max(200), conteudo: z.string().min(1).max(7_200_000) }))
    .max(MAX_IMAGENS_DO_PEDIDO, `Até ${MAX_IMAGENS_DO_PEDIDO} imagens por pedido.`).default([]),
});
export type PedidoNaConversa = z.infer<typeof PedidoNaConversaSchema>;
export type ImagemDoPedido = { id: string; nome: string; bytes: number; url: string };
/** O que impede a imagem de ir com o pedido, nas palavras para a pessoa; nulo, se pode ir. `inicio`: os primeiros bytes (o tipo de verdade). */
export function problemaDaImagemDoPedido(im: { nome: string; bytes: number; inicio: Uint8Array }): string | null {
  if (!tipoDoRecibo(im.inicio)?.startsWith('image/')) return `"${im.nome}" não é uma imagem que a IA lê (PNG, JPG ou WEBP).`;
  if (im.bytes > MAX_BYTES_DA_IMAGEM_DO_PEDIDO) return `"${im.nome}" passa de 5 MB. Mande uma menor.`;
  return null;
}

/** O que cada pedido da conversa pode estar fazendo (parado: a pessoa clicou em Parar). */
export const SITUACOES_DO_PEDIDO = ['trabalhando', 'pronto', 'respondido', 'erro', 'parado', 'aplicado', 'descartado', 'substituido'] as const;
export type SituacaoDoPedido = (typeof SITUACOES_DO_PEDIDO)[number];

export type PedidoDaConversa = {
  id: string;
  n: number;
  texto: string;
  /** as imagens que foram com o pedido (2.6.5) */
  imagens: ImagemDoPedido[];
  situacao: SituacaoDoPedido;
  /** o que a IA respondeu (o que fez, ou a resposta da pergunta) */
  resposta: string | null;
  /** os passos, em frases curtas, enquanto trabalha ("Lendo o gerador", "Gerando a proposta") */
  passos: string[];
  /** os arquivos que ela gerou (quando mudou alguma coisa) */
  arquivos: ArquivoDaProposta[];
  /** os arquivos do gerador que ficam diferentes do pacote, com este pedido */
  ajustes: string[];
  /** mudou a ficha (ela vai junto ao aplicar) */
  mudouFicha: boolean;
  resumo: { total_mensal?: string; ativacao?: string } | null;
  erro: string | null;
  /** a versão que ele virou, quando aplicado */
  versao: number | null;
  por: string | null;
  em: string;
  fim: string | null;
};

export const NOME_DA_SITUACAO_DO_PEDIDO: Record<SituacaoDoPedido, string> = {
  trabalhando: 'trabalhando', pronto: 'pronto para aplicar', respondido: 'respondido', erro: 'não deu certo', parado: 'parado',
  aplicado: 'aplicado', descartado: 'descartado', substituido: 'continuado no pedido seguinte',
};
