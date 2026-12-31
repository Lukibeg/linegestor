/**
 * PORTAL DO CLIENTE (Patch 1.8, decisão 0040; a cara nova e as páginas do 2.5, decisão 0069) — o que o cliente da Ingline acessa.
 *
 * Fica no mesmo endereço do sistema, em /portal, mas é outro mundo: login próprio (cada pessoa do
 * cliente com o login e a senha que o suporte criou), outro cookie, outra moldura (sem o menu da equipe) e só o conteúdo
 * dos produtos que o cliente tem. Saiu da base (arquivado, na lixeira, sem produto ativo), o
 * acesso cai na hora — o servidor confere a cada pedido.
 *
 * Desde o 2.5 o portal tem a cara do site da Ingline (`tema.css`) e, além dos tutoriais, os Meus chamados, o Abrir chamado, a
 * Implantação, os Equipamentos (2.6) e a Minha empresa — cada um aparece se os ajustes do portal ligam (`eu.mostra`). No
 * computador o menu fica no alto; no celular, numa barra embaixo, com até cinco destinos (o sexto, a Empresa, vai para o menu da
 * logo).
 *
 * Esta parte é carregada sozinha (lazy, em App.tsx): o celular do cliente não baixa as telas da
 * equipe.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Building2, Home, LogOut, MessageCircle, MessagesSquare, Moon, Newspaper, Phone, Rocket, Sun, UserRound, X } from 'lucide-react';
import { api, logoSrc } from '../api/index.js';
import { ApiError, type AvisoDoPortal, type EuPortal } from '../api/types.js';
import { LogoCliente, mensagemErro } from '../components/ui/index.js';
import { Simbolo } from '../components/Marca.js';
import { AvisoPagina, Avisos, ICONE_DO_TOM } from './Avisos.js';
import { ContatoDoSuporte, linkDoSuporte, useEu, useResumo, useSobre } from './comum.js';
import { Abrir, Chamado, Chamados } from './Chamados.js';
import { Conta } from './Conta.js';
import { Empresa } from './Empresa.js';
import { Equipamentos } from './Equipamentos.js';
import { ConviteAntigo, Entrar } from './Entrada.js';
import { Implantacao } from './Implantacao.js';
import { Inicio } from './Inicio.js';
import { RelatorioDosChamados } from './Relatorio.js';
import { NoticiaPagina, Noticias } from './Noticias.js';
import { avisosAVista, destinoAtual, destinosDaBarra, destinosDoMenu, dispensar, gravarDispensados, lerDispensados, type Destino, type IdDoDestino } from './logica.js';
import { Carregando } from './pecas.js';
import { Busca, TutorialPagina, Tutoriais } from './Tutoriais.js';
import './tema.css';

export function PortalApp() {
  const qc = useQueryClient();
  // a cara do portal vale enquanto ele está aberto (as janelas e os avisos do canto também pegam: eles moram fora da moldura)
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.classList.add('portal-tema');
    return () => raiz.classList.remove('portal-tema');
  }, []);
  // qualquer pedido do portal que volte "entre para ver" (a sessão caiu, o acesso foi suspenso no
  // meio): confere quem está logado — a moldura leva para "Entrar", com o aviso certo
  useEffect(() => qc.getQueryCache().subscribe((ev) => {
    if (ev.type !== 'updated' || ev.action.type !== 'error') return;
    const chave = ev.query.queryKey;
    if (chave[0] === 'portal' && chave[1] !== 'eu' && ev.action.error instanceof ApiError && ev.action.error.status === 401) void qc.invalidateQueries({ queryKey: ['portal', 'eu'] });
  }), [qc]);
  /** A parte que os ajustes do portal desligaram (ou que não é para a equipe) volta para o Início. */
  const se = (liga: (eu: EuPortal) => boolean, pagina: (eu: EuPortal) => ReactNode) => (eu: EuPortal) => (liga(eu) ? pagina(eu) : <Navigate to="/portal" replace />);
  return (
    <Routes>
      <Route path="entrar" element={<Entrar />} />
      <Route path="convite/:codigo" element={<ConviteAntigo />} />
      <Route index element={<Logado pagina={(eu) => <Inicio eu={eu} />} />} />
      <Route path="tutoriais" element={<Logado pagina={(eu) => <Tutoriais eu={eu} />} />} />
      <Route path="produto/:id" element={<Logado pagina={(eu) => <Tutoriais eu={eu} />} />} />
      <Route path="busca" element={<Logado pagina={(eu) => <Busca eu={eu} />} />} />
      <Route path="a/:caminho" element={<Logado pagina={(eu) => <TutorialPagina eu={eu} />} />} />
      <Route path="noticias" element={<Logado pagina={(eu) => <Noticias eu={eu} />} />} />
      <Route path="noticias/:caminho" element={<Logado pagina={(eu) => <NoticiaPagina eu={eu} />} />} />
      {/* os avisos (2.6.6), como um blog: a lista, e a página de cada um — o link que vai no WhatsApp e no e-mail */}
      <Route path="avisos" element={<Logado pagina={(eu) => <Avisos eu={eu} />} />} />
      <Route path="aviso/:codigo" element={<Logado pagina={(eu) => <AvisoPagina eu={eu} />} />} />
      <Route path="chamados" element={<Logado pagina={se((eu) => eu.mostra.chamados, (eu) => <Chamados eu={eu} />)} />} />
      <Route path="chamados/novo" element={<Logado pagina={se((eu) => eu.mostra.abrirChamado, (eu) => <Abrir eu={eu} />)} />} />
      <Route path="chamados/relatorio" element={<Logado pagina={se((eu) => eu.mostra.chamados, (eu) => <RelatorioDosChamados eu={eu} />)} />} />
      <Route path="chamados/:codigo" element={<Logado pagina={se((eu) => eu.mostra.chamados, (eu) => <Chamado eu={eu} />)} />} />
      <Route path="implantacao" element={<Logado pagina={se((eu) => eu.mostra.implantacao, (eu) => <Implantacao eu={eu} />)} />} />
      <Route path="equipamentos" element={<Logado pagina={se((eu) => eu.mostra.equipamentos, (eu) => <Equipamentos eu={eu} />)} />} />
      <Route path="empresa" element={<Logado pagina={se((eu) => eu.mostra.empresa, (eu) => <Empresa eu={eu} />)} />} />
      <Route path="conta" element={<Logado pagina={(eu) => <Conta eu={eu} />} />} />
      <Route path="*" element={<Navigate to="/portal" replace />} />
    </Routes>
  );
}

/** O tema claro/escuro do portal (o do sistema, até a pessoa escolher). */
function useTema() {
  const [tema, setTema] = useState<string>(() => { try { return localStorage.getItem('portal.tema') ?? 'system'; } catch { return 'system'; } });
  useEffect(() => {
    const root = document.documentElement;
    if (tema === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', tema);
    try { localStorage.setItem('portal.tema', tema); } catch { /* sem storage: só não lembra */ }
  }, [tema]);
  const escuro = tema === 'dark' || (tema === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
  return { escuro, trocar: () => setTema(escuro ? 'light' : 'dark') };
}

/**
 * As páginas de dentro: sem sessão, vai para "Entrar" e volta para cá depois (o link do tutorial
 * que chegou no WhatsApp abre direto no tutorial). Acesso suspenso: "Entrar" explica.
 */
function Logado({ pagina }: { pagina: (eu: EuPortal) => ReactNode }) {
  const eu = useEu();
  const loc = useLocation();
  if (eu.isLoading) return <div className="h-full flex items-center justify-center bg-bg"><Carregando /></div>;
  if (eu.isError || !eu.data) {
    const e = eu.error;
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      const p = new URLSearchParams();
      const aqui = loc.pathname + loc.search;
      if (aqui !== '/portal' && aqui !== '/portal/') p.set('volta', aqui);
      if (/suspenso/i.test(e.message)) p.set('suspenso', '1');
      const qs = p.toString();
      return <Navigate to={`/portal/entrar${qs ? `?${qs}` : ''}`} replace />;
    }
    return (
      <div className="h-full flex items-center justify-center p-4 bg-bg">
        <div className="p-superficie p-6 max-w-sm text-center">
          <p className="p-h3">Não deu para abrir agora</p>
          <p className="p-texto mt-1">{mensagemErro(e)}</p>
          <button className="btn-primary mt-4" onClick={() => void eu.refetch()}>Tentar de novo</button>
        </div>
      </div>
    );
  }
  return <Moldura eu={eu.data}>{pagina(eu.data)}</Moldura>;
}

const ICONE_DO_DESTINO: Record<IdDoDestino, typeof Home> = { inicio: Home, noticias: Newspaper, tutoriais: BookOpen, chamados: MessagesSquare, implantacao: Rocket, equipamentos: Phone, empresa: Building2 };

function Moldura({ eu, children }: { eu: EuPortal; children: ReactNode }) {
  const { escuro, trocar } = useTema();
  const sobre = useSobre();
  const resumo = useResumo(eu);
  const { pathname } = useLocation();
  const whatsapp = linkDoSuporte(sobre.data, `Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Preciso de ajuda com…`);
  const destinos = destinosDoMenu(eu.mostra, resumo.data);
  // a barra do celular cabe cinco: o que sobra (as Notícias e a Empresa) vai para o menu da logo
  const { naBarra, noMenuDaConta } = destinosDaBarra(destinos);
  const aqui = destinoAtual(pathname);
  // a bolinha do menu: um chamado espera a resposta da pessoa
  const esperando = (resumo.data?.chamados?.aguardandoVoce ?? 0) > 0;
  // de uma página para a outra, a leitura começa do alto
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="min-h-full flex flex-col bg-bg">
      {/* para quem usa o teclado: o primeiro Tab pula o menu (um botão, e não um link "#conteudo": na prévia o "#" é o endereço da página) */}
      <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-2 focus:left-2 btn-primary" id="portal-pular"
        onClick={() => document.getElementById('conteudo')?.focus()}>Pular para o conteúdo</button>
      <header className="p-topo">
        <div className="p-largura h-14 sm:h-16 flex items-center gap-2">
          <Link to="/portal" className="flex items-center gap-2.5 min-w-0 mr-auto lg:mr-5 lg:shrink-0 min-h-[44px]" aria-label={`${eu.portal.titulo}: início`}>
            <Simbolo tamanho={30} titulo="" />
            <span className="p-nome-do-portal truncate">{eu.portal.titulo}</span>
          </Link>
          <nav className="p-menu hidden lg:flex items-center gap-1 mr-auto" aria-label="Menu do portal" data-destinos={destinos.length}>
            {destinos.map((d) => (
              <Link key={d.id} to={d.para} aria-current={aqui === d.id ? 'page' : undefined}>
                {d.nome}{d.id === 'chamados' && esperando && <span className="ml-1.5 w-2 h-2 rounded-full bg-signal" title="Um chamado espera a sua resposta" />}
              </Link>
            ))}
          </nav>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-secondary px-3 sm:px-4" aria-label="Falar com o suporte pelo WhatsApp" title="Falar com o suporte pelo WhatsApp" id="portal-suporte">
              <MessageCircle size={17} aria-hidden /> <span className="hidden sm:inline">Suporte</span>
            </a>
          )}
          <button type="button" className="btn-ghost px-2.5" onClick={trocar} aria-label={escuro ? 'Tema claro' : 'Tema escuro'} title={escuro ? 'Tema claro' : 'Tema escuro'}>{escuro ? <Sun size={18} /> : <Moon size={18} />}</button>
          <MenuDaConta eu={eu} extras={noMenuDaConta} />
        </div>
      </header>
      <FaixaDeAvisos />
      {/* no celular, o conteúdo termina antes da barra de baixo */}
      <main id="conteudo" tabIndex={-1} className="flex-1 p-largura py-5 sm:py-8 outline-none">{children}</main>
      <footer className="border-t border-line bg-surface">
        <div className="p-largura py-5 pb-[calc(84px+env(safe-area-inset-bottom,0px))] lg:pb-5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
          <span className="flex items-center gap-2 p-miudo"><Simbolo tamanho={18} titulo="" /> {eu.portal.titulo}</span>
          <ContatoDoSuporte sobre={sobre.data} className="sm:ml-auto" />
        </div>
      </footer>
      <nav className="p-barra" aria-label="Menu do portal" id="portal-barra">
        {naBarra.map((d) => {
          const Icone = ICONE_DO_DESTINO[d.id];
          return (
            <Link key={d.id} to={d.para} aria-current={aqui === d.id ? 'page' : undefined}>
              <Icone size={21} aria-hidden />
              {d.id === 'chamados' && esperando && <span className="p-bolinha" title="Um chamado espera a sua resposta" />}
              <span>{d.nome}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/**
 * Os avisos da equipe no alto do portal (uma instabilidade de operadora, uma manutenção marcada), para a pessoa ver antes de
 * chamar o suporte. Cada pessoa fecha o que já leu, no aparelho dela; o aviso novo aparece de novo. Fechar conta como visto (2.6.6):
 * a equipe vê quem leu. No aviso que leva a uma notícia, só abrir a notícia conta.
 */
function FaixaDeAvisos() {
  const avisos = useQuery({ queryKey: ['portal', 'avisos'], queryFn: () => api.portal.avisos(), staleTime: 60_000, refetchInterval: 5 * 60_000 });
  const guardador = () => { try { return window.localStorage; } catch { return null; } };
  const [dispensados, setDispensados] = useState<string[]>(() => lerDispensados(guardador()));
  const noAr = avisos.data?.items ?? [];
  const { pathname } = useLocation();
  const aVista = avisosAVista(noAr, dispensados, pathname);
  if (!aVista.length) return null;
  const fechar = (a: AvisoDoPortal) => {
    const novos = dispensar(dispensados, a.id, noAr.map((x) => x.id));
    setDispensados(novos);
    gravarDispensados(guardador(), novos);
    if (!a.artigo) void api.portal.vistoNoAviso(a.caminho.split('/').pop()!).catch(() => undefined);
  };
  return (
    <div className="p-largura pt-3 pb-3 sm:pb-0" id="portal-avisos">
      <ul className="flex flex-col gap-2" aria-label="Avisos da equipe">
        {aVista.map((a) => {
          const Icone = ICONE_DO_TOM[a.tom];
          return (
            <li key={a.id} className="p-aviso" data-tom={a.tom} role={a.tom === 'atencao' ? 'alert' : 'status'}>
              <Icone size={19} aria-hidden className="shrink-0 mt-[1px]" />
              <p className="min-w-0 flex-1"><b>{a.titulo}</b>{a.texto ? <span className="p-aviso-texto block whitespace-pre-line">{a.texto}</span> : null}
                {/* a página do aviso (2.6.6) ou, quando ele leva a uma, a notícia ou o tutorial inteiro */}
                <Link to={a.artigo?.caminho ?? a.caminho} className="block w-fit font-semibold underline underline-offset-2 mt-0.5">{!a.artigo ? 'Ver o aviso' : a.artigo.tipo === 'noticia' ? 'Ver a notícia' : 'Ver o tutorial'}</Link>
              </p>
              <button type="button" className="p-aviso-fechar" onClick={() => fechar(a)} aria-label={`Fechar o aviso: ${a.titulo}`} title="Fechar"><X size={17} /></button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MenuDaConta({ eu, extras }: { eu: EuPortal; extras: Destino[] }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const sair = useMutation({
    mutationFn: () => api.portal.sair(),
    onSettled: () => { qc.removeQueries({ queryKey: ['portal'] }); navigate('/portal/entrar', { replace: true }); },
  });
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);
  return (
    <div className="relative" ref={ref}>
      {/* só a logo da empresa (o nome, o login e a empresa ficam no menu que abre): o alto da página é do menu */}
      <button type="button" className="flex items-center justify-center rounded-full w-[44px] h-[44px] hover:bg-surface-2" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-haspopup="menu"
        aria-label={`A conta de ${eu.nome} (${eu.cliente.nome})`} title={`${eu.nome} (${eu.cliente.nome})`} id="portal-conta">
        <LogoCliente src={logoSrc(eu.cliente.logo)} nome={eu.cliente.nome} tamanho={34} className="!rounded-full" />
      </button>
      {aberto && (
        <div className="absolute right-0 mt-2 w-[270px] p-superficie p-1.5 z-40" style={{ boxShadow: 'var(--sombra-forte)' }} role="menu">
          <div className="px-3 py-2.5 border-b border-line mb-1">
            <div className="font-semibold text-[14.5px] truncate">{eu.nome}</div>
            <div className="p-miudo truncate">{eu.login}</div>
            <div className="p-miudo truncate">{eu.cliente.nome}</div>
          </div>
          {/* no celular, o destino que não coube na barra de baixo (no computador ele está no menu do alto) */}
          {extras.map((d) => {
            const Icone = ICONE_DO_DESTINO[d.id];
            return (
              <Link key={d.id} to={d.para} role="menuitem" className="lg:hidden flex items-center gap-2.5 rounded-xl px-3 min-h-[44px] text-[14.5px] hover:bg-surface-2" onClick={() => setAberto(false)}>
                <Icone size={16} aria-hidden /> {d.id === 'empresa' ? 'Minha empresa' : d.nome}
              </Link>
            );
          })}
          <Link to="/portal/conta" role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 min-h-[44px] text-[14.5px] hover:bg-surface-2" onClick={() => setAberto(false)}><UserRound size={16} aria-hidden /> Minha conta</Link>
          <button type="button" role="menuitem" className="w-full flex items-center gap-2.5 rounded-xl px-3 min-h-[44px] text-[14.5px] hover:bg-surface-2 text-left" onClick={() => sair.mutate()} disabled={sair.isPending}><LogOut size={16} aria-hidden /> Sair</button>
        </div>
      )}
    </div>
  );
}
