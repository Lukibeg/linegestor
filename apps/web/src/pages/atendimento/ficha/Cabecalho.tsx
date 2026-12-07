/**
 * O cabeçalho da ficha: o caminho de volta (a lista com os filtros, ou o quadro do painel — na janela
 * por cima da tela, não precisa: fechar a janela já volta), o código
 * grande na cor do painel, a etapa, a prioridade, os selos (problema, reaberto, esperando, o prazo),
 * o título — que se edita ali mesmo: clicar edita, Enter grava, Esc desiste — e quem abriu, quando
 * e de onde o chamado veio.
 */
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bot, CalendarClock, Check, Copy, Globe, Handshake, History, Kanban, Layers, List, MessageSquare, Monitor, Pencil, Plug, Rocket, RotateCcw } from 'lucide-react';
import { DICA_TIPO_ETAPA, NOME_ORIGEM, campoLigado, mensalidadeNaTela, reais, reaisInteiros, type Origem } from '@gestor/shared';
import { api } from '../../../api/index.js';
import { Chip, Spinner, useToast, type TomChip } from '../../../components/ui/index.js';
import { paraALista } from '../../../lib/voltar.js';
import { ChipEspera, ChipPrioridade, ChipResultado, ChipSemAtualizacao, CodigoChamado, LinkDoChamado, SeloPrazo, dataHoraCurta, haQuanto } from '../comum.js';
import { ErroPerto, linkDaFicha, nomeComNivel, useAberta, useAcao } from './base.js';
import { useNiaNoCampo } from './NiaNoCampo.js';

const ICONE_ORIGEM: Record<Origem, typeof Monitor> = { manual: Monitor, robo: Bot, botao: MessageSquare, agendado: CalendarClock, api: Plug, helena: History, comercial: Handshake, implantacao: Rocket, portal: Globe };
const TOM_SITUACAO: Record<string, TomChip> = { aberto: 'accent', resolvido: 'ok', fechado: 'muted' };

/** A data inteira, para o "passar o mouse". */
const fmtDataCompleta = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
export const dataCompleta = (iso: string | null | undefined) => (iso ? fmtDataCompleta.format(new Date(iso)) : '');
/** "hoje 14:32", "ontem 09:10", "em 08/10 17:45". */
export const emQuando = (iso: string | null | undefined) => {
  const t = dataHoraCurta(iso);
  return /^(hoje|ontem)/.test(t) ? t : `em ${t}`;
};

/**
 * O quadro ou a lista do painel do chamado: com os filtros que a pessoa deixou neles, quando eram
 * deste painel; senão, a vista limpa do painel.
 */
function paraOPainel(rota: '/atendimento/quadro' | '/atendimento/lista', painelId: string): string {
  const guardado = paraALista(rota);
  const busca = new URLSearchParams(guardado.split('?')[1] ?? '');
  if (busca.get('painel') === painelId) return guardado;
  return `${rota}?painel=${encodeURIComponent(painelId)}`;
}

export function Cabecalho({ emJanela = false }: { emJanela?: boolean }) {
  const { f, painel, etapa } = useAberta();
  const Icone = ICONE_ORIGEM[f.origem] ?? Monitor;
  // a negociação (o painel de Vendas): o valor e o resultado no lugar da prioridade e do prazo
  const vendas = painel?.tipo === 'vendas';
  return (
    <header className="flex flex-col gap-2 min-w-0">
      {!emJanela && (
        <nav aria-label="Voltar" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
          <span className="inline-flex items-center gap-1.5"><ArrowLeft size={14} aria-hidden /> {painel?.nome ?? 'Painel'}:</span>
          <Link to={paraOPainel('/atendimento/quadro', f.painelId)} className="inline-flex items-center gap-1.5 hover:text-accent"><Kanban size={14} aria-hidden /> Quadro</Link>
          <span className="text-line-strong" aria-hidden>·</span>
          <Link to={paraOPainel('/atendimento/lista', f.painelId)} className="inline-flex items-center gap-1.5 hover:text-accent"><List size={14} aria-hidden /> Lista</Link>
        </nav>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <CodigoChamado codigo={f.codigo} cor={painel?.cor} link={false} className="!text-[16px] !leading-6 !px-2.5 !py-1" />
        <CopiarOLink codigo={f.codigo} />
        <span className="text-[13px] text-muted font-medium">{painel?.nome ?? 'Painel'}</span>
        {etapa && !etapa.resultado && (
          <Chip tone={TOM_SITUACAO[f.situacao] ?? 'neutral'} title={vendas ? `Etapa ${etapa.nome}` : `Etapa ${etapa.nome}: ${DICA_TIPO_ETAPA[etapa.tipo]}`}>{nomeComNivel(etapa)}</Chip>
        )}
        {vendas ? (
          <>
            <ChipResultado r={f.resultado} motivo={f.motivoPerda} />
            {/* a mensalidade que conta (2.4.12): com o desconto sem prazo das Condições especiais, em amarelo, com a cheia riscada */}
            {f.valor !== null && (() => {
              const m = mensalidadeNaTela(f.valor, f.condicoes);
              return m.comDesconto ? (
                <span id="ficha-mensalidade" data-com-desconto="">
                  <Chip tone="amarelo" className="tnum font-semibold"
                    title={`A mensalidade que conta, com o desconto sem prazo das Condições especiais: ${reais(m.cheia)} − ${reais(m.desconto)} = ${reais(m.valor)} por mês`}>
                    {reaisInteiros(m.valor ?? 0)}/mês <s className="font-normal opacity-70">{reaisInteiros(m.cheia ?? 0)}</s>
                  </Chip>
                </span>
              ) : <Chip tone="neutral" className="tnum font-semibold" title="A mensalidade da negociação (o que conta no quadro e no relatório)">{reaisInteiros(f.valor)}/mês</Chip>;
            })()}
          </>
        ) : (!painel || campoLigado(painel.ajustes, 'prioridade')) && <ChipPrioridade p={f.prioridade} />}
        {f.tipoChamado === 'problema' && <Chip tone="rosa" title="Problema: junta os incidentes de várias empresas"><Layers size={12} /> Problema</Chip>}
        {f.reaberto > 0 && <Chip tone="signal" title={`Reaberto ${f.reaberto} ${f.reaberto === 1 ? 'vez' : 'vezes'}`}><RotateCcw size={11} /> Reaberto {f.reaberto === 1 ? '1 vez' : `${f.reaberto} vezes`}</Chip>}
        <ChipEspera e={f.espera} mostrarDesde />
        <SeloPrazo c={f} />
        <ChipSemAtualizacao c={f} ajustes={painel?.ajustes} />
      </div>

      <Titulo />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        <span>
          {vendas ? 'Criada' : 'Aberto'} {f.criadoPor && <>por <b className="text-ink-2 font-semibold">{f.criadoPor.nome}</b> </>}
          <time dateTime={f.criadoEm} title={dataCompleta(f.criadoEm)}>{emQuando(f.criadoEm)}</time>
        </span>
        <span className="inline-flex items-center gap-1" title="De onde o chamado veio"><Icone size={13} aria-hidden /> {NOME_ORIGEM[f.origem] ?? f.origem}</span>
        {/* o card da implantação (2.3): a negociação de onde ele veio; o de faturamento (2.4.11): o card da implantação */}
        {f.daNegociacao && (
          <span className="inline-flex items-center gap-1" id="ficha-da-negociacao" title={f.daNegociacao.painel ? `Do painel ${f.daNegociacao.painel}` : undefined}>
            {f.daNegociacao.deVendas === false ? 'do card' : 'da negociação'} {f.daNegociacao.podeAbrir
              ? <LinkDoChamado codigo={f.daNegociacao.codigo} className="font-mono font-semibold text-ink-2 hover:text-accent" title={f.daNegociacao.titulo}>{f.daNegociacao.codigo}</LinkDoChamado>
              : <b className="font-mono text-ink-2" title={f.daNegociacao.titulo}>{f.daNegociacao.codigo}</b>}
          </span>
        )}
        <span title={`Última atividade: ${dataCompleta(f.ultimaAtividadeEm)}`}>mexido {haQuanto(f.ultimaAtividadeEm)}</span>
        {f.fechadoEm ? <span>{f.resultado === 'ganho' ? 'ganha' : f.resultado === 'perdido' ? 'perdida' : 'fechado'} {emQuando(f.fechadoEm)}</span> : f.resolvidoEm ? <span>resolvido {emQuando(f.resolvidoEm)}</span> : null}
      </div>
    </header>
  );
}

/**
 * Copiar o link do chamado, ao lado do código (2.2, o Luan: "copiar link, poderia ser um botão sucinto na tela inicial
 * mesmo"; antes ficava no Mais). Para todo mundo, inclusive quem só lê: o link é para colar na conversa ou no WhatsApp.
 */
function CopiarOLink({ codigo }: { codigo: string }) {
  const toast = useToast();
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(linkDaFicha(codigo));
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1800);
      toast.push('ok', `Link do ${codigo} copiado`);
    } catch {
      toast.push('erro', `Não deu para copiar: o código é ${codigo}`);
    }
  };
  return (
    <button type="button" id="ficha-copiar-link" className="btn-ghost btn-xs text-muted -ml-1" onClick={() => void copiar()}
      title={`Copiar o link do ${codigo} (para colar na conversa ou no WhatsApp)`} aria-label={`Copiar o link do ${codigo}`}>
      {copiado ? <Check size={14} className="text-ok" aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  );
}

/**
 * O título, que se edita na própria linha: clicar edita, Enter grava, Esc desiste. Na negociação ele é
 * opcional (2.0.3, o pedido do Luan: "se eu n colocar nada vai ser o nome do cliente"): vazio, o servidor põe
 * o nome da empresa.
 */
function Titulo() {
  const { f, pode, painel } = useAberta();
  const vendas = painel?.tipo === 'vendas';
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(f.titulo);
  const acao = useAcao();
  // o Enter grava e tira a caixa da tela; o "sair da caixa" que vem junto não pode gravar de novo
  const fim = useRef(false);
  const caixa = useRef<HTMLInputElement>(null);

  const abrir = () => { fim.current = false; setTexto(f.titulo); acao.limpar(); setEditando(true); };
  const desistir = () => { fim.current = true; setEditando(false); acao.limpar(); };
  // o /nia (2.4.2) também no título: enquanto a NIA lê (e a janela da proposta está aberta), o "sair da caixa" não grava
  const nia = useNiaNoCampo({ campo: 'titulo', caixa, texto, setTexto, salvo: f.titulo, aoMandar: desistir });
  const gravar = async () => {
    if (fim.current || nia.ocupada.current) return;
    const t = texto.trim();
    if (t === f.titulo) { desistir(); return; }
    if (vendas ? t.length > 0 && t.length < 3 : t.length < 3) {
      acao.setErro(vendas ? 'Escreva pelo menos 3 letras, ou deixe vazio: fica o nome da empresa.' : 'O título precisa de pelo menos 3 letras.');
      return;
    }
    fim.current = true;
    const r = await acao.rodar(() => api.atendimento.alterar(f.id, { titulo: t }));
    if (r.ok) setEditando(false); else fim.current = false;
  };

  if (editando) {
    return (
      <div className="min-w-0">
        <label htmlFor="titulo-do-chamado" className="sr-only">Título do chamado</label>
        <div className="flex items-center gap-2">
          <input ref={caixa} id="titulo-do-chamado" className="input font-display text-lg sm:text-xl font-semibold py-1.5" autoFocus autoComplete="off" maxLength={200} value={texto} disabled={nia.lendo}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void gravar(); } else if (e.key === 'Escape') { e.preventDefault(); desistir(); } }}
            onBlur={() => { void gravar(); }} />
          {acao.ocupado && <Spinner />}
        </div>
        <p className="text-[12px] text-muted mt-1">Enter grava · Esc desiste{vendas ? ' · vazio, fica o nome da empresa' : ''}{nia.disponivel ? ' · /nia chama a NIA' : ''}</p>
        {nia.aviso}
        <ErroPerto erro={acao.erro} />
        {nia.janelas}
      </div>
    );
  }
  if (!pode) return <h1 className="font-display text-xl sm:text-2xl font-semibold leading-snug break-words">{f.titulo}</h1>;
  return (
    <>
      <h1 className="font-display text-xl sm:text-2xl font-semibold leading-snug min-w-0">
        <button type="button" onClick={abrir} title="Clique para editar o título"
          className="group text-left rounded-lg -mx-1.5 px-1.5 hover:bg-surface-2 focus-visible:bg-surface-2 break-words max-w-full">
          {f.titulo}<Pencil size={15} className="inline-block ml-2 -mt-1 text-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
        </button>
      </h1>
      {nia.janelas}
    </>
  );
}
