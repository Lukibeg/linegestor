/**
 * O sininho dos chamados (Patch 2.0): os avisos que chegaram para a pessoa — recebeu um chamado, o
 * prazo está vencendo, alguém citou a pessoa, chegou um Crítico. O número é o que ela ainda não deu o ✓;
 * desde 03/12 só o ✓ tira o aviso do feed (vai para "Lidos", em cada aba) — abrir o aviso não marca.
 *
 * Mora no rodapé do menu lateral (no computador a barra de cima saiu, para sobrar espaço — o pedido
 * do Luan) e na barra do celular. `lado` diz para onde a lista abre: para cima no rodapé do menu,
 * para o lado com o menu recolhido, para baixo na barra do celular.
 *
 * Embaixo da lista, "Além do sininho": o cartão na tela e a notificação do navegador (os avisos que
 * chegam, em AvisosQueChegam.tsx), que cada pessoa liga e desliga, e o "Testar o aviso". Com a lista
 * aberta, os cartões saem da tela (2.6.6).
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Bell, BellRing, CalendarClock, Check, CheckCheck, ChevronDown, Inbox, Ticket } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AvisoNaTela } from '@gestor/shared';
import { api } from '../../api/index.js';
import { enderecoDoEvento } from '../calendario/comum.js';
import { haQuanto, useAbrirChamado } from './comum.js';
import { Interruptor } from './ajustes/Avisos.js';
import {
  ICONE_DO_AVISO, abriuOSino, consultaDosAvisos, dentroDeOutraPagina, fechouOSino, haJanelaPorCima, mudarComoAvisar, oSinoFecha, permissaoDoNavegador, segundaLinhaDoAviso, testarOAviso, useComoAvisar,
} from './AvisosQueChegam.js';

const LUGAR_DA_LISTA = {
  cima: 'left-0 bottom-full mb-2',
  lado: 'left-full ml-3 bottom-0',
  baixo: 'right-0 top-full mt-1',
} as const;

/**
 * As abas do sininho (o pedido do Luan, 03/12): separar os avisos por tipo — os do calendário
 * (lembrete e evento novo), os dos chamados (movido de etapa, mudou, prazo, recebeu...) e as
 * citações com @. Desde 04/12 (o Luan, na prévia), a anotação num chamado que a pessoa observa
 * também fica em Citações. "Todos" continua sendo a lista inteira. Um tipo novo, sem aba, cai em Chamados.
 */
type Aba = 'todos' | 'chamados' | 'citacoes' | 'calendario';
const ABAS: { id: Aba; rotulo: string; Icone: LucideIcon; dica: string }[] = [
  { id: 'todos', rotulo: 'Todos', Icone: Inbox, dica: 'Todos os avisos' },
  { id: 'chamados', rotulo: 'Chamados', Icone: Ticket, dica: 'Chamado recebido, movido, alterado, prazo, sem responsável, Crítico' },
  { id: 'citacoes', rotulo: 'Citações', Icone: AtSign, dica: 'Quem citou você com @ e as anotações nos chamados que você observa' },
  { id: 'calendario', rotulo: 'Calendário', Icone: CalendarClock, dica: 'Lembretes e eventos novos do calendário' },
];
const abaDoAviso = (a: AvisoNaTela): Exclude<Aba, 'todos'> =>
  a.tipo === 'citado' || a.tipo === 'anotacao' || a.tipo === 'portal' ? 'citacoes' : a.tipo === 'lembrete' || a.tipo === 'evento_novo' ? 'calendario' : 'chamados';
const VAZIO_DA_ABA: Record<Aba, string> = {
  todos: 'Nenhum aviso por enquanto.',
  chamados: 'Nada de novo nos seus chamados.',
  citacoes: 'Nenhuma citação nem anotação por enquanto.',
  calendario: 'Nenhum lembrete do calendário.',
};

export function SinoDeAvisos({ lado = 'baixo' }: { lado?: keyof typeof LUGAR_DA_LISTA }) {
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState<Aba>('todos');
  const [verLidos, setVerLidos] = useState(false);
  // os que acabaram de ganhar o ✓: saem do feed na hora, sem esperar o servidor
  const [marcando, setMarcando] = useState<Set<string>>(new Set());
  const caixa = useRef<HTMLDivElement>(null);
  const abrirChamado = useAbrirChamado();
  const navegar = useNavigate();
  const qc = useQueryClient();
  // quem relê a cada 30 segundos é o vigia dos avisos que chegam (um só para os dois sininhos)
  const q = useQuery(consultaDosAvisos);
  const naoLidos = q.data?.naoLidos ?? 0;
  const todos = (q.data?.itens ?? []).map((a) => (marcando.has(a.id) ? { ...a, lido: true } : a));
  const daAba = aba === 'todos' ? todos : todos.filter((a) => abaDoAviso(a) === aba);
  const naoLidosDa = (x: Aba) => todos.filter((a) => !a.lido && (x === 'todos' || abaDoAviso(a) === x)).length;
  const naoLidosDaAba = naoLidosDa(aba);
  const pendentes = daAba.filter((a) => !a.lido);
  const lidos = daAba.filter((a) => a.lido);

  // com a lista aberta, os cartões que chegaram saem da tela (31/12)
  useEffect(() => { if (!aberto) return; abriuOSino(); return fechouOSino; }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    // 11/12: com o chamado aberto por cima (a janela dele), o clique nela e o Esc são dela — a lista fica aberta embaixo
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Element | null;
      if (!caixa.current || caixa.current.contains(alvo)) return;
      if (oSinoFecha('clique-fora', !!alvo?.closest?.('[aria-modal="true"]'))) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && oSinoFecha('esc', haJanelaPorCima())) setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);

  // 03/12: o aviso só sai do feed (vai para "Lidos") quando a pessoa dá o ✓ — abrir não marca
  const marcarLidos = async (ids: string[] | undefined) => {
    const quais = ids ?? todos.filter((a) => !a.lido).map((a) => a.id);
    if (!quais.length) return;
    setMarcando((m) => new Set([...m, ...quais]));
    await api.atendimento.marcarAvisosLidos(ids).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ['atendimento', 'avisos'] });
    setMarcando((m) => { const n = new Set(m); quais.forEach((id) => n.delete(id)); return n; });
  };
  // na aba "Todos" marca tudo; nas outras, só os daquela aba
  const marcarTodos = () => marcarLidos(aba === 'todos' ? undefined : pendentes.map((a) => a.id));
  const abrir = (a: AvisoNaTela) => {
    // o chamado abre na janela grande, por cima da tela em que a pessoa está, e a lista fica aberta embaixo (11/12: fechado
    // o chamado, a pessoa continua nos avisos); o lembrete muda de página (o calendário, 2.0.2) e fecha a lista
    if (oSinoFecha(a.chamado ? 'abriu-o-chamado' : 'abriu-o-evento', false)) setAberto(false);
    if (a.chamado) abrirChamado(a.chamado.codigo);
    else if (a.evento) navegar(enderecoDoEvento(a.evento));
  };
  const linha = (a: AvisoNaTela) => {
    const i = ICONE_DO_AVISO[a.tipo] ?? ICONE_DO_AVISO.recebeu;
    const segunda = segundaLinhaDoAviso(a);
    return (
      <li key={a.id} className={`group flex items-start border-b border-line hover:bg-surface-2 ${a.lido ? 'opacity-70' : ''}`}>
        <button className="min-w-0 flex-1 text-left pl-3 pr-1 py-2 flex gap-2" onClick={() => abrir(a)}>
          <i.Icone size={15} className={`shrink-0 mt-0.5 ${i.cor}`} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className={`block text-[13px] ${a.lido ? 'text-ink-2' : 'text-ink font-semibold'}`}>{a.texto}</span>
            {a.chamado && <span className="block text-[12px] text-muted truncate"><span className="font-mono">{a.chamado.codigo}</span> · {a.chamado.titulo}</span>}
            {segunda && <span className="block text-[12px] text-muted truncate">{segunda}</span>}
            <span className="block text-[11.5px] text-muted">{haQuanto(a.em)}</span>
          </span>
        </button>
        {!a.lido && (
          <button type="button" onClick={() => void marcarLidos([a.id])} title="Marcar como lido" aria-label="Marcar como lido"
            className="shrink-0 mt-2 mr-2 w-6 h-6 rounded-full border border-line text-muted flex items-center justify-center hover:border-ok hover:text-ok hover:bg-ok-soft transition-colors">
            <Check size={13} />
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="relative" ref={caixa}>
      <button className="btn-ghost btn-sm relative" onClick={() => setAberto((x) => !x)} title={naoLidos ? `${naoLidos} aviso(s)` : 'Avisos'} aria-label="Avisos" aria-expanded={aberto}>
        <Bell size={16} />
        {naoLidos > 0 && <span className="absolute -top-0.5 -right-0.5 tnum text-[10px] font-semibold rounded-full bg-bad text-white min-w-4 h-4 px-1 flex items-center justify-center">{naoLidos > 99 ? '99+' : naoLidos}</span>}
      </button>
      {aberto && (
        <div className={`absolute ${LUGAR_DA_LISTA[lado]} z-40 card shadow-lg w-[min(460px,calc(100vw-24px))] max-h-[80vh] flex flex-col`} style={{ boxShadow: '0 10px 30px rgba(0,0,0,.18)' }}>
          <div className="flex items-center justify-between px-3 py-2 border-b border-line">
            {/* "Avisos" (até o 2.0.1, "Avisos dos chamados"): desde o 2.0.2 chegam também os lembretes do calendário */}
            <span className="font-display font-semibold text-[14px]">Avisos</span>
            {naoLidosDaAba > 0 && <button className="btn-ghost btn-sm text-[12px]" onClick={marcarTodos}><CheckCheck size={14} /> Marcar {aba === 'todos' ? 'todos' : 'estes'} como lidos</button>}
          </div>
          <div className="flex px-1 pt-1.5 border-b border-line" role="tablist" aria-label="Tipos de aviso">
            {ABAS.map(({ id, rotulo, Icone, dica }) => {
              const n = naoLidosDa(id);
              const ativa = aba === id;
              return (
                <button key={id} type="button" role="tab" aria-selected={ativa} onClick={() => setAba(id)} title={dica}
                  className={`flex-1 flex items-center justify-center gap-1 px-1 pb-1.5 pt-1 text-[12.5px] whitespace-nowrap border-b-2 -mb-px transition-colors ${ativa ? 'border-accent text-ink font-semibold' : 'border-transparent text-muted hover:text-ink'}`}>
                  <Icone size={13} aria-hidden />
                  {rotulo}
                  {n > 0 && <span className={`tnum text-[10.5px] font-semibold rounded-full min-w-4 h-4 px-1 flex items-center justify-center ${ativa ? 'bg-accent text-white' : 'bg-surface-2 text-ink-2'}`}>{n > 99 ? '99+' : n}</span>}
                </button>
              );
            })}
          </div>
          <div className="overflow-y-auto" role="tabpanel">
            <ul>{pendentes.map(linha)}</ul>
            {!pendentes.length && <p className="px-3 py-6 text-center text-muted text-[13px]">{lidos.length ? 'Tudo em dia por aqui.' : VAZIO_DA_ABA[aba]}</p>}
            {lidos.length > 0 && (
              <>
                <button type="button" onClick={() => setVerLidos((v) => !v)} aria-expanded={verLidos}
                  className="w-full flex items-center gap-1.5 px-3 py-1.5 text-[12px] text-muted hover:text-ink bg-surface-2/60 border-b border-line">
                  <ChevronDown size={13} className={`transition-transform ${verLidos ? '' : '-rotate-90'}`} aria-hidden />
                  Lidos <span className="tnum">({lidos.length})</span>
                </button>
                {verLidos && <ul>{lidos.map(linha)}</ul>}
              </>
            )}
          </div>
          <AlemDoSininho onTestar={() => setAberto(false)} />
        </div>
      )}
    </div>
  );
}

/**
 * Além do sininho: o cartão na tela (ligado de saída) e a notificação do navegador (a pessoa liga, e o
 * navegador pergunta se pode). Vale para este navegador.
 */
function AlemDoSininho({ onTestar }: { onTestar: () => void }) {
  const como = useComoAvisar();
  const [dica, setDica] = useState<{ ruim: boolean; texto: string } | null>(null);
  const permissao = permissaoDoNavegador();
  const navegadorLigado = como.navegador && permissao === 'granted';

  const ligarNavegador = async (ligar: boolean) => {
    setDica(null);
    if (!ligar) { mudarComoAvisar({ navegador: false }); return; }
    if (permissao === 'sem') { setDica({ ruim: true, texto: 'Este navegador não mostra notificações. O cartão na tela continua.' }); return; }
    let p = permissao;
    if (p === 'default' && !dentroDeOutraPagina()) p = await Notification.requestPermission().catch(() => 'denied' as const);
    if (p === 'granted') { mudarComoAvisar({ navegador: true }); setDica({ ruim: false, texto: 'Ligada. Aparece quando o Gestor não está na frente (outra aba, minimizado).' }); return; }
    setDica({
      ruim: true,
      texto: dentroDeOutraPagina()
        ? 'Dentro de outra página (como a prévia) o navegador não deixa pedir a permissão. No Gestor, aberto na própria aba, funciona.'
        : 'O navegador está bloqueando as notificações do Gestor. Libere no cadeado ao lado do endereço e ligue de novo.',
    });
  };
  // o sininho fecha, para o cartão de teste aparecer inteiro (ele mesmo conta como foi a notificação)
  const testar = () => { setDica(null); testarOAviso(); onTestar(); };

  return (
    <div className="border-t border-line px-3 py-2.5 space-y-2 bg-surface-2/40">
      <div className="eyebrow">Além do sininho</div>
      <label className="flex items-center gap-3 cursor-pointer">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-ink">Cartão na tela</span>
          <span className="block text-[12px] text-muted">No canto, até você abrir ou fechar</span>
        </span>
        <Interruptor ligado={como.tela} onChange={(v) => mudarComoAvisar({ tela: v })} rotulo="Cartão na tela" />
      </label>
      <label className="flex items-center gap-3 cursor-pointer">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-ink">Notificação do navegador</span>
          <span className="block text-[12px] text-muted">Mesmo com o Gestor em outra aba ou minimizado</span>
        </span>
        <Interruptor ligado={navegadorLigado} onChange={(v) => void ligarNavegador(v)} rotulo="Notificação do navegador" />
      </label>
      {como.navegador && permissao === 'denied' && !dica && <p className="text-[12px] text-signal">O navegador passou a bloquear as notificações do Gestor: libere no cadeado ao lado do endereço.</p>}
      {dica && <p className={`text-[12px] ${dica.ruim ? 'text-signal' : 'text-ok'}`} role="status">{dica.texto}</p>}
      <button type="button" className="btn-secondary btn-sm" onClick={testar}><BellRing size={14} /> Testar o aviso</button>
    </div>
  );
}
