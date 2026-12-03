/**
 * Painéis › Quadro (Patch 2.0, decisão 0047): o Kanban de um painel. Uma coluna por etapa, na
 * ordem do painel — N1, N2, N3 e DEV são colunas, a escolha do Luan. Arrastar o cartão para outra coluna
 * muda a etapa: subir de nível é escalonar e pede o motivo, faltando algo a janela diz o quê, e
 * fechar comemora (tudo isso mora no `useMover`, o mesmo da ficha). Quem está no celular ou usa o
 * teclado tem o botão "Mover" no pé do cartão.
 *
 * No painel de Vendas (2.1, o pedido do Luan: "quero poder trocar a ordem aqui, pra cima ou pra baixo da
 * mesma forma que mudo de fase arrastando"), as etapas abertas aceitam a ordem à mão: arrastar dentro da coluna
 * muda o lugar, e o arrasto para outra coluna cai onde a linha mostra. No "Mover", o Subir e o Descer.
 *
 * O painel e os filtros ficam no endereço (?painel=…&responsavel=eu), e o quadro relê a cada minuto:
 * o prazo anda com o relógio. O Fechado mostra só os 30 mais recentes; o resto fica na lista. Em cima,
 * uma linha só (o painel, a busca e o botão Filtros), para sobrar altura para os cartões; clicar no
 * cartão abre o chamado numa janela grande por cima do quadro.
 *
 * O quadro se abre pela tela inicial dos chamados (os painéis, como no Helena): em cima, o caminho de
 * volta, o painel aberto, Quadro | Lista (a lista mora dentro do painel), "Trocar" (os outros painéis)
 * e "Configurar" (quem cuida) — o alto da visualização do painel, em `painel.tsx`.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode, type RefObject } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowDown, ArrowLeft, ArrowRightLeft, ArrowUp, CircleCheck, Clock, Filter, Inbox, Moon, ThumbsDown, Trophy } from 'lucide-react';
import {
  DICA_TIPO_ETAPA, NOME_ESPERA, NOME_PRIORIDADE, PRIORIDADES, compararNoQuadro, mensalidadeQueConta, movimentoDeNivel, ordemAMao, reaisInteiros, rotuloDoNivel,
  type CartaoChamado, type ColunaQuadro, type EtapaPainel, type FichaChamado, type OpcoesAtendimento, type Painel, type QuadroAtendimento, type TipoEspera,
} from '@gestor/shared';
import { api } from '../../api/index.js';
import { Carregando, EscolherComBusca, Popover, Spinner, Vazio, mensagemErro, useToast } from '../../components/ui/index.js';
import { CabecalhoDoPainel, FILTROS_DO_PAINEL, enderecoDaLista, type FiltrosDoPainel } from './painel.js';
import { CabecalhoAtendimento, dataHoraCurta, haQuanto, useAbrirChamado, useLerAFichaAntes, useOpcoes, usePode } from './comum.js';
import { useMover } from './mover.js';
import { CartaoComRodape, cliqueAbreAFicha } from './quadro/cartao.js';
import {
  CAIXA_FILTRO, CampoBusca, FiltrosEscritos, SelectFiltro, nomeDoAssunto, nomeDoResponsavel, opcoesDeAssunto, opcoesDeResponsavel,
  useClientesParaFiltro, useFiltrosNoEndereco, type FiltroEscrito,
} from './quadro/filtros.js';

/** Os filtros do quadro — com os mesmos nomes da lista, para a troca de vista levar tudo junto. */
const FILTROS = FILTROS_DO_PAINEL;
type Filtros = FiltrosDoPainel;

const ESPERAS: Array<{ id: TipoEspera; nome: string }> = [{ id: 'cliente', nome: NOME_ESPERA.cliente }, { id: 'operadora', nome: NOME_ESPERA.operadora }];


export function Quadro() {
  const opcoes = useOpcoes();
  const { valor } = useFiltrosNoEndereco();
  const paineis = opcoes.data?.paineis ?? [];
  const pedido = valor('painel');
  // o painel do endereço (pelo id ou pela sigla)
  const painel = pedido ? paineis.find((p) => p.id === pedido) ?? paineis.find((p) => p.sigla === pedido.toUpperCase()) : undefined;
  const filtros = useMemo<Filtros>(() => Object.fromEntries(FILTROS.map((k) => [k, valor(k)]).filter(([, v]) => v)), [valor]);

  // sem o painel no endereço (um link antigo, a aba Quadro de antes): a escolha é na tela inicial
  if (!pedido) return <Navigate to="/atendimento" replace />;

  return (
    <div>
      <CabecalhoAtendimento painelId={painel?.id} />
      {opcoes.isLoading ? <Carregando /> : opcoes.isError ? <ErroComTentar erro={opcoes.error} tentar={() => void opcoes.refetch()} /> : !painel ? (
        <Vazio titulo="Painel não encontrado" texto="Ele pode ter saído, ou ser de acesso escolhido sem você na lista."
          acao={<Link to="/atendimento" className="btn-secondary"><ArrowLeft size={15} /> Ver os painéis</Link>} />
      ) : (
        // trocar de painel começa um quadro novo: nada do arrasto do outro painel fica para trás
        <QuadroDoPainel key={painel.id} painel={painel} opcoes={opcoes.data!} filtros={filtros} />
      )}
    </div>
  );
}

function ErroComTentar({ erro, tentar }: { erro: unknown; tentar: () => void }) {
  return (
    <div className="card p-4 text-sm" role="alert">
      <p className="text-bad">{mensagemErro(erro)}</p>
      <button type="button" className="btn-secondary btn-sm mt-2" onClick={tentar}>Tentar de novo</button>
    </div>
  );
}

/**
 * O chamado mudou (a ficha nova chegou do servidor): ele vai para a coluna nova na hora, sem esperar
 * o quadro inteiro reler — senão, entre a resposta e a releitura, o cartão "voltava" um instante
 * para a coluna de onde saiu. A releitura que vem logo depois acerta a ordem e os filtros.
 */
function comCartaoNovo(q: QuadroAtendimento, f: FichaChamado, painel: Painel): QuadroAtendimento {
  const fica = f.painelId === q.painelId;
  // o valor da coluna acompanha o cartão que entra e o que sai (a releitura acerta o resto)
  // a mensalidade que conta (2.4.12: menos o desconto sem prazo), a mesma da soma do servidor
  const valorDe = (c: CartaoChamado | undefined) => mensalidadeQueConta(c?.valor, c?.condicoes) ?? 0;
  return {
    ...q,
    colunas: q.colunas.map((col): ColunaQuadro => {
      const antes = col.chamados.find((x) => x.id === f.id);
      const sem = col.chamados.filter((x) => x.id !== f.id);
      const estava = !!antes;
      if (fica && col.etapa.id === f.etapaId) {
        // onde a ordem é à mão (2.1; desde o 2.1.3, também no painel de Gestão sem prazo), o que já está na coluna
        // fica no lugar (inclusive o que a tela já pôs onde ele caiu, antes da resposta)
        if (estava && ordemAMao(painel, col.etapa)) {
          return { ...col, chamados: col.chamados.map((x) => (x.id === f.id ? f : x)), valor: col.valor - valorDe(antes) + valorDe(f) };
        }
        // no Resolvido e no Fechado, o mais recente primeiro; nas outras, a ordem do quadro do painel (o mais urgente, ou
        // a ordem da equipe, com o que chegou no alto)
        const chamados = col.etapa.tipo === 'resolvido' || col.etapa.tipo === 'fechado' ? [f, ...sem] : [...sem, f].sort(compararNoQuadro(painel));
        return { ...col, chamados, total: col.total + (estava ? 0 : 1), valor: col.valor - valorDe(antes) + valorDe(f) };
      }
      return estava ? { ...col, chamados: sem, total: Math.max(0, col.total - 1), valor: col.valor - valorDe(antes) } : col;
    }),
  };
}

/**
 * A ficha lida é o mesmo cartão que o quadro já mostra (2.1.2)? Toda mudança no chamado mexe no `atualizadoEm` ou na
 * última atividade; o que escapar daqui, a releitura do quadro depois de mudar (o `useDepoisDeMudar`) acerta.
 */
function mesmoCartao(x: CartaoChamado, f: FichaChamado): boolean {
  return x.atualizadoEm === f.atualizadoEm && x.ultimaAtividadeEm === f.ultimaAtividadeEm && x.etapaId === f.etapaId && x.painelId === f.painelId;
}

/**
 * O cartão arrastado já onde caiu, antes da resposta do servidor (2.1): na coluna `etapaId`, no lugar `indice`
 * (contado sem ele). Se o servidor não aceitar, o quadro relê e ele volta.
 */
function comCartaoNoLugar(q: QuadroAtendimento, c: CartaoChamado, etapaId: string, indice: number): QuadroAtendimento {
  const valorDe = (x: CartaoChamado | undefined) => mensalidadeQueConta(x?.valor, x?.condicoes) ?? 0;
  return {
    ...q,
    colunas: q.colunas.map((col): ColunaQuadro => {
      const antes = col.chamados.find((x) => x.id === c.id);
      const sem = col.chamados.filter((x) => x.id !== c.id);
      if (col.etapa.id === etapaId) {
        const chamados = [...sem.slice(0, indice), { ...c, etapaId }, ...sem.slice(indice)];
        return { ...col, chamados, total: col.total + (antes ? 0 : 1), valor: col.valor - valorDe(antes) + valorDe(c) };
      }
      return antes ? { ...col, chamados: sem, total: Math.max(0, col.total - 1), valor: col.valor - valorDe(antes) } : col;
    }),
  };
}

/** Onde o cartão cai na coluna: quantos cartões (sem o arrastado) ficam acima do ponteiro. */
function lugarNaColuna(coluna: HTMLElement, y: number, arrastado: string): number {
  let n = 0;
  for (const li of coluna.querySelectorAll<HTMLElement>('li[data-cartao]')) {
    if (li.dataset.cartao === arrastado) continue;
    const r = li.getBoundingClientRect();
    if (y > r.top + r.height / 2) n += 1;
  }
  return n;
}

function QuadroDoPainel({ painel, opcoes, filtros }: { painel: Painel; opcoes: OpcoesAtendimento; filtros: Filtros }) {
  const pode = usePode();
  // o painel de Vendas (2.0.1): a negociação tem valor, e não prioridade, prazo e assunto
  const vendas = painel.tipo === 'vendas';
  const qc = useQueryClient();
  const { valor, mudar } = useFiltrosNoEndereco();
  const chave = useMemo(() => ['atendimento', 'quadro', painel.id, filtros], [painel.id, filtros]);
  const quadro = useQuery({
    queryKey: chave,
    queryFn: () => api.atendimento.quadro({ painel: painel.id, ...filtros }),
    // o prazo muda com o relógio: o quadro relê sozinho a cada minuto
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
  const { mover, janelas, ocupado } = useMover();

  // Toda ficha que muda (o mover devolve a ficha inteira, inclusive depois da janela de escalonar)
  // já põe o cartão no lugar novo.
  useEffect(() => qc.getQueryCache().subscribe((ev) => {
    if (ev.type !== 'updated' || ev.action.type !== 'success') return;
    const k = ev.query.queryKey;
    if (k[0] !== 'atendimento' || k[1] !== 'chamado') return;
    const f = ev.query.state.data as FichaChamado | undefined;
    if (!f || typeof f !== 'object' || !('etapaId' in f)) return;
    // só o que já está no quadro: um chamado de fora dos filtros não entra por aqui. E só o que mudou (2.1.2): abrir
    // a ficha também lê o chamado, e trocar o cartão por ele mesmo redesenhava o quadro inteiro a cada abertura
    qc.setQueryData<QuadroAtendimento>(chave, (q) => {
      const x = q?.colunas.flatMap((c) => c.chamados).find((y) => y.id === f.id);
      if (!q || !x || mesmoCartao(x, f)) return q;
      return comCartaoNovo(q, f, painel);
    });
  }), [qc, chave, painel]);

  // ---------- arrastar (HTML5): o cartão vai, a coluna recebe ----------
  const arrastado = useRef<CartaoChamado | null>(null);
  const [arrastando, setArrastando] = useState<{ id: string; etapaId: string } | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  // onde a ordem é à mão (2.1): o lugar onde o cartão vai cair na coluna (a linha), contado sem ele
  const [lugar, setLugar] = useState<{ etapaId: string; indice: number } | null>(null);
  const toast = useToast();
  const comecar = (c: CartaoChamado, e: DragEvent<HTMLDivElement>) => {
    arrastado.current = c;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', c.codigo);
    // a imagem que acompanha o ponteiro é o cartão inteiro (o arrasto pode ter começado no título, que é um link)
    const r = e.currentTarget.getBoundingClientRect();
    try { e.dataTransfer.setDragImage(e.currentTarget, e.clientX - r.left, e.clientY - r.top); } catch { /* fica a imagem padrão */ }
    // esmaecer já agora sairia na própria imagem do arrasto (o navegador "fotografa" depois deste evento)
    requestAnimationFrame(() => setArrastando({ id: c.id, etapaId: c.etapaId }));
  };
  const terminar = () => { arrastado.current = null; setArrastando(null); setSobre(null); setLugar(null); };
  const passar = (etapa: EtapaPainel, e: DragEvent<HTMLElement>) => {
    const c = arrastado.current;
    if (!c) return;
    const aMao = ordemAMao(painel, etapa);
    // a coluna de onde ele saiu só recebe onde a ordem é à mão (é mudar o lugar); o que não é um cartão daqui, nenhuma
    if (c.etapaId === etapa.id && !aMao) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (sobre !== etapa.id) setSobre(etapa.id);
    if (aMao) {
      const indice = lugarNaColuna(e.currentTarget, e.clientY, c.id);
      setLugar((l) => (l && l.etapaId === etapa.id && l.indice === indice ? l : { etapaId: etapa.id, indice }));
    }
  };
  const sair = (etapa: EtapaPainel, e: DragEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setSobre((s) => (s === etapa.id ? null : s));
    setLugar((l) => (l?.etapaId === etapa.id ? null : l));
  };
  const soltar = (etapa: EtapaPainel, e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    const c = arrastado.current;
    const indice = c ? lugarNaColuna(e.currentTarget, e.clientY, c.id) : 0;
    terminar();
    if (!c) return;
    const col = colunas?.find((x) => x.etapa.id === etapa.id);
    if (!ordemAMao(painel, etapa) || !col) {
      if (c.etapaId !== etapa.id) void mover(c, etapa.id);
      return;
    }
    if (c.etapaId === etapa.id) void reordenar(c, col, indice);
    else void moverParaOLugar(c, col, indice);
  };
  /** Dentro da coluna (2.1): o cartão vai para o lugar `indice` (contado sem ele) — a tela já mostra, o servidor guarda. */
  const reordenar = async (c: CartaoChamado, col: ColunaQuadro, indice: number) => {
    const atual = col.chamados.findIndex((x) => x.id === c.id);
    if (atual < 0 || indice === atual) return; // caiu no mesmo lugar
    const sem = col.chamados.filter((x) => x.id !== c.id);
    const depoisDe = indice > 0 ? sem[indice - 1]?.id ?? null : null;
    qc.setQueryData<QuadroAtendimento>(chave, (q) => (q ? comCartaoNoLugar(q, c, col.etapa.id, indice) : q));
    try {
      await api.atendimento.posicionar(c.id, { depoisDe });
    } catch (erro) {
      toast.push('erro', mensagemErro(erro));
    } finally {
      void qc.invalidateQueries({ queryKey: ['atendimento', 'quadro'] });
    }
  };
  /** Para outra coluna, já no lugar onde caiu (2.1); se não for (falta algo, o erro), o quadro relê e ele volta. */
  const moverParaOLugar = async (c: CartaoChamado, col: ColunaQuadro, indice: number) => {
    const sem = col.chamados.filter((x) => x.id !== c.id);
    const depoisDe = indice > 0 ? sem[indice - 1]?.id ?? null : null;
    qc.setQueryData<QuadroAtendimento>(chave, (q) => (q ? comCartaoNoLugar(q, c, col.etapa.id, indice) : q));
    const f = await mover(c, col.etapa.id, { depoisDe });
    if (!f) void qc.invalidateQueries({ queryKey: chave });
  };
  /** O Subir e o Descer do menu: depois, o foco volta para o "Mover" do cartão (no lugar novo). */
  const reordenarPeloMenu = async (c: CartaoChamado, col: ColunaQuadro, indice: number) => {
    await reordenar(c, col, indice);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`li[data-cartao="${c.id}"] button[aria-expanded]`)?.focus();
    }));
  };
  /** Pelo menu (o teclado, o celular): depois de mover, o foco continua no cartão, já na coluna nova. */
  const moverPeloMenu = async (c: CartaoChamado, etapaId: string) => {
    const f = await mover(c, etapaId);
    if (!f) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`li[data-cartao="${f.id}"] button[aria-expanded]`)?.focus();
    }));
  };

  // ---------- os filtros ----------
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const pessoas = useMemo(() => opcoes.pessoas.filter((p) => p.ativo), [opcoes.pessoas]);
  const clientes = useClientesParaFiltro();
  const assuntos = useMemo(() => opcoesDeAssunto(opcoes, painel.id), [opcoes, painel.id]);
  const ligados = FILTROS.filter((k) => k !== 'q' && valor(k)).length;
  const escritos: FiltroEscrito[] = [];
  const tirar = (k: string) => () => mudar({ [k]: null });
  if (valor('q')) escritos.push({ chave: 'q', nome: 'Procurando', valor: `“${valor('q')}”`, tirar: tirar('q') });
  if (valor('responsavel')) escritos.push({ chave: 'responsavel', nome: 'Responsável', valor: nomeDoResponsavel(valor('responsavel'), opcoes.pessoas), tirar: tirar('responsavel') });
  if (valor('prioridade') && !vendas) escritos.push({ chave: 'prioridade', nome: 'Prioridade', valor: NOME_PRIORIDADE[valor('prioridade') as keyof typeof NOME_PRIORIDADE] ?? valor('prioridade'), tirar: tirar('prioridade') });
  if (valor('espera')) escritos.push({ chave: 'espera', nome: 'Espera', valor: NOME_ESPERA[valor('espera') as TipoEspera] ?? valor('espera'), tirar: tirar('espera') });
  if (valor('cliente')) escritos.push({ chave: 'cliente', nome: 'Cliente', valor: clientes.find((c) => c.id === valor('cliente'))?.nome ?? '…', tirar: tirar('cliente') });
  if (valor('assunto')) escritos.push({ chave: 'assunto', nome: 'Assunto', valor: nomeDoAssunto(valor('assunto'), opcoes), tirar: tirar('assunto') });

  // o prazo em horas úteis para fora do horário; o de horas corridas, não
  const todasUteis = PRIORIDADES.every((p) => opcoes.prazos.prazos[p]?.conta !== 'corridas');
  const colunas = quadro.data?.painelId === painel.id ? quadro.data.colunas : undefined;
  const nenhum = !!colunas && colunas.every((c) => c.total === 0);
  const etapas = useMemo(() => colunas?.map((c) => c.etapa) ?? painel.etapas, [colunas, painel.etapas]);
  const podeMover = pode.trabalhar && opcoes.pode.trabalhar;
  const quadroRef = useRef<HTMLDivElement>(null);
  const alturaDasColunas = useAlturaQueSobra(quadroRef, [!!colunas, escritos.length, !!quadro.data?.foraDoHorario, nenhum, filtrosAbertos]);

  return (
    <>
      {/* numa linha só (o pedido do Luan: o alto tomava o espaço dos cartões): o painel aberto, o aviso de
          fora do horário, a busca e o botão dos filtros — as caixas dos filtros só aparecem quando pedidas,
          e o que está filtrado fica escrito logo embaixo, com o X */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-2.5">
        <CabecalhoDoPainel paineis={opcoes.paineis} atual={painel} vista="quadro" outraVista={enderecoDaLista(painel.id, filtros)} className="min-w-0" />
        {quadro.data?.foraDoHorario && painel.ajustes.contaPrazo && (
          <span className="chip bg-surface-2 text-ink-2 font-medium" id="quadro-fora-do-horario"
            title={`Fora do horário de atendimento: ${todasUteis ? 'os prazos estão parados' : 'os prazos em horas úteis estão parados'}.`}>
            <Moon size={12} className="text-muted" aria-hidden /> {todasUteis ? 'Prazos parados' : 'Prazos úteis parados'}
          </span>
        )}
        <div className="flex items-center gap-2 w-full md:w-auto md:flex-1 md:min-w-[220px] md:max-w-[420px] md:ml-auto">
          <CampoBusca className="flex-1" id="quadro-busca" valor={valor('q')} onChange={(v) => mudar({ q: v })}
            placeholder={vendas ? 'Código, título, empresa…' : 'Código, título, cliente…'}
            titulo={vendas ? 'Acha pelo código, título, empresa, contato, telefone e pelo que foi escrito (sem acento)' : 'Acha pelo código, título, cliente, contato, telefone e pelo que foi escrito (sem acento)'} />
          <button type="button" className={`btn-secondary ${filtrosAbertos ? 'border-accent text-accent-ink bg-accent-soft' : ''}`} aria-expanded={filtrosAbertos} aria-controls="quadro-filtros"
            id="quadro-botao-filtros" onClick={() => setFiltrosAbertos((v) => !v)}
            title={filtrosAbertos ? 'Esconder as caixas dos filtros' : vendas ? 'Filtrar por responsável, espera e cliente' : 'Filtrar por responsável, prioridade, espera, cliente e assunto'}>
            <Filter size={15} /> Filtros{ligados > 0 && <span className="text-accent tnum">({ligados})</span>}
          </button>
        </div>
      </div>
      <div id="quadro-filtros" className={`${filtrosAbertos ? 'flex' : 'hidden'} flex-wrap items-center gap-2 mb-2.5`}>
        <EscolherComBusca className={CAIXA_FILTRO} rotulo="Responsável" valor={valor('responsavel')} vazio="Todos os responsáveis" opcoes={opcoesDeResponsavel(pessoas)} procurar="Procurar pessoa…" onChange={(v) => mudar({ responsavel: v })} />
        {!vendas && <SelectFiltro rotulo="Prioridade" valor={valor('prioridade')} vazio="Todas as prioridades" opcoes={PRIORIDADES.map((p) => ({ id: p, nome: NOME_PRIORIDADE[p] }))} onChange={(v) => mudar({ prioridade: v })} />}
        <SelectFiltro rotulo="Espera" valor={valor('espera')} vazio="Esperando ou não" opcoes={ESPERAS} onChange={(v) => mudar({ espera: v })} />
        <EscolherComBusca className={CAIXA_FILTRO} rotulo="Cliente" valor={valor('cliente')} vazio="Todos os clientes" opcoes={clientes} procurar="Procurar cliente…" onChange={(v) => mudar({ cliente: v })} />
        {(assuntos.length > 0 || valor('assunto')) && (
          <EscolherComBusca className={CAIXA_FILTRO} largura="w-[380px]" rotulo="Assunto" valor={valor('assunto')} vazio="Todos os assuntos" opcoes={assuntos} procurar="Procurar assunto…" onChange={(v) => mudar({ assunto: v })} />
        )}
      </div>
      <FiltrosEscritos itens={escritos} onLimpar={() => mudar(Object.fromEntries(FILTROS.map((k) => [k, null])))} />
      {nenhum && escritos.length > 0 && <p className="text-[13px] text-muted mb-2">{vendas ? 'Nenhuma negociação neste painel com esses filtros.' : 'Nenhum chamado neste painel com esses filtros.'}</p>}

      {!colunas ? (quadro.isError ? <ErroComTentar erro={quadro.error} tentar={() => void quadro.refetch()} /> : <Carregando />) : (
        // as colunas rolam para o lado dentro do quadro (a página não); no celular, uma por vez, com encaixe.
        // No computador o quadro vai até o pé da janela (o pedido do Luan, 2.0.3: "essa barra de rolagem tem q
        // ficar bem abaixo"): a barra de rolar para o lado fica no pé da tela, e não logo abaixo do cartão mais
        // baixo — com poucos cartões ela ficava no meio da tela.
        <div
          ref={quadroRef} id="quadro-colunas" className="overflow-x-auto -mx-4 sm:mx-0 pb-3 snap-x snap-mandatory scroll-pl-4 sm:snap-none sm:scroll-pl-0 sm:h-[var(--altura-quadro,auto)]"
          style={alturaDasColunas ? ({ '--altura-quadro': `${alturaDasColunas}px` } as CSSProperties) : undefined}
        >
          {/* colunas lado a lado: as que não cabem, rolando para o lado (no 2.0 eram finas, para caber mais na tela;
              no 2.1.3 ficaram um pouco mais largas, para o cartão respirar) */}
          <div className="flex items-start sm:items-stretch sm:h-full gap-2 w-max sm:w-auto px-4 sm:px-0">
            {colunas.map((col) => {
              const aMao = podeMover && ordemAMao(painel, col.etapa);
              const daqui = !!arrastando && arrastando.etapaId === col.etapa.id;
              // a linha de onde o cartão vai cair (onde a ordem é à mão); no mesmo lugar de onde saiu, nenhuma
              const linha = lugar?.etapaId === col.etapa.id && !(daqui && col.chamados.findIndex((x) => x.id === arrastando!.id) === lugar.indice) ? lugar.indice : null;
              return (
                <Coluna
                  key={col.etapa.id} col={col} painel={painel} filtros={filtros}
                  // a coluna de onde o cartão saiu não é destino (onde a ordem é à mão, ela só mostra a linha): só as outras ficam tracejadas
                  arrastando={!!arrastando && !daqui} sobre={sobre === col.etapa.id && !daqui}
                  linha={linha} arrastado={arrastando?.id ?? null}
                  onPassar={(e) => passar(col.etapa, e)} onSair={(e) => sair(col.etapa, e)} onSoltar={(e) => soltar(col.etapa, e)}
                  cartao={(c) => {
                    const i = col.chamados.findIndex((x) => x.id === c.id);
                    return (
                      <CartaoNoQuadro
                        key={c.id} c={c} painel={painel} etapas={etapas} podeMover={podeMover}
                        ocupado={ocupado === c.id} esmaecido={arrastando?.id === c.id}
                        onComecar={comecar} onTerminar={terminar} onMover={(etapaId) => void moverPeloMenu(c, etapaId)}
                        // o Subir e o Descer do "Mover" (o celular e o teclado não arrastam)
                        naColuna={aMao && col.chamados.length > 1 ? {
                          subir: i > 0 ? () => void reordenarPeloMenu(c, col, i - 1) : null,
                          descer: i < col.chamados.length - 1 ? () => void reordenarPeloMenu(c, col, i + 1) : null,
                        } : undefined}
                      />
                    );
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
      {janelas}
    </>
  );
}

/**
 * Quanto sobra da janela abaixo do topo do quadro: no computador, o quadro fica desta altura (até o pé da
 * janela) e cada coluna rola por dentro — assim o quadro inteiro cabe na tela e a barra de rolar para o lado
 * fica no pé da tela, sem descer a página.
 */
function useAlturaQueSobra(ref: RefObject<HTMLElement>, mudancas: unknown[]): number | null {
  const [altura, setAltura] = useState<number | null>(null);
  useLayoutEffect(() => {
    const medir = () => {
      const el = ref.current;
      if (!el) return;
      const topo = el.getBoundingClientRect().top + window.scrollY;
      // a folga do pé da página (o espaço embaixo do conteúdo, que a moldura põe): sem ela, a página inteira rolaria uns pixels
      const moldura = el.closest('main');
      const folga = moldura ? parseFloat(getComputedStyle(moldura).paddingBottom) || 0 : 16;
      setAltura(Math.max(320, Math.floor(window.innerHeight - topo - folga - 1)));
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, mudancas); // eslint-disable-line react-hooks/exhaustive-deps
  return altura;
}

/** O ícone do que a etapa significa: a entrada, o resolvido, o fechado (o andamento não precisa); na venda, o Ganho e o Perdido. */
function IconeDaEtapa({ tipo, resultado }: { tipo: EtapaPainel['tipo']; resultado?: EtapaPainel['resultado'] }) {
  if (resultado === 'ganho') return <Trophy size={14} className="text-ok shrink-0" aria-hidden />;
  if (resultado === 'perdido') return <ThumbsDown size={14} className="text-bad shrink-0" aria-hidden />;
  if (tipo === 'entrada') return <Inbox size={14} className="text-muted shrink-0" aria-hidden />;
  if (tipo === 'resolvido') return <CircleCheck size={14} className="text-ok shrink-0" aria-hidden />;
  if (tipo === 'fechado') return <Archive size={14} className="text-muted shrink-0" aria-hidden />;
  return null;
}

function Coluna({ col, painel, filtros, arrastando, sobre, linha, arrastado, onPassar, onSair, onSoltar, cartao }: {
  col: ColunaQuadro; painel: Painel; filtros: Filtros; arrastando: boolean; sobre: boolean;
  /** onde a ordem é à mão (2.1): antes de qual cartão (contado sem o arrastado) vai a linha de onde ele cai */
  linha: number | null; arrastado: string | null;
  onPassar: (e: DragEvent<HTMLElement>) => void; onSair: (e: DragEvent<HTMLElement>) => void; onSoltar: (e: DragEvent<HTMLElement>) => void;
  cartao: (c: CartaoChamado) => ReactNode;
}) {
  const { etapa, chamados, total, escondidos } = col;
  const vendas = painel.tipo === 'vendas';
  const nome = (n: number) => (vendas ? (n === 1 ? 'negociação' : 'negociações') : n === 1 ? 'chamado' : 'chamados');
  const nivel = etapa.nivel ? rotuloDoNivel(etapa.nivel) : null;
  // a etapa que já se chama "N2" (ou "DEV") não precisa do chip do lado: o nome vira o próprio chip
  const soNivel = !!nivel && etapa.nome.trim().toUpperCase() === nivel;
  const chipNivel = 'chip bg-surface border border-line-strong text-ink font-mono';
  const idTitulo = `etapa-${etapa.id}`;
  return (
    <section
      aria-labelledby={idTitulo} data-etapa={etapa.id}
      onDragOver={onPassar} onDragLeave={onSair} onDrop={onSoltar}
      // todas da mesma largura (o pedido do Luan, 23/10: "as colunas aqui estão com a largura desigual"): sem o
      // min-w-0, a coluna com um texto comprido numa linha só (o título cortado com "…", o nome da etapa)
      // alargava até o máximo e as outras ficavam no mínimo. A largura subiu no 2.1.3 (o Luan, 27/10: "to achando
      // muito estreito os cards, deixe um pouco mais largo"): com 236 px, o título do cartão quebrava cedo e era
      // cortado com "…" na segunda linha; com 272 px, cabem umas cinco letras a mais por linha. No 2.4, uma largura só, fixa, em
      // todos os painéis (o Luan, 03/11: "eu quero q todos sejam mais largos, deixe como padrão isso em todos os paineis de agora
      // e os que forem ser criados no futuro"): antes, a coluna ia de 272 a 340 px conforme sobrava tela, e o painel com muitas
      // etapas (o Comercial) ficava sempre no mínimo, mais fino que os outros
      className={`snap-start shrink-0 w-[85vw] sm:w-[320px] sm:flex-none sm:min-w-0 sm:min-h-0 rounded-lg border p-1.5 flex flex-col gap-1.5 transition-colors ${
        sobre ? 'border-accent bg-accent-soft' : arrastando ? 'border-dashed border-line-strong bg-surface-2' : 'border-line bg-surface-2'}`}
    >
      <header className="flex items-center gap-1.5 px-1 pt-0.5 min-w-0" title={vendas ? undefined : DICA_TIPO_ETAPA[etapa.tipo]}>
        <IconeDaEtapa tipo={etapa.tipo} resultado={etapa.resultado} />
        {soNivel ? <h2 id={idTitulo} className={chipNivel} title={`Nível ${nivel}`}>{nivel}</h2> : (
          <>
            {/* o nome comprido quebra em duas linhas (a coluna não alarga mais por ele) */}
            <h2 id={idTitulo} className="font-display font-semibold text-[13.5px] leading-tight min-w-0 line-clamp-2 break-words" title={etapa.nome}>{etapa.nome}</h2>
            {nivel && <span className={chipNivel} title={`Nível ${nivel}`}>{nivel}</span>}
          </>
        )}
        <span className="ml-auto tnum text-[12px] font-semibold text-muted" title={`${total} ${nome(total)}`}>{total}</span>
      </header>
      {/* na venda, a soma das mensalidades da coluna (o que está em cada etapa do funil, o ganho e o perdido) e, do lado, o
          lucro (2.4.11): a soma da sobra por mês da simulação principal de cada negociação */}
      {vendas && (
        <div className="px-1 -mt-1 text-[12.5px] tnum font-semibold text-ink-2 flex flex-wrap items-baseline gap-x-1.5">
          <span data-valor-da-coluna title={`A soma das mensalidades das ${total} ${nome(total)} desta etapa (a ativação não soma; com o desconto sem prazo, a mensalidade com o desconto)`}>
            {reaisInteiros(col.valor)}<span className="font-normal text-muted">/mês</span>
          </span>
          {col.lucro && total > 0 && <LucroDaColuna lucro={col.lucro} total={total} />}
        </div>
      )}
      <ul className="flex flex-col gap-1.5 sm:flex-1 sm:min-h-0 sm:overflow-y-auto sm:-mr-1 sm:pr-1" aria-label={`Chamados em ${etapa.nome}`}>
        {(() => {
          // a linha de onde o cartão vai cair: antes do cartão número `linha` (sem contar o arrastado), ou no fim
          let n = 0;
          const itens: ReactNode[] = [];
          for (const c of chamados) {
            if (c.id !== arrastado) { if (n === linha) itens.push(<LinhaDoLugar key="linha" noAlto={n === 0} />); n += 1; }
            itens.push(cartao(c));
          }
          if (linha != null && linha >= n) itens.push(<LinhaDoLugar key="linha" noAlto={n === 0} />);
          return itens;
        })()}
        {!chamados.length && linha == null && <li className="rounded-lg border border-dashed border-line-strong text-muted text-[12.5px] text-center py-5">{vendas ? 'Nenhuma negociação' : 'Nenhum chamado'}</li>}
      </ul>
      {escondidos > 0 && (
        <Link to={enderecoDaLista(painel.id, filtros, etapa.id)} className="link text-[12.5px] px-1 pb-0.5">
          e mais {escondidos} {vendas ? (escondidos === 1 ? 'antiga' : 'antigas') : escondidos === 1 ? 'fechado' : 'fechados'} — ver na lista
        </Link>
      )}
    </section>
  );
}

/**
 * A linha de onde o cartão arrastado vai cair (a ordem à mão, 2.1): sem altura, no meio do vão entre dois
 * cartões, para a coluna não pular. No alto da coluna, ela desce um pouco (o vão de cima fica fora da rolagem).
 */
function LinhaDoLugar({ noAlto }: { noAlto: boolean }) {
  return (
    <li aria-hidden className="relative h-0 -my-[3px]" data-linha-do-lugar>
      <span className={`absolute z-10 inset-x-0.5 h-[3px] rounded-full bg-accent shadow-[0_0_0_2px_var(--surface-2)] ${noAlto ? 'top-[3px]' : '-top-[1.5px]'}`} />
    </li>
  );
}

function CartaoNoQuadro({ c, painel, etapas, podeMover, ocupado, esmaecido, onComecar, onTerminar, onMover, naColuna }: {
  c: CartaoChamado; painel: Painel; etapas: EtapaPainel[]; podeMover: boolean; ocupado: boolean; esmaecido: boolean;
  onComecar: (c: CartaoChamado, e: DragEvent<HTMLDivElement>) => void; onTerminar: () => void; onMover: (etapaId: string) => void;
  naColuna?: LugarNaColuna;
}) {
  const abrirChamado = useAbrirChamado();
  // o mouse parado em cima já lê a ficha (2.1.2): no clique, ela abre pronta
  const lerAntes = useLerAFichaAntes();
  const arrastavel = podeMover && !ocupado;
  return (
    <li data-cartao={c.id} data-codigo={c.codigo} {...lerAntes(c.codigo)}>
      <CartaoComRodape
        c={c} cor={painel.cor} arrastavel={arrastavel} draggable={arrastavel}
        onDragStart={(e) => onComecar(c, e)} onDragEnd={onTerminar}
        // clicar no cartão (fora dos links e do pé) abre a ficha, como no título: na janela grande, com o quadro embaixo
        onClick={(e) => { if (cliqueAbreAFicha(e)) abrirChamado(c.codigo); }}
        aria-busy={ocupado || undefined}
        className={`cursor-pointer transition-opacity ${ocupado ? 'opacity-50 pointer-events-none' : esmaecido ? 'opacity-40' : ''}`}
        rodape={(
          <>
            {ocupado ? <span className="inline-flex items-center gap-1.5 text-[12px] text-muted"><Spinner className="!w-3.5 !h-3.5" /> Movendo…</span>
              : podeMover ? <MenuMover c={c} etapas={etapas} onMover={onMover} naColuna={naColuna} /> : null}
            <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-muted whitespace-nowrap" title={`Última atividade: ${dataHoraCurta(c.ultimaAtividadeEm)}`}>
              <Clock size={11} aria-hidden /> {haQuanto(c.ultimaAtividadeEm)}
            </span>
          </>
        )}
      />
    </li>
  );
}

/** O Subir e o Descer do cartão na coluna (a ordem à mão, 2.1): nulo onde não dá (o primeiro não sobe). */
type LugarNaColuna = { subir: (() => void) | null; descer: (() => void) | null };

/**
 * O "Mover" do pé do cartão: a lista das etapas (para o celular, o teclado e quem prefere clicar). Onde a ordem é
 * à mão (2.1), em cima, o Subir e o Descer na coluna.
 */
function MenuMover({ c, etapas, onMover, naColuna }: { c: CartaoChamado; etapas: EtapaPainel[]; onMover: (etapaId: string) => void; naColuna?: LugarNaColuna }) {
  // o Popover não fecha por fora: depois de escolher, a chave nova o remonta fechado
  const [vez, setVez] = useState(0);
  const atual = etapas.find((e) => e.id === c.etapaId);
  const fazer = (f: (() => void) | null) => () => { if (!f) return; setVez((v) => v + 1); f(); };
  return (
    <Popover
      key={vez} largura="w-[250px]" alinhar="esquerda" titulo={naColuna ? `Mover ${c.codigo}: subir, descer ou outra etapa` : `Mover ${c.codigo} para outra etapa`}
      classe="btn-ghost btn-sm px-2 py-1 -ml-1.5 text-[12.5px] text-ink-2"
      botao={() => <><ArrowRightLeft size={13} aria-hidden /> Mover</>}
    >
      {naColuna && (
        <div className="flex items-center gap-1 mb-2 pb-2 border-b border-line" role="group" aria-label={`O lugar de ${c.codigo} nesta etapa`} data-lugar-na-coluna>
          <span className="text-[12.5px] text-muted mr-auto">Nesta etapa:</span>
          <button type="button" className="btn-ghost btn-sm px-2" disabled={!naColuna.subir} onClick={fazer(naColuna.subir)} data-subir><ArrowUp size={13} aria-hidden /> Subir</button>
          <button type="button" className="btn-ghost btn-sm px-2" disabled={!naColuna.descer} onClick={fazer(naColuna.descer)} data-descer><ArrowDown size={13} aria-hidden /> Descer</button>
        </div>
      )}
      <p className="text-[12.5px] text-muted mb-1">Mover <span className="font-mono text-ink-2">{c.codigo}</span> para:</p>
      <ul className="flex flex-col">
        {etapas.map((e) => {
          const aqui = e.id === c.etapaId;
          const sentido = movimentoDeNivel(atual, e);
          return (
            <li key={e.id}>
              <button
                type="button" disabled={aqui} onClick={() => { setVez((v) => v + 1); onMover(e.id); }}
                className="w-full text-left rounded-md px-2 py-1.5 text-[13.5px] flex items-center gap-2 hover:bg-surface-2 disabled:hover:bg-transparent disabled:cursor-default"
              >
                <span className={`flex-1 min-w-0 truncate ${aqui ? 'text-muted' : 'text-ink'}`}>{e.nome}</span>
                {aqui ? <span className="text-[11.5px] text-muted">está aqui</span>
                  : e.resultado === 'ganho' ? <span className="text-[11.5px] text-ok inline-flex items-center gap-1"><Trophy size={11} aria-hidden /> ganhou</span>
                    : e.resultado === 'perdido' ? <span className="text-[11.5px] text-bad inline-flex items-center gap-1" title="Pede o motivo da perda"><ThumbsDown size={11} aria-hidden /> perdeu</span>
                      : sentido === 'sobe' ? <span className="text-[11.5px] text-signal" title="Subir de nível pede o motivo">escalonar</span>
                        : sentido === 'desce' ? <span className="text-[11.5px] text-muted" title="Descer de nível pede o motivo">voltar de nível</span>
                          : e.tipo === 'fechado' ? <span className="text-[11.5px] text-ok">fecha</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </Popover>
  );
}

/**
 * O lucro da coluna do quadro de Vendas (2.4.11, o Luan: "não só o valor dos contratos mas tbm o valor do meu lucro, vc tem que
 * pegar o valor das simulações nesse caso e somar, e colocar do lado do valor dos contratos"): a sobra por mês da simulação
 * principal de cada negociação da etapa, somada. A negociação sem simulação não entra (o "passar o mouse" diz quantas).
 */
function LucroDaColuna({ lucro, total }: { lucro: { valor: number; comSimulacao: number }; total: number }) {
  const faltam = total - lucro.comSimulacao;
  const das = lucro.comSimulacao === total ? (total === 1 ? 'da negociação' : `das ${total} negociações`) : `de ${lucro.comSimulacao} das ${total} negociações`;
  const titulo = lucro.comSimulacao
    ? `O lucro por mês: a sobra da simulação principal ${das} desta etapa${faltam ? ` (${faltam === 1 ? '1 não tem simulação' : `${faltam} não têm simulação`}: fica de fora)` : ''}`
    : `Lucro: nenhuma negociação desta etapa tem simulação (o lucro vem da simulação principal de cada uma)`;
  return (
    <span className={`inline-flex items-baseline gap-1 ${!lucro.comSimulacao ? 'text-muted font-normal' : lucro.valor < 0 ? 'text-bad' : 'text-ok'}`} title={titulo} data-lucro-da-coluna>
      <span className="font-normal text-muted" aria-hidden>·</span> lucro {lucro.comSimulacao ? reaisInteiros(Math.round(lucro.valor)) : '—'}
      {lucro.comSimulacao > 0 && faltam > 0 && <span className="font-normal text-muted text-[11.5px]">({lucro.comSimulacao} de {total})</span>}
    </span>
  );
}
