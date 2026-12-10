/**
 * O que o portal do cliente usa em mais de uma página (Patch 1.8): quem está logado, o resumo do Início (2.5), o
 * contato do suporte, o campo de senha, a etiqueta do produto e o título da aba do navegador. As peças com a cara nova do 2.5
 * (a linha e a capa do tutorial, a conversa, a busca) moram em `pecas.tsx`.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Mail, MessageCircle } from 'lucide-react';
import { linkWhatsApp } from '@gestor/shared';
import { api } from '../api/index.js';
import type { CartaoTutorial, EuPortal, SobrePortal } from '../api/types.js';

/**
 * Quem está no portal. Sem sessão (ou com o acesso suspenso), vem erro 401. Confere de novo a cada
 * página aberta (`staleTime: 0`): o cliente que saiu da base cai na próxima página, não na próxima hora.
 */
export const useEu = () => useQuery({ queryKey: ['portal', 'eu'], queryFn: () => api.portal.eu(), retry: false, staleTime: 0 });

/** O nome do portal e o contato do suporte — antes de entrar também. */
export const useSobre = () => useQuery({ queryKey: ['portal', 'sobre'], queryFn: () => api.portal.sobre(), staleTime: 5 * 60_000 });

/**
 * O que está acontecendo com a empresa (2.5): os chamados em aberto, a implantação que está andando e o tamanho do cadastro.
 * É o que o Início mostra e o que decide o menu (a Implantação só aparece enquanto há uma andando). A equipe, com o login do
 * Gestor, não tem empresa: nem pergunta.
 */
export const useResumo = (eu: Pick<EuPortal, 'equipe'>) => useQuery({ queryKey: ['portal', 'resumo'], queryFn: () => api.portal.resumo(), staleTime: 30_000, enabled: !eu.equipe });

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

/** O título da aba do navegador: o da página e o nome do portal. */
export function useTituloDaAba(...partes: Array<string | null | undefined>) {
  const texto = partes.filter(Boolean).join(' · ');
  useEffect(() => {
    if (!texto) return;
    const antes = document.title;
    document.title = texto;
    return () => { document.title = antes; };
  }, [texto]);
}

/** O link do WhatsApp do suporte, já com a mensagem. Sem número nos ajustes, não aparece. */
export function linkDoSuporte(sobre: Pick<SobrePortal, 'whatsapp'> | undefined, mensagem: string): string | null {
  return sobre?.whatsapp ? linkWhatsApp(mensagem, sobre.whatsapp) : null;
}

export function BotaoSuporte({ sobre, mensagem, children, className = 'btn-primary' }: { sobre?: SobrePortal; mensagem: string; children?: ReactNode; className?: string }) {
  const href = linkDoSuporte(sobre, mensagem);
  if (!href) return null;
  return <a className={className} href={href} target="_blank" rel="noreferrer"><MessageCircle size={16} /> {children ?? 'Falar com o suporte'}</a>;
}

/** O contato do suporte, por extenso (o WhatsApp e o e-mail), cada um com o seu ícone. O horário de atendimento não aparece
 *  no portal (08/12). */
export function ContatoDoSuporte({ sobre, className = '' }: { sobre?: SobrePortal; className?: string }) {
  if (!sobre || (!sobre.whatsapp && !sobre.email)) return null;
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-[19px] text-muted ${className}`} aria-label="Contato do suporte">
      {sobre.whatsapp && <li className="inline-flex items-center gap-1.5"><MessageCircle size={13} aria-hidden /><span>WhatsApp <b className="font-semibold text-ink-2 whitespace-nowrap">{sobre.whatsapp}</b></span></li>}
      {sobre.email && <li className="inline-flex items-center gap-1.5 min-w-0"><Mail size={13} aria-hidden className="shrink-0" /><a className="link break-all" href={`mailto:${sobre.email}`}>{sobre.email}</a></li>}
    </ul>
  );
}

// ---------- a senha ----------

export function CampoSenha({ id, rotulo, valor, onChange, autoComplete, autoFocus }: {
  id: string; rotulo: string; valor: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean;
}) {
  const [ver, setVer] = useState(false);
  return (
    <div>
      <label className="label" htmlFor={id}>{rotulo}</label>
      <div className="relative">
        <input id={id} className="input pr-11 py-2.5 text-[15px]" type={ver ? 'text' : 'password'} autoComplete={autoComplete} value={valor}
          onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} required />
        <button type="button" className="absolute right-1.5 top-1/2 -translate-y-1/2 btn-ghost btn-sm px-2 text-muted" onClick={() => setVer((v) => !v)}
          aria-label={ver ? 'Esconder a senha' : 'Mostrar a senha'} title={ver ? 'Esconder a senha' : 'Mostrar a senha'}>
          {ver ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}

/** As regras da senha (as mesmas do servidor), marcadas conforme a pessoa digita. */
export function regrasDaSenha(senha: string, confirmar: string) {
  return [
    { ok: senha.length >= 8, texto: '8 caracteres ou mais' },
    { ok: /\p{L}/u.test(senha) && /\d/.test(senha), texto: 'letras e números' },
    { ok: !!senha && senha === confirmar, texto: 'as duas senhas iguais' },
  ];
}

export function RegrasDaSenha({ regras }: { regras: Array<{ ok: boolean; texto: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]" aria-label="O que a senha precisa ter">
      {regras.map((r) => (
        <li key={r.texto} className={`inline-flex items-center gap-1 ${r.ok ? 'text-ok' : 'text-muted'}`}>
          <span aria-hidden className={`w-4 h-4 rounded-full border flex items-center justify-center text-[10px] ${r.ok ? 'bg-ok border-ok text-white' : 'border-line-strong'}`}>{r.ok ? '✓' : ''}</span>
          {r.texto}<span className="sr-only">{r.ok ? ' (ok)' : ' (falta)'}</span>
        </li>
      ))}
    </ul>
  );
}

// ---------- a etiqueta do produto (a lista de tutoriais da equipe usa) ----------

/** A bolinha colorida do produto (a cor do catálogo). */
export function CorDoProduto({ cor, tamanho = 10 }: { cor?: string | null; tamanho?: number }) {
  return <span aria-hidden className="inline-block rounded-full shrink-0" style={{ width: tamanho, height: tamanho, background: cor ?? 'var(--accent)' }} />;
}

export function EtiquetaProduto({ t }: { t: Pick<CartaoTutorial, 'produto' | 'modulo'> & { topico?: CartaoTutorial['topico'] } }) {
  // o tópico (2.6) diz mais que o módulo: "LinePBX › Equipamento"
  const parte = t.topico?.nome ?? t.modulo?.nome;
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted min-w-0">
      <CorDoProduto cor={t.produto?.cor} tamanho={8} />
      <span className="truncate">{t.produto?.nome ?? 'Geral'}{parte ? ` › ${parte}` : ''}</span>
    </span>
  );
}
