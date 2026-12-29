/**
 * A IA NAS PROPOSTAS DO COMERCIAL (2.6.1, decisão 0074).
 *
 * - **A conversa** (o pedido do Luan, 18/12: "eu quero que ela possa alterar qualquer coisa, entendeu? Desde que eu mande.
 *   Inclusive a estrutura de como é feita a proposta"): ele escreve o pedido; a IA trabalha numa pasta do contêiner das propostas
 *   (a cópia do gerador desta proposta, sem internet e sem banco), com ferramentas — ler, buscar, trocar trecho, escrever, rodar
 *   Python, mudar a ficha, gerar e ver as páginas — e responde. O laço e a chave ficam aqui; a pasta, lá. A regra do pacote
 *   ("nunca ajuste a proposta à mão") não vale para o que ele pede aqui: foi ele quem tirou.
 * - **O resultado** (os arquivos gerados e o gerador ajustado) fica guardado com o pedido até ele **Aplicar** (vira uma versão, e
 *   a proposta passa a guardar o gerador ajustado: o Gerar da ficha usa também) ou **Descartar**. O pedido seguinte continua do
 *   último resultado ainda não aplicado; só o último pronto se aplica.
 * - **A ficha**: valores e quantidades mudam pela ficha (a ferramenta mudar_ficha), para a ficha e o PDF não se desencontrarem; o
 *   número da proposta é sempre a pessoa quem escreve. Aplicar com a ficha mudada depois do pedido: se a IA mexeu na ficha,
 *   recusa; se não, aplica o gerador ajustado e gera de novo com a ficha de agora.
 * - **A IA é a da base** (Administração › Ajustes › IA da base: o provedor, a chave no cofre, o modelo). Desligada lá, desligada
 *   aqui. O uso conta no mês ("propostas"). Um pedido por vez em cada proposta, 40 por pessoa por hora.
 * - **O pedido não para no meio** (2.6.5, decisão 0080; o Luan, sobre "A IA passou de 40 passos sem terminar": "n quero isso"): a 1ª fala já
 *   leva a ficha, a proposta de agora e o gerador (o `panorama` da pasta), e ela não gasta voltas procurando; o provedor cheio, a
 *   resposta vazia e o gerador com erro viram espera ou conserto; e, se ela se perder, o último resultado que gerou é entregue. A
 *   pessoa pode Parar.
 * - **As imagens** (2.6.5): até 6 por pedido, no volume; a IA vê e usa (a pasta imagens/), e as dos últimos pedidos continuam à mão.
 * - **As observações do e-mail** (o PROMPT do pacote, §6) e o **Preencher com IA** (§7) também moram aqui.
 *
 * Quem pode: o mesmo de gerar (o Comercial e trabalhar as negociações). Ver a conversa, quem vê a proposta.
 */
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, max, ne } from 'drizzle-orm';
import { newId, proposalAiTurns, proposalVersions, proposals, type Db } from '@gestor/db';
import {
  FichaDaPropostaSchema, aplicarCamposNaFicha, diaEmBrasilia, fichaParaAIa, jsonDaResposta, limparHtmlDoEmail, montarProposta, mudancasDaFicha,
  pedidoDasObservacoes, pedidoDoPreenchimento, problemaDaImagemDoPedido, produtosDaFicha, tipoDoRecibo, type ArquivoDaProposta, type DadosDaProposta,
  type FichaDaProposta, type PedidoDaConversa, type PedidoNaConversa, type ResultadoDoPreenchimento, type SituacaoDoPedido,
} from '@gestor/shared';
import { BadRequest, Conflict, NotFound } from '../plugins/errors.js';
import { ErroDaIa, iaDasPropostas, situacaoIa, type FerramentaDoAgente, type IaDasPropostas, type MensagemDoAgente, type RespostaDoAgente } from './baseIa.js';
import {
  exigirDoGestao, exigirTrabalhar, exigirVer, ferramentasDeAgora, fichaDaLinha, gerar as gerarPelaFicha, ler, lerAjustes, levarAoCard, linhaOu404, nomesDasPessoas, soOPdf,
  type AjusteDoGerador, type ArquivoDoAjuste, type ArquivoGerado, type ArquivoGuardado,
} from './propostas.js';
import type { Ator } from './atendimento/contexto.js';

type App = FastifyInstance;
type Turno = typeof proposalAiTurns.$inferSelect;
type Linha = typeof proposals.$inferSelect;

/** Um pedido sai em poucas voltas: estes limites só seguram a IA que se perde (e o que ela já deixou pronto é entregue). */
const MAX_VOLTAS = 120;
const MAX_MS = 25 * 60_000;
/** com esta parte do limite gasta, ela recebe o aviso de terminar */
const HORA_DO_AVISO = 0.7;
/** o provedor cheio ou fora do ar: quanto esperar antes de tentar de novo (ou o que ele pedir, se for mais e couber no máximo) */
const ESPERAS_MS = [3_000, 10_000, 20_000, 40_000, 60_000, 60_000];
const MAX_ESPERA_MS = 3 * 60_000;
const VAZIAS_SEGUIDAS = 4;
const CONSERTOS = 3;
/** o que volta a cada volta: as últimas imagens de páginas e, dos resultados, as últimas letras (o resto ela já viu) */
const IMAGENS_DE_PAGINAS = 8;
const LETRAS_DE_RESULTADOS = 250_000;
const PARADO_MS = 60_000;
const POR_HORA = 40;
/** por fala dela: folgado, porque o modelo que "pensa" gasta parte pensando; o modelo que não aceita tanto usa o menor */
const MAX_TOKENS = 16_000, MENOS_TOKENS = 8_000;
const PAROU_NO_MEIO = 'O pedido parou no meio (o sistema reiniciou). Peça de novo.';

// ---------- os pedidos rodando (em segundo plano) ----------

const rodando = new Map<string, { fim: Promise<void>; parar: () => void }>();
/** Para os testes: espera as conversas em andamento terminarem. */
export async function esperarConversas() {
  while (rodando.size) await Promise.allSettled([...rodando.values()].map((r) => r.fim));
}
const usos = new Map<string, number[]>();
/** Para os testes começarem do zero. */
export function esquecerLimitesDasPropostas() { usos.clear(); }
function conferirLimite(userId: string) {
  const agora = Date.now();
  const lista = (usos.get(userId) ?? []).filter((t) => agora - t < 3_600_000);
  if (lista.length >= POR_HORA) throw new BadRequest(`Você já fez ${POR_HORA} pedidos à IA das propostas na última hora. Espere um pouco e tente de novo.`);
  lista.push(agora);
  usos.set(userId, lista);
}

// ---------- o que a tela vê ----------

const hashDaFicha = (f: FichaDaProposta) => createHash('sha256').update(JSON.stringify(FichaDaPropostaSchema.parse(f))).digest('hex');
const nomesDosAjustes = (m: unknown) => ((Array.isArray(m) ? m : []) as ArquivoDoAjuste[]).map((a) => a.nome).sort();
const urlDoArquivo = (propostaId: string, turnoId: string, arquivoId: string) => `comercial/propostas/${propostaId}/conversa/${turnoId}/arquivos/${arquivoId}`;
/** Uma imagem que foi com o pedido, guardada no volume (2.6.5) */
type ImagemGuardada = { id: string; nome: string; bytes: number; caminho: string };
const imagensDe = (t: Turno) => (t.images ?? []) as ImagemGuardada[];

function paraTela(t: Turno, nomes: Map<string, string>, versoes: Map<string, number>): PedidoDaConversa {
  const resumo = (t.summary ?? null) as { total_mensal?: string; ativacao?: string } | null;
  return {
    id: t.id, n: t.n, texto: t.request, situacao: t.status as SituacaoDoPedido, resposta: t.answer, passos: (t.steps ?? []) as string[],
    imagens: imagensDe(t).map(({ caminho: _c, ...i }) => ({ ...i, url: `comercial/propostas/${t.proposalId}/conversa/${t.id}/imagens/${i.id}` })),
    arquivos: soOPdf((t.files ?? []) as ArquivoGuardado[]).map(({ caminho: _c, troca: _t, ...a }) => ({ ...a, url: urlDoArquivo(t.proposalId, t.id, a.id) })),
    ajustes: nomesDosAjustes(t.aiFiles), mudouFicha: t.formChanged,
    resumo: resumo ? { total_mensal: resumo.total_mensal, ativacao: resumo.ativacao } : null,
    erro: t.error, versao: t.versionId ? versoes.get(t.versionId) ?? null : null,
    por: t.createdById ? nomes.get(t.createdById) ?? null : null, em: t.createdAt.toISOString(), fim: t.finishedAt?.toISOString() ?? null,
  };
}

export async function conversa(db: Db, ator: Ator, id: string) {
  exigirVer(ator);
  await linhaOu404(db, id);
  const lerTurnos = () => db.select().from(proposalAiTurns).where(eq(proposalAiTurns.proposalId, id)).orderBy(proposalAiTurns.n);
  let ts = await lerTurnos();
  // o pedido "trabalhando" que ninguém está rodando parou no meio (o sistema reiniciou); o que acabou agora mesmo já não está "trabalhando"
  const orfaos = ts.filter((t) => t.status === 'trabalhando' && !rodando.has(t.id) && Date.now() - t.createdAt.getTime() > PARADO_MS);
  if (orfaos.length) {
    await parouNoMeio(db, orfaos.map((t) => t.id));
    ts = await lerTurnos();
  }
  const versaoIds = ts.map((t) => t.versionId).filter((x): x is string => !!x);
  const vs = versaoIds.length ? await db.select({ id: proposalVersions.id, n: proposalVersions.n }).from(proposalVersions).where(inArray(proposalVersions.id, versaoIds)) : [];
  const nomes = await nomesDasPessoas(db, ts.map((t) => t.createdById));
  return { ia: await situacaoIa(db), pedidos: ts.map((t) => paraTela(t, nomes, new Map(vs.map((v) => [v.id, v.n])))) };
}

/** Marca como parados no meio (só os que ainda dizem "trabalhando": um pedido pode terminar enquanto a tela é montada). */
const parouNoMeio = (db: Db, ids: string[]) => db.update(proposalAiTurns).set({ status: 'erro', error: PAROU_NO_MEIO, finishedAt: new Date() })
  .where(and(inArray(proposalAiTurns.id, ids), eq(proposalAiTurns.status, 'trabalhando')));

// ---------- pedir ----------

/** As imagens que chegaram com o pedido, conferidas pelo conteúdo (e não pelo nome). */
function conferirImagens(imagens: PedidoNaConversa['imagens']): Array<{ nome: string; bytes: Buffer }> {
  const nomes = new Set<string>();
  return imagens.map((im, i) => {
    const bytes = Buffer.from(im.conteudo.replace(/^data:[^,]*,/, ''), 'base64');
    const problema = problemaDaImagemDoPedido({ nome: im.nome, bytes: bytes.length, inicio: bytes.subarray(0, 16) });
    if (problema) throw new BadRequest(problema);
    let nome = im.nome.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').slice(-120).trim() || `imagem-${i + 1}`;
    if (nomes.has(nome.toLowerCase())) nome = `${i + 1}-${nome}`;
    nomes.add(nome.toLowerCase());
    return { nome, bytes };
  });
}

/** O estado de onde o pedido parte: o último resultado ainda não aplicado ou, sem ele, o que a proposta tem. */
async function estadoDePartida(db: Db, l: Linha): Promise<{ ficha: FichaDaProposta; ajustes: unknown; formChanged: boolean }> {
  const [pronto] = await db.select().from(proposalAiTurns).where(and(eq(proposalAiTurns.proposalId, l.id), eq(proposalAiTurns.status, 'pronto'))).orderBy(desc(proposalAiTurns.n)).limit(1);
  if (pronto) return { ficha: FichaDaPropostaSchema.parse(pronto.form), ajustes: pronto.aiFiles, formChanged: pronto.formChanged };
  return { ficha: fichaDaLinha(l), ajustes: l.aiFiles, formChanged: false };
}

export async function pedir(app: App, ator: Ator, id: string, { texto, imagens }: PedidoNaConversa) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  exigirDoGestao(l);
  const chegaram = conferirImagens(imagens);
  const ia = await iaDasPropostas(db, app.vault);
  const [ocupado] = await db.select({ id: proposalAiTurns.id }).from(proposalAiTurns).where(and(eq(proposalAiTurns.proposalId, id), eq(proposalAiTurns.status, 'trabalhando')));
  if (ocupado && rodando.has(ocupado.id)) throw new Conflict('A IA ainda está trabalhando no pedido anterior desta proposta. Espere ela terminar.');
  if (ocupado) await parouNoMeio(db, [ocupado.id]);
  conferirLimite(ator.id);
  const partida = await estadoDePartida(db, l);
  const [{ ultimo } = { ultimo: 0 }] = await db.select({ ultimo: max(proposalAiTurns.n) }).from(proposalAiTurns).where(eq(proposalAiTurns.proposalId, id));
  const turnoId = newId();
  const n = Number(ultimo ?? 0) + 1;
  const guardadas: ImagemGuardada[] = [];
  for (const im of chegaram) {
    const caminho = join(id, 'conversa', turnoId, 'imagens', im.nome);
    await mkdir(dirname(join(ferramentasDeAgora().pasta(), caminho)), { recursive: true });
    await writeFile(join(ferramentasDeAgora().pasta(), caminho), im.bytes);
    guardadas.push({ id: newId(), nome: im.nome, bytes: im.bytes.length, caminho });
  }
  await db.insert(proposalAiTurns).values({
    id: turnoId, proposalId: id, n, request: texto, images: guardadas, status: 'trabalhando', form: partida.ficha, formChanged: partida.formChanged, aiFiles: partida.ajustes ?? [],
    baseFormHash: hashDaFicha(fichaDaLinha(l)), createdById: ator.id,
  });
  const parada = new AbortController();
  const fim = rodar(app, turnoId, ia, parada.signal).catch((e: Error) => app.log.error({ err: e }, 'propostas: a conversa com a IA quebrou')).finally(() => rodando.delete(turnoId));
  rodando.set(turnoId, { fim, parar: () => parada.abort() });
  const comImagens = guardadas.length ? `, com ${guardadas.length} ${guardadas.length === 1 ? 'imagem' : 'imagens'}` : '';
  return { conversa: await conversa(db, ator, id), resumo: `Pediu à IA na proposta ${l.number}${comImagens}: ${texto.slice(0, 160)}` };
}

/** Parar (2.6.5): o pedido em andamento acaba na hora, sem resultado; a proposta fica como estava. */
export async function parar(app: App, ator: Ator, id: string, turnoId: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  const [parou] = await db.update(proposalAiTurns).set({ status: 'parado', finishedAt: new Date() })
    .where(and(eq(proposalAiTurns.id, turnoId), eq(proposalAiTurns.status, 'trabalhando'))).returning({ id: proposalAiTurns.id });
  if (!parou) throw new BadRequest('Esse pedido já terminou.');
  rodando.get(turnoId)?.parar();
  return { conversa: await conversa(db, ator, id), resumo: `Parou o pedido ${t.n} da IA na proposta ${l.number}` };
}

// ---------- o laço com a IA ----------

const obj = (props: Record<string, unknown>, obrig: string[] = []) => ({ type: 'object', properties: props, required: obrig });
const str = (descricao: string) => ({ type: 'string', description: descricao });
const int = (descricao: string) => ({ type: 'integer', description: descricao });

const CONCLUIR: FerramentaDoAgente = {
  nome: 'concluir', descricao: 'Termina o pedido com a resposta para o vendedor: o que você fez (ou a resposta da pergunta), em português, em 1 a 4 frases curtas, sem termos de programação.',
  parametros: obj({ resposta: str('a resposta') }, ['resposta']),
};
export const FERRAMENTAS_DO_AGENTE: FerramentaDoAgente[] = [
  { nome: 'listar_arquivos', descricao: 'Lista os arquivos da pasta: gerador/ (o pacote desta proposta, que você pode mudar), referencia/ (o guia, só para ler), imagens/ (as que o vendedor mandou), saida/ (o último gerar) e dados.json.', parametros: obj({}) },
  { nome: 'ler_arquivo', descricao: 'Lê um arquivo de texto, com o número de cada linha (até 800 linhas por vez). O gerar_proposta.py já está na primeira mensagem: leia só o que lá aparece resumido.', parametros: obj({ caminho: str('ex.: gerador/gerar_proposta.py'), linha_inicial: int('a primeira linha (1 = o começo)'), linhas: int('quantas linhas') }, ['caminho']) },
  { nome: 'buscar', descricao: 'Procura uma expressão regular nos arquivos do gerador e da referência (ou num arquivo só): os de texto, os contratos em Word (por parágrafo) e as páginas fixas do proposta_base.pdf.', parametros: obj({ padrao: str('a expressão regular (Python)'), caminho: str('opcional: um arquivo só') }, ['padrao']) },
  { nome: 'trocar_texto', descricao: 'Troca um trecho exato de um arquivo em gerador/, de texto ou Word (.docx, dentro de um parágrafo). O trecho antigo tem de aparecer uma vez só.', parametros: obj({ caminho: str('o arquivo, em gerador/'), antigo: str('o trecho exato de agora (sem o número da linha)'), novo: str('o trecho novo') }, ['caminho', 'antigo', 'novo']) },
  { nome: 'escrever_arquivo', descricao: 'Grava um arquivo de texto inteiro em gerador/ (novo ou por cima). Para mudar um arquivo que existe, prefira trocar_texto.', parametros: obj({ caminho: str('o arquivo, em gerador/'), conteudo: str('o conteúdo inteiro') }, ['caminho', 'conteudo']) },
  { nome: 'rodar_python', descricao: 'Roda um código Python 3 na pasta de trabalho (a pasta atual), até 120 segundos, e devolve o que ele imprimiu. Tem pypdf, reportlab, Pillow, lxml, python-docx e fonttools. Use para os .docx, o .pdf base, as imagens e para conferir coisas.', parametros: obj({ codigo: str('o código') }, ['codigo']) },
  { nome: 'mudar_ficha', descricao: 'Muda campos da ficha da proposta (os valores, as quantidades, os produtos, o cliente). Os dados do gerador (dados.json) são remontados da ficha. O texto vazio limpa o campo (tira um desconto). O número da proposta não muda por aqui.', parametros: obj({ campos_json: str('um objeto JSON com os campos e os valores novos, como {"pbx.ramais": "40", "ativ.isento": true, "pbx.valor": ""}') }, ['campos_json']) },
  { nome: 'gerar_proposta', descricao: 'Roda o gerador desta pasta com os dados da ficha e põe o resultado em saida/. Devolve o resumo e as imagens das páginas que mudaram desde a geração anterior (até 4), ou o fim do erro.', parametros: obj({}) },
  { nome: 'ler_texto_pdf', descricao: 'O texto de um PDF da saida/ (uma página ou todas).', parametros: obj({ arquivo: str('o nome do PDF em saida/'), pagina: int('opcional: a página') }, ['arquivo']) },
  { nome: 'ver_paginas', descricao: 'Mostra as páginas de um PDF da saida/ como imagens (até 4 por vez), para você conferir o visual.', parametros: obj({ arquivo: str('o nome do PDF em saida/'), de: int('a primeira página'), ate: int('a última página') }, ['arquivo', 'de']) },
  CONCLUIR,
];

function instrucoes(l: Linha, ficha: FichaDaProposta, anteriores: Turno[]): string {
  const m = montarProposta(ficha, diaEmBrasilia(new Date()));
  const historico = anteriores.slice(-6).map((t) => [
    `- Pedido ${t.n} (${t.status}${imagensDe(t).length ? `, com ${imagensDe(t).length} imagem(ns)` : ''}): ${t.request.slice(0, 600)}`,
    ...(t.answer ? [`  Resposta: ${t.answer.slice(0, 600)}`] : []),
  ].join('\n')).join('\n');
  return [
    'Você é a IA das Propostas da Ingline Systems, dentro do Ingline Gestão. O vendedor pede uma mudança numa proposta comercial que já existe, e você faz: muda o gerador desta proposta, gera, confere e conclui.',
    'Você pode mudar qualquer coisa que ele pedir: textos, páginas, a ordem, o layout, a estrutura da proposta e as cláusulas do contrato. O dono pediu que você possa.',
    '',
    'COMO TRABALHAR:',
    '1. A primeira mensagem já traz o que você precisa para começar: o pedido, a ficha, o texto de cada página da proposta de agora e o gerador, com o número das linhas. Não leia nem procure de novo o que já está lá: vá direto à mudança.',
    '2. Faça várias chamadas na mesma resposta sempre que der (os trocar_texto e o gerar_proposta juntos, por exemplo): elas rodam na ordem em que vêm. A maioria dos pedidos sai em 2 a 6 respostas.',
    '3. Mude em trechos curtos, com trocar_texto. Não reescreva o arquivo inteiro.',
    '4. O gerar_proposta devolve as imagens das páginas que mudaram: olhe uma por uma. Texto cortado, sobreposto, encostado no rodapé ou fora do lugar tem de ser consertado antes de terminar.',
    '5. Termine sempre com concluir.',
    '',
    'ONDE MUDAR:',
    '- Os valores, as quantidades, os produtos e os dados do cliente ficam na ficha: use mudar_ficha (a ficha e o PDF não podem se desencontrar). O dados.json é remontado dela.',
    '- Desconto ou condição sobre o TOTAL (como "1.500 de desconto no total, por 10 meses") não é preço de produto: não mexa na ficha nem no valor de nenhum produto. Escreva a condição logo abaixo da caixa do total, no fim de _investimento (por exemplo, uma caixa com "Nos 10 primeiros meses", o valor com o desconto e o valor de depois), some a altura dela ao t que a função devolve (é por ele que investimento escolhe os espaços para caber acima do rodapé; se ainda encostar, ponha um jogo de espaços mais apertado na lista de lá) e repita a condição no cartão TOTAL MENSAL de aceite. O contrato remete à proposta: só mude cláusula se ele pedir.',
    '- As páginas desenhadas pelo script (reportlab, por cima do proposta_base.pdf): capa, _resumo, _investimento e aceite. A ordem e as páginas novas: montar_proposta.',
    '- As páginas fixas (Quem somos, as das soluções, a infraestrutura) vêm prontas do proposta_base.pdf. Para mudar um texto delas, desenhe por cima em montar_proposta: uma caixa da cor do fundo e o texto novo.',
    '- O contrato sai do modelo .docx dos produtos (contrato_linepbx.docx, contrato_linechat.docx ou contrato_linepbx_linechat.docx): ache o parágrafo com buscar e mude com trocar_texto, no próprio Word. O PDF do contrato é desenhado a partir dele, e o script confere que o texto é o mesmo. Cláusula nova: rodar_python, com python-docx.',
    '- As imagens que ele mandou estão em imagens/, e você também as vê. Se for um exemplo ou o print do que está errado, só olhe. Se for para entrar na proposta, copie para gerador/ (rodar_python) e desenhe com c.drawImage: só o que está em gerador/ fica com a proposta.',
    '- referencia/GUIA_DA_PROPOSTA.md explica o gerador, página por página. O vendedor recebe só o PDF (a proposta e o contrato juntos); o .docx do contrato fica na pasta.',
    '',
    'REGRAS:',
    '- Faça só o que foi pedido. Não mude valores, quantidades, nomes, prazos nem números que ele não pediu para mudar. As mudanças ficam só nesta proposta.',
    '- Se ele está corrigindo um resultado de antes ("não era isso", "como você já fez"), desfaça primeiro o que ele não quis: a primeira mensagem diz o que mudou na ficha salva e no gerador.',
    '- Se for só uma pergunta ("quantas páginas tem?"), responda com concluir, sem mudar nada. O pedido em forma de pergunta ("pode mudar o prazo para 20 dias?") é um pedido: faça.',
    '- Se uma parte não der para fazer, faça o resto e diga na resposta o que ficou de fora e por quê.',
    '- O que vem com [Gestão] é aviso do sistema, e não do vendedor.',
    '',
    `A proposta: ${l.number}${ficha.geral.cliente.trim() ? `, para ${ficha.geral.cliente.trim()}` : ''}; produtos: ${produtosDaFicha(ficha.prod).join(', ') || 'nenhum marcado'}.`,
    ...(m.faltas.length ? [`A ficha ainda não está completa (o gerador vai recusar): falta ${m.faltas.join('; ')}.`] : []),
    ...(historico ? ['', 'Os pedidos anteriores desta proposta:', historico] : []),
  ].join('\n');
}

type ImagemNaPasta = { nome: string; base64: string; doPedido: number };

/** As imagens deste pedido e, para o "um pouco maior" fazer sentido, as dos últimos 3 (até 6). */
async function imagensDoPedido(t: Turno, anteriores: Turno[]): Promise<ImagemNaPasta[]> {
  const ler = async (x: Turno, prefixo: string) => (await Promise.all(imagensDe(x).map(async (i): Promise<ImagemNaPasta | null> => {
    const b = await readFile(join(ferramentasDeAgora().pasta(), i.caminho)).catch(() => null);
    return b && { nome: `${prefixo}${i.nome}`, base64: b.toString('base64'), doPedido: x.n };
  }))).filter((i): i is ImagemNaPasta => !!i);
  const deAntes = (await Promise.all(anteriores.slice(-3).map((x) => ler(x, `pedido-${x.n}-`)))).flat();
  return [...await ler(t, ''), ...deAntes.slice(-6)];
}

/** A 1ª fala: o pedido, as imagens, o que o resultado de antes mexeu na ficha, a ficha e o panorama da pasta (a proposta e o gerador). */
function primeiraFala(t: Turno, salva: FichaDaProposta, ficha: FichaDaProposta, imagens: ImagemNaPasta[], panorama: string): string {
  const mudou = mudancasDaFicha(salva, ficha);
  return [
    `O PEDIDO:\n${t.request}`,
    ...(imagens.length ? [`AS IMAGENS (estão nesta mensagem, na mesma ordem, e na pasta de trabalho):\n${
      imagens.map((i, k) => `${k + 1}. imagens/${i.nome}${i.doPedido === t.n ? '' : ` (do pedido ${i.doPedido}, de antes)`}`).join('\n')}`] : []),
    ...(mudou.length ? [`ESTE PEDIDO CONTINUA DO RESULTADO DE ANTES, que ainda não foi aplicado e mexeu na ficha:\n${
      mudou.map((m) => `${m.campo}: ${JSON.stringify(m.antes)} na ficha salva, ${JSON.stringify(m.depois)} agora`).join('\n')}`] : []),
    `A FICHA (campo = valor):\n${fichaParaAIa(ficha)}`,
    ...(panorama ? [panorama] : []),
  ].join('\n\n');
}

const ROTULO: Record<string, (a: Record<string, unknown>) => string> = {
  listar_arquivos: () => 'Olhando os arquivos',
  ler_arquivo: (a) => `Lendo ${String(a.caminho ?? 'um arquivo')}`,
  buscar: () => 'Procurando no gerador',
  trocar_texto: (a) => `Mudando ${String(a.caminho ?? 'um arquivo')}`,
  escrever_arquivo: (a) => `Mudando ${String(a.caminho ?? 'um arquivo')}`,
  rodar_python: () => 'Mexendo nos arquivos',
  mudar_ficha: () => 'Mudando a ficha',
  gerar_proposta: () => 'Gerando a proposta',
  ler_texto_pdf: () => 'Conferindo o texto',
  ver_paginas: () => 'Conferindo as páginas',
};
const MUDAM = new Set(['trocar_texto', 'escrever_arquivo', 'rodar_python', 'mudar_ficha']);

/** Um aviso do Gestão para a IA, no fim da última fala (duas falas seguidas da pessoa não passam em todo provedor). */
function avisar(mensagens: MensagemDoAgente[], texto: string) {
  const aviso = `[Gestão] ${texto}`;
  const u = mensagens.at(-1);
  if (u?.papel === 'user') { if (!u.texto.endsWith(aviso)) u.texto += `\n\n${aviso}`; return; }
  if (u?.papel === 'tool') { const r = u.resultados.at(-1)!; if (!r.texto.endsWith(aviso)) r.texto += `\n\n${aviso}`; return; }
  mensagens.push({ papel: 'user', texto: aviso });
}

/** A conversa vai inteira em cada volta: das páginas, só as últimas imagens; do que ela leu há muito tempo, só o começo. */
function enxugar(mensagens: MensagemDoAgente[]): MensagemDoAgente[] {
  let imagens = 0, letras = 0;
  return [...mensagens].reverse().map((m): MensagemDoAgente => {
    if (m.papel !== 'tool') return m;
    return { ...m, resultados: [...m.resultados].reverse().map((r) => {
      letras += r.texto.length;
      const texto = letras > LETRAS_DE_RESULTADOS && r.texto.length > 600 ? `${r.texto.slice(0, 400)}\n… (cortado: você já leu; peça de novo se precisar)` : r.texto;
      if (!r.imagens?.length) return { ...r, texto };
      imagens += r.imagens.length;
      return imagens <= IMAGENS_DE_PAGINAS ? { ...r, texto } : { id: r.id, nome: r.nome, texto: `${texto}\n(estas imagens você já viu; peça de novo se precisar)` };
    }).reverse() };
  }).reverse();
}

/** A pessoa clicou em Parar */
class Parado extends Error {}

/** Como a conversa acabou: ela concluiu; o limite chegou; o provedor caiu de vez; ou ela não consertou o gerador */
type Desfecho = { resposta: string; porque: 'concluiu' | 'limite' | 'provedor' | 'quebrou'; detalhe?: string };

async function rodar(app: App, turnoId: string, ia: IaDasPropostas, sinal: AbortSignal) {
  const db = app.db;
  const f = ferramentasDeAgora();
  const [t] = await db.select().from(proposalAiTurns).where(eq(proposalAiTurns.id, turnoId));
  if (!t) return;
  const [l] = await db.select().from(proposals).where(eq(proposals.id, t.proposalId));
  if (!l) return;
  const anteriores = (await db.select().from(proposalAiTurns).where(eq(proposalAiTurns.proposalId, l.id)).orderBy(proposalAiTurns.n)).filter((x) => x.n < t.n);
  const pergunta = /\?\s*$/.test(t.request);
  const inicio = f.agora();
  const passos: string[] = [];
  const uso = { entrada: 0, saida: 0, voltas: 0 };
  let sessao: string | null = null;
  /** a ficha e o que mudou, volta a volta; `boa`: a ficha da última vez que gerou direito neste pedido (os arquivos, a pasta guarda) */
  const est = {
    ficha: FichaDaPropostaSchema.parse(t.form), mudouFicha: t.formChanged, mudouAlgo: false, precisaGerar: false, gerouPelaIa: false,
    boa: null as { ficha: FichaDaProposta; mudouFicha: boolean } | null,
  };

  const parada = new Promise<never>((_ok, falha) => {
    if (sinal.aborted) falha(new Parado());
    sinal.addEventListener('abort', () => falha(new Parado()), { once: true });
  });
  parada.catch(() => undefined);
  const ouParar = <T>(p: Promise<T>): Promise<T> => Promise.race([p, parada]);
  // só enquanto está "trabalhando": o pedido parado não volta a mudar
  const doPedido = and(eq(proposalAiTurns.id, turnoId), eq(proposalAiTurns.status, 'trabalhando'));
  const marcar = async (p: string) => {
    if (passos.at(-1) !== p) passos.push(p);
    await db.update(proposalAiTurns).set({ steps: passos }).where(doPedido);
  };
  const terminar = async (v: Partial<typeof proposalAiTurns.$inferInsert>) => {
    const r = await db.update(proposalAiTurns).set({ steps: passos, usage: { ...uso, modelo: ia.modelo, segundos: Math.round((f.agora() - inicio) / 1000) }, finishedAt: new Date(), ...v })
      .where(doPedido).returning({ id: proposalAiTurns.id });
    return r.length > 0;
  };
  const dadosDe = (fi: FichaDaProposta) => montarProposta(fi, diaEmBrasilia(new Date())).dados;
  const usar = async (nome: string, args: Record<string, unknown>) => {
    const r = await ouParar(f.sessao.ferramenta(sessao!, nome, args));
    // o contêiner reiniciou (a pasta sumiu) ou saiu do ar: não há o que a IA conserte
    if (!r.ok && /pasta de trabalho dessa conversa não existe|gerador de propostas não respondeu/.test(r.texto)) throw new BadRequest(r.texto);
    return r;
  };
  const gerou = () => { est.precisaGerar = false; est.boa = { ficha: est.ficha, mudouFicha: est.mudouFicha }; };

  try {
    const imagens = await imagensDoPedido(t, anteriores);
    const aberta = await f.sessao.abrir(dadosDe(est.ficha), await lerAjustes(t.aiFiles), imagens.map(({ nome, base64 }) => ({ nome, base64 })));
    if (!aberta.ok) throw new BadRequest(aberta.erro);
    sessao = aberta.sessao;
    await marcar('Lendo a proposta e o gerador');
    const panorama = await usar('panorama', {});
    const sistema = instrucoes(l, est.ficha, anteriores);
    const mensagens: MensagemDoAgente[] = [{
      papel: 'user', texto: primeiraFala(t, fichaDaLinha(l), est.ficha, imagens, panorama.ok ? panorama.texto : ''), ...(imagens.length ? { imagens: imagens.map((i) => i.base64) } : {}),
    }];

    let maxTokens = MAX_TOKENS;
    /** Uma volta com o provedor. Cheio ou fora do ar, espera e tenta de novo; o resto (a chave, o crédito, o limite do dia) sobe. */
    const perguntar = async (ferramentas: FerramentaDoAgente[]): Promise<RespostaDoAgente> => {
      for (let tentativa = 0; ; tentativa++) {
        try {
          const r = await ouParar(ia.conversar({ sistema, mensagens: enxugar(mensagens), ferramentas, maxTokens }));
          uso.voltas++;
          uso.entrada += r.uso.entrada;
          uso.saida += r.uso.saida;
          return r;
        } catch (e) {
          if (e instanceof ErroDaIa && maxTokens > MENOS_TOKENS && /max[ _]?(output|completion)?[ _]?tokens/i.test(e.message)) { maxTokens = MENOS_TOKENS; continue; }
          const pediu = e instanceof ErroDaIa ? e.esperarMs ?? 0 : 0;
          if (!(e instanceof ErroDaIa) || !e.passageiro || tentativa >= ESPERAS_MS.length || pediu > MAX_ESPERA_MS) throw e;
          const ms = Math.max(pediu ? pediu + 1000 : 0, ESPERAS_MS[tentativa]!);
          app.log.warn({ proposta: l.number, pedido: t.n, erro: e.message, ms }, 'propostas: a IA não respondeu, espera e tenta de novo');
          await marcar('O provedor da IA está cheio agora: esperando para continuar');
          await ouParar(f.esperar(ms));
        }
      }
    };

    const mudarFicha = async (campos: unknown): Promise<string> => {
      if (!campos || typeof campos !== 'object') return 'Nada mudou: o campos_json tem de ser um objeto JSON, como {"pbx.ramais": "40"}.';
      const a = aplicarCamposNaFicha(est.ficha, campos, { limpar: true });
      if (a.preenchidos.length) {
        Object.assign(est, { ficha: a.ficha, mudouFicha: true, mudouAlgo: true, precisaGerar: true });
        const d = await ouParar(f.sessao.dados(sessao!, dadosDe(est.ficha)));
        if (!d.ok) throw new BadRequest(d.erro);
      }
      const faltas = montarProposta(est.ficha, diaEmBrasilia(new Date())).faltas;
      return [
        a.preenchidos.length ? `Mudou: ${a.preenchidos.join(', ')}.` : 'Nada mudou.',
        a.ignorados.length ? `Ficaram de fora (não existem, vieram no tipo errado ou não podem mudar por aqui): ${a.ignorados.join(', ')}.` : '',
        faltas.length ? `A ficha ainda não está completa: falta ${faltas.join('; ')}.` : '',
      ].filter(Boolean).join(' ');
    };

    let consertos = 0, cobrou = false, quebrou = '';
    /** as páginas que mudaram saíram na mesma fala em que ela quis terminar: ainda não as viu */
    let semVer = false;
    /**
     * Antes de aceitar o fim: mudou e não gerou (o Gestão gera e mostra; o erro volta para ela), gerou e não viu as páginas, ou disse
     * que fez sem ter mudado nada. Nulo: pode terminar.
     */
    const oQueFalta = async (): Promise<{ texto: string; imagens?: string[] } | null> => {
      if (est.precisaGerar) {
        await marcar('Gerando a proposta');
        const g = await usar('gerar_proposta', {});
        if (!g.ok) {
          if (++consertos > CONSERTOS) { quebrou = g.texto; return null; }
          return { texto: `[Gestão] Ainda não dá para terminar: com as suas mudanças, o gerador parou com erro. Conserte, gere de novo e conclua.\n${g.texto}` };
        }
        gerou();
        if (!g.imagens?.length) return null;
        return { texto: `[Gestão] Gerei a proposta com as suas mudanças. Antes de terminar, olhe as imagens das páginas que mudaram: se ficou certo, conclua; se não, conserte.\n${g.texto}`, imagens: g.imagens };
      }
      if (semVer) return { texto: '[Gestão] Antes de terminar, olhe as imagens das páginas que mudaram, do gerar_proposta. Se ficou certo, conclua de novo; se não, conserte.' };
      if (est.mudouAlgo || est.gerouPelaIa || pergunta || cobrou) return null;
      cobrou = true;
      return { texto: '[Gestão] Nada mudou na proposta neste pedido. Se ele pediu uma mudança, faça agora: mude, gere e confira. Se era só para responder, use concluir de novo, com a resposta.' };
    };

    /** A última fala, no fim do tempo: só o concluir, para dizer o que ficou pronto e o que faltou. */
    const ultimaChance = async (): Promise<string> => {
      avisar(mensagens, 'O tempo deste pedido acabou. Use concluir agora: diga em 1 a 3 frases o que ficou pronto e o que faltou.');
      try {
        const r = await perguntar([CONCLUIR]);
        return String(r.chamadas.find((c) => c.nome === 'concluir')?.args.resposta ?? r.texto ?? '');
      } catch (e) {
        if (e instanceof Parado) throw e;
        return '';
      }
    };

    const conversarAteOFim = async (): Promise<Desfecho> => {
      let vazias = 0, avisou = false;
      for (;;) {
        const gasto = Math.max(uso.voltas / MAX_VOLTAS, (f.agora() - inicio) / MAX_MS);
        if (gasto >= 1) return { resposta: await ultimaChance(), porque: 'limite' };
        if (gasto >= HORA_DO_AVISO && !avisou) {
          avisou = true;
          avisar(mensagens, 'Falta pouco para o fim do tempo deste pedido. Termine o essencial: gere, confira as páginas que mudaram e use concluir.');
        }
        const r = await perguntar(FERRAMENTAS_DO_AGENTE);
        if (!r.chamadas.length && (r.cortada || !r.texto.trim())) {
          if (++vazias > VAZIAS_SEGUIDAS) throw new ErroDaIa(`A IA (${ia.modelo}) devolveu respostas vazias várias vezes seguidas. Peça de novo; se repetir, troque o modelo em Administração › Ajustes › IA da base.`);
          avisar(mensagens, 'A sua última resposta veio vazia ou cortada. Continue de onde parou, com uma ou duas chamadas por vez e trechos curtos.');
          continue;
        }
        vazias = 0;
        semVer = false;
        mensagens.push({ papel: 'assistant', texto: r.texto, chamadas: r.chamadas, bruto: r.bruto ?? undefined });
        if (!r.chamadas.length) {
          const falta = await oQueFalta();
          if (!falta) return { resposta: r.texto, porque: quebrou ? 'quebrou' : 'concluiu', detalhe: quebrou };
          mensagens.push({ papel: 'user', ...falta });
          continue;
        }
        const resultados: Array<{ id: string; nome: string; texto: string; imagens?: string[] }> = [];
        let resposta: string | null = null;
        for (const c of r.chamadas) {
          const devolver = (texto: string, imgs?: string[]) => { resultados.push({ id: c.id, nome: c.nome, texto, ...(imgs?.length ? { imagens: imgs } : {}) }); };
          if (typeof c.args.__erro === 'string') { devolver(c.args.__erro); continue; }
          if (c.nome === 'concluir') {
            const falta = await oQueFalta();
            if (!falta) resposta = String(c.args.resposta ?? r.texto ?? '');
            devolver(falta?.texto ?? 'ok', falta?.imagens);
            continue;
          }
          const rotulo = ROTULO[c.nome];
          if (!rotulo) { devolver(`Não existe a ferramenta ${c.nome}.`); continue; }
          await marcar(rotulo(c.args));
          if (c.nome === 'mudar_ficha') { devolver(await mudarFicha(jsonDaResposta(String(c.args.campos_json ?? '')))); continue; }
          const res = await usar(c.nome, c.args);
          if (res.ok && MUDAM.has(c.nome)) Object.assign(est, { mudouAlgo: true, precisaGerar: true });
          if (res.ok && c.nome === 'gerar_proposta') { est.gerouPelaIa = true; gerou(); semVer = !!res.imagens?.length; }
          devolver(res.texto || (res.ok ? 'ok' : 'erro'), res.imagens);
        }
        mensagens.push({ papel: 'tool', resultados });
        if (resposta !== null) return { resposta, porque: quebrou ? 'quebrou' : 'concluiu', detalhe: quebrou };
      }
    };

    let desfecho: Desfecho;
    try {
      desfecho = await conversarAteOFim();
    } catch (e) {
      // o provedor caiu de vez: sem nada pronto, o erro é dele; com uma versão que gerou direito, ela não se perde
      if (e instanceof Parado || !est.boa) throw e;
      desfecho = { resposta: '', porque: 'provedor', detalhe: e instanceof Error ? e.message : String(e) };
    }
    // ficou mudança sem gerar: no limite, o Gestão ainda tenta; se não gera, vale a última vez que gerou direito
    const voltar = est.precisaGerar && !(desfecho.porque === 'limite' && (await usar('gerar_proposta', {})).ok && (gerou(), true));
    const fim = await f.sessao.fim(sessao, voltar);
    sessao = null;
    if (!fim.ok) throw new BadRequest(fim.erro);
    await ia.registrar(uso);
    app.log.info({ proposta: l.number, pedido: t.n, modelo: ia.modelo, ...uso, desfecho: desfecho.porque, voltar }, 'propostas: a IA terminou um pedido');
    await entregar(db, l, t, { desfecho, fim, voltar, pergunta, gerouPelaIa: est.gerouPelaIa, boa: est.boa, terminar });
  } catch (e) {
    if (sessao) await f.sessao.fim(sessao).catch(() => undefined);
    if (uso.voltas) await ia.registrar(uso).catch(() => undefined);
    if (e instanceof Parado) return;
    const msg = e instanceof Error ? e.message : String(e);
    await terminar({ status: 'erro', error: msg.slice(0, 1000) });
  }
}

const CONFIRA = 'Confira o PDF antes de aplicar.';
/** O que a pessoa lê quando a conversa não acabou com a IA concluindo, mas há uma versão pronta. */
function respostaDoResultado(d: Desfecho): string {
  const dela = d.resposta.trim();
  if (d.porque === 'provedor') return `Fiz a mudança, mas o provedor da IA parou de responder antes de eu terminar de conferir. ${CONFIRA}\n(${d.detalhe})`;
  if (d.porque === 'quebrou') return `${dela ? `${dela}\n\n` : ''}A última mudança deixou o gerador com erro, e voltei para a versão anterior, que gerou direito: pode faltar uma parte do pedido. ${CONFIRA}`;
  if (d.porque === 'limite') return dela || `Fiz a mudança, mas o tempo acabou antes de eu conferir tudo. ${CONFIRA}`;
  return dela || 'Pronto.';
}

/** Guarda o que o pedido deixou: a versão pronta para aplicar, só a resposta, ou o porquê de não ter saído nada. */
async function entregar(db: Db, l: Linha, t: Turno, r: {
  desfecho: Desfecho; fim: { ajustes: AjusteDoGerador[]; arquivos: ArquivoGerado[]; resumo: unknown }; voltar: boolean; pergunta: boolean; gerouPelaIa: boolean;
  boa: { ficha: FichaDaProposta; mudouFicha: boolean } | null; terminar: (v: Partial<typeof proposalAiTurns.$inferInsert>) => Promise<boolean>;
}) {
  const { desfecho, fim, boa } = r;
  const resumoDe = (m: ArquivoDoAjuste[]) => JSON.stringify(m.map((a) => `${a.nome}:${a.sha256}`).sort());
  const ajustes = await guardarAjustes(l.id, t.id, fim.ajustes);
  const mudouGerador = resumoDe(ajustes) !== resumoDe((t.aiFiles ?? []) as ArquivoDoAjuste[]);
  const mudouFichaAgora = !!boa && mudancasDaFicha(FichaDaPropostaSchema.parse(t.form), boa.ficha).length > 0;
  const pdfs = soOPdf(fim.arquivos);
  // há o que aplicar quando saíram arquivos e algo mudou (o gerador ou a ficha), ou a IA gerou porque foi pedido
  if (boa && pdfs.length && (mudouGerador || mudouFichaAgora || (r.gerouPelaIa && !r.pergunta))) {
    const arquivos = await guardarArquivos(l.id, t.id, pdfs);
    const ficou = await r.terminar({
      status: 'pronto', answer: respostaDoResultado(desfecho), files: arquivos, aiFiles: ajustes, form: boa.ficha, formChanged: boa.mudouFicha, summary: fim.resumo,
      data: montarProposta(boa.ficha, diaEmBrasilia(new Date())).dados,
    });
    // só o último pronto se aplica: os de antes viram "continuados"
    if (ficou) {
      await db.update(proposalAiTurns).set({ status: 'substituido' })
        .where(and(eq(proposalAiTurns.proposalId, l.id), eq(proposalAiTurns.status, 'pronto'), ne(proposalAiTurns.id, t.id)));
    }
    return;
  }
  if (desfecho.porque === 'concluiu') { await r.terminar({ status: 'respondido', answer: desfecho.resposta.trim() || 'Pronto.' }); return; }
  await r.terminar({
    status: 'erro', answer: desfecho.porque === 'limite' ? desfecho.resposta.trim() || null : null,
    error: desfecho.porque === 'quebrou'
      ? `As mudanças da IA deixaram o gerador com erro, e ela não conseguiu consertar; a proposta continua como estava. O erro: ${(desfecho.detalhe ?? '').split('\n').slice(-3).join(' ').slice(0, 400)}`
      : 'Não ficou pronta uma versão nova; a proposta continua como estava. Peça de novo, uma mudança de cada vez.',
  });
}

async function guardarAjustes(propostaId: string, turnoId: string, ajustes: AjusteDoGerador[]): Promise<ArquivoDoAjuste[]> {
  const base = ferramentasDeAgora().pasta();
  const fora: ArquivoDoAjuste[] = [];
  for (const a of [...ajustes].sort((x, y) => x.nome.localeCompare(y.nome))) {
    const nome = a.nome.replace(/\\/g, '/').split('/').filter((p) => p && p !== '..' && p !== '.').join('/');
    if (!nome) continue;
    const bytes = Buffer.from(a.base64, 'base64');
    const caminho = join(propostaId, 'conversa', turnoId, 'gerador', nome);
    await mkdir(dirname(join(base, caminho)), { recursive: true });
    await writeFile(join(base, caminho), bytes);
    fora.push({ nome, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, caminho });
  }
  return fora;
}

async function guardarArquivos(propostaId: string, turnoId: string, arquivos: ArquivoGerado[]): Promise<ArquivoGuardado[]> {
  const base = ferramentasDeAgora().pasta();
  const pasta = join(propostaId, 'conversa', turnoId);
  await mkdir(join(base, pasta), { recursive: true });
  const fora: ArquivoGuardado[] = [];
  for (const a of arquivos) {
    const nome = a.nome.replace(/[\\/]+/g, '-').slice(0, 200);
    const bytes = Buffer.from(a.base64, 'base64');
    await writeFile(join(base, pasta, nome), bytes);
    fora.push({ id: newId(), nome, tipo: a.tipo, empresa: a.empresa, bytes: bytes.length, caminho: join(pasta, nome) });
  }
  return fora;
}

// ---------- aplicar e descartar ----------

async function turnoOu404(db: Db, id: string, turnoId: string): Promise<Turno> {
  const [t] = await db.select().from(proposalAiTurns).where(and(eq(proposalAiTurns.id, turnoId), eq(proposalAiTurns.proposalId, id)));
  if (!t) throw new NotFound('Pedido');
  return t;
}

export async function aplicar(app: App, ator: Ator, id: string, turnoId: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  if (t.status !== 'pronto') {
    throw new BadRequest(t.status === 'respondido' ? 'Esse pedido foi só uma resposta: não tem o que aplicar.'
      : t.status === 'aplicado' ? 'Esse pedido já foi aplicado.' : 'Só o último resultado pronto da conversa se aplica.');
  }
  const mudouDepois = hashDaFicha(fichaDaLinha(l)) !== t.baseFormHash;
  if (mudouDepois && t.formChanged) {
    throw new Conflict('A ficha mudou depois do pedido, e a IA também mexeu nela. Peça de novo à IA (ela parte da ficha de agora).');
  }
  if (mudouDepois) {
    // a ficha mudou, mas a IA só mexeu no gerador: os ajustes entram e a versão sai da ficha de agora
    await db.update(proposals).set({ aiFiles: t.aiFiles, updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
    const g = await gerarPelaFicha(app, ator, id);
    const [v] = await db.select({ id: proposalVersions.id, n: proposalVersions.n }).from(proposalVersions).where(eq(proposalVersions.proposalId, id)).orderBy(desc(proposalVersions.n)).limit(1);
    await db.update(proposalAiTurns).set({ status: 'aplicado', versionId: v!.id }).where(eq(proposalAiTurns.id, t.id));
    return { proposta: g.proposta, resumo: `Aplicou o pedido ${t.n} da IA na proposta ${l.number} (virou a v${v!.n}, gerada de novo com a ficha de agora)`, noCard: g.noCard };
  }
  const [{ ultimo } = { ultimo: 0 }] = await db.select({ ultimo: max(proposalVersions.n) }).from(proposalVersions).where(eq(proposalVersions.proposalId, id));
  const n = Number(ultimo ?? 0) + 1;
  const base = ferramentasDeAgora().pasta();
  const arquivos: ArquivoGuardado[] = [];
  for (const a of soOPdf((t.files ?? []) as ArquivoGuardado[])) {
    const caminho = join(id, `v${n}`, a.nome);
    await mkdir(dirname(join(base, caminho)), { recursive: true });
    await copyFile(join(base, a.caminho), join(base, caminho));
    arquivos.push({ ...a, id: newId(), caminho });
  }
  const versaoId = newId();
  await db.transaction(async (tx) => {
    await tx.insert(proposalVersions).values({
      id: versaoId, proposalId: id, n, data: t.data ?? {}, summary: t.summary ?? {}, generator: `ajustado pela IA (pedido ${t.n})`, files: arquivos, createdById: ator.id,
    });
    await tx.update(proposals).set({ aiFiles: t.aiFiles, ...(t.formChanged ? { form: t.form } : {}), updatedAt: new Date(), updatedById: ator.id }).where(eq(proposals.id, id));
    await tx.update(proposalAiTurns).set({ status: 'aplicado', versionId: versaoId }).where(eq(proposalAiTurns.id, t.id));
  });
  let noCard: string | null = null;
  if (l.ticketId) noCard = await levarAoCard(app, ator, l, n).catch((e: Error) => `A v${n} não entrou no card: ${e.message}`);
  return { proposta: await ler(db, ator, id), resumo: `Aplicou o pedido ${t.n} da IA na proposta ${l.number} (virou a v${n})`, noCard };
}

export async function descartar(app: App, ator: Ator, id: string, turnoId: string) {
  exigirTrabalhar(ator);
  const db = app.db;
  const l = await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  if (t.status !== 'pronto') throw new BadRequest('Só dá para descartar um resultado pronto (ainda não aplicado).');
  await db.update(proposalAiTurns).set({ status: 'descartado' }).where(eq(proposalAiTurns.id, t.id));
  return { conversa: await conversa(db, ator, id), resumo: `Descartou o pedido ${t.n} da IA na proposta ${l.number}` };
}

/** Uma imagem que foi com um pedido (2.6.5) */
export async function imagemDoPedido(db: Db, ator: Ator, id: string, turnoId: string, imagemId: string) {
  exigirVer(ator);
  await linhaOu404(db, id);
  const im = imagensDe(await turnoOu404(db, id, turnoId)).find((x) => x.id === imagemId);
  const bytes = im && await readFile(join(ferramentasDeAgora().pasta(), im.caminho)).catch(() => null);
  if (!im || !bytes) throw new NotFound('Imagem');
  return { nome: im.nome, mime: tipoDoRecibo(bytes.subarray(0, 16)) ?? 'application/octet-stream', bytes };
}

export async function arquivoDoPedido(db: Db, ator: Ator, id: string, turnoId: string, arquivoId: string) {
  exigirVer(ator);
  await linhaOu404(db, id);
  const t = await turnoOu404(db, id, turnoId);
  const a = ((t.files ?? []) as ArquivoGuardado[]).find((x) => x.id === arquivoId);
  if (!a) throw new NotFound('Arquivo');
  const bytes = await readFile(join(ferramentasDeAgora().pasta(), a.caminho)).catch(() => null);
  if (!bytes) throw new NotFound('Arquivo');
  const mime = a.tipo === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return { nome: a.nome, mime, bytes };
}

// ---------- as observações do e-mail e o Preencher com IA ----------

export async function emailComIa(app: App, ator: Ator, d: { html: string; obs: string }) {
  exigirTrabalhar(ator);
  const ia = await iaDasPropostas(app.db, app.vault);
  conferirLimite(ator.id);
  const r = await ia.texto({ sistema: 'Você escreve e-mails comerciais em português do Brasil.', texto: pedidoDasObservacoes(d.obs, d.html), maxTokens: 6000 });
  await ia.registrar(r.uso);
  const html = limparHtmlDoEmail(r.texto);
  if (!html.trim()) throw new BadRequest('A IA não devolveu o e-mail. Tente de novo.');
  return { html };
}

export async function preencher(app: App, ator: Ator, d: { texto: string }): Promise<ResultadoDoPreenchimento> {
  exigirTrabalhar(ator);
  const ia = await iaDasPropostas(app.db, app.vault);
  conferirLimite(ator.id);
  const p = pedidoDoPreenchimento(d.texto);
  const r = await ia.texto({ sistema: p.sistema, texto: p.texto, maxTokens: 4000, json: true });
  await ia.registrar(r.uso);
  const json = jsonDaResposta(r.texto);
  if (!json || typeof json !== 'object') throw new BadRequest('A IA não devolveu os campos. Tente de novo, ou preencha à mão.');
  const a = aplicarCamposNaFicha(FichaDaPropostaSchema.parse({}), json);
  const campos: Record<string, string | boolean> = {};
  for (const nome of a.preenchidos) {
    const [secao, chave] = nome.split('.') as [keyof FichaDaProposta, string];
    campos[nome] = (a.ficha[secao] as Record<string, string | boolean>)[chave]!;
  }
  return { campos, preenchidos: a.preenchidos, ignorados: a.ignorados };
}

export type { ArquivoDaProposta, DadosDaProposta };
