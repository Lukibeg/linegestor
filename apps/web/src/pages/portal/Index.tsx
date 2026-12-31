/**
 * Portal do cliente — o lado da equipe (Patch 1.8, decisão 0040).
 *
 *  - Tutoriais: o passo a passo que os clientes veem (texto, prints, vídeos e arquivos), cada um de
 *    um produto (ou módulo) ou "Geral". Copiar o link ou mandar pelo WhatsApp sai daqui.
 *  - Notícias (08/12): as novidades e as matérias que a equipe publica, com o mesmo editor. Cada uma diz quem dos clientes já abriu e quem
 *    ainda não, e manda a mensagem só para quem falta (2.6.6, `QuemViu.tsx`). Pode ser só para os supervisores (2.6.6, `Supervisores.tsx`).
 *  - Avisos (2.5): a faixa no alto do portal e, quando marcado, o mesmo aviso por e-mail e pelo WhatsApp, com um link que abre dentro do
 *    portal, com login (2.6.6): o do aviso ou o de uma notícia.
 *  - Acessos: quem da empresa de cada cliente pode entrar (o login e a senha que o suporte cria, 1.9; o bloqueio) e quem é supervisor (2.6.6).
 *  - Uso (2.5): quem entrou, o que os clientes procuraram e não acharam, e os tutoriais que não resolvem.
 *  - Ajustes: o nome do portal, o contato do suporte, o que o portal mostra, o e-mail de envio e o espaço usado.
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Eye, ExternalLink, Megaphone, MessageCircle, Pencil, Plus, Search, Star, Users, X } from 'lucide-react';
import { linkWhatsApp, mensagemDoTutorial, type TipoDeArtigoDoPortal } from '@gestor/shared';
import { api, IS_DEMO } from '../../api/index.js';
import type { TutorialNaLista } from '../../api/types.js';
import { Pagina } from '../../components/layout/AppShell.js';
import { Abas, Carregando, Chip, mensagemErro, Paginacao, Vazio, useToast } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { relativo } from '../../lib/format.js';
import { linkDoPortal } from '../../portal/Corpo.js';
import { EtiquetaProduto } from '../../portal/comum.js';
import { Trecho } from '../base/partes.js';
import { AcessosDoPortal } from './Acessos.js';
import { AjustesDoPortal } from './AjustesDoPortal.js';
import { AvisosDoPortal } from './Avisos.js';
import { JanelaQuemViu } from './QuemViu.js';
import { SoSupervisores } from './Supervisores.js';
import { UsoDoPortal } from './Uso.js';

const ABAS = ['tutoriais', 'noticias', 'avisos', 'acessos', 'uso', 'ajustes'] as const;
type Aba = (typeof ABAS)[number];
const POR_PAGINA = 30;

export function PortalDaEquipe() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const aba = ((ABAS as readonly string[]).includes(sp.get('aba') ?? '') ? sp.get('aba') : 'tutoriais') as Aba;
  return (
    <Pagina
      titulo="Base dos clientes"
      sub="O portal do cliente: os tutoriais e as notícias que os clientes veem, os avisos, quem da empresa deles pode entrar e o que eles fazem por lá."
      acoes={<>
        {/* na prévia o portal abre aqui mesmo (outra aba começaria a demonstração do zero) */}
        <a className="btn-secondary" href={IS_DEMO ? '#/portal' : '/portal'} target={IS_DEMO ? undefined : '_blank'} rel="noreferrer" title="Entre com o seu e-mail e a sua senha do Gestor"><ExternalLink size={15} /> Abrir o portal</a>
        {can('portal.write') && (aba === 'noticias'
          ? <button className="btn-primary" id="noticia-nova" onClick={() => navigate('/portal-do-cliente/novo?tipo=noticia')}><Plus size={15} /> Nova notícia</button>
          : <button className="btn-primary" onClick={() => navigate('/portal-do-cliente/novo')}><Plus size={15} /> Novo tutorial</button>)}
      </>}
    >
      <Abas atual={aba} onChange={(a) => setSp(a === 'tutoriais' ? {} : { aba: a }, { replace: true })} abas={[
        { id: 'tutoriais', label: 'Tutoriais' }, { id: 'noticias', label: 'Notícias' }, { id: 'avisos', label: 'Avisos' }, { id: 'acessos', label: 'Acessos' }, { id: 'uso', label: 'Uso' }, { id: 'ajustes', label: 'Ajustes' },
      ]} />
      {aba === 'tutoriais' && <Tutoriais key="tutoriais" tipo="tutorial" />}
      {aba === 'noticias' && <Tutoriais key="noticias" tipo="noticia" />}
      {aba === 'avisos' && <AvisosDoPortal />}
      {aba === 'acessos' && <AcessosDoPortal />}
      {aba === 'uso' && <UsoDoPortal />}
      {aba === 'ajustes' && <AjustesDoPortal />}
    </Pagina>
  );
}

// ---------- os tutoriais ----------

/** Copiar o link e mandar pelo WhatsApp (a mensagem já vai pronta; o contato, você escolhe). */
export function MandarTutorial({ t, pequeno = false }: { t: { titulo: string; caminho: string; tipo?: TipoDeArtigoDoPortal }; pequeno?: boolean }) {
  const toast = useToast();
  const link = linkDoPortal(t.caminho);
  const noticia = t.tipo === 'noticia';
  const mensagem = noticia ? `Olá! Saiu uma novidade no portal: *${t.titulo}*\n${link}` : mensagemDoTutorial(t.titulo, link);
  const copiar = async () => { try { await navigator.clipboard.writeText(link); toast.push('ok', noticia ? 'Link da notícia copiado' : 'Link do tutorial copiado'); } catch { toast.push('erro', 'Não deu para copiar.'); } };
  const classe = pequeno ? 'btn-ghost btn-sm' : 'btn-secondary';
  return (
    <>
      <button type="button" className={classe} onClick={copiar} title={link}><Copy size={14} /> Copiar link</button>
      <a className={classe} href={linkWhatsApp(mensagem)} target="_blank" rel="noreferrer" title="Abre o WhatsApp com a mensagem pronta"><MessageCircle size={14} /> WhatsApp</a>
    </>
  );
}

/** Publicada, a novidade vira um aviso para os clientes (2.6.6): abre o Novo aviso já com ela, e o link da mensagem mostra ela inteira. */
export function AvisarOsClientes({ t, pequeno = false }: { t: { id: string; soSupervisores: boolean }; pequeno?: boolean }) {
  return <Link className={pequeno ? 'btn-ghost btn-sm' : 'btn-secondary'} to={`/portal-do-cliente?aba=avisos&novidade=${encodeURIComponent(t.id)}`} title="Um aviso no portal, por e-mail e pelo WhatsApp, com o link desta novidade"><Megaphone size={14} /> Avisar os {t.soSupervisores ? 'supervisores' : 'clientes'}</Link>;
}

/** A lista dos tutoriais ou das notícias (08/12): a mesma tela, com as palavras de cada um. */
function Tutoriais({ tipo }: { tipo: TipoDeArtigoDoPortal }) {
  const noticia = tipo === 'noticia';
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const q = sp.get('q') ?? '';
  const produto = sp.get('produto') ?? '';
  const situacao = sp.get('situacao') ?? 'todos';
  const page = Number(sp.get('p') ?? 1);
  const [texto, setTexto] = useState(q);
  const mudar = (o: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(o)) { if (!v) n.delete(k); else n.set(k, v); }
    if (!('p' in o)) n.delete('p');
    setSp(n, { replace: true });
  };
  useEffect(() => {
    if (texto === q) return;
    const t = setTimeout(() => mudar({ q: texto.trim() || null }), 250);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  const opcoes = useQuery({ queryKey: ['portal-admin', 'opcoes'], queryFn: () => api.portalAdmin.opcoes(), staleTime: 5 * 60_000 });
  const lista = useQuery({
    queryKey: ['portal-admin', 'tutoriais', tipo, q, produto, situacao, page],
    queryFn: () => api.portalAdmin.tutoriais({ tipo, q: q || undefined, produto: produto || undefined, situacao, page, pageSize: POR_PAGINA }),
    placeholderData: (a) => a,
  });
  const pode = can('portal.write');

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[240px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pl-9" id="busca-portal" placeholder={noticia ? 'Procurar notícia (título, texto)' : 'Procurar tutorial (título, texto)'} value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
          {texto && <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 btn-ghost btn-sm px-1.5 text-muted" onClick={() => setTexto('')} aria-label="Limpar a busca"><X size={14} /></button>}
        </label>
        <select className="input w-auto" aria-label="Produto" value={produto} onChange={(e) => mudar({ produto: e.target.value || null })}>
          <option value="">Todos os produtos</option>
          <option value="geral">Geral (todos os clientes)</option>
          {opcoes.data?.produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
        <div className="flex rounded-lg border border-line overflow-hidden" role="group" aria-label="Situação">
          {([['todos', 'Todos'], ['publicados', 'Publicados'], ['rascunhos', 'Rascunhos']] as const).map(([v, nome]) => (
            <button key={v} type="button" aria-pressed={situacao === v} onClick={() => mudar({ situacao: v === 'todos' ? null : v })}
              className={`px-3 py-1.5 text-[13px] ${situacao === v ? 'bg-accent-soft text-accent-ink font-semibold' : 'text-muted hover:bg-surface-2'}`}>{nome}</button>
          ))}
        </div>
      </div>

      {lista.isLoading ? <Carregando /> : lista.isError ? <p className="text-bad text-sm">{mensagemErro(lista.error)}</p> : !lista.data?.items.length ? (
        <Vazio
          titulo={q || produto || situacao !== 'todos' ? (noticia ? 'Nenhuma notícia com esse filtro' : 'Nenhum tutorial com esse filtro') : noticia ? 'Nenhuma notícia ainda' : 'Nenhum tutorial ainda'}
          texto={q || produto ? 'Tire o filtro ou procure com outras palavras.'
            : noticia ? 'A notícia aparece no Início do portal: uma novidade de produto, o horário de fim de ano, uma matéria. As três mais recentes ficam à vista.'
              : 'Comece pelas dúvidas que mais chegam no suporte: transferir ligação, usar o ramal no celular, ouvir a gravação.'}
          acao={pode ? <button className="btn-primary" onClick={() => navigate(noticia ? '/portal-do-cliente/novo?tipo=noticia' : '/portal-do-cliente/novo')}><Plus size={15} /> {noticia ? 'Escrever uma notícia' : 'Escrever um tutorial'}</button> : undefined}
        />
      ) : (
        <>
          <p className="text-[12.5px] text-muted tnum">{lista.data.total} {noticia ? (lista.data.total === 1 ? 'notícia' : 'notícias') : lista.data.total === 1 ? 'tutorial' : 'tutoriais'}</p>
          <ul className="flex flex-col gap-2.5">
            {lista.data.items.map((t) => <ItemTutorial key={t.id} t={t} pode={pode} />)}
          </ul>
          <Paginacao page={page} pageSize={POR_PAGINA} total={lista.data.total} onChange={(p) => mudar({ p: String(p) })} />
        </>
      )}
    </div>
  );
}

function ItemTutorial({ t, pode }: { t: TutorialNaLista; pode: boolean }) {
  const [quemViu, setQuemViu] = useState(false);
  const noticiaNoAr = t.tipo === 'noticia' && t.situacao === 'publicado';
  return (
    <li className="card p-3.5 sm:p-4 flex flex-col gap-1.5 relative hover:border-accent transition-colors">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-[12px] text-muted">#{t.numero}</span>
        <EtiquetaProduto t={t} />
        {t.situacao === 'rascunho' ? <Chip tone="muted">rascunho · o cliente não vê</Chip> : <Chip tone="ok">publicado</Chip>}
        {t.soSupervisores && <SoSupervisores />}
        {t.destaque && <Chip tone="signal"><Star size={11} className="fill-current" /> em destaque nos Tutoriais</Chip>}
      </div>
      <Link to={`/portal-do-cliente/${t.numero}`} className="font-display font-semibold text-[16px] hover:text-accent after:absolute after:inset-0">{t.titulo}</Link>
      {t.trecho?.length ? <Trecho pedacos={t.trecho} /> : t.resumo ? <p className="text-[13.5px] text-ink-2 line-clamp-2">{t.resumo}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p className="text-[12px] text-muted mr-auto">
          <Eye size={12} className="inline -mt-0.5" aria-hidden /> {t.visualizacoes} {t.visualizacoes === 1 ? 'visualização' : 'visualizações'}
          {' · '}{t.atualizadoPor ?? t.autor ?? 'Alguém'} mexeu {relativo(t.atualizadoEm)}
        </p>
        {/* os botões ficam por cima do link do cartão */}
        <div className="relative z-10 flex flex-wrap gap-1">
          {noticiaNoAr && <button type="button" className="btn-ghost btn-sm" onClick={() => setQuemViu(true)} title="Quem dos clientes já abriu esta notícia, e quem ainda não"><Users size={14} /> Quem viu</button>}
          {noticiaNoAr && pode && <AvisarOsClientes t={t} pequeno />}
          {t.situacao === 'publicado' && <MandarTutorial t={t} pequeno />}
          {pode && <Link className="btn-ghost btn-sm" to={`/portal-do-cliente/${t.numero}`}><Pencil size={14} /> Editar</Link>}
        </div>
      </div>
      {quemViu && <JanelaQuemViu o={{ tipo: 'noticia', id: t.id, numero: t.numero }} onFechar={() => setQuemViu(false)} />}
    </li>
  );
}
