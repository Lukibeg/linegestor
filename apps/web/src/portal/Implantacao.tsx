/**
 * Portal do cliente — a Implantação (Patch 2.5, decisão 0069).
 *
 * O cliente que está sendo implantado vê em que fase está, responde o que a curadoria precisa saber (os ramais, os usuários do
 * call center, a estrutura da URA… — os campos que a equipe marcou "O cliente preenche no portal") e conversa com a equipe. O
 * pedido do Luan: "o cliente vai preencher algumas informações necessárias para a curadoria (…), e a gente também vai poder
 * preencher para ele, e vai ter uma parte de comentários também, e isso já deve refletir no campo de curadoria do processo de
 * implantação" — o que ele salva aqui é o próprio campo do card; a equipe vê na ficha, com o nome dele no histórico.
 *
 * As fases são uma sequência de verdade: por isso os números. Desde o 2.6.2 (decisão 0076), cada fase abre: o Luan, 21/12, "não
 * estou conseguindo voltar as fases anteriores… eu quero ver tudo que teve curadoria, configuração, teste" — as datas e o que
 * foi feito nela (os itens da parte da ficha), sem os valores.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Circle, Rocket } from 'lucide-react';
import type { CampoNoPortal, ImplantacaoNoPortal } from '@gestor/shared';
import { api } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { Spinner, useToast } from '../components/ui/index.js';
import { data as dataCurta } from '../lib/format.js';
import { useTituloDaAba } from './comum.js';
import { blocosDoFormulario, datasDaFase, faseAberta, gruposDosItensDaFase, oQueMudou, preenchidosNoFormulario, quando, valoresIniciais, type ValorNaTela, type ValoresDoFormulario } from './logica.js';
import { Carregando, Conversa, Erro, erroDoPortal, Vazio } from './pecas.js';

const CHAVE = ['portal', 'implantacao'] as const;

export function Implantacao({ eu }: { eu: EuPortal }) {
  // enquanto a página está aberta, o que a equipe preencheu ou respondeu aparece sozinho
  const q = useQuery({ queryKey: CHAVE, queryFn: () => api.portal.implantacao(), staleTime: 15_000, refetchInterval: 30_000 });
  useTituloDaAba('Implantação', eu.portal.titulo);
  const cards = q.data?.items ?? [];
  return (
    // a coluna de leitura do tutorial e do chamado: um formulário de texto não ocupa a tela inteira
    <div className="max-w-[760px]">
      <h1 className="p-titulo">Implantação</h1>
      <p className="p-texto mt-1 max-w-[62ch]">O caminho para colocar o seu sistema no ar: em que fase está, o que a equipe precisa saber de você e a conversa com quem está cuidando.</p>
      {q.isLoading ? <Carregando /> : q.isError ? <Erro e={q.error} onTentar={() => void q.refetch()} /> : !cards.length ? (
        <div className="mt-6"><Vazio icone={<Rocket size={20} />} titulo="Nenhuma implantação em andamento"
          texto="Quando a Ingline começar a implantar um produto novo na sua empresa, o passo a passo aparece aqui."
          acao={<Link to="/portal" className="btn-secondary">Ir para o início</Link>} /></div>
      ) : cards.map((c) => <Card key={c.codigo} c={c} varios={cards.length > 1} />)}
    </div>
  );
}

function Card({ c, varios }: { c: ImplantacaoNoPortal; varios: boolean }) {
  const qc = useQueryClient();
  const depois = () => Promise.all([qc.invalidateQueries({ queryKey: CHAVE }), qc.invalidateQueries({ queryKey: ['portal', 'resumo'] })]);
  return (
    <article className="mt-6" data-implantacao={c.codigo}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="p-subtitulo mr-auto min-w-0 break-words">{c.titulo}</h2>
        {c.encerrada && <span className="p-situacao" data-situacao="resolvido">Concluída</span>}
      </header>
      <p className="p-miudo mt-1">
        {c.produtos.length > 0 && <>{c.produtos.map((p) => p.nome).join(' e ')}. </>}Começou em {dataCurta(c.abertaEm)}{varios ? `. Código ${c.codigo}` : ''}.
      </p>

      <Fases c={c} />

      <Formulario c={c} onSalvo={depois} />

      <section className="mt-6" aria-labelledby={`conversa-${c.codigo}`}>
        <h3 className="p-h3 mb-2" id={`conversa-${c.codigo}`}>Conversa com a equipe</h3>
        <div className="p-superficie p-4 sm:p-5" data-conversa={c.codigo}>
          <Conversa mensagens={c.comentarios} podeEscrever={c.podeComentar}
            vazia={c.podeComentar ? 'Ninguém escreveu ainda. Tem alguma dúvida, ou prefere mandar as informações de outro jeito? Escreva aqui: a equipe recebe na hora.' : 'Esta implantação não teve mensagens pelo portal.'}
            fechada="Implantação concluída. Para qualquer ajuste, abra um chamado."
            onEnviar={async (texto) => { await api.portal.comentar(c.codigo, texto); await depois(); }} />
        </div>
      </section>
    </article>
  );
}

// ---------- as fases: cada uma abre com as datas e o que foi feito (2.6.2) ----------

function Fases({ c }: { c: ImplantacaoNoPortal }) {
  const [aberta, setAberta] = useState(() => faseAberta(c.fases));
  const f = c.fases[Math.min(aberta, c.fases.length - 1)];
  const grupos = f ? gruposDosItensDaFase(f.itens) : [];
  const corDe = (nome: string | null) => c.produtos.find((p) => p.nome === nome)?.cor ?? 'var(--accent)';
  return (
    <section className="mt-4 p-superficie p-4 sm:p-6" aria-label="As fases da implantação" id={`fases-${c.codigo}`}>
      <p className="p-miudo mb-3">Clique numa fase para ver as datas e o que foi feito nela.</p>
      <ol className="p-fases">
        {c.fases.map((x, i) => (
          <li key={`${x.nome}-${i}`} className="p-fase" data-momento={x.momento} data-aberta={i === aberta ? '' : undefined} aria-current={x.momento === 'atual' ? 'step' : undefined}>
            <button type="button" className="p-fase-botao" onClick={() => setAberta(i)} aria-pressed={i === aberta} aria-controls={`fase-aberta-${c.codigo}`} data-fase={x.nome}>
              <span className="p-fase-bola" aria-hidden>{x.momento === 'feita' ? <Check size={16} strokeWidth={3} /> : i + 1}</span>
              <span className="p-fase-nome min-w-0">
                <span className="sr-only">{x.momento === 'feita' ? 'Fase concluída: ' : x.momento === 'atual' ? 'Fase de agora: ' : 'Fase que ainda vem: '}</span>
                <span className="block break-words p-fase-titulo">{x.nome}</span>
                {x.momento === 'atual' && !c.encerrada && <span className="block text-[12.5px] font-semibold text-accent">Estamos aqui</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {f && (
        <div className="p-fase-detalhe" id={`fase-aberta-${c.codigo}`} aria-live="polite" data-fase-aberta={f.nome}>
          <h3 className="p-h3">{f.nome}</h3>
          <p className="p-miudo mt-0.5">{datasDaFase(f, c.encerrada)}</p>
          {grupos.length ? (
            <div className="mt-3 flex flex-col gap-3">
              {grupos.map((g) => (
                <div key={g.produto ?? 'geral'}>
                  {g.produto && <p className="text-[13px] font-semibold text-ink-2 flex items-center gap-2 mb-1"><span aria-hidden className="w-2 h-2 rounded-full" style={{ background: corDe(g.produto) }} />{g.produto}</p>}
                  <ul className="p-itens-da-fase">
                    {g.itens.map((i, k) => (
                      <li key={`${i.nome}-${k}`} data-feito={i.feito ? '' : undefined}>
                        {i.feito ? <CheckCircle2 size={16} className="text-ok shrink-0" aria-label="Feito" /> : <Circle size={16} className="text-muted shrink-0" aria-label={f.momento === 'adiante' ? 'Vai ser feito' : 'Não feito'} />}
                        <span className="min-w-0 break-words">{i.nome}</span>
                        {i.conta && <span className="p-miudo tnum shrink-0">{i.conta}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-texto mt-2">{f.momento === 'adiante' ? 'Os itens desta fase aparecem aqui quando ela começar.' : 'Nesta fase, a equipe não registrou itens no sistema.'}</p>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- o formulário ----------

function Formulario({ c, onSalvo }: { c: ImplantacaoNoPortal; onSalvo: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const toast = useToast();
  // só o que a pessoa mexeu fica aqui; o resto acompanha o servidor (a equipe também preenche, pela ficha)
  const [mexidos, setMexidos] = useState<ValoresDoFormulario>({});
  const [erro, setErro] = useState('');
  const valores = { ...valoresIniciais(c.campos), ...mexidos };
  const mudou = oQueMudou(c.campos, mexidos);
  const quantos = Object.keys(mudou).length;
  const preenchidos = preenchidosNoFormulario(c.campos, valores);
  const salvar = useMutation({
    mutationFn: () => api.portal.preencher(c.codigo, mudou),
    onSuccess: async (novo) => {
      qc.setQueryData<{ items: ImplantacaoNoPortal[] }>(CHAVE, (x) => (x ? { items: x.items.map((i) => (i.codigo === novo.codigo ? novo : i)) } : x));
      setMexidos({});
      toast.push('ok', 'Respostas salvas. A equipe foi avisada.');
      await onSalvo();
    },
    onError: (e) => setErro(erroDoPortal(e)),
  });
  // fechar a aba com resposta por salvar: o navegador pergunta antes
  useEffect(() => {
    if (!quantos) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [quantos]);
  const mexer = (id: string, v: ValorNaTela) => { setMexidos((x) => ({ ...x, [id]: v })); setErro(''); };

  if (!c.campos.length) {
    return (
      <section className="mt-6 p-superficie p-4 sm:p-5">
        <h3 className="p-h3">O que a equipe precisa de você</h3>
        <p className="p-texto mt-1">{c.encerrada ? 'Tudo certo por aqui.' : 'Por enquanto, nada. Se a equipe precisar de alguma informação, ela pede por aqui ou chama você.'}</p>
      </section>
    );
  }
  const blocos = blocosDoFormulario(c.campos);
  const tudo = preenchidos === c.campos.length;
  return (
    <section className="mt-6" aria-labelledby={`formulario-${c.codigo}`}>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1 mb-2">
        <h3 className="p-h3 mr-auto" id={`formulario-${c.codigo}`}>{c.podePreencher ? 'O que a equipe precisa saber' : 'O que foi informado'}</h3>
        <p className="p-miudo tnum" role="status" id={`progresso-${c.codigo}`}>{tudo ? <span className="inline-flex items-center gap-1 text-ok font-semibold"><CheckCircle2 size={14} aria-hidden /> Tudo respondido</span> : `${preenchidos} de ${c.campos.length} respondidos`}</p>
      </div>
      <form className="p-superficie p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (quantos) salvar.mutate(); }} noValidate data-formulario={c.codigo}>
        <div className="p-barra-de-progresso" aria-hidden><span style={{ width: `${Math.round((preenchidos / c.campos.length) * 100)}%` }} /></div>
        {c.podePreencher && (
          <p className="p-texto mt-3 max-w-[66ch]">
            A equipe usa estas respostas para configurar o seu sistema. Responda o que souber e salve: dá para voltar e completar depois. Se preferir, mande do seu jeito na conversa abaixo e a equipe preenche para você.
          </p>
        )}
        {blocos.map((b) => (
          <fieldset key={b.chave} className="mt-6 first:mt-0 min-w-0" disabled={!c.podePreencher}>
            {(blocos.length > 1 || b.produto) && (
              <legend className="p-h3 flex items-center gap-2 mb-1">
                <span aria-hidden className="w-2.5 h-2.5 rounded-full" style={{ background: b.produto?.cor ?? 'var(--accent)' }} />{b.produto?.nome ?? 'Geral'}
              </legend>
            )}
            <div className="flex flex-col gap-5 mt-3">
              {b.campos.map((campo) => <Campo key={campo.id} campo={campo} codigo={c.codigo} valor={valores[campo.id] ?? null} pode={c.podePreencher} onChange={(v) => mexer(campo.id, v)} />)}
            </div>
          </fieldset>
        ))}
        {c.podePreencher && (
          <div className="mt-6 pt-4 border-t border-line flex flex-wrap items-center gap-x-4 gap-y-2">
            <button className="btn-primary" disabled={!quantos || salvar.isPending} data-salvar={c.codigo}>{salvar.isPending ? <Spinner className="!text-current" /> : 'Salvar as respostas'}</button>
            <p className={`text-[13.5px] ${quantos ? 'text-signal font-semibold' : 'text-muted'}`} role="status">
              {quantos ? `${quantos === 1 ? '1 resposta mudou' : `${quantos} respostas mudaram`} e ainda não ${quantos === 1 ? 'foi salva' : 'foram salvas'}.` : `Tudo salvo. A última mudança foi ${quando(c.atualizadaEm)}.`}
            </p>
          </div>
        )}
        {erro && <p className="text-bad text-[14.5px] mt-3" role="alert">{erro}</p>}
      </form>
    </section>
  );
}

function Campo({ campo, codigo, valor, pode, onChange }: { campo: CampoNoPortal; codigo: string; valor: ValorNaTela; pode: boolean; onChange: (v: ValorNaTela) => void }) {
  const id = `campo-${codigo}-${campo.id}`;
  const dica = campo.dica ? <p className="p-miudo mt-1.5" id={`${id}-dica`}>{campo.dica}</p> : null;
  const descrito = campo.dica ? `${id}-dica` : undefined;
  // concluída: as respostas ficam para ler
  if (!pode) {
    const lido = typeof valor === 'boolean' ? (valor ? 'Sim' : 'Não')
      : Array.isArray(valor) ? valor.map((x) => campo.opcoes.find((o) => o.id === x)?.nome ?? x).join(', ')
        : campo.tipo === 'lista' ? campo.opcoes.find((o) => o.id === valor)?.nome ?? '' : campo.tipo === 'data' && valor ? dataCurta(`${valor}T12:00:00`) : valor ?? '';
    return (
      <div>
        <div className="label">{campo.nome}</div>
        <p className="text-[15px] text-ink whitespace-pre-wrap break-words">{lido || <span className="text-muted">Não informado</span>}</p>
      </div>
    );
  }
  switch (campo.tipo) {
    case 'sim_nao':
      return (
        <div role="radiogroup" aria-labelledby={`${id}-nome`} aria-describedby={descrito} data-campo={campo.id}>
          <div className="label" id={`${id}-nome`}>{campo.nome}</div>
          <div className="flex gap-2">
            {([[true, 'Sim'], [false, 'Não']] as const).map(([v, nome]) => (
              // clicar de novo na marcada tira a resposta
              <button key={nome} type="button" role="radio" aria-checked={valor === v} onClick={() => onChange(valor === v ? null : v)}
                className={`min-h-[44px] px-5 rounded-full text-[14.5px] font-semibold ${valor === v ? 'bg-accent-soft text-accent-ink shadow-[inset_0_0_0_2px_var(--accent)]' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-2'}`}>{nome}</button>
            ))}
          </div>
          {dica}
        </div>
      );
    case 'lista_varios': {
      const marcados = Array.isArray(valor) ? valor : [];
      return (
        <fieldset aria-describedby={descrito} data-campo={campo.id}>
          <legend className="label">{campo.nome}</legend>
          <div className="flex flex-col">
            {campo.opcoes.map((o) => (
              <label key={o.id} className="inline-flex items-center gap-2.5 min-h-[44px] text-[15px] cursor-pointer">
                <input type="checkbox" className="w-[18px] h-[18px] accent-[var(--accent)]" checked={marcados.includes(o.id)}
                  onChange={(e) => onChange(e.target.checked ? [...marcados, o.id] : marcados.filter((x) => x !== o.id))} />
                {o.nome}
              </label>
            ))}
          </div>
          {dica}
        </fieldset>
      );
    }
    case 'lista':
      return (
        <div data-campo={campo.id}>
          <label className="label" htmlFor={id}>{campo.nome}</label>
          <select id={id} className="input" value={typeof valor === 'string' ? valor : ''} aria-describedby={descrito} onChange={(e) => onChange(e.target.value)}>
            <option value="">Escolha…</option>
            {campo.opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
          {dica}
        </div>
      );
    case 'texto_longo':
      return (
        <div data-campo={campo.id}>
          <label className="label" htmlFor={id}>{campo.nome}</label>
          <textarea id={id} className="input min-h-[120px]" value={typeof valor === 'string' ? valor : ''} aria-describedby={descrito} onChange={(e) => onChange(e.target.value)} />
          {dica}
        </div>
      );
    default:
      return (
        <div data-campo={campo.id}>
          <label className="label" htmlFor={id}>{campo.nome}</label>
          <input id={id} className={`input ${campo.tipo === 'texto' ? '' : 'sm:max-w-[260px]'}`} type={campo.tipo === 'data' ? 'date' : 'text'} inputMode={campo.tipo === 'numero' ? 'decimal' : undefined}
            value={typeof valor === 'string' ? valor : ''} aria-describedby={descrito} onChange={(e) => onChange(e.target.value)} />
          {dica}
        </div>
      );
  }
}
