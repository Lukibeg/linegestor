/**
 * Base dos clientes › Ajustes › Ícones dos produtos (Patch 2.6.4, decisão 0078). O Luan, em 23/12, em cima do "L" e do "V" da
 * Minha empresa: "eu quero poder alterar o inone dos produtos dentro do painel do cliente".
 *
 * Cada produto do catálogo com o quadradinho que o cliente vê. Escolher (ou arrastar) uma imagem grava na hora, para todos os
 * clientes; `lib/icone.ts` recorta a sobra e deixa a imagem quadrada antes de mandar. Sem imagem, o portal mostra a primeira letra.
 * Quem administra troca; a equipe vê.
 */
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Trash2 } from 'lucide-react';
import { api, logoSrc } from '../../api/index.js';
import type { ProdutoComIcone } from '../../api/types.js';
import { Carregando, Confirmar, IconeDoProduto, mensagemErro, Spinner, useToast } from '../../components/ui/index.js';
import { prepararIcone } from '../../lib/icone.js';

const CHAVE = ['portal-admin', 'icones'] as const;

export function IconesDosProdutos({ pode }: { pode: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const lista = useQuery({ queryKey: CHAVE, queryFn: () => api.portalAdmin.icones() });
  const [tirar, setTirar] = useState<ProdutoComIcone | null>(null);
  const [emCima, setEmCima] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const alvo = useRef<ProdutoComIcone | null>(null);

  const mudou = (novo: ProdutoComIcone) => {
    qc.setQueryData<ProdutoComIcone[]>(CHAVE, (x) => x?.map((p) => (p.id === novo.id ? novo : p)));
    void qc.invalidateQueries({ queryKey: ['portal'] });
  };
  const erro = (e: unknown) => toast.push('erro', mensagemErro(e));
  const guardar = useMutation({
    mutationFn: async ({ p, arquivo }: { p: ProdutoComIcone; arquivo: File }) => api.portalAdmin.guardarIcone(p.id, await prepararIcone(arquivo, p.cor)),
    onSuccess: (novo) => { mudou(novo); toast.push('ok', `Ícone do ${novo.nome} trocado no portal`); }, onError: erro,
  });
  const remover = useMutation({
    mutationFn: (p: ProdutoComIcone) => api.portalAdmin.tirarIcone(p.id),
    onSuccess: (novo) => { setTirar(null); mudou(novo); toast.push('ok', `O ${novo.nome} voltou a mostrar a letra`); }, onError: erro,
  });
  const usar = (p: ProdutoComIcone | null, arquivo?: File | null) => { if (p && arquivo && !guardar.isPending) guardar.mutate({ p, arquivo }); };

  return (
    <section className="card p-4 flex flex-col gap-3" id="portal-icones">
      <div>
        <h2 className="font-display font-semibold">Ícones dos produtos</h2>
        <p className="text-[12.5px] text-muted mt-0.5">Como cada produto aparece no portal do cliente. Sem imagem, fica a primeira letra.</p>
      </div>
      {lista.isLoading ? <Carregando /> : lista.isError ? <p className="text-bad text-sm">{mensagemErro(lista.error)}</p> : (
        <ul className="flex flex-col divide-y divide-line border border-line rounded-lg overflow-hidden">
          {lista.data!.map((p) => (
            <li key={p.id} data-produto={p.nome} data-com-icone={p.icone ? '' : undefined}
              className={`flex items-center gap-3 px-3 py-2 ${emCima === p.id ? 'bg-accent-soft' : ''}`}
              onDragOver={pode ? (e) => { e.preventDefault(); setEmCima(p.id); } : undefined}
              onDragLeave={pode ? () => setEmCima(null) : undefined}
              onDrop={pode ? (e) => { e.preventDefault(); setEmCima(null); usar(p, e.dataTransfer.files?.[0]); } : undefined}>
              <IconeDoProduto src={logoSrc(p.icone)} nome={p.nome} cor={p.cor} />
              <span className="min-w-0 flex-1 font-medium text-[14px] text-ink break-words">{p.nome}</span>
              {pode && (
                <span className="flex items-center gap-0.5 shrink-0">
                  <button type="button" className="btn-secondary btn-sm" disabled={guardar.isPending} aria-label={`${p.icone ? 'Trocar' : 'Escolher'} o ícone do ${p.nome}`}
                    onClick={() => { alvo.current = p; campo.current?.click(); }}>
                    {guardar.isPending && guardar.variables?.p.id === p.id ? <Spinner /> : <ImagePlus size={14} aria-hidden />} {p.icone ? 'Trocar' : 'Escolher'}
                  </button>
                  {p.icone && <button type="button" className="btn-ghost btn-sm px-2 text-bad" title="Tirar" aria-label={`Tirar o ícone do ${p.nome}`} onClick={() => setTirar(p)}><Trash2 size={15} /></button>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[12.5px] text-muted">{pode ? 'Uma imagem quadrada, só com o símbolo, fica melhor. A troca vale na hora.' : 'Só quem administra o sistema troca.'}</p>
      <input ref={campo} type="file" accept="image/*" className="hidden" data-campo-icone onChange={(e) => { usar(alvo.current, e.target.files?.[0]); e.target.value = ''; }} />
      <Confirmar open={!!tirar} onClose={() => setTirar(null)} onConfirm={() => tirar && remover.mutate(tirar)} loading={remover.isPending} perigoso
        titulo="Tirar o ícone" botao="Tirar" texto={<>No portal, o <b>{tirar?.nome}</b> volta a mostrar a primeira letra. A imagem não fica guardada: para voltar com ela, escolha o arquivo de novo.</>} />
    </section>
  );
}
