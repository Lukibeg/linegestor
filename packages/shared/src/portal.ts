/**
 * PORTAL DO CLIENTE (Patch 1.8, decisão 0040) — as regras que o servidor e a prévia usam iguais.
 *
 *  - quem entra: a pessoa ativa, com o login e a senha que o suporte criou (decisão 0045, Patch 1.9:
 *    o login não precisa ser e-mail; a senha fica no cofre, e a equipe vê e troca), de um cliente que
 *    está na base (com produto ativo, fora do arquivo e da lixeira). Saiu da base, perdeu o acesso na hora.
 *    E a equipe (decisão 0044, Patch 1.9): quem tem usuário ativo no Gestor entra com o mesmo
 *    e-mail e a mesma senha (e o código de 6 dígitos, se usa) e vê todos os tutoriais publicados.
 *  - o que cada cliente vê: os tutoriais publicados "Geral" e os dos produtos (e módulos) que ele
 *    tem ativos
 *  - o tutorial: título, resumo e o texto simples da base (passos, comandos, prints) com vídeo e
 *    arquivo para baixar
 *  - o link do tutorial (o número e o título sem acento) e as mensagens prontas para o WhatsApp
 */
import { z } from 'zod';
import { EmailDoContatoSchema, modoDoCampo, TelefoneSchema, TIPOS_DE_MARCAR, valorPreenchido, type CampoPersonalizado, type MarcasDosCampos, type ModoNoPortal, type ComentarioDoPortal, type EtapaPainel, type GrupoDeCampos, type ListasDosCampos, type TipoCampo, type TipoEtapa, type ValorDoCampo, type NumeroDoLineChat } from './atendimento.js';
import { diaLocal } from './atendimento-prazos.js';
import { somarDias } from './chamados.js';
import { numeroWhatsApp, paraBusca } from './formatos.js';
import { campoAparece, contaDoCampo, etapaEhDaParte, itensDoChecklist, modulosDoChecklist, nomeCompletoDoCampo, partesDoChamado, type CamposComAnexo } from './implantacao.js';
import { printsDoTexto } from './base.js';
import { mesCurto, somarMeses } from './relatorios.js';
import { PaginacaoSchema } from './schemas.js';

// ---------- os arquivos ----------

const MB = 1024 * 1024;
/** Print no meio do texto (o navegador já reduz), arquivo para baixar e vídeo. */
export const LIMITES_PORTAL = { imagem: 5 * MB, arquivo: 20 * MB, video: 300 * MB } as const;
/** Só imagem que o navegador desenha sem rodar nada (nunca SVG). */
export const TIPOS_IMAGEM_PORTAL = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
/** MP4 toca em todo lugar; WebM e o .mov do iPhone também são aceitos. */
export const TIPOS_VIDEO_PORTAL = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const TIPOS_ARQUIVO_PORTAL = ['imagem', 'video', 'arquivo'] as const;
export type TipoArquivoPortal = (typeof TIPOS_ARQUIVO_PORTAL)[number];
/** Um arquivo de um tutorial ou de uma notícia. `url` é relativa à API; na prévia, é o próprio arquivo embutido. */
export type ArquivoDoPortal = { id: string; tipo: TipoArquivoPortal; nome: string; mimeType: string; tamanho: number; url: string };

/** O que está errado com o arquivo (null = pode subir). */
export function problemaDoArquivo(tipo: TipoArquivoPortal, mime: string, bytes: number): string | null {
  const limite = LIMITES_PORTAL[tipo];
  if (bytes <= 0) return 'O arquivo está vazio.';
  if (bytes > limite) return `Arquivo grande demais: o limite é ${Math.round(limite / MB)} MB.`;
  if (tipo === 'imagem' && !(TIPOS_IMAGEM_PORTAL as readonly string[]).includes(mime)) return 'No meio do texto só entra imagem PNG, JPG, WEBP ou GIF.';
  if (tipo === 'video' && !(TIPOS_VIDEO_PORTAL as readonly string[]).includes(mime)) return 'Vídeo em MP4 (o melhor), WebM ou MOV.';
  return null;
}

// ---------- o tutorial ----------

export const SITUACOES_TUTORIAL = ['rascunho', 'publicado'] as const;

/**
 * O que é o texto (08/12): o tutorial (o passo a passo) ou a notícia — o feed do Início do portal, no lugar do "Em destaque"
 * (o Luan: "uma espécie de feed de notícias que a gente vai publicando como atualizações, alguma notícia ou matéria"). Os dois
 * são o mesmo texto (o editor, os prints, o vídeo, quem vê, o rascunho, a lixeira); a notícia não entra na lista nem na busca
 * dos tutoriais, nem no "Isso resolveu?".
 */
export const TIPOS_DE_ARTIGO_DO_PORTAL = ['tutorial', 'noticia'] as const;
export type TipoDeArtigoDoPortal = (typeof TIPOS_DE_ARTIGO_DO_PORTAL)[number];
/** Quantas notícias o Início mostra (as mais recentes); as outras, em "Ver todas". */
export const NOTICIAS_NO_INICIO = 3;

export const TutorialGravarSchema = z.object({
  titulo: z.string().trim().min(3, 'Escreva o título do jeito que o cliente procuraria ("Como transferir uma ligação")').max(160),
  /** uma frase: aparece na lista e no começo do tutorial */
  resumo: z.string().trim().max(300).nullable().optional(),
  texto: z.string().max(50_000).nullable().optional(),
  /** nulo = Geral (todos os clientes veem) */
  produtoId: z.string().min(1).nullable().optional(),
  /** nulo = o produto inteiro */
  moduloId: z.string().min(1).nullable().optional(),
  /** aparece em destaque na página inicial do portal */
  destaque: z.boolean().default(false),
  /** true = publicar (o cliente passa a ver); false = rascunho, só a equipe vê */
  publicar: z.boolean().default(false),
  /** o vídeo principal (1.9): fica no topo do tutorial, antes do passo a passo; nulo = sem */
  videoPrincipalId: z.string().min(1).nullable().optional(),
  /** o tópico (2.6): um da lista do produto; nulo = sem tópico ("Outros"); sem o campo, ao atualizar, fica como estava */
  topicoId: z.string().min(1).nullable().optional(),
  /** a versão que a pessoa abriu: se outra pessoa salvou no meio, o servidor avisa */
  versao: z.number().int().min(0).optional(),
  /** tutorial ou notícia (08/12): só vale ao criar — o tutorial não vira notícia depois */
  tipo: z.enum(TIPOS_DE_ARTIGO_DO_PORTAL).default('tutorial'),
  /** a notícia só para supervisores (2.6.6, decisão 0084); no tutorial não vale. Sem o campo, ao atualizar, fica como estava */
  soSupervisores: z.boolean().optional(),
});
export type TutorialGravar = z.infer<typeof TutorialGravarSchema>;

export const TutoriaisListarSchema = PaginacaoSchema.extend({
  q: z.string().trim().max(200).optional(),
  /** o id do produto, ou "geral" */
  produto: z.string().optional(),
  situacao: z.enum(['todos', 'publicados', 'rascunhos']).default('todos'),
  /** os tutoriais ou as notícias (08/12) */
  tipo: z.enum(TIPOS_DE_ARTIGO_DO_PORTAL).default('tutorial'),
});
export type TutoriaisListarQuery = z.infer<typeof TutoriaisListarSchema>;

/** O que falta para publicar (null = pode). Só o vídeo principal também basta. */
export function faltaParaPublicarTutorial(
  t: { titulo: string; texto?: string | null; resumo?: string | null; videoPrincipal?: string | null },
  tipo: TipoDeArtigoDoPortal = 'tutorial',
): string | null {
  if (!t.titulo.trim()) return 'Escreva o título antes de publicar.';
  if (!(t.texto ?? '').trim() && !(t.resumo ?? '').trim() && !t.videoPrincipal) {
    return tipo === 'noticia' ? 'Para publicar, escreva o texto da notícia (ou ponha um vídeo).' : 'Para publicar, escreva o passo a passo (ou ponha um vídeo).';
  }
  return null;
}

// 2.6.1 (14/12): o "tutorialValePara" (o tutorial só para quem tem o produto e o módulo) saiu — todo cliente vê todos os
// tutoriais e notícias publicados, de todos os produtos: "é como uma forma de divulgar". O produto e o tópico só organizam.

// ---------- o link ----------

/** "Como transferir uma ligação?" → "como-transferir-uma-ligacao" */
export function slugDoTitulo(titulo: string): string {
  return paraBusca(titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/g, '') || 'tutorial';
}

/** O caminho do tutorial no portal: /portal/a/12-como-transferir-uma-ligacao */
export const caminhoDoTutorial = (numero: number, titulo: string) => `/portal/a/${numero}-${slugDoTitulo(titulo)}`;
/** O caminho da notícia no portal (08/12): /portal/noticias/14-o-relatorio-chegou */
export const caminhoDaNoticia = (numero: number, titulo: string) => `/portal/noticias/${numero}-${slugDoTitulo(titulo)}`;
export const caminhoDoArtigo = (tipo: TipoDeArtigoDoPortal, numero: number, titulo: string) => (tipo === 'noticia' ? caminhoDaNoticia(numero, titulo) : caminhoDoTutorial(numero, titulo));
/** A capa da notícia no feed (08/12): a primeira imagem do texto (o vídeo e o arquivo não contam). Sem imagem, o portal desenha a capa. */
export const capaDoTexto = (texto: string | null | undefined): string | null => printsDoTexto(texto)[0] ?? null;

/** "12-como-transferir…", "12" → 12; o resto do endereço é só enfeite (o título pode mudar). */
export function numeroDoCaminho(p: string | null | undefined): number | null {
  const m = /^(\d{1,7})(?:-.*)?$/.exec((p ?? '').trim());
  return m ? Number(m[1]) : null;
}

/** A mensagem pronta para mandar um tutorial pelo WhatsApp. */
export const mensagemDoTutorial = (titulo: string, link: string) => `Olá! Este passo a passo vai ajudar: *${titulo}*\n${link}`;

/**
 * A mensagem com o acesso (1.9, decisão 0045): o suporte criou o login e a senha e manda para a
 * pessoa — o acesso novo, ou a senha nova (`nova`).
 */
export function mensagemDoAcesso(d: { nome: string; portal: string; link: string; login: string; senha: string; nova?: boolean }): string {
  const primeiro = d.nome.trim().split(/\s+/)[0] ?? '';
  const abertura = d.nova ? `Sua senha nova da ${d.portal}:` : `Seu acesso à ${d.portal} está pronto.`;
  return `Olá${primeiro ? `, ${primeiro}` : ''}! ${abertura}\nEntre em: ${d.link}\nLogin: ${d.login}\nSenha: ${d.senha}`;
}

/** Link do WhatsApp com a mensagem pronta (a pessoa escolhe o contato). */
export const linkWhatsApp = (mensagem: string, numero?: string | null) => {
  const n = numero ? numeroWhatsApp(numero) : null;
  return `https://wa.me/${n ?? ''}?text=${encodeURIComponent(mensagem)}`;
};

// ---------- os acessos ----------

export const SenhaDoPortalSchema = z.string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres')
  .max(200, 'Senha comprida demais')
  .refine((s) => /\p{L}/u.test(s) && /\d/.test(s), 'Use letras e números na senha');

/**
 * O login do portal (1.9, decisão 0045): o que a pessoa digita para entrar — o e-mail dela ou um
 * nome, como "maria.souza". Em minúsculas, sem espaço e sem acento; único no portal inteiro.
 */
export const LoginDoPortalSchema = z.string().trim().toLowerCase()
  .min(3, 'O login precisa ter pelo menos 3 caracteres')
  .max(160, 'Login comprido demais')
  .regex(/^[a-z0-9][a-z0-9._@+-]*$/, 'No login vale letra sem acento, número, ponto, hífen, _ e @ — sem espaço');

const NomeDaPessoaSchema = z.string().trim().min(2, 'Escreva o nome da pessoa').max(120);
/**
 * Por onde os avisos chegam na pessoa do acesso (2.6.6, decisão 0083): o contato do cliente que é ela (`id`, escolhido na lista; nulo, ela foi
 * escrita à mão), o WhatsApp e o e-mail. Ficam nos Contatos do cliente (`acesso-contato.ts` diz em qual).
 */
export const ContatoNoAcessoSchema = z.object({ id: z.string().trim().max(60).nullish().transform((v) => v || null), whatsapp: TelefoneSchema, email: EmailDoContatoSchema });
export type ContatoNoAcesso = z.infer<typeof ContatoNoAcessoSchema>;
/**
 * Dar acesso: o nome, o login e a senha (o suporte escolhe os dois e passa para a pessoa), o WhatsApp e o e-mail dela. `supervisor` (decisão
 * 0084; o Luan, 31/12: "na criação eu defino se ele vai ser um supervisor ou n pq vai ter coisas que eu quero que apenas o supervisor receba").
 */
export const AcessoCriarSchema = z.object({ nome: NomeDaPessoaSchema, login: LoginDoPortalSchema, senha: SenhaDoPortalSchema, contato: ContatoNoAcessoSchema.optional(), supervisor: z.boolean().default(false) });
export type AcessoCriar = z.infer<typeof AcessoCriarSchema>;
export type AcessoCriarEntrada = z.input<typeof AcessoCriarSchema>;
/** Corrigir o nome, o login (a senha fica a mesma), o WhatsApp, o e-mail e se é supervisor. Sem `contato` ou sem `supervisor`, ficam como estão. */
export const AcessoCorrigirSchema = z.object({ nome: NomeDaPessoaSchema, login: LoginDoPortalSchema, contato: ContatoNoAcessoSchema.optional(), supervisor: z.boolean().optional() });
export type AcessoCorrigir = z.infer<typeof AcessoCorrigirSchema>;
export type AcessoCorrigirEntrada = z.input<typeof AcessoCorrigirSchema>;
/** O suporte troca a senha (a pessoa esqueceu, ou ainda não tinha). */
export const AcessoSenhaSchema = z.object({ senha: SenhaDoPortalSchema });

/** "Maria Souza" → "maria.souza": a sugestão de login (o suporte pode trocar). */
export function loginSugerido(nome: string): string {
  const palavras = paraBusca(nome).split(/[^a-z0-9]+/).filter(Boolean);
  if (!palavras.length) return '';
  const login = palavras.length === 1 ? palavras[0]! : `${palavras[0]}.${palavras[palavras.length - 1]}`;
  return login.slice(0, 40);
}

const CONSOANTES = 'bcdfgjklmnprstvz';
const VOGAIS = 'aeiou';
function sortear(n: number): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0]! % n;
}
/**
 * Uma senha fácil de ditar e de digitar no celular, como "mabeto38": três sílabas e dois números
 * (passa nas regras da senha). O sorteio é o do navegador (`crypto`), não o `Math.random`.
 */
export function senhaSugerida(sorteio: (n: number) => number = sortear): string {
  let s = '';
  for (let i = 0; i < 3; i++) s += CONSOANTES[sorteio(CONSOANTES.length)]! + VOGAIS[sorteio(VOGAIS.length)]!;
  return `${s}${10 + sorteio(90)}`;
}

/** Entrar: o login (o da pessoa do cliente, ou o e-mail de quem é da equipe) e a senha. */
export const PortalEntrarSchema = z.object({
  login: z.string().trim().toLowerCase().min(1, 'Informe o login').max(160, 'Login comprido demais'),
  senha: z.string().min(1, 'Informe a senha').max(200),
});
/**
 * A segunda etapa de quem é da equipe e usa o código de 6 dígitos no Gestor (decisão 0044): o
 * e-mail e a senha de novo, mais o código (ou um código de recuperação).
 */
export const PortalEntrarComCodigoSchema = PortalEntrarSchema.extend({ codigo: z.string().trim().min(6, 'Digite os 6 dígitos do aplicativo').max(20) });
/** O nome que aparece no lugar do cliente quando quem entrou no portal é da equipe. */
export const NOME_DA_EQUIPE_NO_PORTAL = 'Equipe Ingline';
export const PortalTrocarSenhaSchema = z.object({ atual: z.string().min(1, 'Informe a senha atual').max(200), nova: SenhaDoPortalSchema });

/** O cliente está na base? O portal só abre para quem está. */
export const clienteNaBase = (c: { arquivado: boolean; naLixeira: boolean; produtosAtivos: number }) => !c.arquivado && !c.naLixeira && c.produtosAtivos > 0;

/** Por que o cliente está fora (a frase da tela). */
export function motivoForaDaBase(c: { arquivado: boolean; naLixeira: boolean; produtosAtivos: number }): string | null {
  if (c.naLixeira) return 'o cliente está na lixeira';
  if (c.arquivado) return 'o cliente está arquivado';
  if (c.produtosAtivos <= 0) return 'o cliente não tem nenhum produto ativo';
  return null;
}

export const SITUACOES_ACESSO = ['ativo', 'sem_senha', 'bloqueado', 'fora_da_base'] as const;
export type SituacaoAcesso = (typeof SITUACOES_ACESSO)[number];
export const NOMES_SITUACAO_ACESSO: Record<SituacaoAcesso, string> = {
  ativo: 'Ativo', sem_senha: 'Sem senha', bloqueado: 'Bloqueado', fora_da_base: 'Cliente fora da base',
};

/**
 * A situação de um acesso. "Sem senha" é o acesso do 1.8 cujo convite a pessoa não usou: o suporte
 * define a senha e ele vira "Ativo".
 */
export function situacaoDoAcesso(u: { ativo: boolean; temSenha: boolean }, naBase: boolean): SituacaoAcesso {
  if (!naBase) return 'fora_da_base';
  if (!u.ativo) return 'bloqueado';
  return u.temSenha ? 'ativo' : 'sem_senha';
}

// ---------- os ajustes do portal ----------

/**
 * O que o portal mostra além dos tutoriais (2.5): os Meus chamados, o Abrir chamado, a Implantação, os Equipamentos (2.6) e a
 * Minha empresa. Cada um liga e desliga nos Ajustes do portal (Base dos clientes › Ajustes); desligado, some do menu e o
 * servidor recusa o pedido.
 *
 * O `abrirChamado` é o **formulário** do portal. Desde 08/12 nasce desligado (o Luan: "por enquanto não quero que tenha a
 * opção de abrir chamados pelo portal… quando clicar em abrir chamado vai ser direcionado para nosso WhatsApp"): com ele
 * desligado, o botão Abrir chamado continua no portal e abre o WhatsApp do suporte, com a mensagem pronta.
 */
export const SECOES_DO_PORTAL = ['chamados', 'abrirChamado', 'implantacao', 'equipamentos', 'empresa'] as const;
export type SecaoDoPortal = (typeof SECOES_DO_PORTAL)[number];
export type MostraDoPortal = Record<SecaoDoPortal, boolean>;
export const NOME_SECAO_DO_PORTAL: Record<SecaoDoPortal, { titulo: string; dica: string }> = {
  chamados: { titulo: 'Meus chamados', dica: 'O cliente vê os chamados da empresa dele: o código, o título, a situação e as mensagens trocadas pelo portal. Nunca as anotações, a descrição, a solução nem os anexos.' },
  abrirChamado: { titulo: 'Abrir chamado pelo formulário do portal', dica: 'Ligado: o cliente conta o que está acontecendo (com print, se quiser) e o chamado nasce na entrada do painel dos Meus chamados. Desligado: o botão Abrir chamado abre o WhatsApp do suporte, com a mensagem pronta.' },
  implantacao: { titulo: 'Acompanhar a implantação', dica: 'O cliente com um card no painel da implantação vê as fases, o que já está pronto e preenche os campos marcados "O cliente preenche".' },
  equipamentos: { titulo: 'Equipamentos', dica: 'A página dos aparelhos da Ingline com a empresa (aparece no menu quando ela tem algum): o modelo com a foto, o MAC ou o número de série, a unidade, desde quando e como chegou (comodato, locação ou comprado), e os recibos de entrega. Nunca o valor, o IP, o login nem a senha do aparelho.' },
  empresa: { titulo: 'Minha empresa', dica: 'Os produtos e módulos ativos, os números, os aparelhos e os contatos cadastrados — só para ler.' },
};
/** O painel dos Meus chamados enquanto ninguém escolher outro: o Suporte (o id é fixo desde a migração 0015). */
export const PAINEL_DOS_CHAMADOS_DO_PORTAL = 'painel-suporte';
const MostrarSchema = z.object({
  chamados: z.boolean().default(true), abrirChamado: z.boolean().default(false), implantacao: z.boolean().default(true), equipamentos: z.boolean().default(true),
  empresa: z.boolean().default(true),
});

export const PortalAjustesSchema = z.object({
  /** o nome que aparece no topo do portal e na mensagem com o acesso */
  titulo: z.string().trim().min(2, 'Dê um nome ao portal').max(80),
  /** a frase de boas-vindas da página inicial */
  boasVindas: z.string().trim().max(400).nullable().optional(),
  /** o WhatsApp do suporte (o botão "Falar com o suporte") */
  whatsapp: z.string().trim().max(30).nullable().optional()
    .refine((v) => !v || !!numeroWhatsApp(v), 'Número de WhatsApp inválido (DDD e número)'),
  email: z.union([z.literal(''), z.string().trim().email('E-mail inválido').max(160)]).nullable().optional(),
  /** "Segunda a sexta, das 8h às 18h" */
  horario: z.string().trim().max(120).nullable().optional(),
  /** o que o portal mostra além dos tutoriais (2.5) */
  mostrar: MostrarSchema.default({}),
  /** os painéis de onde vêm os Meus chamados (2.5); o chamado aberto pelo portal nasce no primeiro */
  paineisDosChamados: z.array(z.string().trim().min(1).max(60)).max(20, 'Até 20 painéis').default([PAINEL_DOS_CHAMADOS_DO_PORTAL]).transform((v) => [...new Set(v)]),
}).superRefine((a, ctx) => {
  if (a.mostrar.chamados && !a.paineisDosChamados.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['paineisDosChamados'], message: 'Escolha pelo menos um painel para os Meus chamados (ou desligue os Meus chamados).' });
  }
});
export type PortalAjustes = z.infer<typeof PortalAjustesSchema>;
/** O que a tela manda (o que falta, o servidor completa). */
export type PortalAjustesEntrada = z.input<typeof PortalAjustesSchema>;

/** Enquanto ninguém salvar os Ajustes do portal, vale isto — o WhatsApp do suporte já vem (pedido de 09/10). */
export const AJUSTES_PORTAL_PADRAO: PortalAjustes = {
  titulo: 'Central de ajuda Ingline',
  boasVindas: 'Passo a passo, vídeos e manuais dos seus produtos. Procure do seu jeito, ou fale com a gente.',
  whatsapp: '(71) 3034-8350', email: null, horario: null,
  // o formulário do Abrir chamado nasce desligado (08/12): o botão leva para o WhatsApp
  mostrar: { chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: true },
  paineisDosChamados: [PAINEL_DOS_CHAMADOS_DO_PORTAL],
};

/**
 * Os ajustes como estão guardados, completados com o padrão: o que foi salvo antes do 2.5 não tem o "mostrar" nem os painéis
 * (lê como o de fábrica: tudo ligado menos o formulário do Abrir chamado, e o Suporte), e o guardado pela metade ganha o que falta.
 */
export function ajustesDoPortalCompletos(guardado: unknown): PortalAjustes {
  if (!guardado || typeof guardado !== 'object' || Array.isArray(guardado)) return AJUSTES_PORTAL_PADRAO;
  const g = guardado as Partial<PortalAjustes> & Record<string, unknown>;
  const mostrar = g.mostrar && typeof g.mostrar === 'object' ? (g.mostrar as Partial<MostraDoPortal>) : {};
  return {
    ...AJUSTES_PORTAL_PADRAO, ...g,
    mostrar: Object.fromEntries(SECOES_DO_PORTAL.map((k) => [k, typeof mostrar[k] === 'boolean' ? mostrar[k] : AJUSTES_PORTAL_PADRAO.mostrar[k]])) as MostraDoPortal,
    paineisDosChamados: Array.isArray(g.paineisDosChamados) ? g.paineisDosChamados.filter((x): x is string => typeof x === 'string' && !!x) : AJUSTES_PORTAL_PADRAO.paineisDosChamados,
  };
}

/**
 * O que esta sessão vê além dos tutoriais: o que os ajustes ligam. A equipe (o login do Gestor) só vê os tutoriais — os
 * chamados, a implantação e a empresa são de um cliente. Sem os Meus chamados, não há Abrir chamado (ele não teria onde ver).
 */
export function mostraDoPortal(a: Pick<PortalAjustes, 'mostrar'>, equipe: boolean): MostraDoPortal {
  if (equipe) return { chamados: false, abrirChamado: false, implantacao: false, equipamentos: false, empresa: false };
  return { ...a.mostrar, abrirChamado: a.mostrar.chamados && a.mostrar.abrirChamado };
}

// =====================================================================
//  OS CHAMADOS NO PORTAL (2.5)
// =====================================================================

/**
 * A situação que o cliente vê. Nunca o nome da etapa do Suporte ("N2", "Aguardando DEV"): o que importa para ele é se
 * chegou, se alguém está cuidando, se a bola está com ele, e se acabou.
 */
export const SITUACOES_NO_PORTAL = ['recebido', 'em_atendimento', 'aguardando_voce', 'resolvido', 'fechado'] as const;
export type SituacaoNoPortal = (typeof SITUACOES_NO_PORTAL)[number];
export const NOME_SITUACAO_NO_PORTAL: Record<SituacaoNoPortal, string> = {
  recebido: 'Recebido', em_atendimento: 'Em atendimento', aguardando_voce: 'Aguardando você', resolvido: 'Resolvido', fechado: 'Encerrado',
};
export const DICA_SITUACAO_NO_PORTAL: Record<SituacaoNoPortal, string> = {
  recebido: 'Chegou para a equipe. Logo alguém assume.',
  em_atendimento: 'A equipe está cuidando.',
  aguardando_voce: 'A equipe precisa de uma resposta sua para continuar.',
  resolvido: 'A equipe deu como resolvido. Se ainda não está certo, responda por aqui.',
  fechado: 'Chamado encerrado.',
};
/** Pela etapa (o tipo dela), pelo responsável e pela espera marcada "aguardando o cliente". */
export function situacaoNoPortal(c: { tipoDaEtapa: TipoEtapa; temResponsavel: boolean; esperaDoCliente: boolean }): SituacaoNoPortal {
  if (c.tipoDaEtapa === 'fechado') return 'fechado';
  if (c.tipoDaEtapa === 'resolvido') return 'resolvido';
  if (c.esperaDoCliente) return 'aguardando_voce';
  if (c.tipoDaEtapa === 'entrada' && !c.temResponsavel) return 'recebido';
  return 'em_atendimento';
}
/** Ainda está com a equipe (ou com o cliente)? */
export const chamadoEmAbertoNoPortal = (s: SituacaoNoPortal) => s !== 'resolvido' && s !== 'fechado';

export type ProdutoNoPortal = { id: string; nome: string; cor: string };
/** Um chamado como o cliente vê na lista. */
export type ChamadoDoPortal = {
  codigo: string; titulo: string; situacao: SituacaoNoPortal;
  abertoEm: string; atualizadoEm: string; encerradoEm: string | null;
  produtos: ProdutoNoPortal[];
  /** aberto por alguém do cliente, no portal (`abertoPor`: o nome); nos outros, a equipe abriu (pelo WhatsApp, pelo telefone) */
  abertoPeloPortal: boolean; abertoPor: string | null;
  /** quantas mensagens o chamado tem no portal, e de quem é a última (a da equipe sem resposta é a novidade da lista) */
  mensagens: number; ultimaDe: 'cliente' | 'equipe' | null;
};
/** O chamado aberto: o relato (só do que foi aberto pelo portal: são as palavras do próprio cliente) e a conversa. */
export type ChamadoDoPortalInteiro = ChamadoDoPortal & { relato: string | null; imagens: number; comentarios: ComentarioDoPortal[]; podeComentar: boolean };

const textoLimpo = (s: string) => s.replace(/\r\n?/g, '\n').trim();
/** Até quantos prints vão junto com o chamado aberto pelo portal, e o tamanho de cada um (5 MB; em base64, uns 7 milhões de letras). */
export const MAX_IMAGENS_DO_CHAMADO_DO_PORTAL = 3;
export const MAX_BYTES_DA_IMAGEM_DO_PORTAL = 5 * MB;
/** Abrir um chamado pelo portal: o que está acontecendo, com as palavras do cliente. */
export const PortalAbrirChamadoSchema = z.object({
  titulo: z.string().trim().min(5, 'Conte em uma frase o que está acontecendo').max(140, 'O título vai até 140 letras'),
  relato: z.string().max(5000, 'O texto vai até 5.000 letras').transform(textoLimpo)
    .pipe(z.string().min(10, 'Conte um pouco mais: o que acontece, desde quando, em qual ramal ou número')),
  /** um dos produtos que o cliente tem (opcional) */
  produtoId: z.string().trim().max(60).nullish().transform((v) => v || null),
  /** o WhatsApp para a equipe retornar (opcional) */
  telefone: z.string().trim().max(30).nullish().transform((v) => v || null).refine((v) => !v || !!numeroWhatsApp(v), 'Número inválido: escreva com o DDD'),
  imagens: z.array(z.object({ fileName: z.string().trim().min(1).max(200), conteudo: z.string().min(1).max(7_500_000, 'Imagem grande demais: até 5 MB') }))
    .max(MAX_IMAGENS_DO_CHAMADO_DO_PORTAL, `Até ${MAX_IMAGENS_DO_CHAMADO_DO_PORTAL} imagens`).default([]),
});
export type PortalAbrirChamado = z.infer<typeof PortalAbrirChamadoSchema>;
export type PortalAbrirChamadoEntrada = z.input<typeof PortalAbrirChamadoSchema>;

/** Uma mensagem do portal num chamado (do cliente, ou a resposta da equipe pela ficha). */
export const PortalComentarioSchema = z.object({
  texto: z.string().max(3000, 'A mensagem vai até 3.000 letras').transform(textoLimpo).pipe(z.string().min(1, 'Escreva a mensagem')),
});

// =====================================================================
//  A IMPLANTAÇÃO NO PORTAL (2.5)
// =====================================================================

/**
 * A implantação não tem conversa pelo portal (2.6.4, o Luan: "n precisa desse lance de conversa na verdade pq toda implantação criamos
 * um grupo no whatsapp"). É a recusa para a aba que ficou aberta desde antes, do cliente ou da equipe.
 */
export const SEM_CONVERSA_NA_IMPLANTACAO = 'A implantação não tem conversa pelo portal: fale pelo grupo do WhatsApp.';
/** Uma fase da implantação como o cliente vê: as etapas do painel, na ordem. */
export type FaseNoPortal = { nome: string; momento: 'feita' | 'atual' | 'adiante' };
/**
 * As fases: o que já passou, onde o card está e o que vem. Com o card numa etapa final (fechado), o que vem depois dela
 * no painel não aparece (um "Cancelado" depois do "Implantado" não é um próximo passo). A etapa que fica antes da entrada
 * do painel (o "Stand By" da implantação, onde o card espera) não é um passo do caminho: só aparece quando o card está nela.
 */
export function fasesNoPortal(etapas: ReadonlyArray<Pick<EtapaPainel, 'id' | 'nome' | 'tipo'>>, etapaId: string | null | undefined): FaseNoPortal[] {
  const i = etapas.findIndex((e) => e.id === etapaId);
  const entrada = Math.max(0, etapas.findIndex((e) => e.tipo === 'entrada'));
  const ate = i >= 0 && etapas[i]!.tipo === 'fechado' ? i + 1 : etapas.length;
  return etapas.slice(0, ate).flatMap((e, n): FaseNoPortal[] => (n < entrada && n !== i ? [] : [{ nome: e.nome, momento: i < 0 || n > i ? 'adiante' : n === i ? 'atual' : 'feita' }]));
}

/**
 * A fase aberta no portal (2.6.2, decisão 0076): o pedido do Luan (21/12), "não estou conseguindo voltar as fases anteriores…
 * eu quero ver tudo que teve curadoria, configuração, teste"; ele escolheu "Datas e itens": quando a fase começou e terminou,
 * e a lista do que foi feito nela, sem os valores (nada de senha ou IP vai para o portal).
 */
export type ItemDaFase = {
  nome: string; produto: string | null; feitos: number; total: number;
  /** quando ficou feito (2.6.3): a marca da caixinha, a última mudança do campo ou o anexo; nulo sem data ou não feito */
  em?: string | null;
  /** o campo do item (2.6.3), para o portal mostrar o valor e o que o cliente preenche; nulo nas caixinhas, nos módulos e no checklist */
  campoId?: string | null;
};
export type FaseDaImplantacao = FaseNoPortal & { inicio: string | null; fim: string | null; itens: ItemDaFase[] };
/** Uma passagem do card por uma etapa: o histórico (nasceu nela, ou mudou para ela), em ordem. */
export type PassagemPelaEtapa = { etapaId: string; em: string };

/**
 * As fases com as datas e os itens. A fase começou na primeira vez que o card entrou nela e terminou na última vez que saiu
 * (o card que voltou da Configuração para a Curadoria termina a Curadoria quando volta para a Configuração); a de agora não
 * terminou; a pulada fica sem data. Os itens são os da parte da ficha com o nome da fase (`etapaEhDaParte`: "Em testes" é a
 * parte Testes).
 */
export function fasesDaImplantacao(
  etapas: ReadonlyArray<Pick<EtapaPainel, 'id' | 'nome' | 'tipo'>>, etapaId: string | null | undefined,
  passagens: readonly PassagemPelaEtapa[], partes: ReadonlyArray<{ parte: string; itens: ItemDaFase[] }>,
): FaseDaImplantacao[] {
  const ordem = [...passagens].sort((a, b) => a.em.localeCompare(b.em));
  const fases = fasesNoPortal(etapas, etapaId);
  // as fases do fasesNoPortal saem das etapas, na ordem: o nome e a posição levam à etapa
  const usadas = etapas.filter((e) => fases.some((f) => f.nome === e.nome));
  // cada parte vai para a primeira fase dela ("Em testes" é a parte Testes); a parte sem fase, para a fase depois da fase da
  // parte de antes (os Testes num painel com a etapa Validação): nada do que a equipe fez fica de fora
  const daFase = usadas.map(() => [] as ItemDaFase[]);
  let anterior = -1;
  for (const p of partes) {
    let i = usadas.findIndex((e) => faseEhDaParte(e.nome, p.parte));
    if (i < 0) i = Math.min(anterior + 1, usadas.length - 1);
    if (i < 0) continue;
    daFase[i]!.push(...p.itens);
    anterior = i;
  }
  return fases.map((f, i) => {
    const e = usadas[i]!;
    const aqui = ordem.map((p, k) => (p.etapaId === e.id ? k : -1)).filter((k) => k >= 0);
    const inicio = aqui.length ? ordem[aqui[0]!]!.em : null;
    const fim = !aqui.length || f.momento === 'atual' ? null : ordem[aqui[aqui.length - 1]! + 1]?.em ?? null;
    return { ...f, inicio, fim, itens: daFase[i]! };
  });
}
/** A fase "Em testes" é a parte Testes (o "Em" da frente não conta); o resto, como no quadro (`etapaEhDaParte`). */
const faseEhDaParte = (etapa: string, parte: string) => etapaEhDaParte(etapa, parte) || etapaEhDaParte(etapa.replace(/^\s*em\s+/i, ''), parte);

/**
 * A última mudança de cada campo (2.6.3), do histórico do card: pelo `campoId` do evento `campo`; o evento de antes do 2.6.3 (sem
 * o id) casa pelo nome completo ("Horário (LinePBX)") quando só um campo do painel tem esse nome.
 */
export function quandoDosCampos(
  eventos: ReadonlyArray<{ data: Record<string, unknown>; em: string }>, campos: readonly CampoPersonalizado[],
  produtos: ReadonlyMap<string, { nome: string }> | ReadonlyArray<{ id: string; nome: string }>,
): Map<string, string> {
  const porNome = new Map<string, string | null>();
  for (const c of campos) {
    const n = nomeCompletoDoCampo(c, produtos);
    porNome.set(n, porNome.has(n) ? null : c.id);
  }
  const ids = new Set(campos.map((c) => c.id));
  const r = new Map<string, string>();
  for (const e of eventos) {
    const id = typeof e.data.campoId === 'string' ? e.data.campoId : typeof e.data.campo === 'string' ? porNome.get(e.data.campo) ?? null : null;
    if (!id || !ids.has(id)) continue;
    const antes = r.get(id);
    if (!antes || e.em > antes) r.set(id, e.em);
  }
  return r;
}
/** De onde vem a data de cada item (2.6.3): a última mudança dos campos, as marcas das caixinhas e o último anexo de cada campo. */
export type QuandoDosItens = { campos?: ReadonlyMap<string, string>; marcas?: MarcasDosCampos | null; anexos?: ReadonlyMap<string, string> };
const maisRecente = (...datas: Array<string | null | undefined>): string | null =>
  datas.filter((d): d is string => !!d).reduce<string | null>((a, b) => (!a || b > a ? b : a), null);

/**
 * O campo fica fora do portal (2.6.4): não aparece, ou é um checklist sem escolha em que todos os itens vêm de campos que não aparecem
 * (o "Checklist na Implantação" leva o nome do campo: "Estrutura da URA (implantação)"). O checklist em "O cliente vê" aparece de todo
 * jeito; a origem excluída não conta.
 */
export function foraDoPortal(
  c: Pick<CampoPersonalizado, 'tipo' | 'origens' | 'noPortal' | 'modoNoPortal'>, campos: ReadonlyArray<Pick<CampoPersonalizado, 'id' | 'tipo' | 'noPortal' | 'modoNoPortal'>>,
): boolean {
  if (modoDoCampo(c) === 'oculto') return true;
  if (c.tipo !== 'checklist' || c.modoNoPortal) return false;
  const origens = campos.filter((x) => c.origens?.includes(x.id));
  return origens.length > 0 && origens.every((x) => modoDoCampo(x) === 'oculto');
}
/**
 * Os itens de cada parte da ficha da implantação, como o cliente vê: o nome do campo, feito ou não (o valor nunca vai); as
 * caixinhas e os módulos, uma opção por item ("URA configurada"); o checklist, pela conta (os textos dele ficam na ficha).
 * Só os campos que aparecem no card (ativos, do produto que ele tem), na ordem da ficha. O que fica fora do portal (2.6.4) não vem,
 * nem as opções dele; a parte em que todos estão assim também não (a conta da equipe, no card, continua com todos).
 */
export function itensDasPartesNoPortal(
  campos: readonly CampoPersonalizado[], produtosDoChamado: readonly string[], valores: ValoresDosCamposPortal | null | undefined,
  grupos: readonly GrupoDeCampos[] = [], anexos: CamposComAnexo = [], listas: ListasDosCampos | null = {}, nomesDosProdutos: ReadonlyMap<string, string> = new Map(),
  quando: QuandoDosItens = {},
): Array<{ parte: string; itens: ItemDaFase[] }> {
  return partesDoChamado(campos, produtosDoChamado, valores, grupos, anexos, listas).map((p) => ({
    parte: p.nome,
    itens: p.blocos.flatMap((b) => b.campos.filter((c) => !foraDoPortal(c, campos)).flatMap((c): ItemDaFase[] => {
      const produto = c.produtoId ? nomesDosProdutos.get(c.produtoId) ?? null : null;
      const v = valores?.[c.id];
      const marcadas = new Set(Array.isArray(v) ? v : []);
      const marcas = quando.marcas?.[c.id] ?? {};
      const daOpcao = (id: string) => ({ feitos: marcadas.has(id) ? 1 : 0, total: 1, em: marcadas.has(id) ? marcas[id]?.em ?? null : null, campoId: null });
      if (c.tipo === 'caixinhas') {
        return c.opcoes.filter((o) => o.ativa || marcadas.has(o.id)).map((o) => ({ nome: o.nome, produto, ...daOpcao(o.id) }));
      }
      if (c.tipo === 'modulos') {
        if (!c.escolhidosEm) return [];
        const { opcoes, foraDaEscolha } = modulosDoChecklist(c, valores);
        return opcoes.filter((o) => !foraDaEscolha.has(o.id)).map((o) => ({ nome: o.nome, produto, ...daOpcao(o.id) }));
      }
      const conta = contaDoCampo(c, v, valores, anexos, c.tipo === 'checklist' ? itensDoChecklist(c, campos, valores, listas?.[c.id]) : null);
      if (conta.total <= 0) return [];
      // a data: a marca (a caixinha única), a última mudança do campo, o último anexo; o não feito fica sem data
      const em = conta.feitos > 0 ? maisRecente(...Object.values(marcas).map((m) => m.em), quando.campos?.get(c.id), quando.anexos?.get(c.id)) : null;
      return [{ nome: c.nome, produto, ...conta, em, campoId: c.tipo === 'checklist' ? null : c.id }];
    })),
  })).filter((p) => p.itens.length);
}
type ValoresDosCamposPortal = Parameters<typeof partesDoChamado>[2];

/** Os modos em que o valor do campo sai do Gestor (o que não está aqui, nunca). */
const MODOS_COM_O_VALOR: readonly ModoNoPortal[] = ['ve', 'preenche'];
/**
 * Os campos da implantação no portal (2.6.3): os que o cliente vê e os que ele preenche, que aparecem neste card (ativos e do
 * produto que ele tem). O que não aparece, nunca: o valor dele não sai do Gestor. O de marcar também não entra (2.6.4): o que se vê
 * dele são os itens da fase, e os arquivos ficam só com a equipe.
 */
export function camposDoPortal<T extends Pick<CampoPersonalizado, 'ativo' | 'produtoId' | 'tipo' | 'noPortal' | 'modoNoPortal'>>(campos: readonly T[], produtosDoChamado: readonly string[]): T[] {
  return campos.filter((c) => !TIPOS_DE_MARCAR.includes(c.tipo) && MODOS_COM_O_VALOR.includes(modoDoCampo(c)) && campoAparece(c, produtosDoChamado));
}
/** O cliente manda resposta para este campo (2.6.3): o modo "preenche" num tipo que se preenche. */
export function campoPodeReceber(c: Pick<CampoPersonalizado, 'tipo' | 'noPortal' | 'modoNoPortal'>): boolean {
  return modoDoCampo(c) === 'preenche';
}
/** O cliente manda arquivo neste campo (2.6.3): o que ele preenche e que recebe anexos (o documento sempre). */
export function campoRecebeArquivoDoCliente(c: Pick<CampoPersonalizado, 'tipo' | 'noPortal' | 'modoNoPortal' | 'anexos'>): boolean {
  return campoPodeReceber(c) && (c.tipo === 'documento' || !!c.anexos);
}
/** Até quantos arquivos o cliente manda de uma vez (2.6.3). */
export const MAX_ARQUIVOS_DE_UMA_VEZ_NO_PORTAL = 10;
/**
 * O que o portal manda: as respostas pelo id do campo e (2.6.3) os arquivos de cada campo (o conteúdo em data URL, como os anexos do
 * card). Tudo espera a equipe conferir.
 */
export const PortalCamposSchema = z.object({
  campos: z.record(z.string().min(1).max(80), z.unknown()).refine((r) => Object.keys(r).length <= 80, 'Campos demais de uma vez'),
  arquivos: z.array(z.object({ campoId: z.string().min(1).max(80), fileName: z.string().trim().min(1).max(200), conteudo: z.string().min(1) }))
    .max(MAX_ARQUIVOS_DE_UMA_VEZ_NO_PORTAL, `Mande até ${MAX_ARQUIVOS_DE_UMA_VEZ_NO_PORTAL} arquivos de uma vez`).default([]),
});
export type PortalCampos = z.output<typeof PortalCamposSchema>;
/** Um arquivo de um campo, no portal (2.6.3): o nome, o tipo e o tamanho; baixa pelo endereço do card. */
export type ArquivoNoPortal = { id: string; nome: string; tipo: string; tamanho: number; em: string; url: string };
/** O endereço do arquivo da implantação no portal (2.6.3), como os anexos do card (sem o `/api/` da frente). */
export const enderecoDoArquivoNoPortal = (codigo: string, id: string) => `portal/implantacao/${encodeURIComponent(codigo)}/arquivos/${id}`;
/**
 * O que falta o cliente responder (2.6.3): os campos que ele preenche, vazios no card e sem resposta dele esperando a equipe (o
 * "Faltam 2 respostas suas" do Início).
 */
export function pendentesDoCliente(campos: ReadonlyArray<Pick<CampoNoPortal, 'modo' | 'valor' | 'resposta'>>): number {
  return campos.filter((c) => c.modo === 'preenche' && !valorPreenchido(c.valor) && c.resposta?.situacao !== 'esperando').length;
}
/** A resposta que o cliente mandou e ainda espera a equipe (ou a última, descartada). */
export type RespostaNoPortal = {
  situacao: 'esperando' | 'descartada'; valor: ValorDoCampo | null; arquivos: ArquivoNoPortal[]; por: string; em: string;
  /** mandou um valor (o `valor` nulo pede para limpar); falso: só mandou arquivo */
  mandouValor: boolean;
};

/** Um campo do formulário, como o portal desenha. */
export type CampoNoPortal = {
  id: string; nome: string; tipo: TipoCampo; dica: string | null;
  /** as opções das listas (as ativas, e a desativada que já estava escolhida) */
  opcoes: Array<{ id: string; nome: string }>;
  valor: ValorDoCampo | null;
  /** o grupo da ficha (Curadoria…) e o produto do campo (o bloco do LinePBX, o do LineChat) */
  grupo: string | null; produto: ProdutoNoPortal | null;
  /** 2.6.3: vê ou preenche; a última mudança do valor; os arquivos do campo; a resposta dele que espera a equipe (ou a descartada) */
  modo: Exclude<ModoNoPortal, 'oculto'>; em: string | null; arquivos: ArquivoNoPortal[]; resposta: RespostaNoPortal | null;
  /** o cliente manda arquivo neste campo (2.6.3): o que ele preenche e recebe anexos (o documento sempre) */
  recebeArquivo: boolean;
};
/** O card da implantação como o cliente vê. */
export type ImplantacaoNoPortal = {
  codigo: string; titulo: string; produtos: ProdutoNoPortal[]; abertaEm: string; atualizadaEm: string;
  /** as fases, com as datas e os itens de cada uma (2.6.2) */
  encerrada: boolean; etapa: string; fases: FaseDaImplantacao[];
  campos: CampoNoPortal[]; preenchidos: number;
  /** enquanto o card não encerra */
  podePreencher: boolean;
};

/** A Minha empresa: o que o cadastro do cliente diz, só para ler. */
export type EmpresaNoPortal = {
  nome: string; razaoSocial: string | null; cnpj: string | null;
  produtos: Array<ProdutoNoPortal & { desde: string | null; modulos: string[] }>;
  numeros: string[];
  aparelhos: Array<{ modelo: string; quantidade: number }>;
  contatos: Array<{ nome: string; cargo: string | null; email: string | null; whatsapp: string | null }>;
};

/** O que o Início mostra de cada parte (nulo: desligada nos ajustes, ou sem nada a mostrar). */
export type ResumoDoPortal = {
  chamados: { abertos: number; aguardandoVoce: number; ultimo: ChamadoDoPortal | null } | null;
  implantacao: { codigo: string; titulo: string; etapa: string; fases: FaseNoPortal[]; pendentes: number; encerrada: boolean } | null;
  empresa: { produtos: number; numeros: number } | null;
  /** os aparelhos da Ingline com a empresa (2.6): nulo com a página desligada ou sem aparelho — aí ela nem entra no menu */
  equipamentos: { total: number } | null;
};

// ---------- o relatório dos Meus chamados (08/12) ----------

/**
 * O relatório que o cliente vê nos Meus chamados (08/12, o Luan: "um pequeno relatório de chamados como o que temos interno,
 * mas não precisa ter todas as informações… chamados por [dia], que é o que aparece logo acima, chamados por assunto, por tipo
 * de chamado"). Só os chamados da empresa dele nos painéis dos Meus chamados, pelo dia em que foram abertos (no horário de
 * Brasília) — os três gráficos do alto da Visão do relatório interno, sem o "por cliente". As mesmas contas no servidor e na prévia.
 *
 * O período: os últimos 30 dias (uma coluna por dia), os últimos 3 meses (uma por semana, de segunda a domingo: 13 semanas)
 * ou os últimos 12 meses (uma por mês, de janeiro a dezembro quando estamos em dezembro).
 */
export const PERIODOS_DO_RELATORIO_DO_PORTAL = [30, 90, 365] as const;
export type PeriodoDoRelatorioDoPortal = (typeof PERIODOS_DO_RELATORIO_DO_PORTAL)[number];
export const NOME_DO_PERIODO_DO_RELATORIO: Record<PeriodoDoRelatorioDoPortal, string> = { 30: 'Últimos 30 dias', 90: 'Últimos 3 meses', 365: 'Últimos 12 meses' };
export const PortalRelatorioSchema = z.object({
  dias: z.coerce.number().int().refine((d) => (PERIODOS_DO_RELATORIO_DO_PORTAL as readonly number[]).includes(d), 'Período inválido').default(90)
    .transform((d) => d as PeriodoDoRelatorioDoPortal),
});
/** O assunto ou o tipo que a equipe ainda não escolheu (ou que o painel não pede). */
export const NAO_CLASSIFICADO_NO_PORTAL = 'Não classificado';

/** O pedaço do assunto que não desce para o nível de baixo (2.6): "Linechat" sem dizer se foi Atendimento ou Campanhas. */
export const SEM_DETALHE_NO_PORTAL = 'Sem detalhe';
/** Até que nível o cliente vê o assunto (2.6: "eu quero que tenha até o terceiro nível dos assuntos"). */
export const NIVEIS_DO_ASSUNTO_NO_PORTAL = 3;

/**
 * Um chamado do relatório (2.6): o que a janela mostra (o código, o título, a situação e o dia) e o que os números contam — o
 * assunto como caminho, do de cima para baixo, até o 3º nível (nulo: não classificado), e o tipo.
 */
export type ChamadoParaORelatorioDoPortal = {
  codigo: string; titulo: string; situacao: SituacaoNoPortal; abertoEm: string; assunto: string[] | null; tipo: string | null;
};
/** O chamado na lista do relatório: `coluna` é o id do ponto do gráfico (o dia, a segunda-feira da semana ou o mês). */
export type ChamadoNoRelatorioDoPortal = ChamadoParaORelatorioDoPortal & { coluna: string };
/**
 * O que um número do relatório conta (2.6: clicar mostra os chamados por trás dele): uma coluna do gráfico; um assunto (o ramo e
 * tudo o que está embaixo dele; `exato`: só os que param nele, o "Sem detalhe"; nulo: o não classificado); ou um tipo (nulo: o não
 * classificado).
 */
export type FiltroDoRelatorioDoPortal = { coluna: string } | { assunto: string[] | null; exato?: boolean } | { tipo: string | null };
export type ContaNoRelatorioDoPortal = { nome: string; n: number };
/** Um ramo do Por assunto: o nome, quantos e os de baixo (vazio no 3º nível, no "Sem detalhe" e no "Não classificado"). */
export type RamoDoAssuntoNoPortal = ContaNoRelatorioDoPortal & { filtro: FiltroDoRelatorioDoPortal; filhos: RamoDoAssuntoNoPortal[] };
export type RelatorioDosChamadosNoPortal = {
  dias: PeriodoDoRelatorioDoPortal; de: string; ate: string;
  /** os chamados abertos no período */
  total: number;
  /** os chamados no tempo; `destaque`: a coluna de hoje (do dia, da semana ou do mês) */
  serie: { titulo: string; sub: string; pontos: Array<{ id: string; rotulo: string; n: number; destaque: boolean }> };
  /** nulo: nenhum painel dos Meus chamados usa o campo (o gráfico não aparece) */
  assuntos: RamoDoAssuntoNoPortal[] | null;
  tipos: Array<ContaNoRelatorioDoPortal & { filtro: FiltroDoRelatorioDoPortal }> | null;
  /** os chamados do período (os que os números contam), do aberto por último para o primeiro: a janela filtra daqui */
  chamados: ChamadoNoRelatorioDoPortal[];
};

const rotuloDoDia = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
/** A segunda-feira da semana de `dia` (AAAA-MM-DD). */
function segundaDe(dia: string): string {
  const semana = new Date(`${dia}T12:00:00Z`).getUTCDay(); // 0 = domingo
  return somarDias(dia, -((semana + 6) % 7));
}

/** O primeiro e o último dia (AAAA-MM-DD, de Brasília) do período. */
export function periodoDoRelatorioDoPortal(dias: PeriodoDoRelatorioDoPortal, agora: Date = new Date()): { de: string; ate: string } {
  const ate = diaLocal(agora);
  if (dias === 30) return { de: somarDias(ate, -29), ate };
  if (dias === 90) return { de: somarDias(segundaDe(ate), -12 * 7), ate };
  return { de: `${somarMeses(ate.slice(0, 7), -11)}-01`, ate };
}

/**
 * O caminho do assunto, do de cima para baixo ("Linechat › Atendimento › Transferência"), cortado nos `niveis` primeiros (2.6: até
 * o 3º; antes, só o de cima). Nulo: sem assunto, ou um que saiu da árvore (no meio do caminho também).
 */
export function caminhoDoAssuntoNoPortal(
  id: string | null | undefined, assuntos: ReadonlyArray<{ id: string; paiId: string | null; nome: string }>, niveis = NIVEIS_DO_ASSUNTO_NO_PORTAL,
): string[] | null {
  if (!id) return null;
  const porId = new Map(assuntos.map((a) => [a.id, a]));
  const caminho: string[] = [];
  let atual = porId.get(id);
  for (let n = 0; atual && n < 20; n++) {
    caminho.unshift(atual.nome);
    if (!atual.paiId) return caminho.slice(0, niveis);
    atual = porId.get(atual.paiId);
  }
  return null;
}

const doMaiorParaOMenor = (a: ContaNoRelatorioDoPortal, b: ContaNoRelatorioDoPortal) => b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR');
const limpoDoRelatorio = (v: string | null | undefined) => v?.trim() || null;

/** Por tipo: do maior para o menor (no empate, pelo nome); o não classificado por último. */
function contarOsTipos(valores: ReadonlyArray<string | null>): NonNullable<RelatorioDosChamadosNoPortal['tipos']> {
  const conta = new Map<string, number>();
  let sem = 0;
  for (const v of valores) { const k = limpoDoRelatorio(v); if (k) conta.set(k, (conta.get(k) ?? 0) + 1); else sem++; }
  const out = [...conta].map(([nome, n]) => ({ nome, n, filtro: { tipo: nome } as FiltroDoRelatorioDoPortal })).sort(doMaiorParaOMenor);
  return sem ? [...out, { nome: NAO_CLASSIFICADO_NO_PORTAL, n: sem, filtro: { tipo: null } }] : out;
}

/**
 * Por assunto, em árvore: cada ramo com os de baixo, do maior para o menor; quando um ramo tem filhos e alguns chamados param
 * nele, o último filho é o "Sem detalhe" (assim os filhos somam o ramo). O não classificado por último, no 1º nível.
 */
function arvoreDosAssuntos(caminhos: ReadonlyArray<readonly string[] | null>): RamoDoAssuntoNoPortal[] {
  const ramos = (lista: ReadonlyArray<readonly string[]>, acima: string[]): RamoDoAssuntoNoPortal[] => {
    const grupos = new Map<string, Array<readonly string[]>>();
    for (const c of lista) { const nome = c[acima.length]!; grupos.set(nome, [...(grupos.get(nome) ?? []), c]); }
    return [...grupos].map(([nome, deste]) => {
      const caminho = [...acima, nome];
      const descem = deste.filter((c) => c.length > caminho.length);
      const filhos = descem.length ? ramos(descem, caminho) : [];
      const param = deste.length - descem.length;
      if (filhos.length && param) filhos.push({ nome: SEM_DETALHE_NO_PORTAL, n: param, filtro: { assunto: caminho, exato: true }, filhos: [] });
      return { nome, n: deste.length, filtro: { assunto: caminho } as FiltroDoRelatorioDoPortal, filhos };
    }).sort(doMaiorParaOMenor);
  };
  const com = caminhos.map((c) => c?.map((x) => x.trim()).filter(Boolean) ?? []).filter((c) => c.length);
  const sem = caminhos.length - com.length;
  const out = ramos(com, []);
  return sem ? [...out, { nome: NAO_CLASSIFICADO_NO_PORTAL, n: sem, filtro: { assunto: null }, filhos: [] }] : out;
}

/** Os chamados de um número do relatório (a janela), na ordem da lista: do aberto por último para o primeiro. */
export function chamadosDoFiltro(r: Pick<RelatorioDosChamadosNoPortal, 'chamados'>, f: FiltroDoRelatorioDoPortal): ChamadoNoRelatorioDoPortal[] {
  if ('coluna' in f) return r.chamados.filter((c) => c.coluna === f.coluna);
  if ('tipo' in f) return r.chamados.filter((c) => limpoDoRelatorio(c.tipo) === f.tipo);
  const alvo = f.assunto;
  if (!alvo) return r.chamados.filter((c) => !c.assunto?.length);
  return r.chamados.filter((c) => !!c.assunto && (f.exato ? c.assunto.length === alvo.length : c.assunto.length >= alvo.length) && alvo.every((x, i) => c.assunto![i] === x));
}

/** O título da janela: "Semana de 23/11", "Linechat › Atendimento", "Tipo: Incidente"… */
export function tituloDoFiltro(r: Pick<RelatorioDosChamadosNoPortal, 'dias'>, f: FiltroDoRelatorioDoPortal): string {
  if ('coluna' in f) return r.dias === 30 ? `Dia ${rotuloDoDia(f.coluna)}` : r.dias === 90 ? `Semana de ${rotuloDoDia(f.coluna)}` : `Mês: ${mesCurto(f.coluna)}`;
  if ('tipo' in f) return f.tipo ? `Tipo: ${f.tipo}` : 'Tipo não classificado';
  if (!f.assunto) return 'Assunto não classificado';
  return f.exato ? `${f.assunto.join(' › ')} (sem detalhe)` : f.assunto.join(' › ');
}

export function relatorioDosChamadosNoPortal(
  chamados: readonly ChamadoParaORelatorioDoPortal[],
  o: { dias: PeriodoDoRelatorioDoPortal; agora?: Date; usaAssunto: boolean; usaTipo: boolean },
): RelatorioDosChamadosNoPortal {
  const { dias } = o;
  const { de, ate } = periodoDoRelatorioDoPortal(dias, o.agora);
  const no = chamados.map((c) => ({ c, dia: diaLocal(c.abertoEm) })).filter((x) => x.dia >= de && x.dia <= ate);
  const coluna = (dia: string) => (dias === 30 ? dia : dias === 90 ? segundaDe(dia) : dia.slice(0, 7));
  const conta = new Map<string, number>();
  for (const x of no) { const k = coluna(x.dia); conta.set(k, (conta.get(k) ?? 0) + 1); }
  const pontos: RelatorioDosChamadosNoPortal['serie']['pontos'] = [];
  let serie: Omit<RelatorioDosChamadosNoPortal['serie'], 'pontos'>;
  if (dias === 30) {
    for (let d = de; d <= ate; d = somarDias(d, 1)) pontos.push({ id: d, rotulo: rotuloDoDia(d), n: conta.get(d) ?? 0, destaque: d === ate });
    serie = { titulo: 'Chamados abertos, por dia', sub: `De ${rotuloDoDia(de)} a ${rotuloDoDia(ate)}. A coluna de hoje fica destacada.` };
  } else if (dias === 90) {
    const esta = segundaDe(ate);
    for (let w = de; w <= ate; w = somarDias(w, 7)) pontos.push({ id: w, rotulo: rotuloDoDia(w), n: conta.get(w) ?? 0, destaque: w === esta });
    serie = { titulo: 'Chamados abertos, por semana', sub: 'Cada coluna é uma semana, de segunda a domingo, com o dia em que ela começa. A última é a desta semana.' };
  } else {
    const ultimo = ate.slice(0, 7);
    for (let m = de.slice(0, 7); m <= ultimo; m = somarMeses(m, 1)) pontos.push({ id: m, rotulo: mesCurto(m), n: conta.get(m) ?? 0, destaque: m === ultimo });
    serie = { titulo: 'Chamados abertos, por mês', sub: `De ${mesCurto(de.slice(0, 7))} a ${mesCurto(ultimo)}. O mês de agora ainda está correndo.` };
  }
  return {
    dias, de, ate, total: no.length,
    serie: { ...serie, pontos },
    assuntos: o.usaAssunto ? arvoreDosAssuntos(no.map((x) => x.c.assunto)) : null,
    tipos: o.usaTipo ? contarOsTipos(no.map((x) => x.c.tipo)) : null,
    chamados: [...no].sort((a, b) => (a.c.abertoEm < b.c.abertoEm ? 1 : a.c.abertoEm > b.c.abertoEm ? -1 : 0))
      .map((x) => ({ ...x.c, coluna: coluna(x.dia) })),
  };
}

// =====================================================================
//  OS AVISOS DO PORTAL (2.5)
// =====================================================================

/** O tom do aviso: a cor e o ícone da faixa no alto do portal. */
export const TONS_DO_AVISO = ['info', 'atencao', 'manutencao', 'resolvido'] as const;
export type TomDoAviso = (typeof TONS_DO_AVISO)[number];
export const NOME_TOM_DO_AVISO: Record<TomDoAviso, string> = {
  info: 'Informação', atencao: 'Atenção (algo fora do normal)', manutencao: 'Manutenção programada', resolvido: 'Resolvido (voltou ao normal)',
};
/** Para quem o aviso vale: todos os clientes da base, os que têm certos produtos, ou os clientes escolhidos. */
export const PUBLICOS_DO_AVISO = ['todos', 'produtos', 'clientes'] as const;
export type PublicoDoAviso = (typeof PUBLICOS_DO_AVISO)[number];
export const NOME_PUBLICO_DO_AVISO: Record<PublicoDoAviso, string> = { todos: 'Todos os clientes', produtos: 'Quem tem estes produtos', clientes: 'Só estes clientes' };

const semRepetir = (v: string[]) => [...new Set(v)];
/**
 * O aviso pelo WhatsApp oficial (2.6.6): o número que manda, o modelo aprovado (os dois lidos do LineChat) e o que vai em cada
 * variável dele — um texto com {link}, {nome}, {contato}, {cliente}, {titulo} e {texto}. As contas estão em `avisos-whatsapp.ts`.
 */
export const WhatsAppDoAvisoSchema = z.object({
  numero: z.string().trim().max(30).transform((v) => numeroWhatsApp(v) ?? '').refine((v) => !!v, 'Escolha o número que manda o aviso.'),
  modeloId: z.string().trim().min(1, 'Escolha o modelo da mensagem.').max(120),
  variaveis: z.record(z.string().min(1).max(60), z.string().trim().max(1000)).default({}),
});
export type WhatsAppDoAviso = z.infer<typeof WhatsAppDoAvisoSchema>;
const doAviso = {
  titulo: z.string().trim().min(3, 'Escreva o título do aviso').max(120, 'O título vai até 120 letras'),
  texto: z.string().max(2000, 'O texto vai até 2.000 letras').nullish().transform((v) => (v && v.trim() ? textoLimpo(v) : null)),
  tom: z.enum(TONS_DO_AVISO).default('info'),
  /** a notícia ou o tutorial que o link do aviso abre (2.6.6); nulo: o link abre o próprio aviso */
  artigoId: z.string().max(60).nullish().transform((v) => v || null),
};
/**
 * Publicar (ou corrigir) um aviso. Vale do momento em que é publicado até o `fim` — ou até alguém encerrar. `mandarEmail`
 * e `mandarWhatsapp` (o pedido do Luan: "tem que ter a opção de, além desses avisos, enviar notificação por e-mail e por
 * WhatsApp também"): só valem ao publicar; corrigir o aviso não manda de novo.
 */
export const AvisoDoPortalGravarSchema = z.object({
  ...doAviso,
  publico: z.enum(PUBLICOS_DO_AVISO).default('todos'),
  produtos: z.array(z.string().min(1).max(60)).max(50).default([]).transform(semRepetir),
  clientes: z.array(z.string().min(1).max(60)).max(500).default([]).transform(semRepetir),
  /** dos clientes do público, só quem é supervisor vê e recebe (2.6.6, decisão 0084). Sem o campo, ao corrigir, fica como estava */
  soSupervisores: z.boolean().optional(),
  /** até quando aparece (o instante, com o fuso); nulo: até alguém encerrar */
  fim: z.string().datetime({ offset: true, message: 'Escreva o dia e a hora em que o aviso sai do ar.' }).nullish().transform((v) => v ?? null),
  mandarEmail: z.boolean().default(false),
  mandarWhatsapp: z.boolean().default(false),
  /** com `mandarWhatsapp`: o número, o modelo e as variáveis (2.6.6) */
  whatsapp: WhatsAppDoAvisoSchema.nullish().transform((v) => v ?? null),
  /** com uma notícia (ou um tutorial) ligada: manda só para quem tem acesso ao portal e ainda não a abriu (2.6.6, decisão 0082) */
  soQuemNaoViu: z.boolean().default(false),
}).superRefine((a, ctx) => {
  if (a.publico === 'produtos' && !a.produtos.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['produtos'], message: 'Escolha pelo menos um produto.' });
  if (a.publico === 'clientes' && !a.clientes.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['clientes'], message: 'Escolha pelo menos um cliente.' });
});
export type AvisoDoPortalGravar = z.infer<typeof AvisoDoPortalGravarSchema>;
export type AvisoDoPortalGravarEntrada = z.input<typeof AvisoDoPortalGravarSchema>;
/**
 * Mandar de novo um aviso que está no ar (2.6.6, decisão 0082; o Luan: "quero ter uma opção de enviar para quem ainda n visualizou"): o
 * mesmo link, só para quem tem acesso ao portal e ainda não viu, ou para todos os que têm acesso. Nada muda no portal.
 */
export const MandarAvisoSchema = z.object({
  soQuemNaoViu: z.boolean().default(true),
  mandarEmail: z.boolean().default(false),
  mandarWhatsapp: z.boolean().default(false),
  whatsapp: WhatsAppDoAvisoSchema.nullish().transform((v) => v ?? null),
}).refine((d) => d.mandarEmail || d.mandarWhatsapp, { message: 'Marque por onde mandar: o WhatsApp, o e-mail ou os dois.', path: ['mandarWhatsapp'] });
export type MandarAviso = z.infer<typeof MandarAvisoSchema>;
export type MandarAvisoEntrada = z.input<typeof MandarAvisoSchema>;
/** Mandar um teste do aviso pelo WhatsApp, para um número só, antes de publicar (2.6.6). */
export const TestarAvisoSchema = z.object({
  ...doAviso, whatsapp: WhatsAppDoAvisoSchema,
  para: z.string().max(30).transform((v) => numeroWhatsApp(v) ?? '').refine((v) => !!v, 'Digite um WhatsApp válido: DDD + número, como (71) 99999-0000.'),
});
export type TestarAviso = z.infer<typeof TestarAvisoSchema>;
export type TestarAvisoEntrada = z.input<typeof TestarAvisoSchema>;

/** Só o público (a conta de a quem o aviso vai, antes de publicar) e a novidade ligada, para saber quem já a viu. */
export const PublicoDoAvisoSchema = z.object({
  publico: z.enum(PUBLICOS_DO_AVISO).default('todos'),
  produtos: z.array(z.string().min(1).max(60)).max(50).default([]),
  clientes: z.array(z.string().min(1).max(60)).max(500).default([]),
  soSupervisores: z.boolean().default(false),
  artigoId: z.string().max(60).nullish().transform((v) => v || null),
});
export type PublicoDoAvisoEntrada = z.input<typeof PublicoDoAvisoSchema>;

/** O aviso vale para este cliente? */
export function avisoValePara(
  a: { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[] }, c: { clienteId: string; produtos: Iterable<string> },
): boolean {
  if (a.publico === 'todos') return true;
  if (a.publico === 'clientes') return a.clientes.includes(c.clienteId);
  const tem = new Set(c.produtos);
  return a.produtos.some((p) => tem.has(p));
}
/** O aviso vale para esta pessoa? O cliente dela está no público e, no que é só para supervisores, ela é um. */
export const avisoValeParaAPessoa = (
  a: Parameters<typeof avisoValePara>[0] & { soSupervisores: boolean }, p: Parameters<typeof avisoValePara>[1] & { supervisor: boolean },
): boolean => avisoValePara(a, p) && (!a.soSupervisores || p.supervisor);

export type SituacaoDoAviso = 'no_ar' | 'encerrado';
/** No ar até alguém encerrar (`ativo` falso) ou o fim chegar. */
export function situacaoDoAviso(a: { ativo: boolean; fim: string | Date | null }, agora: Date = new Date()): SituacaoDoAviso {
  if (!a.ativo) return 'encerrado';
  if (a.fim && new Date(a.fim).getTime() <= agora.getTime()) return 'encerrado';
  return 'no_ar';
}

const PREFIXO_DO_TOM: Record<TomDoAviso, string> = { info: '', atencao: 'Atenção: ', manutencao: 'Manutenção programada: ', resolvido: 'Resolvido: ' };
/** O aviso por e-mail (texto puro): o título, o texto, o link da página dele no portal (2.6.6) e o nome do portal. */
export function emailDoAviso(a: { titulo: string; texto: string | null; tom: TomDoAviso }, o: { portal: string; link: string }): { assunto: string; texto: string } {
  return { assunto: `${PREFIXO_DO_TOM[a.tom]}${a.titulo}`, texto: [a.titulo, a.texto, `Veja no portal: ${o.link}`, o.portal].filter(Boolean).join('\n\n') };
}

/** Um contato de um cliente do público do aviso: da aba Contatos (`id`) ou, com `doPortal`, um login do portal que é um e-mail. */
export type ContatoParaAviso = { id?: string; clienteId: string; nome: string; email: string | null; whatsapp: string | null; doPortal?: boolean };
export type DestinoDoAviso = { para: string; nome: string; clienteId: string };
/**
 * A quem o aviso vai: os e-mails e os WhatsApps dos contatos, sem repetir endereço nem número (o primeiro contato com o
 * endereço fica com ele). O WhatsApp sai como a API quer (só dígitos, com o 55); o que não é número não entra.
 */
export function destinatariosDoAviso(contatos: readonly ContatoParaAviso[]): { emails: DestinoDoAviso[]; whatsapps: DestinoDoAviso[] } {
  const emails = new Map<string, DestinoDoAviso>();
  const whatsapps = new Map<string, DestinoDoAviso>();
  for (const c of contatos) {
    const email = (c.email ?? '').trim().toLowerCase();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !emails.has(email)) emails.set(email, { para: email, nome: c.nome, clienteId: c.clienteId });
    const numero = numeroWhatsApp(c.whatsapp);
    if (numero && !whatsapps.has(numero)) whatsapps.set(numero, { para: numero, nome: c.nome, clienteId: c.clienteId });
  }
  return { emails: [...emails.values()], whatsapps: [...whatsapps.values()] };
}
/** A quantos e-mails e WhatsApps a mensagem vai. */
export type ContaDoEnvio = { emails: number; whatsapps: number };
export function contaDoEnvio(contatos: readonly ContatoParaAviso[]): ContaDoEnvio {
  const d = destinatariosDoAviso(contatos);
  return { emails: d.emails.length, whatsapps: d.whatsapps.length };
}

/** O aviso como o cliente vê (a faixa no alto do portal). */
export type AvisoDoPortal = {
  id: string; titulo: string; texto: string | null; tom: TomDoAviso; desde: string; fim: string | null;
  /** a página do aviso no portal (2.6.6): /portal/aviso/<código> */
  caminho: string;
  /** a notícia (ou o tutorial) do aviso, no ar (2.6.6): a faixa e a página levam a ela */
  artigo: { tipo: TipoDeArtigoDoPortal; titulo: string; caminho: string } | null;
  /** só os supervisores dos clientes veem (e a equipe) */
  soSupervisores: boolean;
};
/** O aviso na página dele e na lista dos avisos (2.6.6). `teste`: o "Mandar um teste", que só a equipe abre. */
export type PaginaDoAviso = AvisoDoPortal & { situacao: SituacaoDoAviso; teste: boolean };
/** Como foi o envio de um canal: quantos eram, quantos foram e os que falharam (com o motivo). */
export type EnvioDoCanal = { total: number; enviados: number; falhas: Array<{ para: string; erro: string }> };
export type EnvioDoAviso = {
  email: EnvioDoCanal | null; whatsapp: EnvioDoCanal | null; comecouEm: string; terminouEm: string | null;
  /** foi só para quem ainda não tinha visto (2.6.6); sem isto, para todos do público */
  soQuemNaoViu?: boolean;
  /** quem mandou, quando foi mandado de novo (o primeiro envio é de quem publicou) */
  por?: string | null;
};
/** O aviso como a equipe vê (Base dos clientes › Avisos). */
export type AvisoDoPortalNaEquipe = Omit<AvisoDoPortal, 'artigo' | 'caminho'> & {
  /** o endereço que vai na mensagem (2.6.6): a página do aviso no portal, com login */
  link: string;
  /** o que o link abre; `noAr` falso: a novidade saiu do ar depois, e o link mostra só o aviso */
  artigo: { id: string; tipo: TipoDeArtigoDoPortal; titulo: string; caminho: string; noAr: boolean; soSupervisores: boolean } | null;
  /** por onde o WhatsApp saiu: o número e o nome do modelo */
  whatsapp: { numero: string; modelo: string } | null;
  publico: PublicoDoAviso; produtos: Array<{ id: string; nome: string }>; clientes: Array<{ id: string; nome: string }>;
  situacao: SituacaoDoAviso; mandarEmail: boolean; mandarWhatsapp: boolean;
  /** o último envio e, quando foi mandado de novo (2.6.6), os de antes, do mais novo para o mais antigo */
  envio: EnvioDoAviso | null; enviosAnteriores: EnvioDoAviso[];
  /** quantas pessoas do público com acesso ao portal já viram, e quantas são (2.6.6) */
  viram: { pessoas: number; de: number };
  criadoPor: string | null; criadoEm: string;
};
/** O que dá para escolher no Novo aviso para o WhatsApp (2.6.6): os números oficiais do LineChat, com os modelos de cada um. */
export type OpcoesDoWhatsAppNoAviso = {
  /** por que o aviso ainda não sai pelo WhatsApp (nulo: pronto) */
  falta: string | null;
  numeros: NumeroDoLineChat[];
  /** a escolha do último aviso (ou teste): a tela já abre com ela */
  escolha: WhatsAppDoAviso | null;
  linkDeExemplo: string;
};
// =====================================================================
//  O USO DO PORTAL (2.5): o "Isso resolveu?" e as buscas
// =====================================================================

/** A resposta do "Isso resolveu?" de um tutorial. */
export const PortalAvaliacaoSchema = z.object({ resolveu: z.boolean() });

/** A busca como se compara: sem acento, sem maiúscula e sem pontuação ("Transferência!" e "transferencia" são a mesma). */
export const termoDaBusca = (q: string) => paraBusca(q).replace(/[^a-z0-9]+/g, ' ').trim();

export type BuscaNoUso = { termo: string; exemplo: string; vezes: number; semResultado: number; clientes: number; ultima: string };
/**
 * As buscas do período, juntas pelo termo: quantas vezes, quantas não acharam nada, de quantos clientes e a última (com o
 * jeito que a pessoa escreveu). Primeiro as que mais ficaram sem resultado — os próximos tutoriais a escrever —, depois as
 * mais feitas.
 */
export function resumoDasBuscas(linhas: ReadonlyArray<{ q: string; termo: string; resultados: number; clienteId: string | null; em: string }>): BuscaNoUso[] {
  const porTermo = new Map<string, BuscaNoUso & { deQuem: Set<string> }>();
  for (const l of linhas) {
    let b = porTermo.get(l.termo);
    if (!b) { b = { termo: l.termo, exemplo: l.q, vezes: 0, semResultado: 0, clientes: 0, ultima: l.em, deQuem: new Set() }; porTermo.set(l.termo, b); }
    b.vezes++;
    if (l.resultados <= 0) b.semResultado++;
    if (l.clienteId) b.deQuem.add(l.clienteId);
    if (l.em >= b.ultima) { b.ultima = l.em; b.exemplo = l.q; }
  }
  return [...porTermo.values()]
    .map(({ deQuem, ...b }) => ({ ...b, clientes: deQuem.size }))
    .sort((a, b) => b.semResultado - a.semResultado || b.vezes - a.vezes || (a.ultima < b.ultima ? 1 : -1));
}

export const PERIODOS_DO_USO = [30, 90, 365] as const;
export const PortalUsoSchema = z.object({ dias: z.coerce.number().int().refine((d) => (PERIODOS_DO_USO as readonly number[]).includes(d), 'Período inválido').default(30) });
/** `pessoas` (08/12): quantas pessoas dos clientes viram o tutorial no período (as visualizações são o total, de sempre). */
export type TutorialNoUso = { numero: number; titulo: string; produto: string | null; visualizacoes: number; sim: number; nao: number; pessoas: number };

/**
 * A tabela "O tutorial resolveu?" do Uso: os tutoriais com resposta ou com alguém que viu no período (08/12: o Luan quer ver
 * "quem visualizou"). Primeiro os que mais ouviram "não", depois os com mais respostas, depois os mais vistos. As respostas e as
 * visitas chegam já do período; o tutorial que não está em `artigos` (o da lixeira, a notícia) não entra.
 */
export function tutoriaisNoUso(
  artigos: ReadonlyArray<{ id: string; numero: number; titulo: string; produto: string | null; visualizacoes: number }>,
  respostas: ReadonlyArray<{ tutorialId: string; resolveu: boolean }>,
  visitas: ReadonlyArray<{ tutorialId: string; portalUserId: string }>,
): TutorialNoUso[] {
  const conta = new Map<string, { sim: number; nao: number; quem: Set<string> }>();
  const de = (id: string) => { let c = conta.get(id); if (!c) { c = { sim: 0, nao: 0, quem: new Set() }; conta.set(id, c); } return c; };
  for (const r of respostas) { const c = de(r.tutorialId); if (r.resolveu) c.sim++; else c.nao++; }
  for (const v of visitas) de(v.tutorialId).quem.add(v.portalUserId);
  return artigos.filter((a) => conta.has(a.id)).map((a) => {
    const c = conta.get(a.id)!;
    return { numero: a.numero, titulo: a.titulo, produto: a.produto, visualizacoes: a.visualizacoes, sim: c.sim, nao: c.nao, pessoas: c.quem.size };
  }).sort((a, b) => b.nao - a.nao || (b.sim + b.nao) - (a.sim + a.nao) || b.pessoas - a.pessoas || a.numero - b.numero);
}

/** Quem respondeu o "Isso resolveu?" de um tutorial (a última resposta de cada pessoa) e quem o viu, no período. */
export type RespostaNoUso = { nome: string; login: string; cliente: string; resolveu: boolean; em: string };
export type VisitaNoUso = { nome: string; login: string; cliente: string; vezes: number; primeira: string; ultima: string };
export type QuemNoTutorial = { numero: number; titulo: string; produto: string | null; dias: number; respostas: RespostaNoUso[]; visitas: VisitaNoUso[] };
/** A ordem do detalhe: primeiro quem disse "não" (do mais recente para o mais antigo), depois quem disse "sim"; quem viu, do mais recente. */
export function arrumarQuemNoTutorial(respostas: readonly RespostaNoUso[], visitas: readonly VisitaNoUso[]): { respostas: RespostaNoUso[]; visitas: VisitaNoUso[] } {
  const recente = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);
  return {
    respostas: [...respostas].sort((a, b) => Number(a.resolveu) - Number(b.resolveu) || recente(a.em, b.em) || a.nome.localeCompare(b.nome, 'pt-BR')),
    visitas: [...visitas].sort((a, b) => recente(a.ultima, b.ultima) || a.nome.localeCompare(b.nome, 'pt-BR')),
  };
}
/** O relatório de Uso (Base dos clientes › Uso), dos últimos `dias`. As visualizações são o total de cada tutorial (não têm data). */
export type UsoDoPortal = {
  dias: number;
  /** quem entrou no período: as pessoas e as empresas delas */
  pessoasQueEntraram: number; clientesQueEntraram: number;
  chamadosPeloPortal: number; mensagensDoCliente: number;
  /** os tutoriais com resposta no "Isso resolveu?" ou com alguém que viu (08/12): primeiro os que mais disseram "não" */
  tutoriais: TutorialNoUso[];
  buscas: BuscaNoUso[];
};

// =====================================================================
//  O E-MAIL DE ENVIO (2.5): a conta que manda os avisos do portal por e-mail
// =====================================================================

export const SEGURANCAS_DO_EMAIL = ['starttls', 'ssl', 'nenhuma'] as const;
export type SegurancaDoEmail = (typeof SEGURANCAS_DO_EMAIL)[number];
export const NOME_SEGURANCA_DO_EMAIL: Record<SegurancaDoEmail, string> = { starttls: 'STARTTLS (porta 587)', ssl: 'SSL/TLS (porta 465)', nenhuma: 'Sem criptografia (porta 25)' };

/** O que falta para o e-mail sair (nulo: pronto). A tela e o envio dizem a mesma frase. */
export function faltaNoEmail(a: { ativo: boolean; servidor: string; remetenteEmail: string; usuario: string; temSenha: boolean }): string | null {
  if (!a.ativo) return 'O e-mail de envio está desligado (Base dos clientes › Ajustes).';
  if (!a.servidor.trim()) return 'Falta o servidor de saída (SMTP) do e-mail de envio.';
  if (!a.remetenteEmail.trim()) return 'Falta o e-mail do remetente.';
  if (a.usuario.trim() && !a.temSenha) return 'Falta a senha do e-mail de envio.';
  return null;
}

/**
 * A conta de e-mail que manda os avisos (SMTP). A senha só vem quando muda (vazia: fica a guardada) e vai para o cofre —
 * nunca volta na leitura. Ligado, pede o servidor e o remetente.
 */
export const EmailAjustesSchema = z.object({
  ativo: z.boolean().default(false),
  servidor: z.string().trim().max(200).default(''),
  porta: z.coerce.number().int().min(1, 'Porta inválida').max(65535, 'Porta inválida').default(587),
  seguranca: z.enum(SEGURANCAS_DO_EMAIL).default('starttls'),
  usuario: z.string().trim().max(200).default(''),
  senha: z.string().max(500).optional(),
  remetenteNome: z.string().trim().max(80).default(''),
  remetenteEmail: z.union([z.literal(''), z.string().trim().email('E-mail do remetente inválido').max(160)]).default(''),
}).superRefine((a, ctx) => {
  if (!a.ativo) return;
  if (!a.servidor) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['servidor'], message: 'Para ligar, escreva o servidor de saída (SMTP).' });
  if (!a.remetenteEmail) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['remetenteEmail'], message: 'Para ligar, escreva o e-mail do remetente.' });
});
export type EmailAjustes = z.infer<typeof EmailAjustesSchema>;
export type EmailAjustesEntrada = z.input<typeof EmailAjustesSchema>;
export type EmailGuardado = Omit<EmailAjustes, 'senha'> & { ultimoTeste: { em: string; ok: boolean; mensagem: string } | null };
export const EMAIL_AJUSTES_PADRAO: EmailGuardado = { ativo: false, servidor: '', porta: 587, seguranca: 'starttls', usuario: '', remetenteNome: '', remetenteEmail: '', ultimoTeste: null };
/** O e-mail de envio como a tela vê: sem a senha, com o "tem senha guardada" e o que falta. */
export type EmailAjustesTela = EmailGuardado & { temSenha: boolean; falta: string | null };
export const EmailTestarSchema = z.object({ para: z.string().trim().email('E-mail inválido').max(160) });
