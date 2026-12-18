/**
 * A conversa com a IA de uma proposta (Patch 2.6.1, decisão 0074). O pedido do Luan (18/12): "depois que a proposta foi
 * gerada… eu colocar uma questão lá, e aí a IA me devolver… sem que seja pelos parâmetros". E: "eu quero que ela possa
 * alterar qualquer coisa… desde que eu mande. Inclusive a estrutura de como é feita a proposta".
 *
 * Cada pedido vira um resultado: a IA mexe no gerador desta proposta (só nela), gera e confere as páginas. Nada muda na
 * proposta até o Aplicar, que faz do resultado uma versão nova (e leva o PDF ao card, se estiver ligada). Um pedido de cada
 * vez; o pedido seguinte parte do último resultado ainda não aplicado.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Download, Eye, FileText, Send, X } from 'lucide-react';
import type { ArquivoDaProposta, PedidoDaConversa, Proposta } from '@gestor/shared';
import { api, IS_DEMO } from '../../../api/index.js';
import type { ConversaDaProposta } from '../../../api/types.js';
import { Carregando, Confirmar, Spinner, useToast } from '../../../components/ui/index.js';
import { estadoDaConversa, rotuloDoPedido, type TomDoPedido } from './logica.js';
import { CHAVE_DAS_PROPOSTAS, enderecoParaBaixar, erroDasPropostas, quandoDaProposta, tamanhoDoArquivo } from './comum.js';

const TOM: Record<TomDoPedido, string> = {
  ok: 'bg-ok-soft text-ok', signal: 'bg-signal-soft text-signal', bad: 'bg-bad-soft text-bad', neutro: 'bg-surface-2 text-muted',
};

export const chaveDaConversa = (id: string) => [...CHAVE_DAS_PROPOSTAS, 'conversa', id] as const;

export function ConversaComIa({ proposta, podeMexer, salvarAntes, onAplicada, ver }: {
  proposta: Proposta;
  podeMexer: boolean;
  /** a ficha que ainda não foi salva vai antes do pedido (a IA parte do que está na tela) */
  salvarAntes: () => Promise<boolean>;
  onAplicada: (p: Proposta) => void;
  ver: (a: ArquivoDaProposta) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const chave = chaveDaConversa(proposta.id);
  const q = useQuery({
    queryKey: chave,
    queryFn: () => api.propostas.conversa(proposta.id),
    refetchInterval: (query) => (query.state.data?.pedidos.some((p) => p.situacao === 'trabalhando') ? 1500 : false),
  });
  const [texto, setTexto] = useState('');
  const [descartar, setDescartar] = useState<PedidoDaConversa | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  const pedidos = q.data?.pedidos ?? [];
  const { trabalhando, pronto } = estadoDaConversa(pedidos);

  // quando a IA termina, o aviso
  const antes = useRef<string | null>(null);
  useEffect(() => {
    const agora = trabalhando?.id ?? null;
    if (antes.current && !agora) {
      const p = pedidos.find((x) => x.id === antes.current);
      if (p?.situacao === 'pronto') toast.push('ok', `O pedido ${p.n} está pronto: confira os arquivos e clique em Aplicar.`);
      else if (p?.situacao === 'respondido') toast.push('ok', `A IA respondeu o pedido ${p.n}.`);
      else if (p?.situacao === 'erro') toast.push('erro', `O pedido ${p.n} não deu certo: ${p.erro ?? 'veja na conversa.'}`);
    }
    antes.current = agora;
  }, [trabalhando?.id, pedidos, toast]);

  const pedir = useMutation({
    mutationFn: async () => {
      if (!(await salvarAntes())) throw new Error('A ficha não foi salva: confira o número da proposta e tente de novo.');
      return api.propostas.pedirIa(proposta.id, texto.trim());
    },
    onSuccess: (c) => {
      qc.setQueryData<ConversaDaProposta>(chave, c);
      setTexto('');
      window.setTimeout(() => fim.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    },
  });
  const aplicar = useMutation({
    mutationFn: async (p: PedidoDaConversa) => {
      if (!(await salvarAntes())) throw new Error('A ficha não foi salva: confira o número da proposta e tente de novo.');
      return api.propostas.aplicarIa(proposta.id, p.id);
    },
    onSuccess: (p, pedido) => {
      onAplicada(p);
      void qc.invalidateQueries({ queryKey: chave });
      if (p.negociacao) void qc.invalidateQueries({ queryKey: ['atendimento'] });
      const v = p.versoes[0];
      toast.push('ok', `O pedido ${pedido.n} virou a v${v?.n ?? ''}${p.negociacao ? ` e foi para o card da ${p.negociacao.codigo}` : ''}.`);
    },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });
  const tirar = useMutation({
    mutationFn: (p: PedidoDaConversa) => api.propostas.descartarIa(proposta.id, p.id),
    onSuccess: (c) => { qc.setQueryData<ConversaDaProposta>(chave, c); setDescartar(null); toast.push('ok', 'Resultado descartado: a proposta continua como estava.'); },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });

  if (q.isLoading) return <Carregando />;
  if (q.isError || !q.data) return <p className="text-bad text-[13.5px]" role="alert">{erroDasPropostas(q.error)}</p>;
  const ia = q.data.ia;
  const podePedir = podeMexer && ia.ativa && !trabalhando && texto.trim().length >= 3 && !pedir.isPending;

  return (
    <section className="flex flex-col gap-4 min-w-0" id="proposta-conversa" aria-labelledby="proposta-h-conversa">
      <div className="card p-4 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 id="proposta-h-conversa" className="font-display text-[17px] font-semibold flex items-center gap-2"><Bot size={18} className="text-accent" aria-hidden /> Conversa com a IA</h2>
          {ia.ativa && !IS_DEMO && <span className="text-[12px] text-muted">{ia.provedor} · {ia.modelo}</span>}
        </div>
        <p className="text-[13.5px] text-muted">
          Peça o que quiser mudar nesta proposta: um texto, uma cláusula, uma página nova, a ordem das páginas, o jeito do contrato.
          A IA mexe no gerador desta proposta (só nela), gera e confere as páginas. Nada muda até você clicar em <b className="text-ink">Aplicar</b>: aí o resultado vira uma versão nova.
        </p>
        <p className="text-[12.5px] text-muted">Um pedido de cada vez. O pedido seguinte continua do último resultado ainda não aplicado. Uma pergunta (terminada em ?) só é respondida.</p>
        {IS_DEMO && <p className="text-[12.5px] text-signal font-semibold">Na prévia, a IA não roda de verdade: o resultado é o PDF de exemplo, só para ver como funciona.</p>}
        {!ia.ativa && (
          <p className="text-[13px] rounded-lg bg-signal-soft text-ink px-3 py-2" id="proposta-ia-desligada">
            A IA está desligada. A conversa usa a IA da base: quem administra liga em <b>Administração › Ajustes › IA da base</b> (a mesma chave da OpenAI da NIA serve).
          </p>
        )}
      </div>

      {!pedidos.length ? (
        <p className="text-[13.5px] text-muted px-1" id="proposta-conversa-vazia">Nenhum pedido ainda. Escreva abaixo o que a proposta precisa ter de diferente.</p>
      ) : (
        <ol className="flex flex-col gap-4" aria-label="Os pedidos à IA">
          {pedidos.map((p) => (
            <Pedido key={p.id} p={p} ver={ver} podeMexer={podeMexer} ultimoPronto={pronto?.id === p.id}
              aplicar={() => aplicar.mutate(p)} aplicando={aplicar.isPending && aplicar.variables?.id === p.id} descartar={() => setDescartar(p)} />
          ))}
        </ol>
      )}
      <div ref={fim} />

      {podeMexer && (
        <form className="card p-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (podePedir) pedir.mutate(); }} id="proposta-conversa-form">
          <label className="label mb-0" htmlFor="proposta-pedido">O que a IA deve fazer</label>
          <textarea id="proposta-pedido" className="input min-h-[92px] py-2 leading-relaxed" value={texto} onChange={(e) => setTexto(e.target.value)} disabled={!ia.ativa}
            placeholder={'Ex.: "Troque o prazo de implantação para 20 dias úteis" ou "Ponha uma página com o cronograma em 3 etapas antes dos valores"'}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && podePedir) { e.preventDefault(); pedir.mutate(); } }} />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-[12.5px] text-muted">{trabalhando ? `A IA ainda trabalha no pedido ${trabalhando.n}.` : 'Ctrl + Enter também envia.'}</p>
            <button type="submit" className="btn-primary" disabled={!podePedir} id="proposta-pedir">
              {pedir.isPending ? <><Spinner className="text-white" /> Enviando</> : <><Send size={15} aria-hidden /> Pedir à IA</>}
            </button>
          </div>
          {pedir.isError && <p className="text-bad text-[13px]" role="alert">{erroDasPropostas(pedir.error)}</p>}
        </form>
      )}

      <Confirmar open={!!descartar} onClose={() => setDescartar(null)} onConfirm={() => descartar && tirar.mutate(descartar)} loading={tirar.isPending} botao="Descartar"
        titulo={`Descartar o resultado do pedido ${descartar?.n ?? ''}?`} texto="A proposta continua como está. O pedido fica na conversa, marcado como descartado." />
    </section>
  );
}

function Pedido({ p, ver, podeMexer, ultimoPronto, aplicar, aplicando, descartar }: {
  p: PedidoDaConversa; ver: (a: ArquivoDaProposta) => void; podeMexer: boolean; ultimoPronto: boolean; aplicar: () => void; aplicando: boolean; descartar: () => void;
}) {
  const r = rotuloDoPedido(p);
  return (
    <li className="flex flex-col gap-2" data-pedido={p.n} data-situacao={p.situacao}>
      {/* o pedido */}
      <div className="self-end max-w-[85%] rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2.5">
        <p className="text-[11.5px] text-muted mb-0.5">Pedido {p.n}{p.por ? ` · ${p.por}` : ''} · {quandoDaProposta(p.em)}</p>
        <p className="text-[14px] text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{p.texto}</p>
      </div>
      {/* a IA */}
      <div className={`card p-3.5 flex flex-col gap-2 max-w-[92%] ${p.situacao === 'substituido' || p.situacao === 'descartado' ? 'opacity-70' : ''}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[12.5px] font-semibold text-ink flex items-center gap-1.5"><Bot size={14} className="text-accent" aria-hidden /> IA</span>
          <span className={`chip py-0 text-[11.5px] ${TOM[r.tom]}`}>{p.situacao === 'trabalhando' && <Spinner className="h-3 w-3" />}{r.texto}</span>
        </div>
        {!!p.passos.length && (
          <ol className="flex flex-col gap-0.5 text-[12.5px] text-muted" aria-label="O que a IA fez">
            {p.passos.map((s, i) => (
              <li key={i} className="flex items-center gap-1.5">
                {p.situacao === 'trabalhando' && i === p.passos.length - 1 ? <Spinner className="h-3 w-3" /> : <Check size={12} className="text-ok shrink-0" aria-hidden />}
                <span className="[overflow-wrap:anywhere]">{s}</span>
              </li>
            ))}
          </ol>
        )}
        {p.situacao === 'trabalhando' && !p.passos.length && <p className="text-[13px] text-muted flex items-center gap-2"><Spinner className="h-3.5 w-3.5" /> Lendo a proposta…</p>}
        {p.resposta && <p className="text-[14px] text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{p.resposta}</p>}
        {p.erro && <p className="text-[13px] text-bad" role="alert">{p.erro}</p>}
        {(!!p.ajustes.length || p.mudouFicha) && p.situacao !== 'respondido' && (
          <p className="text-[12px] text-muted">
            {!!p.ajustes.length && <>Arquivos do gerador mudados: <span className="font-mono">{p.ajustes.join(', ')}</span>. </>}
            {p.mudouFicha && <>A ficha também muda ao aplicar.</>}
          </p>
        )}
        {(p.resumo?.total_mensal || p.resumo?.ativacao) && (
          <p className="text-[12.5px] text-muted">{p.resumo.total_mensal && <>{p.resumo.total_mensal}/mês</>}{p.resumo.ativacao && <> · ativação {p.resumo.ativacao}</>}</p>
        )}
        {!!p.arquivos.length && (
          <ul className="flex flex-col gap-1 border-t border-line pt-2">
            {p.arquivos.map((a) => <LinhaDoArquivo key={a.id} a={a} ver={ver} />)}
          </ul>
        )}
        {podeMexer && p.situacao === 'pronto' && ultimoPronto && (
          <div className="flex gap-2 flex-wrap pt-1">
            <button type="button" className="btn-primary btn-sm" onClick={aplicar} disabled={aplicando} data-aplicar={p.n}>
              {aplicando ? <><Spinner className="text-white" /> Aplicando</> : <><Check size={14} aria-hidden /> Aplicar (vira uma versão nova)</>}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={descartar} data-descartar={p.n}><X size={14} aria-hidden /> Descartar</button>
          </div>
        )}
      </div>
    </li>
  );
}

function LinhaDoArquivo({ a, ver }: { a: ArquivoDaProposta; ver: (a: ArquivoDaProposta) => void }): ReactNode {
  return (
    <li className="flex items-center gap-2 text-[12.5px] min-w-0">
      <FileText size={14} className={`shrink-0 ${a.tipo === 'pdf' ? 'text-bad' : 'text-accent'}`} aria-hidden />
      <span className="min-w-0 flex-1 truncate" title={a.nome}>{a.nome}</span>
      <span className="text-muted tabular-nums shrink-0">{tamanhoDoArquivo(a.bytes)}</span>
      {a.tipo === 'pdf' && <button type="button" className="btn-ghost btn-xs px-1.5" onClick={() => ver(a)} title={`Ver ${a.nome}`} aria-label={`Ver ${a.nome}`}><Eye size={14} /></button>}
      <a className="btn-ghost btn-xs px-1.5" href={enderecoParaBaixar(a)} download={a.nome} title={`Baixar ${a.nome}`} aria-label={`Baixar ${a.nome}`}><Download size={14} /></a>
    </li>
  );
}
