/**
 * Portal do cliente — o relatório dos Meus chamados (08/12).
 *
 * O pedido do Luan: "em meus chamados o cliente possa ter acesso a um pequeno relatório de chamados como o que temos interno,
 * mas não precisa ter todas as informações, coloque apenas as principais: chamados por [dia], que é o que aparece logo acima,
 * chamados por assunto, por tipo de chamado". São os três gráficos do alto da Visão do relatório interno, só com os chamados da
 * empresa da pessoa: no tempo (por dia, por semana ou por mês, conforme o período), por assunto (o de cima: "Ramal", e não
 * "Ramal › Configuração › Identidade") e por tipo. As contas moram no `@gestor/shared` (`relatorioDosChamadosNoPortal`).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  NAO_CLASSIFICADO_NO_PORTAL, NOME_DO_PERIODO_DO_RELATORIO, PERIODOS_DO_RELATORIO_DO_PORTAL,
  type ContaNoRelatorioDoPortal, type PeriodoDoRelatorioDoPortal, type RelatorioDosChamadosNoPortal,
} from '@gestor/shared';
import { api } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { Colunas } from '../components/graficos.js';
import { useTituloDaAba } from './comum.js';
import { CabecalhoDosChamados } from './Chamados.js';
import { Carregando, Erro } from './pecas.js';

const periodoDoEndereco = (v: string | null): PeriodoDoRelatorioDoPortal =>
  (PERIODOS_DO_RELATORIO_DO_PORTAL as readonly number[]).includes(Number(v)) ? (Number(v) as PeriodoDoRelatorioDoPortal) : 90;

export function RelatorioDosChamados({ eu }: { eu: EuPortal }) {
  const [sp, setSp] = useSearchParams();
  const dias = periodoDoEndereco(sp.get('periodo'));
  useTituloDaAba('Relatório dos chamados', eu.portal.titulo);
  const r = useQuery({
    queryKey: ['portal', 'relatorio', dias],
    queryFn: () => api.portal.relatorioDosChamados(dias),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const d = r.data;
  return (
    <>
      <CabecalhoDosChamados eu={eu} aba="relatorio" />
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="p-subtitulo mr-auto" role="status">
          {d ? frase(d) : ' '}
        </p>
        <div className="inline-flex rounded-full bg-surface p-1 shadow-[inset_0_0_0_1px_var(--line-strong)]" role="group" aria-label="O período" id="portal-relatorio-periodo">
          {PERIODOS_DO_RELATORIO_DO_PORTAL.map((p) => (
            <button key={p} type="button" aria-pressed={p === dias} onClick={() => setSp(p === 90 ? {} : { periodo: String(p) }, { replace: true })}
              className={`min-h-[40px] px-3.5 rounded-full text-[13.5px] font-semibold ${p === dias ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface-2'}`}>
              {NOME_DO_PERIODO_DO_RELATORIO[p].replace('Últimos ', '')}
            </button>
          ))}
        </div>
      </div>

      {r.isLoading ? <Carregando /> : r.isError ? <Erro e={r.error} onTentar={() => void r.refetch()} /> : d && (
        <div className={`mt-4 flex flex-col gap-5 ${r.isPlaceholderData ? 'opacity-60' : ''}`} id="portal-relatorio">
          <section className="p-superficie p-4 sm:p-5" aria-labelledby="relatorio-serie">
            <h2 className="p-h3" id="relatorio-serie">{d.serie.titulo}</h2>
            <p className="p-miudo mt-0.5 mb-4">{d.serie.sub}</p>
            <Colunas pontos={d.serie.pontos} altura={170} rotulosNoCelular={6} vazio="Nenhum chamado aberto neste período." />
            {/* para quem lê com o leitor de tela: os mesmos números, em tabela */}
            <table className="sr-only">
              <caption>{d.serie.titulo}</caption>
              <tbody>{d.serie.pontos.map((p) => <tr key={p.id}><th scope="row">{p.rotulo}</th><td>{p.n}</td></tr>)}</tbody>
            </table>
          </section>

          {(d.assuntos || d.tipos) && (
            <div className={`grid grid-cols-1 gap-5 ${d.assuntos && d.tipos ? 'lg:grid-cols-2' : ''}`}>
              {d.assuntos && <Contas id="relatorio-assuntos" titulo="Por assunto" itens={d.assuntos} total={d.total} />}
              {d.tipos && <Contas id="relatorio-tipos" titulo="Por tipo de chamado" itens={d.tipos} total={d.total} />}
            </div>
          )}

          <p className="p-miudo">
            Conta os chamados que a sua empresa abriu com o suporte, pelo dia em que foram abertos. O assunto e o tipo são os que a
            equipe registra no atendimento; o chamado que ainda não foi classificado aparece como “{NAO_CLASSIFICADO_NO_PORTAL}”.
          </p>
        </div>
      )}
    </>
  );
}

function frase(d: RelatorioDosChamadosNoPortal): string {
  const periodo = NOME_DO_PERIODO_DO_RELATORIO[d.dias].toLowerCase();
  if (!d.total) return `Nenhum chamado aberto nos ${periodo}.`;
  return `${d.total} ${d.total === 1 ? 'chamado aberto' : 'chamados abertos'} nos ${periodo}`;
}

/** Uma lista de contas (o assunto ou o tipo): o nome, o número e a parte do total, com a barra embaixo. */
function Contas({ id, titulo, itens, total }: { id: string; titulo: string; itens: ContaNoRelatorioDoPortal[]; total: number }) {
  const maior = Math.max(1, ...itens.map((i) => i.n));
  return (
    <section className="p-superficie p-4 sm:p-5" aria-labelledby={`${id}-t`} id={id}>
      <h2 className="p-h3 mb-3" id={`${id}-t`}>{titulo}</h2>
      {!itens.length ? <p className="p-texto">Nenhum chamado aberto neste período.</p> : (
        <ul className="flex flex-col gap-3">
          {itens.map((i) => {
            const sem = i.nome === NAO_CLASSIFICADO_NO_PORTAL;
            return (
              <li key={i.nome}>
                <div className="flex items-baseline justify-between gap-3 text-[14px] leading-[20px]">
                  <span className={`min-w-0 break-words ${sem ? 'text-muted' : 'font-semibold text-ink'}`}>{i.nome}</span>
                  <span className="shrink-0 tnum text-ink-2"><b className="font-semibold text-ink">{i.n}</b> <span className="text-muted">({Math.round((i.n / Math.max(1, total)) * 100)}%)</span></span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
                  <div className={`h-full rounded-full ${sem ? 'bg-line-strong' : 'bg-accent'}`} style={{ width: `${Math.max(2, (i.n / maior) * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
