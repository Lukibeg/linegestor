/**
 * O que é só para os supervisores do cliente (Patch 2.6.6, decisão 0084). O Luan, 31/12: "na criação eu defino se ele vai ser um supervisor ou
 * n pq vai ter coisas que eu quero que apenas o supervisor receba".
 *
 *  - `CampoSupervisor`: a marca no acesso da pessoa (o Dar acesso e o Corrigir);
 *  - `QuemVe`: todo mundo com acesso ao portal ou só os supervisores — a mesma escolha no aviso e na notícia;
 *  - `SoSupervisores`: o selo do que é só para eles, nas listas da equipe.
 */
import type { ReactNode } from 'react';
import { Chip, Toggle } from '../../components/ui/index.js';

/** `semNenhum`: o cliente ainda não tem um supervisor. */
export function CampoSupervisor({ valor, onChange, semNenhum }: { valor: boolean; onChange: (v: boolean) => void; semNenhum: boolean }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer rounded-lg border border-line px-3 py-2.5" id="acesso-supervisor">
      <span className="mt-0.5"><Toggle checked={valor} onChange={onChange} /></span>
      <span className="min-w-0">
        <span className="block font-semibold text-[14px]">Supervisor</span>
        <span className="block text-[12.5px] text-muted">Recebe e vê também o que é só para supervisores.{semNenhum && !valor ? ' Este cliente ainda não tem nenhum.' : ''}</span>
      </span>
    </label>
  );
}

export const SoSupervisores = () => <Chip tone="turquesa" title="Só os supervisores dos clientes veem no portal e recebem a mensagem">só supervisores</Chip>;

/** Escolher um entre poucos: os botões lado a lado. `nao`: os que não dá para escolher agora. */
export function EscolherUm<V extends string | boolean>({ id, rotulo, opcoes, valor, onChange, nao = [] }: {
  id?: string; rotulo: string; opcoes: ReadonlyArray<readonly [V, ReactNode]>; valor: V; onChange: (v: V) => void; nao?: readonly V[];
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={rotulo} id={id}>
      {opcoes.map(([v, nome]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={valor === v} disabled={nao.includes(v)} onClick={() => onChange(v)} data-valor={String(v)}
          className={`rounded-lg border px-3 py-1.5 text-[13px] disabled:opacity-50 disabled:cursor-not-allowed ${valor === v ? 'border-accent bg-accent-soft text-accent-ink font-semibold' : 'border-line-strong text-ink-2 hover:bg-surface-2'}`}>{nome}</button>
      ))}
    </div>
  );
}

/** `travado`: só para eles, sem escolha (a notícia que o aviso leva já é só para supervisores). */
export const QuemVe = ({ id, so, onChange, travado = false }: { id: string; so: boolean; onChange: (so: boolean) => void; travado?: boolean }) => (
  <EscolherUm id={id} rotulo="Quem vê" opcoes={[[false, 'Todo mundo com acesso ao portal'], [true, 'Só os supervisores']]} valor={so} onChange={onChange} nao={travado ? [false] : []} />
);
