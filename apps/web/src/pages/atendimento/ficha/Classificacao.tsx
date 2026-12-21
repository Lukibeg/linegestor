/**
 * A classificação do chamado, na coluna do lado: o assunto (o caminho inteiro, só os ativos do
 * painel), o tipo (as opções do painel), a gravidade (com a dica de cada uma), o alcance e a
 * prioridade — com a sugerida ao lado; escolher outra grava na hora (desde o 2.2, sem pedir o motivo).
 * Depois, os produtos e as operadoras (os do cliente primeiro, e os outros do catálogo), os campos do
 * painel e as etiquetas, inteiras. ("O que foi afetado" saiu na prévia: "não precisa desse campo", o
 * Luan.) O que o painel desligou na aba Campos não aparece; os campos que ele criou entram aqui (o
 * texto longo fica junto do relato).
 *
 * E o cartão do responsável e dos observadores, só para quem lê (quem mexe tem os dois juntos na barra de cima, desde o 2.2).
 *
 * Desde o 2.4.6 (o Luan: "essa parte de classificação pode ficar apenas no menu de cima e a prioridade dentro, então vai deixar
 * de ser etiquetas e vai ser classificação"), quem mexe no chamado tem a PRIORIDADE e as ETIQUETAS no botão Classificação da
 * barra de cima (`PrioridadeDaClassificacao`, no `Acoes.tsx`); o cartão daqui fica com o resto (o assunto, o tipo, a gravidade,
 * o alcance, os produtos, as operadoras e os campos do painel) e se chama Detalhes — no painel que não usa nenhum deles, ele
 * some. Quem só lê (sem a barra) continua vendo tudo aqui, no cartão Classificação, como o responsável.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode, Fragment } from 'react';
import { Check, Tags, UserRound } from 'lucide-react';
import {
  ALCANCES, campoAparece, caminhoDoAssunto, campoLigado, ehCaixinhas, chaveDoCampo, DICA_GRAVIDADE, DICA_PRIORIDADE, emOrdemDeArvore, etiquetasDoPainel, etiquetasUnicas, GRAVIDADES,
  MAX_LETRAS_DO_CAMPO, mesmoValorDoCampo, NOME_ALCANCE, NOME_GRAVIDADE, NOME_PRIORIDADE, paraBusca, PRIORIDADES, textoDoValor,
  type Alcance, type CampoDoSistema, type CorEtiqueta, type CampoPersonalizado, type ChamadoAlterarEntrada, type Gravidade, type Prioridade, type ValorDoCampo,
} from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Campo, Chip, EscolherComBusca, Modal, Spinner } from '../../../components/ui/index.js';
import { Avatar, assuntosEmPastas, useIncluirOpcao, usePode } from '../comum.js';
import { SeletorDeEtiquetas } from '../SeletorDeEtiquetas.js';
import { BolinhaDoQueFalta, ErroPerto, MarcaFalta, Secao, useAberta, useAcao, usePosicaoFlutuante } from './base.js';
import { BotaoAnexar, ListaDeAnexos, useAnexosDe } from './AnexosDoCampo.js';
import { Caixinhas } from './Caixinhas.js';
import { ChecklistDoCard } from './ChecklistDoCard.js';
import { RespostaDoPortal } from './RespostaDoPortal.js';

/** Um campo da classificação: o rótulo (com a marca do que falta e a rodinha), o controle e o erro. */
function Linha({ id, campo, rotulo, ocupado, erro, children, extra }: { id: string; campo: string; rotulo: string; ocupado?: boolean; erro?: string | null; children: ReactNode; extra?: ReactNode }) {
  const { faltando } = useAberta();
  return (
    <div id={id} className={`rounded-md scroll-mt-24 transition-shadow ${faltando.has(campo) ? 'border-l-[3px] border-signal pl-2' : ''}`}>
      <div className="flex flex-wrap items-center gap-1.5 mb-1">
        <BolinhaDoQueFalta campo={campo} />
        <span className="label mb-0">{rotulo}</span>
        <MarcaFalta campo={campo} />
        {ocupado && <Spinner className="!w-3.5 !h-3.5" />}
        {extra && <span className="ml-auto">{extra}</span>}
      </div>
      {children}
      <ErroPerto erro={erro} />
    </div>
  );
}

/** Os campos do painel que moram no cartão (os de uma parte ficam no meio da ficha; o texto longo, junto do relato). */
function camposDoCartao(f: ReturnType<typeof useAberta>['f'], opcoes: ReturnType<typeof useAberta>['opcoes']) {
  const produtos = f.produtos.map((p) => p.id);
  return opcoes.campos.filter((c) => c.painelId === f.painelId && !c.parte && campoAparece(c, produtos) && c.tipo !== 'texto_longo');
}

/**
 * A prioridade, com a sugerida (pela gravidade e pelo alcance) e o "Usar a sugerida" — trocar grava na hora. Mora no botão
 * Classificação da barra (quem mexe, 2.4.6) e no cartão de quem só lê.
 */
export function PrioridadeDaClassificacao() {
  const { f, painel, pode } = useAberta();
  const prio = useAcao();
  const sugerida = f.prioridadeSugerida;
  const usa = (c: CampoDoSistema) => !painel || campoLigado(painel.ajustes, c);
  const escolherPrioridade = (p: Prioridade | null) => {
    if (p === f.prioridade) return;
    // trocar a sugerida grava na hora (2.2, o Luan: "quando formos trocar a prioridade, n precisar justificar")
    void prio.rodar(() => api.atendimento.alterar(f.id, { prioridade: p }));
  };
  return (
    <Linha id="campo-prioridade" campo="prioridade" rotulo="Prioridade" ocupado={prio.ocupado} erro={prio.erro}
      extra={pode && sugerida && f.prioridade !== sugerida && (
        <button type="button" className="btn-ghost btn-sm -my-1 text-[12px]" onClick={() => escolherPrioridade(sugerida)}>Usar a sugerida</button>
      )}>
      {pode ? (
        <select className="input" value={f.prioridade ?? ''} onChange={(e) => escolherPrioridade((e.target.value || null) as Prioridade | null)} aria-label="Prioridade" id="classificacao-prioridade">
          <option value="">—</option>
          {PRIORIDADES.map((p) => <option key={p} value={p} title={DICA_PRIORIDADE[p]}>{NOME_PRIORIDADE[p]}{p === sugerida ? ' (sugerida)' : ''}</option>)}
        </select>
      ) : <p className="text-[14px]">{f.prioridade ? NOME_PRIORIDADE[f.prioridade] : <span className="text-muted">—</span>}</p>}
      {f.prioridade && <p className="text-[12px] text-muted mt-1">{NOME_PRIORIDADE[f.prioridade]}: {DICA_PRIORIDADE[f.prioridade].toLocaleLowerCase('pt-BR')}.</p>}
      {usa('gravidade') && (
        <p className="text-[12px] text-muted mt-0.5">
          {sugerida
            ? <>Sugerida: <b className="text-ink-2">{NOME_PRIORIDADE[sugerida]}</b>, {usa('alcance') ? 'pela gravidade e pelo alcance' : 'pela gravidade'}.</>
            : usa('alcance') ? 'Escolha a gravidade e o alcance para o Gestor sugerir a prioridade.' : 'Escolha a gravidade para o Gestor sugerir a prioridade.'}
        </p>
      )}
      {f.motivoPrioridade && f.prioridade !== sugerida && (
        <p className="text-[12.5px] mt-1 rounded-md bg-surface-2 px-2 py-1"><span className="text-muted">Trocada à mão:</span> {f.motivoPrioridade}</p>
      )}
    </Linha>
  );
}

export function Classificacao() {
  const { f, opcoes, painel, pode } = useAberta();
  const assunto = useAcao();
  const tipo = useAcao();
  const grav = useAcao();
  const alc = useAcao();

  const mudar = (a: ReturnType<typeof useAcao>, d: ChamadoAlterarEntrada) => void a.rodar(() => api.atendimento.alterar(f.id, d));

  const assuntos = useMemo(() => {
    const doPainel = opcoes.assuntos.filter((a) => a.painelId === f.painelId && (a.ativo || a.id === f.assunto?.id));
    // em pastas (2.2): o assunto com outros dentro é o título do grupo, e escolhe-se o de dentro
    return assuntosEmPastas(doPainel, opcoes.assuntos);
  }, [opcoes.assuntos, f.painelId, f.assunto?.id]);
  const descricaoDoAssunto = f.assunto ? opcoes.assuntos.find((a) => a.id === f.assunto!.id)?.descricao : null;
  const tipos = painel?.ajustes.tipos ?? [];
  /** o painel usa este campo do sistema? (desligado na aba Campos, ele some daqui) */
  const usa = (c: CampoDoSistema) => !painel || campoLigado(painel.ajustes, c);

  const vendas = painel?.tipo === 'vendas';
  // quem mexe tem a prioridade e as etiquetas no botão Classificação da barra (2.4.6): aqui fica o resto, se o painel usa algum
  const noMenu = pode;
  // (os produtos da negociação com a mensalidade por produto ficam no Valor: não contam aqui, senão o cartão nasce vazio)
  const produtosAqui = usa('produtos') && !(vendas && Object.keys(f.valoresDosProdutos).length > 0);
  const outros = usa('assunto') || usa('tipo') || usa('gravidade') || usa('alcance') || produtosAqui || usa('operadoras') || camposDoCartao(f, opcoes).length > 0;
  if (noMenu && !outros) return null;
  return (
    <Secao titulo={vendas || noMenu ? 'Detalhes' : 'Classificação'} icone={<Tags size={16} />}>
      <div className="flex flex-col gap-3.5">
        {usa('assunto') && <Linha id="campo-assunto" campo="assunto" rotulo="Assunto" ocupado={assunto.ocupado} erro={assunto.erro}>
          {pode ? (
            <EscolherComBusca valor={f.assunto?.id ?? ''} opcoes={assuntos} onChange={(id) => mudar(assunto, { assuntoId: id || null })} vazio="Sem assunto"
              placeholder="Escolha o assunto…" procurar="Procurar assunto (ex.: rota, ramal)…" className="input w-full" largura="w-[420px]" rotulo="Assunto" />
          ) : <p className="text-[14px]">{f.assunto?.caminho ?? <span className="text-muted">—</span>}</p>}
          {/* o caminho longo não cabe na caixa: o fim dele (o mais específico) aparece aqui embaixo */}
          {pode && f.assunto && f.assunto.caminho.length > 32 && <p className="text-[12px] text-ink-2 mt-1 break-words">{f.assunto.caminho}</p>}
          {f.assunto && !f.assunto.ativo && <p className="text-[12px] text-signal mt-1">Este assunto foi desativado nos Ajustes.</p>}
          {descricaoDoAssunto && <p className="text-[12px] text-muted mt-1">{descricaoDoAssunto}</p>}
          {!assuntos.length && pode && <p className="text-[12px] text-muted mt-1">O painel {painel?.nome} ainda não tem assuntos (Painéis › Ajustes › Campos).</p>}
        </Linha>}

        {usa('tipo') && <Linha id="campo-tipo" campo="tipo" rotulo="Tipo" ocupado={tipo.ocupado} erro={tipo.erro}>
          {pode ? (
            <select className="input" value={f.tipo ?? ''} onChange={(e) => mudar(tipo, { tipo: e.target.value || null })} aria-label="Tipo">
              <option value="">—</option>
              {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
              {f.tipo && !tipos.includes(f.tipo) && <option value={f.tipo}>{f.tipo} (fora do painel)</option>}
            </select>
          ) : <p className="text-[14px]">{f.tipo ?? <span className="text-muted">—</span>}</p>}
        </Linha>}

        {/* a gravidade (e o alcance, no painel que o usa) sugere a prioridade (logo embaixo) */}
        {usa('gravidade') && <Linha id="campo-gravidade" campo="gravidade" rotulo="Gravidade" ocupado={grav.ocupado} erro={grav.erro}>
          {pode ? (
            <select className="input" value={f.gravidade ?? ''} onChange={(e) => mudar(grav, { gravidade: (e.target.value || null) as Gravidade | null })} aria-label="Gravidade">
              <option value="">—</option>
              {GRAVIDADES.map((g) => <option key={g} value={g} title={DICA_GRAVIDADE[g]}>{NOME_GRAVIDADE[g]}</option>)}
            </select>
          ) : <p className="text-[14px]">{f.gravidade ? NOME_GRAVIDADE[f.gravidade] : <span className="text-muted">—</span>}</p>}
          {f.gravidade && <p className="text-[12px] text-muted mt-1">{DICA_GRAVIDADE[f.gravidade]}</p>}
        </Linha>}

        {usa('alcance') && <Linha id="campo-alcance" campo="alcance" rotulo="Alcance" ocupado={alc.ocupado} erro={alc.erro}>
          {pode ? (
            <select className="input" value={f.alcance ?? ''} onChange={(e) => mudar(alc, { alcance: (e.target.value || null) as Alcance | null })} aria-label="Alcance">
              <option value="">—</option>
              {ALCANCES.map((a) => <option key={a} value={a}>{NOME_ALCANCE[a]}</option>)}
            </select>
          ) : <p className="text-[14px]">{f.alcance ? NOME_ALCANCE[f.alcance] : <span className="text-muted">—</span>}</p>}
        </Linha>}

        {/* a negociação não tem prioridade (nem prazo); quem mexe tem a prioridade e as etiquetas no botão Classificação (2.4.6) */}
        {!noMenu && !vendas && usa('prioridade') && <PrioridadeDaClassificacao />}

        <ProdutosEOperadoras />
        <CamposDoPainel />
        {!noMenu && <Etiquetas />}
      </div>
    </Secao>
  );
}

// =====================================================================
//  ESCOLHER VÁRIOS (produtos, operadoras)
// =====================================================================

type Grupo = { titulo: string; itens: Array<{ id: string; nome: string; cor?: string }> };

/** Um painel com caixinhas, em grupos ("Do cliente", "Outros do catálogo"); Salvar manda tudo de uma vez. */
function EscolherVarios({ titulo, grupos, escolhidos, onSalvar, ocupado }: { titulo: string; grupos: Grupo[]; escolhidos: string[]; onSalvar: (ids: string[]) => Promise<boolean>; ocupado: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState('');
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const pos = usePosicaoFlutuante(aberto, botao, painel, 'direita');
  const total = grupos.reduce((s, g) => s + g.itens.length, 0);
  const abrir = () => { setMarcados(new Set(escolhidos)); setBusca(''); setAberto(true); };
  const fechar = (devolver = true) => { setAberto(false); if (devolver) botao.current?.focus(); };
  const alternar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const salvar = async () => { if (await onSalvar([...marcados])) fechar(); };
  // clicar fora fecha (sem cobrir a tela: a página continua rolando)
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  // o foco vai para a busca (ou a primeira caixinha) quando o painel já está à vista
  useEffect(() => { if (aberto && pos) painel.current?.querySelector<HTMLElement>('input')?.focus(); }, [aberto, !!pos]);
  const b = paraBusca(busca);
  return (
    <div className="relative" ref={caixa}>
      <button ref={botao} type="button" className="btn-ghost btn-sm -my-1 text-[12.5px]" aria-expanded={aberto} aria-haspopup="dialog" onClick={() => (aberto ? fechar(false) : abrir())}>Mudar</button>
      {aberto && (
        <div ref={painel} role="dialog" aria-label={titulo} className="fixed z-40 card p-2.5 shadow-lg flex flex-col"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } }}
          style={{ left: pos?.left ?? -9999, top: pos?.top, bottom: pos?.bottom, maxHeight: Math.min(pos?.maxHeight ?? 420, 460), maxWidth: 'calc(100vw - 16px)', visibility: pos ? 'visible' : 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,.18)' }}>
          <div className="w-[300px] max-w-full flex flex-col min-h-0">
            <div className="eyebrow mb-1.5">{titulo}</div>
            {total > 8 && <input className="input py-1.5 text-[13px] mb-1.5" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar…" aria-label="Procurar" />}
            <div className="overflow-y-auto min-h-0 flex-1">
              {grupos.map((g) => {
                const itens = g.itens.filter((i) => !b || paraBusca(i.nome).includes(b));
                if (!itens.length) return null;
                return (
                  <div key={g.titulo} className="mb-1.5">
                    <div className="text-[11.5px] font-semibold text-muted px-1 py-0.5">{g.titulo}</div>
                    {itens.map((i) => (
                      <label key={i.id} className="flex items-center gap-2 px-1 py-1 rounded hover:bg-surface-2 cursor-pointer text-[13.5px]">
                        <input type="checkbox" checked={marcados.has(i.id)} onChange={() => alternar(i.id)} />
                        {i.cor && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: i.cor }} aria-hidden />}
                        <span className="min-w-0 truncate">{i.nome}</span>
                      </label>
                    ))}
                  </div>
                );
              })}
              {!total && <p className="text-[13px] text-muted px-1">Nada no catálogo.</p>}
            </div>
            <div className="flex justify-end gap-2 pt-2 mt-1 border-t border-line">
              <button type="button" className="btn-secondary btn-sm" onClick={() => fechar()}>Cancelar</button>
              <button type="button" className="btn-primary btn-sm" disabled={ocupado} onClick={() => void salvar()}>{ocupado ? <Spinner className="text-white" /> : <><Check size={14} /> Salvar</>}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ProdutosEOperadoras() {
  const { f, opcoes, cadastro, pode, painel } = useAberta();
  const usa = (c: CampoDoSistema) => !painel || campoLigado(painel.ajustes, c);
  const prod = useAcao();
  const oper = useAcao();
  const doCliente = new Set(cadastro?.produtos.map((p) => p.id) ?? []);
  const operDoCliente = new Set(cadastro?.operadoras.map((o) => o.id) ?? []);
  const gruposProdutos: Grupo[] = [
    ...(cadastro?.produtos.length ? [{ titulo: `Do cliente (${f.cliente?.nome ?? ''})`, itens: cadastro.produtos.map((p) => ({ id: p.id, nome: p.nome, cor: p.cor })) }] : []),
    { titulo: cadastro?.produtos.length ? 'Outros do catálogo' : 'Do catálogo', itens: opcoes.produtos.filter((p) => !doCliente.has(p.id)).map((p) => ({ id: p.id, nome: p.nome, cor: p.cor })) },
  ];
  const gruposOperadoras: Grupo[] = [
    ...(cadastro?.operadoras.length ? [{ titulo: `Dos circuitos do cliente`, itens: cadastro.operadoras }] : []),
    { titulo: cadastro?.operadoras.length ? 'Outras do catálogo' : 'Do catálogo', itens: opcoes.operadoras.filter((o) => !operDoCliente.has(o.id)) },
  ];
  const salvar = (a: ReturnType<typeof useAcao>, d: ChamadoAlterarEntrada) => a.rodar(() => api.atendimento.alterar(f.id, d)).then((r) => r.ok);
  return (
    <>
      {/* na negociação com a mensalidade por produto, os produtos ficam no Valor (cada um com a sua mensalidade) */}
      {usa('produtos') && !(painel?.tipo === 'vendas' && Object.keys(f.valoresDosProdutos).length > 0) && <Linha id="campo-produtos" campo="produto" rotulo="Produtos" ocupado={prod.ocupado} erro={prod.erro}
        extra={pode && <EscolherVarios titulo="Produtos do chamado" grupos={gruposProdutos} escolhidos={f.produtos.map((p) => p.id)} ocupado={prod.ocupado} onSalvar={(ids) => salvar(prod, { produtos: ids })} />}>
        {f.produtos.length ? (
          <div className="flex flex-wrap gap-1">{f.produtos.map((p) => <Chip key={p.id} color={p.cor}>{p.nome}</Chip>)}</div>
        ) : <p className="text-[13px] text-muted">Nenhum.</p>}
      </Linha>}
      {usa('operadoras') && <Linha id="campo-operadoras" campo="operadora" rotulo="Operadoras" ocupado={oper.ocupado} erro={oper.erro}
        extra={pode && <EscolherVarios titulo="Operadoras do chamado" grupos={gruposOperadoras} escolhidos={f.operadoras.map((o) => o.id)} ocupado={oper.ocupado} onSalvar={(ids) => salvar(oper, { operadoras: ids })} />}>
        {f.operadoras.length ? (
          <div className="flex flex-wrap gap-1">{f.operadoras.map((o) => <Chip key={o.id} tone="neutral">{o.nome}</Chip>)}</div>
        ) : <p className="text-[13px] text-muted">Nenhuma.</p>}
      </Linha>}
    </>
  );
}

// =====================================================================
//  OS CAMPOS DO PAINEL (os que a equipe cria em Ajustes › Campos)
// =====================================================================

/**
 * Cada tipo com o seu controle: a lista, o sim/não e a data gravam ao escolher; o texto curto e o
 * número, ao sair da caixa (ou com Enter; o Esc desfaz). O texto longo fica junto do relato (Textos).
 */
function CamposDoPainel() {
  const { f, opcoes } = useAberta();
  // os de uma parte (2.3) ficam no meio da ficha (as partes); o de um produto, só no chamado que tem o produto
  const campos = camposDoCartao(f, opcoes);
  // 2.6.3: a resposta do cliente pelo portal aparece embaixo do campo, onde quer que ele fique
  return <>{campos.map((c) => (ehCaixinhas(c.tipo) ? <Caixinhas key={c.id} c={c} /> : c.tipo === 'checklist' ? <ChecklistDoCard key={c.id} c={c} /> : <Fragment key={c.id}><CampoNaFicha c={c} /><RespostaDoPortal c={c} /></Fragment>))}</>;
}

/** Um campo do painel na ficha (na classificação, ou numa parte da implantação). */
export function CampoNaFicha({ c }: { c: CampoPersonalizado }) {
  const { f, pode } = useAberta();
  const acao = useAcao();
  const incluirOpcao = useIncluirOpcao();
  const valor: ValorDoCampo | null = f.campos[c.id] ?? null;
  const anexos = useAnexosDe(c.id);
  const gravar = async (v: ValorDoCampo | null) => {
    if (mesmoValorDoCampo(valor, v)) return true;
    return (await acao.rodar(() => api.atendimento.alterar(f.id, { campos: { [c.id]: v } }))).ok;
  };
  const opcao = (id: string) => c.opcoes.find((o) => o.id === id);
  let controle: ReactNode;
  let extra: ReactNode = null;
  // o documento (2.4): o que vale é o arquivo anexado — embaixo, as miniaturas; sem nenhum, o aviso
  if (c.tipo === 'documento') controle = anexos.length ? null : <p className="text-[13px] text-muted italic">Nenhum arquivo ainda.</p>;
  else if (!pode) controle = <p className="text-[14px] break-words">{textoDoValor(c, valor) || <span className="text-muted">—</span>}</p>;
  else if (c.tipo === 'lista' && c.incluirNaHora) {
    // a lista em que se inclui na hora (a Indicação, 2.0.3): a caixa de escolher, com o "Incluir" no fim
    const atual = typeof valor === 'string' ? valor : '';
    const fora = atual && !opcao(atual)?.ativa ? opcao(atual) : undefined;
    controle = (
      <EscolherComBusca valor={atual} onChange={(v) => void gravar(v || null)} vazio="—" placeholder="Escolha ou inclua…" procurar="Procurar ou incluir…"
        className="input w-full" id={`ficha-campo-${c.id}`} rotulo={c.nome} criar={{ rotulo: 'Incluir', fazer: (nome) => incluirOpcao(c.id, nome) }}
        opcoes={[...c.opcoes.filter((o) => o.ativa).map((o) => ({ id: o.id, nome: o.nome })), ...(fora ? [{ id: fora.id, nome: `${fora.nome} (desativada)` }] : [])]} />
    );
  } else if (c.tipo === 'lista') {
    const atual = typeof valor === 'string' ? valor : '';
    const fora = atual && !opcao(atual)?.ativa ? opcao(atual) : undefined;
    controle = (
      <select className="input" value={atual} onChange={(e) => void gravar(e.target.value || null)} aria-label={c.nome}>
        <option value="">—</option>
        {c.opcoes.filter((o) => o.ativa).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        {fora && <option value={fora.id}>{fora.nome} (desativada)</option>}
      </select>
    );
  } else if (c.tipo === 'sim_nao') {
    controle = (
      <select className="input" value={valor === true ? 'sim' : valor === false ? 'nao' : ''} aria-label={c.nome}
        onChange={(e) => void gravar(e.target.value === 'sim' ? true : e.target.value === 'nao' ? false : null)}>
        <option value="">—</option><option value="sim">Sim</option><option value="nao">Não</option>
      </select>
    );
  } else if (c.tipo === 'data') {
    controle = <input type="date" className="input" value={typeof valor === 'string' ? valor : ''} aria-label={c.nome} onChange={(e) => void gravar(e.target.value || null)} />;
  } else if (c.tipo === 'lista_varios') {
    const marcados = Array.isArray(valor) ? valor : [];
    const itens = c.opcoes.filter((o) => o.ativa || marcados.includes(o.id)).map((o) => ({ id: o.id, nome: o.ativa ? o.nome : `${o.nome} (desativada)` }));
    extra = <EscolherVarios titulo={c.nome} grupos={[{ titulo: 'As opções', itens }]} escolhidos={marcados} ocupado={acao.ocupado} onSalvar={(ids) => gravar(ids.length ? ids : null)} />;
    controle = marcados.length
      ? <div className="flex flex-wrap gap-1">{marcados.map((id) => <Chip key={id} tone="neutral">{opcao(id)?.nome ?? '(opção que saiu)'}</Chip>)}</div>
      : <p className="text-[13px] text-muted">Nenhuma.</p>;
  } else {
    // o texto curto e o número: a caixa guarda o que está sendo escrito (a chave reinicia quando o valor gravado muda)
    const inicial = valor === null ? '' : c.tipo === 'numero' && typeof valor === 'number' ? String(valor).replace('.', ',') : String(valor);
    controle = <CaixaDoCampo key={inicial} inicial={inicial} numero={c.tipo === 'numero'} rotulo={c.nome} onGravar={(t) => void gravar(t.trim() ? t : null)} />;
  }
  // o Anexar de cada campo (2.3): o clipe no fim da linha, as miniaturas embaixo
  return (
    <Linha id={`campo-c-${c.id}`} campo={chaveDoCampo(c.id)} rotulo={c.nome} ocupado={acao.ocupado} erro={acao.erro}
      extra={pode ? <span className="flex items-center gap-1">{extra}{c.tipo === 'documento'
        ? <BotaoAnexar campoId={c.id} rotulo={`Anexar em ${c.nome}`} />
        : <BotaoAnexar campoId={c.id} rotulo={`Anexar em ${c.nome}`} soIcone />}</span> : null}>
      {controle}
      {c.dica && <p className="text-[12px] text-muted mt-1">{c.dica}</p>}
      <ListaDeAnexos anexos={anexos} pequeno />
    </Linha>
  );
}

function CaixaDoCampo({ inicial, numero, rotulo, onGravar }: { inicial: string; numero: boolean; rotulo: string; onGravar: (t: string) => void }) {
  const [t, setT] = useState(inicial);
  const enviar = () => { if (t.trim() !== inicial.trim()) onGravar(t); };
  return (
    <input className="input" value={t} aria-label={rotulo} maxLength={MAX_LETRAS_DO_CAMPO.texto} inputMode={numero ? 'decimal' : undefined}
      placeholder={numero ? 'Ex.: 12,5' : undefined} onChange={(e) => setT(e.target.value)} onBlur={enviar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); enviar(); }
        // o Esc desfaz o que foi escrito (e não fecha a janela do chamado)
        else if (e.key === 'Escape' && t !== inicial) { e.preventDefault(); setT(inicial); }
      }} />
  );
}

// =====================================================================
//  AS ETIQUETAS (inteiras: nada de nome cortado)
// =====================================================================

function Etiquetas() {
  const { f, opcoes, pode } = useAberta();
  const podeCuidar = usePode().cuidar;
  const acao = useAcao();
  // cada clique na lista grava (e a lista fica aberta para marcar outra); a nova nasce com a cor escolhida
  const mudar = (etiquetas: string[], cores?: Record<string, CorEtiqueta>) =>
    void acao.rodar(() => api.atendimento.alterar(f.id, { etiquetas, ...(cores ? { coresDasEtiquetas: cores } : {}) }));
  return (
    <Linha id="campo-etiquetas" campo="etiquetas" rotulo="Etiquetas" ocupado={acao.ocupado} erro={acao.erro}>
      <SeletorDeEtiquetas id="ficha-etiquetas" painelId={f.painelId} valor={f.etiquetas} catalogo={etiquetasDoPainel(opcoes.etiquetas, f.painelId)} podeMudar={pode} podeEditar={pode && podeCuidar} ocupado={acao.ocupado}
        onMudar={(v) => mudar(v)} onCriar={(nome, cor) => mudar(etiquetasUnicas([...f.etiquetas, nome]), { [nome]: cor })} />
    </Linha>
  );
}

// =====================================================================
//  O RESPONSÁVEL E QUEM ACOMPANHA
// =====================================================================

export function Responsavel() {
  const { f, pode, eu, painel } = useAberta();
  // a negociação (o painel de Vendas): quem cuida dela é o vendedor; não há fila de etapa para atender
  const vendas = painel?.tipo === 'vendas';
  // quem mexe no chamado tem o Responsável e os Observadores juntos, na barra de cima (2.2: "colocar responsável como botão" e
  // "coloque observadores juntos com responsável"); quem só lê (sem a barra) vê aqui quem está com ele e quem observa
  if (pode) return null;
  return (
    <Secao titulo="Responsável" icone={<UserRound size={16} />}>
      <Linha id="campo-responsavel" campo="responsavel" rotulo={vendas ? 'Quem cuida da negociação' : 'Quem está com o chamado'}>
        {f.responsavel ? (
          <p className="flex items-center gap-2 text-[14px]"><Avatar nome={f.responsavel.nome} /> {f.responsavel.nome}</p>
        ) : <p className="text-[13px] text-muted italic">{vendas ? 'Sem vendedor' : 'Sem dono (na fila da etapa)'}</p>}
      </Linha>
      <div className="mt-3.5">
        <Linha id="campo-observadores" campo="observadores" rotulo="Observadores">
          {f.observadores.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {f.observadores.map((o) => (
                <li key={o.id} className="chip bg-surface-2 text-ink-2 font-medium">
                  <Avatar nome={o.nome} tamanho={16} /> {o.nome}{eu?.id === o.id ? ' (você)' : ''}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[12px] text-muted mt-1">{f.observadores.length ? 'Recebem' : 'Ninguém. Os observadores recebem'} os avisos de tudo o que acontece {vendas ? 'na negociação' : 'no chamado'} (anotação, etapa, responsável, espera) e {vendas ? 'a veem' : 'o veem'} no Meu dia.</p>
        </Linha>
      </div>
    </Secao>
  );
}
