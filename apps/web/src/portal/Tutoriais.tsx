/**
 * Portal do cliente — os tutoriais (Patch 1.8; a cara nova e o "Isso resolveu?" guardado, 2.5).
 *
 *  - Tutoriais: tudo o que a empresa vê, separado por produto (ou, dentro de um produto, por módulo).
 *  - Busca: o que a pessoa procurou. A busca enviada fica guardada para a equipe (Base dos clientes › Uso): o que os clientes
 *    procuram e não acham são os próximos tutoriais a escrever.
 *  - O tutorial: o vídeo, o passo a passo e, no fim, o "Isso resolveu?" — a resposta de cada pessoa fica guardada (a última), e
 *    o "não" oferece abrir um chamado ali mesmo, ou o WhatsApp do suporte.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Check, ChevronRight, Copy, Search, Share2, ThumbsDown, ThumbsUp } from 'lucide-react';
import { api } from '../api/index.js';
import { ApiError, type EuPortal, type TutorialAchado, type TutorialDoCliente } from '../api/types.js';
import { mensagemErro, useToast } from '../components/ui/index.js';
import { data as dataCurta } from '../lib/format.js';
import { CorpoDoTutorial, linkDoPortal, mapaDeArquivos, temCorpo, VideoDoTutorial } from './Corpo.js';
import { BotaoSuporte, ContatoDoSuporte, linkDoSuporte, useSobre, useTituloDaAba } from './comum.js';
import { useInicio } from './Inicio.js';
import {
  BotaoAbrirChamado, CaixaDeBusca, CapaDeTutorial, Carregando, CartaoSuporte, Erro, erroDoPortal, LinhaDeTutorial, Pilula, Secao, useComoAbrirChamado, Vazio,
} from './pecas.js';
import { destaquesDosTutoriais } from './logica.js';

// ---------- a lista: tudo, ou um produto ----------

export function Tutoriais({ eu }: { eu: EuPortal }) {
  const { id } = useParams();
  const inicio = useInicio();
  const lista = useQuery({ queryKey: ['portal', 'tutoriais', id ?? 'todos'], queryFn: () => api.portal.tutoriais(id ? { produto: id } : {}), placeholderData: (a) => a, staleTime: 60_000 });
  const produtos = (inicio.data?.produtos ?? []).filter((p) => p.tutoriais > 0);
  const produto = id === 'geral' ? { nome: 'Geral', cor: null as string | null } : id ? inicio.data?.produtos.find((x) => x.id === id) : undefined;
  useTituloDaAba(produto?.nome ?? 'Tutoriais', eu.portal.titulo);

  // tudo: um grupo por produto (o "Geral" por último); um produto: um grupo por módulo (o do produto inteiro primeiro)
  const grupos = useMemo(() => {
    const itens = lista.data?.items ?? [];
    const m = new Map<string, { nome: string; cor: string | null; itens: TutorialAchado[] }>();
    for (const t of itens) {
      const chave = id ? t.modulo?.id ?? '' : t.produto?.id ?? 'geral';
      const nome = id ? t.modulo?.nome ?? (id === 'geral' ? 'Geral' : `${produto?.nome ?? 'Produto'}: o geral`) : t.produto?.nome ?? 'Geral';
      if (!m.has(chave)) m.set(chave, { nome, cor: id ? null : t.produto?.cor ?? null, itens: [] });
      m.get(chave)!.itens.push(t);
    }
    const ordem = (chave: string) => (id ? (chave === '' ? -1 : 0) : chave === 'geral' ? 1 : 0);
    return [...m.entries()].sort(([a, ga], [b, gb]) => ordem(a) - ordem(b) || ga.nome.localeCompare(gb.nome, 'pt-BR')).map(([chave, g]) => ({ chave, ...g }));
  }, [lista.data, id, produto?.nome]);
  const destaques = useMemo(() => destaquesDosTutoriais(lista.data?.items ?? []), [lista.data]);

  const pilula = (para: string, nome: string, n: number | null, ativo: boolean) => <Pilula key={para} para={para} ativo={ativo} n={n}>{nome}</Pilula>;

  return (
    <>
      <h1 className="p-titulo">Tutoriais</h1>
      <p className="p-texto mt-1">O passo a passo, os vídeos e os manuais {eu.equipe ? 'de todos os produtos.' : 'dos produtos da sua empresa.'}</p>
      <div className="mt-4 max-w-[620px]"><CaixaDeBusca clara /></div>

      {inicio.data && (produtos.length > 0 || inicio.data.geral > 0) && (
        <nav className="mt-4 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto sem-barra py-1" aria-label="Escolher o produto" id="portal-filtro-produtos">
          {pilula('/portal/tutoriais', 'Todos', inicio.data.total, !id)}
          {produtos.map((p) => pilula(`/portal/produto/${p.id}`, p.nome, p.tutoriais, id === p.id))}
          {inicio.data.geral > 0 && pilula('/portal/produto/geral', 'Geral', inicio.data.geral, id === 'geral')}
        </nav>
      )}

      {lista.isLoading ? <Carregando /> : lista.isError ? <Erro e={lista.error} onTentar={() => void lista.refetch()} /> : !lista.data?.items.length ? (
        <div className="mt-6"><Vazio icone={<BookOpen size={20} />} titulo={id ? 'Nenhum tutorial aqui ainda' : 'Os tutoriais aparecem aqui'}
          texto={id ? 'Este produto ainda não tem passo a passo publicado. Enquanto isso, o suporte ajuda.' : 'Assim que a equipe publicar o passo a passo dos seus produtos, ele aparece nesta página.'}
          acao={id ? <Link to="/portal/tutoriais" className="btn-secondary">Ver todos os tutoriais</Link> : undefined} /></div>
      ) : (
        <div className={lista.isPlaceholderData ? 'opacity-60' : ''}>
          {/* o destaque (08/12): o que a equipe marcou, no alto — "o tutorial geral com todo o passeio pelo módulo" */}
          {destaques.length > 0 && (
            <Secao titulo="Em destaque" id="portal-destaques" className="!mt-6">
              {/* um, dois ou três por linha: a grade acompanha (dois destaques não deixam o buraco de um terceiro) */}
              <ul className={`grid grid-cols-1 gap-x-5 gap-y-6 ${destaques.length === 1 ? 'sm:max-w-[520px]' : destaques.length === 2 || destaques.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
                {destaques.map((t) => <CapaDeTutorial key={t.id} t={t} />)}
              </ul>
            </Secao>
          )}
          {grupos.map((g) => (
            <section key={g.chave} className="mt-6" aria-label={g.nome}>
              {(grupos.length > 1 || !id) && (
                <h2 className="p-h3 mb-2 flex items-center gap-2">
                  {!id && <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ background: g.cor ?? 'var(--accent)' }} />}{g.nome}
                </h2>
              )}
              <ul className="p-superficie p-lista">{g.itens.map((t) => <LinhaDeTutorial key={t.id} t={t} semProduto />)}</ul>
            </section>
          ))}
        </div>
      )}

      <CartaoSuporte mensagem={`Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Tenho uma dúvida${produto ? ` sobre ${produto.nome}` : ''}.`}
        abrir={{ eu, assunto: produto && id !== 'geral' ? { sobre: `sobre o ${produto.nome}` } : {} }} />
    </>
  );
}

// ---------- a busca ----------

export function Busca({ eu }: { eu: EuPortal }) {
  const [sp] = useSearchParams();
  const q = (sp.get('q') ?? '').trim();
  // `registrar`: a busca enviada fica guardada para a equipe; por isso ela não é refeita sozinha (voltar para a aba não conta de novo)
  const lista = useQuery({
    queryKey: ['portal', 'busca', q], queryFn: () => api.portal.tutoriais({ q, registrar: true }), enabled: !!q,
    staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  useTituloDaAba(q ? `Busca: ${q}` : 'Buscar', eu.portal.titulo);
  const n = lista.data?.total ?? 0;
  return (
    <>
      <h1 className="p-titulo">Buscar</h1>
      <div className="mt-4 max-w-[620px]"><CaixaDeBusca clara inicial={q} autoFocus={!q} /></div>
      {!q ? <p className="p-texto mt-5">Escreva o que você quer fazer: “transferir uma ligação”, “ouvir a gravação”, “ramal no celular”.</p>
        : lista.isLoading ? <Carregando texto="Procurando…" /> : lista.isError ? <Erro e={lista.error} onTentar={() => void lista.refetch()} /> : n > 0 ? (
          <>
            <p className="p-miudo mt-5 mb-2" role="status">{n} {n === 1 ? 'tutorial' : 'tutoriais'} para “{q}”</p>
            <ul className="p-superficie p-lista" id="portal-achados">{lista.data!.items.map((t) => <LinhaDeTutorial key={t.id} t={t} trecho={t.trecho} />)}</ul>
          </>
        ) : (
          <div className="mt-5" id="portal-sem-resultado">
            <Vazio icone={<Search size={20} />} titulo={`Nada para “${q}”`}
              texto="Tente outras palavras: o nome do botão, o que aparece na tela, ou o que você quer fazer. Se não achar, a equipe ajuda."
              acao={<>
                <BotaoAbrirChamado eu={eu} assunto={{ titulo: q, sobre: `sobre “${q}” (não achei nos tutoriais)` }} />
                <Link to="/portal/tutoriais" className="btn-secondary">Ver todos os tutoriais</Link>
              </>} />
          </div>
        )}
      <CartaoSuporte titulo={q ? 'Não achou?' : undefined}
        mensagem={q ? `Olá! Procurei “${q}” na ${eu.portal.titulo} e não achei. Sou ${eu.nome}, da ${eu.cliente.nome}.` : `Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Preciso de ajuda com…`} />
    </>
  );
}

// ---------- o tutorial ----------

export function TutorialPagina({ eu }: { eu: EuPortal }) {
  const { caminho = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const q = useQuery({ queryKey: ['portal', 'tutorial', caminho], queryFn: () => api.portal.tutorial(caminho), retry: false, staleTime: 60_000 });
  const t = q.data;
  const doProduto = useQuery({
    queryKey: ['portal', 'tutoriais', t?.produto?.id ?? 'geral'], queryFn: () => api.portal.tutoriais({ produto: t?.produto?.id ?? 'geral' }),
    enabled: !!t, staleTime: 60_000,
  });
  useTituloDaAba(t?.titulo, eu.portal.titulo);
  // o título mudou depois que o link foi mandado: o endereço se ajeita sozinho (o número é o que vale)
  useEffect(() => { if (t && t.caminho !== `/portal/a/${caminho}`) navigate(t.caminho, { replace: true }); }, [t, caminho, navigate]);

  if (q.isLoading) return <Carregando />;
  if (q.isError || !t) {
    const naoTem = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Vazio icone={<BookOpen size={20} />} titulo={naoTem ? 'Este tutorial não está disponível' : 'Não deu para abrir o tutorial'}
        texto={naoTem ? 'Ele saiu do ar ou não é de um produto da sua empresa.' : mensagemErro(q.error)}
        acao={<><Link to="/portal/tutoriais" className="btn-primary">Ver os tutoriais</Link><Link to="/portal/busca" className="btn-secondary"><Search size={15} aria-hidden /> Buscar</Link></>} />
    );
  }
  const link = linkDoPortal(t.caminho);
  const arquivos = mapaDeArquivos(t.arquivos);
  const outros = (doProduto.data?.items ?? []).filter((x) => x.id !== t.id).slice(0, 4);
  const copiar = async () => { try { await navigator.clipboard.writeText(link); toast.push('ok', 'Link copiado'); } catch { toast.push('erro', 'Não deu para copiar. Copie o endereço lá em cima.'); } };
  const compartilhar = typeof navigator !== 'undefined' && 'share' in navigator
    ? async () => { try { await navigator.share({ title: t.titulo, url: link }); } catch { /* a pessoa desistiu */ } }
    : null;
  const produtoLink = `/portal/produto/${t.produto?.id ?? 'geral'}`;

  return (
    <article className="max-w-[760px]">
      <nav className="flex items-center gap-1 text-[13.5px] text-muted min-w-0 min-h-[44px] -mt-2" aria-label="Onde você está">
        <Link to="/portal/tutoriais" className="font-semibold text-ink-2 hover:text-ink shrink-0">Tutoriais</Link>
        <ChevronRight size={14} className="shrink-0" aria-hidden />
        <Link to={produtoLink} className="font-semibold text-ink-2 hover:text-ink inline-flex items-center gap-1.5 min-w-0">
          <span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={{ background: t.produto?.cor ?? 'var(--accent)' }} /><span className="truncate">{t.produto?.nome ?? 'Geral'}{t.modulo ? `, ${t.modulo.nome}` : ''}</span>
        </Link>
      </nav>
      <h1 className="p-titulo">{t.titulo}</h1>
      {t.resumo && <p className="text-[16.5px] leading-[26px] text-ink-2 mt-2">{t.resumo}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-3">
        <span className="p-miudo mr-auto">Atualizado em {dataCurta(t.atualizadoEm)}</span>
        {compartilhar && <button type="button" className="btn-secondary btn-sm" onClick={compartilhar}><Share2 size={14} aria-hidden /> Compartilhar</button>}
        <button type="button" className="btn-secondary btn-sm" onClick={copiar}><Copy size={14} aria-hidden /> Copiar link</button>
      </div>

      {/* o vídeo principal (1.9): o ponto principal do tutorial, logo acima do passo a passo */}
      {t.videoPrincipal && <div className="mt-5"><VideoDoTutorial a={arquivos[t.videoPrincipal.id] ?? t.videoPrincipal} principal /></div>}

      {temCorpo(t.texto, t.videoPrincipal?.id) && (
        <div className="mt-5 p-superficie p-4 sm:p-7" id="portal-passo-a-passo">
          <CorpoDoTutorial texto={t.texto} arquivos={arquivos} omitir={t.videoPrincipal?.id} />
        </div>
      )}

      <Resolveu eu={eu} t={t} link={link} caminho={caminho} />

      {outros.length > 0 && (
        <Secao titulo={`Mais de ${t.produto?.nome ?? 'Geral'}`} acao={<Link to={produtoLink} className="link font-semibold text-[14px] min-h-[44px] inline-flex items-center">Ver todos</Link>}>
          <ul className="p-superficie p-lista">{outros.map((x) => <LinhaDeTutorial key={x.id} t={x} semProduto />)}</ul>
        </Secao>
      )}
    </article>
  );
}

/**
 * "Isso resolveu?" (2.5): a resposta de cada pessoa fica guardada (a última vale) e a equipe vê, em Base dos clientes › Uso,
 * quais tutoriais não resolvem. O "não" não deixa a pessoa na mão: abre um chamado ali mesmo (já com o nome do tutorial) ou
 * chama o suporte no WhatsApp. A resposta da equipe (o login do Gestor) não é guardada.
 */
function Resolveu({ eu, t, link, caminho }: { eu: EuPortal; t: TutorialDoCliente; link: string; caminho: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const sobre = useSobre();
  const como = useComoAbrirChamado(eu);
  // o que a pessoa acabou de responder (antes de o servidor confirmar) vale sobre o que estava guardado
  const [agora, setAgora] = useState<{ de: number; resolveu: boolean | null } | null>(null);
  const resposta = agora && agora.de === t.numero ? agora.resolveu : t.minhaAvaliacao;
  const avaliar = useMutation({
    mutationFn: (resolveu: boolean) => api.portal.avaliar(String(t.numero), resolveu),
    onSuccess: (_r, resolveu) => { if (!eu.equipe) qc.setQueryData<TutorialDoCliente>(['portal', 'tutorial', caminho], (x) => (x ? { ...x, minhaAvaliacao: resolveu } : x)); },
    onError: (e) => { setAgora(null); toast.push('erro', erroDoPortal(e)); },
  });
  const responder = (resolveu: boolean) => { setAgora({ de: t.numero, resolveu }); avaliar.mutate(resolveu); };
  const ajuda = `Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Vi o tutorial “${t.titulo}” e ainda preciso de ajuda.\n${link}`;
  const mudar = <button type="button" className="link text-[13.5px] font-semibold min-h-[44px]" onClick={() => setAgora({ de: t.numero, resolveu: null })}>Mudar a resposta</button>;
  return (
    <section className="mt-5 p-superficie p-4 sm:p-5" aria-live="polite" id="portal-resolveu">
      {resposta === null ? (
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="p-h3 mr-auto">Isso resolveu?</h2>
          <button type="button" className="btn-secondary" onClick={() => responder(true)} id="portal-resolveu-sim"><ThumbsUp size={15} aria-hidden /> Sim</button>
          <button type="button" className="btn-secondary" onClick={() => responder(false)} id="portal-resolveu-nao"><ThumbsDown size={15} aria-hidden /> Não</button>
        </div>
      ) : resposta ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-[15px] flex items-center gap-2 mr-auto"><Check size={18} className="text-ok shrink-0" aria-hidden /> Que bom! Se precisar de novo, é só voltar aqui.</p>
          {mudar}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="p-h3">A gente ajuda</h2>
            <p className="p-texto mt-0.5">
              {como === 'portal' ? 'Abra um chamado: ele já vai com o nome deste tutorial, e você acompanha a resposta por aqui.'
                : como === 'whatsapp' ? <>Abra um chamado pelo WhatsApp do suporte, <b className="text-ink whitespace-nowrap">{sobre.data?.whatsapp}</b>: pelo botão, a mensagem já vai com o nome deste tutorial.</>
                  : 'Fale com o suporte da Ingline.'}
            </p>
            {!como && !linkDoSuporte(sobre.data, ajuda) && <ContatoDoSuporte sobre={sobre.data} className="mt-1" />}
            {mudar}
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <BotaoAbrirChamado eu={eu} id="portal-resolveu-abrir"
              assunto={{ titulo: `Preciso de ajuda com: ${t.titulo}`, produtoId: t.produto?.id ?? null, sobre: `sobre o tutorial “${t.titulo}”, que não resolveu`, link }} />
            {como !== 'whatsapp' && <BotaoSuporte sobre={sobre.data} mensagem={ajuda} className={como ? 'btn-secondary' : 'btn-primary'}>Falar no WhatsApp</BotaoSuporte>}
          </div>
        </div>
      )}
      {eu.equipe && resposta !== null && <p className="p-miudo mt-2">Você entrou com o login da equipe: a sua resposta não é guardada (só a dos clientes conta).</p>}
    </section>
  );
}
