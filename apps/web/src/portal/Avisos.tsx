/**
 * Portal do cliente — os avisos, como um blog (Patch 2.6.6, decisão 0081).
 *
 * O pedido do Luan (30/12): "o link no caso eu quero que abra o login, e a pessoa logue se for necessário, porque o aviso vai estar
 * dentro do portal como se fosse um blog". Cada aviso tem a sua página (/portal/aviso/<código>), que é o link do WhatsApp e do
 * e-mail: quem não está logado entra e cai nela. A lista, ao lado das Notícias, mostra todos os da empresa, do mais novo ao mais
 * antigo, com os encerrados. O aviso ligado a uma notícia (ou a um tutorial) leva direto a ela.
 */
import { useQuery } from '@tanstack/react-query';
import { Navigate, Link, useParams } from 'react-router-dom';
import { AlertTriangle, Bell, CheckCircle2, ChevronRight, Info, Wrench } from 'lucide-react';
import type { PaginaDoAviso, TomDoAviso } from '@gestor/shared';
import { api } from '../api/index.js';
import { ApiError, type EuPortal } from '../api/types.js';
import { mensagemErro } from '../components/ui/index.js';
import { data } from '../lib/format.js';
import { useTituloDaAba } from './comum.js';
import { CorpoDoTutorial, temCorpo } from './Corpo.js';
import { avisosNoInicio, diaDaNoticia, lerDispensados } from './logica.js';
import { Carregando, CartaoSuporte, Erro, Petala, Pilula, Secao, Vazio, Voltar } from './pecas.js';

export const ICONE_DO_TOM: Record<TomDoAviso, typeof Info> = { info: Info, atencao: AlertTriangle, manutencao: Wrench, resolvido: CheckCircle2 };
/** O tom como o cliente lê (o nome que a equipe vê ao escolher explica quando usar cada um). */
const NOME_DO_TOM: Record<TomDoAviso, string> = { info: 'Aviso', atencao: 'Atenção', manutencao: 'Manutenção programada', resolvido: 'Resolvido' };

/** O que só os supervisores da empresa veem (2.6.6, decisão 0084): quem vê fica sabendo que os colegas, não. */
export const SO_SUPERVISORES = 'Só para supervisores';

/** As duas partes do blog do portal: as Notícias e os Avisos. */
export function AbasDoBlog({ atual }: { atual: 'noticias' | 'avisos' }) {
  return (
    <nav className="flex gap-2 mt-4" aria-label="Notícias e avisos">
      <Pilula para="/portal/noticias" ativo={atual === 'noticias'}>Notícias</Pilula>
      <Pilula para="/portal/avisos" ativo={atual === 'avisos'}>Avisos</Pilula>
    </nav>
  );
}

const useTodosOsAvisos = (ligado = true) => useQuery({ queryKey: ['portal', 'avisos', 'todos'], queryFn: () => api.portal.todosOsAvisos(), staleTime: 60_000, enabled: ligado });

function ListaDeAvisos({ itens, id }: { itens: PaginaDoAviso[]; id?: string }) {
  return (
    <ul className="p-cartoes" id={id}>
      {itens.map((a) => {
        const Icone = ICONE_DO_TOM[a.tom];
        return (
          <li key={a.id} className="p-linha" data-situacao={a.situacao}>
            <span className="p-tom self-start" data-tom={a.tom} aria-hidden><Icone size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 text-[12.5px] leading-[18px] text-muted">
                <time dateTime={a.desde} className="font-semibold text-ink-2">{diaDaNoticia(a.desde)}</time>
                <span>{NOME_DO_TOM[a.tom]}{a.situacao === 'encerrado' ? ', encerrado' : ''}</span>
                {a.soSupervisores && <span>{SO_SUPERVISORES}</span>}
              </span>
              {/* o que leva a uma notícia abre direto nela */}
              <Link to={a.artigo?.caminho ?? a.caminho} className="p-linha-link block font-semibold text-[15.5px] leading-snug text-ink mt-0.5">{a.titulo}</Link>
              {a.texto && <span className="text-[14px] leading-[21px] text-ink-2 line-clamp-2 mt-0.5">{a.texto}</span>}
            </span>
            <ChevronRight size={18} className="text-muted shrink-0" aria-hidden />
          </li>
        );
      })}
    </ul>
  );
}

/** No Início: os últimos que a faixa do alto não está mostrando (os encerrados e os que a pessoa fechou). Sem nenhum, não aparece. */
export function UltimosAvisos() {
  const q = useTodosOsAvisos();
  const itens = avisosNoInicio(q.data?.items ?? [], lerDispensados((() => { try { return window.localStorage; } catch { return null; } })()));
  if (!itens.length) return null;
  return (
    <Secao titulo="Avisos" id="portal-ultimos-avisos" acao={<Link to="/portal/avisos" className="link font-semibold text-[14px] min-h-[44px] inline-flex items-center">Ver todos os avisos</Link>}>
      <ListaDeAvisos itens={itens} />
    </Secao>
  );
}

/** Todos os avisos da empresa, do mais novo ao mais antigo. */
export function Avisos({ eu }: { eu: EuPortal }) {
  const q = useTodosOsAvisos();
  useTituloDaAba('Avisos', eu.portal.titulo);
  const itens = q.data?.items ?? [];
  return (
    <div className="max-w-[760px]">
      <h1 className="p-titulo">Avisos</h1>
      <p className="p-texto mt-1">As manutenções, as instabilidades e os recados da Ingline {eu.equipe ? 'para os clientes.' : 'para a sua empresa.'}</p>
      <AbasDoBlog atual="avisos" />
      <div className="mt-5">
        {q.isLoading ? <Carregando /> : q.isError ? <Erro e={q.error} onTentar={() => void q.refetch()} />
          : !itens.length ? <Vazio icone={<Bell size={20} />} titulo="Nenhum aviso ainda" texto="Quando a equipe tiver algo para avisar, aparece aqui e no alto do portal." />
            : <ListaDeAvisos itens={itens} id="portal-lista-de-avisos" />}
      </div>
    </div>
  );
}

/** A página de um aviso: o link que chega pelo WhatsApp e pelo e-mail. */
export function AvisoPagina({ eu }: { eu: EuPortal }) {
  const { codigo = '' } = useParams();
  const q = useQuery({ queryKey: ['portal', 'aviso', codigo], queryFn: () => api.portal.aviso(codigo), retry: false, staleTime: 60_000 });
  const todos = useTodosOsAvisos(!!q.data && !q.data.artigo);
  const a = q.data;
  useTituloDaAba(a?.titulo, eu.portal.titulo);

  if (q.isLoading) return <Carregando />;
  if (q.isError || !a) {
    const naoTem = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Vazio icone={<Bell size={20} />} titulo={naoTem ? 'Este aviso não está disponível' : 'Não deu para abrir o aviso'}
        texto={naoTem ? 'Ele saiu do ar ou não é para o seu acesso.' : mensagemErro(q.error)}
        acao={<Link to="/portal/avisos" className="btn-primary">Ver os avisos</Link>} />
    );
  }
  // o aviso que leva a uma notícia (ou a um tutorial) é ela, inteira
  if (a.artigo) return <Navigate to={a.artigo.caminho} replace />;

  const Icone = ICONE_DO_TOM[a.tom];
  const outros = (todos.data?.items ?? []).filter((x) => x.id !== a.id).slice(0, 3);
  return (
    <div className="max-w-[760px]">
      <article id="portal-aviso">
        <Voltar para="/portal/avisos" texto="Avisos" />
        {a.teste && <p className="p-aviso mt-1 mb-4 !pr-3.5" data-tom="info" id="aviso-teste"><Info size={19} aria-hidden className="shrink-0 mt-[1px]" /><span>Este é um teste: só a equipe consegue abrir.</span></p>}
        <div className="p-faixa rounded-[20px] px-5 py-6 sm:px-8 sm:py-9 mt-1">
          <Petala tamanho={210} giro={12} opacidade={0.5} style={{ right: -58, top: -70 }} />
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 text-white font-semibold px-3 h-7"><Icone size={14} aria-hidden /> {NOME_DO_TOM[a.tom]}</span>
            <time dateTime={a.desde} className="p-faixa-texto">{diaDaNoticia(a.desde)}</time>
            {a.soSupervisores && <span className="p-faixa-texto">{SO_SUPERVISORES}</span>}
          </p>
          <h1 className="p-titulo mt-3 max-w-[24ch]">{a.titulo}</h1>
          {a.fim && a.situacao === 'no_ar' && <p className="p-faixa-texto text-[14px] mt-2">Vale até {data(a.fim, true)}.</p>}
        </div>
        {a.situacao === 'encerrado' && <p className="p-aviso mt-4 !pr-3.5" data-tom="resolvido" id="aviso-encerrado"><CheckCircle2 size={19} aria-hidden className="shrink-0 mt-[1px]" /><span>Este aviso já foi encerrado.</span></p>}
        {temCorpo(a.texto) && <div className="mt-4 p-superficie p-4 sm:p-7"><CorpoDoTutorial texto={a.texto} arquivos={{}} /></div>}
      </article>
      <CartaoSuporte titulo="Ficou com dúvida?" texto="Fale com a gente pelo WhatsApp." mensagem={`Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Vi o aviso "${a.titulo}" e queria saber mais.`} />
      {outros.length > 0 && <Secao titulo="Outros avisos" id="portal-outros-avisos" acao={<Link to="/portal/avisos" className="link font-semibold text-[14px] min-h-[44px] inline-flex items-center">Ver todos</Link>}><ListaDeAvisos itens={outros} /></Secao>}
    </div>
  );
}
