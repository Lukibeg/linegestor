/**
 * A proposta numa janela por cima do card do Comercial (Patch 2.6.1, decisão 0075). O pedido do Luan (21/12): "a opção de eu já
 * gerar uma proposta dentro do card do comercial… vai abrir em pop up ainda na tela do comercial o nosso gerador de proposta".
 * A nova abre a ficha já com os dados do cliente (2.6.5, os da proposta anterior dele) e nasce ligada ao card; a que já existe abre
 * a ficha (ou a tela da feita fora).
 * Fechar volta para o card, com a parte Propostas já atualizada.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { api } from '../../../api/index.js';
import { ApiError } from '../../../api/types.js';
import { Carregando, Modal, Vazio } from '../../../components/ui/index.js';
import { Editor } from './Ficha.js';
import { FeitaForaTela } from './FeitaFora.js';
import { CHAVE_DAS_PROPOSTAS, SemOComercialNasPropostas, erroDasPropostas, usePermissoesDasPropostas } from './comum.js';

export type NegociacaoDaJanela = { id: string; codigo: string; empresa: string | null };

export function PropostaEmJanela({ id, negociacao, onFechar }: { id: string | null; negociacao: NegociacaoDaJanela; onFechar: () => void }) {
  // a nova, quando nasce, continua na mesma janela (o editor não recomeça)
  const [chave] = useState(() => id ?? `nova-na-janela-${negociacao.id}`);
  return (
    // um pouco menor que a janela da ficha do card: a beirada dela aparece atrás (dá para ver que ela continua ali)
    <Modal open onClose={onFechar} largura="max-w-[1260px] h-[calc(100vh-72px)]" titulo={(
      <span className="inline-flex items-center gap-2" id="janela-da-proposta"><FileText size={16} className="text-muted" aria-hidden /> {id ? 'Proposta' : `Nova proposta na ${negociacao.codigo}`}</span>
    )}>
      <AbrirNaJanela key={chave} id={id} negociacao={negociacao} fechar={onFechar} />
    </Modal>
  );
}

function AbrirNaJanela({ id, negociacao, fechar }: { id: string | null; negociacao: NegociacaoDaJanela; fechar: () => void }) {
  const pode = usePermissoesDasPropostas();
  const q = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'proposta', id], queryFn: () => api.propostas.ler(id!), enabled: pode.ver && !!id });
  // a nova espera os dados do cliente para abrir já preenchida (2.6.5); se não der para ler, abre só com o nome da empresa
  const cliente = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'cliente-da-negociacao', negociacao.id], queryFn: () => api.propostas.clienteDaNegociacao(negociacao.id), enabled: pode.trabalhar && !id, gcTime: 0, retry: false });
  if (!pode.ver) return <SemOComercialNasPropostas />;
  if (!id) {
    if (!pode.trabalhar) return <Vazio titulo="Só lendo" texto="Para criar propostas, a pessoa precisa do Comercial e de trabalhar os chamados." />;
    if (!cliente.isFetched) return <Carregando />;
    return <Editor inicial={null} podeMexer naJanela={{ negociacao, fechar }} cliente={cliente.data ?? null} />;
  }
  if (q.isLoading) return <Carregando />;
  if (q.isError || !q.data) {
    const sumiu = q.error instanceof ApiError && q.error.status === 404;
    return <Vazio titulo={sumiu ? 'Essa proposta não existe mais' : 'Não deu para abrir a proposta'} texto={sumiu ? 'Ela pode ter ido para a lixeira.' : erroDasPropostas(q.error)}
      acao={<button type="button" className="btn-secondary" onClick={fechar}>Fechar</button>} />;
  }
  if (q.data.origem === 'fora') return <FeitaForaTela inicial={q.data} podeMexer={pode.trabalhar} naJanela={{ fechar }} />;
  return <Editor inicial={q.data} podeMexer={pode.trabalhar} naJanela={{ negociacao, fechar }} />;
}
