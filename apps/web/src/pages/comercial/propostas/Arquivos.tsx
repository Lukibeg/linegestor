/**
 * Os arquivos das propostas, nas telas que mostram: a lista das versões (a ficha e a feita fora), a linha de um arquivo (ver o
 * PDF na tela e baixar) e a janela que mostra o PDF. Usados na ficha, na conversa com a IA, na feita fora e na parte Propostas
 * do card (2.6.1).
 */
import { lazy, Suspense } from 'react';
import { AlertTriangle, Download, Eye, FileText } from 'lucide-react';
import type { ArquivoDaProposta, VersaoDaProposta } from '@gestor/shared';
import { IS_DEMO, logoSrc } from '../../../api/index.js';
import { Carregando, Modal } from '../../../components/ui/index.js';
import { enderecoParaBaixar, quandoDaProposta, tamanhoDoArquivo } from './comum.js';

const LeitorDePdf = lazy(() => import('../../../components/LeitorDePdf.js'));

/** Um arquivo: o ícone, o nome, o tamanho, o Ver (o PDF) e o Baixar. */
export function LinhaDoArquivo({ a, ver }: { a: ArquivoDaProposta; ver: (a: ArquivoDaProposta) => void }) {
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

/** As versões, da última para a primeira, com os arquivos de cada uma. */
export function Versoes({ versoes, ver, feitaFora = false }: { versoes: VersaoDaProposta[]; ver: (a: ArquivoDaProposta) => void; feitaFora?: boolean }) {
  return (
    <section className="card p-4 flex flex-col gap-3" aria-labelledby="proposta-h-versoes" id="proposta-versoes">
      <h2 id="proposta-h-versoes" className="font-display text-[15px] font-semibold">Versões</h2>
      <ol className="flex flex-col gap-3">
        {versoes.map((v, i) => (
          <li key={v.id} className={i ? 'border-t border-line pt-3' : ''} data-versao={v.n}>
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-semibold text-ink">v{v.n}{i === 0 && <span className="chip bg-ok-soft text-ok ml-1.5 py-0 text-[11px]">a última</span>}</span>
              <span className="text-muted">{quandoDaProposta(v.em)}{v.por ? ` · ${v.por}` : ''}</span>
            </div>
            {(v.resumo.total_mensal || v.resumo.ativacao) && (
              <p className="text-[12.5px] text-muted mt-0.5">{v.resumo.total_mensal && <>{v.resumo.total_mensal}/mês</>}{v.resumo.ativacao && <> · ativação {v.resumo.ativacao}</>}</p>
            )}
            {v.layoutAntigo && (
              <p className="text-[12.5px] text-signal font-semibold mt-1 flex gap-1.5"><AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden /> O contrato saiu no layout do Word (o Chrome falhou no servidor). Gere de novo; se repetir, avise o suporte.</p>
            )}
            <ul className="flex flex-col gap-1 mt-1.5">
              {v.arquivos.map((a) => <LinhaDoArquivo key={a.id} a={a} ver={ver} />)}
            </ul>
            {!feitaFora && <p className="text-[11px] text-muted mt-1 font-mono">gerador {v.gerador}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** O PDF na tela (o leitor do Gestão), com o Baixar. */
export function JanelaDoPdf({ arquivo, onFechar, aviso }: { arquivo: ArquivoDaProposta; onFechar: () => void; aviso?: string }) {
  return (
    <Modal open onClose={onFechar} largura="max-w-4xl" titulo={arquivo.nome}
      rodape={<a className="btn-secondary" href={enderecoParaBaixar(arquivo)} download={arquivo.nome}><Download size={15} aria-hidden /> Baixar</a>}>
      {IS_DEMO && aviso && <p className="text-[12.5px] text-muted mb-2">{aviso}</p>}
      <Suspense fallback={<Carregando />}>
        <LeitorDePdf id={arquivo.id} nome={arquivo.nome} carregar={() => fetch(logoSrc(arquivo.url)!, { credentials: 'include' }).then((r) => { if (!r.ok) throw new Error('Não deu para abrir o PDF.'); return r.arrayBuffer(); })} />
      </Suspense>
    </Modal>
  );
}
