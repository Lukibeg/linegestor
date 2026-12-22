/**
 * Portal do cliente — a Implantação (Patch 2.5, decisão 0069; a tela refeita no 2.6.4).
 *
 * O cliente que está sendo implantado vê em que fase está, responde o que a equipe precisa saber e conversa com quem está cuidando.
 *
 *  - o caminho: as fases numa linha só, na largura da página (uma sequência de verdade: por isso os números). Cada uma abre (2.6.2):
 *    as datas e o que foi feito nela;
 *  - a fase aberta: uma pergunta por linha, uma aberta por vez (2.6.4, o Luan: "essa tela eu queria q vc desse uma melhorada nela" — com
 *    onze caixas de texto abertas de uma vez, a página tinha quatro telas de altura). Salvou, abre a próxima sem resposta;
 *  - o que o cliente vê e o que ele preenche o Luan escolhe campo a campo (2.6.3, decisão 0077). O que ele manda espera a equipe aprovar no
 *    card. Todo arquivo tem o Ver (a imagem e o PDF abrem na tela) e o Baixar;
 *  - a conversa com a equipe fica ao lado, sempre à vista (no celular, embaixo).
 */
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, ChevronDown, Circle, CircleAlert, Download, Eye, FileText, Hourglass, Paperclip, Rocket } from 'lucide-react';
import { LIMITES_PORTAL, textoDoValor, valorPreenchido, type ArquivoNoPortal, type CampoNoPortal, type FaseDaImplantacao, type ImplantacaoNoPortal } from '@gestor/shared';
import { api, enderecoDoArquivo } from '../api/index.js';
import type { EuPortal } from '../api/types.js';
import { Modal, Spinner, useToast } from '../components/ui/index.js';
import { lerComoDataUrl, tamanhoDoArquivo } from '../lib/arquivos.js';
import { data as dataCurta } from '../lib/format.js';
import { useTituloDaAba } from './comum.js';
import {
  camposSemFase, dataEHora, datasDaFase, faltaResponder, faseAberta, gruposDosItensDaFase, nomeDaImplantacao, oQueMudou, podeVerNaTela, prontosNaFase, proximaPergunta, quando,
  respondidasNaFase, resumoDaResposta, situacaoDaPergunta, valoresIniciais, type ItemNaTela, type SituacaoDaPergunta, type ValorNaTela, type ValoresDoFormulario,
} from './logica.js';
import { Carregando, Conversa, Erro, erroDoPortal, Vazio } from './pecas.js';

const LeitorDePdf = lazy(() => import('../components/LeitorDePdf.js'));

const CHAVE = ['portal', 'implantacao'] as const;
const MB_DO_ARQUIVO = Math.round(LIMITES_PORTAL.arquivo / 1024 / 1024);

export function Implantacao({ eu }: { eu: EuPortal }) {
  // enquanto a página está aberta, o que a equipe preencheu ou respondeu aparece sozinho
  const q = useQuery({ queryKey: CHAVE, queryFn: () => api.portal.implantacao(), staleTime: 15_000, refetchInterval: 30_000 });
  useTituloDaAba('Implantação', eu.portal.titulo);
  const cards = q.data?.items ?? [];
  const varios = cards.length > 1;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="p-titulo">Implantação</h1>
        {!varios && cards[0]?.encerrada && <Concluida />}
      </div>
      {q.isLoading ? <Carregando /> : q.isError ? <Erro e={q.error} onTentar={() => void q.refetch()} /> : !cards.length ? (
        <div className="mt-6 max-w-[760px]"><Vazio icone={<Rocket size={20} />} titulo="Nenhuma implantação em andamento"
          texto="Quando a Ingline começar a implantar um produto novo na sua empresa, o passo a passo aparece aqui."
          acao={<Link to="/portal" className="btn-secondary">Ir para o início</Link>} /></div>
      ) : cards.map((c) => <Card key={c.codigo} c={c} eu={eu} varios={varios} />)}
    </div>
  );
}

const Concluida = () => <span className="p-situacao" data-situacao="resolvido">Concluída</span>;

function Card({ c, eu, varios }: { c: ImplantacaoNoPortal; eu: EuPortal; varios: boolean }) {
  const qc = useQueryClient();
  const depois = () => Promise.all([qc.invalidateQueries({ queryKey: CHAVE }), qc.invalidateQueries({ queryKey: ['portal', 'resumo'] })]);
  const r = useRespostas(c, depois, `${eu.login}:${c.codigo}`);
  const [aberta, setAberta] = useState(() => faseAberta(c.fases));
  const indice = Math.min(aberta, c.fases.length - 1);
  const f = c.fases[indice];
  const soltos = camposSemFase(c.fases, c.campos);
  const nome = nomeDaImplantacao(c.titulo, eu.cliente.nome);
  const painel = `fase-aberta-${c.codigo}`;
  return (
    <article className={varios ? 'mt-9 first-of-type:mt-6' : 'mt-1'} data-implantacao={c.codigo}>
      {(varios || nome) && (
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
          <h2 className="p-subtitulo min-w-0 break-words">{nome ?? c.titulo}</h2>
          {varios && c.encerrada && <Concluida />}
        </header>
      )}
      <p className="p-texto">
        {c.produtos.length > 0 && <>{c.produtos.map((p) => p.nome).join(' e ')}. </>}Começou em {dataCurta(c.abertaEm)}{varios ? `. Código ${c.codigo}` : ''}.
      </p>

      <Caminho c={c} aberta={indice} onAbrir={setAberta} painel={painel} />

      <div className="p-implantacao">
        <div className="min-w-0 flex flex-col gap-6">
          {f && <Fase key={indice} f={f} numero={indice + 1} c={c} r={r} id={painel} />}
          {soltos.length > 0 && (
            <section className="p-superficie p-fase-cartao" aria-labelledby={`outras-${c.codigo}`} data-outras={c.codigo}>
              <h3 className="p-subtitulo p-fase-cabeca" id={`outras-${c.codigo}`}>Outras informações</h3>
              <Itens grupos={[{ produto: null, itens: soltos.map((x) => ({ nome: x.nome, feito: valorPreenchido(x.valor), conta: null, em: x.em, campoId: x.id })) }]} c={c} r={r} />
            </section>
          )}
        </div>
        <section className="p-superficie p-implantacao-conversa" aria-labelledby={`conversa-${c.codigo}`} data-conversa={c.codigo}>
          <h3 className="p-h3 mb-3" id={`conversa-${c.codigo}`}>Conversa com a equipe</h3>
          <Conversa mensagens={c.comentarios} podeEscrever={c.podeComentar} rolavel id={`mensagem-${c.codigo}`}
            vazia={c.podeComentar ? 'Tem alguma dúvida, ou prefere mandar as informações de outro jeito? Escreva aqui: a equipe recebe na hora.' : 'Esta implantação não teve mensagens pelo portal.'}
            fechada="Implantação concluída. Para qualquer ajuste, abra um chamado."
            onEnviar={async (texto) => { await api.portal.comentar(c.codigo, texto); await depois(); }} />
        </section>
      </div>
    </article>
  );
}

// ---------- o caminho: as fases numa linha só ----------

function Caminho({ c, aberta, onAbrir, painel }: { c: ImplantacaoNoPortal; aberta: number; onAbrir: (i: number) => void; painel: string }) {
  return (
    <nav aria-label="As fases da implantação" className="mt-5">
      <ol className="p-fases">
        {c.fases.map((x, i) => {
          const agora = x.momento === 'atual' && !c.encerrada;
          return (
            <li key={`${x.nome}-${i}`} className="p-fase" data-momento={x.momento} data-aberta={i === aberta ? '' : undefined} aria-current={x.momento === 'atual' ? 'step' : undefined}>
              <button type="button" className="p-fase-botao" onClick={() => onAbrir(i)} aria-pressed={i === aberta} aria-controls={painel} data-fase={x.nome}>
                <span className="p-fase-bola" aria-hidden>{x.momento === 'feita' || (x.momento === 'atual' && c.encerrada) ? <Check size={16} strokeWidth={3} /> : i + 1}</span>
                <span className="p-fase-texto">
                  <span className="sr-only">{x.momento === 'feita' ? 'Fase concluída: ' : agora ? 'Fase de agora: ' : x.momento === 'atual' ? 'Última fase: ' : 'Fase que ainda vem: '}</span>
                  <span className="p-fase-nome">{x.nome}</span>
                  {agora ? <span className="p-fase-quando" data-agora="">Estamos aqui</span>
                    : (x.fim ?? x.inicio) ? <span className="p-fase-quando">{dataCurta((x.fim ?? x.inicio)!)}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ---------- a fase aberta: as datas, quanto já foi e os itens ----------

function Fase({ f, numero, c, r, id }: { f: FaseDaImplantacao; numero: number; c: ImplantacaoNoPortal; r: Respostas; id: string }) {
  const { respondidas, total } = respondidasNaFase(f, c.campos);
  const { prontos, total: itens } = prontosNaFase(f);
  const faltam = total - respondidas;
  // a barra diz quanto falta: nas perguntas dele, em qualquer fase em que ficou alguma; nos itens da equipe, só na fase de agora
  const agora = f.momento === 'atual' && !c.encerrada;
  const responde = total > 0 && c.podePreencher && (faltam > 0 || agora);
  const grupos = gruposDosItensDaFase(f.itens);
  return (
    <section className="p-superficie p-fase-cartao" id={id} aria-labelledby={`${id}-nome`} data-fase-aberta={f.nome}>
      <div className="p-fase-cabeca">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="p-subtitulo min-w-0 break-words" id={`${id}-nome`}>{f.nome}</h3>
          {agora && <span className="p-situacao p-so-no-celular" data-situacao="em_atendimento">Estamos aqui</span>}
        </div>
        <p className="p-miudo mt-0.5">{datasDaFase(f, c.encerrada)}<span className="p-so-no-celular">. Fase {numero} de {c.fases.length}: toque num número para ver outra.</span></p>
        {responde ? (
          <>
            <Andamento feito={respondidas} total={total}
              titulo={faltam ? `${faltam === 1 ? 'Falta 1 resposta sua' : `Faltam ${faltam} respostas suas`}` : 'Você respondeu tudo desta fase'} pronto={!faltam} />
            {faltam > 0 && <p className="p-texto mt-3">Responda o que souber: dá para voltar e completar depois. A equipe confere cada resposta antes de usar.</p>}
          </>
        ) : itens > 0 && agora ? (
          <Andamento feito={prontos} total={itens} titulo={prontos === itens ? 'Tudo pronto nesta fase' : `${prontos} de ${itens} itens prontos`} pronto={prontos === itens} semConta />
        ) : null}
        {!grupos.length && <p className="p-texto mt-3">{f.momento === 'adiante' ? 'Os itens desta fase aparecem aqui quando ela começar.' : 'Nesta fase, a equipe não registrou itens no sistema.'}</p>}
      </div>
      {grupos.length > 0 && <Itens grupos={grupos} c={c} r={r} abrirAPrimeira={f.momento === 'atual'} />}
    </section>
  );
}

/** Quanto já foi, em uma frase e uma barra. */
function Andamento({ titulo, feito, total, pronto, semConta = false }: { titulo: string; feito: number; total: number; pronto: boolean; semConta?: boolean }) {
  return (
    <div className="mt-4" data-andamento={`${feito}/${total}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className={`font-semibold text-[15px] ${pronto ? 'text-ok inline-flex items-center gap-1.5' : 'text-ink'}`}>{pronto && <CheckCircle2 size={16} aria-hidden />}{titulo}</p>
        {!semConta && <p className="p-miudo tnum">{feito} de {total} {total === 1 ? 'respondida' : 'respondidas'}</p>}
      </div>
      <div className="p-barra-de-progresso mt-2" aria-hidden><span style={{ width: `${total ? Math.round((feito / total) * 100) : 0}%` }} /></div>
    </div>
  );
}

// ---------- as respostas: o que ele mexeu, o salvar e o arquivo (2.6.3) ----------

/** O que a pessoa escreveu e ainda não salvou, por card: continua lá se ela for a outra página do portal e voltar. */
const porSalvarDe = new Map<string, ValoresDoFormulario>();

type Respostas = ReturnType<typeof useRespostas>;
/**
 * As respostas do card: só o que a pessoa mexeu fica aqui; o resto acompanha o servidor (a equipe também preenche, pela ficha).
 * O que ele salva espera a equipe conferir.
 */
function useRespostas(c: ImplantacaoNoPortal, depois: () => Promise<unknown>, chave: string) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mexidos, setMexidos] = useState<ValoresDoFormulario>(() => porSalvarDe.get(chave) ?? {});
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const mudou = oQueMudou(c.campos, mexidos);
  const quantos = Object.keys(mudou).length;
  useEffect(() => { if (quantos) porSalvarDe.set(chave, mexidos); else porSalvarDe.delete(chave); }, [chave, mexidos, quantos]);
  const atualizar = (novo: ImplantacaoNoPortal) => qc.setQueryData<{ items: ImplantacaoNoPortal[] }>(CHAVE, (x) => (x ? { items: x.items.map((i) => (i.codigo === novo.codigo ? novo : i)) } : x));
  /** Salva tudo o que ela mexeu; devolve o card de depois (nulo: deu erro, e a frase fica na pergunta aberta). */
  const salvar = async (): Promise<ImplantacaoNoPortal | null> => {
    if (salvando) return null;
    setSalvando(true); setErro('');
    const foi = mexidos;
    try {
      const novo = await api.portal.preencher(c.codigo, mudou);
      atualizar(novo);
      // o que ela escreveu enquanto salvava continua por salvar
      setMexidos((x) => Object.fromEntries(Object.entries(x).filter(([id, v]) => v !== foi[id])));
      void depois();
      return novo;
    } catch (e) { setErro(erroDoPortal(e)); return null; } finally { setSalvando(false); }
  };
  // um arquivo por vez (até 20 MB): vai na hora, e espera a equipe como a resposta
  const mandarArquivo = async (campo: CampoNoPortal, arquivo: File) => {
    setErro('');
    if (arquivo.size > LIMITES_PORTAL.arquivo) { setErro(`${arquivo.name} é grande demais: cada arquivo vai até ${MB_DO_ARQUIVO} MB.`); return; }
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
  return { valores: { ...valoresIniciais(c.campos), ...mexidos }, mexer, mudou, quantos, salvar, salvando, erro, limparErro: () => setErro(''), mandarArquivo };
}

// ---------- os itens: as perguntas (uma aberta por vez), o que ele vê e o que a equipe marcou ----------

function Itens({ grupos, c, r, abrirAPrimeira = false }: {
  grupos: Array<{ produto: string | null; itens: ItemNaTela[] }>; c: ImplantacaoNoPortal; r: Respostas; abrirAPrimeira?: boolean;
}) {
  const toast = useToast();
  const campoDe = (card: ImplantacaoNoPortal, i: ItemNaTela) => (i.campoId ? card.campos.find((x) => x.id === i.campoId) : undefined);
  /** as perguntas na ordem da tela, com os campos do card (o de agora, ou o de depois de salvar) */
  const perguntasDe = (card: ImplantacaoNoPortal) => grupos.flatMap((g) => g.itens).map((i) => campoDe(card, i)).filter((x): x is CampoNoPortal => x?.modo === 'preenche');
  // a primeira sem resposta já vem aberta; depois, só muda quando a pessoa abre outra ou salva (nunca sozinha, no meio do que ela escreve)
  const [aberta, setAberta] = useState<string | null>(() => (abrirAPrimeira && c.podePreencher ? proximaPergunta(perguntasDe(c), null) : null));
  // o foco vai para a caixa quando foi ela que abriu (a que já vem aberta não rouba o foco nem rola a página)
  const [pediu, setPediu] = useState(false);
  const abrir = (id: string | null) => { r.limparErro(); setPediu(true); setAberta(id); };
  // a que faltava segue para a próxima sem resposta; a que já tinha (ele só mudou) fecha
  const salvar = async (campo: CampoNoPortal, faltava: boolean) => {
    const novo = await r.salvar();
    if (!novo) return;
    const proxima = faltava ? proximaPergunta(perguntasDe(novo), campo.id) : null;
    toast.push('ok', faltava && !proxima ? 'Pronto: você respondeu tudo. A equipe vai conferir.' : 'Resposta mandada. A equipe vai conferir.');
    abrir(proxima);
  };
  const corDe = (nome: string | null) => c.produtos.find((p) => p.nome === nome)?.cor ?? 'var(--accent)';
  return (
    <div>
      {grupos.map((g) => {
        const comCampo = g.itens.filter((i) => campoDe(c, i));
        const tarefas = g.itens.filter((i) => !campoDe(c, i));
        return (
          <div key={g.produto ?? 'geral'} className="p-grupo">
            {g.produto && <h4 className="p-grupo-nome"><span aria-hidden style={{ background: corDe(g.produto) }} />{g.produto}</h4>}
            {comCampo.length > 0 && (
              <ul className="p-perguntas">
                {comCampo.map((i) => {
                  const campo = campoDe(c, i)!;
                  return campo.modo === 'preenche' && c.podePreencher
                    ? <Pergunta key={campo.id} campo={campo} em={i.em} c={c} r={r} aberta={aberta === campo.id} focar={pediu} onAbrir={() => abrir(aberta === campo.id ? null : campo.id)}
                        proxima={proximaPergunta(perguntasDe(c), campo.id)} onProxima={abrir} onSalvar={(faltava) => void salvar(campo, faltava)} />
                    : <Informacao key={campo.id} campo={campo} i={i} />;
                })}
              </ul>
            )}
            {tarefas.length > 0 && (
              <ul className="p-tarefas">
                {tarefas.map((i, k) => (
                  <li key={`${i.nome}-${k}`} data-feito={i.feito ? '' : undefined} data-item={i.nome}>
                    {i.feito ? <CheckCircle2 size={17} className="text-ok" aria-label="Feito" /> : <Circle size={17} className="text-muted" aria-label="Ainda não feito" />}
                    <span className="min-w-0">
                      <span className="break-words">{i.nome}</span>{i.conta && <span className="p-miudo tnum"> {i.conta}</span>}
                      {i.feito && i.em && <span className="block p-miudo">{dataEHora(i.em)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

const ICONE_DA_SITUACAO: Record<SituacaoDaPergunta, { icone: typeof Circle; cor: string; nome: string }> = {
  falta: { icone: Circle, cor: 'text-muted', nome: 'Falta responder' }, por_salvar: { icone: CircleAlert, cor: 'text-signal', nome: 'Falta salvar' },
  esperando: { icone: Hourglass, cor: 'text-accent', nome: 'Esperando a equipe' }, devolvida: { icone: CircleAlert, cor: 'text-signal', nome: 'A equipe não usou' },
  respondida: { icone: CheckCircle2, cor: 'text-ok', nome: 'Respondida' },
};

/**
 * Uma pergunta: a linha com a situação e o começo da resposta; aberta, a explicação, a caixa, os arquivos e o Salvar. A resposta que
 * espera a equipe, ou a que a equipe não usou, é dita dentro.
 */
function Pergunta({ campo, em, c, r, aberta, focar, onAbrir, proxima, onProxima, onSalvar }: {
  campo: CampoNoPortal; em: string | null; c: ImplantacaoNoPortal; r: Respostas; aberta: boolean; focar: boolean; onAbrir: () => void;
  proxima: string | null; onProxima: (id: string) => void; onSalvar: (faltava: boolean) => void;
}) {
  const corpo = useId();
  const linha = useRef<HTMLLIElement>(null);
  const s = situacaoDaPergunta(campo, campo.id in r.mudou);
  const faltava = faltaResponder(campo);
  const resumo = resumoDaResposta(campo);
  const { icone: Icone, cor, nome } = ICONE_DA_SITUACAO[s];
  const documento = campo.tipo === 'documento';
  // aberta pela pessoa (ou pelo Salvar da anterior): entra na tela e, com mouse, o cursor já fica na caixa (no celular, o teclado cobriria a explicação)
  useEffect(() => {
    if (!aberta || !focar) return;
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    linha.current?.scrollIntoView({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' });
    if (window.matchMedia('(pointer: fine)').matches) linha.current?.querySelector<HTMLElement>('.p-pergunta-corpo :is(textarea, select, input:not([type=file]), [role=radio])')?.focus({ preventScroll: true });
  }, [aberta, focar]);
  return (
    <li ref={linha} className="p-pergunta" data-aberta={aberta ? '' : undefined} data-situacao={s} data-item={campo.nome}>
      <button type="button" className="p-pergunta-botao" aria-expanded={aberta} aria-controls={corpo} onClick={onAbrir}>
        <Icone size={18} className={cor} aria-hidden />
        <span className="p-pergunta-texto">
          <span className="p-pergunta-nome">{campo.nome}</span>
          {!aberta && resumo.texto && <span className="p-pergunta-resumo">{resumo.texto}</span>}
        </span>
        <span className="p-pergunta-situacao">
          {!aberta && resumo.arquivos > 0 && <span className="inline-flex items-center gap-1 text-muted font-normal mr-2" title={resumo.arquivos === 1 ? '1 arquivo' : `${resumo.arquivos} arquivos`}><Paperclip size={13} aria-hidden />{resumo.arquivos}<span className="sr-only"> {resumo.arquivos === 1 ? 'arquivo' : 'arquivos'}</span></span>}
          {s === 'respondida' ? <>{dataEHora(em) || nome}</> : s !== 'falta' ? nome : aberta ? <span className="sr-only">{nome}</span> : documento ? 'Mandar arquivo' : 'Responder'}
        </span>
        <ChevronDown size={18} className="p-pergunta-seta" aria-hidden />
      </button>
      {aberta && (
        <div className="p-pergunta-corpo" id={corpo} data-campo-na-fase={campo.id}>
          {campo.dica && <p className="p-texto" id={`${corpo}-dica`}>{campo.dica}</p>}
          {!documento && <Campo campo={campo} id={`${corpo}-campo`} dica={campo.dica ? `${corpo}-dica` : undefined} valor={r.valores[campo.id] ?? null} onChange={(v) => r.mexer(campo.id, v)} />}
          {campo.arquivos.length > 0 && <ArquivosNoPortal arquivos={campo.arquivos} />}
          <NotaDaResposta campo={campo} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {!documento && (
              <button type="button" className="btn-primary" disabled={!r.quantos || r.salvando} onClick={() => onSalvar(faltava)} data-salvar={campo.id}>
                {r.salvando ? <Spinner className="!text-current" /> : r.quantos > 1 ? `Salvar as ${r.quantos} respostas` : faltava && proxima ? 'Salvar e continuar' : 'Salvar'}
              </button>
            )}
            {campo.recebeArquivo && <BotaoMandarArquivo campo={campo} r={r} principal={documento && faltava} />}
            {/* respondida (ou só com o arquivo) e nada por salvar: o caminho para a que falta */}
            {!faltava && !r.quantos && proxima && <button type="button" className="btn-ghost" onClick={() => onProxima(proxima)} data-proxima="">Próxima pergunta</button>}
          </div>
          {r.erro && <p className="text-bad text-[14.5px]" role="alert">{r.erro}</p>}
        </div>
      )}
    </li>
  );
}

/** O que aconteceu com a resposta que ele mandou: espera a equipe, ou a equipe não usou. */
function NotaDaResposta({ campo }: { campo: CampoNoPortal }) {
  const x = campo.resposta;
  if (!x) return null;
  if (x.situacao === 'descartada') {
    return (
      <p className="rounded-xl bg-signal-soft px-3.5 py-2.5 text-[14px] leading-[21px] text-ink" data-resposta="descartada">
        A equipe não usou a resposta que {x.por} mandou {quando(x.em)}. O que vale é o que está aqui. Se quiser, mande de novo ou fale com a equipe na conversa.
      </p>
    );
  }
  return (
    <div className="rounded-xl bg-accent-soft px-3.5 py-2.5 text-[14px] leading-[21px] text-ink flex flex-col gap-2" data-resposta="esperando">
      <p>{x.por} mandou {quando(x.em)}. A equipe vai conferir, e até lá dá para mudar.</p>
      {x.arquivos.length > 0 && <ArquivosNoPortal arquivos={x.arquivos} />}
    </div>
  );
}

/** O campo que ele só vê (ou o que ele preenchia, com a implantação concluída): o valor, os arquivos e quando ficou feito. */
function Informacao({ campo, i }: { campo: CampoNoPortal; i: ItemNaTela }) {
  return (
    <li className="p-informacao" data-feito={i.feito ? '' : undefined} data-item={campo.nome}>
      {i.feito ? <CheckCircle2 size={18} className="text-ok" aria-label="Feito" /> : <Circle size={18} className="text-muted" aria-label="Ainda não feito" />}
      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="p-pergunta-nome">{campo.nome}</span>
          {i.feito && i.em && <span className="p-miudo tnum">{dataEHora(i.em)}</span>}
        </p>
        {campo.tipo !== 'documento' && <ValorQueEleVe campo={campo} />}
        {campo.arquivos.length > 0 ? <ArquivosNoPortal arquivos={campo.arquivos} /> : campo.tipo === 'documento' && <p className="p-miudo">Nenhum arquivo ainda.</p>}
      </div>
    </li>
  );
}

/** O valor que ele vê; o texto comprido mostra o começo, e o resto num clique. */
function ValorQueEleVe({ campo }: { campo: CampoNoPortal }) {
  const [tudo, setTudo] = useState(false);
  const texto = textoDoValor({ tipo: campo.tipo, opcoes: campo.opcoes.map((o) => ({ ...o, ativa: true })) }, campo.valor);
  if (!texto) return <p className="p-miudo" data-valor="">Ainda não preenchido.</p>;
  const comprido = texto.length > 300 || texto.split('\n').length > 5;
  return (
    <div>
      <p className={`text-[14.5px] leading-[22px] text-ink-2 whitespace-pre-wrap break-words ${comprido && !tudo ? 'line-clamp-4' : ''}`} data-valor="">{texto}</p>
      {comprido && <button type="button" className="link text-[13.5px] font-semibold mt-1" onClick={() => setTudo(!tudo)} aria-expanded={tudo}>{tudo ? 'Mostrar menos' : 'Ver tudo'}</button>}
    </div>
  );
}

/** O Anexar arquivo da pergunta: um por vez, até 20 MB. No documento (só arquivo), é o botão principal. */
function BotaoMandarArquivo({ campo, r, principal }: { campo: CampoNoPortal; r: Respostas; principal: boolean }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [mandando, setMandando] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <input ref={entrada} type="file" className="sr-only" tabIndex={-1} aria-hidden onChange={async (e) => {
        const arquivo = e.target.files?.[0];
        e.target.value = '';
        if (!arquivo) return;
        setMandando(true);
        try { await r.mandarArquivo(campo, arquivo); } finally { setMandando(false); }
      }} />
      <button type="button" className={principal ? 'btn-primary' : 'btn-secondary'} disabled={mandando} onClick={() => entrada.current?.click()} data-anexar={campo.id}>
        {mandando ? <Spinner className="!text-current" /> : <Paperclip size={15} aria-hidden />} {mandando ? 'Mandando…' : 'Anexar arquivo'}
      </button>
      <span className="p-miudo">Até {MB_DO_ARQUIVO} MB.</span>
    </span>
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

/** A caixa que cresce com o texto: começa com quatro linhas e vai até quinze; depois, rola por dentro. */
function CaixaDeTexto({ id, valor, descrito, nome, onChange }: { id: string; valor: string; descrito?: string; nome: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const e = ref.current;
    if (!e) return;
    e.style.height = 'auto';
    e.style.height = `${Math.min(e.scrollHeight + 2, 360)}px`;
  }, [valor]);
  return <textarea ref={ref} id={id} className="input min-h-[104px]" aria-label={nome} aria-describedby={descrito} value={valor} onChange={(e) => onChange(e.target.value)} />;
}

/** A resposta de cada tipo de campo. O nome da pergunta está na linha de cima: aqui ele fica só para o leitor de tela. */
function Campo({ campo, id, dica, valor, onChange }: { campo: CampoNoPortal; id: string; dica?: string; valor: ValorNaTela; onChange: (v: ValorNaTela) => void }) {
  switch (campo.tipo) {
    case 'sim_nao':
      return (
        <div role="radiogroup" aria-label={campo.nome} aria-describedby={dica} className="flex gap-2">
          {([[true, 'Sim'], [false, 'Não']] as const).map(([v, nome]) => (
            // clicar de novo na marcada tira a resposta
            <button key={nome} type="button" role="radio" aria-checked={valor === v} onClick={() => onChange(valor === v ? null : v)}
              className={`min-h-[44px] px-5 rounded-full text-[14.5px] font-semibold ${valor === v ? 'bg-accent-soft text-accent-ink shadow-[inset_0_0_0_2px_var(--accent)]' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-2'}`}>{nome}</button>
          ))}
        </div>
      );
    case 'lista_varios': {
      const marcados = Array.isArray(valor) ? valor : [];
      return (
        <fieldset aria-describedby={dica} className="flex flex-col">
          <legend className="sr-only">{campo.nome}</legend>
          {campo.opcoes.map((o) => (
            <label key={o.id} className="inline-flex items-center gap-2.5 min-h-[40px] text-[15px] cursor-pointer">
              <input type="checkbox" className="w-[18px] h-[18px] accent-[var(--accent)]" checked={marcados.includes(o.id)}
                onChange={(e) => onChange(e.target.checked ? [...marcados, o.id] : marcados.filter((x) => x !== o.id))} />
              {o.nome}
            </label>
          ))}
        </fieldset>
      );
    }
    case 'lista':
      return (
        <select id={id} className="input sm:max-w-[360px]" aria-label={campo.nome} aria-describedby={dica} value={typeof valor === 'string' ? valor : ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">Escolha…</option>
          {campo.opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        </select>
      );
    case 'texto_longo':
      return <CaixaDeTexto id={id} nome={campo.nome} descrito={dica} valor={typeof valor === 'string' ? valor : ''} onChange={onChange} />;
    default:
      return (
        <input id={id} className={`input ${campo.tipo === 'texto' ? '' : 'sm:max-w-[260px]'}`} type={campo.tipo === 'data' ? 'date' : 'text'} inputMode={campo.tipo === 'numero' ? 'decimal' : undefined}
          aria-label={campo.nome} aria-describedby={dica} value={typeof valor === 'string' ? valor : ''} onChange={(e) => onChange(e.target.value)} />
      );
  }
}
