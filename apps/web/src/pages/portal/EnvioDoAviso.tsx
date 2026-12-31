/**
 * Por onde o aviso vai fora do portal: o e-mail e o WhatsApp, com a conta de cada um, o número e o modelo do LineChat (2.6.6) e a mensagem
 * como ela chega. É a mesma parte no Novo aviso (`Avisos.tsx`) e no "Mandar para quem ainda não viu" (`MandarAviso.tsx`).
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, MessageCircle } from 'lucide-react';
import { emailDoAviso, problemaDoAvisoPeloModelo, telefoneLegivel, TestarAvisoSchema, type ContaDoEnvio, type TomDoAviso, type WhatsAppDoAviso as Escolha } from '@gestor/shared';
import { api } from '../../api/index.js';
import { mensagemErro, Spinner } from '../../components/ui/index.js';
import { escolhaInicial } from './contas.js';
import { WhatsAppDoAviso } from './WhatsAppDoAviso.js';

/** O que falta em cada canal para o aviso sair por ele (nulo: pronto). */
export type Canais = { email: string | null; whatsapp: string | null };
/** O aviso que vai na mensagem. */
export type MensagemDoAviso = { titulo: string; texto: string | null; tom: TomDoAviso; artigoId: string | null };

const SEM_ESCOLHA: Escolha = { numero: '', modeloId: '', variaveis: {} };

/** O que está marcado e a escolha do WhatsApp. `link`: o do aviso que já existe; no aviso novo ele só nasce ao publicar, e a tela usa um exemplo. */
export function useEnvioDoAviso(canais: Canais, inicial: { whatsapp?: boolean; link?: string } = {}) {
  const [marcados, setMarcados] = useState({ email: false, whatsapp: !!inicial.whatsapp });
  // o canal que não está pronto não vale, marcado ou não
  const email = marcados.email && !canais.email;
  const whatsapp = marcados.whatsapp && !canais.whatsapp;
  // os números e os modelos vêm do LineChat quando a pessoa marca, e a janela abre com a última escolha
  const whats = useQuery({ queryKey: ['portal-admin', 'avisos', 'whatsapp'], queryFn: () => api.portalAdmin.whatsappDoAviso(), enabled: whatsapp, staleTime: 60_000 });
  const [escolha, setEscolha] = useState<Escolha>(SEM_ESCOLHA);
  useEffect(() => { if (whats.data && !escolha.modeloId) setEscolha((x) => { const i = escolhaInicial(whats.data!); return !x.numero || i.numero === x.numero ? i : x; }); }, [whats.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const modelo = whats.data?.numeros.find((n) => n.numero === escolha.numero)?.modelos.find((m) => m.id === escolha.modeloId);
  const link = inicial.link ?? whats.data?.linkDeExemplo ?? 'https://…/portal/aviso/…';
  return {
    email, whatsapp, marcar: (o: Partial<typeof marcados>) => setMarcados((x) => ({ ...x, ...o })),
    whats, escolha, setEscolha, modelo, link,
    /** O que falta escolher para a mensagem sair (nulo: pronta). */
    problema: whatsapp ? whats.data?.falta ?? (modelo ? problemaDoAvisoPeloModelo(modelo, escolha.variaveis, link) : 'Escolha o modelo da mensagem.') : null,
    /** O pedido, como o servidor recebe. */
    dados: { mandarEmail: email, mandarWhatsapp: whatsapp, whatsapp: whatsapp ? escolha : null },
  };
}
export type EnvioEscolhido = ReturnType<typeof useEnvioDoAviso>;

/** Pelo número tal, com o modelo tal (a confirmação de mandar). */
export const PeloWhatsApp = ({ envio }: { envio: EnvioEscolhido }) =>
  (envio.whatsapp && envio.modelo ? <>, pelo número <b>{telefoneLegivel(envio.escolha.numero)}</b>, com o modelo <b>{envio.modelo.nome}</b></> : null);

/** `conta`: a quantos e-mails e WhatsApps vai (nulo: ainda contando). `aoMudar`: a pessoa mexeu (o erro de antes sai da tela). */
export function CamposDoEnvio({ envio, canais, mensagem, conta, aoMudar }: { envio: EnvioEscolhido; canais: Canais; mensagem: MensagemDoAviso; conta: ContaDoEnvio | null; aoMudar: () => void }) {
  const { whats, escolha, modelo, link } = envio;
  const { titulo, texto, tom } = mensagem;
  const portal = useQuery({ queryKey: ['portal-admin', 'ajustes'], queryFn: () => api.portalAdmin.ajustes(), staleTime: 5 * 60_000 }).data?.titulo ?? 'Central de ajuda Ingline';
  const email = useMemo(() => emailDoAviso({ titulo: titulo.trim() || 'O título do aviso', texto: texto?.trim() || null, tom }, { portal, link }), [titulo, texto, tom, portal, link]);
  const marcar = (o: Parameters<EnvioEscolhido['marcar']>[0]) => { envio.marcar(o); aoMudar(); };
  const testar = async (para: string) => {
    const p = TestarAvisoSchema.safeParse({ ...mensagem, whatsapp: escolha, para });
    if (!p.success) throw new Error(p.error.issues[0]?.message ?? 'Confira os campos');
    const problema = modelo ? problemaDoAvisoPeloModelo(modelo, escolha.variaveis, link) : null;
    if (problema) throw new Error(problema);
    return api.portalAdmin.testarAviso(p.data);
  };
  return (
    <>
      <Canal id="aviso-email" icone={<Mail size={15} aria-hidden />} nome="E-mail" marcado={envio.email} falta={canais.email} onChange={(v) => marcar({ email: v })}
        conta={conta ? `${conta.emails} ${conta.emails === 1 ? 'e-mail' : 'e-mails'}` : null} />
      <Canal id="aviso-whatsapp" icone={<MessageCircle size={15} aria-hidden />} nome="WhatsApp" marcado={envio.whatsapp} falta={canais.whatsapp} onChange={(v) => marcar({ whatsapp: v })}
        conta={conta ? `${conta.whatsapps} ${conta.whatsapps === 1 ? 'número' : 'números'}` : null} />
      {envio.whatsapp && (
        <div className="rounded-lg border border-line p-3 sm:ml-6 min-w-0">
          {whats.isLoading ? <p className="text-[13px] text-muted flex items-center gap-2" role="status"><Spinner /> Lendo os números e os modelos do LineChat…</p>
            : whats.isError || !whats.data ? <p className="text-[13px] text-bad" role="alert">{mensagemErro(whats.error)}</p>
              : whats.data.falta ? <p className="text-[13px] text-signal" role="alert">{whats.data.falta} <button type="button" className="link" onClick={() => void whats.refetch()}>Tentar de novo</button></p>
                : <WhatsAppDoAviso opcoes={{ ...whats.data, linkDeExemplo: link }} atualizando={whats.isFetching} onAtualizar={() => void whats.refetch()} escolha={escolha} onChange={(e) => { envio.setEscolha(e); aoMudar(); }}
                    titulo={titulo.trim() || 'O título do aviso'} texto={texto?.trim() || null} onTestar={testar} />}
        </div>
      )}
      {envio.email && (
        <div className="rounded-lg bg-surface-2 px-3 py-2.5 sm:ml-6" id="aviso-mensagem">
          <div className="text-[12px] text-muted mb-1">O e-mail como ele chega, com o assunto <b className="text-ink-2 font-semibold">{email.assunto}</b>:</div>
          <p className="text-[13px] text-ink whitespace-pre-wrap break-words">{email.texto}</p>
        </div>
      )}
    </>
  );
}

function Canal({ id, icone, nome, marcado, falta, conta, onChange }: { id: string; icone: ReactNode; nome: string; marcado: boolean; falta: string | null; conta: string | null; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-start gap-2.5 text-sm ${falta ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <input type="checkbox" id={id} className="accent-[var(--accent)] mt-1" checked={marcado} disabled={!!falta} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">{icone} {nome}{conta && !falta ? <span className="text-muted font-normal">· {conta}</span> : null}</span>
        {falta && <span className="block text-[12.5px] text-muted">{falta}</span>}
      </span>
    </label>
  );
}

/** Para quem a mensagem vai: só quem ainda não viu ou todos (2.6.6, decisão 0082). */
export function ParaQuemMandar({ so, onChange }: { so: boolean; onChange: (so: boolean) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Para quem mandar" id="mandar-para">
      {([[true, 'Só quem ainda não viu'], [false, 'Todos']] as const).map(([v, nome]) => (
        <button key={nome} type="button" role="radio" aria-checked={so === v} onClick={() => onChange(v)} data-so={v}
          className={`rounded-lg border px-3 py-1.5 text-[13px] ${so === v ? 'border-accent bg-accent-soft text-accent-ink font-semibold' : 'border-line-strong text-ink-2 hover:bg-surface-2'}`}>{nome}</button>
      ))}
    </div>
  );
}
