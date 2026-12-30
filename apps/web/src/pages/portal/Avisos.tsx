/**
 * Base dos clientes › Avisos (Patch 2.5): a faixa no alto do portal do cliente — uma instabilidade de operadora, uma
 * manutenção marcada — e, quando marcado, o mesmo aviso por e-mail e pelo WhatsApp (o pedido do Luan: "tem que ter a opção
 * de, além desses avisos, enviar notificação por e-mail e por WhatsApp também").
 *
 *  - Publicar: o título, o texto, o tom, para quem é (todos, quem tem certos produtos, só alguns clientes) e até quando.
 *    Antes de publicar a tela conta a quantos clientes, e-mails e WhatsApps o aviso vai, e mostra a mensagem como ela chega.
 *  - O envio sai uma vez, ao publicar, para os contatos ativos de cada cliente (a aba Contatos) e para os logins do portal
 *    que são um e-mail. O resultado fica na linha do aviso: quantos foram e quem não recebeu.
 *  - Corrigir muda o que aparece no portal e não manda de novo. Encerrar tira do portal na hora; a lixeira tira da lista.
 *  - Cada aviso tem uma página no portal (2.6.6), como a de um blog: é o link que vai no e-mail e no WhatsApp, e dá para copiar daqui.
 *    Quem não está logado entra e cai nela. O link pode abrir uma notícia (ou um tutorial) no lugar. O WhatsApp sai pelo número e pelo
 *    modelo escolhidos na janela (`WhatsAppDoAviso.tsx`). Da notícia publicada, "Avisar os clientes" abre a janela já com ela
 *    (`?novidade=`).
 *
 * Publica quem escreve no portal (`portal.write`); todo mundo da equipe vê.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Info, Link2, Mail, MessageCircle, Megaphone, Pencil, Plus, Power, Trash2, Wrench, X } from 'lucide-react';
import {
  AvisoDoPortalGravarSchema, emailDoAviso, NOME_PUBLICO_DO_AVISO, NOME_TOM_DO_AVISO, problemaDoAvisoPeloModelo, PUBLICOS_DO_AVISO, SEM_LIMITE, telefoneLegivel, TestarAvisoSchema, TONS_DO_AVISO,
  type AvisoDoPortalNaEquipe, type EnvioDoCanal, type PublicoDoAviso, type TomDoAviso, type WhatsAppDoAviso as EscolhaDoWhatsApp,
} from '@gestor/shared';
import { api, IS_DEMO } from '../../api/index.js';
import type { AvisoDoPortalGravarEntrada } from '../../api/types.js';
import { Campo, Carregando, Chip, Confirmar, EscolherComBusca, mensagemErro, Modal, Spinner, Vazio, useToast, type TomChip } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { data } from '../../lib/format.js';
import { contaDosDestinatarios, escolhaInicial, estadoDoEnvio, novidadesParaEscolher, paraQuemE, quandoDoAviso, resumoDoCanal, semAcessoAoPortal } from './contas.js';
import { paraAbrir, WhatsAppDoAviso } from './WhatsAppDoAviso.js';

const CHAVE = ['portal-admin', 'avisos'] as const;
export const TOM_DO_AVISO: Record<TomDoAviso, { chip: TomChip; icone: typeof Info }> = {
  info: { chip: 'accent', icone: Info }, atencao: { chip: 'signal', icone: AlertTriangle }, manutencao: { chip: 'roxo', icone: Wrench }, resolvido: { chip: 'ok', icone: CheckCircle2 },
};

export function AvisosDoPortal() {
  const { can } = useAuth();
  const pode = can('portal.write');
  const [editando, setEditando] = useState<AvisoDoPortalNaEquipe | 'novo' | null>(null);
  // "Avisar os clientes", da notícia: a janela já abre com ela
  const [sp, setSp] = useSearchParams();
  const novidade = pode ? sp.get('novidade') : null;
  const fechar = () => { setEditando(null); if (novidade) { const n = new URLSearchParams(sp); n.delete('novidade'); setSp(n, { replace: true }); } };
  const lista = useQuery({
    queryKey: CHAVE, queryFn: () => api.portalAdmin.avisos(),
    // enquanto um envio está saindo (o servidor manda em segundo plano), a lista relê sozinha
    refetchInterval: (q) => (q.state.data?.items.some((a) => estadoDoEnvio(a, new Date()) === 'enviando') ? 3000 : false),
  });
  if (lista.isLoading) return <Carregando />;
  if (lista.isError || !lista.data) return <p className="text-bad text-sm">{mensagemErro(lista.error)}</p>;
  const { items, canais } = lista.data;
  const noAr = items.filter((a) => a.situacao === 'no_ar');
  const encerrados = items.filter((a) => a.situacao !== 'no_ar');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <p className="text-[13.5px] text-ink-2 max-w-[70ch] min-w-0 flex-1 basis-[320px]">
          O aviso aparece numa faixa no alto do portal, para o cliente ver antes de chamar o suporte. Se você marcar, ele também vai por e-mail e pelo WhatsApp, uma vez, na hora de publicar, com o link que abre ele no portal.
        </p>
        {pode && <button type="button" className="btn-primary" id="aviso-novo" onClick={() => setEditando('novo')}><Plus size={15} /> Novo aviso</button>}
      </div>

      {(canais.email || canais.whatsapp) && (
        <div className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-[13px] text-ink-2 flex flex-col gap-1.5" id="avisos-canais">
          <b className="font-semibold text-ink">Para mandar por fora do portal, falta arrumar:</b>
          {canais.email && <p className="flex items-start gap-2"><Mail size={14} className="shrink-0 mt-0.5 text-muted" aria-hidden /><span>{canais.email} <Link className="link" to="/portal-do-cliente?aba=ajustes">Abrir os ajustes</Link></span></p>}
          {canais.whatsapp && <p className="flex items-start gap-2"><MessageCircle size={14} className="shrink-0 mt-0.5 text-muted" aria-hidden /><span>{canais.whatsapp} <Link className="link" to="/atendimento/ajustes?aba=avisos">Abrir</Link></span></p>}
        </div>
      )}

      {!items.length ? (
        <Vazio titulo="Nenhum aviso ainda" texto="Quando houver uma instabilidade de operadora ou uma manutenção marcada, publique aqui: o cliente vê no portal antes de chamar o suporte."
          acao={pode ? <button type="button" className="btn-primary" onClick={() => setEditando('novo')}><Megaphone size={15} /> Publicar o primeiro aviso</button> : undefined} />
      ) : (
        <>
          <Grupo titulo="No ar agora" vazio="Nenhum aviso no ar. O portal está sem faixa." avisos={noAr} pode={pode} onEditar={setEditando} />
          {encerrados.length > 0 && <Grupo titulo="Encerrados" avisos={encerrados} pode={pode} onEditar={setEditando} />}
        </>
      )}

      {(editando || novidade) && <JanelaDoAviso key={novidade ?? 'janela'} aviso={!editando || editando === 'novo' ? null : editando} novidade={novidade} canais={canais} onFechar={fechar} />}
    </div>
  );
}

function Grupo({ titulo, vazio, avisos, pode, onEditar }: { titulo: string; vazio?: string; avisos: AvisoDoPortalNaEquipe[]; pode: boolean; onEditar: (a: AvisoDoPortalNaEquipe) => void }) {
  return (
    <section>
      <h2 className="font-display font-semibold text-[15px] mb-2">{titulo} <span className="text-muted font-normal tnum">({avisos.length})</span></h2>
      {avisos.length ? (
        <ul className="card divide-y divide-line">
          {avisos.map((a) => <Linha key={a.id} a={a} pode={pode} onEditar={() => onEditar(a)} />)}
        </ul>
      ) : <p className="text-[13px] text-muted">{vazio}</p>}
    </section>
  );
}

function Linha({ a, pode, onEditar }: { a: AvisoDoPortalNaEquipe; pode: boolean; onEditar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [pedir, setPedir] = useState<'encerrar' | 'lixeira' | null>(null);
  const [falhas, setFalhas] = useState(false);
  const depois = (texto: string) => { void qc.invalidateQueries({ queryKey: CHAVE }); void qc.invalidateQueries({ queryKey: ['portal', 'avisos'] }); toast.push('ok', texto); setPedir(null); };
  const encerrar = useMutation({ mutationFn: () => api.portalAdmin.encerrarAviso(a.id), onSuccess: () => depois('Aviso encerrado: saiu do portal'), onError: (e) => { toast.push('erro', mensagemErro(e)); setPedir(null); } });
  const remover = useMutation({ mutationFn: () => api.portalAdmin.removerAviso(a.id), onSuccess: () => depois('Aviso na lixeira'), onError: (e) => { toast.push('erro', mensagemErro(e)); setPedir(null); } });
  const tom = TOM_DO_AVISO[a.tom];
  const Icone = tom.icone;
  const noAr = a.situacao === 'no_ar';
  const envio = estadoDoEnvio(a, new Date());
  const ainda = envio !== 'terminou';
  const canaisDoEnvio = [resumoDoCanal('email', a.envio?.email, ainda), resumoDoCanal('whatsapp', a.envio?.whatsapp, ainda)].filter((x): x is string => !!x);
  const copiar = async () => { try { await navigator.clipboard.writeText(paraAbrir(a.link)); toast.push('ok', 'Link do aviso copiado'); } catch { toast.push('erro', 'Não deu para copiar.'); } };
  const quemFalhou = [...(a.envio?.email?.falhas ?? []), ...(a.envio?.whatsapp?.falhas ?? [])];
  return (
    <li className={`p-3.5 sm:p-4 flex flex-col gap-1.5 ${noAr ? '' : 'opacity-80'}`} data-aviso={a.situacao}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Chip tone={tom.chip}><Icone size={12} aria-hidden /> {NOME_TOM_DO_AVISO[a.tom]}</Chip>
        <span className="text-[12.5px] text-ink-2">{paraQuemE(a)}</span>
        {pode && (
          <div className="ml-auto flex flex-wrap gap-1">
            <button type="button" className="btn-ghost btn-sm" onClick={onEditar}><Pencil size={14} /> Corrigir</button>
            {noAr && <button type="button" className="btn-ghost btn-sm" onClick={() => setPedir('encerrar')}><Power size={14} /> Encerrar</button>}
            <button type="button" className="btn-ghost btn-sm text-bad" onClick={() => setPedir('lixeira')} aria-label={`Mandar o aviso ${a.titulo} para a lixeira`}><Trash2 size={14} /></button>
          </div>
        )}
      </div>
      <h3 className="font-display font-semibold text-[15.5px]">{a.titulo}</h3>
      {a.texto && <p className="text-[13.5px] text-ink-2 whitespace-pre-wrap max-w-[80ch]">{a.texto}</p>}
      <p className="text-[12px] text-muted">{quandoDoAviso(a, (iso) => data(iso, true))}</p>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[12.5px] text-ink-2" data-link-do-aviso>
        <span className="mr-1">
          <Link2 size={13} className="text-muted inline -mt-0.5 mr-1" aria-hidden />
          {!a.artigo ? 'O link abre a página deste aviso no portal.' : a.artigo.noAr ? <>O link abre {a.artigo.tipo === 'noticia' ? 'a notícia' : 'o tutorial'} <b className="font-semibold">{a.artigo.titulo}</b> no portal.</>
            : <>{a.artigo.tipo === 'noticia' ? 'A notícia' : 'O tutorial'} <b className="font-semibold">{a.artigo.titulo}</b> saiu do ar: o link mostra só o aviso.</>}
        </span>
        <button type="button" className="btn-ghost btn-sm" onClick={copiar} title={a.link}><Copy size={13} /> Copiar o link</button>
        <a className="btn-ghost btn-sm" href={paraAbrir(a.link)} target={IS_DEMO ? undefined : '_blank'} rel="noreferrer" title="Entre com o seu e-mail e a sua senha do Gestão"><ExternalLink size={13} /> Abrir</a>
      </div>
      {envio !== 'sem_envio' && (
        <p className="text-[12.5px] flex flex-wrap items-center gap-x-2 gap-y-1" data-envio={envio}>
          {envio === 'enviando' && <span className="inline-flex items-center gap-1.5 text-ink-2"><Spinner className="!w-3.5 !h-3.5" /> Enviando{canaisDoEnvio.length ? `: ${canaisDoEnvio.join(' e ')}` : '…'}</span>}
          {envio === 'parou' && <span className="inline-flex items-center gap-1.5 text-signal"><AlertTriangle size={13} aria-hidden /> O envio parou no meio (o servidor reiniciou durante ele){canaisDoEnvio.length ? `: saíram ${canaisDoEnvio.join(' e ')}` : ''}. O aviso está no portal; por fora, mande de novo para quem faltou.</span>}
          {envio === 'terminou' && <span className="text-ink-2">Mandado por fora: {canaisDoEnvio.join(' e ') || 'nada'}{a.whatsapp ? `, pelo ${telefoneLegivel(a.whatsapp.numero)} (modelo ${a.whatsapp.modelo})` : ''}.</span>}
          {IS_DEMO && envio === 'terminou' && <span className="text-muted">(Na prévia nada sai de verdade.)</span>}
          {quemFalhou.length > 0 && <button type="button" className="link" onClick={() => setFalhas(true)}>Ver quem não recebeu</button>}
        </p>
      )}
      {pedir === 'encerrar' && <Confirmar open onClose={() => setPedir(null)} loading={encerrar.isPending} titulo="Encerrar o aviso" botao="Encerrar"
        onConfirm={() => encerrar.mutate()} texto={<>O aviso <b>{a.titulo}</b> sai do portal agora. Ele continua nesta lista, como encerrado.</>} />}
      {pedir === 'lixeira' && <Confirmar open onClose={() => setPedir(null)} loading={remover.isPending} perigoso titulo="Mandar o aviso para a lixeira" botao="Mandar para a lixeira"
        onConfirm={() => remover.mutate()} texto={<>O aviso <b>{a.titulo}</b> some do portal e desta lista. A auditoria guarda quem tirou.</>} />}
      {falhas && (
        <Modal open onClose={() => setFalhas(false)} titulo="Quem não recebeu" largura="max-w-xl">
          <FalhasDoCanal nome="E-mail" canal={a.envio?.email ?? null} />
          <FalhasDoCanal nome="WhatsApp" canal={a.envio?.whatsapp ?? null} />
        </Modal>
      )}
    </li>
  );
}

function FalhasDoCanal({ nome, canal }: { nome: string; canal: EnvioDoCanal | null }) {
  if (!canal?.falhas.length) return null;
  const aMais = canal.total - canal.enviados - canal.falhas.length;
  return (
    <div className="mb-3 last:mb-0">
      <h3 className="label">{nome}</h3>
      <ul className="text-[13px] flex flex-col gap-1">
        {canal.falhas.map((f, i) => <li key={`${f.para}-${i}`} className="flex flex-wrap gap-x-2"><span className="font-mono text-[12.5px] break-all">{f.para}</span><span className="text-muted">{f.erro}</span></li>)}
      </ul>
      {aMais > 0 && <p className="text-[12.5px] text-muted mt-1">E mais {aMais} que não {aMais === 1 ? 'foi' : 'foram'} (a lista guarda os primeiros).</p>}
    </div>
  );
}

// ---------- a janela de publicar e de corrigir ----------

type Rascunho = { titulo: string; texto: string; artigoId: string; tom: TomDoAviso; publico: PublicoDoAviso; produtos: string[]; clientes: string[]; fim: string; mandarEmail: boolean; mandarWhatsapp: boolean };
/** O instante guardado, no formato do campo de data e hora (a hora local de quem está na tela). */
const paraOCampo = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
};

const SEM_ESCOLHA: EscolhaDoWhatsApp = { numero: '', modeloId: '', variaveis: {} };

/** `novidade`: a notícia que a pessoa quer avisar (o "Avisar os clientes"): a janela abre com ela e com o título dela. */
function JanelaDoAviso({ aviso, novidade, canais, onFechar }: {
  aviso: AvisoDoPortalNaEquipe | null; novidade: string | null; canais: { email: string | null; whatsapp: string | null }; onFechar: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const novo = !aviso;
  const [f, setF] = useState<Rascunho>(() => ({
    titulo: aviso?.titulo ?? '', texto: aviso?.texto ?? '', artigoId: aviso?.artigo?.id ?? novidade ?? '', tom: aviso?.tom ?? 'info', publico: aviso?.publico ?? 'todos',
    produtos: aviso?.produtos.map((p) => p.id) ?? [], clientes: aviso?.clientes.map((c) => c.id) ?? [], fim: paraOCampo(aviso?.fim ?? null),
    mandarEmail: false, mandarWhatsapp: false,
  }));
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState<AvisoDoPortalGravarEntrada | null>(null);
  const mudar = (o: Partial<Rascunho>) => { setF((x) => ({ ...x, ...o })); setErro(''); };

  const opcoes = useQuery({ queryKey: ['portal-admin', 'opcoes'], queryFn: () => api.portalAdmin.opcoes(), staleTime: 5 * 60_000 });
  const clientes = useQuery({ queryKey: ['clientes', 'opcoes'], queryFn: () => api.clients.options(), staleTime: 5 * 60_000, enabled: f.publico === 'clientes' });
  const nomeDoCliente = (id: string) => clientes.data?.find((c) => c.id === id)?.name ?? aviso?.clientes.find((c) => c.id === id)?.nome ?? '…';

  // a conta de a quem vai (só quando o público está escolhido)
  const publicoPronto = f.publico === 'todos' || (f.publico === 'produtos' ? f.produtos.length > 0 : f.clientes.length > 0);
  const conta = useQuery({
    queryKey: ['portal-admin', 'avisos', 'destinatarios', f.publico, f.produtos, f.clientes],
    queryFn: () => api.portalAdmin.destinatariosDoAviso({ publico: f.publico, produtos: f.produtos, clientes: f.clientes }),
    enabled: publicoPronto, placeholderData: (a) => a,
  });
  const portal = useQuery({ queryKey: ['portal-admin', 'ajustes'], queryFn: () => api.portalAdmin.ajustes(), staleTime: 5 * 60_000 }).data?.titulo ?? 'Central de ajuda Ingline';

  // o que o link pode abrir: as notícias e os tutoriais publicados
  const noticias = useQuery({ queryKey: ['portal-admin', 'tutoriais', 'noticia', 'para-aviso'], queryFn: () => api.portalAdmin.tutoriais({ tipo: 'noticia', situacao: 'publicados', pageSize: SEM_LIMITE }) });
  const tutoriais = useQuery({ queryKey: ['portal-admin', 'tutoriais', 'tutorial', 'para-aviso'], queryFn: () => api.portalAdmin.tutoriais({ tipo: 'tutorial', situacao: 'publicados', pageSize: SEM_LIMITE }) });
  const novidades = useMemo(() => {
    const lista = novidadesParaEscolher(noticias.data?.items ?? [], tutoriais.data?.items ?? []);
    // a do aviso que saiu do ar depois continua na lista, para a correção não trocar sem querer
    const dele = aviso?.artigo;
    return dele && !dele.noAr ? [{ id: dele.id, nome: dele.titulo, dica: 'saiu do ar' }, ...lista] : lista;
  }, [noticias.data, tutoriais.data, aviso]);
  /** A novidade escolhida dá o título, se a pessoa ainda não escreveu um. */
  const escolherNovidade = (id: string) => mudar({ artigoId: id, ...(f.titulo.trim() ? {} : { titulo: novidades.find((n) => n.id === id)?.nome.slice(0, 120) ?? '' }) });
  const daNovidade = novidade ? novidades.find((n) => n.id === novidade)?.nome : undefined;
  useEffect(() => { if (daNovidade) escolherNovidade(novidade!); }, [daNovidade]); // eslint-disable-line react-hooks/exhaustive-deps

  // o WhatsApp: os números e os modelos vêm do LineChat quando a pessoa marca, e a janela abre com a última escolha
  const querWhatsapp = novo && f.mandarWhatsapp && !canais.whatsapp;
  const whats = useQuery({ queryKey: ['portal-admin', 'avisos', 'whatsapp'], queryFn: () => api.portalAdmin.whatsappDoAviso(), enabled: querWhatsapp, staleTime: 60_000 });
  const [escolha, setEscolha] = useState<EscolhaDoWhatsApp>(SEM_ESCOLHA);
  useEffect(() => { if (whats.data && !escolha.modeloId) setEscolha((x) => { const i = escolhaInicial(whats.data!); return !x.numero || i.numero === x.numero ? i : x; }); }, [whats.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const modelo = whats.data?.numeros.find((n) => n.numero === escolha.numero)?.modelos.find((m) => m.id === escolha.modeloId);
  const link = whats.data?.linkDeExemplo ?? 'https://…/portal/aviso/…';
  const email = useMemo(() => emailDoAviso({ titulo: f.titulo.trim() || 'O título do aviso', texto: f.texto.trim() || null, tom: f.tom }, { portal, link }), [f.titulo, f.texto, f.tom, portal, link]);
  const testar = async (para: string) => {
    const p = TestarAvisoSchema.safeParse({ titulo: f.titulo, texto: f.texto, tom: f.tom, artigoId: f.artigoId, whatsapp: escolha, para });
    if (!p.success) throw new Error(p.error.issues[0]?.message ?? 'Confira os campos');
    const problema = modelo ? problemaDoAvisoPeloModelo(modelo, escolha.variaveis, link) : null;
    if (problema) throw new Error(problema);
    return api.portalAdmin.testarAviso(p.data);
  };

  const gravar = useMutation({
    mutationFn: (d: AvisoDoPortalGravarEntrada) => (aviso ? api.portalAdmin.atualizarAviso(aviso.id, d) : api.portalAdmin.criarAviso(d)),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: CHAVE });
      void qc.invalidateQueries({ queryKey: ['portal', 'avisos'] });
      toast.push('ok', novo ? (r.mandarEmail || r.mandarWhatsapp ? 'Aviso publicado: o envio está saindo' : 'Aviso publicado no portal') : 'Aviso corrigido');
      onFechar();
    },
    onError: (e) => { setErro(mensagemErro(e)); setConfirmar(null); },
  });

  const enviar = () => {
    const p = AvisoDoPortalGravarSchema.safeParse({
      titulo: f.titulo, texto: f.texto, tom: f.tom, artigoId: f.artigoId, publico: f.publico, produtos: f.produtos, clientes: f.clientes,
      fim: f.fim ? new Date(f.fim).toISOString() : null, mandarEmail: novo && f.mandarEmail, mandarWhatsapp: novo && f.mandarWhatsapp, whatsapp: querWhatsapp ? escolha : null,
    });
    if (!p.success) { setErro(p.error.issues[0]?.message ?? 'Confira os campos'); return; }
    if (f.fim && new Date(f.fim).getTime() <= Date.now()) { setErro('O dia e a hora em que o aviso sai do ar já passaram.'); return; }
    if (querWhatsapp) {
      const problema = whats.data?.falta ?? (modelo ? problemaDoAvisoPeloModelo(modelo, escolha.variaveis, link) : 'Escolha o modelo da mensagem.');
      if (problema) { setErro(problema); return; }
    }
    // mandar para os clientes não tem volta: pede a confirmação, com a conta
    if (p.data.mandarEmail || p.data.mandarWhatsapp) setConfirmar(p.data);
    else gravar.mutate(p.data);
  };

  const porFora = f.mandarEmail || f.mandarWhatsapp;
  const semAcesso = conta.data ? semAcessoAoPortal(conta.data) : null;
  return (
    <>
    <Modal open onClose={onFechar} titulo={novo ? 'Novo aviso' : 'Corrigir o aviso'} largura="max-w-2xl"
      rodape={<>
        <button type="button" className="btn-secondary" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-primary" id="aviso-publicar" disabled={gravar.isPending} onClick={enviar}>
          {gravar.isPending ? <Spinner className="text-white" /> : novo ? (porFora ? 'Publicar e mandar' : 'Publicar no portal') : 'Salvar a correção'}
        </button>
      </>}>
      <div className="flex flex-col gap-3.5">
        <Campo label="Título" dica="É a frase da faixa. Diga o que é e quando: “Manutenção no sábado, das 22h às 23h”.">
          <input className="input" id="aviso-titulo" value={f.titulo} maxLength={120} autoFocus onChange={(e) => mudar({ titulo: e.target.value })} />
        </Campo>
        <Campo label="Texto (opcional)" dica="O que muda para o cliente e se ele precisa fazer alguma coisa.">
          <textarea className="input" id="aviso-texto" rows={3} value={f.texto} maxLength={2000} onChange={(e) => mudar({ texto: e.target.value })} />
        </Campo>
        <Campo label="O que o link abre" dica="O link vai no e-mail e no WhatsApp e abre no portal: quem não está logado entra e cai direto nele. Para um texto com imagens e vídeo, escreva uma notícia e escolha aqui.">
          <EscolherComBusca id="aviso-novidade" className="input w-full" largura="w-[420px]" valor={f.artigoId} onChange={escolherNovidade} opcoes={novidades}
            vazio="Este aviso (o título e o texto daqui)" placeholder={noticias.isLoading || tutoriais.isLoading ? 'Lendo as notícias…' : 'Escolha…'} procurar="Procurar a notícia ou o tutorial…" rotulo="O que o link abre" />
        </Campo>

        <div>
          <div className="label">Tom</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tom do aviso">
            {TONS_DO_AVISO.map((t) => {
              const Icone = TOM_DO_AVISO[t].icone;
              return (
                <button key={t} type="button" role="radio" aria-checked={f.tom === t} onClick={() => mudar({ tom: t })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] ${f.tom === t ? 'border-accent bg-accent-soft text-accent-ink font-semibold' : 'border-line-strong text-ink-2 hover:bg-surface-2'}`}>
                  <Icone size={14} aria-hidden /> {NOME_TOM_DO_AVISO[t]}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="label">Para quem</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Para quem é o aviso">
            {PUBLICOS_DO_AVISO.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={f.publico === p} onClick={() => mudar({ publico: p })} data-publico={p}
                className={`rounded-lg border px-3 py-1.5 text-[13px] ${f.publico === p ? 'border-accent bg-accent-soft text-accent-ink font-semibold' : 'border-line-strong text-ink-2 hover:bg-surface-2'}`}>
                {NOME_PUBLICO_DO_AVISO[p]}
              </button>
            ))}
          </div>
          {f.publico === 'produtos' && (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2.5" id="aviso-produtos">
              {opcoes.data?.produtos.map((p) => (
                <label key={p.id} className="inline-flex items-center gap-2 text-[13.5px] cursor-pointer">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={f.produtos.includes(p.id)}
                    onChange={(e) => mudar({ produtos: e.target.checked ? [...f.produtos, p.id] : f.produtos.filter((x) => x !== p.id) })} />
                  {p.nome}
                </label>
              )) ?? <Spinner />}
            </div>
          )}
          {f.publico === 'clientes' && (
            <div className="mt-2.5 flex flex-col gap-2" id="aviso-clientes">
              {f.clientes.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {f.clientes.map((id) => (
                    <li key={id} className="chip bg-surface-2 text-ink-2">
                      {nomeDoCliente(id)}
                      <button type="button" className="text-muted hover:text-bad -mr-0.5" onClick={() => mudar({ clientes: f.clientes.filter((x) => x !== id) })} aria-label={`Tirar ${nomeDoCliente(id)}`}><X size={13} /></button>
                    </li>
                  ))}
                </ul>
              )}
              <EscolherComBusca valor="" placeholder="Incluir um cliente…" procurar="Procurar o cliente…" rotulo="Incluir um cliente"
                opcoes={(clientes.data ?? []).filter((c) => !f.clientes.includes(c.id)).map((c) => ({ id: c.id, nome: c.name }))}
                onChange={(id) => { if (id) mudar({ clientes: [...f.clientes, id] }); }} />
            </div>
          )}
          {publicoPronto && (
            <p className="text-[12.5px] text-ink-2 mt-2" id="aviso-conta" role="status">
              {conta.data ? contaDosDestinatarios(conta.data) : conta.isError ? <span className="text-bad">{mensagemErro(conta.error)}</span> : 'Contando…'}
              {conta.data && conta.data.semContato.length > 0 && (
                <span className="block text-muted">Sem e-mail e sem WhatsApp no cadastro: {conta.data.semContato.slice(0, 8).join(', ')}{conta.data.semContato.length > 8 ? ` e mais ${conta.data.semContato.length - 8}` : ''}. Eles veem o aviso só no portal.</span>
              )}
              {semAcesso && (
                <span className={`block mt-1 ${porFora ? 'text-signal' : 'text-muted'}`} id="aviso-sem-acesso">
                  {semAcesso} Quem é de lá recebe o link, mas não consegue entrar. <Link className="link" to="/portal-do-cliente?aba=acessos" target={IS_DEMO ? undefined : '_blank'}>Criar os acessos</Link>
                </span>
              )}
            </p>
          )}
        </div>

        <Campo label="Sai do ar sozinho em (opcional)" dica="Em branco, o aviso fica até alguém encerrar.">
          <input className="input w-auto" id="aviso-fim" type="datetime-local" value={f.fim} onChange={(e) => mudar({ fim: e.target.value })} />
        </Campo>

        {novo ? (
          <fieldset className="rounded-lg border border-line p-3 flex flex-col gap-2.5 min-w-0">
            <legend className="label px-1 mb-0">Mandar também por fora do portal</legend>
            <Canal id="aviso-email" icone={<Mail size={15} aria-hidden />} nome="E-mail" marcado={f.mandarEmail} falta={canais.email} onChange={(v) => mudar({ mandarEmail: v })}
              conta={conta.data ? `${conta.data.emails} ${conta.data.emails === 1 ? 'e-mail' : 'e-mails'}` : null} />
            <Canal id="aviso-whatsapp" icone={<MessageCircle size={15} aria-hidden />} nome="WhatsApp" marcado={f.mandarWhatsapp} falta={canais.whatsapp} onChange={(v) => mudar({ mandarWhatsapp: v })}
              conta={conta.data ? `${conta.data.whatsapps} ${conta.data.whatsapps === 1 ? 'número' : 'números'}` : null} />
            {querWhatsapp && (
              <div className="rounded-lg border border-line p-3 sm:ml-6 min-w-0">
                {whats.isLoading ? <p className="text-[13px] text-muted flex items-center gap-2" role="status"><Spinner /> Lendo os números e os modelos do LineChat…</p>
                  : whats.isError || !whats.data ? <p className="text-[13px] text-bad" role="alert">{mensagemErro(whats.error)}</p>
                    : whats.data.falta ? <p className="text-[13px] text-signal" role="alert">{whats.data.falta} <button type="button" className="link" onClick={() => void whats.refetch()}>Tentar de novo</button></p>
                      : <WhatsAppDoAviso opcoes={whats.data} atualizando={whats.isFetching} onAtualizar={() => void whats.refetch()} escolha={escolha} onChange={(e) => { setEscolha(e); setErro(''); }}
                          titulo={f.titulo.trim() || 'O título do aviso'} texto={f.texto.trim() || null} onTestar={testar} />}
              </div>
            )}
            {f.mandarEmail && !canais.email && (
              <div className="rounded-lg bg-surface-2 px-3 py-2.5 sm:ml-6" id="aviso-mensagem">
                <div className="text-[12px] text-muted mb-1">O e-mail como ele chega, com o assunto <b className="text-ink-2 font-semibold">{email.assunto}</b>:</div>
                <p className="text-[13px] text-ink whitespace-pre-wrap break-words">{email.texto}</p>
              </div>
            )}
            <p className="text-[12px] text-muted">Vai uma vez, agora, para os contatos ativos de cada cliente (a aba Contatos) e para os logins do portal que são um e-mail. Corrigir o aviso depois não manda de novo.</p>
          </fieldset>
        ) : (
          <p className="text-[12.5px] text-muted rounded-lg bg-surface-2 px-3 py-2">
            A correção muda na hora o que aparece no portal e o que o link abre. {aviso?.mandarEmail || aviso?.mandarWhatsapp ? 'O e-mail e o WhatsApp que já saíram não são mandados de novo.' : 'Para mandar por e-mail ou WhatsApp, publique um aviso novo.'}
          </p>
        )}
        {erro && <p className="text-bad text-[13.5px]" role="alert">{erro}</p>}
      </div>
    </Modal>
    {/* fora da janela do aviso: uma janela não mora dentro da outra */}
    {confirmar && <Confirmar open onClose={() => setConfirmar(null)} loading={gravar.isPending} titulo="Publicar e mandar agora" botao="Publicar e mandar"
        onConfirm={() => gravar.mutate(confirmar)}
        texto={<>
          O aviso <b>{confirmar.titulo}</b> aparece no portal e é mandado agora
          {conta.data ? <> para {[confirmar.mandarEmail ? `${conta.data.emails} ${conta.data.emails === 1 ? 'e-mail' : 'e-mails'}` : null, confirmar.mandarWhatsapp ? `${conta.data.whatsapps} ${conta.data.whatsapps === 1 ? 'WhatsApp' : 'WhatsApps'}` : null].filter(Boolean).join(' e ')}</> : null}
          {confirmar.mandarWhatsapp && modelo ? <>, pelo número <b>{telefoneLegivel(escolha.numero)}</b>, com o modelo <b>{modelo.nome}</b></> : null}
          . O que for mandado não tem como desfazer.
          {semAcesso && <span className="block mt-2 text-signal">{semAcesso} Quem é de lá recebe o link, mas não consegue entrar.</span>}
        </>} />}
    </>
  );
}

function Canal({ id, icone, nome, marcado, falta, conta, onChange }: { id: string; icone: React.ReactNode; nome: string; marcado: boolean; falta: string | null; conta: string | null; onChange: (v: boolean) => void }) {
  // o canal que não está pronto não se marca (e desmarca se deixou de estar)
  useEffect(() => { if (falta && marcado) onChange(false); }, [falta, marcado]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className={`flex items-start gap-2.5 text-sm ${falta ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <input type="checkbox" id={id} className="accent-[var(--accent)] mt-1" checked={marcado && !falta} disabled={!!falta} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">{icone} {nome}{conta && !falta ? <span className="text-muted font-normal">· {conta}</span> : null}</span>
        {falta && <span className="block text-[12.5px] text-muted">{falta}</span>}
      </span>
    </label>
  );
}
