/**
 * OS PRAZOS DOS CHAMADOS NO CALENDÁRIO (Patch 2.4.12, decisão 0067) — o Luan: "Eu quero que os prazos de painéis apareçam nos
 * calendários mas n como padrão quero que tenha uma opção 'prazos chamados' ou algo do tipo e ai vai aparecer todos os painéis e eu
 * vou ter a opção de selecionar quais eu vou querer que os prazos apareçam".
 *
 *  - o botão **Prazos dos chamados**, ao lado de Painéis e Tipos: a lista dos painéis de Gestão (os da equipe e o seu pessoal, como o
 *    filtro dos painéis); nada marcado, nada aparece — é o padrão. O que se marca fica guardado neste navegador, para cada pessoa;
 *  - o prazo aparece na hora em que vence: na Semana, na altura da hora; no Mês, no quadradinho do dia (e na lista do dia); na Lista,
 *    no dia. Vencido, em vermelho; perto de vencer, em laranja; no prazo, neutro — sempre com a ampulheta e a borda tracejada, para
 *    não se confundir com um evento. Clicar abre o chamado por cima do calendário.
 *
 * As contas (quando vence, a situação, o "Só os meus" e a busca) moram em `@gestor/shared/calendario-prazos.ts`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Hourglass } from 'lucide-react';
import {
  NOME_SITUACAO_DO_PRAZO_NO_CALENDARIO, paineisDoFiltro, paineisDosPrazos, textoDoPrazoNoCalendario,
  type CalendarioOpcoes, type CorPainel, type PrazoNoCalendario, type SituacaoDoPrazoNoCalendario,
} from '@gestor/shared';
import { api } from '../../api/index.js';
import { FiltroEmBotao } from '../../lib/filtros.js';
import { PONTO_DO_PAINEL } from '../atendimento/quadro/filtros.js';
import { CHAVE_DO_CALENDARIO } from './comum.js';

// ---------- a escolha (guardada no navegador, de cada pessoa) ----------

const guardado = (eu: string | null | undefined) => `gestor:calendario-prazos:${eu ?? 'ninguem'}`;
function lerEscolha(eu: string | null | undefined): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(guardado(eu)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}

/** Os painéis marcados no "Prazos dos chamados" (nenhum, de começo: o Luan, "mas n como padrão"). */
export function usePrazosEscolhidos(eu: string | null | undefined): [string[], (v: string[]) => void] {
  const [escolhidos, setEscolhidos] = useState<string[]>(() => lerEscolha(eu));
  useEffect(() => { setEscolhidos(lerEscolha(eu)); }, [eu]);
  const mudar = useCallback((v: string[]) => {
    setEscolhidos(v);
    try { localStorage.setItem(guardado(eu), JSON.stringify(v)); } catch { /* sem o navegador guardar, vale até sair da tela */ }
  }, [eu]);
  return [escolhidos, mudar];
}

/** Os prazos do período, dos painéis marcados (sem painel marcado, nem pergunta ao servidor). */
export function usePrazosDoPeriodo(de: string, ate: string, paineis: readonly string[]) {
  const ids = [...paineis].sort();
  return useQuery<PrazoNoCalendario[]>({
    queryKey: [...CHAVE_DO_CALENDARIO, 'prazos', de, ate, ids.join(',')], queryFn: () => api.calendario.prazos(de, ate, ids),
    // o prazo muda com o relógio (o perto, o vencido): relê a cada minuto, como o quadro
    staleTime: 30_000, refetchInterval: 60_000, enabled: ids.length > 0, placeholderData: keepPreviousData,
  });
}

/** Os painéis que o botão oferece: os de Gestão da lista do filtro (os da equipe e o pessoal de quem olha; e o marcado que saiu). */
export function paineisParaOsPrazos(op: CalendarioOpcoes, escolhidos: readonly string[], eu: string | null | undefined) {
  return paineisDoFiltro(paineisDosPrazos(op.paineis), escolhidos, eu);
}

/** O botão "Prazos dos chamados" (com a lista dos painéis para marcar). */
export function BotaoDosPrazos({ op, escolhidos, onChange, eu }: {
  op: CalendarioOpcoes; escolhidos: string[]; onChange: (v: string[]) => void; eu: string | null | undefined;
}) {
  const paineis = paineisParaOsPrazos(op, escolhidos, eu);
  if (!paineis.length) return null;
  const marcados = paineis.filter((p) => escolhidos.includes(p.id));
  const grupos = [{
    opcoes: paineis.map((p) => ({
      key: p.id, label: p.ativo ? p.nome : `${p.nome} (desativado)`, classeDoPonto: PONTO_DO_PAINEL[p.cor as CorPainel] ?? 'bg-line-strong',
      depois: p.contaPrazo === false ? 'não conta prazo' : undefined,
      dica: p.contaPrazo === false ? `O painel ${p.nome} não conta prazo (Configurar › As regras): não há prazo para mostrar.` : undefined,
    })),
  }];
  return (
    <div id="calendario-prazos" className="contents">
      <FiltroEmBotao icone={Hourglass} nome="Prazos dos chamados" titulo="Mostrar os prazos de" prefixo="prazos" grupos={grupos} escolhidos={marcados.map((p) => p.id)}
        alinhar="esquerda" largura="w-[300px]" vazio="Nenhum marcado: o calendário não mostra prazo. Marque os painéis cujos prazos você quer ver."
        onChange={(v) => onChange(v)}
        dica={marcados.length ? `Mostrando os prazos dos chamados de: ${marcados.map((p) => p.nome).join(', ')}` : 'Mostrar no calendário os prazos dos chamados dos painéis que você escolher'} />
    </div>
  );
}

// ---------- o desenho ----------

/** O fundo, a letra e a borda de cada situação. */
export const JEITO_DO_PRAZO: Record<SituacaoDoPrazoNoCalendario, string> = {
  vencido: 'bg-bad-soft text-bad border-bad',
  perto: 'bg-signal-soft text-signal border-signal',
  no_prazo: 'bg-surface text-ink-2 border-line-strong',
};
const COR_DO_PONTO: Record<SituacaoDoPrazoNoCalendario, string> = { vencido: 'bg-bad', perto: 'bg-signal', no_prazo: 'bg-line-strong' };

/** A dica de um prazo: "SUP-12 · Ramal sem áudio — Vence às 15:00 · Perto de vencer · Clínica Aurora · com Lúcio". */
export const dicaDoPrazo = (p: PrazoNoCalendario) =>
  `${p.codigo} · ${p.titulo} — ${textoDoPrazoNoCalendario(p)} · ${NOME_SITUACAO_DO_PRAZO_NO_CALENDARIO[p.situacao]}${p.cliente ? ` · ${p.cliente}` : ''}${p.responsavel ? ` · com ${p.responsavel}` : ' · sem responsável'}`;

/** O prazo na grade da Semana, na altura da hora em que vence (o bloco tem meia hora, para dar para clicar). */
export function BlocoDoPrazo({ p, top, altura, left, width, onAbrir }: {
  p: PrazoNoCalendario; top: number; altura: number; left: string; width: string; onAbrir: (p: PrazoNoCalendario) => void;
}) {
  return (
    <button type="button" onClick={() => onAbrir(p)} title={dicaDoPrazo(p)} data-prazo={p.codigo} data-situacao={p.situacao}
      className={`absolute z-[1] overflow-hidden text-left rounded border border-dashed px-1.5 py-px text-[12px] leading-[16px] ${JEITO_DO_PRAZO[p.situacao]} hover:brightness-95 shadow-[0_0_0_1px_var(--surface)]`}
      style={{ top, height: altura, left, width }}>
      <span className="flex items-center gap-1 min-w-0">
        <Hourglass size={11} className="shrink-0" aria-hidden />
        <span className="tnum font-semibold shrink-0">{p.hora}</span>
        <span className="font-mono font-semibold shrink-0">{p.codigo}</span>
        <span className="truncate">{p.titulo}</span>
      </span>
    </button>
  );
}

/** O prazo no quadradinho do dia (o Mês): a ampulheta, a hora e o código. */
export function BarraDoPrazo({ p, onAbrir }: { p: PrazoNoCalendario; onAbrir: (p: PrazoNoCalendario) => void }) {
  return (
    <button type="button" onClick={(ev) => { ev.stopPropagation(); onAbrir(p); }} title={dicaDoPrazo(p)} data-prazo={p.codigo} data-situacao={p.situacao}
      className={`w-full min-w-0 text-left truncate rounded border border-dashed px-1.5 py-px text-[12px] leading-[17px] font-medium ${JEITO_DO_PRAZO[p.situacao]} hover:brightness-95`}>
      <Hourglass size={10} className="inline -mt-0.5 mr-1" aria-hidden />
      <span className="tnum font-semibold">{p.hora}</span> <span className="font-mono">{p.codigo}</span> {p.titulo}
    </button>
  );
}

/** A bolinha do prazo no quadradinho estreito (o celular). */
export function PontoDoPrazo({ p }: { p: PrazoNoCalendario }) {
  return <span className={`w-1.5 h-1.5 rounded-[2px] rotate-45 ${COR_DO_PONTO[p.situacao]}`} title={dicaDoPrazo(p)} />;
}

/** O prazo numa linha (o dia escolhido do Mês e a Lista): a hora, a situação, o código e o título, o cliente e quem está com ele. */
export function LinhaDoPrazo({ p, op, onAbrir }: { p: PrazoNoCalendario; op: CalendarioOpcoes; onAbrir: (p: PrazoNoCalendario) => void }) {
  const painel = op.paineis.find((x) => x.id === p.painelId);
  return (
    <button type="button" onClick={() => onAbrir(p)} data-prazo={p.codigo} data-situacao={p.situacao} title={dicaDoPrazo(p)}
      className="w-full text-left flex gap-2.5 rounded-lg px-2 py-1.5 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent min-w-0">
      <span className={`w-1 self-stretch rounded-full shrink-0 ${COR_DO_PONTO[p.situacao]}`} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0 text-[12px] text-muted leading-5">
          <span className={`inline-flex items-center gap-1 font-semibold ${p.situacao === 'vencido' ? 'text-bad' : p.situacao === 'perto' ? 'text-signal' : 'text-ink-2'}`}>
            <Hourglass size={11} aria-hidden /> <span className="tnum">{textoDoPrazoNoCalendario({ ...p, escrito: false })}</span>
          </span>
          <span>{NOME_SITUACAO_DO_PRAZO_NO_CALENDARIO[p.situacao]}</span>
          {p.escrito && <span>prazo escrito no chamado</span>}
        </span>
        <span className="block font-medium text-[13.5px] leading-snug break-words text-ink"><span className="font-mono font-semibold">{p.codigo}</span> · {p.titulo}</span>
        <span className="block text-[12.5px] text-muted leading-snug break-words">{[p.cliente, p.responsavel ? `com ${p.responsavel}` : 'sem responsável'].filter(Boolean).join(' · ')}</span>
      </span>
      {painel && (
        <span className="flex flex-col items-end gap-1 shrink-0 pt-1" title={painel.nome}>
          <span className="inline-flex items-center gap-1 text-[11px] text-muted font-mono"><span className={`w-2 h-2 rounded-full ${PONTO_DO_PAINEL[painel.cor as CorPainel] ?? 'bg-line-strong'}`} aria-hidden />{painel.sigla}</span>
        </span>
      )}
    </button>
  );
}

/** Os prazos de cada dia (para a grade do Mês e a Lista). */
export function usePrazosPorDia(prazos: readonly PrazoNoCalendario[]) {
  return useMemo(() => {
    const m = new Map<string, PrazoNoCalendario[]>();
    for (const p of prazos) m.set(p.dia, [...(m.get(p.dia) ?? []), p]);
    return m;
  }, [prazos]);
}
