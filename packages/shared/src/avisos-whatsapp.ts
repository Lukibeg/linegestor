/**
 * O AVISO DO PORTAL PELO WHATSAPP OFICIAL (Patch 2.6.6, decisão 0081).
 *
 * O pedido do Luan (30/12): "eu vou criar um template só para aviso (…) por favor, acesse o link abaixo e você será direcionado
 * para a novidade. E aí, quando a pessoa clicar o link, já vai ser o link da novidade ali dentro". Cada aviso tem uma página no
 * portal (`/portal/aviso/<codigo>`), e quem publica escolhe o número e o modelo aprovado, lidos do LineChat.
 *
 * Aqui ficam as contas que a tela, o servidor e a prévia fazem igual: o que vai em cada variável do modelo, o link (no texto ou no
 * botão) e a mensagem como ela chega. O pedido (`WhatsAppDoAvisoSchema`) mora com o do aviso, em `portal.ts`.
 *
 * No LineChat, a variável é um nome entre colchetes: `[LINK]`. No link de um botão ela só pode ser o fim do endereço, então vai só o
 * que vem depois da parte fixa.
 */
import { paraBusca } from './formatos.js';
import { textoDoModelo, valorDaVariavel, type ModeloDoLineChat } from './atendimento.js';

/** A página do aviso no portal, que é o link da mensagem: quem não está logado entra e cai nela. */
export const caminhoDoAviso = (codigo: string) => `/portal/aviso/${codigo}`;

/** O que pode ir numa variável do modelo, além de um texto fixo. */
export const MARCADORES_DO_AVISO = ['link', 'nome', 'contato', 'cliente', 'titulo', 'texto'] as const;
export type MarcadorDoAviso = (typeof MARCADORES_DO_AVISO)[number];
export const NOME_DO_MARCADOR_DO_AVISO: Record<MarcadorDoAviso, string> = {
  link: 'o link do aviso', nome: 'o primeiro nome do contato', contato: 'o nome inteiro do contato', cliente: 'a empresa', titulo: 'o título do aviso', texto: 'o texto do aviso',
};
export type DadosDoAviso = { link: string; contato?: string | null; cliente?: string | null; titulo: string; texto?: string | null };
/**
 * O texto pronto para cadastrar no LineChat, escolhido pelo Luan (30/12, "a 1 ficou ótima"): o primeiro ele não gostou, e o segundo
 * ficou "muito seco". Chama a pessoa pelo nome, diz do que se trata antes de pedir o clique e serve para qualquer aviso. A parte de responder é também
 * para quem ainda não tem o login do portal; e o WhatsApp não aprova um texto que termina numa variável.
 */
export const MODELO_SUGERIDO = `Olá, [NOME]! Tudo bem? 😊

Aqui é a equipe da Ingline. Passando para te deixar por dentro de algo importante:

📢 *[TITULO]*

Preparamos uma página no portal do cliente contando tudo direitinho. É só tocar no link:
[LINK]

Se ainda não tem acesso ao portal, ou se ficou alguma dúvida, responda por aqui mesmo. Vai ser um prazer te ajudar!

Um abraço,
Equipe Ingline 💙`;

/** Como se chama a pessoa: o primeiro nome, com o "Dr." quando tem, e sem as letras todas maiúsculas do cadastro. */
export function primeiroNome(nome: string): string {
  const palavras = nome.trim().split(/\s+/).map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '')).filter(Boolean);
  const como = (p: string) => (p.length > 2 && p === p.toLocaleUpperCase('pt-BR') ? p[0]! + p.slice(1).toLocaleLowerCase('pt-BR') : p[0]!.toLocaleUpperCase('pt-BR') + p.slice(1));
  return palavras.slice(0, /^(dra?|sra?|profa?|eng[ao]?)\.?$/i.test(palavras[0] ?? '') ? 2 : 1).map(como).join(' ');
}

/** O nome da variável → o que vai nela: um marcador (`{link}`), um texto fixo, ou os dois juntos. */
export type VariaveisEscolhidas = Record<string, string>;

type Modelo = Pick<ModeloDoLineChat, 'texto' | 'rodape' | 'variaveis' | 'cabecalho' | 'botoes'>;
type Botao = ModeloDoLineChat['botoes'][number];

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** O valor escolhido para uma variável (o nome não liga para maiúscula: o LineChat também não). */
const valorDe = (variaveis: VariaveisEscolhidas, nome: string) => Object.entries(variaveis).find(([k]) => igual(k, nome))?.[1]?.trim() ?? '';
const cita = (texto: string | null | undefined, nome: string) => [...(texto ?? '').matchAll(/\[\s*([^[\]]+?)\s*\]|\{\{\s*([^{}]+?)\s*\}\}/g)].some((m) => igual(m[1] ?? m[2]!, nome));

/** O botão em cujo link a variável está (nulo: ela está no texto ou no cabeçalho). */
export function variavelNoBotao(m: Modelo, nome: string): Botao | null {
  if (cita(m.texto, nome) || cita(m.cabecalho, nome)) return null;
  return m.botoes.find((b) => cita(b.url, nome)) ?? null;
}
/** A parte fixa do link de um botão: "https://…/portal/aviso/[codigo]" → "https://…/portal/aviso/". */
const parteFixa = (b: Botao) => (b.url ?? '').replace(/(\[|\{\{).*$/s, '');

/**
 * O que vai em cada variável quando o modelo é escolhido: pelo nome dela (nome, empresa, título, aviso, link…). A do botão é
 * sempre o link; a única do modelo, com um nome que não diz nada, também. O que não dá para saber fica vazio, para a pessoa
 * escolher. `antes`: o que ela já tinha escolhido (na mesma tela, ou no aviso anterior), que continua.
 */
export function valoresSugeridosNoAviso(m: Modelo, antes: VariaveisEscolhidas = {}): VariaveisEscolhidas {
  return Object.fromEntries(m.variaveis.map((nome) => {
    const ja = valorDe(antes, nome);
    if (ja) return [nome, ja];
    if (variavelNoBotao(m, nome)) return [nome, '{link}'];
    const n = paraBusca(nome).replace(/[^a-z0-9]/g, '');
    if (/(link|url|endereco|acesse|site|pagina)/.test(n)) return [nome, '{link}'];
    if (/^(nome|primeironome|clientenome)/.test(n) || n.includes('contato')) return [nome, '{nome}'];
    if (/(titulo|assunto)/.test(n)) return [nome, '{titulo}'];
    if (/(texto|mensagem|aviso|novidade|atualiza|descri|detalhe|informa|comunicado)/.test(n)) return [nome, '{texto}'];
    if (/(empresa|cliente)/.test(n)) return [nome, '{cliente}'];
    return [nome, m.variaveis.length === 1 ? '{link}' : ''];
  }));
}

/** Troca os marcadores pelo que vale para esta pessoa. Sem o texto do aviso, vai o título (a variável nunca fica vazia). */
function preencher(valor: string, v: DadosDoAviso): string {
  const de: Record<MarcadorDoAviso, string> = { link: v.link, nome: primeiroNome(v.contato ?? ''), contato: v.contato?.trim() ?? '', cliente: v.cliente?.trim() ?? '', titulo: v.titulo.trim(), texto: v.texto?.trim() || v.titulo.trim() };
  return valor.replace(/\{(link|nome|contato|cliente|titulo|texto)\}/g, (_, k: MarcadorDoAviso) => de[k]);
}

/**
 * O `parameters` do envio para uma pessoa. A variável do texto vai como o WhatsApp aceita (sem quebra de linha e nunca vazia); a do
 * botão com o link leva só o que vem depois da parte fixa.
 */
export function parametrosDoAviso(m: Modelo, variaveis: VariaveisEscolhidas, valores: DadosDoAviso): Record<string, string> {
  return Object.fromEntries(m.variaveis.map((nome) => {
    const cheio = preencher(valorDe(variaveis, nome), valores);
    const botao = variavelNoBotao(m, nome);
    const fixa = botao ? parteFixa(botao) : '';
    return [nome, valorDaVariavel(botao && fixa && cheio.startsWith(fixa) ? cheio.slice(fixa.length) : cheio)];
  }));
}

export type MensagemDoModelo = { cabecalho: string | null; texto: string; rodape: string | null; botoes: Array<{ texto: string; url: string | null }> };
/** A mensagem como ela chega para uma pessoa (a prévia da tela). */
export function mensagemDoAvisoPeloModelo(m: Modelo, variaveis: VariaveisEscolhidas, valores: DadosDoAviso): MensagemDoModelo {
  const p = parametrosDoAviso(m, variaveis, valores);
  return {
    cabecalho: m.cabecalho ? textoDoModelo(m.cabecalho, p) : null, texto: textoDoModelo(m.texto, p), rodape: m.rodape,
    botoes: m.botoes.map((b) => ({ texto: b.texto, url: b.url ? textoDoModelo(b.url, p) : null })),
  };
}

/** Por que o aviso ainda não pode sair com este modelo (nulo: pode): uma variável sem nada, ou o botão que abre outro endereço. */
export function problemaDoAvisoPeloModelo(m: Modelo, variaveis: VariaveisEscolhidas, link: string): string | null {
  for (const nome of m.variaveis) {
    const valor = valorDe(variaveis, nome);
    if (!valor) return `Diga o que vai em [${nome}].`;
    const botao = variavelNoBotao(m, nome);
    if (botao && valor.includes('{link}') && !link.startsWith(parteFixa(botao))) {
      return `O botão "${botao.texto}" do modelo abre outro endereço (${parteFixa(botao)}). No LineChat, o link dele tem de ser ${link.replace(/[^/]*$/, '')}[${nome}].`;
    }
  }
  return null;
}

/** A mensagem leva o link do aviso? Sem ele, a pessoa recebe e não tem onde clicar. */
export const levaOLink = (m: Modelo, variaveis: VariaveisEscolhidas) => m.variaveis.some((nome) => valorDe(variaveis, nome).includes('{link}'));
