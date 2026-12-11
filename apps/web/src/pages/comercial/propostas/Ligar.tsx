/**
 * Ligar uma proposta a uma negociação do Comercial (o pedido do Luan, 11/12: "relacionar ela com um card da aba de comercial…
 * eu já tenho lá na card da área de comercial um campo que é só para botar o arquivo da proposta"). A janela procura as
 * negociações dos painéis de Vendas que a pessoa vê; o campo de arquivo do card vem escolhido (o que tem "proposta" no nome)
 * e dá para trocar, ou pôr numa anotação do card. O PDF da última versão entra na hora; as próximas versões, quando saírem.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { campoDaPropostaNoCard, type NegociacaoParaLigar, type Proposta, type PropostaNaLista } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Carregando, Modal, Spinner, useToast } from '../../../components/ui/index.js';
import { CHAVE_DAS_PROPOSTAS, erroDasPropostas } from './comum.js';

const NA_ANOTACAO = '__anotacao__';

export function JanelaDeLigar({ proposta, onFechar, onLigada }: {
  proposta: Pick<PropostaNaLista, 'id' | 'numero' | 'cliente' | 'versao'>;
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
  const [campo, setCampo] = useState<string>(NA_ANOTACAO);
  // a primeira da busca já vem marcada quando é a única
  useEffect(() => { if (!escolhida && negs.data?.length === 1) escolher(negs.data[0]!); }, [negs.data]); // eslint-disable-line react-hooks/exhaustive-deps
  function escolher(n: NegociacaoParaLigar) {
    setEscolhida(n);
    setCampo(campoDaPropostaNoCard(n.campos) ?? (n.campos.length ? n.campos[0]!.id : NA_ANOTACAO));
  }
  const ligar = useMutation({
    mutationFn: () => api.propostas.ligar(proposta.id, { negociacaoId: escolhida!.id, campoId: campo === NA_ANOTACAO ? null : campo }),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] });
      void qc.invalidateQueries({ queryKey: ['atendimento'] });
      toast.push('ok', proposta.versao ? `A ${p.numero} foi para a ${escolhida!.codigo}: o PDF já está no card.` : `A ${p.numero} foi ligada à ${escolhida!.codigo}: o PDF entra no card quando sair.`);
      onLigada?.(p);
      onFechar();
    },
  });
  const nomeDoCampo = useMemo(() => escolhida?.campos.find((c) => c.id === campo)?.nome ?? null, [escolhida, campo]);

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
                    <input type="radio" name="negociacao" className="mt-1" checked={marcada} onChange={() => escolher(n)} />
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
          <div className="rounded-lg bg-surface-2 px-3 py-2.5 flex flex-col gap-2">
            <label className="label mb-0" htmlFor="proposta-ligar-campo">Onde o PDF entra no card</label>
            <select className="input" id="proposta-ligar-campo" value={campo} onChange={(e) => setCampo(e.target.value)}>
              {escolhida.campos.map((c) => <option key={c.id} value={c.id}>No campo "{c.nome}"</option>)}
              <option value={NA_ANOTACAO}>Numa anotação do card</option>
            </select>
            <p className="text-[12.5px] text-muted">
              {proposta.versao ? `O PDF da v${proposta.versao} entra agora` : 'O PDF entra quando a proposta for gerada'}
              {nomeDoCampo ? ` no campo "${nomeDoCampo}" da ${escolhida.codigo}` : ` numa anotação da ${escolhida.codigo}`}, e cada versão nova entra também.
              {!escolhida.campos.length && ' Este painel não tem campo de arquivo: a administração cria um em Ajustes › Campos.'}
            </p>
          </div>
        )}
        {ligar.isError && <p className="text-bad text-sm" role="alert">{erroDasPropostas(ligar.error)}</p>}
      </div>
    </Modal>
  );
}
