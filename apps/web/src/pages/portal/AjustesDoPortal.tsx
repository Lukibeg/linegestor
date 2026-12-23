/**
 * Base dos clientes › Ajustes.
 *
 *  - O que o cliente vê (1.8): o nome do portal, as boas-vindas e o contato do suporte.
 *  - O que o portal mostra (2.5): os Meus chamados (e de quais painéis eles vêm), o Abrir chamado, a Implantação e a Minha
 *    empresa. Desligado, some do menu do cliente e o servidor recusa o pedido.
 *  - Os tópicos dos tutoriais (2.6): as partes de cada produto no portal, na ordem da equipe (`Topicos.tsx`).
 *  - Os ícones dos produtos (2.6.4): o quadradinho de cada produto no portal (`Icones.tsx`).
 *  - O e-mail de envio (2.5): a conta que manda os avisos do portal por e-mail. A senha vai para o cofre e nunca volta
 *    para a tela.
 *  - O endereço do portal e o espaço usado.
 *
 * Só quem administra o sistema muda; a equipe lê.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, HardDrive, Mail, Send } from 'lucide-react';
import {
  EmailAjustesSchema, NOME_SECAO_DO_PORTAL, NOME_SEGURANCA_DO_EMAIL, PortalAjustesSchema, SECOES_DO_PORTAL, SEGURANCAS_DO_EMAIL,
  type PortalAjustes, type SecaoDoPortal, type SegurancaDoEmail,
} from '@gestor/shared';
import { api, IS_DEMO } from '../../api/index.js';
import type { EmailAjustesTela, PainelParaOPortal } from '../../api/types.js';
import { Campo, Carregando, mensagemErro, Spinner, Toggle, useToast } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { data, plural } from '../../lib/format.js';
import { linkDoPortal, tamanhoDoArquivo } from '../../portal/Corpo.js';
import { paineisSemQuemAvisar } from './contas.js';
import { IconesDosProdutos } from './Icones.js';
import { TopicosDosTutoriais } from './Topicos.js';

export function AjustesDoPortal() {
  const { can } = useAuth();
  const pode = can('admin.manage');
  const espaco = useQuery({ queryKey: ['portal-admin', 'espaco'], queryFn: () => api.portalAdmin.espaco() });
  const enderecoDoPortal = linkDoPortal('/portal');
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <div className="flex flex-col gap-4 min-w-0">
        <OPortal pode={pode} />
        <TopicosDosTutoriais />
        <EmailDeEnvio pode={pode} />
      </div>
      <div className="flex flex-col gap-4 min-w-0">
        <IconesDosProdutos pode={pode} />
        <section className="card p-4 flex flex-col gap-2">
          <h2 className="font-display font-semibold">O endereço do portal</h2>
          <div className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-[12.5px] break-all">{enderecoDoPortal}</div>
          <p className="text-[12.5px] text-muted">É o mesmo endereço do sistema, com <span className="font-mono">/portal</span>. Um endereço só do portal (como <span className="font-mono">ajuda.inglinesystems.com.br</span>) pode vir depois: é um ajuste no painel do domínio.</p>
        </section>
        <section className="card p-4 flex flex-col gap-2">
          <h2 className="font-display font-semibold flex items-center gap-2"><HardDrive size={16} className="text-muted" /> Espaço usado</h2>
          {espaco.data ? (
            <ul className="text-[13.5px] flex flex-col gap-1.5">
              <li><b>{espaco.data.videos}</b> {espaco.data.videos === 1 ? 'vídeo' : 'vídeos'} · {tamanhoDoArquivo(espaco.data.bytesVideos)} <span className="text-muted">no disco do servidor</span></li>
              <li><b>{espaco.data.arquivos}</b> {espaco.data.arquivos === 1 ? 'print ou arquivo' : 'prints e arquivos'} · {tamanhoDoArquivo(espaco.data.bytesArquivos)} <span className="text-muted">no banco</span></li>
            </ul>
          ) : <Carregando />}
          <p className="text-[12.5px] text-muted">Os prints e arquivos entram no backup diário. <b className="text-ink-2">Os vídeos não</b> (são grandes demais para o envio ao Drive): guarde o arquivo original de cada vídeo.</p>
        </section>
      </div>
    </div>
  );
}

// ---------- o portal: o que o cliente vê e o que o portal mostra ----------

function OPortal({ pode }: { pode: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const ajustes = useQuery({ queryKey: ['portal-admin', 'ajustes'], queryFn: () => api.portalAdmin.ajustes() });
  const paineis = useQuery({ queryKey: ['portal-admin', 'paineis'], queryFn: () => api.portalAdmin.paineis(), staleTime: 60_000 });
  // quantos campos o cliente preenche (quem administra também cuida dos painéis; para os outros, a conta não aparece)
  const opcoes = useQuery({ queryKey: ['atendimento', 'opcoes'], queryFn: () => api.atendimento.opcoes(), staleTime: 60_000, enabled: pode, retry: false });
  const [f, setF] = useState<PortalAjustes | null>(null);
  useEffect(() => { if (ajustes.data && !f) setF({ ...ajustes.data, mostrar: { ...ajustes.data.mostrar }, paineisDosChamados: [...ajustes.data.paineisDosChamados] }); }, [ajustes.data, f]);
  const [erro, setErro] = useState('');
  const salvar = useMutation({
    mutationFn: (d: PortalAjustes) => api.portalAdmin.salvarAjustes(d),
    onSuccess: (r) => {
      qc.setQueryData(['portal-admin', 'ajustes'], r);
      void qc.invalidateQueries({ queryKey: ['portal'] });
      void qc.invalidateQueries({ queryKey: ['atendimento', 'chamado'] });
      setF({ ...r, mostrar: { ...r.mostrar }, paineisDosChamados: [...r.paineisDosChamados] });
      toast.push('ok', 'Ajustes do portal salvos');
    },
    onError: (e) => setErro(mensagemErro(e)),
  });
  if (ajustes.isLoading || !f) return <Carregando />;
  const mudar = (o: Partial<PortalAjustes>) => { setF((x) => ({ ...x!, ...o })); setErro(''); };
  const mostrar = (k: SecaoDoPortal, v: boolean) => mudar({ mostrar: { ...f.mostrar, [k]: v } });
  const enviar = () => {
    setErro('');
    const p = PortalAjustesSchema.safeParse({ ...f, boasVindas: f.boasVindas || null, whatsapp: f.whatsapp || null, email: f.email || null, horario: f.horario || null });
    if (!p.success) { setErro(p.error.issues[0]?.message ?? 'Confira os campos'); return; }
    salvar.mutate(p.data);
  };

  const todos = paineis.data ?? [];
  const daImplantacao = todos.filter((p) => p.implantacao);
  const dosChamados = todos.filter((p) => !p.implantacao);
  // o escolhido que não existe mais (o painel foi excluído ou desativado): mostra para a pessoa tirar
  const sumidos = paineis.data ? f.paineisDosChamados.filter((id) => !todos.some((p) => p.id === id)) : [];
  const escolhidos = f.paineisDosChamados.filter((id) => dosChamados.some((p) => p.id === id));
  const alternarPainel = (id: string, marcado: boolean) =>
    mudar({ paineisDosChamados: marcado ? [...f.paineisDosChamados, id] : f.paineisDosChamados.filter((x) => x !== id) });
  const nasceEm = (id: string) => mudar({ paineisDosChamados: [id, ...f.paineisDosChamados.filter((x) => x !== id)] });

  return (
    <>
      <section className="card p-4 flex flex-col gap-3">
        <div>
          <h2 className="font-display font-semibold">O que o cliente vê</h2>
          <p className="text-[13px] text-muted">O nome aparece no topo do portal e na mensagem com o acesso; o contato vira o botão “Falar com o suporte” (e o WhatsApp aparece quando o cliente diz que o tutorial não ajudou).</p>
        </div>
        <fieldset disabled={!pode} className="flex flex-col gap-3">
          <Campo label="Nome do portal"><input className="input" value={f.titulo} onChange={(e) => mudar({ titulo: e.target.value })} maxLength={80} /></Campo>
          <Campo label="Boas-vindas" dica="A frase da página inicial, embaixo do “Olá, Maria!”."><textarea className="input" rows={2} value={f.boasVindas ?? ''} onChange={(e) => mudar({ boasVindas: e.target.value })} maxLength={400} /></Campo>
          <div className="grid sm:grid-cols-2 gap-3">
            <Campo label="WhatsApp do suporte" dica="Com DDD. É para onde vão o botão “Falar com o suporte” e, com o formulário desligado, o Abrir chamado."><input className="input" inputMode="tel" placeholder="(71) 99999-0000" value={f.whatsapp ?? ''} onChange={(e) => mudar({ whatsapp: e.target.value })} /></Campo>
            <Campo label="E-mail do suporte"><input className="input" type="email" value={f.email ?? ''} onChange={(e) => mudar({ email: e.target.value })} /></Campo>
          </div>
          {/* sem o horário do suporte: ele não aparece no portal (08/12) */}
        </fieldset>
      </section>

      <section className="card p-4 flex flex-col gap-1" id="portal-mostra">
        <div className="mb-1">
          <h2 className="font-display font-semibold">O que o portal mostra</h2>
          <p className="text-[13px] text-muted">Além dos tutoriais. O que estiver desligado some do menu do cliente na hora.</p>
        </div>
        <ul className="divide-y divide-line">
          {SECOES_DO_PORTAL.map((k) => {
            // sem os Meus chamados não há Abrir chamado: o cliente não teria onde acompanhar o que abriu
            const preso = k === 'abrirChamado' && !f.mostrar.chamados;
            const ligado = f.mostrar[k] && !preso;
            return (
              <li key={k} className="py-3 flex flex-col gap-2" data-secao={k}>
                <div className="flex items-start gap-3">
                  <div className="pt-0.5"><Toggle checked={ligado} disabled={!pode || preso} onChange={(v) => mostrar(k, v)} /></div>
                  <div className="min-w-0">
                    <div className="font-medium text-[14.5px]">{NOME_SECAO_DO_PORTAL[k].titulo}</div>
                    <p className="text-[13px] text-muted max-w-[72ch]">{preso ? 'Precisa dos Meus chamados ligados: é lá que o cliente acompanha o que abriu.' : NOME_SECAO_DO_PORTAL[k].dica}</p>
                  </div>
                </div>

                {/* com o formulário desligado, o botão Abrir chamado abre o WhatsApp do suporte (08/12): sem o número, ele some */}
                {k === 'abrirChamado' && !f.mostrar.abrirChamado && !f.whatsapp?.trim() && (
                  <p className="ml-[52px] text-[13px] text-signal flex items-start gap-2" id="portal-abrir-sem-whatsapp">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden />
                    <span>Sem o WhatsApp do suporte (no alto desta página), o botão Abrir chamado não aparece no portal.</span>
                  </p>
                )}

                {k === 'chamados' && ligado && (
                  <div className="ml-[52px] flex flex-col gap-2" id="portal-paineis">
                    <div className="text-[13px] font-medium text-ink-2">De quais painéis vêm os chamados que o cliente vê</div>
                    {paineis.isLoading ? <Spinner /> : paineis.isError ? <p className="text-bad text-[13px]">{mensagemErro(paineis.error)}</p> : (
                      <ul className="flex flex-col gap-1.5">
                        {dosChamados.map((p) => <CaixaDoPainel key={p.id} p={p} marcado={f.paineisDosChamados.includes(p.id)} pode={pode} onChange={(v) => alternarPainel(p.id, v)} />)}
                        {daImplantacao.map((p) => (
                          <li key={p.id} className="flex items-start gap-2 text-[13.5px] text-muted">
                            <span className="w-4 shrink-0 text-center" aria-hidden>·</span>
                            <span><b className="font-medium text-ink-2">{p.nome}</b> tem a página própria: os cards dele aparecem em “Acompanhar a implantação”, com as fases e o formulário.</span>
                          </li>
                        ))}
                        {sumidos.map((id) => (
                          <li key={id} className="flex flex-wrap items-center gap-2 text-[13.5px] text-signal">
                            <AlertTriangle size={14} aria-hidden /> Um painel escolhido antes não existe mais (ou foi desativado).
                            {pode && <button type="button" className="link" onClick={() => alternarPainel(id, false)}>Tirar da lista</button>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {f.mostrar.abrirChamado && escolhidos.length > 1 && (
                      <label className="flex flex-wrap items-center gap-2 text-[13.5px]">
                        O chamado aberto pelo portal nasce em
                        <select className="input w-auto !py-1.5" id="portal-nasce-em" disabled={!pode} value={escolhidos[0]} onChange={(e) => nasceEm(e.target.value)}>
                          {escolhidos.map((id) => <option key={id} value={id}>{dosChamados.find((p) => p.id === id)?.nome}</option>)}
                        </select>
                      </label>
                    )}
                    {f.mostrar.abrirChamado && escolhidos.length === 1 && (
                      <p className="text-[12.5px] text-muted">O chamado aberto pelo portal nasce na entrada do painel {dosChamados.find((p) => p.id === escolhidos[0])?.nome}.</p>
                    )}
                    {/* o aviso "o cliente abriu um chamado" vai para os supervisores do painel: sem nenhum, ninguém é avisado */}
                    {paineisSemQuemAvisar(escolhidos, opcoes.data?.paineis ?? []).map((p) => (
                      <p key={p.id} className="text-[13px] text-signal flex items-start gap-2" data-sem-supervisor={p.id}>
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden />
                        <span>O painel {p.nome} não tem supervisores: quando o cliente abre um chamado (ou escreve num chamado sem responsável), ninguém recebe o aviso — ele só aparece no quadro. <Link className="link" to="/atendimento/ajustes?aba=paineis">Escolher os supervisores</Link></span>
                      </p>
                    ))}
                  </div>
                )}

                {k === 'implantacao' && ligado && (
                  <div className="ml-[52px] text-[13px] text-ink-2 flex flex-col gap-1" id="portal-campos-do-cliente">
                    {daImplantacao.length ? daImplantacao.map((p) => {
                      const marcados = opcoes.data?.campos.filter((c) => c.painelId === p.id && c.noPortal && c.ativo).length;
                      return (
                        <p key={p.id}>
                          {marcados === undefined ? `O cliente preenche os campos do painel ${p.nome} marcados “O cliente preenche”.`
                            : marcados ? `${plural(marcados, 'campo', 'campos')} do painel ${p.nome} ${marcados === 1 ? 'está marcado' : 'estão marcados'} para o cliente preencher.`
                              : <span className="text-signal">Nenhum campo do painel {p.nome} está marcado para o cliente preencher: ele só vê as fases e o que já está pronto.</span>}
                          {pode && <> <Link className="link" to={`/atendimento/ajustes?aba=campos&painel=${p.id}`}>Escolher os campos</Link></>}
                        </p>
                      );
                    }) : !paineis.isLoading && <p className="text-muted">Nenhum painel é o da implantação (o painel que recebe a negociação fechada): não há o que acompanhar.</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {erro && <p className="text-bad text-[13.5px]" role="alert">{erro}</p>}
        {pode
          ? <div className="mt-1"><button className="btn-primary" id="portal-salvar-ajustes" onClick={enviar} disabled={salvar.isPending}>{salvar.isPending ? <Spinner className="text-white" /> : 'Salvar os ajustes'}</button></div>
          : <p className="text-[12.5px] text-muted">Só quem administra o sistema muda estes ajustes.</p>}
      </section>
    </>
  );
}

function CaixaDoPainel({ p, marcado, pode, onChange }: { p: PainelParaOPortal; marcado: boolean; pode: boolean; onChange: (v: boolean) => void }) {
  return (
    <li>
      <label className={`inline-flex items-center gap-2 text-[13.5px] ${pode ? 'cursor-pointer' : ''}`}>
        <input type="checkbox" className="accent-[var(--accent)] w-4 h-4" checked={marcado} disabled={!pode} onChange={(e) => onChange(e.target.checked)} data-painel={p.sigla} />
        <span className="font-medium">{p.nome}</span> <span className="font-mono text-[11.5px] text-muted">{p.sigla}</span>
      </label>
    </li>
  );
}

// ---------- o e-mail de envio dos avisos ----------

type FormDoEmail = { ativo: boolean; servidor: string; porta: string; seguranca: SegurancaDoEmail; usuario: string; remetenteNome: string; remetenteEmail: string };
const paraOForm = (e: EmailAjustesTela): FormDoEmail => ({
  ativo: e.ativo, servidor: e.servidor, porta: String(e.porta), seguranca: e.seguranca, usuario: e.usuario, remetenteNome: e.remetenteNome, remetenteEmail: e.remetenteEmail,
});
const PORTA_DE_CADA: Record<SegurancaDoEmail, string> = { starttls: '587', ssl: '465', nenhuma: '25' };

function EmailDeEnvio({ pode }: { pode: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const email = useQuery({ queryKey: ['portal-admin', 'email'], queryFn: () => api.portalAdmin.email() });
  const [f, setF] = useState<FormDoEmail | null>(null);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [para, setPara] = useState('');
  const [teste, setTeste] = useState<{ ok: boolean; mensagem: string } | null>(null);
  useEffect(() => { if (email.data && !f) setF(paraOForm(email.data)); }, [email.data, f]);
  useEffect(() => { if (user?.email && !para) setPara(user.email); }, [user?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  const salvar = useMutation({
    mutationFn: () => api.portalAdmin.salvarEmail({ ...f!, porta: Number(f!.porta), ...(senha ? { senha } : {}) }),
    onSuccess: (r) => {
      qc.setQueryData(['portal-admin', 'email'], r);
      void qc.invalidateQueries({ queryKey: ['portal-admin', 'avisos'] });
      setF(paraOForm(r)); setSenha(''); setTeste(null);
      toast.push('ok', 'E-mail de envio salvo');
    },
    onError: (e) => setErro(mensagemErro(e)),
  });
  const testar = useMutation({
    mutationFn: () => api.portalAdmin.testarEmail(para.trim()),
    onSuccess: (r) => { setTeste(r); void qc.invalidateQueries({ queryKey: ['portal-admin', 'email'] }); },
    onError: (e) => setTeste({ ok: false, mensagem: mensagemErro(e) }),
  });

  if (email.isLoading || !f) return <section className="card p-4"><Carregando /></section>;
  if (email.isError || !email.data) return <section className="card p-4"><p className="text-bad text-sm">{mensagemErro(email.error)}</p></section>;
  const guardado = email.data;
  const mudar = (o: Partial<FormDoEmail>) => { setF((x) => ({ ...x!, ...o })); setErro(''); };
  const mudou = JSON.stringify(f) !== JSON.stringify(paraOForm(guardado)) || !!senha;
  const enviar = () => {
    setErro('');
    const p = EmailAjustesSchema.safeParse({ ...f, ...(senha ? { senha } : {}) });
    if (!p.success) { setErro(p.error.issues[0]?.message ?? 'Confira os campos'); return; }
    if (p.data.ativo && p.data.usuario && !guardado.temSenha && !senha) { setErro('Escreva a senha da conta (ela vai para o cofre).'); return; }
    salvar.mutate();
  };
  const ultimo = guardado.ultimoTeste;

  return (
    <section className="card p-4 flex flex-col gap-3" id="email-de-envio">
      <div>
        <h2 className="font-display font-semibold flex items-center gap-2"><Mail size={16} className="text-muted" aria-hidden /> E-mail de envio dos avisos</h2>
        <p className="text-[13px] text-muted max-w-[72ch]">A conta que manda os avisos do portal por e-mail (o servidor de saída, SMTP, do seu provedor). Sem ela, os avisos saem só no portal e pelo WhatsApp.</p>
      </div>
      {guardado.falta
        ? <p className="text-[13px] text-signal flex items-start gap-2" id="email-falta"><AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden />{guardado.falta}</p>
        : <p className="text-[13px] text-ok flex items-start gap-2" id="email-pronto"><CheckCircle2 size={14} className="shrink-0 mt-0.5" aria-hidden />Pronto para mandar{guardado.remetenteEmail ? <> como {guardado.remetenteNome ? `${guardado.remetenteNome} ` : ''}&lt;{guardado.remetenteEmail}&gt;</> : null}.</p>}
      {IS_DEMO && <p className="text-[12.5px] text-muted -mt-1.5">Na prévia a conta é um exemplo e nenhum e-mail sai de verdade.</p>}

      <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        <fieldset disabled={!pode} className="flex flex-col gap-3">
          <Toggle checked={f.ativo} onChange={(v) => mudar({ ativo: v })} label="Mandar avisos por e-mail" disabled={!pode} />
          <div className="grid sm:grid-cols-[minmax(0,1fr)_200px_110px] gap-3">
            <Campo label="Servidor de saída (SMTP)"><input className="input font-mono text-[13px]" id="email-servidor" placeholder="smtp.seuprovedor.com.br" value={f.servidor} maxLength={200} onChange={(e) => mudar({ servidor: e.target.value })} /></Campo>
            <Campo label="Segurança">
              <select className="input" id="email-seguranca" value={f.seguranca}
                // a porta acompanha a segurança enquanto for uma das de costume
                onChange={(e) => { const s = e.target.value as SegurancaDoEmail; mudar({ seguranca: s, ...(Object.values(PORTA_DE_CADA).includes(f.porta) || !f.porta ? { porta: PORTA_DE_CADA[s] } : {}) }); }}>
                {SEGURANCAS_DO_EMAIL.map((s) => <option key={s} value={s}>{NOME_SEGURANCA_DO_EMAIL[s]}</option>)}
              </select>
            </Campo>
            <Campo label="Porta"><input className="input tnum" id="email-porta" inputMode="numeric" value={f.porta} maxLength={5} onChange={(e) => mudar({ porta: e.target.value.replace(/\D/g, '') })} /></Campo>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Campo label="Usuário da conta" dica="Quase sempre o próprio e-mail. Em branco, o servidor não pede senha."><input className="input" id="email-usuario" autoComplete="off" value={f.usuario} maxLength={200} onChange={(e) => mudar({ usuario: e.target.value })} /></Campo>
            <Campo label="Senha da conta" dica={guardado.temSenha ? 'Vazio mantém a senha guardada; escreva só para trocar.' : 'Vai para o cofre ao salvar e não aparece mais aqui.'}>
              <input className="input" id="email-senha" type="password" autoComplete="new-password" value={senha} maxLength={500} onChange={(e) => { setSenha(e.target.value); setErro(''); }}
                placeholder={guardado.temSenha ? '••••••••  guardada' : ''} />
            </Campo>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Campo label="Nome do remetente" dica="Como o cliente vê quem mandou."><input className="input" id="email-remetente-nome" placeholder="Ingline Systems" value={f.remetenteNome} maxLength={80} onChange={(e) => mudar({ remetenteNome: e.target.value })} /></Campo>
            <Campo label="E-mail do remetente"><input className="input" id="email-remetente" type="email" placeholder="avisos@suaempresa.com.br" value={f.remetenteEmail} maxLength={160} onChange={(e) => mudar({ remetenteEmail: e.target.value })} /></Campo>
          </div>
        </fieldset>
      </form>
      {erro && <p className="text-bad text-[13.5px]" role="alert">{erro}</p>}
      {pode ? (
        <>
          <div><button type="button" className="btn-primary" id="email-salvar" onClick={enviar} disabled={salvar.isPending || !mudou}>{salvar.isPending ? <Spinner className="text-white" /> : 'Salvar o e-mail de envio'}</button></div>
          <div className="border-t border-line pt-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-end gap-2">
              <Campo label="Mandar um e-mail de teste para" className="flex-1 min-w-[220px]"><input className="input" id="email-teste-para" type="email" autoComplete="off" value={para} maxLength={160} onChange={(e) => { setPara(e.target.value); setTeste(null); }} /></Campo>
              <button type="button" className="btn-secondary" id="email-testar" disabled={testar.isPending || mudou || !para.trim()} onClick={() => testar.mutate()}
                title={mudou ? 'Salve antes de testar: o teste usa o que está salvo' : 'Manda uma mensagem de teste pela conta salva'}>
                {testar.isPending ? <Spinner /> : <><Send size={14} /> Testar</>}
              </button>
            </div>
            {mudou && <p className="text-[12.5px] text-signal">Salve antes de testar: o teste usa o que está salvo.</p>}
            {teste && <p className={`text-[13px] break-words ${teste.ok ? 'text-ok' : 'text-bad'}`} role="status" id="email-teste-resultado">{teste.ok ? 'Deu certo' : 'Não foi'}{teste.mensagem ? `: ${teste.mensagem}` : '.'}</p>}
            <p className={`text-[12.5px] break-words ${!ultimo || ultimo.ok ? 'text-muted' : 'text-bad'}`}>
              Último teste: {ultimo ? <><span className="tnum">{data(ultimo.em, true)}</span>, {ultimo.ok ? 'deu certo' : 'falhou'}{ultimo.mensagem ? `. ${ultimo.mensagem}` : ''}</> : 'nenhum ainda.'}
            </p>
          </div>
        </>
      ) : <p className="text-[12.5px] text-muted">Só quem administra o sistema muda a conta de envio.</p>}
    </section>
  );
}
