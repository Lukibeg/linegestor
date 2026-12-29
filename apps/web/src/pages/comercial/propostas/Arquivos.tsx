/**
 * Os arquivos das propostas, nas telas que mostram: a lista das versões (a ficha e a feita fora), a linha de um arquivo (ver o
 * PDF na tela e baixar) e a janela que mostra o PDF. Usados na ficha, na conversa com a IA, na feita fora e na parte Propostas
 * do card (2.6.1). No 2.6.5, quem mexe na proposta troca o arquivo de uma versão pelo dele (`Substituir.tsx`).
 */
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { AlertTriangle, Download, Eye, FileText, Replace, Undo2 } from 'lucide-react';
import type { ArquivoDaProposta, Proposta, VersaoDaProposta } from '@gestor/shared';
import { IS_DEMO, logoSrc } from '../../../api/index.js';
import { Carregando, Modal } from '../../../components/ui/index.js';
import { enderecoParaBaixar, quandoDaProposta, tamanhoDoArquivo } from './comum.js';
import { JanelaDeSubstituir, VoltarAoOriginal, type AlvoDaTroca } from './Substituir.js';

const LeitorDePdf = lazy(() => import('../../../components/LeitorDePdf.js'));

/** Um arquivo: o ícone, o nome, o tamanho, o Ver (o PDF) e o Baixar; embaixo, se a pessoa pôs o dela no lugar, quem e quando. */
export function LinhaDoArquivo({ a, ver, children }: { a: ArquivoDaProposta; ver: (a: ArquivoDaProposta) => void; children?: ReactNode }) {
  return (
    <li className="min-w-0">
      <div className="flex items-center gap-2 text-[12.5px] min-w-0">
        <FileText size={14} className={`shrink-0 ${a.tipo === 'pdf' ? 'text-bad' : 'text-accent'}`} aria-hidden />
        <span className="min-w-0 flex-1 truncate" title={a.nome}>{a.nome}</span>
        <span className="text-muted tabular-nums shrink-0">{tamanhoDoArquivo(a.bytes)}</span>
        {a.tipo === 'pdf' && <button type="button" className="btn-ghost btn-xs px-1.5" onClick={() => ver(a)} title={`Ver ${a.nome}`} aria-label={`Ver ${a.nome}`}><Eye size={14} /></button>}
        <a className="btn-ghost btn-xs px-1.5" href={enderecoParaBaixar(a)} download={a.nome} title={`Baixar ${a.nome}`} aria-label={`Baixar ${a.nome}`}><Download size={14} /></a>
      </div>
      {a.troca && (
        <p className="pl-[22px] text-[11.5px] text-signal" title={`O arquivo enviado se chamava "${a.troca.enviado}"`} data-trocado="">
          Trocado{a.troca.por ? ` por ${a.troca.por}` : ''} em {quandoDaProposta(a.troca.em)}
        </p>
      )}
      {children}
    </li>
  );
}

/** As versões, da última para a primeira, com os arquivos de cada uma. `mexer`: quem pode trocar o arquivo de uma versão (2.6.5). */
export function Versoes({ versoes, ver, feitaFora = false, mexer }: {
  versoes: VersaoDaProposta[]; ver: (a: ArquivoDaProposta) => void; feitaFora?: boolean; mexer?: { proposta: Proposta; onMudou: (p: Proposta) => void };
}) {
  const [trocando, setTrocando] = useState<AlvoDaTroca | null>(null);
  const [voltando, setVoltando] = useState<AlvoDaTroca | null>(null);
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
              {v.arquivos.map((a) => (
                <LinhaDoArquivo key={a.id} a={a} ver={ver}>
                  {mexer && (
                    <div className="flex flex-wrap items-center gap-x-1 pl-[13px]">
                      <button type="button" className="btn-ghost btn-xs" onClick={() => setTrocando({ versao: v, arquivo: a })} data-substituir={v.n}
                        title="Pôr no lugar um arquivo seu (o que você mudou noutro lugar)"><Replace size={13} aria-hidden /> {a.troca ? 'Trocar de novo' : 'Substituir'}</button>
                      {a.troca && <button type="button" className="btn-ghost btn-xs" onClick={() => setVoltando({ versao: v, arquivo: a })} data-voltar={v.n}><Undo2 size={13} aria-hidden /> Voltar ao original</button>}
                    </div>
                  )}
                </LinhaDoArquivo>
              ))}
            </ul>
            {!feitaFora && <p className="text-[11px] text-muted mt-1 font-mono">gerador {v.gerador}</p>}
          </li>
        ))}
      </ol>
      {mexer && trocando && <JanelaDeSubstituir proposta={mexer.proposta} alvo={trocando} onMudou={mexer.onMudou} onFechar={() => setTrocando(null)} />}
      {mexer && voltando && <VoltarAoOriginal proposta={mexer.proposta} alvo={voltando} onMudou={mexer.onMudou} onFechar={() => setVoltando(null)} />}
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
