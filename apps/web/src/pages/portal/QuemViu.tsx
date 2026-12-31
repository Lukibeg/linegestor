/**
 * Quem viu uma notícia ou um aviso, e quem ainda não (Patch 2.6.6, decisão 0082). O pedido do Luan (31/12): "nas noticias eu consigo ter um
 * relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou".
 *
 * Abre da lista das notícias, da página da notícia e da linha do aviso. O botão de baixo manda a mensagem só para quem falta: com um aviso
 * no ar, é ele que vai de novo (`MandarAviso.tsx`); na notícia que ainda não tem um, abre o Novo aviso já com ela e com essa opção marcada.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import type { FaltaVerNoCliente, QuemViu, TipoDeArtigoDoPortal } from '@gestor/shared';
import { api } from '../../api/index.js';
import { Abas, Carregando, Chip, mensagemErro, Modal } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { data, plural } from '../../lib/format.js';
import { quantosJaViram } from './contas.js';

/** Do que é o relatório: uma notícia, ou um aviso (`levaA`: a notícia ou o tutorial que o link dele abre). */
export type DoQueE = { tipo: 'noticia'; id: string; numero: number } | { tipo: 'aviso'; id: string; levaA: TipoDeArtigoDoPortal | null };

/** O que conta como visto, no pé da janela. */
function oQueConta(o: DoQueE): string {
  if (o.tipo === 'noticia') return 'Conta quem abriu a notícia no portal, com o login de cliente.';
  if (o.levaA) return `Este aviso leva a ${o.levaA === 'noticia' ? 'uma notícia: conta quem abriu a notícia' : 'um tutorial: conta quem abriu o tutorial'} no portal, com o login de cliente.`;
  return 'Conta quem abriu o aviso no portal, com o login de cliente, ou leu na faixa do alto e fechou.';
}

const enderecoDeMandar = (o: DoQueE, avisoId: string | null) => (avisoId ? `/portal-do-cliente?aba=avisos&mandar=${encodeURIComponent(avisoId)}`
  : o.tipo === 'noticia' ? `/portal-do-cliente?aba=avisos&novidade=${encodeURIComponent(o.id)}&so=nao-viram` : null);

export function JanelaQuemViu({ o, onFechar }: { o: DoQueE; onFechar: () => void }) {
  const pode = useAuth().can('portal.write');
  // sempre a de agora: a lista muda enquanto os clientes abrem
  const q = useQuery({ queryKey: ['portal-admin', 'quem-viu', o.tipo, o.id], queryFn: () => (o.tipo === 'noticia' ? api.portalAdmin.quemViuOArtigo(o.numero) : api.portalAdmin.quemViuOAviso(o.id)), staleTime: 0 });
  const d = q.data;
  const mandar = d && d.pessoasQueFaltam > 0 && pode ? enderecoDeMandar(o, d.avisoId) : null;
  return (
    <Modal open onClose={onFechar} largura="max-w-2xl" titulo={<span className="min-w-0">{o.tipo === 'noticia' ? 'Quem viu a notícia' : 'Quem viu o aviso'}{d && <span className="block text-[12.5px] font-normal text-muted">{d.titulo}</span>}</span>}
      rodape={<>
        <button type="button" className="btn-secondary" onClick={onFechar}>Fechar</button>
        {mandar && <Link className="btn-primary" id="quem-viu-mandar" to={mandar} onClick={onFechar}><Send size={15} /> Mandar para quem ainda não viu</Link>}
      </>}>
      {q.isLoading ? <Carregando /> : q.isError || !d ? <p className="text-bad text-sm">{mensagemErro(q.error)}</p> : <Listas o={o} d={d} />}
    </Modal>
  );
}

function Listas({ o, d }: { o: DoQueE; d: QuemViu }) {
  const [aba, setAba] = useState<'viram' | 'faltam'>(d.viram.length ? 'viram' : 'faltam');
  const semAcesso = d.naoViram.filter((c) => !c.temAcesso).length;
  const temValePor = aba === 'viram' && d.viram.some((v) => v.valePor.length > 0);
  const nome = (texto: string, n: number) => <span className="inline-flex items-center gap-1.5">{texto} <span className="tnum text-muted">{n}</span></span>;
  return (
    <div className="flex flex-col gap-4" id="quem-viu" data-lista={aba}>
      <div>
        <p className="text-[14px]"><b className="font-semibold">{quantosJaViram({ clientes: d.clientesQueViram, de: d.clientes })}</b>{d.clientes > 1 && <span className="text-muted"> (basta uma pessoa de lá ter aberto)</span>}</p>
        {d.clientes > 0 && (
          <div className="h-2 mt-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
            <div className="h-full rounded-full bg-ok" style={{ width: `${(d.clientesQueViram / d.clientes) * 100}%` }} />
          </div>
        )}
      </div>
      {/* (as abas já têm o espaço de baixo delas) */}
      <div className="-mb-4"><Abas abas={[{ id: 'viram', label: nome('Já viram', d.viram.length) }, { id: 'faltam', label: nome('Ainda não viram', d.pessoasQueFaltam) }]} atual={aba} onChange={setAba} /></div>
      {aba === 'viram' ? (d.viram.length ? (
        <ul className="divide-y divide-line border border-line rounded-lg" aria-label="Já viram">
          {d.viram.map((v) => (
            <li key={v.login} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
              <span className="min-w-0 flex-1 basis-[200px]"><span className="font-medium">{v.nome}</span> <span className="text-muted text-[13px]">· {v.cliente}</span></span>
              <span className="text-[12.5px] text-muted tnum" title={`A primeira vez: ${data(v.primeira, true)}`}>{v.vezes === 1 ? `em ${data(v.ultima, true)}` : `${plural(v.vezes, 'vez', 'vezes')}, a última em ${data(v.ultima, true)}`}</span>
              {v.valePor.length > 0 && <span className="w-full text-[12.5px] text-ink-2">Vale também por {v.valePor.join(', ')}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="text-[13.5px] text-muted">Ninguém dos clientes {o.tipo === 'noticia' ? 'abriu esta notícia' : 'viu este aviso'} ainda.</p>) : (
        <>
          {semAcesso > 0 && (
            <p className="text-[13px] text-signal" id="quem-viu-sem-acesso">
              {semAcesso === 1 ? 'Um destes clientes não tem' : `${semAcesso} destes clientes não têm`} ninguém com acesso ao portal: quem é de lá recebe o link, mas não consegue entrar. <Link className="link" to="/portal-do-cliente?aba=acessos">Criar os acessos</Link>
            </p>
          )}
          {d.naoViram.length ? (
            <ul className="divide-y divide-line border border-line rounded-lg" aria-label="Ainda não viram">
              {d.naoViram.map((c) => <Falta key={c.clienteId} c={c} />)}
            </ul>
          ) : <p className="text-[13.5px] text-muted">{d.clientes ? 'Todos os contatos já viram.' : 'Nenhum cliente da base neste público.'}</p>}
        </>
      )}
      <p className="text-[12px] text-muted">
        {oQueConta(o)} A equipe não aparece aqui.
        {temValePor && ' “Vale também por”: quem usa o login da empresa (como o da Recepção) ou tem o mesmo WhatsApp ou e-mail de quem já viu, e por isso não recebe de novo.'}
      </p>
    </div>
  );
}

function Falta({ c }: { c: FaltaVerNoCliente }) {
  return (
    <li className="px-3 py-2 min-w-0" data-falta={c.cliente}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{c.cliente}</span>
        {!c.temAcesso && <Chip tone="signal">ninguém com acesso ao portal</Chip>}
        {c.outraViu && <Chip tone="muted">outra pessoa de lá já viu</Chip>}
      </div>
      <p className="text-[13px] text-ink-2">{c.pessoas.length ? c.pessoas.join(', ') : <span className="text-muted">Sem contato cadastrado: não há para quem mandar.</span>}</p>
    </li>
  );
}
