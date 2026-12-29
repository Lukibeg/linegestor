/**
 * O nome curto do cliente na ficha de proposta (Patch 2.6.5, decisão 0079). O pedido do Luan (29/12): "no momento que eu gerar uma
 * nova proposta, ele já tem que estar ali preenchido… Se eu quiser trocar, eu troco". Pela Nova proposta do card, os dados do
 * cliente já vêm (`NaJanela.tsx`). Fora do card, a ficha só sabe quem é o cliente quando o nome é escrito: enquanto ela não tem os
 * dados dele, a caixa mostra os clientes das propostas e do cadastro, e escolher um preenche os seis campos.
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { semDadosDoCliente, type ClienteParaAFicha, type DadosDoCliente } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { CHAVE_DAS_PROPOSTAS } from './comum.js';

export function NomeDoCliente({ dados, onChange, onEscolher }: { dados: DadosDoCliente; onChange: (nome: string) => void; onEscolher: (c: ClienteParaAFicha) => void }) {
  const [termo, setTermo] = useState('');
  const [aberto, setAberto] = useState(false);
  const [destaque, setDestaque] = useState(-1);
  // espera a pessoa parar de escrever um instante antes de perguntar
  useEffect(() => { const t = setTimeout(() => setTermo(dados.cliente.trim()), 200); return () => clearTimeout(t); }, [dados.cliente]);
  const procura = aberto && termo.length >= 2 && semDadosDoCliente(dados);
  const q = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'clientes', termo], queryFn: () => api.propostas.clientes(termo), enabled: procura, staleTime: 30_000 });
  const itens = procura ? q.data ?? [] : [];
  const escolher = (c: ClienteParaAFicha) => { onEscolher(c); setAberto(false); setDestaque(-1); };
  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!itens.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setDestaque((d) => Math.min(itens.length - 1, d + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setDestaque((d) => Math.max(0, d - 1)); }
    else if (e.key === 'Enter' && itens[destaque]) { e.preventDefault(); escolher(itens[destaque]!); }
    // o Esc fecha a lista, e não a janela da proposta
    else if (e.key === 'Escape') { e.preventDefault(); setAberto(false); }
  };
  return (
    <div className="sm:col-span-2">
      <label className="label" htmlFor="g-cliente">Nome curto do cliente</label>
      <div className="relative">
        <input type="text" className="input" id="g-cliente" value={dados.cliente} placeholder="Padaria Estrela" autoComplete="off"
          role="combobox" aria-expanded={!!itens.length} aria-controls="g-cliente-lista" aria-autocomplete="list" aria-activedescendant={itens[destaque] ? `g-cliente-${destaque}` : undefined}
          onChange={(e) => { onChange(e.target.value); setAberto(true); setDestaque(-1); }} onBlur={() => setTimeout(() => setAberto(false), 150)} onKeyDown={teclas} />
        {!!itens.length && (
          <ul id="g-cliente-lista" role="listbox" aria-label="Clientes que já têm os dados aqui" className="absolute left-0 right-0 z-30 mt-1 max-h-[300px] overflow-auto rounded-lg border border-line bg-surface shadow-lg py-1">
            {itens.map((c, i) => (
              <li key={`${c.numero ?? 'cadastro'}-${c.dados.cnpj}-${c.dados.razao}-${c.dados.cliente}`} role="option" id={`g-cliente-${i}`} aria-selected={i === destaque} data-cliente={c.dados.cliente || c.dados.razao}
                onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setDestaque(i)} onClick={() => escolher(c)}
                className={`px-3 py-1.5 cursor-pointer ${i === destaque ? 'bg-accent-soft' : ''}`}>
                <span className="flex items-baseline gap-2">
                  <span className="font-semibold text-[13.5px] text-ink truncate min-w-0">{c.dados.cliente || c.dados.razao}</span>
                  <span className="ml-auto shrink-0 text-[12px] text-muted">{c.numero ? `da ${c.numero}` : 'do cadastro'}</span>
                </span>
                <span className="block text-[12px] text-muted truncate">{[c.dados.razao, c.dados.cnpj].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-[12.5px] text-muted mt-1">Na capa, no rodapé e na assinatura. Vazio: usa a razão social.</p>
    </div>
  );
}
