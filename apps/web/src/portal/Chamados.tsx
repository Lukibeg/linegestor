/**
 * Portal do cliente — os chamados (Patch 2.5, decisão 0069).
 *
 *  - Meus chamados: os chamados da empresa (os que ela abriu pelo portal e os que a equipe abriu pelo WhatsApp ou pelo
 *    telefone), com a situação em palavras de cliente — Recebido, Em atendimento, Aguardando você, Resolvido, Encerrado —, e
 *    não o nome da etapa do suporte. Em aberto primeiro (o que espera a resposta da pessoa no alto); os resolvidos e
 *    encerrados ficam recolhidos.
 *  - O chamado: a situação, o que a pessoa contou (só no que ela abriu pelo portal) e a conversa com a equipe. O cliente
 *    nunca vê as anotações, a descrição, a solução nem os anexos internos: o servidor nem manda.
 *  - Abrir chamado: uma frase, os detalhes, o produto, o WhatsApp para retorno e até três prints.
 */
import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, ImagePlus, MessageSquareText, MessagesSquare, X } from 'lucide-react';
import { DICA_SITUACAO_NO_PORTAL, MAX_IMAGENS_DO_CHAMADO_DO_PORTAL, PortalAbrirChamadoSchema, type ChamadoDoPortal } from '@gestor/shared';
import { api } from '../api/index.js';
import { ApiError, type EuPortal } from '../api/types.js';
import { mensagemErro, Spinner, useToast } from '../components/ui/index.js';
import { useTituloDaAba } from './comum.js';
import { useInicio } from './Inicio.js';
import { erroDaImagem, quando, separarChamados, temRespostaNova } from './logica.js';
import { BotaoAbrirChamado, Carregando, CartaoSuporte, Conversa, Erro, erroDoPortal, Pilula, Situacao, useComoAbrirChamado, Vazio, Voltar } from './pecas.js';

// ---------- o alto dos Meus chamados (a lista e o relatório) ----------

/** O título, o Abrir chamado e as abas da página: os chamados (a lista) e o relatório (08/12). */
export function CabecalhoDosChamados({ eu, aba }: { eu: EuPortal; aba: 'lista' | 'relatorio' }) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="min-w-0 mr-auto">
          <h1 className="p-titulo">Meus chamados</h1>
          <p className="p-texto mt-1">Os pedidos da sua empresa para o suporte da Ingline, e em que pé cada um está.</p>
        </div>
        <BotaoAbrirChamado eu={eu} id="portal-abrir-chamado" />
      </div>
      <nav className="mt-4 flex gap-2" aria-label="Os chamados ou o relatório" id="portal-abas-dos-chamados">
        <Pilula para="/portal/chamados" ativo={aba === 'lista'}>Chamados</Pilula>
        <Pilula para="/portal/chamados/relatorio" ativo={aba === 'relatorio'}>Relatório</Pilula>
      </nav>
    </>
  );
}

// ---------- a lista ----------

const DE_QUANTOS = 10;

export function Chamados({ eu }: { eu: EuPortal }) {
  const lista = useQuery({ queryKey: ['portal', 'chamados'], queryFn: () => api.portal.chamados(), staleTime: 15_000, refetchInterval: 60_000 });
  const [verEncerrados, setVerEncerrados] = useState(false);
  // os encerrados aparecem de dez em dez (um cliente antigo tem dezenas)
  const [quantos, setQuantos] = useState(DE_QUANTOS);
  useTituloDaAba('Meus chamados', eu.portal.titulo);
  const como = useComoAbrirChamado(eu);
  const { abertos, encerrados } = separarChamados(lista.data?.items ?? []);
  return (
    <>
      <CabecalhoDosChamados eu={eu} aba="lista" />
      {lista.isLoading ? <Carregando /> : lista.isError ? <Erro e={lista.error} onTentar={() => void lista.refetch()} /> : !lista.data?.items.length ? (
        <div className="mt-6"><Vazio icone={<MessagesSquare size={20} />} titulo="Nenhum chamado ainda"
          texto={como === 'portal' ? 'Quando precisar do suporte, abra um chamado: você acompanha a resposta por aqui, sem depender de mensagem.'
            : como === 'whatsapp' ? 'Quando precisar do suporte, abra um chamado pelo WhatsApp: a equipe registra, e você acompanha cada passo por aqui.'
              : 'Quando a equipe abrir um chamado para a sua empresa, ele aparece aqui.'}
          acao={como ? <BotaoAbrirChamado eu={eu} /> : undefined} /></div>
      ) : (
        <>
          <section className="mt-6" aria-labelledby="chamados-abertos">
            <h2 className="p-h3 mb-2" id="chamados-abertos">Em aberto <span className="text-muted font-semibold tnum">{abertos.length}</span></h2>
            {abertos.length
              ? <ul className="p-superficie p-lista" id="portal-chamados-abertos">{abertos.map((c) => <LinhaDoChamado key={c.codigo} c={c} />)}</ul>
              : <p className="p-texto p-superficie px-4 py-5">Nenhum chamado em aberto. Tudo o que foi pedido já foi resolvido.</p>}
          </section>
          {encerrados.length > 0 && (
            <section className="mt-6" aria-labelledby="chamados-encerrados">
              <button type="button" className="flex items-center gap-2 min-h-[44px] p-h3" id="chamados-encerrados" aria-expanded={verEncerrados} aria-controls="portal-chamados-encerrados" onClick={() => setVerEncerrados((v) => !v)}>
                {verEncerrados ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
                Resolvidos e encerrados <span className="text-muted font-semibold tnum">{encerrados.length}</span>
              </button>
              {verEncerrados && (
                <>
                  <ul className="p-superficie p-lista mt-1" id="portal-chamados-encerrados">{encerrados.slice(0, quantos).map((c) => <LinhaDoChamado key={c.codigo} c={c} />)}</ul>
                  {encerrados.length > quantos && (
                    <button type="button" className="btn-secondary mt-3" id="portal-chamados-mais" onClick={() => setQuantos((n) => n + DE_QUANTOS)}>
                      Mostrar mais {Math.min(DE_QUANTOS, encerrados.length - quantos)} <span className="font-normal text-muted">de {encerrados.length - quantos}</span>
                    </button>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
      <CartaoSuporte titulo="É urgente?" texto="Para o que não pode esperar, chame o suporte direto." mensagem={`Olá! Sou ${eu.nome}, da ${eu.cliente.nome}. Preciso de ajuda com urgência.`} />
    </>
  );
}

function LinhaDoChamado({ c }: { c: ChamadoDoPortal }) {
  const novidade = temRespostaNova(c);
  return (
    <li className="p-linha" data-situacao={c.situacao}>
      <span className="min-w-0 flex-1">
        <Link to={`/portal/chamados/${c.codigo}`} className="p-linha-link block font-semibold text-[15.5px] leading-snug text-ink">{c.titulo}</Link>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5">
          <Situacao s={c.situacao} />
          {novidade && <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent"><MessageSquareText size={13} aria-hidden /> A equipe respondeu</span>}
          <span className="p-miudo"><span className="font-mono text-[12px]">{c.codigo}</span>, {c.encerradoEm ? `encerrado ${quando(c.encerradoEm)}` : `atualizado ${quando(c.atualizadoEm)}`}</span>
        </span>
      </span>
      <ChevronRight size={18} className="text-muted shrink-0" aria-hidden />
    </li>
  );
}

// ---------- o chamado ----------

export function Chamado({ eu }: { eu: EuPortal }) {
  const { codigo = '' } = useParams();
  const qc = useQueryClient();
  const chave = ['portal', 'chamado', codigo.toUpperCase()];
  // enquanto a página está aberta, a resposta da equipe aparece sozinha
  const q = useQuery({ queryKey: chave, queryFn: () => api.portal.chamado(codigo), retry: false, refetchInterval: 30_000 });
  const c = q.data;
  useTituloDaAba(c ? `${c.codigo}: ${c.titulo}` : 'Chamado', eu.portal.titulo);
  const depois = () => Promise.all([qc.invalidateQueries({ queryKey: chave }), qc.invalidateQueries({ queryKey: ['portal', 'chamados'] }), qc.invalidateQueries({ queryKey: ['portal', 'resumo'] })]);
  if (q.isLoading) return <Carregando />;
  if (q.isError || !c) {
    const naoTem = q.error instanceof ApiError && q.error.status === 404;
    return (
      <>
        <Voltar para="/portal/chamados" texto="Meus chamados" />
        {naoTem ? <Vazio icone={<MessagesSquare size={20} />} titulo="Este chamado não está disponível" texto="Ele não existe, ou não é da sua empresa."
          acao={<Link to="/portal/chamados" className="btn-primary">Ver os meus chamados</Link>} /> : <Erro e={q.error} onTentar={() => void q.refetch()} />}
      </>
    );
  }
  const encerrado = c.situacao === 'fechado';
  return (
    <article className="max-w-[760px]">
      <Voltar para="/portal/chamados" texto="Meus chamados" />
      <h1 className="p-titulo">{c.titulo}</h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3">
        <Situacao s={c.situacao} />
        <span className="p-texto" id="portal-chamado-dica">{DICA_SITUACAO_NO_PORTAL[c.situacao]}</span>
      </div>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[14px]">
        <dt className="text-muted">Código</dt><dd className="font-mono text-[13px]">{c.codigo}</dd>
        <dt className="text-muted">Aberto</dt><dd>{quando(c.abertoEm)}{c.abertoPeloPortal ? ` por ${c.abertoPor ?? 'alguém da sua empresa'}, pelo portal` : ' pela equipe da Ingline'}</dd>
        {c.produtos.length > 0 && <><dt className="text-muted">{c.produtos.length === 1 ? 'Produto' : 'Produtos'}</dt><dd>{c.produtos.map((p) => p.nome).join(', ')}</dd></>}
        {c.encerradoEm && <><dt className="text-muted">{encerrado ? 'Encerrado' : 'Resolvido'}</dt><dd>{quando(c.encerradoEm)}</dd></>}
      </dl>

      {c.relato && (
        <section className="mt-6" aria-labelledby="chamado-relato">
          <h2 className="p-h3 mb-2" id="chamado-relato">O que você contou</h2>
          <div className="p-superficie p-4 sm:p-5">
            <p className="text-[15px] leading-[23px] text-ink whitespace-pre-wrap break-words">{c.relato}</p>
            {c.imagens > 0 && <p className="p-miudo mt-2">{c.imagens === 1 ? '1 imagem foi' : `${c.imagens} imagens foram`} junto e a equipe já {c.imagens === 1 ? 'a' : 'as'} recebeu.</p>}
          </div>
        </section>
      )}

      <section className="mt-6" aria-labelledby="chamado-conversa">
        <h2 className="p-h3 mb-2" id="chamado-conversa">Conversa com a equipe</h2>
        <div className="p-superficie p-4 sm:p-5" id="portal-conversa">
          <Conversa mensagens={c.comentarios} podeEscrever={c.podeComentar}
            vazia={c.podeComentar ? 'Ninguém escreveu ainda. Se tiver mais alguma informação, mande por aqui: a equipe recebe na hora.' : 'Este chamado não teve mensagens pelo portal.'}
            rotulo={c.situacao === 'aguardando_voce' ? 'A equipe espera a sua resposta' : c.situacao === 'resolvido' ? 'Ainda não está certo? Conte para a equipe' : 'Escrever para a equipe'}
            fechada="Chamado encerrado. Para falar deste assunto de novo, abra um chamado novo."
            onEnviar={async (texto) => { await api.portal.comentar(c.codigo, texto); await depois(); }} />
        </div>
      </section>
      {encerrado && <div className="mt-4 empty:hidden"><BotaoAbrirChamado eu={eu} texto="Abrir um chamado novo" className="btn-secondary" assunto={{ sobre: `sobre o mesmo assunto do ${c.codigo}, que já foi encerrado` }} /></div>}
    </article>
  );
}

// ---------- abrir um chamado ----------

type Imagem = { fileName: string; conteudo: string };
const lerArquivo = (f: File) => new Promise<string>((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result));
  leitor.onerror = () => falha(new Error(`Não deu para ler ${f.name}.`));
  leitor.readAsDataURL(f);
});

export function Abrir({ eu }: { eu: EuPortal }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const inicio = useInicio();
  // quem chega do "Isso resolveu? Não" de um tutorial (ou de uma busca sem resultado) já traz o assunto
  const veio = (useLocation().state ?? {}) as { titulo?: string; produtoId?: string | null };
  const [titulo, setTitulo] = useState(veio.titulo?.slice(0, 140) ?? '');
  const [relato, setRelato] = useState('');
  const [produtoId, setProdutoId] = useState(veio.produtoId ?? '');
  const [telefone, setTelefone] = useState('');
  const [imagens, setImagens] = useState<Imagem[]>([]);
  const [erro, setErro] = useState('');
  const arquivo = useRef<HTMLInputElement>(null);
  useTituloDaAba('Abrir chamado', eu.portal.titulo);

  const abrir = useMutation({
    mutationFn: (d: Parameters<typeof api.portal.abrirChamado>[0]) => api.portal.abrirChamado(d),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['portal', 'chamados'] });
      void qc.invalidateQueries({ queryKey: ['portal', 'resumo'] });
      toast.push('ok', `Chamado ${r.codigo} aberto. A equipe já recebeu.`);
      navigate(`/portal/chamados/${r.codigo}`, { replace: true });
    },
    onError: (e) => setErro(erroDoPortal(e)),
  });

  const anexar = async (lista: FileList | null) => {
    setErro('');
    const novas: Imagem[] = [];
    for (const f of Array.from(lista ?? [])) {
      const problema = erroDaImagem(f, imagens.length + novas.length);
      if (problema) { setErro(problema); break; }
      try { novas.push({ fileName: f.name, conteudo: await lerArquivo(f) }); } catch (x) { setErro(mensagemErro(x)); break; }
    }
    if (novas.length) setImagens((v) => [...v, ...novas]);
    if (arquivo.current) arquivo.current.value = '';
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    const p = PortalAbrirChamadoSchema.safeParse({ titulo, relato, produtoId: produtoId || null, telefone: telefone || null, imagens });
    if (!p.success) { setErro(p.error.issues[0]?.message ?? 'Confira o que você escreveu'); return; }
    abrir.mutate({ titulo, relato, produtoId: produtoId || null, telefone: telefone || null, imagens });
  };

  const produtos = inicio.data?.produtos ?? [];
  const cabeMais = imagens.length < MAX_IMAGENS_DO_CHAMADO_DO_PORTAL;
  return (
    <div className="max-w-[680px]">
      <Voltar para="/portal/chamados" texto="Meus chamados" />
      <h1 className="p-titulo">Abrir chamado</h1>
      <p className="p-texto mt-1">Conte o que está acontecendo. A equipe recebe na hora e responde por aqui: você acompanha em Meus chamados.</p>
      <form onSubmit={enviar} className="mt-5 p-superficie p-4 sm:p-6 flex flex-col gap-5" id="portal-form-chamado" noValidate>
        <div>
          <label className="label" htmlFor="chamado-titulo">Em uma frase, o que está acontecendo?</label>
          <input id="chamado-titulo" className="input" value={titulo} maxLength={140} placeholder="Ex.: O ramal 204 não recebe ligações" autoFocus={!veio.titulo}
            onChange={(e) => { setTitulo(e.target.value); setErro(''); }} />
        </div>
        <div>
          <label className="label" htmlFor="chamado-relato">Os detalhes</label>
          <textarea id="chamado-relato" className="input min-h-[150px]" value={relato} maxLength={5000} autoFocus={!!veio.titulo}
            placeholder="O que acontece, desde quando, em qual ramal ou número. Se aparece alguma mensagem na tela, escreva aqui."
            onChange={(e) => { setRelato(e.target.value); setErro(''); }} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {produtos.length > 0 && (
            <div>
              <label className="label" htmlFor="chamado-produto">É sobre qual produto?</label>
              <select id="chamado-produto" className="input" value={produtoId} onChange={(e) => setProdutoId(e.target.value)}>
                <option value="">Não sei, ou outro assunto</option>
                {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor="chamado-telefone">WhatsApp para retorno <span className="font-normal text-muted">(opcional)</span></label>
            <input id="chamado-telefone" className="input" inputMode="tel" autoComplete="tel" placeholder="(71) 99999-0000" value={telefone} maxLength={30}
              onChange={(e) => { setTelefone(e.target.value); setErro(''); }} />
          </div>
        </div>
        <div>
          <span className="label">Prints <span className="font-normal text-muted">(opcional, até {MAX_IMAGENS_DO_CHAMADO_DO_PORTAL} imagens)</span></span>
          {imagens.length > 0 && (
            <ul className="flex flex-wrap gap-3 mb-3" aria-label="Imagens que vão junto">
              {imagens.map((im, i) => (
                <li key={`${im.fileName}-${i}`} className="relative">
                  <img src={im.conteudo} alt={im.fileName} className="w-[92px] h-[92px] object-cover rounded-xl border border-line bg-white" />
                  <button type="button" className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-surface text-ink grid place-items-center" style={{ boxShadow: 'var(--sombra-forte)' }}
                    onClick={() => setImagens((v) => v.filter((_, n) => n !== i))} aria-label={`Tirar a imagem ${im.fileName}`} title="Tirar"><X size={15} /></button>
                </li>
              ))}
            </ul>
          )}
          <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden id="chamado-imagens" onChange={(e) => void anexar(e.target.files)} />
          {cabeMais && <button type="button" className="btn-secondary" onClick={() => arquivo.current?.click()}><ImagePlus size={16} aria-hidden /> Anexar um print</button>}
        </div>
        {erro && <p className="text-bad text-[14.5px]" role="alert" id="chamado-erro">{erro}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={abrir.isPending} id="chamado-enviar">{abrir.isPending ? <Spinner className="!text-current" /> : 'Abrir o chamado'}</button>
          <Link to="/portal/chamados" className="btn-ghost">Cancelar</Link>
        </div>
      </form>
    </div>
  );
}
