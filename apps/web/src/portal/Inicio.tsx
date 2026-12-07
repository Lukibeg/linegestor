/**
 * Portal do cliente — o Início (Patch 2.5, decisão 0069).
 *
 * A faixa azul-marinho com a saudação e a busca é o único lugar ousado do portal. Logo abaixo, o que está acontecendo com a
 * empresa da pessoa: os chamados em aberto (e se algum espera a resposta dela), a implantação que está andando (e quantas
 * respostas faltam) e o cadastro. Depois, os tutoriais em destaque, os produtos e os novos.
 *
 * A equipe (o login do Gestor) vê só os tutoriais: os chamados, a implantação e a empresa são de um cliente.
 */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BookOpen, Building2, ChevronRight, MessagesSquare, Plus, Rocket, ShieldCheck } from 'lucide-react';
import type { ResumoDoPortal } from '@gestor/shared';
import { api } from '../api/index.js';
import type { EuPortal, InicioPortal } from '../api/types.js';
import { primeiroNome, useResumo, useTituloDaAba } from './comum.js';
import { andamentoDasFases, fraseDosChamados } from './logica.js';
import { AzulejoDoProduto, CaixaDeBusca, CapaDeTutorial, Carregando, CartaoSuporte, Erro, LinhaDeTutorial, Petala, Secao, Situacao, Vazio } from './pecas.js';

export const useInicio = () => useQuery({ queryKey: ['portal', 'inicio'], queryFn: () => api.portal.inicio(), staleTime: 60_000 });

export function Inicio({ eu }: { eu: EuPortal }) {
  const q = useInicio();
  const resumo = useResumo(eu);
  useTituloDaAba(eu.portal.titulo);
  return (
    <>
      <div className="p-faixa -mx-4 -mt-5 sm:mx-0 sm:mt-0 sm:rounded-[28px] px-5 sm:px-10 pt-8 pb-9 sm:py-12" id="portal-faixa">
        {/* a pétala do símbolo: no celular, só a ponta no canto; no computador, inteira, à direita */}
        <Petala tamanho={170} giro={14} opacidade={0.5} className="sm:hidden" style={{ right: -46, top: -48 }} />
        <Petala tamanho={330} giro={12} opacidade={0.6} className="hidden sm:block" style={{ right: 18, top: -34 }} />
        <h1 className="p-titulo">Olá, {primeiroNome(eu.nome)}</h1>
        <p className="p-faixa-texto mt-2 max-w-[52ch] text-[15.5px] leading-[24px]">{eu.portal.boasVindas || 'Passo a passo, vídeos e manuais dos seus produtos.'}</p>
        {/* a equipe (o login do Gestor) vê tudo; o cliente, só o dos produtos que tem */}
        {eu.equipe && (
          <p className="mt-3 max-w-[60ch] text-[13.5px] leading-[20px] p-faixa-texto flex items-start gap-2">
            <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span>Você entrou com o login da equipe e vê <b className="text-white">todos</b> os tutoriais publicados. Cada cliente vê só os dos produtos que tem, e mais os chamados, a implantação e o cadastro da empresa dele.</span>
          </p>
        )}
        <div className="mt-6 max-w-[580px]"><CaixaDeBusca /></div>
      </div>

      {!eu.equipe && (resumo.data ? <Acontecendo eu={eu} r={resumo.data} /> : resumo.isError ? null : (eu.mostra.chamados || eu.mostra.empresa) && <div className="mt-5 p-superficie min-h-[150px] grid place-items-center"><Carregando /></div>)}

      {q.isLoading ? <Carregando /> : q.isError ? <Erro e={q.error} onTentar={() => void q.refetch()} /> : <Tutoriais d={q.data!} equipe={eu.equipe} />}

      <CartaoSuporte mensagem={`Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Preciso de ajuda com…`}
        acao={eu.mostra.abrirChamado ? <Link to="/portal/chamados/novo" className="btn-primary"><Plus size={16} aria-hidden /> Abrir chamado</Link> : undefined} />
    </>
  );
}

/** O que está acontecendo com a empresa: cada parte só aparece se os ajustes do portal ligam e se há o que dizer. */
function Acontecendo({ eu, r }: { eu: EuPortal; r: ResumoDoPortal }) {
  const implantacao = r.implantacao && !r.implantacao.encerrada ? r.implantacao : null;
  const partes = [r.chamados, implantacao, r.empresa].filter(Boolean).length;
  if (!partes) return null;
  const colunas = partes === 3 ? 'lg:grid-cols-3' : partes === 2 ? 'lg:grid-cols-2' : '';
  return (
    <section className={`mt-5 sm:mt-6 p-superficie grid grid-cols-1 ${colunas} divide-y lg:divide-y-0 lg:divide-x divide-line`} aria-label="O que está acontecendo com a sua empresa" id="portal-acontecendo">
      {r.chamados && <ParteDosChamados c={r.chamados} abrir={eu.mostra.abrirChamado} />}
      {implantacao && <ParteDaImplantacao i={implantacao} />}
      {r.empresa && <ParteDaEmpresa e={r.empresa} nome={eu.cliente.nome} />}
    </section>
  );
}

function Parte({ icone, titulo, children, acoes, id }: { icone: React.ReactNode; titulo: string; children: React.ReactNode; acoes: React.ReactNode; id: string }) {
  return (
    <div className="p-5 flex flex-col min-w-0" id={id}>
      <div className="flex items-center gap-2.5">
        <span className="p-azulejo p-azulejo-claro !w-9 !h-9 !rounded-[10px]" aria-hidden>{icone}</span>
        <h2 className="text-[14px] font-semibold text-ink-2">{titulo}</h2>
      </div>
      <div className="mt-3 min-w-0">{children}</div>
      <div className="mt-auto pt-4 flex flex-wrap gap-2">{acoes}</div>
    </div>
  );
}

function ParteDosChamados({ c, abrir }: { c: NonNullable<ResumoDoPortal['chamados']>; abrir: boolean }) {
  const frase = fraseDosChamados(c);
  return (
    <Parte id="portal-resumo-chamados" icone={<MessagesSquare size={18} />} titulo="Chamados" acoes={<>
      {abrir && <Link to="/portal/chamados/novo" className="btn-primary btn-sm"><Plus size={15} aria-hidden /> Abrir chamado</Link>}
      <Link to="/portal/chamados" className="btn-secondary btn-sm">Ver os chamados</Link>
    </>}>
      <p className="p-subtitulo">{frase.titulo}</p>
      {frase.destaque && <p className="text-[14px] font-semibold text-signal mt-0.5">{frase.destaque}</p>}
      {c.ultimo && (
        <Link to={`/portal/chamados/${c.ultimo.codigo}`} className="mt-2.5 flex items-center gap-2 min-h-[44px] rounded-xl bg-surface-2 px-3 py-2 hover:bg-accent-soft">
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-ink truncate">{c.ultimo.titulo}</span>
            <span className="block mt-1"><Situacao s={c.ultimo.situacao} /></span>
          </span>
          <ChevronRight size={17} className="text-muted shrink-0" aria-hidden />
        </Link>
      )}
      {!c.abertos && <p className="p-texto mt-1">{abrir ? 'Precisou de alguma coisa? Abra um chamado e acompanhe por aqui.' : 'Quando a equipe abrir um chamado para a sua empresa, ele aparece aqui.'}</p>}
    </Parte>
  );
}

function ParteDaImplantacao({ i }: { i: NonNullable<ResumoDoPortal['implantacao']> }) {
  const a = andamentoDasFases(i.fases);
  const fase = a.atual ? a.feitas + 1 : a.feitas;
  return (
    <Parte id="portal-resumo-implantacao" icone={<Rocket size={18} />} titulo="Implantação" acoes={
      <Link to="/portal/implantacao" className={`${i.pendentes ? 'btn-primary' : 'btn-secondary'} btn-sm`}>{i.pendentes ? 'Responder agora' : 'Acompanhar'}</Link>
    }>
      <p className="p-subtitulo">{i.etapa}</p>
      {a.total > 0 && (
        <>
          <p className="p-miudo mt-0.5">Fase {fase} de {a.total}</p>
          <div className="p-barra-de-progresso mt-2" role="img" aria-label={`Fase ${fase} de ${a.total}`}><span style={{ width: `${Math.round((fase / a.total) * 100)}%` }} /></div>
        </>
      )}
      <p className={`text-[14px] mt-2.5 ${i.pendentes ? 'font-semibold text-signal' : 'text-ink-2'}`}>
        {i.pendentes ? `${i.pendentes === 1 ? 'Falta 1 resposta sua' : `Faltam ${i.pendentes} respostas suas`} para a equipe configurar o sistema.` : 'Você já respondeu tudo o que a equipe pediu.'}
      </p>
    </Parte>
  );
}

function ParteDaEmpresa({ e, nome }: { e: NonNullable<ResumoDoPortal['empresa']>; nome: string }) {
  const conta = [`${e.produtos} ${e.produtos === 1 ? 'produto' : 'produtos'}`, ...(e.numeros ? [`${e.numeros} ${e.numeros === 1 ? 'número' : 'números'}`] : [])].join(' e ');
  return (
    <Parte id="portal-resumo-empresa" icone={<Building2 size={18} />} titulo="Sua empresa" acoes={<Link to="/portal/empresa" className="btn-secondary btn-sm">Ver o cadastro</Link>}>
      <p className="p-subtitulo break-words">{nome}</p>
      <p className="p-texto mt-0.5">{conta} no cadastro da Ingline.</p>
    </Parte>
  );
}

/** Os tutoriais do Início: os em destaque (com a capa), os produtos e os novos. */
function Tutoriais({ d, equipe }: { d: InicioPortal; equipe: boolean }) {
  const produtos = d.produtos.filter((p) => p.tutoriais > 0);
  const destaques = d.destaques.slice(0, 3);
  const emDestaque = new Set(destaques.map((t) => t.id));
  const novos = d.recentes.filter((t) => !emDestaque.has(t.id)).slice(0, 4);
  if (!d.total) {
    return <div className="mt-8"><Vazio icone={<BookOpen size={20} />} titulo="Os tutoriais aparecem aqui" texto="Assim que a equipe publicar o passo a passo dos seus produtos, ele aparece nesta página." /></div>;
  }
  const verTodos = <Link to="/portal/tutoriais" className="link font-semibold text-[14px] min-h-[44px] inline-flex items-center">Ver todos os {d.total} tutoriais</Link>;
  return (
    <>
      {destaques.length > 0 && (
        <Secao titulo="Em destaque" id="portal-destaques" acao={verTodos}>
          {/* um, dois ou três: a grade acompanha (dois destaques não deixam um buraco de terceiro) */}
          <ul className={`grid grid-cols-1 gap-x-5 gap-y-6 ${destaques.length === 1 ? 'sm:max-w-[520px]' : destaques.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
            {destaques.map((t) => <CapaDeTutorial key={t.id} t={t} />)}
          </ul>
        </Secao>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
        <Secao titulo={equipe ? 'Os produtos' : 'Seus produtos'} id="portal-produtos" acao={destaques.length ? undefined : verTodos}>
          <ul className="p-superficie p-lista">
            {produtos.map((p) => <LinhaDeProduto key={p.id} id={p.id} nome={p.nome} cor={p.cor} n={p.tutoriais} />)}
            {d.geral > 0 && <LinhaDeProduto id="geral" nome="Geral" cor={null} n={d.geral} dica="O suporte e as dúvidas de todos os produtos" />}
          </ul>
        </Secao>
        {novos.length > 0 && (
          <Secao titulo="Novos por aqui" id="portal-novos">
            <ul className="p-superficie p-lista">{novos.map((t) => <LinhaDeTutorial key={t.id} t={t} />)}</ul>
          </Secao>
        )}
      </div>
    </>
  );
}

export function LinhaDeProduto({ id, nome, cor, n, dica }: { id: string; nome: string; cor: string | null; n: number; dica?: string }) {
  return (
    <li className="p-linha">
      <AzulejoDoProduto nome={nome} cor={cor}>{id === 'geral' ? <BookOpen size={19} /> : undefined}</AzulejoDoProduto>
      <span className="min-w-0 flex-1">
        <Link to={`/portal/produto/${id}`} className="p-linha-link block font-semibold text-[15.5px] text-ink truncate">{nome}</Link>
        <span className="block p-miudo truncate">{dica ?? `${n} ${n === 1 ? 'tutorial' : 'tutoriais'}`}</span>
      </span>
      <ChevronRight size={18} className="text-muted shrink-0" aria-hidden />
    </li>
  );
}
