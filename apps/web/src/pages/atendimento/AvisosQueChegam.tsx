/**
 * Os avisos que chegam (2.0, o pedido do Luan na prévia: "além do sininho, você tem como mandar
 * notificação no navegador? E também aparecer uma notificação menos sucinta do que o sininho").
 *
 * O sininho continua sendo a lista de tudo. Além dele, o que chega com o Gestor aberto aparece:
 *  - na tela: um cartão que sai do canto do sininho (no computador, embaixo, ao lado do menu; no celular,
 *    embaixo da barra de cima), com o que aconteceu, o chamado e o botão "Abrir o chamado". Fica fixo até
 *    a pessoa abrir o chamado ou fechar no X (o pedido do Luan: "quero que fique fixo até o usuário clicar
 *    para entrar ou no X") — fechar não marca como lido: continua no sininho. Aparecem os 3 mais novos; os
 *    outros esperam a vez (fechou um, aparece o próximo), e "Fechar todos" limpa a fila. O aviso lido em
 *    outro lugar (no sininho, em outra aba) sai da tela. Com a lista do sininho aberta, os cartões somem e
 *    não chegam outros (2.6.6): tudo o que eles dizem está nela.
 *  - no navegador: a notificação do sistema (a do Windows, do Mac), para quem ligou e o navegador
 *    permitiu, e só quando o Gestor não está na frente (outra aba, minimizado, outro programa) — com ele
 *    na frente, o cartão basta. Também fica até a pessoa clicar ou fechar (no Mac, depende do estilo de
 *    aviso do navegador nos Ajustes do sistema). Clicar nela traz o Gestor com o chamado aberto.
 *
 * Um vigia só, na moldura das telas (o sininho aparece duas vezes: no menu do computador e na barra do
 * celular). Ele relê os avisos a cada 30 segundos, também com o Gestor em segundo plano (o navegador pode
 * espaçar para 1 minuto). O que já estava lá quando a tela abriu não pula. Cada pessoa liga e desliga
 * no sininho, e vale para este navegador.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, AtSign, Bell, CalendarClock, CalendarPlus, Eye, GitBranch, Hourglass, Inbox, MessageSquare, MessagesSquare, NotebookPen, Siren, TriangleAlert, UserX, X, type LucideIcon } from 'lucide-react';
import { diaCurto, type AvisoNaTela, type TipoAviso } from '@gestor/shared';
import { api } from '../../api/index.js';
import { useAuth } from '../../lib/auth.js';
import { enderecoDoEvento } from '../calendario/comum.js';
import { useAbrirChamado } from './comum.js';

// =====================================================================
//  O QUE CADA AVISO É (o sininho usa o mesmo)
// =====================================================================

export const ICONE_DO_AVISO: Record<TipoAviso, { Icone: LucideIcon; cor: string; fundo: string; titulo: string }> = {
  recebeu: { Icone: Inbox, cor: 'text-accent', fundo: 'bg-accent-soft', titulo: 'Chamado para você' },
  // alguém citou a pessoa com @ numa anotação (o pedido do Luan: avisa mesmo quem não observa)
  citado: { Icone: AtSign, cor: 'text-accent', fundo: 'bg-accent-soft', titulo: 'Citaram você' },
  etapa: { Icone: ArrowRight, cor: 'text-accent', fundo: 'bg-accent-soft', titulo: 'O chamado mudou de etapa' },
  prazo_perto: { Icone: Hourglass, cor: 'text-signal', fundo: 'bg-signal-soft', titulo: 'O prazo está perto' },
  prazo_vencido: { Icone: TriangleAlert, cor: 'text-bad', fundo: 'bg-bad-soft', titulo: 'Prazo vencido' },
  sem_dono: { Icone: UserX, cor: 'text-signal', fundo: 'bg-signal-soft', titulo: 'Chamado sem responsável' },
  critico: { Icone: Siren, cor: 'text-bad', fundo: 'bg-bad-soft', titulo: 'Chegou um Crítico' },
  cliente_respondeu: { Icone: MessageSquare, cor: 'text-ok', fundo: 'bg-ok-soft', titulo: 'O cliente respondeu' },
  pai: { Icone: GitBranch, cor: 'text-muted', fundo: 'bg-surface-2', titulo: 'Um filho foi fechado' },
  // o chamado que a pessoa observa (como no Helena: toda atualização)
  observador: { Icone: Eye, cor: 'text-roxo', fundo: 'bg-roxo-soft', titulo: 'Novidade num chamado que você observa' },
  // a anotação num chamado que a pessoa observa (04/12): no sininho, fica na aba Citações
  anotacao: { Icone: NotebookPen, cor: 'text-roxo', fundo: 'bg-roxo-soft', titulo: 'Anotaram num chamado que você observa' },
  // o portal do cliente (2.5): o cliente abriu um chamado, escreveu ou preencheu por lá — no sininho, na aba Citações
  portal: { Icone: MessagesSquare, cor: 'text-ok', fundo: 'bg-ok-soft', titulo: 'O cliente pelo portal' },
  // o lembrete de um evento do calendário (2.0.2: "quanto tempo antes", escolhido no evento)
  lembrete: { Icone: CalendarClock, cor: 'text-turquesa-ink', fundo: 'bg-turquesa-soft', titulo: 'Lembrete do calendário' },
  // o aviso de que um evento entrou no calendário (2.0.2, opcional: quem põe o evento escolhe avisar)
  evento_novo: { Icone: CalendarPlus, cor: 'text-turquesa-ink', fundo: 'bg-turquesa-soft', titulo: 'Novo no calendário' },
};
const doTipo = (t: TipoAviso) => ICONE_DO_AVISO[t] ?? ICONE_DO_AVISO.recebeu;

/** A consulta dos avisos, a mesma no sininho e no vigia (a lista é uma só). */
export const consultaDosAvisos = { queryKey: ['atendimento', 'avisos'] as const, queryFn: () => api.atendimento.avisos(), staleTime: 20_000 };

// =====================================================================
//  COMO AVISAR (de cada pessoa, neste navegador)
// =====================================================================

export type ComoAvisar = { tela: boolean; navegador: boolean };
const CHAVE = 'gestor.avisos';
function lerComoAvisar(): ComoAvisar {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Partial<ComoAvisar> | null;
    return { tela: v?.tela !== false, navegador: v?.navegador === true };
  } catch { return { tela: true, navegador: false }; }
}
let comoAvisar = lerComoAvisar();
const ouvintesDoComo = new Set<() => void>();
function assinarComo(f: () => void) {
  ouvintesDoComo.add(f);
  // a outra aba mudou: esta acompanha
  const daOutraAba = (e: StorageEvent) => { if (e.key === CHAVE) { comoAvisar = lerComoAvisar(); f(); } };
  window.addEventListener('storage', daOutraAba);
  return () => { ouvintesDoComo.delete(f); window.removeEventListener('storage', daOutraAba); };
}
export function mudarComoAvisar(m: Partial<ComoAvisar>) {
  comoAvisar = { ...comoAvisar, ...m };
  try { localStorage.setItem(CHAVE, JSON.stringify(comoAvisar)); } catch { /* sem storage: vale até fechar */ }
  ouvintesDoComo.forEach((f) => f());
}
export const useComoAvisar = () => useSyncExternalStore(assinarComo, () => comoAvisar);

// =====================================================================
//  A NOTIFICAÇÃO DO NAVEGADOR
// =====================================================================

export type PermissaoDoNavegador = NotificationPermission | 'sem';
export const permissaoDoNavegador = (): PermissaoDoNavegador => (typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'sem');
/** A tela roda dentro de outra página (como a prévia): o navegador não deixa pedir a permissão dali. */
export function dentroDeOutraPagina(): boolean {
  try { return window.self !== window.top; } catch { return true; }
}
const iconeDoGestor = () => document.querySelector<HTMLLinkElement>('link[rel~="icon"]')?.href;

/**
 * Mostra a notificação, que fica até a pessoa clicar ou fechar; devolve falso quando o navegador não
 * deixou (sem permissão, ou o Chrome do celular, que só mostra pelo app instalado).
 */
function notificar(titulo: string, corpo: string, marca: string, clicou: () => void): boolean {
  if (permissaoDoNavegador() !== 'granted') return false;
  try {
    const n = new Notification(titulo, { body: corpo, tag: marca, icon: iconeDoGestor(), requireInteraction: true });
    n.onclick = () => { window.focus(); n.close(); clicou(); };
    return true;
  } catch { return false; } // o Chrome do celular só mostra pelo app instalado
}
const corpoDoAviso = (a: AvisoNaTela) => (a.chamado ? `${a.texto}\n${a.chamado.codigo} · ${a.chamado.titulo}` : a.texto);
/** A segunda linha do aviso: o chamado (SUP-12 · título) ou, no lembrete, o calendário e o dia. */
export const segundaLinhaDoAviso = (a: Pick<AvisoNaTela, 'chamado' | 'evento'>) =>
  (a.chamado ? null : a.evento ? `Calendário · ${diaCurto(a.evento.inicio)}` : null);

// =====================================================================
//  OS CARTÕES NA TELA
// =====================================================================

export type Cartao = AvisoNaTela & { teste?: boolean };
/** Quantos aparecem de uma vez (os outros esperam a vez) e quantos a fila guarda (o resto está no sininho). */
/**
 * Quando a lista do sininho fecha (11/12, o Luan: "eu tô na tela de avisos, clico para abrir um chamado em pop-up, ele abre.
 * Quando eu clico no xizinho para fechar o chamado, a tela de aviso ainda fique lá e não feche"). O chamado abre numa janela
 * por cima da tela, e a lista fica aberta embaixo dela: enquanto há uma janela por cima, o clique nela e o Esc são dela (o
 * Esc fecha a janela, não a lista). O lembrete do calendário muda de página: aí a lista fecha.
 */
export function oSinoFecha(motivo: 'clique-fora' | 'esc' | 'abriu-o-chamado' | 'abriu-o-evento', janelaPorCima: boolean): boolean {
  if (motivo === 'abriu-o-chamado') return false;
  if (motivo === 'abriu-o-evento') return true;
  return !janelaPorCima;
}
/** Há uma janela (a do chamado, uma confirmação) aberta por cima da tela? */
export const haJanelaPorCima = () => typeof document !== 'undefined' && !!document.querySelector('[aria-modal="true"]');

export const NA_TELA = 3;
const NA_FILA = 50;
let cartoes: Cartao[] = [];
const ouvintesDosCartoes = new Set<() => void>();
function mudarCartoes(c: Cartao[]) { cartoes = c; ouvintesDosCartoes.forEach((f) => f()); }
const assinarCartoes = (f: () => void) => { ouvintesDosCartoes.add(f); return () => { ouvintesDosCartoes.delete(f); }; };

/** A fila dos cartões: os novos entram por cima; o mesmo aviso que volta (atualizado) troca de lugar, sem repetir. */
export function juntarCartoes(fila: Cartao[], novos: Cartao[]): Cartao[] {
  const ids = new Set(novos.map((c) => c.id));
  return [...novos, ...fila.filter((c) => !ids.has(c.id))].slice(0, NA_FILA);
}
const porCartoes = (novos: Cartao[]) => mudarCartoes(juntarCartoes(cartoes, novos));
const tirarCartao = (id: string) => mudarCartoes(cartoes.filter((c) => c.id !== id));
export const cartoesNaTela = () => cartoes;

/**
 * A lista do sininho abriu (31/12, o Luan: "quando eu abrir a aba lateral de notificações pode sumir as notificações que
 * aparecem na tela"): os cartões ficavam por cima dela. Saem todos, os que esperavam a vez também, e não voltam quando ela
 * fecha. Nada é marcado como lido: os avisos estão na lista.
 */
let sinoAberto = false;
export function abriuOSino() { sinoAberto = true; mudarCartoes([]); }
export function fechouOSino() { sinoAberto = false; }
/** O que chegou vira cartão, se a pessoa deixou os cartões ligados e não está com a lista aberta (aí ele já entra nela). */
export function mostrarNaTela(novos: Cartao[]) { if (comoAvisar.tela && !sinoAberto) porCartoes(novos); }

/**
 * "Testar o aviso" (no sininho): a notificação do navegador, se estiver ligada, e o cartão de exemplo —
 * que conta o que houve com a notificação (o sininho fecha para o cartão aparecer inteiro).
 */
export function testarOAviso() {
  const navegador = !comoAvisar.navegador ? 'desligada'
    : notificar('Aviso de teste · Ingline Gestão', 'É assim que chega um aviso dos chamados.', 'gestor-teste', () => undefined) ? 'mostrou' : 'falhou';
  porCartoes([{
    id: `teste-${Date.now()}`, tipo: 'recebeu', teste: true, lido: false, em: new Date().toISOString(), chamado: null, evento: null,
    texto: navegador === 'mostrou' ? 'É assim que chega um aviso. A notificação do navegador também foi: ela aparece no canto da tela do computador.'
      : navegador === 'falhou' ? 'É assim que chega um aviso. A notificação do navegador não apareceu: este navegador não deixou.'
        : 'É assim que chega um aviso: um chamado para você, o prazo perto, alguém citou você…',
  }]);
}

/**
 * O que chegou desde a última leitura e ainda não foi lido. `ja` guarda o que já foi visto: o aviso e
 * quando (o do observador junta as mudanças de uma pessoa no mesmo aviso, que volta a chegar).
 */
export function oQueChegou(ja: Set<string>, itens: AvisoNaTela[]): AvisoNaTela[] {
  const chave = (a: AvisoNaTela) => `${a.id}@${a.em}`;
  const novos = itens.filter((a) => !ja.has(chave(a)) && !a.lido);
  for (const a of itens) ja.add(chave(a));
  return novos;
}

// =====================================================================
//  O VIGIA E OS CARTÕES
// =====================================================================

/** `esquerda`: onde começa o conteúdo no computador (o cartão sai do lado do menu, perto do sininho). */
export function AvisosQueChegam({ esquerda }: { esquerda: string }) {
  const { user } = useAuth();
  const abrirChamado = useAbrirChamado();
  const navegar = useNavigate();
  const fila = useSyncExternalStore(assinarCartoes, cartoesNaTela);
  const q = useQuery({ ...consultaDosAvisos, refetchInterval: 30_000, refetchIntervalInBackground: true });

  // o abrir muda com a tela (a janela do chamado guarda a tela de baixo): a notificação usa o de agora;
  // o lembrete do calendário (2.0.2) abre o calendário no dia do evento, com a janela dele
  const abrirOAviso = (a: AvisoNaTela) => { if (a.chamado) abrirChamado(a.chamado.codigo); else if (a.evento) navegar(enderecoDoEvento(a.evento)); };
  const abrir = useRef(abrirOAviso);
  abrir.current = abrirOAviso;
  // 03/12: abrir o aviso (cartão ou notificação) não marca como lido — só o ✓ do sininho tira do feed

  // o que já foi visto, de quem está no Gestor (a primeira leitura só anota: o que já estava lá não pula)
  const vistos = useRef<{ dono: string; chaves: Set<string> } | null>(null);
  useEffect(() => {
    const d = q.data;
    if (!d || !user) return;
    if (vistos.current?.dono !== user.id) { vistos.current = { dono: user.id, chaves: new Set() }; oQueChegou(vistos.current.chaves, d.itens); return; }
    const novos = oQueChegou(vistos.current.chaves, d.itens);
    // o que foi lido (aqui, no sininho, em outra aba) sai da tela
    const lidos = new Set(d.itens.filter((a) => a.lido).map((a) => a.id));
    if (cartoes.some((c) => lidos.has(c.id))) mudarCartoes(cartoes.filter((c) => !lidos.has(c.id)));
    if (!novos.length) return;
    mostrarNaTela(novos);
    // a notificação do sistema: só com o Gestor fora da frente (na frente, o cartão basta)
    if (comoAvisar.navegador && (document.visibilityState !== 'visible' || !document.hasFocus())) {
      if (novos.length > NA_TELA) {
        notificar(`Chegaram ${novos.length} avisos dos chamados`, novos.slice(0, NA_TELA).map((a) => a.texto).join('\n'), 'gestor-avisos', () => undefined);
      } else {
        for (const a of novos) {
          notificar(doTipo(a.tipo).titulo, corpoDoAviso(a), a.id, () => {
            tirarCartao(a.id);
            if (a.chamado || a.evento) abrir.current(a);
          });
        }
      }
    }
    // o efeito roda pelo que chegou (o marcarLido e o abrir de agora vão pela ref)
  }, [q.data, user]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!fila.length) return null;
  const esperando = fila.length - NA_TELA;
  return (
    // abaixo das janelas (z-50; 2.4.11, o Luan: "quando eu abrir o chamado pela notificação, quero que o card apareça na frente
    // das notificações"), acima do cabeçalho
    <div className="so-tela fixed z-[45] top-16 inset-x-3 md:inset-x-auto md:top-auto md:bottom-4 md:left-[var(--esquerda)] md:w-[360px] flex flex-col md:flex-col-reverse gap-2 pointer-events-none"
      style={{ ['--esquerda' as string]: esquerda }} role="region" aria-label="Avisos que chegaram">
      {fila.slice(0, NA_TELA).map((c) => (
        // o aviso que voltou a chegar (o do observador, com mais mudanças) entra de novo
        <CartaoDoAviso key={`${c.id}@${c.em}`} c={c} fechar={() => tirarCartao(c.id)}
          abrir={c.chamado || c.evento ? () => { tirarCartao(c.id); abrir.current(c); } : undefined} />
      ))}
      {esperando > 0 && (
        <div className="pointer-events-auto self-start card shadow px-3 py-1.5 text-[12px] text-ink-2 flex items-center gap-2" id="avisos-esperando">
          <Bell size={13} aria-hidden /> mais {esperando} {esperando === 1 ? 'aviso esperando' : 'avisos esperando'}
          <button type="button" className="link font-semibold" onClick={() => mudarCartoes([])} title="Fecha os cartões (os avisos continuam no sininho)">Fechar todos</button>
        </div>
      )}
    </div>
  );
}

function CartaoDoAviso({ c, fechar, abrir }: { c: Cartao; fechar: () => void; abrir?: () => void }) {
  const t = doTipo(c.tipo);
  return (
    <div className="aviso-cartao pointer-events-auto card overflow-hidden" role="status" style={{ boxShadow: '0 12px 32px rgba(0,0,0,.20)' }}>
      <div className="flex gap-3 p-3">
        <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${t.fundo}`}><t.Icone size={17} className={t.cor} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <span className="font-display font-semibold text-[13.5px] text-ink flex-1">{c.teste ? 'Aviso de teste' : t.titulo}</span>
            <button className="btn-ghost p-1 -mt-1 -mr-1" onClick={fechar} aria-label="Fechar o aviso" title="Fechar (continua no sininho)"><X size={14} /></button>
          </div>
          <p className="text-[13px] text-ink-2 mt-0.5">{c.texto}</p>
          {c.chamado && <p className="text-[12px] text-muted truncate mt-0.5"><span className="font-mono">{c.chamado.codigo}</span> · {c.chamado.titulo}</p>}
          {segundaLinhaDoAviso(c) && <p className="text-[12px] text-muted truncate mt-0.5">{segundaLinhaDoAviso(c)}</p>}
          {abrir && <button className="btn-primary btn-sm mt-2" onClick={abrir}>{c.evento && !c.chamado ? 'Abrir no calendário' : 'Abrir o chamado'}</button>}
        </div>
      </div>
    </div>
  );
}
