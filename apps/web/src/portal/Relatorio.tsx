/**
 * Portal do cliente — o relatório dos Meus chamados (08/12).
 *
 * O pedido do Luan: "em meus chamados o cliente possa ter acesso a um pequeno relatório de chamados como o que temos interno,
 * mas não precisa ter todas as informações, coloque apenas as principais: chamados por [dia], que é o que aparece logo acima,
 * chamados por assunto, por tipo de chamado". São os três gráficos do alto da Visão do relatório interno, só com os chamados da
 * empresa da pessoa: no tempo (por dia, por semana ou por mês, conforme o período), por assunto e por tipo. As contas moram no
 * `@gestor/shared` (`relatorioDosChamadosNoPortal`).
 *
 * 2.6 (o Luan, 10/12: "até o terceiro nível dos assuntos […] quando ela clica no por assunto, liste os chamados que geraram
 * esses números"): o Por assunto virou uma árvore — a seta abre o nível de baixo, até o 3º —, e clicar num número (o nome, a
 * conta, uma coluna do gráfico, um tipo) abre a janela com os chamados por trás dele, cada um levando ao chamado.
 */
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import {
  chamadosDoFiltro, NAO_CLASSIFICADO_NO_PORTAL, NOME_DO_PERIODO_DO_RELATORIO, PERIODOS_DO_RELATORIO_DO_PORTAL, SEM_DETALHE_NO_PORTAL, tituloDoFiltro,
  type ContaNoRelatorioDoPortal, type FiltroDoRelatorioDoPortal, type PeriodoDoRelatorioDoPortal, type RamoDoAssuntoNoPortal, type RelatorioDosChamadosNoPortal,
} from '@gestor/shared';
import { api } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { Colunas } from '../components/graficos.js';
import { Modal } from '../components/ui/index.js';
import { data as dataCurta, plural } from '../lib/format.js';
import { useTituloDaAba } from './comum.js';
import { CabecalhoDosChamados } from './Chamados.js';
import { Carregando, Erro, Situacao } from './pecas.js';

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
  // o número clicado (2.6): a janela com os chamados dele
  const [aberto, setAberto] = useState<FiltroDoRelatorioDoPortal | null>(null);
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
            <Colunas pontos={d.serie.pontos} altura={170} rotulosNoCelular={6} vazio="Nenhum chamado aberto neste período."
              aoClicar={(id) => { if (d.serie.pontos.find((p) => p.id === id)?.n) setAberto({ coluna: id }); }} />
            {/* para quem lê com o leitor de tela: os mesmos números, em tabela */}
            <table className="sr-only">
              <caption>{d.serie.titulo}</caption>
              <tbody>{d.serie.pontos.map((p) => <tr key={p.id}><th scope="row">{p.rotulo}</th><td>{p.n}</td></tr>)}</tbody>
            </table>
          </section>

          {(d.assuntos || d.tipos) && (
            <div className={`grid grid-cols-1 gap-5 ${d.assuntos && d.tipos ? 'lg:grid-cols-2' : ''}`}>
              {d.assuntos && <Contas id="relatorio-assuntos" titulo="Por assunto" itens={d.assuntos} total={d.total} onAbrir={setAberto} />}
              {d.tipos && <Contas id="relatorio-tipos" titulo="Por tipo de chamado" itens={d.tipos} total={d.total} onAbrir={setAberto} />}
            </div>
          )}

          <p className="p-miudo">
            Conta os chamados que a sua empresa abriu com o suporte, pelo dia em que foram abertos. O assunto e o tipo são os que a
            equipe registra no atendimento; o chamado que ainda não foi classificado aparece como “{NAO_CLASSIFICADO_NO_PORTAL}”.
            Clique num número, ou numa coluna, para ver os chamados.
          </p>
        </div>
      )}
      {d && aberto && <JanelaDosChamados r={d} f={aberto} onFechar={() => setAberto(null)} />}
    </>
  );
}

/** A janela de um número (2.6): os chamados por trás dele, do aberto por último para o primeiro; cada um leva ao chamado. */
function JanelaDosChamados({ r, f, onFechar }: { r: RelatorioDosChamadosNoPortal; f: FiltroDoRelatorioDoPortal; onFechar: () => void }) {
  const lista = chamadosDoFiltro(r, f);
  return (
    <Modal open onClose={onFechar} largura="max-w-xl" titulo={<span id="portal-relatorio-janela-titulo">{tituloDoFiltro(r, f)} <span className="font-normal text-muted">· {plural(lista.length, 'chamado', 'chamados')}</span></span>}>
      <ul className="p-cartoes" id="portal-relatorio-janela">
        {lista.map((c) => (
          <li key={c.codigo} className="p-linha !min-h-0 !py-3">
            <span className="min-w-0 flex-1">
              <Link to={`/portal/chamados/${c.codigo}`} className="p-linha-link block font-semibold text-[15px] leading-snug text-ink" onClick={onFechar}>{c.titulo}</Link>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 mt-1.5 text-[12.5px] text-muted">
                <Situacao s={c.situacao} /><span className="tnum">{c.codigo}</span><span>aberto em {dataCurta(c.abertoEm)}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function frase(d: RelatorioDosChamadosNoPortal): string {
  const periodo = NOME_DO_PERIODO_DO_RELATORIO[d.dias].toLowerCase();
  if (!d.total) return `Nenhum chamado aberto nos ${periodo}.`;
  return `${d.total} ${d.total === 1 ? 'chamado aberto' : 'chamados abertos'} nos ${periodo}`;
}

type ItemDaConta = ContaNoRelatorioDoPortal & { filtro: FiltroDoRelatorioDoPortal; filhos?: RamoDoAssuntoNoPortal[] };

/**
 * Uma lista de contas (o assunto ou o tipo): o nome, o número e a parte do total, com a barra embaixo. O assunto é uma árvore
 * (2.6): a seta abre o nível de baixo (começa fechada); os níveis de baixo mostram só o número. Clicar no nome ou no número abre
 * a janela com os chamados.
 */
function Contas({ id, titulo, itens, total, onAbrir }: { id: string; titulo: string; itens: ItemDaConta[]; total: number; onAbrir: (f: FiltroDoRelatorioDoPortal) => void }) {
  return (
    <section className="p-superficie p-4 sm:p-5" aria-labelledby={`${id}-t`} id={id}>
      <h2 className="p-h3 mb-3" id={`${id}-t`}>{titulo}</h2>
      {!itens.length ? <p className="p-texto">Nenhum chamado aberto neste período.</p> : <Ramos itens={itens} total={total} nivel={1} onAbrir={onAbrir} />}
    </section>
  );
}

function Ramos({ itens, total, nivel, onAbrir }: { itens: ItemDaConta[]; total: number; nivel: number; onAbrir: (f: FiltroDoRelatorioDoPortal) => void }) {
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const maior = Math.max(1, ...itens.map((i) => i.n));
  const temArvore = itens.some((i) => i.filhos?.length);
  return (
    <ul className={`flex flex-col ${nivel === 1 ? 'gap-3' : 'gap-2.5 mt-2.5 pl-4 border-l-2 border-line ml-2.5'}`}>
      {itens.map((i) => {
        const cinza = i.nome === NAO_CLASSIFICADO_NO_PORTAL || i.nome === SEM_DETALHE_NO_PORTAL;
        const chave = 'assunto' in i.filtro && i.filtro.assunto ? i.filtro.assunto.join('›') + (i.filtro.exato ? '·' : '') : i.nome;
        const filhos = i.filhos ?? [];
        const aberto = abertos.has(chave);
        const alternar = () => setAbertos((a) => { const n = new Set(a); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
        return (
          <li key={chave} data-ramo={'assunto' in i.filtro && i.filtro.assunto ? i.filtro.assunto.join(' › ') : undefined}>
            <div className="flex items-center gap-1.5 text-[14px] leading-[20px]">
              {filhos.length > 0 ? (
                <button type="button" onClick={alternar} aria-expanded={aberto} aria-label={`${aberto ? 'Fechar' : 'Abrir'} ${i.nome}`}
                  className="shrink-0 -ml-1 w-7 h-7 grid place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink">
                  <ChevronRight size={16} aria-hidden className={`transition-transform ${aberto ? 'rotate-90' : ''}`} />
                </button>
              ) : temArvore ? <span className="shrink-0 w-6" aria-hidden /> : null}
              <button type="button" onClick={() => onAbrir(i.filtro)} data-filtro={i.nome} title="Ver os chamados"
                className="group min-w-0 flex-1 flex items-baseline justify-between gap-3 text-left rounded-md">
                <span className={`min-w-0 break-words group-hover:underline underline-offset-2 ${cinza ? 'text-muted' : nivel === 1 ? 'font-semibold text-ink' : 'text-ink'}`}>{i.nome}</span>
                <span className="shrink-0 tnum text-ink-2 group-hover:underline underline-offset-2">
                  <b className="font-semibold text-ink">{i.n}</b>
                  {nivel === 1 && <span className="text-muted"> ({Math.round((i.n / Math.max(1, total)) * 100)}%)</span>}
                </span>
              </button>
            </div>
            <div className={`mt-1.5 ${nivel === 1 ? 'h-2' : 'h-1.5'} rounded-full bg-surface-2 overflow-hidden ${temArvore ? 'ml-[30px]' : ''}`} aria-hidden>
              <div className={`h-full rounded-full ${cinza ? 'bg-line-strong' : nivel === 1 ? 'bg-accent' : 'bg-accent opacity-60'}`} style={{ width: `${Math.max(2, (i.n / maior) * 100)}%` }} />
            </div>
            {aberto && filhos.length > 0 && <Ramos itens={filhos} total={total} nivel={nivel + 1} onAbrir={onAbrir} />}
          </li>
        );
      })}
    </ul>
  );
}
