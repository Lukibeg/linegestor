/**
 * As Propostas do Comercial (Patch 2.6, decisão 0072) — o quadro. O pedido do Luan (11/12): "uma base de como se fosse um
 * Kanban do status da proposta… ou ela fica lá em stand-by… como se fosse arquivos, propostas geradas, ou eu vou ter a
 * opção de já relacionar ela com um card da aba de comercial". Três colunas: Rascunhos, Geradas e No Comercial. A coluna
 * sai do que a proposta tem; arrastar para No Comercial abre a janela de ligar, e de lá para Geradas desliga (o PDF fica
 * no card). No celular, o menu de cada cartão faz o mesmo. Desde o 2.6.1, a feita fora (anexada) aparece com o selo, e o
 * Anexar feita fora fica ao lado da Nova proposta.
 */
import { useMemo, useState, type DragEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, FileUp, MoreHorizontal, Plus, Search } from 'lucide-react';
import { COLUNAS_DAS_PROPOSTAS, NOME_DA_COLUNA_DA_PROPOSTA, paraBusca, type ColunaDaProposta, type PropostaNaLista } from '@gestor/shared';
import { api, IS_DEMO } from '../../../api/index.js';
import { Pagina } from '../../../components/layout/AppShell.js';
import { Carregando, Confirmar, Popover, Vazio, useToast } from '../../../components/ui/index.js';
import { soltarNaColuna } from './logica.js';
import { JanelaDeLigar } from './Ligar.js';
import { JanelaDeAnexar } from './FeitaFora.js';
import { CHAVE_DAS_PROPOSTAS, ChipDaNegociacaoDaProposta, ChipsDosProdutos, SeloFeitaFora, SemOComercialNasPropostas, erroDasPropostas, quandoDaProposta, usePermissoesDasPropostas } from './comum.js';

const COR_DA_COLUNA: Record<ColunaDaProposta, string> = { rascunho: 'bg-muted', gerada: 'bg-accent', comercial: 'bg-ok' };

export function PropostasQuadro() {
  const pode = usePermissoesDasPropostas();
  const lista = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'lista'], queryFn: () => api.propostas.listar(), enabled: pode.ver });
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  const [busca, setBusca] = useState('');
  const [ligando, setLigando] = useState<PropostaNaLista | null>(null);
  const [desligando, setDesligando] = useState<PropostaNaLista | null>(null);
  const [arrastando, setArrastando] = useState<PropostaNaLista | null>(null);
  const [sobre, setSobre] = useState<ColunaDaProposta | null>(null);
  const [anexando, setAnexando] = useState(false);
  const desligar = useMutation({
    mutationFn: (p: PropostaNaLista) => api.propostas.desligar(p.id),
    onSuccess: (p) => { void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] }); toast.push('ok', `A ${p.numero} saiu da negociação (e da parte Propostas do card).`); setDesligando(null); },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });

  const porColuna = useMemo(() => {
    const q = paraBusca(busca);
    const todos = (lista.data ?? []).filter((p) => !q || paraBusca(`${p.numero} ${p.cliente} ${p.negociacao?.codigo ?? ''} ${p.negociacao?.empresa ?? ''} ${p.produtos.join(' ')}`).includes(q));
    return Object.fromEntries(COLUNAS_DAS_PROPOSTAS.map((c) => [c, todos.filter((p) => p.coluna === c)])) as Record<ColunaDaProposta, PropostaNaLista[]>;
  }, [lista.data, busca]);

  if (!pode.ver) return <SemOComercialNasPropostas />;

  function pedir(p: PropostaNaLista, para: ColunaDaProposta) {
    const r = soltarNaColuna(p.coluna, para, p.versao);
    if (r.acao === 'ligar') setLigando(p);
    else if (r.acao === 'desligar') setDesligando(p);
    else if (r.acao === 'recusa') toast.push('info', r.texto);
  }
  const soltar = (para: ColunaDaProposta) => (e: DragEvent) => {
    e.preventDefault();
    setSobre(null);
    const p = arrastando;
    setArrastando(null);
    if (p && pode.trabalhar) pedir(p, para);
  };
  const nova = pode.trabalhar ? (
    <>
      <button type="button" className="btn-secondary" onClick={() => setAnexando(true)} id="propostas-anexar" title="Para a proposta que não saiu do Gestão (feita no Word, por exemplo)"><FileUp size={16} /> Anexar feita fora</button>
      <Link to="/comercial/propostas/nova" className="btn-primary" id="propostas-nova"><Plus size={16} /> Nova proposta</Link>
    </>
  ) : undefined;

  return (
    <Pagina titulo="Propostas" sub="A proposta e o contrato da Ingline (e da VoiceNet) saem da ficha, em PDF, e vão para o card da negociação." acoes={nova}>
      {lista.isLoading ? <Carregando /> : lista.isError ? <p className="text-bad text-sm" role="alert">{erroDasPropostas(lista.error)}</p> : !(lista.data ?? []).length ? (
        <Vazio titulo="Nenhuma proposta ainda" texto="Preencha a ficha (o cliente, os produtos e os valores) e clique em Gerar: o PDF sai na hora e fica guardado aqui." acao={nova} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="relative max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden />
            <input className="input pl-9" placeholder="Procurar pelo número, o cliente ou a negociação" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Procurar proposta" id="propostas-busca" />
          </div>
          <div className="grid gap-3 md:grid-cols-3 items-start" id="propostas-quadro">
            {COLUNAS_DAS_PROPOSTAS.map((col) => {
              const itens = porColuna[col];
              const alvo = !!arrastando && arrastando.coluna !== col && sobre === col;
              return (
                <section key={col} data-coluna={col} aria-labelledby={`coluna-${col}`}
                  className={`rounded-xl border bg-surface-2/60 p-2.5 flex flex-col gap-2 md:min-h-[320px] transition-colors ${alvo ? 'border-accent bg-accent-soft/40' : 'border-line'}`}
                  onDragOver={(e) => { if (arrastando) { e.preventDefault(); setSobre(col); } }} onDragLeave={() => setSobre((s) => (s === col ? null : s))} onDrop={soltar(col)}>
                  <header className="px-1 pt-0.5">
                    <h2 id={`coluna-${col}`} className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                      <span className={`h-2 w-2 rounded-full ${COR_DA_COLUNA[col]}`} aria-hidden />
                      {NOME_DA_COLUNA_DA_PROPOSTA[col].titulo}
                      <span className="text-muted font-normal tabular-nums">{itens.length}</span>
                    </h2>
                    <p className="text-[12px] text-muted mt-0.5">{NOME_DA_COLUNA_DA_PROPOSTA[col].dica}</p>
                  </header>
                  {!itens.length ? (
                    <p className="text-[12.5px] text-muted px-1 py-3 text-center border border-dashed border-line rounded-lg">
                      {busca ? 'Nada com essa busca.' : col === 'comercial' && pode.trabalhar ? 'Arraste uma proposta para cá para ligar a uma negociação.' : 'Nenhuma.'}
                    </p>
                  ) : itens.map((p) => (
                    <CartaoDaProposta key={p.id} p={p} podeMexer={pode.trabalhar} arrastando={arrastando?.id === p.id}
                      onAbrir={() => nav(`/comercial/propostas/${p.id}`)}
                      onComecar={() => setArrastando(p)} onTerminar={() => { setArrastando(null); setSobre(null); }}
                      onLigar={() => setLigando(p)} onDesligar={() => setDesligando(p)} />
                  ))}
                </section>
              );
            })}
          </div>
          {IS_DEMO && <p className="text-[12.5px] text-muted flex items-center gap-1.5"><FileText size={13} aria-hidden /> Na prévia, o Gerar devolve sempre os PDFs de exemplo da Padaria Estrela. No servidor, sai o PDF da ficha preenchida.</p>}
        </div>
      )}
      {ligando && <JanelaDeLigar proposta={ligando} onFechar={() => setLigando(null)} />}
      {anexando && <JanelaDeAnexar negociacao={null} onFechar={() => setAnexando(false)} onAnexada={(p) => nav(`/comercial/propostas/${p.id}`)} />}
      <Confirmar open={!!desligando} onClose={() => setDesligando(null)} onConfirm={() => desligando && desligar.mutate(desligando)} loading={desligar.isPending}
        titulo={`Desligar a ${desligando?.numero ?? ''} da negociação?`} botao="Desligar"
        texto={<>Ela volta para Geradas e sai da parte Propostas do card da {desligando?.negociacao?.codigo ?? 'negociação'}. As anotações do histórico continuam.</>} />
    </Pagina>
  );
}

function CartaoDaProposta({ p, podeMexer, arrastando, onAbrir, onComecar, onTerminar, onLigar, onDesligar }: {
  p: PropostaNaLista; podeMexer: boolean; arrastando: boolean;
  onAbrir: () => void; onComecar: () => void; onTerminar: () => void; onLigar: () => void; onDesligar: () => void;
}) {
  return (
    <article draggable={podeMexer} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.numero); onComecar(); }} onDragEnd={onTerminar}
      className={`card p-3 flex flex-col gap-2 hover:border-line-strong cursor-pointer ${arrastando ? 'opacity-50' : ''}`} onClick={onAbrir} data-proposta={p.numero}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="flex items-center gap-1.5 flex-wrap">
            <Link to={`/comercial/propostas/${p.id}`} className="font-mono text-[13px] font-semibold text-ink hover:text-accent" onClick={(e) => e.stopPropagation()}>{p.numero}</Link>
            {p.origem === 'fora' && <SeloFeitaFora />}
          </span>
          <div className="font-semibold text-ink leading-snug truncate">{p.cliente || <span className="text-muted font-normal">sem cliente</span>}</div>
        </div>
        {podeMexer && (
          <span onClick={(e) => e.stopPropagation()}>
            <Popover classe="btn-ghost btn-xs px-1.5" largura="w-[230px]" titulo={`O que fazer com a ${p.numero}`} botao={() => <MoreHorizontal size={16} aria-label={`Ações da ${p.numero}`} />}>
              {(fechar) => (<div className="p-1 flex flex-col">
                <button type="button" className="btn-ghost btn-sm justify-start" onClick={onAbrir}>{p.origem === 'fora' ? 'Abrir' : 'Abrir a ficha'}</button>
                {p.negociacao
                  ? <button type="button" className="btn-ghost btn-sm justify-start" onClick={() => { fechar(); onDesligar(); }}>Desligar da {p.negociacao.codigo}</button>
                  : <button type="button" className="btn-ghost btn-sm justify-start" onClick={() => { fechar(); onLigar(); }}>Ligar a uma negociação</button>}
              </div>)}
            </Popover>
          </span>
        )}
      </div>
      {p.origem === 'gestao' && <div className="flex flex-wrap gap-1"><ChipsDosProdutos produtos={p.produtos} /></div>}
      <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="tabular-nums font-semibold text-ink">{p.totalMensal ? <>{p.totalMensal}<span className="text-muted font-normal">/mês</span></> : <span className="text-muted font-normal">sem valor</span>}</span>
        <span className="text-muted">{p.versao ? `v${p.versao}` : 'rascunho'} · {quandoDaProposta(p.alteradaEm)}</span>
      </div>
      {p.negociacao && <div className="min-w-0"><ChipDaNegociacaoDaProposta n={p.negociacao} /></div>}
    </article>
  );
}
