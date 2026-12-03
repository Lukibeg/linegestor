/**
 * OS PRAZOS DOS CHAMADOS NO CALENDÁRIO (Patch 2.4.12, decisão 0067) — o pedido do Luan: "Eu quero que os prazos de painéis apareçam
 * nos calendários mas n como padrão quero que tenha uma opção 'prazos chamados' ou algo do tipo e ai vai aparecer todos os painéis
 * e eu vou ter a opção de selecionar quais eu vou querer que os prazos apareçam".
 *
 *  - **Começa desligado.** O botão "Prazos dos chamados" do calendário abre a lista dos painéis de Gestão (os da equipe e o pessoal de
 *    quem olha, a regra do filtro dos painéis); o que se marca fica guardado no navegador, de cada pessoa.
 *  - **O que entra:** o prazo de solução dos chamados em aberto (o Novo e o Em andamento) — o do assunto, em horas úteis, ou o escrito
 *    no chamado (2.4.11) —, no dia e na hora em que vence. O que já venceu fica no dia em que venceu, em vermelho; o perto de vencer, em
 *    laranja. O parado esperando o cliente não entra: o prazo dele não anda, e não tem hora para vencer.
 *  - **"Só os meus"** mostra os prazos dos chamados com quem olha; **a busca** acha o código, o título, o cliente e o responsável.
 *  - O servidor e a prévia montam a lista com `prazosDoCalendario`, a mesma conta do quadro (`estadoDosPrazos`); a tela só desenha.
 */
import { z } from 'zod';
import { diaLocal, ESPERA_PARA_O_PRAZO, estadoDosPrazos, horaLocal, minutosEntre, somarMinutos, type AjustesPrazos, type BaseDoPrazo } from './atendimento-prazos.js';
import {
  arrumarLadoALado, cobreODia, DiaDoCalendarioSchema, diaValido, minutosDaHora, minutosDoEvento, naFaixaDoDiaInteiro, ordemDoDia,
  type EventoDoCalendario, type ItemNaHora,
} from './calendario.js';
import { diasEntre } from './chamados.js';
import { paraBusca } from './formatos.js';

/** Como o prazo está agora: correndo, perto de vencer (o aviso dos Ajustes › Prazos) ou vencido. */
export type SituacaoDoPrazoNoCalendario = 'no_prazo' | 'perto' | 'vencido';
export const NOME_SITUACAO_DO_PRAZO_NO_CALENDARIO: Record<SituacaoDoPrazoNoCalendario, string> = { no_prazo: 'No prazo', perto: 'Perto de vencer', vencido: 'Vencido' };

/** Um prazo no calendário: o chamado e o instante em que o prazo de solução vence (ou venceu). */
export type PrazoNoCalendario = {
  chamadoId: string;
  codigo: string;
  titulo: string;
  painelId: string;
  /** o instante (ISO) */
  vence: string;
  /** o dia (AAAA-MM-DD) e a hora (HH:MM) em Brasília */
  dia: string;
  hora: string;
  situacao: SituacaoDoPrazoNoCalendario;
  /** o prazo escrito no chamado (2.4.11); falso, o do assunto */
  escrito: boolean;
  responsavelId: string | null;
  responsavel: string | null;
  /** o cliente do cadastro (ou a empresa escrita) */
  cliente: string | null;
};

/** O chamado em aberto, como o servidor e a prévia o entregam para a conta (só os que a pessoa vê, dos painéis escolhidos). */
export type ChamadoParaOsPrazos = Pick<PrazoNoCalendario, 'codigo' | 'titulo' | 'painelId' | 'responsavelId' | 'responsavel' | 'cliente'> & {
  id: string;
  base: BaseDoPrazo;
};

/** Até quantos painéis num pedido (os de Gestão de uma empresa cabem com folga). */
export const MAX_PAINEIS_DOS_PRAZOS = 60;
const MAX_DIAS_DOS_PRAZOS = 62;

/** O pedido da tela: o período que ela mostra (a semana, ou o mês com as pontas da grade) e os painéis marcados ("a,b,c"). */
export const PrazosDoCalendarioSchema = z.object({
  de: DiaDoCalendarioSchema,
  ate: DiaDoCalendarioSchema,
  paineis: z.union([z.string().max(4000), z.array(z.string())]).default('')
    .transform((v) => [...new Set((Array.isArray(v) ? v : v.split(',')).map((x) => x.trim()).filter(Boolean))])
    .pipe(z.array(z.string().min(1).max(60)).max(MAX_PAINEIS_DOS_PRAZOS, `Até ${MAX_PAINEIS_DOS_PRAZOS} painéis de uma vez.`)),
}).refine((p) => !diaValido(p.de) || !diaValido(p.ate) || (p.ate >= p.de && diasEntre(p.de, p.ate) <= MAX_DIAS_DOS_PRAZOS),
  `O período dos prazos vai até ${MAX_DIAS_DOS_PRAZOS} dias, e o fim vem depois do começo.`);
export type PrazosDoCalendarioPedido = z.infer<typeof PrazosDoCalendarioSchema>;

/**
 * Quando vence o prazo de solução do chamado aberto, e como ele está agora. O que corre: quando vai vencer (a conta do quadro). O
 * vencido: quando venceu — no escrito, o dia escrito; no do assunto, o instante em que o tempo contado (sem as esperas do cliente)
 * chegou ao prazo. Sem prazo, parado esperando o cliente ou já resolvido: nada.
 */
export function quandoVenceOPrazo(c: BaseDoPrazo, a: AjustesPrazos, agora: Date = new Date()): { vence: Date; situacao: SituacaoDoPrazoNoCalendario } | null {
  if (c.resolvidoEm) return null;
  const { solucao } = estadoDosPrazos(c, a, agora);
  if (solucao.situacao === 'no_prazo' || solucao.situacao === 'perto') return solucao.venceEm ? { vence: new Date(solucao.venceEm), situacao: solucao.situacao } : null;
  if (solucao.situacao !== 'vencido') return null;
  if (c.prazoManual) return c.prazoEscrito ? { vence: new Date(c.prazoEscrito), situacao: 'vencido' } : null;
  // o do assunto: o instante em que o tempo contado chegou ao prazo. Anda pelo tempo desde a abertura: o que corre entre uma espera do
  // cliente e outra conta; a espera, não (as mesmas regras do `estadoDosPrazos`: esperando a operadora, o prazo continua)
  const cal = a.calendario;
  const { conta } = solucao;
  const pausas = c.esperas.filter((e) => ESPERA_PARA_O_PRAZO[e.tipo])
    .map((e) => ({ de: Date.parse(e.inicio), ate: e.fim ? Date.parse(e.fim) : Number.POSITIVE_INFINITY })).sort((x, y) => x.de - y.de);
  let t = Date.parse(c.criadoEm);
  let falta = solucao.limite;
  for (const p of pausas) {
    if (p.ate <= t) continue;
    if (p.de > t) {
      const corre = minutosEntre(t, p.de, conta, cal);
      if (corre >= falta) return { vence: somarMinutos(t, falta, conta, cal), situacao: 'vencido' };
      falta -= corre;
    }
    // parado desde antes de vencer: não tem hora (o estado seria "parado"; fica aqui só por segurança)
    if (p.ate === Number.POSITIVE_INFINITY) return null;
    t = Math.max(t, p.ate);
  }
  return { vence: somarMinutos(t, falta, conta, cal), situacao: 'vencido' };
}

/** Os prazos que vencem (ou venceram) no período, em ordem de quando vencem. */
export function prazosDoCalendario(chamados: readonly ChamadoParaOsPrazos[], a: AjustesPrazos, de: string, ate: string, agora: Date = new Date()): PrazoNoCalendario[] {
  const out: PrazoNoCalendario[] = [];
  for (const c of chamados) {
    const q = quandoVenceOPrazo(c.base, a, agora);
    if (!q) continue;
    const dia = diaLocal(q.vence);
    if (dia < de || dia > ate) continue;
    out.push({
      chamadoId: c.id, codigo: c.codigo, titulo: c.titulo, painelId: c.painelId, vence: q.vence.toISOString(), dia, hora: horaLocal(q.vence),
      situacao: q.situacao, escrito: !!c.base.prazoManual, responsavelId: c.responsavelId, responsavel: c.responsavel, cliente: c.cliente,
    });
  }
  return out.sort((x, y) => x.vence.localeCompare(y.vence) || x.codigo.localeCompare(y.codigo, 'pt-BR', { numeric: true }));
}

/** Os prazos que passam no "Só os meus" (o chamado com a pessoa) e na busca do calendário. */
export function filtrarPrazos(prazos: readonly PrazoNoCalendario[], f: { pessoa: string | null; busca: string }): PrazoNoCalendario[] {
  const termo = paraBusca(f.busca.trim());
  return prazos.filter((p) => {
    if (f.pessoa && p.responsavelId !== f.pessoa) return false;
    if (termo && !paraBusca(`${p.codigo} ${p.titulo} ${p.cliente ?? ''} ${p.responsavel ?? ''}`).includes(termo)) return false;
    return true;
  });
}

/** Os prazos de um dia, em ordem de hora. */
export const prazosDoDia = (prazos: readonly PrazoNoCalendario[], dia: string) => prazos.filter((p) => p.dia === dia);

/** "Vence às 15:00" / "Venceu às 15:00" (a dica e a linha do dia). */
export const textoDoPrazoNoCalendario = (p: Pick<PrazoNoCalendario, 'hora' | 'situacao' | 'escrito'>) =>
  `${p.situacao === 'vencido' ? 'Venceu' : 'Vence'} às ${p.hora}${p.escrito ? ' (o prazo escrito no chamado)' : ''}`;

/** Os painéis que podem mostrar os prazos: os de Gestão (os de Vendas não têm prazo). */
export const paineisDosPrazos = <P extends { tipo?: string }>(paineis: readonly P[]) => paineis.filter((p) => (p.tipo ?? 'gestao') !== 'vendas');

/** Na Semana, o prazo ocupa meia hora (dá para clicar e não cobre a hora toda). */
export const MINUTOS_DO_PRAZO_NA_SEMANA = 30;
/** Um item da hora na Semana: um evento ou um prazo. */
export type NaHoraDaSemana = ItemNaHora<{ evento: EventoDoCalendario; prazo?: undefined } | { prazo: PrazoNoCalendario; evento?: undefined }>;

/**
 * Os eventos com hora e os prazos de um dia, arrumados juntos (2.4.12): o prazo entra na altura da hora em que vence, com meia hora, e
 * fica ao lado do evento que se encontra com ele (nada cobre nada).
 */
export function arrumarNoDiaComPrazos(eventos: readonly EventoDoCalendario[], prazos: readonly PrazoNoCalendario[], dia: string): NaHoraDaSemana[] {
  const itens = [
    ...eventos.filter((e) => cobreODia(e, dia) && !naFaixaDoDiaInteiro(e)).map((e) => ({ item: { evento: e }, ...minutosDoEvento(e) })),
    ...prazos.filter((p) => p.dia === dia).map((p) => {
      const inicio = Math.min(minutosDaHora(p.hora) ?? 0, 1440 - MINUTOS_DO_PRAZO_NA_SEMANA);
      return { item: { prazo: p }, inicio, fim: inicio + MINUTOS_DO_PRAZO_NA_SEMANA };
    }),
  ] as Array<{ item: NaHoraDaSemana['item']; inicio: number; fim: number }>;
  return arrumarLadoALado(itens, (a, b) =>
    a.evento && b.evento ? ordemDoDia(a.evento, b.evento) : a.evento ? -1 : b.evento ? 1 : a.prazo!.codigo.localeCompare(b.prazo!.codigo, 'pt-BR', { numeric: true }));
}
