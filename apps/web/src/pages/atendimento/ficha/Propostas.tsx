/**
 * As propostas da negociação (Patch 2.6.1, decisão 0075), na lateral do card, logo depois das Simulações. O pedido do Luan
 * (21/12): "não precisaria ser um campo assim que eu criasse, mas um campo nativo já do sistema… uma parte de propostas, assim
 * como tem de simulações lá na aba lateral"; "a opção de eu importar… no caso de eu não ter feito direto pelo Ingline Gestão";
 * "ou também de puxar… quando eu ligar uma proposta direto a um card"; e "a opção de eu já gerar uma proposta dentro do card…
 * vai abrir em pop up".
 *
 * A lista: as propostas ligadas ao card (as do Gestão e as feitas fora), com a última versão e os PDFs dela para ver e baixar.
 * Clicar abre a proposta numa janela por cima do card. Os botões (quem trabalha as negociações): Nova proposta (a ficha na
 * janela, já ligada), Ligar (uma que está em espera nas Propostas) e Anexar (a feita fora).
 */
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, FileUp, Link2, MoreHorizontal, Plus, Search } from 'lucide-react';
import { paraBusca, type ArquivoDaProposta, type PropostaNaLista } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Carregando, Modal, Popover, Spinner, useToast } from '../../../components/ui/index.js';
import { useAuth } from '../../../lib/auth.js';
import { JanelaDoPdf, LinhaDoArquivo } from '../../comercial/propostas/Arquivos.js';
import { JanelaDeAnexar } from '../../comercial/propostas/FeitaFora.js';
import { PropostaEmJanela, type NegociacaoDaJanela } from '../../comercial/propostas/NaJanela.js';
import { CHAVE_DAS_PROPOSTAS, ChipsDosProdutos, SeloFeitaFora, erroDasPropostas, quandoDaProposta } from '../../comercial/propostas/comum.js';
import { Secao, useAberta } from './base.js';

export function PropostasDaNegociacao() {
  const { f, painel, pode } = useAberta();
  const { can } = useAuth();
  const vendas = painel?.tipo === 'vendas' && can('sales.read');
  const podeMexer = vendas && pode && can('tickets.work');
  const lista = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'da-negociacao', f.id], queryFn: () => api.propostas.daNegociacao(f.id), enabled: vendas, staleTime: 15_000 });
  const negociacao: NegociacaoDaJanela = { id: f.id, codigo: f.codigo, empresa: f.cliente?.nome ?? f.empresa ?? null };
  // a proposta aberta na janela (`id` nulo: a nova, da Nova proposta)
  const [aberta, setAberta] = useState<{ id: string | null } | null>(null);
  const [anexando, setAnexando] = useState(false);
  const [ligando, setLigando] = useState(false);
  const [vendo, setVendo] = useState<ArquivoDaProposta | null>(null);
  const itens = lista.data ?? [];
  if (!vendas || (lista.isSuccess && !itens.length && !podeMexer)) return null;
  return (
    <Secao id="campo-propostas" titulo="Propostas" icone={<FileText size={16} />} dica={itens.length ? `${itens.length}` : undefined}
      acoes={podeMexer ? (
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-secondary btn-sm" id="ficha-nova-proposta" onClick={() => setAberta({ id: null })}
            title="Uma proposta nova, já ligada a esta negociação, com a empresa dela (o gerador abre numa janela, por cima da ficha)">
            <Plus size={14} /> Nova proposta
          </button>
          <Popover classe="btn-ghost btn-sm px-2" largura="w-[250px]" titulo="Ligar uma proposta que já existe, ou anexar uma feita fora"
            botao={() => <span className="inline-flex items-center gap-1" id="ficha-propostas-mais"><MoreHorizontal size={16} aria-label="Mais: ligar ou anexar uma proposta" /></span>}>
            {(fechar) => (<div className="flex flex-col -m-1">
              <button type="button" className="flex items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2" onClick={() => { fechar(); setLigando(true); }} id="ficha-ligar-proposta">
                <Link2 size={15} className="mt-0.5 text-muted shrink-0" aria-hidden />
                <span><span className="font-semibold text-[13.5px] block">Ligar uma proposta</span><span className="text-[12px] text-muted">Uma que está em espera nas Propostas</span></span>
              </button>
              <button type="button" className="flex items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2" onClick={() => { fechar(); setAnexando(true); }} id="ficha-anexar-proposta">
                <FileUp size={15} className="mt-0.5 text-muted shrink-0" aria-hidden />
                <span><span className="font-semibold text-[13.5px] block">Anexar uma feita fora</span><span className="text-[12px] text-muted">O PDF ou o Word que não saiu do Gestão</span></span>
              </button>
            </div>)}
          </Popover>
        </div>
      ) : undefined}>
      {lista.isLoading ? <Carregando /> : lista.isError ? <p className="text-bad text-[13px]" role="alert">{erroDasPropostas(lista.error)}</p> : itens.length ? (
        <ul className="flex flex-col gap-2.5 -mx-1" id="ficha-propostas">
          {itens.map((p) => (
            <li key={p.id} className="rounded-lg px-2 py-1.5 hover:bg-surface-2" data-proposta={p.numero}>
              <button type="button" className="block w-full text-left" onClick={() => setAberta({ id: p.id })} title={`Abrir a ${p.numero} numa janela, por cima da ficha`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-[13.5px] text-ink min-w-0 flex items-center gap-1.5 flex-wrap">{p.numero}{p.origem === 'fora' && <SeloFeitaFora />}</span>
                  <span className="text-[12px] text-muted shrink-0">{p.versao ? `v${p.versao}` : 'rascunho'}</span>
                </div>
                <div className="text-[12.5px] text-muted">
                  {p.totalMensal ? `${p.totalMensal}/mês · ` : ''}{quandoDaProposta(p.alteradaEm)}
                </div>
                {!!p.produtos.length && <div className="flex flex-wrap gap-1 mt-1"><ChipsDosProdutos produtos={p.produtos} /></div>}
              </button>
              {!!p.arquivos.length && (
                <ul className="flex flex-col gap-0.5 mt-1">
                  {p.arquivos.map((a) => <LinhaDoArquivo key={a.id} a={a} ver={setVendo} />)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">Nenhuma proposta ainda. A Nova proposta abre o gerador aqui mesmo, já com a empresa desta negociação.</p>
      )}
      {aberta && <PropostaEmJanela id={aberta.id} negociacao={negociacao} onFechar={() => setAberta(null)} />}
      {anexando && <JanelaDeAnexar negociacao={negociacao} onFechar={() => setAnexando(false)} />}
      {ligando && <JanelaDeLigarAoCard negociacao={negociacao} onFechar={() => setLigando(false)} />}
      {vendo && <JanelaDoPdf arquivo={vendo} onFechar={() => setVendo(null)} />}
    </Secao>
  );
}

/** Puxar para o card uma proposta que está em espera nas Propostas (as que não estão em card nenhum). */
function JanelaDeLigarAoCard({ negociacao, onFechar }: { negociacao: NegociacaoDaJanela; onFechar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const todas = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'lista'], queryFn: () => api.propostas.listar() });
  const [busca, setBusca] = useState(negociacao.empresa ?? '');
  const [escolhida, setEscolhida] = useState<PropostaNaLista | null>(null);
  const livres = useMemo(() => {
    const q = paraBusca(busca);
    const semCard = (todas.data ?? []).filter((p) => p.coluna !== 'comercial');
    const achadas = semCard.filter((p) => !q || paraBusca(`${p.numero} ${p.cliente} ${p.produtos.join(' ')}`).includes(q));
    // a busca pela empresa do card não achou: mostra todas as em espera (e diz)
    return { lista: achadas.length || !busca.trim() ? achadas : semCard, todas: !achadas.length && !!busca.trim() };
  }, [todas.data, busca]);
  const ligar = useMutation({
    mutationFn: () => api.propostas.ligar(escolhida!.id, { negociacaoId: negociacao.id }),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] });
      void qc.invalidateQueries({ queryKey: ['atendimento'] });
      toast.push('ok', `A ${p.numero} está na parte Propostas da ${negociacao.codigo}.`);
      onFechar();
    },
  });
  return (
    <Modal open onClose={onFechar} largura="max-w-xl" titulo={`Ligar uma proposta à ${negociacao.codigo}`}
      rodape={<>
        <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={!escolhida || ligar.isPending} onClick={() => ligar.mutate()} id="ligar-ao-card-confirmar">
          {ligar.isPending ? <Spinner className="text-white" /> : null} Ligar {escolhida?.numero ?? 'a proposta'}
        </button>
      </>}>
      <div className="flex flex-col gap-3" id="ligar-ao-card">
        <p className="text-[13px] text-muted">As propostas em espera (as que não estão em card nenhum). Para tirar uma de outro card, desligue lá primeiro.</p>
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden />
          <input className="input pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar pelo número ou pelo cliente" aria-label="Procurar proposta" autoFocus />
        </div>
        {livres.todas && !!livres.lista.length && <p className="text-[12.5px] text-muted -mt-1">Nenhuma com "{busca.trim()}": estas são todas as em espera.</p>}
        {todas.isLoading ? <Carregando /> : todas.isError ? <p className="text-bad text-sm" role="alert">{erroDasPropostas(todas.error)}</p> : !livres.lista.length ? (
          <p className="text-sm text-muted">Nenhuma proposta em espera. A Nova proposta do card cria uma, e o Anexar põe uma feita fora.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 max-h-[320px] overflow-y-auto -mx-1 px-1" role="radiogroup" aria-label="As propostas em espera">
            {livres.lista.map((p) => {
              const marcada = escolhida?.id === p.id;
              return (
                <li key={p.id}>
                  <label className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer ${marcada ? 'border-accent bg-accent-soft/50' : 'border-line hover:bg-surface-2'}`} data-livre={p.numero}>
                    <input type="radio" name="proposta" className="mt-1" checked={marcada} onChange={() => setEscolhida(p)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-ink">{p.numero}</span>
                        {p.origem === 'fora' && <SeloFeitaFora />}
                        <span className="text-[12.5px] text-muted">{p.cliente || 'sem cliente'}</span>
                      </span>
                      <span className="block text-[12.5px] text-muted">{p.versao ? `v${p.versao}` : 'rascunho'}{p.totalMensal ? ` · ${p.totalMensal}/mês` : ''} · {quandoDaProposta(p.alteradaEm)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {ligar.isError && <p className="text-bad text-sm" role="alert">{erroDasPropostas(ligar.error)}</p>}
      </div>
    </Modal>
  );
}
