/**
 * O que as telas das Propostas do Comercial (Patch 2.6, decisão 0072) dividem: a chave do cache, a mensagem do erro, o
 * chip da negociação ligada, os produtos e quem pode o quê.
 */
import { Link2 } from 'lucide-react';
import type { ArquivoDaProposta, NegociacaoDaProposta } from '@gestor/shared';
import { logoSrc } from '../../../api/index.js';
import { ApiError } from '../../../api/types.js';
import { mensagemErro, Vazio } from '../../../components/ui/index.js';
import { useAuth } from '../../../lib/auth.js';
import { LinkDoChamado } from '../../atendimento/comum.js';

export const CHAVE_DAS_PROPOSTAS = ['propostas'] as const;

/** O endereço para baixar um arquivo de uma versão ou da conversa (o PDF abre na tela; com ?baixar=1, baixa). */
export const enderecoParaBaixar = (a: ArquivoDaProposta) => { const s = logoSrc(a.url)!; return s.startsWith('data:') ? s : `${s}?baixar=1`; };
export const tamanhoDoArquivo = (b: number) => (b >= 1_000_000 ? `${(b / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);

export function erroDasPropostas(e: unknown): string {
  if (e instanceof ApiError && e.status === 403) return 'Para mexer nas propostas, peça à administração o papel Comercial.';
  return mensagemErro(e);
}

/** Ver: quem tem o Comercial. Mexer (criar, gerar, ligar): o Comercial e quem trabalha os chamados (o card recebe o PDF). */
export function usePermissoesDasPropostas() {
  const { can } = useAuth();
  const ver = can('sales.read');
  return { ver, trabalhar: ver && can('tickets.work') };
}

export function SemOComercialNasPropostas() {
  return <Vazio titulo="As propostas são de quem tem o Comercial" texto='Peça à administração o papel Comercial (ou a permissão "Ver o Comercial" no seu papel).' />;
}

export const quandoDaProposta = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** A negociação ligada, curta: "COM-31 · Padaria Estrela". Abre a ficha dela numa janela, por cima. */
export function ChipDaNegociacaoDaProposta({ n, className = '' }: { n: NegociacaoDaProposta; className?: string }) {
  return (
    <LinkDoChamado codigo={n.codigo} className={`chip bg-surface-2 text-ink-2 hover:text-accent max-w-full ${className}`} title={`Abrir a ${n.codigo} · ${n.titulo} numa janela`}
      onClick={(e) => e.stopPropagation()}>
      <Link2 size={12} aria-hidden /><span className="font-mono">{n.codigo}</span>
      {n.empresa && <span className="truncate font-normal">· {n.empresa}</span>}
      {n.resultado && <span className={`font-semibold ${n.resultado === 'ganho' ? 'text-ok' : 'text-bad'}`}>· {n.resultado}</span>}
    </LinkDoChamado>
  );
}

const COR_DO_PRODUTO: Record<string, string> = {
  LinePBX: 'bg-accent-soft text-accent-ink',
  LineChat: 'bg-turquesa-soft text-turquesa-ink',
  'SIP Trunk': 'bg-roxo-soft text-roxo-ink',
};
export function ChipsDosProdutos({ produtos }: { produtos: string[] }) {
  if (!produtos.length) return <span className="text-[12px] text-muted">sem produto</span>;
  return <>{produtos.map((p) => <span key={p} className={`chip ${COR_DO_PRODUTO[p] ?? 'bg-surface-2 text-ink-2'}`}>{p}</span>)}</>;
}

/** O selo da proposta feita fora do Gestão e anexada (2.6.1). */
export function SeloFeitaFora({ className = '' }: { className?: string }) {
  return <span className={`chip bg-roxo-soft text-roxo-ink py-0 text-[11px] ${className}`} title="Feita fora do Gestão e anexada (PDF ou Word): sem ficha e sem Gerar">feita fora</span>;
}
