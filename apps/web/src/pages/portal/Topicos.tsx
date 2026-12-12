/**
 * Base dos clientes › Ajustes › Tópicos dos tutoriais (Patch 2.6). O Luan, em 10/12: "dentro dos produtos tem os tópicos […]
 * no LinePBX tem a parte de equipamento, que é um tópico, uma parte sobre o Omniboard, que é um tópico".
 *
 * Escolhe-se o produto (ou o Geral) e cuida-se da lista dele: incluir, renomear (os tutoriais acompanham), mudar a ordem (é a
 * ordem do portal) e tirar (vai para a lixeira; os tutoriais dele vão para "Outros" até restaurar). Cada ação grava na hora.
 * Quem escreve no portal (`portal.write`) mexe; os outros leem.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { NOME_SEM_TOPICO } from '@gestor/shared';
import { api } from '../../api/index.js';
import type { TopicoDoPortal } from '../../api/types.js';
import { Carregando, Confirmar, mensagemErro, useToast } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { plural } from '../../lib/format.js';
import { trocarDeLugar } from './contas.js';

const GERAL = 'geral';

export function TopicosDosTutoriais() {
  const { can } = useAuth();
  const pode = can('portal.write');
  const qc = useQueryClient();
  const toast = useToast();
  const opcoes = useQuery({ queryKey: ['portal-admin', 'opcoes'], queryFn: () => api.portalAdmin.opcoes() });
  const topicos = useQuery({ queryKey: ['portal-admin', 'topicos'], queryFn: () => api.portalAdmin.topicos() });
  const [produto, setProduto] = useState('');
  const [novo, setNovo] = useState('');
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [tirar, setTirar] = useState<TopicoDoPortal | null>(null);

  const produtos = opcoes.data?.produtos ?? [];
  const escolhido = produto || produtos[0]?.id || GERAL;
  const produtoId = escolhido === GERAL ? null : escolhido;
  const nomeDoProduto = produtoId ? produtos.find((p) => p.id === produtoId)?.nome ?? 'produto' : 'Geral';
  const lista = (topicos.data ?? []).filter((t) => t.produtoId === produtoId);

  const depois = (msg?: string) => { void qc.invalidateQueries({ queryKey: ['portal-admin'] }); if (msg) toast.push('ok', msg); };
  const erro = (e: unknown) => toast.push('erro', mensagemErro(e));
  const criar = useMutation({
    mutationFn: () => api.portalAdmin.criarTopico({ produtoId, nome: novo }),
    onSuccess: (t) => { setNovo(''); depois(`Tópico “${t.nome}” incluído.`); }, onError: erro,
  });
  const renomear = useMutation({
    mutationFn: (e: { id: string; nome: string }) => api.portalAdmin.renomearTopico(e.id, e.nome),
    onSuccess: () => { setEditando(null); depois('Tópico renomeado. Os tutoriais acompanham.'); }, onError: erro,
  });
  const ordenar = useMutation({
    mutationFn: (ids: string[]) => api.portalAdmin.ordenarTopicos({ produtoId, ids }),
    onSuccess: () => depois(), onError: (e) => { erro(e); depois(); },
  });
  const remover = useMutation({
    mutationFn: (t: TopicoDoPortal) => api.portalAdmin.removerTopico(t.id),
    onSuccess: (_r, t) => { setTirar(null); depois(`O tópico “${t.nome}” foi para a lixeira.`); }, onError: erro,
  });
  const mover = (id: string, para: -1 | 1) => ordenar.mutate(trocarDeLugar(lista.map((t) => t.id), id, para));

  return (
    <section className="card p-4 flex flex-col gap-3" id="portal-topicos">
      <div>
        <h2 className="font-display font-semibold">Tópicos dos tutoriais</h2>
        <p className="text-[12.5px] text-muted mt-0.5">
          As partes de cada produto no portal (“Equipamento”, “Campanhas”), na ordem em que aparecem para o cliente. O tutorial sem
          tópico vai para “{NOME_SEM_TOPICO}”, no fim do produto. O tópico só organiza: quem vê continua sendo o produto e o módulo.
        </p>
      </div>
      <label className="flex flex-col gap-1 max-w-[320px]">
        <span className="text-[12.5px] font-semibold text-ink-2">Produto</span>
        <select className="input" id="topicos-produto" value={escolhido} onChange={(e) => { setProduto(e.target.value); setEditando(null); }}>
          {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          <option value={GERAL}>Geral (os tutoriais de todos)</option>
        </select>
      </label>

      {topicos.isLoading || opcoes.isLoading ? <Carregando /> : !lista.length ? (
        <p className="text-[13.5px] text-muted" id="topicos-vazio">{nomeDoProduto === 'Geral' ? 'Os tutoriais gerais' : `O ${nomeDoProduto}`} ainda não tem tópicos: no portal, os tutoriais aparecem numa lista só.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line border border-line rounded-lg" id="topicos-lista">
          {lista.map((t, i) => (
            <li key={t.id} className="flex items-center gap-2 px-3 py-2 min-h-[48px]" data-topico={t.nome}>
              {editando?.id === t.id ? (
                <form className="flex flex-1 items-center gap-2 min-w-0" onSubmit={(e) => { e.preventDefault(); renomear.mutate(editando); }}>
                  <input className="input flex-1 min-w-0" autoFocus maxLength={60} value={editando.nome} aria-label="O nome do tópico"
                    onChange={(e) => setEditando({ id: t.id, nome: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditando(null); }} />
                  <button className="btn-primary btn-sm" disabled={renomear.isPending || !editando.nome.trim()}>Salvar</button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setEditando(null)}>Cancelar</button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-ink break-words">{t.nome}</span>
                    <span className="text-[12.5px] text-muted ml-2 whitespace-nowrap">{plural(t.tutoriais, 'tutorial', 'tutoriais')}</span>
                  </span>
                  {pode && (
                    <span className="flex items-center gap-0.5 shrink-0">
                      <button type="button" className="btn-ghost btn-sm px-2" title="Subir" aria-label={`Subir ${t.nome}`} disabled={i === 0 || ordenar.isPending} onClick={() => mover(t.id, -1)}><ArrowUp size={15} /></button>
                      <button type="button" className="btn-ghost btn-sm px-2" title="Descer" aria-label={`Descer ${t.nome}`} disabled={i === lista.length - 1 || ordenar.isPending} onClick={() => mover(t.id, 1)}><ArrowDown size={15} /></button>
                      <button type="button" className="btn-ghost btn-sm px-2" title="Renomear" aria-label={`Renomear ${t.nome}`} onClick={() => setEditando({ id: t.id, nome: t.nome })}><Pencil size={15} /></button>
                      <button type="button" className="btn-ghost btn-sm px-2 text-bad" title="Tirar" aria-label={`Tirar ${t.nome}`} onClick={() => setTirar(t)}><Trash2 size={15} /></button>
                    </span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {pode && (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (novo.trim()) criar.mutate(); }} id="topicos-novo">
          <input className="input flex-1 min-w-0 max-w-[320px]" placeholder={`Novo tópico ${nomeDoProduto === 'Geral' ? 'dos tutoriais gerais' : `do ${nomeDoProduto}`}`} maxLength={60}
            value={novo} onChange={(e) => setNovo(e.target.value)} aria-label="O nome do tópico novo" />
          <button className="btn-secondary btn-sm" disabled={criar.isPending || novo.trim().length < 2}><Plus size={14} /> Novo tópico</button>
        </form>
      )}

      <Confirmar open={!!tirar} onClose={() => setTirar(null)} onConfirm={() => tirar && remover.mutate(tirar)} loading={remover.isPending} perigoso
        titulo="Tirar o tópico" botao="Mandar para a lixeira"
        texto={tirar ? <>O tópico <b>{tirar.nome}</b> sai do portal. {tirar.tutoriais ? <>{plural(tirar.tutoriais, 'tutorial', 'tutoriais')} {tirar.tutoriais === 1 ? 'vai' : 'vão'} para “{NOME_SEM_TOPICO}”. </> : null}Dá para restaurar em Administração › Lixeira, e os tutoriais voltam para ele.</> : ''} />
    </section>
  );
}
