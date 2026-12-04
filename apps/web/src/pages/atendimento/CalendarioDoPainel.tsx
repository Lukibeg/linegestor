/**
 * O CALENDÁRIO DO PAINEL (04/12) — /atendimento/calendario?painel=…, a quarta vista do painel, ao lado de Quadro, Lista e
 * Relatórios. O Luan: "a aba de calendário que subimos para os prazos ficou legal, mas ele se atrapalha com os compromissos
 * […] eu quero que em todos os painéis tenha uma aba de calendário ao lado de quadro, lista, relatórios […] que vai ter apenas
 * os prazos daquele painel".
 *
 * Só os prazos de solução dos chamados em aberto do painel, sem nenhum evento do Calendário. Mês (a grade, com o dia escolhido
 * ao lado ou embaixo; é o que abre), Semana (o prazo na altura da hora em que vence) e Lista (o mês dia a dia). A conta e o
 * desenho são os do botão Prazos dos chamados do Calendário (2.4.12, `calendario/Prazos.tsx`): vencido em vermelho, perto de
 * vencer em laranja, no prazo neutro, sempre com a ampulheta. Clicar abre o chamado por cima.
 *
 * Os filtros são a busca e o responsável, com os nomes do quadro e da lista (trocar de vista leva os dois junto). O painel de
 * Vendas não tem prazo, e não tem esta vista; o que não conta prazo (Configurar › As regras) mostra o aviso.
 */
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Columns3, Hourglass, LayoutGrid, List } from 'lucide-react';
import {
  DIAS_DA_SEMANA, diaPorExtenso, diaValido, diasDaGradeDoMes, diasDaSemanaDoDia, filtrarPrazos, hojeNoCalendario, mesDoDia,
  numeroDaSemana, somarDias, somarMeses, textoDaSemana, textoDoMes,
  type CalendarioOpcoes, type OpcoesAtendimento, type Painel, type PrazoNoCalendario, type SituacaoDoPrazoNoCalendario,
} from '@gestor/shared';
import { Carregando, Chip, EscolherComBusca, Vazio, mensagemErro } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { useOpcoesDoCalendario } from '../calendario/comum.js';
import { JEITO_DO_PRAZO, LinhaDoPrazo, PontoDoPrazo, dicaDoPrazo, usePrazosDoPeriodo, usePrazosPorDia } from '../calendario/Prazos.js';
import { GradeDaSemana } from '../calendario/Semana.js';
import { CabecalhoAtendimento, useAbrirChamado, useOpcoes } from './comum.js';
import { CabecalhoDoPainel, enderecoDoQuadro } from './painel.js';
import { CAIXA_FILTRO, CampoBusca, RESPONSAVEL_EU, RESPONSAVEL_NINGUEM, opcoesDeResponsavel, useFiltrosNoEndereco } from './quadro/filtros.js';

/** Quantos prazos cabem no quadradinho do dia (o resto vira "+2 outros"). */
const NO_DIA = 3;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Como ver: o Mês (o que abre), a Semana ou a Lista. A última escolhida fica lembrada neste navegador. */
type Ver = 'mes' | 'semana' | 'lista';
const VER_GUARDADO = 'gestor:calendario-do-painel-ver';
const ehVer = (v: string | null | undefined): v is Ver => v === 'mes' || v === 'semana' || v === 'lista';
function verGuardado(): Ver {
  try { const v = localStorage.getItem(VER_GUARDADO); return ehVer(v) ? v : 'mes'; } catch { return 'mes'; }
}
function guardarVer(v: Ver) { try { localStorage.setItem(VER_GUARDADO, v); } catch { /* sem o navegador guardar, vale o do endereço */ } }

// ---------- as contas (fora da tela, para os testes) ----------

/** Os prazos que os filtros do painel deixam: o responsável (Meus, Sem dono ou a pessoa, como no quadro) e a busca. */
export function prazosDoFiltro(prazos: readonly PrazoNoCalendario[], f: { responsavel: string; busca: string; eu: string | null }): PrazoNoCalendario[] {
  const semDono = f.responsavel === RESPONSAVEL_NINGUEM;
  const pessoa = f.responsavel === RESPONSAVEL_EU ? f.eu : semDono || !f.responsavel ? null : f.responsavel;
  return filtrarPrazos(prazos, { pessoa, busca: f.busca }).filter((p) => !semDono || !p.responsavelId);
}

/** Quantos prazos há em cada situação (a conta do alto). */
export function contarPorSituacao(prazos: readonly PrazoNoCalendario[]): Record<SituacaoDoPrazoNoCalendario, number> {
  const n: Record<SituacaoDoPrazoNoCalendario, number> = { vencido: 0, perto: 0, no_prazo: 0 };
  for (const p of prazos) n[p.situacao] += 1;
  return n;
}

// =====================================================================
//  A TELA
// =====================================================================

export function CalendarioDoPainel() {
  const opcoes = useOpcoes();
  const { valor } = useFiltrosNoEndereco();
  const pedido = valor('painel');
  const paineis = opcoes.data?.paineis ?? [];
  const painel = pedido ? paineis.find((p) => p.id === pedido) ?? paineis.find((p) => p.sigla === pedido.toUpperCase()) : undefined;
  if (!pedido) return <Navigate to="/atendimento" replace />;
  return (
    <div>
      <CabecalhoAtendimento painelId={painel?.id} />
      {opcoes.isLoading ? <Carregando /> : opcoes.isError ? <p className="text-bad text-sm" role="alert">{mensagemErro(opcoes.error)}</p> : !painel ? (
        <Vazio titulo="Painel não encontrado" texto="Ele pode ter saído, ou ser de acesso escolhido sem você na lista."
          acao={<Link to="/atendimento" className="btn-secondary"><ArrowLeft size={15} /> Ver os painéis</Link>} />
      ) : painel.tipo === 'vendas' ? (
        // o painel de Vendas não tem prazo (nem a aba): um link antigo vai para o quadro
        <Navigate to={enderecoDoQuadro(painel.id, {})} replace />
      ) : (
        <PrazosDoPainel key={painel.id} painel={painel} opcoes={opcoes.data!} />
      )}
    </div>
  );
}

function PrazosDoPainel({ painel, opcoes }: { painel: Painel; opcoes: OpcoesAtendimento }) {
  const { user } = useAuth();
  const { valor, mudar } = useFiltrosNoEndereco();
  // o "hoje" e o desenho da Semana são os do Calendário (as mesmas opções)
  const cal = useOpcoesDoCalendario();
  const hoje = cal.data?.hoje ?? hojeNoCalendario();
  const mes = MES.test(valor('mes')) ? valor('mes') : mesDoDia(hoje);
  const ver: Ver = ehVer(valor('ver')) ? (valor('ver') as Ver) : verGuardado();
  const grade = useMemo(() => diasDaGradeDoMes(mes), [mes]);
  // o dia escolhido (o do endereço; senão hoje, se o mês é o de hoje; senão o dia 1); a semana é a dele
  const diaEscolhido = diaValido(valor('dia')) && grade.includes(valor('dia')) ? valor('dia') : mes === mesDoDia(hoje) ? hoje : `${mes}-01`;
  const semana = useMemo(() => diasDaSemanaDoDia(diaEscolhido), [diaEscolhido]);
  const [de, ate] = ver === 'semana' ? [semana[0]!, semana[6]!] : [grade[0]!, grade[grade.length - 1]!];
  const contaPrazo = painel.ajustes.contaPrazo;
  const prazos = usePrazosDoPeriodo(de, ate, contaPrazo ? [painel.id] : []);
  const eu = user?.id ?? null;
  const responsavel = valor('responsavel');
  const busca = valor('q');
  const filtrados = useMemo(() => prazosDoFiltro(prazos.data ?? [], { responsavel, busca, eu }), [prazos.data, responsavel, busca, eu]);
  // a conta do alto: os do período que aparece (no Mês e na Lista, só os dias do mês: a grade tem as pontas dos vizinhos)
  const conta = contarPorSituacao(ver === 'semana' ? filtrados : filtrados.filter((p) => mesDoDia(p.dia) === mes));
  const pessoas = useMemo(() => opcoes.pessoas.filter((p) => p.ativo), [opcoes.pessoas]);
  const filtrando = !!responsavel || !!busca;
  const abrirChamado = useAbrirChamado();
  const abrir = (p: PrazoNoCalendario) => abrirChamado(p.codigo);

  const irParaMes = (m: string) => mudar({ mes: m === mesDoDia(hoje) ? null : m, dia: null });
  // na semana, as setas andam sete dias (o mês acompanha, para o Mês abrir no mesmo dia)
  const irParaDia = (d: string) => mudar({ mes: mesDoDia(d) === mesDoDia(hoje) ? null : mesDoDia(d), dia: d === hoje ? null : d });
  const andar = (n: number) => (ver === 'semana' ? irParaDia(somarDias(diaEscolhido, 7 * n)) : irParaMes(somarMeses(mes, n)));
  const verComo = (v: Ver) => { guardarVer(v); mudar({ ver: v === 'mes' ? null : v }); };
  const carregando = prazos.isFetching && !prazos.data;

  return (
    <div className="flex flex-col gap-3" id="calendario-do-painel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <CabecalhoDoPainel paineis={opcoes.paineis} atual={painel} vista="calendario" className="min-w-0" />
      </div>

      {!contaPrazo ? (
        <Vazio titulo={`O painel ${painel.nome} não conta prazo`}
          texto="Sem prazo, não há o que mostrar no calendário. Quem cuida do painel liga a conta em Configurar › As regras."
          acao={<Link to={enderecoDoQuadro(painel.id, {})} className="btn-secondary">Ver o quadro</Link>} />
      ) : (
        <>
          {/* o alto: o mês (ou a semana) com as setas e o Hoje, a conta por situação, os filtros e Mês, Semana ou Lista */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2" id="calendario-do-painel-topo">
            <div className="flex items-center gap-1">
              <button type="button" className="btn-ghost btn-sm px-2" onClick={() => andar(-1)} aria-label={ver === 'semana' ? 'Semana anterior' : 'Mês anterior'} title={ver === 'semana' ? 'Semana anterior' : 'Mês anterior'}><ChevronLeft size={17} /></button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => mudar({ mes: null, dia: null })} title={ver === 'semana' ? 'Volta para a semana de hoje' : 'Volta para o mês de hoje'}>Hoje</button>
              <button type="button" className="btn-ghost btn-sm px-2" onClick={() => andar(1)} aria-label={ver === 'semana' ? 'Próxima semana' : 'Próximo mês'} title={ver === 'semana' ? 'Próxima semana' : 'Próximo mês'}><ChevronRight size={17} /></button>
            </div>
            <h2 className="font-display text-[17px] font-semibold first-letter:uppercase min-w-[150px]" aria-live="polite" id="calendario-do-painel-periodo">
              {ver === 'semana' ? <>{textoDaSemana(semana)} <span className="text-muted font-normal">(Semana {numeroDaSemana(semana[0]!)})</span></> : textoDoMes(mes)}
            </h2>
            <ContaDosPrazos conta={conta} carregando={carregando} />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <CampoBusca valor={busca} onChange={(v) => mudar({ q: v || null })} placeholder="Buscar nos prazos" titulo="Busca no código, no título, no cliente e no responsável"
                className="basis-full sm:basis-auto sm:w-[210px]" id="calendario-do-painel-busca" />
              <EscolherComBusca className={CAIXA_FILTRO} rotulo="Responsável" valor={responsavel} vazio="Todos os responsáveis" opcoes={opcoesDeResponsavel(pessoas)}
                procurar="Procurar pessoa…" onChange={(v) => mudar({ responsavel: v })} id="calendario-do-painel-responsavel" />
              <div className="inline-flex rounded-lg border border-line-strong p-0.5 bg-surface" role="radiogroup" aria-label="Como ver">
                {([['mes', 'Mês', LayoutGrid], ['semana', 'Semana', Columns3], ['lista', 'Lista', List]] as const).map(([v, nome, Icone]) => (
                  <button key={v} type="button" role="radio" aria-checked={ver === v} onClick={() => verComo(v)} id={`calendario-do-painel-ver-${v}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[13px] font-semibold ${ver === v ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface-2'}`}>
                    <Icone size={14} aria-hidden />{nome}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {prazos.isError && (
            <div className="card p-3 text-sm" role="alert">
              <span className="text-bad">Os prazos não vieram: {mensagemErro(prazos.error)}</span>{' '}
              <button type="button" className="link" onClick={() => void prazos.refetch()}>Tentar de novo</button>
            </div>
          )}

          {cal.isError ? (
            <div className="card p-3 text-sm" role="alert">
              <span className="text-bad">{mensagemErro(cal.error)}</span>{' '}
              <button type="button" className="link" onClick={() => void cal.refetch()}>Tentar de novo</button>
            </div>
          ) : !cal.data ? <Carregando texto="Abrindo o calendário…" /> : ver === 'mes' ? (
            <div className="grid grid-cols-1 gap-4 items-start xl:grid-cols-[minmax(0,1fr)_320px]">
              <GradeDosPrazos mes={mes} dias={grade} prazos={filtrados} hoje={hoje} escolhido={diaEscolhido} carregando={carregando}
                onEscolher={(dia) => mudar({ dia: dia === hoje && mes === mesDoDia(hoje) ? null : dia })} onAbrir={abrir} />
              <DiaDosPrazos dia={diaEscolhido} prazos={filtrados} hoje={hoje} op={semPainelNaLinha(cal.data)} filtrando={filtrando} onAbrir={abrir} />
            </div>
          ) : ver === 'semana' ? (
            // a grade da Semana do Calendário, só com os prazos (sem o "novo evento" de dois cliques)
            <GradeDaSemana dias={semana} eventos={[]} prazos={filtrados} op={{ ...cal.data, podeEditar: false }} hoje={hoje} carregando={carregando}
              onAbrir={() => undefined} onAbrirPrazo={abrir} onNovo={() => undefined} />
          ) : (
            <ListaDosPrazos mes={mes} prazos={filtrados} hoje={hoje} op={semPainelNaLinha(cal.data)} filtrando={filtrando} onAbrir={abrir} />
          )}
        </>
      )}
    </div>
  );
}

/** A linha do prazo mostra a sigla do painel; aqui o painel é um só, e a sigla sai (as opções vão sem os painéis). */
const semPainelNaLinha = (op: CalendarioOpcoes): CalendarioOpcoes => ({ ...op, paineis: [] });

/** A conta do alto: quantos vencidos, perto de vencer e no prazo no período que aparece. */
function ContaDosPrazos({ conta, carregando }: { conta: Record<SituacaoDoPrazoNoCalendario, number>; carregando: boolean }) {
  const total = conta.vencido + conta.perto + conta.no_prazo;
  if (carregando) return null;
  if (!total) return <span className="text-[13px] text-muted" id="calendario-do-painel-conta">Nenhum prazo neste período</span>;
  const partes: Array<[SituacaoDoPrazoNoCalendario, string]> = [
    ['vencido', conta.vencido === 1 ? 'vencido' : 'vencidos'], ['perto', 'perto de vencer'], ['no_prazo', 'no prazo'],
  ];
  return (
    <span className="flex flex-wrap items-center gap-1.5" id="calendario-do-painel-conta">
      {partes.filter(([s]) => conta[s] > 0).map(([s, nome]) => (
        <span key={s} className={`chip border border-dashed text-[12px] ${JEITO_DO_PRAZO[s]}`} data-situacao={s}>
          <Hourglass size={11} aria-hidden /> <span className="tnum font-semibold">{conta[s]}</span> {nome}
        </span>
      ))}
    </span>
  );
}

// =====================================================================
//  O MÊS (a grade e o dia escolhido)
// =====================================================================

/** A largura de um elemento, acompanhando a tela (como no Calendário: a grade fica compacta quando o dia não cabe o texto). */
function useLargura(ref: RefObject<HTMLElement | null>) {
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setLargura(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((xs) => setLargura(xs[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return largura;
}

function GradeDosPrazos({ mes, dias, prazos, hoje, escolhido, carregando, onEscolher, onAbrir }: {
  mes: string; dias: string[]; prazos: readonly PrazoNoCalendario[]; hoje: string; escolhido: string; carregando: boolean;
  onEscolher: (dia: string) => void; onAbrir: (p: PrazoNoCalendario) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const largura = useLargura(caixa);
  // o quadradinho estreito (o celular, a tela pequena) mostra as bolinhas; o texto vai para o dia escolhido. A barra precisa
  // de uns 104 px para a hora e o código caberem inteiros
  const compacto = largura > 0 && largura / 7 < 104;
  const porDia = usePrazosPorDia(prazos);
  return (
    <div ref={caixa} className={`card overflow-hidden min-w-0 ${carregando ? 'opacity-70' : ''}`} id="calendario-do-painel-grade" data-compacto={compacto ? '1' : '0'}>
      <div className="grid grid-cols-7 bg-surface-2 border-b border-line" aria-hidden>
        {DIAS_DA_SEMANA.map((d, i) => (
          <div key={d} className={`px-2 py-1.5 text-[11.5px] font-semibold uppercase tracking-wide ${i >= 5 ? 'text-muted' : 'text-ink-2'} ${compacto ? 'text-center px-0' : ''}`}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {dias.map((dia, i) => (
          <DiaDaGrade key={dia} dia={dia} i={i} doMes={mesDoDia(dia) === mes} prazos={porDia.get(dia) ?? []} hoje={hoje} escolhido={escolhido === dia} compacto={compacto}
            onEscolher={onEscolher} onAbrir={onAbrir} />
        ))}
      </div>
    </div>
  );
}

function DiaDaGrade({ dia, i, doMes, prazos, hoje, escolhido, compacto, onEscolher, onAbrir }: {
  dia: string; i: number; doMes: boolean; prazos: PrazoNoCalendario[]; hoje: string; escolhido: boolean; compacto: boolean;
  onEscolher: (dia: string) => void; onAbrir: (p: PrazoNoCalendario) => void;
}) {
  const ehHoje = dia === hoje;
  const mostrar = compacto ? [] : prazos.slice(0, prazos.length > NO_DIA ? NO_DIA - 1 : NO_DIA);
  const resto = prazos.length - mostrar.length;
  const contagem = prazos.length ? `${prazos.length} ${prazos.length === 1 ? 'prazo' : 'prazos'}` : 'nenhum prazo';
  const rotulo = `${diaPorExtenso(dia)}${ehHoje ? ' (hoje)' : ''}: ${contagem}`;
  return (
    <div data-dia={dia} data-escolhido={escolhido ? '1' : undefined}
      className={`relative min-w-0 flex flex-col cursor-pointer ${i % 7 ? 'border-l border-line' : ''} ${i >= 7 ? 'border-t border-line' : ''} ${doMes ? 'bg-surface' : 'bg-surface-2'} ${compacto ? 'min-h-[58px]' : 'min-h-[112px]'} ${escolhido ? 'outline outline-2 -outline-offset-2 outline-accent z-[1]' : 'hover:bg-surface-2'}`}
      onClick={() => onEscolher(dia)}>
      <div className={`flex items-center px-1 pt-1 ${compacto ? 'justify-center' : ''}`}>
        <button type="button" onClick={(ev) => { ev.stopPropagation(); onEscolher(dia); }} aria-label={rotulo} title={rotulo} aria-pressed={escolhido} aria-current={ehHoje ? 'date' : undefined}
          className={`tnum text-[12.5px] font-semibold w-6 h-6 rounded-full grid place-items-center ${ehHoje ? 'bg-accent text-white' : doMes ? 'text-ink' : 'text-muted'}`}>
          {Number(dia.slice(8, 10))}
        </button>
      </div>
      {compacto ? (
        prazos.length > 0 && (
          <div className="flex flex-wrap justify-center gap-[3px] px-1 pb-1.5 pt-0.5" aria-hidden>
            {prazos.slice(0, 6).map((p) => <PontoDoPrazo key={p.chamadoId} p={p} />)}
            {prazos.length > 6 && <span className="text-[9.5px] leading-[6px] text-muted font-semibold">+</span>}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-[3px] px-1 pb-1.5 pt-0.5 min-w-0">
          {mostrar.map((p) => <BarraDoPrazoNoDia key={p.chamadoId} p={p} onAbrir={onAbrir} />)}
          {resto > 0 && (
            <button type="button" className="text-left text-[11.5px] font-semibold text-muted hover:text-ink px-1.5" onClick={(ev) => { ev.stopPropagation(); onEscolher(dia); }}
              title={`Ver os ${contagem} do dia`}>
              +{resto} {resto === 1 ? 'outro' : 'outros'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * O prazo no quadradinho do dia. Diferente da barra do Calendário (que divide o dia com os eventos e leva a ampulheta), aqui só
 * há prazos: a hora e o código vão sempre inteiros, e o título vem depois, até onde couber (inteiro na dica e no dia escolhido).
 */
function BarraDoPrazoNoDia({ p, onAbrir }: { p: PrazoNoCalendario; onAbrir: (p: PrazoNoCalendario) => void }) {
  return (
    <button type="button" onClick={(ev) => { ev.stopPropagation(); onAbrir(p); }} title={dicaDoPrazo(p)} data-prazo={p.codigo} data-situacao={p.situacao}
      className={`w-full min-w-0 overflow-hidden flex items-baseline gap-1 text-left rounded border border-dashed px-1.5 py-px text-[12px] leading-[17px] ${JEITO_DO_PRAZO[p.situacao]} hover:brightness-95`}>
      <span className="tnum font-semibold shrink-0">{p.hora}</span>
      <span className="font-mono font-semibold shrink-0">{p.codigo}</span>
      <span className="truncate min-w-0 font-medium">{p.titulo}</span>
    </button>
  );
}

/** "vence" ou "venceu", pelo dia (o de hoje ainda vence). */
const verbo = (dia: string, hoje: string, n: number) => (dia < hoje ? (n === 1 ? 'venceu' : 'venceram') : n === 1 ? 'vence' : 'vencem');

function DiaDosPrazos({ dia, prazos, hoje, op, filtrando, onAbrir }: {
  dia: string; prazos: readonly PrazoNoCalendario[]; hoje: string; op: CalendarioOpcoes; filtrando: boolean; onAbrir: (p: PrazoNoCalendario) => void;
}) {
  const doDia = prazos.filter((p) => p.dia === dia);
  return (
    <section className="card p-3 min-w-0 xl:sticky xl:top-4" id="calendario-do-painel-dia" aria-labelledby="calendario-do-painel-dia-titulo">
      <h2 id="calendario-do-painel-dia-titulo" className="font-display font-semibold text-[15px] leading-snug mb-2 min-w-0">
        <span className="first-letter:uppercase inline-block mr-1.5">{diaPorExtenso(dia)}</span>{dia === hoje && <Chip tone="accent" className="align-[2px]">Hoje</Chip>}
      </h2>
      {doDia.length > 0 ? (
        <>
          <p className="text-[12.5px] text-muted mb-1">{doDia.length} {doDia.length === 1 ? 'prazo' : 'prazos'} {verbo(dia, hoje, doDia.length)} neste dia</p>
          <ul className="flex flex-col gap-0.5 -mx-1">
            {doDia.map((p) => <li key={p.chamadoId}><LinhaDoPrazo p={p} op={op} onAbrir={onAbrir} /></li>)}
          </ul>
        </>
      ) : (
        <p className="text-[13px] text-muted rounded-lg border border-dashed border-line-strong px-3 py-4">
          Nenhum prazo {dia < hoje ? 'venceu' : 'vence'} neste dia{filtrando ? ' com esses filtros' : ''}.
        </p>
      )}
    </section>
  );
}

// =====================================================================
//  A LISTA (o mês, dia a dia)
// =====================================================================

function ListaDosPrazos({ mes, prazos, hoje, op, filtrando, onAbrir }: {
  mes: string; prazos: readonly PrazoNoCalendario[]; hoje: string; op: CalendarioOpcoes; filtrando: boolean; onAbrir: (p: PrazoNoCalendario) => void;
}) {
  const doMes = useMemo(() => prazos.filter((p) => mesDoDia(p.dia) === mes), [prazos, mes]);
  const porDia = usePrazosPorDia(doMes);
  const dias = [...porDia.keys()].sort();
  if (!dias.length) {
    return (
      <div className="card p-8 text-center" id="calendario-do-painel-lista">
        <div className="font-display font-semibold">Nenhum prazo em {textoDoMes(mes)}{filtrando ? ' com esses filtros' : ''}.</div>
        <p className="text-muted text-sm mt-1">Aqui aparecem os prazos de solução dos chamados em aberto deste painel, no dia em que vencem.</p>
      </div>
    );
  }
  return (
    <div className="card divide-y divide-line" id="calendario-do-painel-lista">
      {dias.map((dia) => (
        <section key={dia} className="px-3 py-2.5 grid grid-cols-1 sm:grid-cols-[200px_minmax(0,1fr)] gap-x-4 gap-y-1" aria-label={diaPorExtenso(dia)} data-dia={dia}>
          <h3 className={`font-display text-[13.5px] font-semibold pt-1.5 self-start flex flex-wrap items-center gap-x-2 gap-y-1 ${dia === hoje ? 'text-accent' : 'text-ink-2'}`}>
            <span className="first-letter:uppercase">{diaPorExtenso(dia)}</span>{dia === hoje && <Chip tone="accent">Hoje</Chip>}
          </h3>
          <ul className="flex flex-col gap-0.5 min-w-0 -mx-1">
            {porDia.get(dia)!.map((p) => <li key={p.chamadoId}><LinhaDoPrazo p={p} op={op} onAbrir={onAbrir} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
