/**
 * As peças das páginas do portal do cliente (Patch 2.5): a pétala da marca, a busca, a linha e a capa do tutorial, a situação
 * do chamado, a conversa com a equipe e os estados de sempre (carregando, erro, vazio). A cara delas mora em `tema.css`.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, MessageCircle, PlayCircle, Plus, Search, Send } from 'lucide-react';
import { DICA_SITUACAO_NO_PORTAL, linkWhatsApp, NOME_SITUACAO_NO_PORTAL, type ComentarioDoPortal, type SituacaoNoPortal } from '@gestor/shared';
import type { CartaoTutorial, EuPortal } from '../api/types.js';
import { mensagemErro, Spinner } from '../components/ui/index.js';
import { BotaoSuporte, ContatoDoSuporte, primeiroNome, useSobre } from './comum.js';
import { comoAbrirChamado, fraseDoErro, mensagemParaAbrirChamado, quando, type ComoAbrirChamado } from './logica.js';

/** O erro como o cliente lê (o limite de pedidos, em português). */
export const erroDoPortal = (e: unknown) => fraseDoErro(e, mensagemErro);

// ---------- as abas em pílula ----------

/** Uma aba em pílula (os produtos dos Tutoriais, o Chamados e Relatório dos Meus chamados): a de agora fica marcada. */
export function Pilula({ para, ativo, children, n }: { para: string; ativo: boolean; children: ReactNode; n?: number | null }) {
  return (
    <Link to={para} aria-current={ativo ? 'page' : undefined}
      className={`inline-flex items-center gap-1.5 shrink-0 min-h-[40px] px-4 rounded-full text-[14px] font-semibold ${ativo ? 'bg-accent-soft text-accent-ink' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-2'}`}>
      {children}{n != null && <span className={`tnum text-[12.5px] ${ativo ? '' : 'text-muted'}`}>{n}</span>}
    </Link>
  );
}

// ---------- a marca ----------

/**
 * A pétala do símbolo da Ingline, como enfeite (a faixa do Início, a capa desenhada da notícia). `giro` em graus;
 * `opacidade` de 0 a 1. É decoração: o leitor de tela não a lê.
 */
export function Petala({ tamanho, giro = 0, opacidade = 1, cor, className = '', style }: { tamanho: number; giro?: number; opacidade?: number; cor?: string; className?: string; style?: React.CSSProperties }) {
  // cada pétala tem o seu degradê (o id não pode repetir na página)
  const [id] = useState(() => `petala-${Math.random().toString(36).slice(2, 9)}`);
  return (
    <svg aria-hidden width={tamanho} height={tamanho} viewBox="0 0 200 200" className={`p-petala ${className}`}
      style={{ ...style, ['--p-giro' as string]: `${giro}deg`, ['--p-de' as string]: `${giro - 14}deg`, ['--p-opacidade' as string]: String(opacidade) }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={cor ?? '#3b5bff'} /><stop offset="1" stopColor={cor ?? '#8a4bff'} />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M180 20 C120 10 40 40 30 110 C26 150 60 180 95 172 C130 164 140 125 120 100 C105 80 130 40 180 20Z" />
    </svg>
  );
}

// ---------- a página ----------

export function Voltar({ para, texto }: { para: string; texto: string }) {
  return <Link to={para} className="inline-flex items-center gap-1.5 min-h-[44px] -mt-2 text-[14px] font-semibold text-ink-2 hover:text-ink"><ArrowLeft size={16} aria-hidden /> {texto}</Link>;
}

/** O título de uma parte da página, com a ação dela ao lado (um link "Ver todos", um botão). */
export function Secao({ titulo, acao, children, id, className = '' }: { titulo: string; acao?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <section className={`mt-8 ${className}`} aria-labelledby={id}>
      <div className="flex items-end justify-between gap-3 mb-3">
        <h2 className="p-subtitulo" id={id}>{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return <div className="flex items-center justify-center gap-2 py-12 text-muted" role="status"><Spinner /> {texto}</div>;
}

export function Erro({ e, onTentar }: { e: unknown; onTentar?: () => void }) {
  return (
    <div className="p-superficie p-5 mt-4" role="alert">
      <p className="p-h3">Não deu para carregar</p>
      <p className="p-texto mt-1">{erroDoPortal(e)}</p>
      {onTentar && <button type="button" className="btn-secondary mt-3" onClick={onTentar}>Tentar de novo</button>}
    </div>
  );
}

/** A página (ou a parte dela) sem nada ainda: o que é, e o que dá para fazer. */
export function Vazio({ icone, titulo, texto, acao }: { icone: ReactNode; titulo: string; texto: string; acao?: ReactNode }) {
  return (
    <div className="p-superficie px-5 py-9 text-center">
      <span className="p-azulejo p-azulejo-claro mx-auto" aria-hidden>{icone}</span>
      <p className="p-h3 mt-3">{titulo}</p>
      <p className="p-texto mt-1 max-w-[46ch] mx-auto">{texto}</p>
      {acao && <div className="mt-4 flex flex-wrap justify-center gap-2">{acao}</div>}
    </div>
  );
}

// ---------- a busca ----------

/** A busca dos tutoriais: enviar leva para a página de busca (é lá que a busca fica guardada para a equipe ver o que falta). */
export function CaixaDeBusca({ inicial = '', clara = false, autoFocus = false }: { inicial?: string; clara?: boolean; autoFocus?: boolean }) {
  const navigate = useNavigate();
  const [q, setQ] = useState(inicial);
  useEffect(() => { setQ(inicial); }, [inicial]);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) navigate(`/portal/busca?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <form onSubmit={enviar} role="search" className={`p-busca ${clara ? 'p-busca-clara' : ''}`}>
      <Search size={19} aria-hidden className={clara ? 'text-muted' : 'text-[#686e90]'} />
      <input type="search" enterKeyHint="search" id="portal-busca" placeholder="Ex.: transferir uma ligação" aria-label="Procurar nos tutoriais" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} />
      <button type="submit">Buscar</button>
    </form>
  );
}

// ---------- os tutoriais ----------

/** O quadradinho do produto: a cor do catálogo e a primeira letra. */
export function AzulejoDoProduto({ nome, cor, children }: { nome: string; cor?: string | null; children?: ReactNode }) {
  return (
    <span className="p-azulejo font-display font-extrabold text-[17px]" style={cor ? { background: cor } : undefined} aria-hidden>
      {children ?? nome.slice(0, 1).toUpperCase()}
    </span>
  );
}

// o tópico (2.6) diz mais que o módulo: "LinePBX › Equipamento"
const ondeFica = (t: Pick<CartaoTutorial, 'produto' | 'modulo' | 'topico'>) => {
  const parte = t.topico?.nome ?? t.modulo?.nome;
  return `${t.produto?.nome ?? 'Geral'}${parte ? ` › ${parte}` : ''}`;
};

/** Um tutorial numa lista: a linha inteira é o link. `trecho`: onde a busca bateu. */
export function LinhaDeTutorial({ t, trecho, semProduto = false }: { t: CartaoTutorial; trecho?: Array<{ texto: string; achado: boolean }> | null; semProduto?: boolean }) {
  return (
    <li className="p-linha">
      <span className="min-w-0 flex-1">
        <Link to={t.caminho} className="p-linha-link block font-semibold text-[15.5px] leading-snug text-ink">{t.titulo}</Link>
        {trecho?.length
          ? <span className="block text-[14px] text-ink-2 line-clamp-2 mt-0.5">{trecho.map((p, i) => (p.achado ? <mark key={i} className="bg-signal-soft text-ink rounded px-0.5">{p.texto}</mark> : <span key={i}>{p.texto}</span>))}</span>
          : t.resumo ? <span className="block text-[14px] text-ink-2 line-clamp-1 mt-0.5">{t.resumo}</span> : null}
        {(!semProduto || t.temVideo) && (
          <span className="flex items-center gap-2 mt-1 text-[12.5px] text-muted">
            {!semProduto && <span className="inline-flex items-center gap-1.5 min-w-0"><span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={{ background: t.produto?.cor ?? 'var(--accent)' }} /><span className="truncate">{ondeFica(t)}</span></span>}
            {t.temVideo && <span className="inline-flex items-center gap-1 font-semibold text-accent shrink-0"><PlayCircle size={13} aria-hidden /> com vídeo</span>}
          </span>
        )}
      </span>
      <ChevronRight size={18} className="text-muted shrink-0" aria-hidden />
    </li>
  );
}

/**
 * Um tutorial em destaque (a página Tutoriais, 08/12): a capa desenhada (a cor do produto num brilho e na pétala; o título dentro) e o resumo embaixo. O
 * cartão inteiro é o link.
 */
export function CapaDeTutorial({ t }: { t: CartaoTutorial }) {
  const cor = t.produto?.cor ?? '#7134f2';
  return (
    <li className="relative group">
      <div className="p-capa" style={{ ['--p-cor' as string]: cor }}>
        <Petala tamanho={170} giro={8} opacidade={0.42} cor={cor} style={{ right: -22, top: -40 }} />
        {t.temVideo && <span className="p-capa-play"><PlayCircle size={16} aria-hidden style={{ color: cor }} /> Com vídeo</span>}
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2"><span aria-hidden className="w-2 h-2 rounded-full" style={{ background: cor }} />{ondeFica(t)}</span>
        <Link to={t.caminho} className="block mt-1 font-display font-extrabold text-[18px] leading-[23px] tracking-[-0.2px] text-ink group-hover:text-accent after:absolute after:inset-0 after:rounded-[16px] max-w-[26ch]">{t.titulo}</Link>
      </div>
      {t.resumo && <p className="text-[14px] text-ink-2 line-clamp-2 mt-2">{t.resumo}</p>}
    </li>
  );
}

// ---------- os chamados ----------

export function Situacao({ s }: { s: SituacaoNoPortal }) {
  return <span className="p-situacao" data-situacao={s} title={DICA_SITUACAO_NO_PORTAL[s]}>{NOME_SITUACAO_NO_PORTAL[s]}</span>;
}

/**
 * A conversa com a equipe (no chamado e na implantação): as mensagens — as da pessoa à direita, as da equipe à esquerda — e a
 * caixa de escrever. `onEnviar` devolve a promessa do envio; a caixa só limpa quando dá certo. Com `rolavel` (a coluna ao lado da
 * implantação, 2.6.4), as mensagens rolam por dentro e a última fica à vista.
 */
export function Conversa({ mensagens, podeEscrever, fechada, onEnviar, rotulo = 'Escrever para a equipe', vazia, rolavel = false, id = 'portal-mensagem' }: {
  mensagens: ComentarioDoPortal[]; podeEscrever: boolean; fechada?: string; onEnviar: (texto: string) => Promise<unknown>; rotulo?: string; vazia?: string; rolavel?: boolean; id?: string;
}) {
  const lista = useRef<HTMLOListElement>(null);
  const [temAcima, setTemAcima] = useState(false);
  const olhar = () => setTemAcima((lista.current?.scrollTop ?? 0) > 4);
  useEffect(() => { if (rolavel && lista.current) { lista.current.scrollTop = lista.current.scrollHeight; olhar(); } }, [rolavel, mensagens.length]);
  const [texto, setTexto] = useState('');
  const [mandando, setMandando] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!texto.trim() || mandando) return;
    setMandando(true); setErro('');
    try { await onEnviar(texto); setTexto(''); } catch (x) { setErro(erroDoPortal(x)); } finally { setMandando(false); }
  };
  return (
    <div>
      {mensagens.length > 0 ? (
        <ol ref={lista} className={`flex flex-col gap-3 ${rolavel ? 'p-conversa-rolavel' : ''}`} aria-label="Mensagens"
          tabIndex={rolavel ? 0 : undefined} onScroll={rolavel ? olhar : undefined} data-tem-acima={temAcima ? '' : undefined}>
          {mensagens.map((m) => (
            <li key={m.id} className="flex flex-col" data-de={m.de}>
              <span className={`text-[12.5px] text-muted mb-1 ${m.de === 'cliente' ? 'self-end' : ''}`}>
                <b className="font-semibold text-ink-2">{m.de === 'equipe' ? `${primeiroNome(m.autor)}, da equipe` : m.autor}</b> <time dateTime={m.em}>{quando(m.em)}</time>
              </span>
              <p className="p-fala" data-de={m.de}>{m.texto}</p>
            </li>
          ))}
        </ol>
      ) : vazia ? <p className="p-texto">{vazia}</p> : null}
      {podeEscrever ? (
        <form onSubmit={enviar} className={mensagens.length || vazia ? 'mt-4' : ''}>
          <label className="label" htmlFor={id}>{rotulo}</label>
          <textarea id={id} className="input min-h-[92px]" value={texto} maxLength={3000} placeholder="Escreva aqui…"
            onChange={(e) => { setTexto(e.target.value); setErro(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void enviar(); }} />
          {erro && <p className="text-bad text-[14px] mt-1.5" role="alert">{erro}</p>}
          <div className="mt-2 flex justify-end">
            <button className="btn-primary" disabled={!texto.trim() || mandando}>{mandando ? <Spinner className="!text-current" /> : <><Send size={15} aria-hidden /> Enviar</>}</button>
          </div>
        </form>
      ) : fechada ? <p className="p-miudo mt-4">{fechada}</p> : null}
    </div>
  );
}

// ---------- o suporte ----------

/** Para onde o Abrir chamado desta pessoa leva: o formulário do portal, o WhatsApp do suporte ou nenhum (08/12). */
export function useComoAbrirChamado(eu: Pick<EuPortal, 'mostra'>): ComoAbrirChamado | null {
  const sobre = useSobre();
  return comoAbrirChamado(eu.mostra, sobre.data?.whatsapp);
}

/** O que o Abrir chamado já leva: o título do formulário e o complemento da mensagem do WhatsApp ("sobre o tutorial …"). */
export type AssuntoDoChamado = { titulo?: string; sobre?: string; produtoId?: string | null; link?: string };

/**
 * O botão Abrir chamado (08/12): o formulário do portal, quando os ajustes ligam; senão, o WhatsApp do suporte, com a mensagem
 * pronta (quem é, de que empresa e sobre o quê). Sem os dois, não aparece.
 */
export function BotaoAbrirChamado({ eu, assunto = {}, texto = 'Abrir chamado', className = 'btn-primary', id }: {
  eu: EuPortal; assunto?: AssuntoDoChamado; texto?: string; className?: string; id?: string;
}) {
  const sobre = useSobre();
  const como = comoAbrirChamado(eu.mostra, sobre.data?.whatsapp);
  if (como === 'portal') {
    const state = assunto.titulo || assunto.produtoId ? { titulo: assunto.titulo, produtoId: assunto.produtoId ?? null } : undefined;
    return <Link to="/portal/chamados/novo" state={state} className={className} id={id}><Plus size={16} aria-hidden /> {texto}</Link>;
  }
  if (como !== 'whatsapp') return null;
  const mensagem = mensagemParaAbrirChamado({ nome: eu.nome, empresa: eu.cliente.nome, sobre: assunto.sobre, link: assunto.link });
  return (
    <a href={linkWhatsApp(mensagem, sobre.data!.whatsapp)} target="_blank" rel="noreferrer" className={className} id={id} data-abre="whatsapp"
      aria-label={`${texto} pelo WhatsApp do suporte`} title="Abre o WhatsApp do suporte com a mensagem pronta">
      <MessageCircle size={16} aria-hidden /> {texto}
    </a>
  );
}

/**
 * "Não achou?": o suporte por extenso e os botões. Com `abrir`, vem o Abrir chamado: pelo formulário, ele fica ao lado do
 * WhatsApp; quando o Abrir chamado já é o WhatsApp, é o único botão (dois botões para o mesmo lugar só confundem).
 */
export function CartaoSuporte({ mensagem, titulo = 'Não achou o que procurava?', texto = 'A gente responde e, se precisar, faz junto com você.', abrir }: {
  mensagem: string; titulo?: string; texto?: string; abrir?: { eu: EuPortal; assunto?: AssuntoDoChamado };
}) {
  const sobre = useSobre();
  const como = abrir ? comoAbrirChamado(abrir.eu.mostra, sobre.data?.whatsapp) : null;
  if (!sobre.data?.whatsapp && !sobre.data?.email && !como) return null;
  return (
    <section className="mt-8 p-superficie p-5 flex flex-col sm:flex-row sm:items-center gap-4">
      <span className="p-azulejo" aria-hidden><MessageCircle size={20} /></span>
      <div className="min-w-0 flex-1">
        <p className="p-h3">{titulo}</p>
        <p className="p-texto">{texto}</p>
        <ContatoDoSuporte sobre={sobre.data} className="mt-0.5" />
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {abrir && como && <BotaoAbrirChamado eu={abrir.eu} assunto={abrir.assunto} />}
        {como !== 'whatsapp' && <BotaoSuporte sobre={sobre.data} mensagem={mensagem} className={como ? 'btn-secondary' : 'btn-primary'} />}
      </div>
    </section>
  );
}
