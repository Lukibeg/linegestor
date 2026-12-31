/**
 * Quem viu uma notícia ou um aviso, e quem ainda não (Patch 2.6.6, decisão 0082). O pedido do Luan (31/12): "nas noticias eu consigo ter um
 * relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou". As duas listas são de pessoas com acesso ao
 * portal: "seja por usuário e n por empresa", "apenas os usuários que tem acesso ao portal e ainda n visualizaram". No que é só para
 * supervisores (decisão 0084), as listas são só deles.
 *
 * Abre da lista das notícias, da página da notícia e da linha do aviso. O botão de baixo manda a mensagem só para quem falta: com um aviso
 * no ar, é ele que vai de novo (`MandarAviso.tsx`); na notícia que ainda não tem um, abre o Novo aviso já com ela e com essa opção marcada.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import type { QuemViu, TipoDeArtigoDoPortal } from '@gestor/shared';
import { api } from '../../api/index.js';
import { Abas, Carregando, Chip, mensagemErro, Modal } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { data, plural } from '../../lib/format.js';
import { quantosJaViram, SEM_WHATSAPP } from './contas.js';
import { SoSupervisores } from './Supervisores.js';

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
  const mandar = d && d.naoViram.length > 0 && pode ? enderecoDeMandar(o, d.avisoId) : null;
  return (
    <Modal open onClose={onFechar} largura="max-w-2xl" titulo={<span className="min-w-0">{o.tipo === 'noticia' ? 'Quem viu a notícia' : 'Quem viu o aviso'} {d?.soSupervisores && <SoSupervisores />}{d && <span className="block text-[12.5px] font-normal text-muted">{d.titulo}</span>}</span>}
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
  const de = d.viram.length + d.naoViram.length;
  const semWhatsApp = d.naoViram.some((f) => !f.whatsapp);
  const nome = (texto: string, n: number) => <span className="inline-flex items-center gap-1.5">{texto} <span className="tnum text-muted">{n}</span></span>;
  return (
    <div className="flex flex-col gap-4" id="quem-viu" data-lista={aba}>
      <div>
        <p className="text-[14px] font-semibold">{quantosJaViram({ pessoas: d.viram.length, de }, d.soSupervisores)}</p>
        {de > 0 && (
          <div className="h-2 mt-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
            <div className="h-full rounded-full bg-ok" style={{ width: `${(d.viram.length / de) * 100}%` }} />
          </div>
        )}
      </div>
      {/* (as abas já têm o espaço de baixo delas) */}
      <div className="-mb-4"><Abas abas={[{ id: 'viram', label: nome('Já viram', d.viram.length) }, { id: 'faltam', label: nome('Ainda não viram', d.naoViram.length) }]} atual={aba} onChange={setAba} /></div>
      {aba === 'viram' ? (d.viram.length ? (
        <ul className="divide-y divide-line border border-line rounded-lg" aria-label="Já viram">
          {d.viram.map((v) => (
            <li key={v.login} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
              <Pessoa nome={v.nome} cliente={v.cliente} />
              <span className="text-[12.5px] text-muted tnum" title={`A primeira vez: ${data(v.primeira, true)}`}>{v.vezes === 1 ? `em ${data(v.ultima, true)}` : `${plural(v.vezes, 'vez', 'vezes')}, a última em ${data(v.ultima, true)}`}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-[13.5px] text-muted">Ninguém {o.tipo === 'noticia' ? 'abriu esta notícia' : 'viu este aviso'} ainda.</p>) : d.naoViram.length ? (
        <>
          <ul className="divide-y divide-line border border-line rounded-lg" aria-label="Ainda não viram">
            {d.naoViram.map((f) => (
              <li key={f.login} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2" data-falta={f.nome}>
                <Pessoa nome={f.nome} cliente={f.cliente} />
                {!f.whatsapp && <Chip tone="signal">sem WhatsApp</Chip>}
              </li>
            ))}
          </ul>
          {semWhatsApp && <p className="text-[12.5px] text-ink-2">Quem está sem WhatsApp não recebe a mensagem por lá. <Link className="link" to={SEM_WHATSAPP}>Pôr o WhatsApp nos acessos</Link></p>}
        </>
      ) : <p className="text-[13.5px] text-muted">{quantosJaViram({ pessoas: d.viram.length, de }, d.soSupervisores)}.</p>}
      <p className="text-[12px] text-muted">
        {oQueConta(o)} A equipe não aparece aqui.
        {d.semAcesso.length > 0 && <> {d.semAcesso.length === 1 ? 'Um cliente não tem' : `${d.semAcesso.length} clientes não têm`} {d.soSupervisores ? 'supervisor' : 'ninguém com acesso ao portal'} e {d.semAcesso.length === 1 ? 'não entra' : 'não entram'} na conta. <Link className="link" to="/portal-do-cliente?aba=acessos">{d.soSupervisores ? 'Marcar nos acessos' : 'Criar os acessos'}</Link></>}
      </p>
    </div>
  );
}

const Pessoa = ({ nome, cliente }: { nome: string; cliente: string }) => (
  <span className="min-w-0 flex-1 basis-[200px]"><span className="font-medium">{nome}</span> <span className="text-muted text-[13px]">· {cliente}</span></span>
);
