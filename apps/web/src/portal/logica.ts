/**
 * As contas das páginas do portal do cliente (Patch 2.5), separadas das telas para terem teste: o menu, os avisos que a
 * pessoa dispensou, a lista de chamados, as frases do Início, o formulário da implantação e a conferência do print.
 */
import {
  chamadoEmAbertoNoPortal, MAX_BYTES_DA_IMAGEM_DO_PORTAL, MAX_IMAGENS_DO_CHAMADO_DO_PORTAL, numeroWhatsApp, paraBusca, pendentesDoCliente, textoDoValor, valorPreenchido,
  type AvisoDoPortal, type PaginaDoAviso, type CampoNoPortal, type ChamadoDoPortal, type FaseNoPortal, type MostraDoPortal, type ResumoDoPortal,
  NOME_SEM_TOPICO, type TopicoNoCartao, type AparelhoNoPortal, type FaseDaImplantacao, type ItemDaFase,
} from '@gestor/shared';
import { data as dataCurta } from '../lib/format.js';

// ---------- o Abrir chamado (08/12) ----------

export type ComoAbrirChamado = 'portal' | 'whatsapp';
/**
 * Para onde o botão Abrir chamado leva: o formulário do portal, quando os ajustes ligam; senão, o WhatsApp do suporte, com a
 * mensagem pronta (08/12, o Luan: "por enquanto não quero que tenha a opção de abrir chamados pelo portal… quando clicar em
 * abrir chamado vai ser direcionado para nosso WhatsApp"). Sem o formulário e sem um WhatsApp que dê para chamar, o botão não
 * aparece: o contato do suporte continua escrito por extenso.
 */
export function comoAbrirChamado(mostra: Pick<MostraDoPortal, 'abrirChamado'>, whatsapp: string | null | undefined): ComoAbrirChamado | null {
  if (mostra.abrirChamado) return 'portal';
  return whatsapp && numeroWhatsApp(whatsapp) ? 'whatsapp' : null;
}

/** A mensagem pronta do WhatsApp: quem é, de que empresa e, quando a página sabe, sobre o quê (o tutorial, a busca, o cadastro). */
export function mensagemParaAbrirChamado(d: { nome: string; empresa: string; sobre?: string | null; link?: string | null }): string {
  const sobre = d.sobre?.trim();
  return `Olá! Sou ${d.nome}, da empresa ${d.empresa}. Quero abrir um chamado${sobre ? ` ${sobre}` : ''}.${d.link ? `\n${d.link}` : ''}`;
}

// ---------- pedir ajuda com um aparelho (os Equipamentos, 2.6) ----------

/** O MAC, o número de série ou nada (headset, cabo), do jeito que está na etiqueta. */
export const etiquetaDoAparelho = (a: Pick<AparelhoNoPortal, 'identificacao'>) =>
  a.identificacao ? `${a.identificacao.tipo === 'mac' ? 'MAC' : 'N/S'} ${a.identificacao.texto}` : null;

/**
 * O que o Pedir ajuda de um aparelho já leva: o título do formulário (até 140 letras) e o complemento da mensagem do WhatsApp —
 * o modelo, o MAC ou a série e a unidade, para a equipe achar o aparelho sem perguntar.
 */
export function assuntoDoAparelho(modelo: string, a: Pick<AparelhoNoPortal, 'identificacao' | 'unidade'>): { titulo: string; sobre: string } {
  const etiqueta = etiquetaDoAparelho(a);
  const fim = etiqueta ? ` (${etiqueta})` : '';
  const nome = modelo.length + fim.length + 9 > 140 ? `${modelo.slice(0, Math.max(10, 140 - 10 - fim.length))}…` : modelo;
  return {
    titulo: `Aparelho ${nome}${fim}`,
    sobre: `sobre o aparelho ${modelo}${fim}${a.unidade ? `, da unidade ${a.unidade}` : ''}`,
  };
}

// ---------- o destaque dos Tutoriais (08/12) ----------

/**
 * Os tutoriais em destaque da página Tutoriais (e da página do produto): os marcados "Em destaque" no editor, na ordem da lista,
 * até seis (o Luan: "dentro do Tutoriais eu quero que tenha um destaque… o tutorial geral com todo o passeio pelo módulo").
 */
export function destaquesDosTutoriais<T extends { destaque: boolean }>(itens: readonly T[], max = 6): T[] {
  return itens.filter((t) => t.destaque).slice(0, max);
}

/** Um grupo de tutoriais no portal (2.6): o produto (nome vazio na página de um produto só) e os tópicos dele. */
export type GrupoDeTutoriais<T> = { chave: string; nome: string; cor: string | null; topicos: Array<{ chave: string; nome: string; itens: T[] }> };

/**
 * Os tutoriais agrupados (2.6, o Luan: "quero que fique separado por produto, que é o que já tem hoje […] e dentro dos produtos
 * tem os tópicos"). Com `porProduto` (a página Todos): um grupo por produto, pelo nome, com o Geral por último; sem (a página de
 * um produto, ou a do Geral): um grupo só. Dentro, os tópicos na ordem da equipe e os sem tópico no fim, em "Outros"; sem tópico
 * nenhum, uma lista só (o `nome` vazio: a tela não põe subtítulo). A ordem dos itens é a que veio.
 */
export function gruposDosTutoriais<T extends { produto: { id: string; nome: string; cor: string } | null; topico: TopicoNoCartao | null }>(
  itens: readonly T[], porProduto: boolean,
): GrupoDeTutoriais<T>[] {
  const produtos = new Map<string, { nome: string; cor: string | null; itens: T[] }>();
  for (const t of itens) {
    const chave = porProduto ? t.produto?.id ?? 'geral' : '';
    if (!produtos.has(chave)) produtos.set(chave, { nome: porProduto ? t.produto?.nome ?? 'Geral' : '', cor: porProduto ? t.produto?.cor ?? null : null, itens: [] });
    produtos.get(chave)!.itens.push(t);
  }
  const topicosDe = (lista: T[]) => {
    if (!lista.some((t) => t.topico)) return [{ chave: '', nome: '', itens: lista }];
    const m = new Map<string, { topico: TopicoNoCartao | null; itens: T[] }>();
    for (const t of lista) {
      const k = t.topico?.id ?? '';
      if (!m.has(k)) m.set(k, { topico: t.topico, itens: [] });
      m.get(k)!.itens.push(t);
    }
    return [...m.values()]
      .sort((a, b) => (a.topico ? 0 : 1) - (b.topico ? 0 : 1) || (a.topico?.ordem ?? 0) - (b.topico?.ordem ?? 0) || (a.topico?.nome ?? '').localeCompare(b.topico?.nome ?? '', 'pt-BR'))
      .map((g) => ({ chave: g.topico?.id ?? 'outros', nome: g.topico?.nome ?? NOME_SEM_TOPICO, itens: g.itens }));
  };
  return [...produtos.entries()]
    .sort(([a, ga], [b, gb]) => Number(a === 'geral') - Number(b === 'geral') || ga.nome.localeCompare(gb.nome, 'pt-BR'))
    .map(([chave, g]) => ({ chave, nome: g.nome, cor: g.cor, topicos: topicosDe(g.itens) }));
}

// ---------- o menu ----------

export type IdDoDestino = 'inicio' | 'noticias' | 'tutoriais' | 'chamados' | 'implantacao' | 'equipamentos' | 'empresa';
export type Destino = { id: IdDoDestino; nome: string; para: string };

/**
 * Os destinos do menu (o de cima, no computador, e a barra de baixo, no celular: no máximo cinco, ver `destinosDaBarra`). O
 * Início, as Notícias (2.6.6, o Luan: "podia ter uma parte de noticias/avisos aqui"; os Avisos ficam na aba ao lado) e os Tutoriais
 * existem sempre; os Chamados e a Empresa, quando os ajustes do portal ligam; a Implantação, quando a empresa tem uma — andando ou concluída (2.6.1, o Luan em 14/12: concluída, continua no menu para o cliente rever); os
 * Equipamentos (2.6), quando os ajustes ligam e a empresa tem aparelho da Ingline (sem nenhum, seria uma aba vazia).
 */
export function destinosDoMenu(mostra: MostraDoPortal, resumo?: ResumoDoPortal): Destino[] {
  const temImplantacao = mostra.implantacao && !!resumo?.implantacao;
  return [
    { id: 'inicio' as const, nome: 'Início', para: '/portal' },
    { id: 'noticias' as const, nome: 'Notícias', para: '/portal/noticias' },
    { id: 'tutoriais' as const, nome: 'Tutoriais', para: '/portal/tutoriais' },
    ...(mostra.chamados ? [{ id: 'chamados' as const, nome: 'Chamados', para: '/portal/chamados' }] : []),
    ...(temImplantacao ? [{ id: 'implantacao' as const, nome: 'Implantação', para: '/portal/implantacao' }] : []),
    ...(mostra.equipamentos && !!resumo?.equipamentos?.total ? [{ id: 'equipamentos' as const, nome: 'Equipamentos', para: '/portal/equipamentos' }] : []),
    ...(mostra.empresa ? [{ id: 'empresa' as const, nome: 'Empresa', para: '/portal/empresa' }] : []),
  ];
}

/**
 * A barra de baixo do celular cabe cinco destinos. Quando passa, saem para o menu da logo, nesta ordem, as Notícias (as últimas já
 * estão no Início) e a Empresa (só para ler, a menos visitada).
 */
export const MAX_NA_BARRA = 5;
const SAEM_DA_BARRA = ['noticias', 'empresa'] as const;
export function destinosDaBarra(destinos: readonly Destino[]): { naBarra: Destino[]; noMenuDaConta: Destino[] } {
  let naBarra = [...destinos];
  const fora: Destino[] = [];
  for (const id of SAEM_DA_BARRA) {
    if (naBarra.length <= MAX_NA_BARRA) break;
    fora.push(...naBarra.filter((d) => d.id === id));
    naBarra = naBarra.filter((d) => d.id !== id);
  }
  return { naBarra: naBarra.slice(0, MAX_NA_BARRA), noMenuDaConta: [...fora, ...naBarra.slice(MAX_NA_BARRA)] };
}

/** O destino que a página de agora marca no menu (a busca e o tutorial são dos Tutoriais; a conta, de nenhum). */
export function destinoAtual(pathname: string): IdDoDestino | null {
  const resto = pathname.replace(/^\/portal\/?/, '').split('/')[0] ?? '';
  if (!resto) return 'inicio';
  if (resto === 'noticias' || resto === 'avisos' || resto === 'aviso') return 'noticias';
  if (resto === 'tutoriais' || resto === 'produto' || resto === 'busca' || resto === 'a') return 'tutoriais';
  if (resto === 'chamados' || resto === 'implantacao' || resto === 'equipamentos' || resto === 'empresa') return resto;
  return null;
}

// ---------- os avisos (a faixa no alto) ----------

const CHAVE_DOS_DISPENSADOS = 'portal.avisos.dispensados';
type Guardador = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };

/**
 * Os avisos da faixa: os que esta pessoa ainda não fechou. `aqui` (2.6.6): na página do aviso, ou na da notícia que ele leva, a faixa
 * não o repete; na lista dos avisos, ela não aparece.
 */
export const avisosAVista = (avisos: readonly AvisoDoPortal[], dispensados: readonly string[], aqui = ''): AvisoDoPortal[] =>
  aqui === '/portal/avisos' ? [] : avisos.filter((a) => !dispensados.includes(a.id) && a.caminho !== aqui && a.artigo?.caminho !== aqui);

/** Os últimos avisos no Início (2.6.6), sem repetir os da faixa: os encerrados e os que a pessoa fechou, até três. */
export const avisosNoInicio = (todos: readonly PaginaDoAviso[], dispensados: readonly string[]): PaginaDoAviso[] =>
  todos.filter((a) => a.situacao === 'encerrado' || dispensados.includes(a.id)).slice(0, 3);

/** A lista depois de fechar um aviso: sem repetir, e só com os que ainda estão no ar (a lista não cresce para sempre). */
export function dispensar(dispensados: readonly string[], id: string, noAr: readonly string[]): string[] {
  return [...new Set([...dispensados, id])].filter((x) => noAr.includes(x));
}

/** O que este navegador lembra (cada pessoa, no aparelho dela). Sem armazenamento, ou com ele quebrado, só não lembra. */
export function lerDispensados(storage: Pick<Guardador, 'getItem'> | null | undefined): string[] {
  try {
    const lido: unknown = JSON.parse(storage?.getItem(CHAVE_DOS_DISPENSADOS) ?? '[]');
    return Array.isArray(lido) ? lido.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}
export function gravarDispensados(storage: Pick<Guardador, 'setItem'> | null | undefined, ids: readonly string[]): void {
  try { storage?.setItem(CHAVE_DOS_DISPENSADOS, JSON.stringify(ids)); } catch { /* sem armazenamento: o aviso volta na próxima visita */ }
}

// ---------- os chamados ----------

/**
 * A lista em duas partes: em aberto (o que espera a resposta da pessoa no alto; o resto na ordem do servidor, pela última
 * mexida) e os resolvidos e encerrados, do que acabou por último para o mais antigo.
 */
export function separarChamados(items: readonly ChamadoDoPortal[]): { abertos: ChamadoDoPortal[]; encerrados: ChamadoDoPortal[] } {
  const abertos = items.filter((c) => chamadoEmAbertoNoPortal(c.situacao));
  const fim = (c: ChamadoDoPortal) => c.encerradoEm ?? c.atualizadoEm;
  return {
    abertos: [...abertos.filter((c) => c.situacao === 'aguardando_voce'), ...abertos.filter((c) => c.situacao !== 'aguardando_voce')],
    encerrados: items.filter((c) => !chamadoEmAbertoNoPortal(c.situacao)).sort((a, b) => (fim(a) < fim(b) ? 1 : fim(a) > fim(b) ? -1 : 0)),
  };
}

/** "A equipe respondeu": a última mensagem é da equipe e o chamado ainda está em aberto. */
export const temRespostaNova = (c: Pick<ChamadoDoPortal, 'ultimaDe' | 'situacao'>): boolean => c.ultimaDe === 'equipe' && chamadoEmAbertoNoPortal(c.situacao);

// ---------- o Início ----------

/** A frase dos chamados no Início, e o destaque quando algum espera a pessoa. */
export function fraseDosChamados(r: NonNullable<ResumoDoPortal['chamados']>): { titulo: string; destaque: string | null } {
  const titulo = r.abertos === 0 ? 'Nenhum chamado em aberto' : `${r.abertos} ${r.abertos === 1 ? 'chamado' : 'chamados'} em aberto`;
  const destaque = r.aguardandoVoce > 0 ? `${r.aguardandoVoce} ${r.aguardandoVoce === 1 ? 'espera' : 'esperam'} a sua resposta` : null;
  return { titulo, destaque };
}

/** O andamento da implantação: quantas fases já foram, de quantas, e a de agora. */
export function andamentoDasFases(fases: readonly FaseNoPortal[]): { feitas: number; total: number; atual: string | null } {
  return { feitas: fases.filter((f) => f.momento === 'feita').length, total: fases.length, atual: fases.find((f) => f.momento === 'atual')?.nome ?? null };
}

// ---------- o formulário da implantação ----------

/** O valor de cada campo como a tela edita: o texto (o número e a data também são texto), o sim ou não, e as opções marcadas. */
export type ValorNaTela = string | boolean | string[] | null;
export type ValoresDoFormulario = Record<string, ValorNaTela>;

/**
 * O valor do campo na tela: o do card ou, desde o 2.6.3, a resposta dele que ainda espera a equipe (é o que ele mandou por último;
 * a descartada não volta: o que vale é o do card).
 */
function valorNaTela(c: Pick<CampoNoPortal, 'tipo' | 'valor'> & { resposta?: CampoNoPortal['resposta'] }): ValorNaTela {
  const v = c.resposta?.situacao === 'esperando' && c.resposta.mandouValor ? c.resposta.valor : c.valor;
  switch (c.tipo) {
    case 'sim_nao': return typeof v === 'boolean' ? v : null;
    case 'lista_varios': return Array.isArray(v) ? [...v] : typeof v === 'string' && v ? [v] : [];
    case 'numero': return typeof v === 'number' ? String(v).replace('.', ',') : typeof v === 'string' ? v : '';
    case 'lista': return Array.isArray(v) ? v[0] ?? '' : typeof v === 'string' ? v : '';
    default: return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
  }
}
/** Os valores do formulário: só os campos que o cliente preenche (2.6.3: os que ele só vê não entram). */
export const valoresIniciais = (campos: readonly CampoNoPortal[]): ValoresDoFormulario =>
  Object.fromEntries(campos.filter((c) => (c.modo ?? 'preenche') === 'preenche' && c.tipo !== 'documento').map((c) => [c.id, valorNaTela(c)]));

/** Para comparar: o texto sem o espaço em volta, as opções marcadas sem contar a ordem. */
const paraComparar = (v: ValorNaTela | undefined): string => (Array.isArray(v) ? JSON.stringify([...v].sort()) : typeof v === 'string' ? `t:${v.trim()}` : JSON.stringify(v ?? null));
/** O que vai para o servidor: o vazio vai como nulo (tira o valor do campo). */
const paraMandar = (v: ValorNaTela | undefined): unknown => (Array.isArray(v) ? (v.length ? v : null) : typeof v === 'string' ? v.trim() || null : v ?? null);

/** Só os campos que a pessoa mudou (pelo id do campo), prontos para o servidor. */
export function oQueMudou(campos: readonly CampoNoPortal[], valores: ValoresDoFormulario): Record<string, unknown> {
  const antes = valoresIniciais(campos);
  return Object.fromEntries(campos.filter((c) => c.id in antes && c.id in valores && paraComparar(valores[c.id]) !== paraComparar(antes[c.id])).map((c) => [c.id, paraMandar(valores[c.id])]));
}

// ---------- o print do chamado ----------

/** Os tipos que o servidor aceita como print (confere pelos primeiros bytes): PNG, JPG, WEBP e GIF. */
const TIPOS_DE_PRINT = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
/** A imagem antes de mandar: a frase do que está errado, ou nulo. `jaTem`: quantas o chamado já tem. */
export function erroDaImagem(f: { name: string; type: string; size: number }, jaTem: number): string | null {
  if (jaTem >= MAX_IMAGENS_DO_CHAMADO_DO_PORTAL) return `São até ${MAX_IMAGENS_DO_CHAMADO_DO_PORTAL} imagens por chamado.`;
  if (!TIPOS_DE_PRINT.includes(f.type)) return `${f.name} não é uma imagem. Mande um print (PNG ou JPG).`;
  if (f.size > MAX_BYTES_DA_IMAGEM_DO_PORTAL) return `${f.name} é grande demais: cada imagem vai até ${Math.round(MAX_BYTES_DA_IMAGEM_DO_PORTAL / 1024 / 1024)} MB.`;
  return null;
}

// ---------- quando foi ----------

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dois = (n: number) => String(n).padStart(2, '0');
/**
 * Quando foi, em palavras, no relógio de quem está olhando: "agora há pouco", "há 25 minutos", "hoje às 09:05", "ontem às
 * 23:40", "há 3 dias", "20 de novembro"; de outro ano, a data inteira. O que não é uma data vira vazio.
 */
export function quando(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  const minutos = Math.floor((agora.getTime() - d.getTime()) / 60_000);
  if (minutos < 1) return 'agora há pouco';
  if (minutos < 60) return `há ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
  const meiaNoite = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((meiaNoite(agora) - meiaNoite(d)) / 86_400_000);
  const hora = `${dois(d.getHours())}:${dois(d.getMinutes())}`;
  if (dias <= 0) return `hoje às ${hora}`;
  if (dias === 1) return `ontem às ${hora}`;
  if (dias < 7) return `há ${dias} dias`;
  if (d.getFullYear() === agora.getFullYear()) return `${d.getDate()} de ${MESES[d.getMonth()]}`;
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** O dia da notícia (08/12): "Hoje", "Ontem", "2 de dezembro" e, de outro ano, "20 de dezembro de 2025" — a hora não importa. */
export function diaDaNoticia(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  const meiaNoite = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((meiaNoite(agora) - meiaNoite(d)) / 86_400_000);
  if (dias <= 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  return `${d.getDate()} de ${MESES[d.getMonth()]}${d.getFullYear() === agora.getFullYear() ? '' : ` de ${d.getFullYear()}`}`;
}

// ---------- o erro como o cliente lê ----------

/**
 * A frase do erro para o cliente. O limite de pedidos do servidor responde em inglês ("Rate limit exceeded…"): aqui ele vira
 * uma frase em português; os outros erros ficam com a frase do servidor (`outra`).
 */
export function fraseDoErro(e: unknown, outra: (e: unknown) => string): string {
  const status = typeof e === 'object' && e !== null ? (e as { status?: unknown }).status : undefined;
  return status === 429 ? 'Muitos pedidos em pouco tempo. Espere alguns minutos e tente de novo, ou chame o suporte.' : outra(e);
}

// ---------- a fase da implantação aberta (2.6.2, decisão 0076) ----------

/** As datas da fase em palavras: de quando a quando, em andamento, concluída, ainda vem; a pulada fica sem data. */
export function datasDaFase(f: FaseDaImplantacao, encerrada: boolean): string {
  if (f.momento === 'adiante') return 'Ainda vem';
  if (!f.inicio) return 'Sem data registrada';
  if (f.momento === 'atual') return encerrada ? `Concluída em ${dataCurta(f.inicio)}` : `Começou em ${dataCurta(f.inicio)} e está em andamento`;
  if (!f.fim || dataCurta(f.fim) === dataCurta(f.inicio)) return `Em ${dataCurta(f.inicio)}`;
  return `De ${dataCurta(f.inicio)} a ${dataCurta(f.fim)}`;
}

/**
 * A fase que abre sozinha: a de agora; sem itens nela (o "Implantado - Concluído" da implantação que acabou), a última de antes
 * que tem; sem nenhuma (a etapa saiu do painel), a primeira.
 */
export function faseAberta(fases: readonly FaseDaImplantacao[]): number {
  const agora = fases.findIndex((f) => f.momento === 'atual');
  if (agora < 0) return 0;
  if (fases[agora]!.itens.length) return agora;
  for (let i = agora - 1; i >= 0; i--) if (fases[i]!.itens.length) return i;
  return agora;
}

/** Os itens da fase para a tela: separados pelo produto quando há mais de um; o feito e, no que tem mais de um, a conta. */
export type ItemNaTela = { nome: string; feito: boolean; conta: string | null; em: string | null; campoId: string | null };
export function gruposDosItensDaFase(itens: readonly ItemDaFase[]): Array<{ produto: string | null; itens: ItemNaTela[] }> {
  const produtos = [...new Set(itens.map((i) => i.produto))];
  const separar = produtos.filter((p) => p !== null).length > 1 || (produtos.length > 1 && produtos.includes(null));
  // 2.6.3: a data de quando ficou feito e o campo (o que o cliente vê e o que ele preenche)
  const linha = (i: ItemDaFase): ItemNaTela => ({ nome: i.nome, feito: i.feitos >= i.total, conta: i.total > 1 ? `${i.feitos} de ${i.total}` : null, em: i.em ?? null, campoId: i.campoId ?? null });
  if (!separar) return itens.length ? [{ produto: null, itens: itens.map(linha) }] : [];
  return produtos.map((p) => ({ produto: p, itens: itens.filter((i) => i.produto === p).map(linha) }));
}

// ---------- os campos dentro das fases (2.6.3) ----------

/** "21/12/2026 às 14:32", no relógio de quem está olhando; sem data, vazio. */
export function dataEHora(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${dataCurta(iso!)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Os campos que não estão em nenhuma fase (o grupo da ficha que não virou fase): vão para "Outras informações". */
export function camposSemFase(fases: readonly FaseDaImplantacao[], campos: readonly CampoNoPortal[]): CampoNoPortal[] {
  const nasFases = new Set(fases.flatMap((f) => f.itens.map((i) => i.campoId)).filter((x): x is string => !!x));
  return campos.filter((c) => !nasFases.has(c.id));
}

/** O arquivo abre na tela? A imagem (não o SVG) e o PDF; o resto só baixa. */
export function podeVerNaTela(a: { tipo: string; nome: string }): 'imagem' | 'pdf' | null {
  if (['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(a.tipo)) return 'imagem';
  if (a.tipo === 'application/pdf' || /\.pdf$/i.test(a.nome)) return 'pdf';
  return null;
}

// ---------- uma pergunta aberta por vez (2.6.4) ----------

/**
 * O nome da implantação sem repetir o que a página já diz: tira o "Implantação" da frente e, se sobra só o nome da empresa de quem
 * está olhando (ou nada), não mostra. "Implantação — Clínica Aurora (unidade Pituba)" fica "Clínica Aurora (unidade Pituba)".
 */
export function nomeDaImplantacao(titulo: string, empresa: string): string | null {
  const nome = titulo.trim().replace(/^implanta[çc][ãa]o(\s*[—–:-]\s*|\s*$)/i, '').trim();
  return !nome || paraBusca(nome) === paraBusca(empresa) ? null : nome;
}

/** Como está cada pergunta para o cliente. A que a equipe não usou aparece assim mesmo com um valor no campo: ele precisa saber. */
export type SituacaoDaPergunta = 'falta' | 'por_salvar' | 'esperando' | 'devolvida' | 'respondida';
export function situacaoDaPergunta(c: Pick<CampoNoPortal, 'valor' | 'resposta'>, porSalvar: boolean): SituacaoDaPergunta {
  if (porSalvar) return 'por_salvar';
  if (c.resposta) return c.resposta.situacao === 'esperando' ? 'esperando' : 'devolvida';
  return valorPreenchido(c.valor) ? 'respondida' : 'falta';
}

/** Ainda falta a resposta dele: vazia no card e sem nada esperando a equipe (a que a equipe não usou e ficou vazia volta a faltar). */
export const faltaResponder = (c: CampoNoPortal): boolean => pendentesDoCliente([c]) > 0;

/** A próxima pergunta sem resposta depois desta: as de baixo e, no fim, as de cima que ficaram para trás; sem nenhuma, nulo. */
export function proximaPergunta(campos: readonly CampoNoPortal[], depoisDe: string | null): string | null {
  const i = campos.findIndex((c) => c.id === depoisDe);
  const emVolta = [...campos.slice(i + 1), ...campos.slice(0, Math.max(0, i))];
  return emVolta.find(faltaResponder)?.id ?? null;
}

/** O que a linha fechada mostra: a resposta numa linha só (a que espera a equipe, se houver) e quantos arquivos tem. */
export function resumoDaResposta(c: Pick<CampoNoPortal, 'tipo' | 'opcoes' | 'valor' | 'arquivos' | 'resposta'>): { texto: string; arquivos: number } {
  const esperando = c.resposta?.situacao === 'esperando' ? c.resposta : null;
  const valor = esperando?.mandouValor ? esperando.valor : c.valor;
  const texto = c.tipo === 'documento' ? '' : textoDoValor({ tipo: c.tipo, opcoes: c.opcoes.map((o) => ({ ...o, ativa: true })) }, valor);
  return { texto: texto.split('\n').map((l) => l.trim()).filter(Boolean).join(', '), arquivos: c.arquivos.length + (esperando?.arquivos.length ?? 0) };
}

/** Quantas das perguntas da fase o cliente já respondeu (a que espera a equipe conta). */
export function respondidasNaFase(fase: FaseDaImplantacao, campos: readonly CampoNoPortal[]): { respondidas: number; total: number } {
  const ids = new Set(fase.itens.map((i) => i.campoId).filter((x): x is string => !!x));
  const perguntas = campos.filter((c) => ids.has(c.id) && c.modo === 'preenche');
  return { respondidas: perguntas.length - pendentesDoCliente(perguntas), total: perguntas.length };
}

/** Quantos itens da fase estão prontos (os do checklist contam um a um). */
export function prontosNaFase(fase: FaseDaImplantacao): { prontos: number; total: number } {
  return { prontos: fase.itens.reduce((n, i) => n + i.feitos, 0), total: fase.itens.reduce((n, i) => n + i.total, 0) };
}
