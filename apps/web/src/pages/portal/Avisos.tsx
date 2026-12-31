/**
 * Base dos clientes › Avisos (Patch 2.5): a faixa no alto do portal do cliente — uma instabilidade de operadora, uma
 * manutenção marcada — e, quando marcado, o mesmo aviso por e-mail e pelo WhatsApp (o pedido do Luan: "tem que ter a opção
 * de, além desses avisos, enviar notificação por e-mail e por WhatsApp também").
 *
 *  - Publicar: o título, o texto, o tom, para quem é (todos, quem tem certos produtos, só alguns clientes), se é só para os supervisores
 *    deles (2.6.6, decisão 0084) e até quando. Antes de publicar a tela conta quantas pessoas recebem, e mostra a mensagem como ela chega.
 *  - O envio sai uma vez, ao publicar, para quem tem acesso ao portal (2.6.6; o Luan: "eu quero que vá apenas para quem tem o acesso ao
 *    portal por enquanto"), no WhatsApp e no e-mail da pessoa. O resultado fica na linha do aviso: quantos foram e quem não recebeu.
 *  - Corrigir muda o que aparece no portal e não manda de novo. Encerrar tira do portal na hora; a lixeira tira da lista.
 *  - Quem viu (2.6.6, decisão 0082): cada aviso diz quantas pessoas com acesso ao portal já viram e abre a lista (`QuemViu.tsx`). No que
 *    está no ar, "Mandar para quem ainda não viu" manda o mesmo link outra vez, só para elas (`MandarAviso.tsx`, `?mandar=`).
 *  - Cada aviso tem uma página no portal (2.6.6), como a de um blog: é o link que vai no e-mail e no WhatsApp, e dá para copiar daqui.
 *    Quem não está logado entra e cai nela. O link pode abrir uma notícia (ou um tutorial) no lugar. O WhatsApp sai pelo número e pelo
 *    modelo escolhidos na janela (`EnvioDoAviso.tsx`). Da notícia publicada, "Avisar os clientes" abre a janela já com ela
 *    (`?novidade=`), e o "Quem viu" dela também, para mandar só a quem ainda não a abriu (`&so=nao-viram`).
 *
 * Publica quem escreve no portal (`portal.write`); todo mundo da equipe vê.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Eye, Info, Link2, Mail, MessageCircle, Megaphone, Pencil, Plus, Power, Send, Trash2, Wrench, X } from 'lucide-react';
import {
  AvisoDoPortalGravarSchema, NOME_PUBLICO_DO_AVISO, NOME_TOM_DO_AVISO, PUBLICOS_DO_AVISO, SEM_LIMITE, TONS_DO_AVISO,
  type AvisoDoPortalNaEquipe, type EnvioDoCanal, type PublicoDoAviso, type TomDoAviso,
} from '@gestor/shared';
import { api, IS_DEMO } from '../../api/index.js';
import type { AvisoDoPortalGravarEntrada } from '../../api/types.js';
import { Campo, Carregando, Chip, Confirmar, EscolherComBusca, mensagemErro, Modal, Spinner, Vazio, useToast, type TomChip } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { data } from '../../lib/format.js';
import {
  clientesDeFora, contaDosDestinatarios, envioDeAntes, envioPorExtenso, estadoDoEnvio, mensagensQueSaem, novidadesParaEscolher, paraQuemE, quandoDoAviso, quantosJaViram, quemNaoRecebe, resumoDoCanal, SEM_WHATSAPP,
} from './contas.js';
import { CamposDoEnvio, ParaQuemMandar, PeloWhatsApp, useEnvioDoAviso, type Canais } from './EnvioDoAviso.js';
import { JanelaDeMandar } from './MandarAviso.js';
import { JanelaQuemViu } from './QuemViu.js';
import { EscolherUm, QuemVe, SoSupervisores } from './Supervisores.js';
import { paraAbrir } from './WhatsAppDoAviso.js';

const CHAVE = ['portal-admin', 'avisos'] as const;
export const TOM_DO_AVISO: Record<TomDoAviso, { chip: TomChip; icone: typeof Info }> = {
  info: { chip: 'accent', icone: Info }, atencao: { chip: 'signal', icone: AlertTriangle }, manutencao: { chip: 'roxo', icone: Wrench }, resolvido: { chip: 'ok', icone: CheckCircle2 },
};

export function AvisosDoPortal() {
  const { can } = useAuth();
  const pode = can('portal.write');
  const [editando, setEditando] = useState<AvisoDoPortalNaEquipe | 'novo' | null>(null);
  // o que vem no endereço: "Avisar os clientes", da notícia (a janela já abre com ela), e "Mandar para quem ainda não viu"
  const [sp, setSp] = useSearchParams();
  const novidade = pode ? sp.get('novidade') : null;
  const DO_ENDERECO = ['novidade', 'so', 'mandar'];
  const fechar = () => {
    setEditando(null);
    if (!DO_ENDERECO.some((k) => sp.has(k))) return;
    const n = new URLSearchParams(sp);
    DO_ENDERECO.forEach((k) => n.delete(k));
    setSp(n, { replace: true });
  };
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
  const mandando = pode ? noAr.find((a) => a.id === sp.get('mandar')) : undefined;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <p className="text-[13.5px] text-ink-2 max-w-[70ch] min-w-0 flex-1 basis-[320px]">
          O aviso aparece numa faixa no alto do portal e, se você marcar, também vai por e-mail e pelo WhatsApp para quem tem acesso ao portal, com o link dele. Depois dá para ver quem viu e mandar de novo só para quem falta.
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

      {(editando || novidade) && <JanelaDoAviso key={novidade ?? 'janela'} aviso={!editando || editando === 'novo' ? null : editando} novidade={novidade} soQuemNaoViu={!!novidade && sp.get('so') === 'nao-viram'} canais={canais} onFechar={fechar} />}
      {mandando && <JanelaDeMandar key={mandando.id} aviso={mandando} canais={canais} onFechar={fechar} />}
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
  const [quemViu, setQuemViu] = useState(false);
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
  const dataHora = (iso: string) => data(iso, true);
  return (
    <li className="p-3.5 sm:p-4" data-aviso={a.situacao}>
      {/* o encerrado fica mais claro; as janelas dele ficam fora, senão clareavam junto */}
      <div className={`flex flex-col gap-1.5 ${noAr ? '' : 'opacity-80'}`}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Chip tone={tom.chip}><Icone size={12} aria-hidden /> {NOME_TOM_DO_AVISO[a.tom]}</Chip>
          <span className="text-[12.5px] text-ink-2">{paraQuemE(a)}</span>
          {a.soSupervisores && <SoSupervisores />}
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
        <p className="text-[12px] text-muted">{quandoDoAviso(a, dataHora)}</p>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[12.5px] text-ink-2" data-link-do-aviso>
          <span className="mr-1">
            <Link2 size={13} className="text-muted inline -mt-0.5 mr-1" aria-hidden />
            {!a.artigo ? 'O link abre a página deste aviso no portal.' : a.artigo.noAr ? <>O link abre {a.artigo.tipo === 'noticia' ? 'a notícia' : 'o tutorial'} <b className="font-semibold">{a.artigo.titulo}</b> no portal.</>
              : <>{a.artigo.tipo === 'noticia' ? 'A notícia' : 'O tutorial'} <b className="font-semibold">{a.artigo.titulo}</b> saiu do ar: o link mostra só o aviso.</>}
            {a.artigo?.noAr && a.artigo.soSupervisores && !a.soSupervisores && ' Ela é só para supervisores: para os outros, o link mostra só o aviso.'}
          </span>
          <button type="button" className="btn-ghost btn-sm" onClick={copiar} title={a.link}><Copy size={13} /> Copiar o link</button>
          <a className="btn-ghost btn-sm" href={paraAbrir(a.link)} target={IS_DEMO ? undefined : '_blank'} rel="noreferrer" title="Entre com o seu e-mail e a sua senha do Gestão"><ExternalLink size={13} /> Abrir</a>
        </div>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[12.5px] text-ink-2" data-quem-viu>
          <span className="mr-1"><Eye size={13} className="text-muted inline -mt-0.5 mr-1" aria-hidden />{quantosJaViram(a.viram, a.soSupervisores)}.</span>
          {a.viram.de > 0 && <button type="button" className="btn-ghost btn-sm" onClick={() => setQuemViu(true)}>Ver quem viu</button>}
          {a.viram.de > 0 && pode && noAr && envio !== 'enviando' && <Link className="btn-ghost btn-sm" to={`/portal-do-cliente?aba=avisos&mandar=${encodeURIComponent(a.id)}`}><Send size={13} /> Mandar para quem ainda não viu</Link>}
        </div>
        {envio !== 'sem_envio' && (
          <p className="text-[12.5px] flex flex-wrap items-center gap-x-2 gap-y-1" data-envio={envio}>
            {envio === 'enviando' && <span className="inline-flex items-center gap-1.5 text-ink-2"><Spinner className="!w-3.5 !h-3.5" /> Enviando{canaisDoEnvio.length ? `: ${canaisDoEnvio.join(' e ')}` : '…'}</span>}
            {envio === 'parou' && <span className="inline-flex items-center gap-1.5 text-signal"><AlertTriangle size={13} aria-hidden /> O envio parou no meio (o servidor reiniciou durante ele){canaisDoEnvio.length ? `: saíram ${canaisDoEnvio.join(' e ')}` : ''}. O aviso está no portal, e dá para mandar outra vez em “Mandar para quem ainda não viu”.</span>}
            {envio === 'terminou' && a.envio && <span className="text-ink-2">{envioPorExtenso({ envio: a.envio, whatsapp: a.whatsapp }, dataHora)}</span>}
            {IS_DEMO && envio === 'terminou' && <span className="text-muted">(Na prévia nada sai de verdade.)</span>}
            {quemFalhou.length > 0 && <button type="button" className="link" onClick={() => setFalhas(true)}>Ver quem não recebeu</button>}
          </p>
        )}
        {a.enviosAnteriores.length > 0 && (
          <details className="text-[12.5px] text-muted" data-envios-de-antes>
            <summary className="cursor-pointer w-fit">{a.enviosAnteriores.length === 1 ? 'O envio de antes' : `Os ${a.enviosAnteriores.length} envios de antes`}</summary>
            <ul className="mt-1 flex flex-col gap-0.5">{a.enviosAnteriores.map((e) => <li key={e.comecouEm}>{envioDeAntes(e, dataHora)}.</li>)}</ul>
          </details>
        )}
      </div>
      {quemViu && <JanelaQuemViu o={{ tipo: 'aviso', id: a.id, levaA: a.artigo?.noAr ? a.artigo.tipo : null }} onFechar={() => setQuemViu(false)} />}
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

type Rascunho = { titulo: string; texto: string; artigoId: string; tom: TomDoAviso; publico: PublicoDoAviso; produtos: string[]; clientes: string[]; soSupervisores: boolean; fim: string };
/** O instante guardado, no formato do campo de data e hora (a hora local de quem está na tela). */
const paraOCampo = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
};

/**
 * `novidade`: a notícia que a pessoa quer avisar (o "Avisar os clientes"): a janela abre com ela e com o título dela. `soQuemNaoViu`: veio
 * do "Quem viu" da notícia, para mandar só a quem ainda não a abriu.
 */
function JanelaDoAviso({ aviso, novidade, soQuemNaoViu, canais, onFechar }: {
  aviso: AvisoDoPortalNaEquipe | null; novidade: string | null; soQuemNaoViu: boolean; canais: Canais; onFechar: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const novo = !aviso;
  const [f, setF] = useState<Rascunho>(() => ({
    titulo: aviso?.titulo ?? '', texto: aviso?.texto ?? '', artigoId: aviso?.artigo?.id ?? novidade ?? '', tom: aviso?.tom ?? 'info', publico: aviso?.publico ?? 'todos',
    produtos: aviso?.produtos.map((p) => p.id) ?? [], clientes: aviso?.clientes.map((c) => c.id) ?? [], soSupervisores: aviso?.soSupervisores ?? false, fim: paraOCampo(aviso?.fim ?? null),
  }));
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState<AvisoDoPortalGravarEntrada | null>(null);
  const mudar = (o: Partial<Rascunho>) => { setF((x) => ({ ...x, ...o })); setErro(''); };

  const opcoes = useQuery({ queryKey: ['portal-admin', 'opcoes'], queryFn: () => api.portalAdmin.opcoes(), staleTime: 5 * 60_000 });
  const clientes = useQuery({ queryKey: ['clientes', 'opcoes'], queryFn: () => api.clients.options(), staleTime: 5 * 60_000, enabled: f.publico === 'clientes' });
  const nomeDoCliente = (id: string) => clientes.data?.find((c) => c.id === id)?.name ?? aviso?.clientes.find((c) => c.id === id)?.nome ?? '…';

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

  // só para os supervisores: a pessoa escolhe; com uma notícia que é só para eles, não tem escolha (menos na correção do aviso que já era de
  // todo mundo quando ela virou só deles)
  const aMesma = !!f.artigoId && aviso?.artigo?.id === f.artigoId;
  const noticiaSoDeles = !!(aMesma ? aviso.artigo : noticias.data?.items.find((n) => n.id === f.artigoId))?.soSupervisores;
  const semEscolha = noticiaSoDeles && !(aMesma && !aviso.soSupervisores);
  const soSupervisores = f.soSupervisores || semEscolha;

  // a conta de a quem vai (só quando o público está escolhido)
  const publicoPronto = f.publico === 'todos' || (f.publico === 'produtos' ? f.produtos.length > 0 : f.clientes.length > 0);
  const conta = useQuery({
    queryKey: ['portal-admin', 'avisos', 'destinatarios', f.publico, f.produtos, f.clientes, soSupervisores, f.artigoId],
    queryFn: async () => ({ ...(await api.portalAdmin.destinatariosDoAviso({ publico: f.publico, produtos: f.produtos, clientes: f.clientes, soSupervisores, artigoId: f.artigoId })), soSupervisores }),
    enabled: publicoPronto, placeholderData: (a) => a,
  });

  // por fora do portal: por onde e, com uma novidade que alguém já abriu, para todos ou só para quem ainda não a abriu. Vindo do "Quem viu"
  // dela, a escolha já vem feita, mesmo sem ninguém ter aberto
  const envio = useEnvioDoAviso(canais, { whatsapp: novo && soQuemNaoViu });
  const [so, setSo] = useState(soQuemNaoViu);
  const escolheQuem = novo && !!f.artigoId && (soQuemNaoViu || !!conta.data?.jaViram);
  const soQuemFalta = so && escolheQuem;
  const contaDoEnvio = conta.data ? (soQuemFalta && conta.data.naoViram) || conta.data : null;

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
      titulo: f.titulo, texto: f.texto, tom: f.tom, artigoId: f.artigoId, publico: f.publico, produtos: f.produtos, clientes: f.clientes, soSupervisores,
      fim: f.fim ? new Date(f.fim).toISOString() : null, ...(novo ? { ...envio.dados, soQuemNaoViu: soQuemFalta } : {}),
    });
    if (!p.success) { setErro(p.error.issues[0]?.message ?? 'Confira os campos'); return; }
    if (f.fim && new Date(f.fim).getTime() <= Date.now()) { setErro('O dia e a hora em que o aviso sai do ar já passaram.'); return; }
    if (novo && envio.problema) { setErro(envio.problema); return; }
    // mandar para os clientes não tem volta: pede a confirmação, com a conta
    if (p.data.mandarEmail || p.data.mandarWhatsapp) setConfirmar(p.data);
    else gravar.mutate(p.data);
  };

  const porFora = novo && (envio.email || envio.whatsapp);
  const deFora = conta.data && clientesDeFora(conta.data, conta.data.soSupervisores);
  const naoRecebe = conta.data && porFora && !soQuemFalta ? quemNaoRecebe(conta.data.pessoas, envio.dados) : null;
  const acessos = (nome: string, para = '/portal-do-cliente?aba=acessos') => <Link className="link" to={para} target={IS_DEMO ? undefined : '_blank'}>{nome}</Link>;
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
          <EscolherUm id="aviso-publico" rotulo="Para quem é o aviso" opcoes={PUBLICOS_DO_AVISO.map((p) => [p, NOME_PUBLICO_DO_AVISO[p]] as const)} valor={f.publico} onChange={(publico) => mudar({ publico })} />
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
        </div>

        <div>
          <div className="label">Quem vê e recebe</div>
          <QuemVe id="aviso-quem-ve" so={soSupervisores} onChange={(v) => mudar({ soSupervisores: v })} travado={semEscolha} />
          {soSupervisores && f.artigoId && (
            <p className="text-[12.5px] text-muted mt-2">{noticiaSoDeles ? 'A notícia escolhida é só para supervisores: o aviso também.' : 'O aviso é só deles. O que o link abre continua aparecendo no portal para todo mundo.'}</p>
          )}
          {publicoPronto && (
            <p className="text-[12.5px] text-ink-2 mt-2" id="aviso-conta" role="status">
              {conta.data ? contaDosDestinatarios(conta.data, conta.data.soSupervisores) : conta.isError ? <span className="text-bad">{mensagemErro(conta.error)}</span> : 'Contando…'}
              {deFora && <span className="block mt-1 text-muted" id="aviso-de-fora">{deFora} {acessos(soSupervisores ? 'Marcar nos acessos' : 'Criar os acessos')}</span>}
              {conta.data && conta.data.clientes > 0 && !conta.data.pessoas.length && <> {acessos(soSupervisores ? 'Marcar nos acessos' : 'Criar os acessos')}</>}
              {naoRecebe && <span className="block mt-1 text-signal" id="aviso-nao-recebe">{naoRecebe} {acessos('Completar nos acessos', SEM_WHATSAPP)}</span>}
            </p>
          )}
        </div>

        <Campo label="Sai do ar sozinho em (opcional)" dica="Em branco, o aviso fica até alguém encerrar.">
          <input className="input w-auto" id="aviso-fim" type="datetime-local" value={f.fim} onChange={(e) => mudar({ fim: e.target.value })} />
        </Campo>

        {novo ? (
          <fieldset className="rounded-lg border border-line p-3 flex flex-col gap-2.5 min-w-0">
            <legend className="label px-1 mb-0">Mandar também por fora do portal</legend>
            {escolheQuem && (
              <div>
                <ParaQuemMandar so={so} onChange={(v) => { setSo(v); setErro(''); }} />
                <p className="text-[12.5px] text-muted mt-1.5">{so ? 'Só quem ainda não abriu' : 'Todos, também quem já abriu'} {tutoriais.data?.items.some((t) => t.id === f.artigoId) ? 'este tutorial' : 'esta notícia'}. No portal, o aviso aparece para {soSupervisores ? 'todos os supervisores' : 'todo mundo'}.</p>
              </div>
            )}
            <CamposDoEnvio envio={envio} canais={canais} mensagem={{ titulo: f.titulo, texto: f.texto, tom: f.tom, artigoId: f.artigoId || null }} conta={contaDoEnvio} aoMudar={() => setErro('')} />
            <p className="text-[12px] text-muted">Vai agora, no WhatsApp e no e-mail de cada {soSupervisores ? 'supervisor' : 'pessoa com acesso ao portal'} (os dos Contatos). Corrigir o aviso depois não manda de novo; na lista, dá para mandar só para quem ainda não viu.</p>
          </fieldset>
        ) : (
          <p className="text-[12.5px] text-muted rounded-lg bg-surface-2 px-3 py-2">
            A correção muda na hora o que aparece no portal e o que o link abre. {aviso?.mandarEmail || aviso?.mandarWhatsapp ? 'O e-mail e o WhatsApp que já saíram não são mandados de novo.' : 'Para mandar por e-mail ou WhatsApp, use o “Mandar para quem ainda não viu”, na lista.'}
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
          {contaDoEnvio && <> para {mensagensQueSaem(confirmar, contaDoEnvio)}</>}{confirmar.soSupervisores ? `, só de supervisores${confirmar.soQuemNaoViu ? ' que ainda não viram' : ''}` : confirmar.soQuemNaoViu && ', só para quem ainda não viu'}<PeloWhatsApp envio={envio} />. O que for mandado não tem como desfazer.
        </>} />}
    </>
  );
}
