/**
 * Peças de interface reutilizáveis. Cada uma é pequena e faz uma coisa só.
 * Todas usam as cores do tema (styles.css), então funcionam no claro e no escuro.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { AlertTriangle, Check, ChevronDown, Copy, Eye, EyeOff, Folder, Info, Loader2, Plus, Search, X } from 'lucide-react';
import { formatarIp, formatarIpOuEndereco, paraBusca, SEM_LIMITE } from '@gestor/shared';
import { ApiError } from '../../api/types.js';

// ---------- Avisos (toast) ----------
type Toast = { id: number; kind: 'ok' | 'erro' | 'info'; text: string };
const ToastCtx = createContext<{ push: (kind: Toast['kind'], text: string) => void }>({ push: () => {} });
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, kind, text }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), kind === 'erro' ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={useMemo(() => ({ push }), [push])}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`card px-4 py-3 text-sm shadow-lg flex items-start gap-2 ${t.kind === 'erro' ? 'border-bad' : t.kind === 'ok' ? 'border-ok' : ''}`}>
            {t.kind === 'erro' ? <AlertTriangle size={16} className="text-bad mt-0.5 shrink-0" /> : t.kind === 'ok' ? <Check size={16} className="text-ok mt-0.5 shrink-0" /> : <Info size={16} className="text-accent mt-0.5 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/**
 * Mensagem legível para qualquer erro.
 * `details` nem sempre é uma lista de campos: em erro de chave única o servidor manda um texto.
 * Por isso tratamos os dois formatos — antes, um texto fazia esta função quebrar e a tela
 * ficava sem mostrar erro nenhum (parecia que o botão não tinha feito nada).
 */
export function mensagemErro(e: unknown): string {
  try {
    if (e instanceof ApiError) {
      const d: unknown = e.details;
      if (Array.isArray(d) && d.length) return `${e.message}: ${d.map((x: any) => `${x?.field ?? '(geral)'} — ${x?.message ?? x}`).join('; ')}`;
      if (typeof d === 'string' && d.trim()) return `${e.message} (${d.trim()})`;
      return e.message;
    }
    if (e instanceof Error) return e.message;
  } catch { /* nunca deixar a formatação do erro esconder o erro */ }
  return 'Algo deu errado';
}

// ---------- Básicos ----------
export function Spinner({ className = '' }: { className?: string }) { return <Loader2 size={18} className={`animate-spin text-muted ${className}`} />; }

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return <div className="flex items-center gap-2 text-muted text-sm py-8 justify-center"><Spinner /> {texto}</div>;
}

export function Vazio({ titulo, texto, acao }: { titulo: string; texto?: string; acao?: ReactNode }) {
  return (
    <div className="card p-8 text-center">
      <div className="font-display font-semibold text-ink">{titulo}</div>
      {texto && <p className="text-muted text-sm mt-1 max-w-md mx-auto">{texto}</p>}
      {acao && <div className="mt-4 flex justify-center">{acao}</div>}
    </div>
  );
}

/** Os tons de um chip: os do sistema e, desde o 1.4, as cores extras das opções dos projetos. */
export type TomChip = 'neutral' | 'accent' | 'signal' | 'ok' | 'bad' | 'muted' | 'roxo' | 'rosa' | 'turquesa' | 'amarelo';

export function Chip({ children, color, tone = 'neutral', className = '', title }: { children: ReactNode; color?: string; tone?: TomChip; className?: string; title?: string }) {
  if (color) return <span title={title} className={`chip ${className}`} style={{ background: color + '22', color }}>{children}</span>;
  const map: Record<TomChip, string> = {
    neutral: 'bg-surface-2 text-ink-2', accent: 'bg-accent-soft text-accent-ink', signal: 'bg-signal-soft text-signal', ok: 'bg-ok-soft text-ok', bad: 'bg-bad-soft text-bad', muted: 'bg-surface-2 text-muted',
    roxo: 'bg-roxo-soft text-roxo-ink', rosa: 'bg-rosa-soft text-rosa-ink', turquesa: 'bg-turquesa-soft text-turquesa-ink', amarelo: 'bg-amarelo-soft text-amarelo-ink',
  };
  return <span title={title} className={`chip ${map[tone]} ${className}`}>{children}</span>;
}

export function Campo({ label, children, erro, dica, className = '' }: { label: string; children: ReactNode; erro?: string; dica?: string; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {erro ? <div className="text-bad text-[12.5px] mt-1">{erro}</div> : dica ? <div className="text-muted text-[12.5px] mt-1">{dica}</div> : null}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <label className={`inline-flex items-center gap-2 select-none text-sm ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={`w-10 h-6 shrink-0 rounded-full transition-colors relative disabled:opacity-60 ${checked ? 'bg-accent' : 'bg-line-strong'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      {label && <span>{label}</span>}
    </label>
  );
}

// ---------- Modal / painel lateral ----------
/**
 * As janelas abertas, da de baixo para a de cima. Desde que a ficha do cliente abre em janela
 * (1.5), é comum uma janela abrir outra (Ajustar um produto dentro da ficha): o Esc fecha só a de
 * cima, e não as duas de uma vez.
 */
const pilhaDeJanelas: object[] = [];

export function Modal({ open, onClose, titulo, children, rodape, largura = 'max-w-lg', lateral = false, fechavel = true }: { open: boolean; onClose: () => void; titulo: ReactNode; children: ReactNode; rodape?: ReactNode; largura?: string; lateral?: boolean; /** `false` tranca a janela: sem X, sem Esc, sem clicar fora (a pessoa precisa concluir o que está ali). */ fechavel?: boolean }) {
  const eu = useRef({});
  const fechar = useRef(onClose);
  fechar.current = onClose;
  useEffect(() => {
    if (!open) return;
    const minha = eu.current;
    pilhaDeJanelas.push(minha);
    return () => { const i = pilhaDeJanelas.lastIndexOf(minha); if (i >= 0) pilhaDeJanelas.splice(i, 1); };
  }, [open]);
  useEffect(() => {
    if (!open || !fechavel) return;
    // o Esc que um campo de dentro já usou (desistir de editar o título, fechar uma lista) não fecha a janela
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && pilhaDeJanelas[pilhaDeJanelas.length - 1] === eu.current) fechar.current(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, fechavel]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/40" onClick={fechavel ? onClose : undefined} />
      <div className={lateral ? `relative ml-auto h-full w-full ${largura} bg-surface border-l border-line shadow-2xl flex flex-col` : `relative m-auto w-[calc(100%-32px)] ${largura} bg-surface border border-line rounded-xl shadow-2xl flex flex-col max-h-[calc(100vh-32px)]`}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <h3 className="font-display font-semibold text-[15px]">{titulo}</h3>
          {fechavel && <button type="button" onClick={onClose} className="btn-ghost btn-sm" aria-label="Fechar"><X size={16} /></button>}
        </div>
        <div className="px-5 py-4 overflow-y-auto overscroll-contain flex-1">{children}</div>
        {rodape && <div className="px-5 py-3 border-t border-line flex flex-wrap items-center justify-end gap-2 bg-surface-2 rounded-b-xl">{rodape}</div>}
      </div>
    </div>
  );
}

/** Confirmação com o número exato do que vai acontecer. Para ações de alto impacto, exige digitar uma palavra. */
export function Confirmar({ open, onClose, onConfirm, titulo, texto, botao = 'Confirmar', perigoso = false, digitar, loading }: { open: boolean; onClose: () => void; onConfirm: () => void; titulo: string; texto: ReactNode; botao?: string; perigoso?: boolean; digitar?: string; loading?: boolean }) {
  const [typed, setTyped] = useState('');
  useEffect(() => { if (open) setTyped(''); }, [open]);
  const ok = !digitar || typed.trim().toLowerCase() === digitar.toLowerCase();
  return (
    <Modal open={open} onClose={onClose} titulo={titulo} rodape={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className={perigoso ? 'btn-danger' : 'btn-primary'} disabled={!ok || loading} onClick={onConfirm}>{loading ? <Spinner className="text-white" /> : botao}</button></>}>
      <div className="text-sm text-ink-2">{texto}</div>
      {digitar && (
        <div className="mt-4">
          <label className="label">Para confirmar, digite <span className="font-mono text-ink">{digitar}</span></label>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </div>
      )}
    </Modal>
  );
}

// ---------- Campo de senha guardada (revelar / copiar) ----------
/**
 * Uma senha do cofre. Sem `onChangeNovo`, só mostra (mascarada, com Revelar e Copiar). Com ele, é o
 * campo do formulário — **uma caixa só** (pedido do Luan no 1.4): com senha guardada, a caixa mostra
 * os pontinhos e trocar é digitar ali mesmo; deixar como está mantém a atual. Revelada, a senha
 * aparece na própria caixa por 30 s, e dá para corrigi-la ali.
 */
export function CampoSegredo({ secretId, hasSecret, onReveal, podeRevelar, onChangeNovo, placeholder = 'digite para trocar' }: { secretId: string | null; hasSecret: boolean; onReveal: (id: string) => Promise<{ value: string; visibleForSeconds: number }>; podeRevelar: boolean; onChangeNovo?: (v: string) => void; placeholder?: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  /** o que foi digitado no formulário; null = não mexeu (mantém a senha guardada) */
  const [novo, setNovo] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const toast = useToast();
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  // o olho revela na hora, por 30 s (2.2: sem confirmar a própria senha, a pedido do Luan); continua na auditoria
  const reveal = async () => {
    setBusy(true); setErr('');
    try {
      const r = await onReveal(secretId!);
      setShown(r.value);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setShown(null), r.visibleForSeconds * 1000);
    } catch (e) { setErr(mensagemErro(e)); } finally { setBusy(false); }
  };
  const botoes = hasSecret && (
    <span className="flex items-center gap-1">
      {shown && <button type="button" className="btn-ghost btn-sm" title="Copiar" onClick={() => { navigator.clipboard.writeText(shown); toast.push('ok', 'Copiado'); }}><Copy size={14} /></button>}
      {podeRevelar && (shown ? <button type="button" className="btn-ghost btn-sm" onClick={() => setShown(null)} title="Ocultar"><EyeOff size={14} /></button> : <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => void reveal()} title="Revelar por 30 s (fica registrado)">{busy ? <Spinner /> : <Eye size={14} />}</button>)}
    </span>
  );
  // o erro da revelação (sem a permissão, o segredo sumiu) fica embaixo da caixa
  const erroRevelar = err ? <div className="text-bad text-[12.5px] mt-1">{err}</div> : null;

  // ---------- no formulário: uma caixa só ----------
  if (onChangeNovo) {
    const mostrando = novo === null && shown !== null;
    return (
      <div>
        <div className="relative">
          <input
            type={mostrando ? 'text' : 'password'} autoComplete="new-password" className={`input font-mono text-[13px] ${hasSecret ? 'pr-20 placeholder:tracking-normal' : ''}`}
            placeholder={hasSecret ? `•••••••••• ${placeholder}` : 'digite a senha'}
            value={novo ?? (shown ?? '')}
            onChange={(e) => { setNovo(e.target.value); onChangeNovo(e.target.value); }}
            aria-label={hasSecret ? 'Senha (guardada; digite para trocar)' : 'Senha'}
          />
          {botoes && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{botoes}</span>}
        </div>
        {erroRevelar}
      </div>
    );
  }

  // ---------- só mostrando (aba Acessos, fichas) ----------
  return (
    <div>
      <div className="flex items-center gap-2">
        {hasSecret ? (
          <div className="input flex items-center justify-between gap-2 font-mono text-[13px]">
            <span className={shown ? '' : 'text-muted tracking-widest'}>{shown ?? '••••••••••'}</span>
            {botoes}
          </div>
        ) : <span className="text-muted text-sm">não cadastrada</span>}
      </div>
      {erroRevelar}
    </div>
  );
}

// ---------- Campo de IP com máscara ----------

/**
 * Campo de IP que põe os pontos sozinho: digitar "19216801" vira "192.168.0.1".
 * Um ponto digitado à mão também fecha o octeto (para "10.20.0.77", que a máscara sozinha não adivinha).
 */
export function InputIp({ value, onChange, className = '', ...rest }: { value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input {...rest} className={`input font-mono tnum ${className}`} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(formatarIp(e.target.value))} />;
}

/**
 * O mesmo campo de IP, mas que também aceita **endereço** (`sip.operadora.com.br`, `https://…`):
 * tem operadora que só libera a URL. Enquanto só houver dígitos e pontos, põe os pontos sozinho;
 * com uma letra, fica como foi digitado. O teclado do celular é o de texto (precisa de letras).
 */
export function InputIpOuEndereco({ value, onChange, className = '', ...rest }: { value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input {...rest} className={`input font-mono ${className}`} inputMode="url" autoComplete="off" spellCheck={false} autoCapitalize="none" placeholder={rest.placeholder ?? 'IP ou URL'} value={value} onChange={(e) => onChange(formatarIpOuEndereco(e.target.value))} />;
}

// ---------- Paginação ----------

/** Tamanho de página que traz a lista inteira ("Ver tudo"). */
export const TODOS = SEM_LIMITE;

/**
 * Rodapé de lista com páginas. A paginação existe só para a tela abrir rápido: nenhuma lista
 * esconde linhas. Por isso, sempre que houver mais de uma página, aparece o **Ver tudo**, que
 * mostra a lista inteira de uma vez; e com tudo na tela, **Voltar a paginar**.
 */
export function Paginacao({ page, pageSize, total, onChange, tudo = false, onTudo }: { page: number; pageSize: number; total: number; onChange: (p: number) => void; tudo?: boolean; onTudo?: (v: boolean) => void }) {
  if (tudo) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted mt-3">
        <span className="tnum">Mostrando todos os {total.toLocaleString('pt-BR')}</span>
        {onTudo && <button className="btn-secondary btn-sm" onClick={() => onTudo(false)}>Voltar a paginar</button>}
      </div>
    );
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted mt-3">
      <span className="tnum">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total.toLocaleString('pt-BR')}</span>
      <div className="flex flex-wrap gap-1 items-center">
        <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</button>
        <span className="px-2 py-1.5 tnum">{page} / {pages}</span>
        <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Próxima</button>
        {onTudo && <button className="btn-primary btn-sm ml-1" onClick={() => onTudo(true)}>Ver tudo ({total.toLocaleString('pt-BR')})</button>}
      </div>
    </div>
  );
}

/**
 * Paginação feita na própria tela, para listas que já vêm inteiras do servidor (DIDs de um
 * circuito, aparelhos de um cliente). Mesmo comportamento: páginas + "Ver tudo".
 */
export function usePaginaLocal<T>(itens: T[], tamanho = 100) {
  const [page, setPage] = useState(1);
  const [tudo, setTudo] = useState(false);
  const pages = Math.max(1, Math.ceil(itens.length / tamanho));
  // filtro que encolhe a lista não pode deixar a pessoa numa página que não existe mais
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const visiveis = tudo ? itens : itens.slice((page - 1) * tamanho, page * tamanho);
  const inicio = tudo ? 0 : (page - 1) * tamanho;
  return {
    visiveis,
    /** número da linha na lista inteira (coluna #) */
    numero: (i: number) => inicio + i + 1,
    rodape: <Paginacao page={page} pageSize={tamanho} total={itens.length} onChange={setPage} tudo={tudo} onTudo={(v) => { setTudo(v); setPage(1); }} />,
  };
}

/**
 * As abas de uma tela. A linha de baixo é uma sombra por dentro (e não uma borda), e a aba
 * escolhida pinta o próprio traço por cima dela: assim nada passa da altura da faixa. Antes a aba
 * descia 1px sobre a borda (`-mb-px`) e, com a rolagem lateral ligada (para caber no celular), esse
 * pixel virava uma barrinha de rolagem vertical à toa no Windows (Patch 1.4).
 */
export const FAIXA_ABAS = 'flex gap-1 mb-4 overflow-x-auto overflow-y-hidden sem-barra shadow-[inset_0_-1px_0_var(--line)]';
export const classeAba = (ativa: boolean) => `px-3 py-2 text-sm font-semibold border-b-2 whitespace-nowrap ${ativa ? 'border-accent text-accent' : 'border-transparent text-ink-2 hover:text-ink'}`;

export function Abas<T extends string>({ abas, atual, onChange }: { abas: Array<{ id: T; label: ReactNode }>; atual: T; onChange: (t: T) => void }) {
  const faixa = useRef<HTMLDivElement>(null);
  // A aba escolhida fica à vista: no celular a faixa rola para o lado, e a aba da direita (aberta pelo
  // endereço) ficava cortada. Mexe só na rolagem da faixa, nunca na da página.
  useEffect(() => {
    const f = faixa.current;
    const b = f?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!f || !b) return;
    const fr = f.getBoundingClientRect(); const br = b.getBoundingClientRect();
    if (br.left < fr.left) f.scrollLeft -= fr.left - br.left + 8;
    else if (br.right > fr.right) f.scrollLeft += br.right - fr.right + 8;
  }, [atual]);
  return (
    <div ref={faixa} className={FAIXA_ABAS} role="tablist">
      {abas.map((a) => (
        <button key={a.id} role="tab" aria-selected={atual === a.id} onClick={() => onChange(a.id)} className={classeAba(atual === a.id)}>{a.label}</button>
      ))}
    </div>
  );
}

/**
 * Um número de destaque. Com `onClick`, vira botão (nos Chamados, clicar filtra a tela por ele);
 * `ativo` = é ele que está filtrando agora (fica com a borda da cor de destaque).
 */
export function Kpi({ label, valor, sub, tone = 'neutral', onClick, ativo = false, titulo }: {
  label: string; valor: ReactNode; sub?: ReactNode; tone?: 'neutral' | 'accent' | 'signal' | 'ok' | 'bad';
  onClick?: () => void; ativo?: boolean; titulo?: string;
}) {
  const bar = { neutral: 'bg-line-strong', accent: 'bg-accent', signal: 'bg-signal', ok: 'bg-ok', bad: 'bg-bad' }[tone];
  const conteudo = (
    <>
      <span className={`absolute left-0 top-3 bottom-3 w-1 rounded-r ${bar}`} />
      <div className="eyebrow">{label}</div>
      <div className="font-display text-2xl font-semibold tnum mt-1">{valor}</div>
      {sub && <div className="text-muted text-[12.5px] mt-0.5">{sub}</div>}
    </>
  );
  if (!onClick) return <div className="card p-4 relative overflow-hidden" title={titulo}>{conteudo}</div>;
  return (
    <button
      type="button" onClick={onClick} aria-pressed={ativo} title={titulo}
      className={`card p-4 relative overflow-hidden text-left w-full transition hover:border-line-strong hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${ativo ? 'border-accent ring-1 ring-accent bg-accent-soft' : ''}`}
    >
      {conteudo}
    </button>
  );
}

/** Barra de uso da numeração: quantos DIDs do circuito estão com cliente (em uso) e quantos estão livres. */
export function Ocupacao({ total, assigned }: { total: number; assigned: number }) {
  const pct = total > 0 ? Math.round((assigned / total) * 100) : 0;
  const tone = total === 0 ? 'bg-line-strong' : pct >= 90 ? 'bg-signal' : 'bg-ok';
  return (
    <div className="flex items-center gap-2 min-w-[140px]" title={total === 0 ? 'sem DIDs' : `${assigned} de ${total} em uso · ${total - assigned} livres`}>
      <div className="flex-1 h-2 rounded-full bg-surface-2 overflow-hidden"><div className={`h-full ${tone}`} style={{ width: `${pct}%` }} /></div>
      <span className="font-mono text-[11.5px] text-muted tnum w-12 text-right">{total === 0 ? '—' : `${pct}%`}</span>
    </div>
  );
}

/** Botão que copia texto e confirma. */
export function Copiar({ texto, titulo = 'Copiar' }: { texto: string; titulo?: string }) {
  const toast = useToast();
  return <button type="button" className="btn-ghost btn-sm text-muted" title={titulo} onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(texto); toast.push('ok', 'Copiado'); }}><Copy size={13} /></button>;
}

/**
 * Um painel que abre abaixo de um botão e fecha ao clicar fora ou apertar Esc.
 * Usado pelo seletor de colunas e pelo filtro de módulos.
 */
/**
 * `classe` troca o jeito do botão (o padrão é o botão secundário pequeno; na tabela, um link discreto).
 * `alinhar`: o painel encosta pela direita do botão (o padrão) ou começa na esquerda dele (botão no
 * começo de uma tabela, para o painel não cobrir o menu).
 */
export function Popover({ botao, children, largura = 'w-[320px]', classe = 'btn-secondary btn-sm', titulo, alinhar = 'direita' }: { botao: (aberto: boolean) => ReactNode; /** como função, recebe o fechar (o menu que abre uma janela fecha antes) */ children: ReactNode | ((fechar: () => void) => ReactNode); largura?: string; classe?: string; titulo?: string; alinhar?: 'direita' | 'esquerda' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const clique = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    // O painel fica preso à tela, nunca metade dele para fora: se não couber à direita,
    // encosta na borda; se não couber embaixo, abre para cima; e sempre rola por dentro.
    const posicionar = () => {
      const b = ref.current?.getBoundingClientRect();
      const p = painel.current?.getBoundingClientRect();
      if (!b) return;
      const margem = 8;
      const larg = p?.width ?? 320;
      const alt = painel.current?.scrollHeight ?? p?.height ?? 320; // altura natural, antes de cortar
      const espacoAbaixo = window.innerHeight - b.bottom - margem;
      const espacoAcima = b.top - margem;
      const paraCima = espacoAbaixo < Math.min(alt, 220) && espacoAcima > espacoAbaixo;
      const left = Math.max(margem, Math.min(alinhar === 'esquerda' ? b.left : b.right - larg, window.innerWidth - larg - margem));
      // abrindo para cima, prendemos pela base (assim nunca sobra pedaço fora da tela embaixo)
      const altura = Math.max(140, (paraCima ? espacoAcima : espacoAbaixo) - 4);
      setPos(paraCima
        ? { left, bottom: Math.max(margem, window.innerHeight - b.top + 4), maxHeight: altura }
        : { left, top: Math.max(margem, Math.min(b.bottom + 4, window.innerHeight - margem - altura)), maxHeight: altura });
    };
    posicionar();
    const alvo = { passive: true } as AddEventListenerOptions;
    document.addEventListener('mousedown', clique);
    document.addEventListener('keydown', tecla);
    window.addEventListener('resize', posicionar, alvo);
    window.addEventListener('scroll', posicionar, true);
    return () => {
      document.removeEventListener('mousedown', clique);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
    };
  }, [open, alinhar]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className={classe} title={titulo} onClick={() => { setPos(null); setOpen((o) => !o); }} aria-expanded={open}>{botao(open)}</button>
      {open && (
        <div
          ref={painel}
          // o painel pode nascer dentro de uma célula "sem quebra de linha": o texto dele quebra normalmente
          className="fixed z-40 card p-3 overflow-y-auto shadow-lg whitespace-normal text-left font-normal"
          style={{ left: pos?.left ?? -9999, top: pos?.top, bottom: pos?.bottom, maxHeight: pos?.maxHeight ?? 320, maxWidth: 'calc(100vw - 16px)', visibility: pos ? 'visible' : 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,.18)' }}
        >
          <div className={`${largura} max-w-full`}>{typeof children === 'function' ? children(() => setOpen(false)) : children}</div>
        </div>
      )}
    </div>
  );
}

/**
 * Onde um painel flutuante cabe na tela, preso a um elemento: se não couber à direita, encosta na
 * borda; se não couber embaixo, abre para cima; e sempre rola por dentro. `fixed`, então nenhum
 * `overflow` de janela ou tabela corta o painel.
 */
export function usePosicaoDoPainel(aberto: boolean, ancora: React.RefObject<HTMLElement | null>, painel: React.RefObject<HTMLElement | null>, alinhar: 'direita' | 'esquerda' = 'direita') {
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  useEffect(() => {
    if (!aberto) { setPos(null); return; }
    const posicionar = () => {
      const b = ancora.current?.getBoundingClientRect();
      const p = painel.current?.getBoundingClientRect();
      if (!b) return;
      const margem = 8;
      const larg = p?.width ?? 320;
      const alt = painel.current?.scrollHeight ?? p?.height ?? 320;
      const espacoAbaixo = window.innerHeight - b.bottom - margem;
      const espacoAcima = b.top - margem;
      const paraCima = espacoAbaixo < Math.min(alt, 220) && espacoAcima > espacoAbaixo;
      const desejado = alinhar === 'direita' ? b.right - larg : b.left;
      const left = Math.max(margem, Math.min(desejado, window.innerWidth - larg - margem));
      const altura = Math.max(140, (paraCima ? espacoAcima : espacoAbaixo) - 4);
      setPos(paraCima
        ? { left, bottom: Math.max(margem, window.innerHeight - b.top + 4), maxHeight: altura }
        : { left, top: Math.max(margem, Math.min(b.bottom + 4, window.innerHeight - margem - altura)), maxHeight: altura });
    };
    posicionar();
    // o painel mede depois de desenhar: uma segunda passada acerta a largura de verdade
    const quadro = requestAnimationFrame(posicionar);
    window.addEventListener('resize', posicionar, { passive: true });
    window.addEventListener('scroll', posicionar, true);
    return () => { cancelAnimationFrame(quadro); window.removeEventListener('resize', posicionar); window.removeEventListener('scroll', posicionar, true); };
  }, [aberto, ancora, painel, alinhar]);
  return pos;
}

export type OpcaoBusca = {
  id: string; nome: string; dica?: string;
  /**
   * Uma pasta (2.2, o assunto: "Operadora e operadora vc1 aqui deveria ser apenas para facilitar a visualização e n ser
   * uma opção… como se fossem pastas"): aparece como título do grupo, com o que vem dentro dela embaixo, e não se escolhe.
   * Na busca, as pastas saem e cada opção aparece com o caminho inteiro (o `nome`).
   */
  pasta?: boolean;
  /** o recuo na lista sem busca (0 é a raiz) */
  nivel?: number;
  /** o nome na lista sem busca, dentro da pasta (o último pedaço do caminho); sem ele, o `nome` */
  rotulo?: string;
};

/**
 * Escolher um item de uma lista longa digitando — no lugar da lista suspensa com 60 clientes
 * (pedido do Luan, 26/09). O painel abre com a busca já no foco; setas andam, **Enter** escolhe,
 * **Esc** fecha. Acha pedaço do meio do nome e ignora acento: "ramiro" acha "Grupo - Ramiro Campelo".
 *
 * `vazio` é o rótulo da opção "nenhum" (valor `''`): "Todos os clientes", "livre (sem cliente)"…
 * Sem `vazio`, não há essa opção. `gatilho` troca o botão padrão (que parece um campo) por outro —
 * o lápis da linha do DID, por exemplo.
 */
export function EscolherComBusca({ valor, opcoes, onChange, vazio, placeholder = 'Escolha…', procurar = 'Procurar…', gatilho, className = 'input', largura = 'w-[320px]', id, rotulo, autoFocus, desativado, criar }: {
  valor: string;
  opcoes: OpcaoBusca[];
  onChange: (id: string) => void;
  vazio?: string;
  placeholder?: string;
  procurar?: string;
  gatilho?: (abrir: () => void, aberto: boolean) => ReactNode;
  className?: string;
  largura?: string;
  id?: string;
  rotulo?: string;
  autoFocus?: boolean;
  desativado?: boolean;
  /**
   * Incluir uma opção nova ali mesmo (2.0.3, a Indicação: "tenho que conseguir criar por aqui mesmo se quiser"): o
   * que foi escrito na busca e não é nenhuma opção vira "+ Incluir …"; `fazer` grava e devolve o id da opção nova,
   * que já fica escolhida.
   */
  criar?: { fazer: (nome: string) => Promise<string>; rotulo?: string };
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [criando, setCriando] = useState(false);
  const [erroCriar, setErroCriar] = useState('');
  const [marcado, setMarcado] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const pos = usePosicaoDoPainel(aberto, caixa, painel, 'esquerda');
  // o foco vai para a busca só quando o painel já está à vista (escondido, o navegador recusa o foco)
  const posicionado = !!pos;
  useEffect(() => { if (aberto && posicionado) entrada.current?.focus(); }, [aberto, posicionado]);
  const todas = useMemo(() => (vazio !== undefined ? [{ id: '', nome: vazio }, ...opcoes] : opcoes), [opcoes, vazio]);
  const achadas = useMemo(() => {
    const b = paraBusca(busca);
    // na busca, as pastas saem (cada opção vem com o caminho inteiro)
    return b ? todas.filter((o) => o.id !== '' && !o.pasta && paraBusca(`${o.nome} ${o.dica ?? ''}`).includes(b)) : todas;
  }, [todas, busca]);
  const emArvore = !paraBusca(busca) && todas.some((o) => o.pasta || o.nivel);
  /** A próxima opção que se escolhe, andando com as setas (as pastas ficam de fora). */
  const andar = (m: number, passo: 1 | -1) => {
    let i = m + passo;
    while (i >= 0 && i < achadas.length && achadas[i]!.pasta) i += passo;
    if (i < 0) return m;
    return Math.min(i, achadas.length - (podeCriar ? 0 : 1));
  };
  const escolhida = todas.find((o) => o.id === valor);
  const escrito = busca.trim().replace(/\s+/g, ' ');
  // o "+ Incluir" aparece quando o escrito não é o nome de nenhuma opção (sem ligar para maiúscula e acento)
  const podeCriar = !!criar && escrito.length > 0 && !opcoes.some((o) => paraBusca(o.nome) === paraBusca(escrito));
  const incluir = async () => {
    if (!criar || !podeCriar || criando) return;
    setCriando(true); setErroCriar('');
    try {
      const novo = await criar.fazer(escrito);
      fechar();
      if (novo !== valor) onChange(novo);
    } catch (e) { setErroCriar(mensagemErro(e)); } finally { setCriando(false); }
  };
  const abrir = () => {
    if (desativado) return;
    setBusca(''); setErroCriar('');
    // o marcado começa na escolhida (ou na primeira que se escolhe, se ela for uma pasta ou não houver)
    const i = todas.findIndex((o) => o.id === valor && !o.pasta);
    setMarcado(i >= 0 ? i : Math.max(0, todas.findIndex((o) => !o.pasta)));
    setAberto(true);
  };
  const fechar = (devolverFoco = true) => { setAberto(false); if (devolverFoco) botao.current?.focus(); };
  const escolher = (o: OpcaoBusca) => { if (o.pasta) return; fechar(); if (o.id !== valor) onChange(o.id); };
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) fechar(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  useEffect(() => { if (autoFocus) botao.current?.focus(); }, [autoFocus]);
  // o item marcado fica sempre à vista quando se anda com as setas
  useEffect(() => { lista.current?.querySelector<HTMLElement>(`[data-i="${marcado}"]`)?.scrollIntoView({ block: 'nearest' }); }, [marcado, aberto]);
  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMarcado((m) => andar(m, 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setMarcado((m) => andar(m, -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); const o = achadas[marcado]; if (o) escolher(o); else if (podeCriar && marcado === achadas.length) void incluir(); }
    // o Esc fecha só o painel, não a janela em volta
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); }
    else if (e.key === 'Tab') fechar(false);
  };
  return (
    // num formulário (className com w-full) a caixa ocupa a linha inteira; num filtro, só o que precisa
    <div className={`relative max-w-full ${!gatilho && className.includes('w-full') ? 'block' : 'inline-block'}`} ref={caixa}>
      {gatilho ? <span ref={botao as never}>{gatilho(abrir, aberto)}</span> : (
        <button
          type="button" ref={botao} id={id} disabled={desativado} aria-haspopup="listbox" aria-expanded={aberto} aria-label={rotulo}
          className={`${className} inline-flex items-center gap-2 text-left cursor-pointer`}
          onClick={() => (aberto ? fechar() : abrir())}
          onKeyDown={(e) => { if (!aberto && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrir(); } }}
        >
          <span className={`flex-1 truncate ${escolhida ? '' : 'text-muted'}`}>{escolhida?.nome ?? placeholder}</span>
          <ChevronDown size={15} className="shrink-0 text-muted" />
        </button>
      )}
      {aberto && (
        <div
          ref={painel} role="dialog" aria-label={rotulo ?? 'Escolher'}
          className="fixed z-40 card p-2 shadow-lg flex flex-col"
          style={{ left: pos?.left ?? -9999, top: pos?.top, bottom: pos?.bottom, maxHeight: Math.min(pos?.maxHeight ?? 360, 420), maxWidth: 'calc(100vw - 16px)', visibility: pos ? 'visible' : 'hidden', boxShadow: '0 10px 30px rgba(0,0,0,.18)' }}
        >
          <div className={`${largura} max-w-full flex flex-col min-h-0`}>
            <label className="relative block mb-1.5">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                ref={entrada} className="input py-1.5 pl-8 text-[13.5px]" autoComplete="off" placeholder={procurar} value={busca}
                aria-label={procurar} aria-controls={id ? `${id}-lista` : undefined}
                onChange={(e) => { setBusca(e.target.value); setMarcado(0); }} onKeyDown={tecla}
              />
            </label>
            <ul ref={lista} role="listbox" id={id ? `${id}-lista` : undefined} className="overflow-y-auto min-h-0 flex-1">
              {achadas.map((o, i) => {
                // sem busca, a lista em pastas: o recuo do nível e o nome curto; a pasta é o título do grupo e não se escolhe
                const recuo = emArvore ? { paddingLeft: 8 + (o.nivel ?? 0) * 16 } : undefined;
                const texto = emArvore ? o.rotulo ?? o.nome : o.nome;
                if (o.pasta) {
                  return (
                    <li key={o.id} data-i={i} role="presentation" title={o.nome} style={recuo}
                      className={`flex items-center gap-1.5 px-2 pt-2 pb-1 text-[12.5px] font-semibold text-muted select-none ${o.id === valor ? 'italic' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}>
                      <Folder size={13} className="shrink-0" aria-hidden />
                      <span className="flex-1 min-w-0 truncate">{texto}{o.id === valor && <span className="font-normal"> (o de agora: escolha um de dentro)</span>}</span>
                    </li>
                  );
                }
                return (
                  <li
                    key={o.id || '__vazio__'} data-i={i} role="option" aria-selected={o.id === valor} title={emArvore && o.rotulo ? o.nome : undefined} style={recuo}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded text-[13.5px] cursor-pointer ${i === marcado ? 'bg-surface-2' : ''} ${o.id === '' ? 'text-muted italic' : ''}`}
                    onMouseEnter={() => setMarcado(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(o)}
                  >
                    <span className="flex-1 min-w-0 truncate">{texto}{o.dica && <span className="text-muted"> · {o.dica}</span>}</span>
                    {o.id === valor && <Check size={14} className="shrink-0 text-accent" />}
                  </li>
                );
              })}
              {podeCriar && (
                <li data-i={achadas.length} role="option" aria-selected={false} id={id ? `${id}-incluir` : undefined}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded text-[13.5px] cursor-pointer text-accent-ink ${marcado === achadas.length ? 'bg-surface-2' : ''}`}
                  onMouseEnter={() => setMarcado(achadas.length)} onMouseDown={(e) => e.preventDefault()} onClick={() => void incluir()}>
                  {criando ? <Spinner className="w-3.5 h-3.5" /> : <Plus size={15} className="shrink-0" />}
                  <span className="min-w-0 break-words">{criar?.rotulo ?? 'Incluir'} <b>{escrito}</b></span>
                </li>
              )}
              {!achadas.length && !podeCriar && <li className="px-2 py-2 text-[13px] text-muted">Nada com "{busca}".</li>}
            </ul>
            {criar && !escrito && <p className="text-[12px] text-muted px-2 pt-1.5 border-t border-line mt-1">Não está na lista? Escreva o nome para incluir.</p>}
            {erroCriar && <p className="text-bad text-[12.5px] px-2 pt-1" role="alert">{erroCriar}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A marca do cliente: a logo enviada, ou as iniciais do nome quando não há logo.
 * `tamanho` é a medida do quadrado em pixels.
 */
export function LogoCliente({ src, nome, tamanho = 40, className = '' }: { src: string | null; nome: string; tamanho?: number; className?: string }) {
  const [erro, setErro] = useState(false);
  const estilo = { width: tamanho, height: tamanho, fontSize: Math.round(tamanho / 2.6) };
  if (src && !erro) {
    return <img src={src} alt={`Logo de ${nome}`} loading="lazy" onError={() => setErro(true)} style={estilo} className={`rounded-lg object-contain bg-white border border-line shrink-0 ${className}`} />;
  }
  const iniciais = nome.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
  return <span aria-hidden style={estilo} className={`rounded-lg bg-surface-2 flex items-center justify-center font-display font-semibold text-ink-2 shrink-0 ${className}`}>{iniciais}</span>;
}

/**
 * O quadradinho de um produto no portal do cliente (2.6.4): o ícone que a equipe escolheu (Base dos clientes › Ajustes) ou, sem
 * ele, a primeira letra na cor do produto. O nome vem sempre escrito ao lado: o leitor de tela não precisa ouvir os dois.
 */
export function IconeDoProduto({ src, nome, cor, tamanho = 40, className = '' }: { src: string | null | undefined; nome: string; cor?: string | null; tamanho?: number; className?: string }) {
  // a imagem que não abriu (e só ela: a trocada tenta de novo) dá lugar à letra
  const [falhou, setFalhou] = useState<string | null>(null);
  const medida = { width: tamanho, height: tamanho, borderRadius: Math.round(tamanho * 0.3) };
  if (src && src !== falhou) {
    // o fio em volta vai por cima da imagem: separa o fundo branco do cartão sem virar uma moldura no ícone de cor cheia
    return (
      <span style={medida} className={`relative block overflow-hidden bg-white shrink-0 ${className}`}>
        <img src={src} alt="" onError={() => setFalhou(src)} className="block w-full h-full object-contain" />
        <span aria-hidden className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/10" />
      </span>
    );
  }
  return (
    <span aria-hidden style={{ ...medida, background: cor ?? 'var(--accent)', fontSize: Math.round(tamanho * 0.42) }}
      className={`flex items-center justify-center font-display font-extrabold leading-none text-white shrink-0 ${className}`}>{nome.slice(0, 1).toUpperCase()}</span>
  );
}

/**
 * Campo para escolher a logo: mostra a imagem atual, aceita arquivo ou "arraste aqui",
 * e REDUZ a imagem no próprio navegador (máx. 512 px) antes de mandar para o servidor.
 * Assim nenhuma foto de 5 MB sai do computador da pessoa.
 */
export function CampoLogo({ atual, nome, onEscolher, onRemover, previa, maxPx = 512, limiteBytes = 700_000 }: { atual: string | null; nome: string; onEscolher: (dataUrl: string) => void; onRemover?: () => void; previa?: ReactNode; maxPx?: number; limiteBytes?: number }) {
  const [erro, setErro] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const processar = async (file?: File | null) => {
    setErro('');
    if (!file) return;
    if (!file.type.startsWith('image/')) return setErro('Escolha um arquivo de imagem (PNG, JPG, WEBP ou SVG).');
    if (file.type === 'image/svg+xml') {
      if (file.size > 400_000) return setErro('SVG muito grande (máximo 400 KB).');
      const txt = await file.text();
      return onEscolher(`data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(txt)))}`);
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((ok, falhou) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falhou(new Error('imagem inválida')); i.src = url; });
      // logo de cliente cabe em 512px; print de novidade precisa de mais, senão fica ilegível
      const max = maxPx;
      const escala = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * escala));
      canvas.height = Math.max(1, Math.round(img.height * escala));
      const ctx = canvas.getContext('2d');
      if (!ctx) return setErro('Não foi possível preparar a imagem neste navegador.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      // PNG preserva fundo transparente; se ficar grande demais, cai para JPEG
      let out = canvas.toDataURL('image/png');
      if (out.length > Math.min(500_000, limiteBytes)) out = canvas.toDataURL('image/jpeg', 0.85);
      if (out.length > limiteBytes) return setErro('Imagem muito grande mesmo depois de reduzir. Tente outra.');
      onEscolher(out);
    } catch {
      setErro('Não foi possível ler esta imagem.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div>
      <div
        className={`flex items-center gap-3 rounded-xl border border-dashed p-3 transition-colors ${arrastando ? 'border-accent bg-accent-soft' : 'border-line'}`}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); void processar(e.dataTransfer.files?.[0]); }}
      >
        {previa ?? <LogoCliente src={atual} nome={nome || '?'} tamanho={56} />}
        <div className="flex-1 min-w-0">
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => input.current?.click()}>{atual ? 'Trocar imagem' : 'Escolher imagem'}</button>
            {atual && onRemover && <button type="button" className="btn-ghost btn-sm text-muted" onClick={onRemover}>Remover</button>}
          </div>
          <p className="text-[12px] text-muted mt-1">PNG, JPG, WEBP ou SVG. A imagem é reduzida automaticamente; pode arrastar o arquivo até aqui.</p>
        </div>
        <input ref={input} type="file" accept="image/*" className="hidden" data-campo-imagem onChange={(e) => { void processar(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {erro && <div className="text-bad text-sm mt-1">{erro}</div>}
    </div>
  );
}

/**
 * A foto de um modelo de aparelho, num quadro de fundo claro (como no Nexus). Sem foto, mostra
 * a inicial do modelo. `altura` é a altura do quadro em pixels; a largura acompanha o espaço.
 */
export function FotoModelo({ src, nome, altura = 110, className = '' }: { src: string | null; nome: string; altura?: number; className?: string }) {
  const [erro, setErro] = useState(false);
  if (src && !erro) {
    return (
      <div style={{ height: altura }} className={`bg-white rounded-lg flex items-center justify-center overflow-hidden ${className}`}>
        <img src={src} alt={`Foto do ${nome}`} loading="lazy" onError={() => setErro(true)} className="max-h-full max-w-full object-contain" />
      </div>
    );
  }
  return (
    <div style={{ height: altura, fontSize: Math.round(altura / 2.8) }} aria-hidden className={`bg-surface-2 rounded-lg flex items-center justify-center font-display font-semibold text-muted ${className}`}>
      {(nome.trim()[0] ?? '?').toUpperCase()}
    </div>
  );
}

/** MAC, ou N/S (com a etiqueta), ou "não aplicável" — igual em toda tabela de aparelhos. */
export function Identificacao({ d }: { d: { identificacao: string; identificacaoTipo: 'mac' | 'serie' | 'nenhum' } }) {
  if (d.identificacaoTipo === 'mac') return <span className="font-mono whitespace-nowrap">{d.identificacao}</span>;
  if (d.identificacaoTipo === 'serie') return <span className="font-mono whitespace-nowrap"><span className="text-muted font-sans text-[11px] mr-1">N/S</span>{d.identificacao}</span>;
  return <span className="text-muted text-[13px]">não aplicável</span>;
}

