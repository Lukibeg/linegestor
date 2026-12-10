/**
 * Portal do cliente — os Equipamentos (Patch 2.6, decisão 0071). O Luan, 10/12, com o print da Minha empresa: "a parte de
 * equipamento aqui eu quero uma página mais bacana, mais trabalhada, e ela deve ficar no painel superior como os outros e ter uma
 * tela só pra ele".
 *
 * Os aparelhos da Ingline com a empresa, um cartão por modelo (a foto, quantos, como chegaram, em que unidades). O cartão abre a
 * lista dos aparelhos: o MAC ou o número de série, a unidade, desde quando e o Pedir ajuda, que já leva o modelo e o MAC para a
 * equipe. A busca acha pelo MAC (com ou sem os dois-pontos), pela série, pelo modelo e pela unidade. Embaixo, os recibos de
 * entrega. Nada de valor, IP, login ou senha do aparelho: o servidor nem manda.
 */
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronDown, Download, FileText, Headphones, Image as Foto, Phone, Search, X } from 'lucide-react';
import { filtrarOsModelos, NOME_MODALIDADE_NO_PORTAL, type ContaDaModalidade } from '@gestor/shared';
import { api, logoSrc } from '../api/index.js';
import type { AparelhoNoPortal, EuPortal, ModeloNoPortal, ReciboNoPortal } from '../api/types.js';
import { data as dataCurta } from '../lib/format.js';
import { useTituloDaAba } from './comum.js';
import { assuntoDoAparelho } from './logica.js';
import { BotaoAbrirChamado, Carregando, CartaoSuporte, Erro, Secao, Vazio } from './pecas.js';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** ": 20 em locação e 6 em comodato"; todos do mesmo jeito, ", todos em comodato" — "comprado" não leva o "em". */
function comoChegaram(contas: readonly ContaDaModalidade[], total: number): string {
  const jeito = (m: ContaDaModalidade['modalidade'], n: number) => (m === 'venda' ? (n === 1 ? 'comprado' : 'comprados') : `em ${NOME_MODALIDADE_NO_PORTAL[m].toLowerCase()}`);
  if (contas.length === 1 && contas[0]!.n === total) return `, ${total > 1 ? 'todos ' : ''}${jeito(contas[0]!.modalidade, total)}`;
  const partes = contas.map(({ modalidade, n }) => `${n} ${jeito(modalidade, n)}`);
  if (!partes.length) return '';
  return `: ${partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0]}`;
}
const ehFone = (m: Pick<ModeloNoPortal, 'nome' | 'categoria'>) => /headset|fone de ouvido|auricular/i.test(`${m.nome} ${m.categoria ?? ''}`);

export function Equipamentos({ eu }: { eu: EuPortal }) {
  const q = useQuery({ queryKey: ['portal', 'equipamentos'], queryFn: () => api.portal.equipamentos(), staleTime: 60_000 });
  const [texto, setTexto] = useState('');
  // undefined: todas as unidades; null: os sem unidade
  const [unidade, setUnidade] = useState<string | null | undefined>(undefined);
  useTituloDaAba('Equipamentos', eu.portal.titulo);
  const modelos = useMemo(() => (q.data ? filtrarOsModelos(q.data.modelos, { texto, unidade }) : []), [q.data, texto, unidade]);
  const titulo = <h1 className="p-titulo">Equipamentos</h1>;
  if (q.isLoading) return <>{titulo}<Carregando /></>;
  if (q.isError || !q.data) return <>{titulo}<Erro e={q.error} onTentar={() => void q.refetch()} /></>;
  const e = q.data;
  const filtrando = !!texto.trim() || unidade !== undefined;
  const unidadesComNome = e.unidades.filter((u) => u.nome);
  const limpar = () => { setTexto(''); setUnidade(undefined); };

  return (
    <>
      {titulo}
      {e.total ? (
        <p className="p-texto mt-1 max-w-[70ch]" id="portal-equipamentos-resumo">
          {eu.cliente.nome} tem <b className="text-ink">{plural(e.total, 'aparelho', 'aparelhos')}</b> da Ingline
          {unidadesComNome.length > 1 ? `, em ${unidadesComNome.length} unidades` : ''}{comoChegaram(e.modalidades, e.total)}.
          {e.desativados > 0 && <> {plural(e.desativados, 'está desativado', 'estão desativados')}.</>}
          {' '}Algum com problema? Abra o cartão do modelo e peça ajuda no próprio aparelho.
        </p>
      ) : <p className="p-texto mt-1">Os aparelhos da Ingline com a sua empresa.</p>}

      {!e.total ? (
        <div className="mt-6">
          <Vazio icone={<Phone size={20} />} titulo="Nenhum aparelho da Ingline com a sua empresa"
            texto="Quando a Ingline entregar telefones ou outros aparelhos, eles aparecem aqui, com o MAC, a unidade e o recibo de entrega." />
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-col gap-3" id="portal-equipamentos-filtros">
            <label className="p-busca p-busca-clara !pr-2 max-w-[560px]">
              <Search size={19} aria-hidden className="text-muted" />
              <input type="search" value={texto} onChange={(ev) => setTexto(ev.target.value)} placeholder="MAC, série, modelo ou unidade"
                aria-label="Procurar nos equipamentos" id="portal-equipamentos-busca" enterKeyHint="search" />
              {texto && <button type="button" className="!h-9 !px-2 !bg-none !bg-transparent !text-muted hover:!text-ink" onClick={() => setTexto('')} aria-label="Limpar a busca" title="Limpar a busca"><X size={18} /></button>}
            </label>
            {e.unidades.length > 1 && (
              <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto sem-barra py-1 sm:flex-wrap" role="group" aria-label="Unidade" id="portal-equipamentos-unidades">
                <BotaoDaUnidade ativo={unidade === undefined} onClick={() => setUnidade(undefined)} n={e.total}>Todas as unidades</BotaoDaUnidade>
                {e.unidades.map((u) => (
                  <BotaoDaUnidade key={u.nome ?? '-'} ativo={unidade === u.nome} onClick={() => setUnidade(u.nome)} n={u.n}>{u.nome ?? 'Sem unidade'}</BotaoDaUnidade>
                ))}
              </div>
            )}
          </div>

          {modelos.length ? (
            <ul className="mt-5 flex flex-col gap-4" id="portal-equipamentos-modelos" aria-label="Os modelos">
              {modelos.map((m) => <CartaoDoModelo key={m.id} m={m} eu={eu} abertoDeInicio={filtrando || modelos.length === 1} filtrando={filtrando} />)}
            </ul>
          ) : (
            <div className="mt-5">
              <Vazio icone={<Search size={20} />} titulo="Nenhum aparelho encontrado"
                texto={texto.trim() ? `Nada com “${texto.trim()}”${unidade !== undefined ? ' nesta unidade' : ''}. Confira o MAC na etiqueta do aparelho.` : 'Nenhum aparelho nesta unidade.'}
                acao={<button type="button" className="btn-secondary" onClick={limpar}>Ver todos</button>} />
            </div>
          )}
        </>
      )}

      {e.recibos.length > 0 && <Recibos recibos={e.recibos} />}

      <CartaoSuporte titulo="Precisa de mais aparelhos, ou trocar algum?" texto="Fale com a gente: a equipe vê o que a sua empresa tem e cuida da entrega."
        mensagem={`Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Quero falar sobre os aparelhos da empresa.`}
        abrir={{ eu, assunto: { titulo: 'Os aparelhos da empresa', sobre: 'sobre os aparelhos da empresa' } }} />
    </>
  );
}

function BotaoDaUnidade({ ativo, onClick, n, children }: { ativo: boolean; onClick: () => void; n: number; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={ativo}
      className={`inline-flex items-center gap-1.5 shrink-0 min-h-[40px] px-4 rounded-full text-[14px] font-semibold ${ativo ? 'bg-accent-soft text-accent-ink' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-2'}`}>
      {children}<span className={`tnum text-[12.5px] ${ativo ? '' : 'text-muted'}`}>{n}</span>
    </button>
  );
}

/** A foto do modelo (ou o desenho do tipo dele, quando não tem foto). */
function FotoDoModelo({ m }: { m: ModeloNoPortal }) {
  const [quebrou, setQuebrou] = useState(false);
  const src = logoSrc(m.foto);
  return (
    // a foto do aparelho costuma ter o fundo branco: no tema escuro também fica num quadro claro
    <span className={`shrink-0 w-[76px] h-[76px] sm:w-[96px] sm:h-[96px] rounded-2xl border border-line grid place-items-center overflow-hidden ${src && !quebrou ? 'bg-white' : 'bg-surface-2'}`} aria-hidden>
      {src && !quebrou
        ? <img src={src} alt="" className="w-full h-full object-contain p-2" loading="lazy" onError={() => setQuebrou(true)} />
        : ehFone(m) ? <Headphones size={30} className="text-accent" /> : <Phone size={30} className="text-accent" />}
    </span>
  );
}

function CartaoDoModelo({ m, eu, abertoDeInicio, filtrando }: { m: ModeloNoPortal; eu: EuPortal; abertoDeInicio: boolean; filtrando: boolean }) {
  const [aberto, setAberto] = useState<boolean | null>(null);
  // enquanto a pessoa não abre nem fecha, a busca abre o cartão (para ela ver o aparelho que achou)
  const estaAberto = aberto ?? abertoDeInicio;
  const idLista = `portal-equipamentos-lista-${m.id}`;
  const parte = filtrando && m.aparelhos.length !== m.quantidade;
  // aberto, a lista vem por unidade (o nome da unidade uma vez só, com quantos há nela); a modalidade só repete se houver mais de uma
  const grupos = gruposPorUnidade(m.aparelhos);
  const porUnidade = grupos.length > 1;
  return (
    <li className="p-superficie overflow-hidden" data-modelo={m.nome} data-aberto={estaAberto || undefined}>
      {/* no computador, o que dá para fazer fica à direita do cartão; no celular, embaixo */}
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-x-6 gap-y-2">
      <div className="min-w-0 flex-1 flex items-start gap-4">
        <FotoDoModelo m={m} />
        <div className="min-w-0 flex-1">
          <h2 className="p-h3 break-words">{m.nome}</h2>
          {m.categoria && <p className="p-miudo">{m.categoria}</p>}
          <p className="text-[15px] text-ink mt-1.5">
            <b className="tnum">{parte ? `${m.aparelhos.length} de ${m.quantidade}` : plural(m.quantidade, 'aparelho', 'aparelhos')}</b>
            {parte ? ' aparelhos' : ''}
            {m.desativados > 0 && <span className="text-signal font-semibold"> ({plural(m.desativados, 'desativado', 'desativados')})</span>}
          </p>
          <ul className="flex flex-wrap gap-1.5 mt-2" aria-label="Como chegaram">
            {m.modalidades.map((x) => <li key={x.modalidade} className="chip bg-accent-soft text-accent-ink tnum">{NOME_MODALIDADE_NO_PORTAL[x.modalidade]} {x.n}</li>)}
          </ul>
          {m.unidades.length > 0 && <p className="p-miudo mt-2 break-words">{m.unidades.length === 1 ? 'Unidade' : 'Unidades'}: {m.unidades.join(', ')}</p>}
        </div>
      </div>
      <div className="flex flex-wrap sm:flex-col sm:items-end items-center gap-x-4 gap-y-1 shrink-0 sm:pl-0 pl-[92px] max-[420px]:pl-0">
        <button type="button" className="btn-secondary" aria-expanded={estaAberto} aria-controls={idLista}
          onClick={() => setAberto(!estaAberto)}>
          <ChevronDown size={17} aria-hidden className={`transition-transform motion-reduce:transition-none ${estaAberto ? 'rotate-180' : ''}`} />
          {estaAberto ? 'Fechar a lista' : m.aparelhos.length === 1 ? 'Ver o aparelho' : `Ver os ${m.aparelhos.length} aparelhos`}
        </button>
        <Link to={`/portal/busca?q=${encodeURIComponent(m.nome)}`} className="inline-flex items-center gap-1.5 min-h-[44px] text-[14px] font-semibold text-ink-2 hover:text-ink">
          <BookOpen size={16} aria-hidden /> Tutoriais deste modelo
        </Link>
      </div>
      </div>
      {estaAberto && (
        <div className="border-t border-line" id={idLista}>
          {grupos.map((g) => (
            <section key={g.nome ?? '-'} aria-label={porUnidade ? (g.nome ?? 'Sem unidade') : `Os aparelhos ${m.nome}`}>
              {porUnidade && (
                <h3 className="px-4 sm:px-5 py-2 bg-surface-2 border-b border-line flex items-center justify-between gap-3 text-[13.5px] font-semibold text-ink-2">
                  <span className="break-words">{g.nome ?? 'Sem unidade'}</span><span className="tnum text-muted font-medium">{g.itens.length}</span>
                </h3>
              )}
              <ul className="p-lista">
                {g.itens.map((a) => <LinhaDoAparelho key={a.id} a={a} modelo={m.nome} eu={eu} comUnidade={!porUnidade} comModalidade={m.modalidades.length > 1} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </li>
  );
}

/** Os aparelhos (já na ordem da unidade) em grupos de uma unidade só. */
function gruposPorUnidade(aparelhos: readonly AparelhoNoPortal[]) {
  const grupos: Array<{ nome: string | null; itens: AparelhoNoPortal[] }> = [];
  for (const a of aparelhos) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.nome === a.unidade) ultimo.itens.push(a);
    else grupos.push({ nome: a.unidade, itens: [a] });
  }
  return grupos;
}

function LinhaDoAparelho({ a, modelo, eu, comUnidade, comModalidade }: { a: AparelhoNoPortal; modelo: string; eu: EuPortal; comUnidade: boolean; comModalidade: boolean }) {
  return (
    <li className="p-linha !rounded-none !gap-x-3 sm:!gap-x-4" data-aparelho={a.identificacao?.texto ?? a.id}>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {a.identificacao ? (
            <span className="font-mono text-[14.5px] text-ink tnum break-all">
              <span className="sr-only">{a.identificacao.tipo === 'mac' ? 'MAC ' : 'Número de série '}</span>
              {a.identificacao.tipo === 'serie' && <span className="font-sans text-[12.5px] text-muted mr-1" aria-hidden>N/S</span>}
              {a.identificacao.texto}
            </span>
          ) : <span className="text-[14.5px] text-ink-2">Sem MAC nem número de série</span>}
          {!a.ativo && <span className="chip bg-signal-soft text-signal" title="O aparelho está parado no cadastro da Ingline">Desativado</span>}
        </p>
        <p className="p-miudo mt-0.5 flex flex-wrap gap-x-3">
          {comUnidade && <span>{a.unidade ?? 'Sem unidade'}</span>}
          {a.desde && <span>Desde {dataCurta(a.desde)}</span>}
          {comModalidade && a.modalidade && <span>{NOME_MODALIDADE_NO_PORTAL[a.modalidade]}</span>}
          {a.macSecundario && <span>2º MAC <span className="font-mono">{a.macSecundario}</span></span>}
        </p>
      </div>
      <BotaoAbrirChamado eu={eu} assunto={assuntoDoAparelho(modelo, a)} texto="Pedir ajuda" className="btn-secondary btn-sm shrink-0" />
    </li>
  );
}

function Recibos({ recibos }: { recibos: ReciboNoPortal[] }) {
  return (
    <Secao titulo="Recibos de entrega" id="portal-equipamentos-recibos">
      <ul className="p-superficie p-lista">
        {recibos.map((r) => {
          const href = logoSrc(r.arquivo)!;
          return (
            <li key={r.id} className="p-linha">
              <span className="p-azulejo p-azulejo-claro" aria-hidden>{r.imagem ? <Foto size={18} /> : <FileText size={18} />}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[15px] text-ink">
                  {`Entrega de ${plural(r.aparelhos, 'aparelho', 'aparelhos')}`}{r.modalidade ? (r.modalidade === 'venda' ? ' (compra)' : ` em ${NOME_MODALIDADE_NO_PORTAL[r.modalidade].toLowerCase()}`) : ''}
                </p>
                <p className="p-miudo break-words">{dataCurta(r.em)}{r.unidade ? `, ${r.unidade}` : ''} — {r.nome}</p>
              </div>
              <a href={href} target="_blank" rel="noreferrer" download={r.imagem ? undefined : r.nome} className="btn-secondary btn-sm shrink-0" aria-label={`${r.imagem ? 'Ver' : 'Baixar'} o recibo ${r.nome}`}>
                {r.imagem ? <Foto size={15} aria-hidden /> : <Download size={15} aria-hidden />} {r.imagem ? 'Ver' : 'Baixar'}
              </a>
            </li>
          );
        })}
      </ul>
      <p className="p-miudo mt-2">O comprovante assinado na entrega, guardado pela equipe da Ingline.</p>
    </Secao>
  );
}
