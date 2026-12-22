/**
 * Portal do cliente — a Implantação (Patch 2.5, decisão 0069).
 *
 * O cliente que está sendo implantado vê em que fase está, responde o que a curadoria precisa saber e conversa com a equipe.
 *
 * As fases são uma sequência de verdade: por isso os números. Desde o 2.6.2 (decisão 0076), cada fase abre: as datas e o que foi
 * feito nela. Desde o 2.6.3 (decisão 0077), o Luan escolhe em cada campo como ele aparece aqui: só se está feito (com a data e a
 * hora), o cliente vê (o valor e os arquivos) ou o cliente preenche — dentro da própria fase, com o arquivo dele, e o que ele
 * manda espera a equipe aprovar no card ("vai aparecer para mim lá no card da implantação o que ele fez, e eu vou ter a opção de
 * aprovar ou então de editar antes"). Todo arquivo tem o Ver (a imagem e o PDF abrem na tela) e o Baixar.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Circle, Download, Eye, FileText, Hourglass, Paperclip, Rocket } from 'lucide-react';
import { LIMITES_PORTAL, textoDoValor, type ArquivoNoPortal, type CampoNoPortal, type FaseDaImplantacao, type ImplantacaoNoPortal } from '@gestor/shared';
import { api, enderecoDoArquivo } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { Modal, Spinner, useToast } from '../components/ui/index.js';
import { lerComoDataUrl, tamanhoDoArquivo } from '../lib/arquivos.js';
import { data as dataCurta } from '../lib/format.js';
import { useTituloDaAba } from './comum.js';
import {
  camposSemFase, datasDaFase, faltamNaFase, faseAberta, gruposDosItensDaFase, oQueMudou, podeVerNaTela, quando, quandoFeito, valoresIniciais,
  type ItemNaTela, type ValorNaTela, type ValoresDoFormulario,
} from './logica.js';
import { Carregando, Conversa, Erro, erroDoPortal, Vazio } from './pecas.js';

const LeitorDePdf = lazy(() => import('../components/LeitorDePdf.js'));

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
  const respostas = useRespostas(c, depois);
  const soltos = camposSemFase(c.fases, c.campos);
  return (
    <article className="mt-6" data-implantacao={c.codigo}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="p-subtitulo mr-auto min-w-0 break-words">{c.titulo}</h2>
        {c.encerrada && <span className="p-situacao" data-situacao="resolvido">Concluída</span>}
      </header>
      <p className="p-miudo mt-1">
        {c.produtos.length > 0 && <>{c.produtos.map((p) => p.nome).join(' e ')}. </>}Começou em {dataCurta(c.abertaEm)}{varios ? `. Código ${c.codigo}` : ''}.
      </p>

      <Fases c={c} r={respostas} />

      {soltos.length > 0 && (
        <section className="mt-6" aria-labelledby={`outras-${c.codigo}`}>
          <h3 className="p-h3 mb-2" id={`outras-${c.codigo}`}>Outras informações</h3>
          <div className="p-superficie p-4 sm:p-6" data-outras={c.codigo}>
            <ul className="p-itens-da-fase">
              {soltos.map((campo) => (
                <li key={campo.id} data-feito={campo.valor !== null ? '' : undefined}>
                  <div className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink break-words">{campo.nome}</span>
                    <CampoNaFase campo={campo} c={c} r={respostas} />
                  </div>
                </li>
              ))}
            </ul>
            {soltos.some((x) => x.modo === 'preenche') && <Salvar c={c} r={respostas} />}
          </div>
        </section>
      )}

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

// ---------- as respostas: o que ele mexeu, o salvar e o arquivo (2.6.3) ----------

type Respostas = ReturnType<typeof useRespostas>;
/**
 * As respostas do card: só o que a pessoa mexeu fica aqui; o resto acompanha o servidor (a equipe também preenche, pela ficha).
 * O que ele salva espera a equipe conferir.
 */
function useRespostas(c: ImplantacaoNoPortal, depois: () => Promise<unknown>) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mexidos, setMexidos] = useState<ValoresDoFormulario>({});
  const [erro, setErro] = useState('');
  const valores = { ...valoresIniciais(c.campos), ...mexidos };
  const mudou = oQueMudou(c.campos, mexidos);
  const quantos = Object.keys(mudou).length;
  const atualizar = (novo: ImplantacaoNoPortal) => qc.setQueryData<{ items: ImplantacaoNoPortal[] }>(CHAVE, (x) => (x ? { items: x.items.map((i) => (i.codigo === novo.codigo ? novo : i)) } : x));
  const salvar = useMutation({
    mutationFn: () => api.portal.preencher(c.codigo, mudou),
    onSuccess: async (novo) => {
      atualizar(novo);
      setMexidos({});
      toast.push('ok', 'Respostas mandadas. A equipe vai conferir.');
      await depois();
    },
    onError: (e) => setErro(erroDoPortal(e)),
  });
  // um arquivo por vez (até 20 MB): vai na hora, e espera a equipe como a resposta
  const mandarArquivo = async (campo: CampoNoPortal, arquivo: File) => {
    setErro('');
    if (arquivo.size > LIMITES_PORTAL.arquivo) { setErro(`${arquivo.name} é grande demais: cada arquivo vai até ${Math.round(LIMITES_PORTAL.arquivo / 1024 / 1024)} MB.`); return; }
    try {
      const novo = await api.portal.preencher(c.codigo, {}, [{ campoId: campo.id, fileName: arquivo.name, conteudo: await lerComoDataUrl(arquivo) }]);
      atualizar(novo);
      toast.push('ok', `${arquivo.name} mandado. A equipe vai conferir.`);
      await depois();
    } catch (e) { setErro(erroDoPortal(e)); }
  };
  // fechar a aba com resposta por salvar: o navegador pergunta antes
  useEffect(() => {
    if (!quantos) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [quantos]);
  const mexer = (id: string, v: ValorNaTela) => { setMexidos((x) => ({ ...x, [id]: v })); setErro(''); };
  return { valores, mexer, quantos, salvar, erro, mandarArquivo };
}

/** O Salvar das respostas (de tudo o que ele mexeu no card), no fim da fase. */
function Salvar({ c, r }: { c: ImplantacaoNoPortal; r: Respostas }) {
  if (!c.podePreencher) return null;
  return (
    <div className="mt-5 pt-4 border-t border-line flex flex-wrap items-center gap-x-4 gap-y-2">
      <button type="button" className="btn-primary" disabled={!r.quantos || r.salvar.isPending} onClick={() => r.salvar.mutate()} data-salvar={c.codigo}>
        {r.salvar.isPending ? <Spinner className="!text-current" /> : 'Salvar as respostas'}
      </button>
      <p className={`text-[13.5px] ${r.quantos ? 'text-signal font-semibold' : 'text-muted'}`} role="status">
        {r.quantos ? `${r.quantos === 1 ? '1 resposta mudou' : `${r.quantos} respostas mudaram`} e ainda não ${r.quantos === 1 ? 'foi salva' : 'foram salvas'}.` : `Tudo salvo. A última mudança foi ${quando(c.atualizadaEm)}.`}
      </p>
      {r.erro && <p className="w-full text-bad text-[14.5px]" role="alert">{r.erro}</p>}
    </div>
  );
}

// ---------- as fases: cada uma abre com as datas, o que foi feito e quando (2.6.2; 2.6.3) ----------

function Fases({ c, r }: { c: ImplantacaoNoPortal; r: Respostas }) {
  const [aberta, setAberta] = useState(() => faseAberta(c.fases));
  const f = c.fases[Math.min(aberta, c.fases.length - 1)];
  const grupos = f ? gruposDosItensDaFase(f.itens) : [];
  const corDe = (nome: string | null) => c.produtos.find((p) => p.nome === nome)?.cor ?? 'var(--accent)';
  const campoDe = (i: ItemNaTela) => (i.campoId ? c.campos.find((x) => x.id === i.campoId) : undefined);
  const temParaPreencher = !!f && f.itens.some((i) => i.campoId && c.campos.some((x) => x.id === i.campoId && x.modo === 'preenche'));
  const faltam = f ? faltamNaFase(f, c.campos) : 0;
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
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="p-h3 mr-auto">{f.nome}</h3>
            {temParaPreencher && c.podePreencher && (
              <p className={`p-miudo tnum ${faltam ? 'text-signal font-semibold' : ''}`} data-faltam={faltam}>
                {faltam ? `${faltam === 1 ? 'Falta 1 resposta sua' : `Faltam ${faltam} respostas suas`} nesta fase` : <span className="inline-flex items-center gap-1 text-ok font-semibold"><CheckCircle2 size={14} aria-hidden /> Você respondeu tudo desta fase</span>}
              </p>
            )}
          </div>
          <p className="p-miudo mt-0.5">{datasDaFase(f, c.encerrada)}</p>
          {temParaPreencher && c.podePreencher && (
            <p className="p-texto mt-2 max-w-[66ch]">A equipe usa estas respostas para configurar o seu sistema. Responda o que souber e salve: a equipe confere antes de valer. Dá para voltar e completar depois.</p>
          )}
          {grupos.length ? (
            <div className="mt-3 flex flex-col gap-3">
              {grupos.map((g) => (
                <div key={g.produto ?? 'geral'}>
                  {g.produto && <p className="text-[13px] font-semibold text-ink-2 flex items-center gap-2 mb-1"><span aria-hidden className="w-2 h-2 rounded-full" style={{ background: corDe(g.produto) }} />{g.produto}</p>}
                  <ul className="p-itens-da-fase">
                    {g.itens.map((i, k) => <ItemDaFase key={`${i.nome}-${k}`} i={i} f={f} c={c} r={r} campo={campoDe(i)} />)}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-texto mt-2">{f.momento === 'adiante' ? 'Os itens desta fase aparecem aqui quando ela começar.' : 'Nesta fase, a equipe não registrou itens no sistema.'}</p>
          )}
          {temParaPreencher && <Salvar c={c} r={r} />}
        </div>
      )}
    </section>
  );
}

/** Um item da fase: feito ou não, quando, e o campo (o que ele vê e o que ele preenche). */
function ItemDaFase({ i, f, c, r, campo }: { i: ItemNaTela; f: FaseDaImplantacao; c: ImplantacaoNoPortal; r: Respostas; campo: CampoNoPortal | undefined }) {
  return (
    <li data-feito={i.feito ? '' : undefined} data-item={i.nome} className={campo ? 'p-item-com-campo' : undefined}>
      {i.feito ? <CheckCircle2 size={16} className="text-ok shrink-0" aria-label="Feito" /> : <Circle size={16} className="text-muted shrink-0" aria-label={f.momento === 'adiante' ? 'Vai ser feito' : 'Não feito'} />}
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className={`min-w-0 break-words ${campo ? 'font-semibold' : ''}`}>{i.nome}</span>
          {i.conta && <span className="p-miudo tnum shrink-0">{i.conta}</span>}
        </span>
        {i.feito && i.em && <span className="block p-miudo" data-quando-feito="">{quandoFeito(i.em)}</span>}
        {campo && <CampoNaFase campo={campo} c={c} r={r} />}
      </div>
    </li>
  );
}

/**
 * O campo dentro da fase (2.6.3): o que ele vê (o valor e os arquivos) ou o que ele preenche (aberto, com o arquivo); a resposta
 * dele que espera a equipe, ou a que a equipe não usou.
 */
function CampoNaFase({ campo, c, r }: { campo: CampoNoPortal; c: ImplantacaoNoPortal; r: Respostas }) {
  const preenche = campo.modo === 'preenche' && c.podePreencher;
  const resposta = campo.resposta;
  return (
    <div className="mt-1.5 flex flex-col gap-2" data-campo-na-fase={campo.id} data-modo={campo.modo}>
      {preenche && campo.tipo !== 'documento' ? (
        <Campo campo={campo} codigo={c.codigo} valor={r.valores[campo.id] ?? null} pode semNome onChange={(v) => r.mexer(campo.id, v)} />
      ) : campo.tipo !== 'documento' ? (
        <ValorQueEleVe campo={campo} />
      ) : null}
      {campo.arquivos.length > 0 && <ArquivosNoPortal arquivos={campo.arquivos} />}
      {resposta?.situacao === 'esperando' && (
        <div className="rounded-md bg-signal-soft px-3 py-2 text-[13.5px] text-ink" data-resposta="esperando">
          <p className="flex items-center gap-1.5 font-semibold"><Hourglass size={14} aria-hidden /> Esperando a equipe conferir</p>
          <p className="text-ink-2 mt-0.5">{resposta.por} mandou {quando(resposta.em)}.{resposta.mandouValor && campo.tipo !== 'documento' ? ' O que você mandou está no campo acima; vale depois que a equipe aprovar.' : ''}</p>
          {resposta.arquivos.length > 0 && <div className="mt-1.5"><ArquivosNoPortal arquivos={resposta.arquivos} /></div>}
        </div>
      )}
      {resposta?.situacao === 'descartada' && (
        <p className="rounded-md bg-surface-2 px-3 py-2 text-[13px] text-ink-2" data-resposta="descartada">
          A equipe não usou a resposta que {resposta.por} mandou {quando(resposta.em)}. O que vale é o que está aqui; se quiser, mande de novo ou fale com a equipe na conversa.
        </p>
      )}
      {preenche && campo.recebeArquivo && <BotaoMandarArquivo campo={campo} r={r} />}
    </div>
  );
}

/** O valor que ele só vê (ou do campo que ele preenche, com a implantação encerrada). */
function ValorQueEleVe({ campo }: { campo: CampoNoPortal }) {
  const texto = campo.tipo === 'data' && typeof campo.valor === 'string' ? dataCurta(`${campo.valor}T12:00:00`) : textoDoValor({ tipo: campo.tipo, opcoes: campo.opcoes.map((o) => ({ ...o, ativa: true })) }, campo.valor);
  return texto
    ? <p className="text-[14.5px] text-ink whitespace-pre-wrap break-words" data-valor="">{texto}</p>
    : <p className="text-[13.5px] text-muted" data-valor="">Ainda não preenchido.</p>;
}

/** O Anexar arquivo do campo que ele preenche: um arquivo por vez, até 20 MB. */
function BotaoMandarArquivo({ campo, r }: { campo: CampoNoPortal; r: Respostas }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [mandando, setMandando] = useState(false);
  return (
    <div>
      <input ref={entrada} type="file" className="sr-only" tabIndex={-1} aria-hidden onChange={async (e) => {
        const arquivo = e.target.files?.[0];
        e.target.value = '';
        if (!arquivo) return;
        setMandando(true);
        try { await r.mandarArquivo(campo, arquivo); } finally { setMandando(false); }
      }} />
      <button type="button" className="btn-secondary btn-sm" disabled={mandando} onClick={() => entrada.current?.click()} data-anexar={campo.id}>
        {mandando ? <Spinner /> : <Paperclip size={14} />} {mandando ? 'Mandando…' : 'Anexar arquivo'}
      </button>
      <span className="p-miudo ml-2">Planilha, PDF, imagem… até {Math.round(LIMITES_PORTAL.arquivo / 1024 / 1024)} MB.</span>
    </div>
  );
}

/** Os arquivos (o do campo, ou o que ele mandou): o nome e o tamanho, o Ver (a imagem e o PDF abrem na tela) e o Baixar. */
function ArquivosNoPortal({ arquivos }: { arquivos: ArquivoNoPortal[] }) {
  const [aberto, setAberto] = useState<ArquivoNoPortal | null>(null);
  return (
    <>
      <ul className="flex flex-col gap-1.5" data-arquivos="">
        {arquivos.map((a) => {
          const ver = podeVerNaTela(a);
          const endereco = enderecoDoArquivo(a.url);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13.5px]" data-arquivo={a.nome}>
              <FileText size={15} className="text-muted shrink-0" aria-hidden />
              <span className="min-w-0 break-all font-medium text-ink">{a.nome}</span>
              <span className="p-miudo">{tamanhoDoArquivo(a.tamanho)}</span>
              <span className="ml-auto flex gap-1">
                {ver && <button type="button" className="btn-ghost btn-sm" onClick={() => setAberto(a)} data-ver={a.nome}><Eye size={14} /> Ver</button>}
                <a className="btn-ghost btn-sm" href={endereco} download={a.nome} data-baixar={a.nome}><Download size={14} /> Baixar</a>
              </span>
            </li>
          );
        })}
      </ul>
      {aberto && (
        <Modal open onClose={() => setAberto(null)} titulo={aberto.nome} largura={podeVerNaTela(aberto) === 'pdf' ? 'max-w-4xl' : 'max-w-5xl'}
          rodape={<a className="btn-primary" href={enderecoDoArquivo(aberto.url)} download={aberto.nome}><Download size={15} /> Baixar</a>}>
          {podeVerNaTela(aberto) === 'imagem' ? (
            <img src={enderecoDoArquivo(aberto.url)} alt={aberto.nome} className="max-w-full max-h-[72vh] mx-auto rounded-md" />
          ) : (
            <Suspense fallback={<p className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted"><Spinner /> Abrindo o PDF…</p>}>
              <LeitorDePdf id={aberto.id} nome={aberto.nome} carregar={async () => (await fetch(enderecoDoArquivo(aberto.url), { credentials: 'include' })).arrayBuffer()} />
            </Suspense>
          )}
          <p className="text-center text-[12px] text-muted mt-2">{tamanhoDoArquivo(aberto.tamanho)}</p>
        </Modal>
      )}
    </>
  );
}

function Campo({ campo, codigo, valor, pode, onChange, semNome = false }: { campo: CampoNoPortal; codigo: string; valor: ValorNaTela; pode: boolean; onChange: (v: ValorNaTela) => void; semNome?: boolean }) {
  const id = `campo-${codigo}-${campo.id}`;
  // dentro da fase (2.6.3) o nome já está no item: o rótulo fica só para o leitor de tela
  const rotulo = semNome ? 'sr-only' : 'label';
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
          <div className={rotulo} id={`${id}-nome`}>{campo.nome}</div>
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
          <legend className={rotulo}>{campo.nome}</legend>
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
          <label className={rotulo} htmlFor={id}>{campo.nome}</label>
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
          <label className={rotulo} htmlFor={id}>{campo.nome}</label>
          <textarea id={id} className="input min-h-[120px]" value={typeof valor === 'string' ? valor : ''} aria-describedby={descrito} onChange={(e) => onChange(e.target.value)} />
          {dica}
        </div>
      );
    default:
      return (
        <div data-campo={campo.id}>
          <label className={rotulo} htmlFor={id}>{campo.nome}</label>
          <input id={id} className={`input ${campo.tipo === 'texto' ? '' : 'sm:max-w-[260px]'}`} type={campo.tipo === 'data' ? 'date' : 'text'} inputMode={campo.tipo === 'numero' ? 'decimal' : undefined}
            value={typeof valor === 'string' ? valor : ''} aria-describedby={descrito} onChange={(e) => onChange(e.target.value)} />
          {dica}
        </div>
      );
  }
}
