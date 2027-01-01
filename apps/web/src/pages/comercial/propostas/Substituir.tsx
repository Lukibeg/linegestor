/**
 * Substituir o arquivo de uma versão por um da pessoa (Patch 2.6.5, decisão 0080). O pedido do Luan (29/12): "peguei ela, alterei
 * ela em um outro IA e eu quero substituir ela… mesmo que o gestão tenha gerado, aí eu vou, baixo ela, eu faço em outro lugar uma
 * alteração e eu quero poder alterar dentro do sistema". A versão é a mesma, com o arquivo dele; o original fica guardado e volta com
 * um clique. A ficha não muda: o próximo Gerar e a IA partem dela.
 */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { ArquivoDaProposta, Proposta, VersaoDaProposta } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Confirmar, Modal, Spinner, useToast } from '../../../components/ui/index.js';
import { erroDasPropostas } from './comum.js';
import { EscolherArquivos, type Escolhido } from './EscolherArquivos.js';

export type AlvoDaTroca = { versao: VersaoDaProposta; arquivo: ArquivoDaProposta };
const deFora = (p: Proposta) => p.origem === 'fora';

export function JanelaDeSubstituir({ proposta, alvo, onFechar, onMudou }: { proposta: Proposta; alvo: AlvoDaTroca; onFechar: () => void; onMudou: (p: Proposta) => void }) {
  const toast = useToast();
  const { versao, arquivo } = alvo;
  // o total e a ativação da versão são os da Ingline: com o PDF da VoiceNet, não mudam por aqui
  const comValores = arquivo.empresa === 'Ingline';
  const [total, setTotal] = useState(versao.resumo.total_mensal ?? '');
  const [ativacao, setAtivacao] = useState(versao.resumo.ativacao ?? '');
  const [escolhidos, setEscolhidos] = useState<Escolhido[]>([]);
  const m = useMutation({
    mutationFn: () => api.propostas.substituirArquivo(proposta.id, versao.id, arquivo.id, {
      arquivo: { nome: escolhidos[0]!.nome, conteudo: escolhidos[0]!.conteudo }, totalMensal: comValores ? total : '', ativacao: comValores ? ativacao : '',
    }),
    onSuccess: (p) => { toast.push('ok', `A v${versao.n} da ${p.numero} agora tem o seu arquivo${p.negociacao ? `, no card da ${p.negociacao.codigo} também` : ''}.`); onMudou(p); onFechar(); },
  });
  return (
    <Modal open onClose={onFechar} largura="max-w-lg" titulo={`Substituir o arquivo da v${versao.n} da ${proposta.numero}`}
      rodape={<>
        <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={!escolhidos.length || m.isPending} onClick={() => m.mutate()} id="substituir-confirmar">
          {m.isPending ? <><Spinner className="text-white" /> Substituindo</> : 'Substituir'}
        </button>
      </>}>
      <div className="flex flex-col gap-3" id="substituir-arquivo">
        <p className="text-[13px] text-muted">
          O seu arquivo entra no lugar do <b className="text-ink font-semibold [overflow-wrap:anywhere]">{arquivo.nome}</b>, na mesma versão.
          O original fica guardado: dá para voltar para ele quando quiser.
        </p>
        <EscolherArquivos arquivos={escolhidos} mudar={setEscolhidos} max={1} titulo="O seu arquivo" />
        {comValores && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="substituir-total">Total por mês</label>
              <input id="substituir-total" className="input" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="Como está no arquivo" maxLength={40} />
            </div>
            <div>
              <label className="label" htmlFor="substituir-ativacao">Ativação</label>
              <input id="substituir-ativacao" className="input" value={ativacao} onChange={(e) => setAtivacao(e.target.value)} placeholder="Como está no arquivo" maxLength={40} />
            </div>
            <p className="sm:col-span-2 text-[12px] text-muted -mt-1.5">Se mudaram no seu arquivo, acerte aqui: é o que aparece no quadro e no card.</p>
          </div>
        )}
        {!deFora(proposta) && <p className="text-[12.5px] text-muted">A ficha não muda: o próximo Gerar e a IA partem dela, sem o que você mudou fora.</p>}
        {m.isError && <p className="text-bad text-[13px]" role="alert">{erroDasPropostas(m.error)}</p>}
      </div>
    </Modal>
  );
}

export function VoltarAoOriginal({ proposta, alvo, onFechar, onMudou }: { proposta: Proposta; alvo: AlvoDaTroca; onFechar: () => void; onMudou: (p: Proposta) => void }) {
  const toast = useToast();
  const { versao, arquivo } = alvo;
  const m = useMutation({
    mutationFn: () => api.propostas.voltarAoOriginal(proposta.id, versao.id, arquivo.id),
    onSuccess: (p) => { toast.push('ok', `A v${versao.n} da ${p.numero} voltou ao arquivo original.`); onMudou(p); onFechar(); },
    onError: (e) => { toast.push('erro', erroDasPropostas(e)); onFechar(); },
  });
  return (
    <Confirmar open onClose={onFechar} onConfirm={() => m.mutate()} loading={m.isPending} botao="Voltar ao original"
      titulo={`Voltar ao arquivo original da v${versao.n}?`}
      texto={<>O seu arquivo (&quot;{arquivo.troca?.enviado}&quot;) sai da versão, e volta o {deFora(proposta) ? 'que foi anexado' : 'que o Gestão gerou'}, com o total e a ativação de antes. Se for usar o seu de novo, baixe antes.</>} />
  );
}
