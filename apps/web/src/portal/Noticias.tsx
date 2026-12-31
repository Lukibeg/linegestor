/**
 * Portal do cliente — as notícias (08/12).
 *
 * O pedido do Luan: "ao invés da parte de em destaque quero que tenha uma espécie de feed de notícias que a gente vai
 * publicando como atualizações, alguma notícia ou matéria". A equipe escreve a notícia em Base dos clientes › Notícias (o
 * mesmo editor dos tutoriais); o Início mostra as três mais recentes que a pessoa vê, "Ver todas" abre a lista e cada uma
 * abre a matéria inteira. A capa é a primeira imagem do texto; sem imagem, o portal desenha uma com a cor do produto.
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Newspaper } from 'lucide-react';
import { api, logoSrc } from '../api/index.js';
import { ApiError, type EuPortal, type NoticiaNoPortal } from '../api/types.js';
import { mensagemErro } from '../components/ui/index.js';
import { AbasDoBlog, SO_SUPERVISORES } from './Avisos.js';
import { CorpoDoTutorial, mapaDeArquivos, temCorpo, VideoDoTutorial } from './Corpo.js';
import { useTituloDaAba } from './comum.js';
import { diaDaNoticia } from './logica.js';
import { Carregando, Erro, Petala, Secao, Vazio, Voltar } from './pecas.js';

/** O dia, o produto (a bolinha na cor dele), quando a notícia é de um, e se é só para supervisores. */
function Assinatura({ n, className = '' }: { n: NoticiaNoPortal; className?: string }) {
  return (
    <span className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted ${className}`}>
      <time dateTime={n.publicadaEm} className="font-semibold text-ink-2">{diaDaNoticia(n.publicadaEm)}</time>
      {n.produto && (
        <span className="inline-flex items-center gap-1.5"><span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={{ background: n.produto.cor }} />{n.produto.nome}{n.modulo ? `, ${n.modulo.nome}` : ''}</span>
      )}
      {n.soSupervisores && <span>{SO_SUPERVISORES}</span>}
    </span>
  );
}

/** A capa: a primeira imagem do texto; sem imagem, a desenhada (a cor do produto e a pétala). */
function Capa({ n }: { n: NoticiaNoPortal }) {
  const cor = n.produto?.cor ?? '#7134f2';
  return (
    <div className="p-noticia-capa" style={{ ['--p-cor' as string]: cor }}>
      {n.capa
        ? <img src={logoSrc(n.capa.url) ?? undefined} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
        : <Petala tamanho={150} giro={8} opacidade={0.45} cor={cor} style={{ right: -18, top: -34 }} />}
    </div>
  );
}

/** Uma notícia no feed: o cartão inteiro é o link. */
export function CartaoDeNoticia({ n }: { n: NoticiaNoPortal }) {
  return (
    <li className="relative group flex flex-col min-w-0">
      <Capa n={n} />
      <Assinatura n={n} className="mt-3" />
      <Link to={n.caminho} className="block mt-1 font-display font-extrabold text-[18px] leading-[23px] tracking-[-0.2px] text-ink group-hover:text-accent after:absolute after:inset-0 after:rounded-[16px]">
        {n.titulo}
      </Link>
      {n.resumo && <p className="text-[14px] leading-[21px] text-ink-2 line-clamp-2 mt-1">{n.resumo}</p>}
    </li>
  );
}

/** Uma, duas ou três: a grade acompanha (duas notícias não deixam o buraco de uma terceira). */
const grade = (n: number) => `grid grid-cols-1 gap-x-5 gap-y-7 ${n === 1 ? 'sm:max-w-[520px]' : n === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`;

/** O feed do Início: as três mais recentes e o "Ver todas". Sem notícia, não aparece. */
export function FeedDeNoticias({ itens }: { itens: NoticiaNoPortal[] }) {
  if (!itens.length) return null;
  return (
    <Secao titulo="Notícias" id="portal-noticias"
      acao={<Link to="/portal/noticias" className="link font-semibold text-[14px] min-h-[44px] inline-flex items-center">Ver todas as notícias</Link>}>
      <ul className={grade(itens.length)}>{itens.map((n) => <CartaoDeNoticia key={n.id} n={n} />)}</ul>
    </Secao>
  );
}

/** Todas as notícias que a pessoa vê, da mais recente para a mais antiga. */
export function Noticias({ eu }: { eu: EuPortal }) {
  const q = useQuery({ queryKey: ['portal', 'noticias'], queryFn: () => api.portal.noticias(), staleTime: 60_000 });
  useTituloDaAba('Notícias', eu.portal.titulo);
  const itens = q.data?.items ?? [];
  return (
    <>
      <h1 className="p-titulo">Notícias</h1>
      <p className="p-texto mt-1">As novidades da Ingline e {eu.equipe ? 'dos produtos.' : 'dos produtos da sua empresa.'}</p>
      <AbasDoBlog atual="noticias" />
      {q.isLoading ? <Carregando /> : q.isError ? <Erro e={q.error} onTentar={() => void q.refetch()} /> : !itens.length ? (
        <div className="mt-6"><Vazio icone={<Newspaper size={20} />} titulo="Nenhuma notícia ainda" texto="Quando a equipe publicar uma novidade, ela aparece aqui e no Início." /></div>
      ) : (
        <ul className={`mt-6 ${grade(Math.min(3, itens.length))}`} id="portal-todas-as-noticias">{itens.map((n) => <CartaoDeNoticia key={n.id} n={n} />)}</ul>
      )}
    </>
  );
}

/** A matéria inteira: o texto com as imagens, o vídeo do alto e, no fim, as outras notícias. */
export function NoticiaPagina({ eu }: { eu: EuPortal }) {
  const { caminho = '' } = useParams();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['portal', 'noticia', caminho], queryFn: () => api.portal.noticia(caminho), retry: false, staleTime: 60_000 });
  const outras = useQuery({ queryKey: ['portal', 'noticias'], queryFn: () => api.portal.noticias(), enabled: !!q.data, staleTime: 60_000 });
  const n = q.data;
  useTituloDaAba(n?.titulo, eu.portal.titulo);
  // o título mudou depois que o link foi mandado: o endereço se ajeita sozinho (o número é o que vale)
  useEffect(() => { if (n && n.caminho !== `/portal/noticias/${caminho}`) navigate(n.caminho, { replace: true }); }, [n, caminho, navigate]);

  if (q.isLoading) return <Carregando />;
  if (q.isError || !n) {
    const naoTem = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Vazio icone={<Newspaper size={20} />} titulo={naoTem ? 'Esta notícia não está disponível' : 'Não deu para abrir a notícia'}
        texto={naoTem ? 'Ela saiu do ar ou não é para o seu acesso.' : mensagemErro(q.error)}
        acao={<Link to="/portal/noticias" className="btn-primary">Ver as notícias</Link>} />
    );
  }
  const arquivos = mapaDeArquivos(n.arquivos);
  const mais = (outras.data?.items ?? []).filter((x) => x.id !== n.id).slice(0, 3);
  return (
    <>
      <article className="max-w-[760px]">
        <Voltar para="/portal/noticias" texto="Notícias" />
        <Assinatura n={n} className="mt-1" />
        <h1 className="p-titulo mt-1">{n.titulo}</h1>
        {n.resumo && <p className="text-[16.5px] leading-[26px] text-ink-2 mt-2">{n.resumo}</p>}
        {n.videoPrincipal && <div className="mt-5"><VideoDoTutorial a={arquivos[n.videoPrincipal.id] ?? n.videoPrincipal} principal /></div>}
        {temCorpo(n.texto, n.videoPrincipal?.id) && (
          <div className="mt-5 p-superficie p-4 sm:p-7" id="portal-materia">
            <CorpoDoTutorial texto={n.texto} arquivos={arquivos} omitir={n.videoPrincipal?.id} />
          </div>
        )}
      </article>
      {mais.length > 0 && (
        <Secao titulo="Outras notícias" id="portal-outras-noticias">
          {/* sempre na grade de três: duas notícias não viram duas capas enormes */}
          <ul className={grade(3)}>{mais.map((x) => <CartaoDeNoticia key={x.id} n={x} />)}</ul>
        </Secao>
      )}
    </>
  );
}
