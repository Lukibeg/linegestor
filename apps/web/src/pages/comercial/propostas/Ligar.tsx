/**
 * Ligar uma proposta a uma negociação do Comercial (o pedido do Luan, 11/12: "relacionar ela com um card da aba de comercial").
 * A janela procura as negociações dos painéis de Vendas que a pessoa vê. Desde o 2.6.1 (decisão 0075), a proposta aparece na
 * parte Propostas do card, com os arquivos, e o histórico anota cada versão; o campo de arquivo do card saiu.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import type { NegociacaoParaLigar, Proposta, PropostaNaLista } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Carregando, Modal, Spinner, useToast } from '../../../components/ui/index.js';
import { CHAVE_DAS_PROPOSTAS, erroDasPropostas } from './comum.js';

export function JanelaDeLigar({ proposta, onFechar, onLigada }: {
  proposta: Pick<PropostaNaLista, 'id' | 'numero' | 'cliente' | 'versao' | 'origem'>;
  onFechar: () => void;
  onLigada?: (p: Proposta) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [busca, setBusca] = useState(proposta.cliente);
  const [procurar, setProcurar] = useState(proposta.cliente);
  useEffect(() => { const t = window.setTimeout(() => setProcurar(busca), 250); return () => window.clearTimeout(t); }, [busca]);
  const negs = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'negociacoes', procurar], queryFn: () => api.propostas.negociacoes(procurar) });
  const [escolhida, setEscolhida] = useState<NegociacaoParaLigar | null>(null);
  // a primeira da busca já vem marcada quando é a única
  useEffect(() => { if (!escolhida && negs.data?.length === 1) setEscolhida(negs.data[0]!); }, [negs.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const ligar = useMutation({
    mutationFn: () => api.propostas.ligar(proposta.id, { negociacaoId: escolhida!.id }),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] });
      void qc.invalidateQueries({ queryKey: ['atendimento'] });
      toast.push('ok', `A ${p.numero} está na parte Propostas do card da ${escolhida!.codigo}.`);
      onLigada?.(p);
      onFechar();
    },
  });

  return (
    <Modal open onClose={onFechar} largura="max-w-xl" titulo={`Ligar a ${proposta.numero} a uma negociação`}
      rodape={(
        <>
          <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
          <button type="button" className="btn-primary" disabled={!escolhida || ligar.isPending} onClick={() => ligar.mutate()} id="proposta-ligar-confirmar">
            {ligar.isPending ? <Spinner className="text-white" /> : null} Ligar à {escolhida?.codigo ?? 'negociação'}
          </button>
        </>
      )}>
      <div className="flex flex-col gap-3" id="proposta-ligar">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden />
          <input className="input pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar pelo código, o título ou a empresa" aria-label="Procurar negociação" autoFocus id="proposta-ligar-busca" />
        </div>
        {negs.isLoading ? <Carregando /> : negs.isError ? <p className="text-bad text-sm" role="alert">{erroDasPropostas(negs.error)}</p> : !negs.data?.length ? (
          <p className="text-sm text-muted">Nenhuma negociação com "{procurar}". Procure pelo código (COM-12) ou pelo nome da empresa.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 max-h-[300px] overflow-y-auto -mx-1 px-1" role="radiogroup" aria-label="As negociações">
            {negs.data.map((n) => {
              const marcada = escolhida?.id === n.id;
              return (
                <li key={n.id}>
                  <label className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer ${marcada ? 'border-accent bg-accent-soft/50' : 'border-line hover:bg-surface-2'}`} data-negociacao={n.codigo}>
                    <input type="radio" name="negociacao" className="mt-1" checked={marcada} onChange={() => setEscolhida(n)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-[12.5px] font-semibold text-ink-2">{n.codigo}</span>
                        <span className="font-semibold text-ink">{n.empresa ?? n.titulo}</span>
                      </span>
                      <span className="block text-[12.5px] text-muted truncate">
                        {n.empresa ? `${n.titulo} · ` : ''}{n.painel}{n.etapa ? ` · ${n.etapa}` : ''}
                        {n.resultado && <span className={`font-semibold ${n.resultado === 'ganho' ? 'text-ok' : 'text-bad'}`}> · {n.resultado}</span>}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {escolhida && (
          <p className="text-[12.5px] text-muted rounded-lg bg-surface-2 px-3 py-2.5">
            A proposta vai para a parte Propostas do card da {escolhida.codigo}, com {proposta.origem === 'fora' ? 'os arquivos' : 'o PDF'} de cada versão, e o histórico do card anota cada versão nova.
          </p>
        )}
        {ligar.isError && <p className="text-bad text-sm" role="alert">{erroDasPropostas(ligar.error)}</p>}
      </div>
    </Modal>
  );
}
