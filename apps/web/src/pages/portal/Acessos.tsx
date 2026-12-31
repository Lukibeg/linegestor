/**
 * Portal do cliente (Patch 1.8): quem da empresa do cliente pode entrar.
 *
 * Desde o 1.9 (decisão 0045) **o suporte cria o login e a senha**: o login é o e-mail da pessoa ou um
 * nome (como "maria.souza"), a senha o suporte escolhe (o "Gerar" dá uma fácil de ditar) e passa
 * pelo WhatsApp, com a mensagem pronta. A senha fica guardada no cofre: o olho mostra de novo (fica
 * na auditoria) e "Trocar a senha" cria outra quando a pessoa esquecer. O convite do 1.8 (a pessoa
 * criava a senha pelo link) saiu.
 *
 * **O WhatsApp e o e-mail da pessoa** (2.6.6, decisão 0083) são por onde os avisos chegam nela. Moram nos Contatos do cliente: aqui se escolhe
 * a pessoa na lista deles, ou se escreve e ela entra lá (`PessoaDoAcesso.tsx`). A lista mostra quem está sem.
 *
 * **Supervisor** (2.6.6, decisão 0084): marcado aqui, ao dar o acesso ou no Corrigir. O que a equipe publica só para supervisores (um aviso,
 * uma notícia) chega e aparece só para eles.
 *
 * O acesso cai sozinho quando o cliente sai da base (arquivado, na lixeira ou sem produto ativo) e
 * volta sozinho se ele voltar. Bloquear é para uma pessoa só (saiu da empresa).
 *
 * A mesma lista aparece na ficha do cliente (aba Portal) e no Portal do cliente › Acessos (todos).
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Ban, Copy, Dices, Eye, EyeOff, KeyRound, MessageCircle, Pencil, Search, ShieldCheck, UserPlus } from 'lucide-react';
import {
  LoginDoPortalSchema, NOMES_SITUACAO_ACESSO, SenhaDoPortalSchema, linkWhatsApp, loginSugerido, mensagemDoAcesso, senhaSugerida, telefoneLegivel, type SituacaoAcesso,
} from '@gestor/shared';
import { api } from '../../api/index.js';
import type { AcessoPortal } from '../../api/types.js';
import { Campo, Carregando, Chip, Confirmar, EscolherComBusca, mensagemErro, Modal, Spinner, Vazio, useToast, type TomChip } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { data, relativo } from '../../lib/format.js';
import { linkDoPortal } from '../../portal/Corpo.js';
import { useDepoisDoContato } from '../clientes/Contatos.js';
import { acessosSemWhatsApp, semSupervisor } from './contas.js';
import { CamposDaPessoa, PESSOA_VAZIA, pessoaDoContato, useContatosDoCliente, usePessoa, type DadosDaPessoa } from './PessoaDoAcesso.js';
import { CampoSupervisor } from './Supervisores.js';

const TOM: Record<SituacaoAcesso, TomChip> = { ativo: 'ok', sem_senha: 'signal', bloqueado: 'bad', fora_da_base: 'muted' };

export function ChipAcesso({ a }: { a: Pick<AcessoPortal, 'situacao' | 'motivo'> }) {
  const dica = a.situacao === 'fora_da_base' ? `Não entra: ${a.motivo ?? 'o cliente saiu da base'}`
    : a.situacao === 'sem_senha' ? 'Acesso do 1.8 cujo convite não foi usado: defina a senha' : undefined;
  return <Chip tone={TOM[a.situacao]} title={dica}>{NOMES_SITUACAO_ACESSO[a.situacao]}</Chip>;
}

/** O nome do portal (vai na mensagem). */
const useTituloDoPortal = () => useQuery({ queryKey: ['portal-admin', 'ajustes'], queryFn: () => api.portalAdmin.ajustes(), staleTime: 5 * 60_000 }).data?.titulo ?? 'Central de ajuda Ingline';

/** O que acabou de ser criado, para passar à pessoa. */
type Pronto = { nome: string; login: string; senha: string; nova: boolean; whatsapp: string | null };

/**
 * O acesso pronto (ou a senha nova): o endereço, o login e a senha, com a mensagem pronta para o WhatsApp da
 * pessoa. Sem o número dela, quem escolhe o contato é você, lá no WhatsApp.
 */
function AcessoPronto({ pronto, onClose }: { pronto: Pronto | null; onClose: () => void }) {
  const toast = useToast();
  const titulo = useTituloDoPortal();
  if (!pronto) return null;
  const link = linkDoPortal('/portal');
  const mensagem = mensagemDoAcesso({ nome: pronto.nome, portal: titulo, link, login: pronto.login, senha: pronto.senha, nova: pronto.nova });
  const copiar = async () => { try { await navigator.clipboard.writeText(mensagem); toast.push('ok', 'Mensagem copiada'); } catch { toast.push('erro', 'Não deu para copiar: selecione o texto e copie.'); } };
  const linha = (rotulo: string, valor: string, id: string) => (
    <div className="grid grid-cols-[80px_minmax(0,1fr)] items-baseline gap-2">
      <span className="text-[12.5px] text-muted">{rotulo}</span>
      <span className="font-mono text-[13.5px] break-all select-all" id={id}>{valor}</span>
    </div>
  );
  return (
    <Modal open onClose={onClose} titulo={pronto.nova ? 'Senha nova pronta' : 'Acesso pronto'} largura="max-w-lg" rodape={<button className="btn-secondary" onClick={onClose}>Fechar</button>}>
      <div className="flex flex-col gap-3">
        <p className="text-[14px]">Passe para <b>{pronto.nome}</b>:</p>
        <div className="rounded-lg border border-line bg-surface-2 px-3 py-2.5 flex flex-col gap-1.5">
          {linha('Endereço', link, 'acesso-link')}
          {linha('Login', pronto.login, 'acesso-login')}
          {linha('Senha', pronto.senha, 'acesso-senha')}
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn-primary" id="acesso-mandar" href={linkWhatsApp(mensagem, pronto.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Mandar pelo WhatsApp</a>
          <button type="button" className="btn-secondary" onClick={copiar}><Copy size={15} /> Copiar a mensagem</button>
        </div>
        <p className="text-[12.5px] text-muted">
          {pronto.whatsapp ? <>O WhatsApp abre na conversa com o número <span className="tnum whitespace-nowrap">{telefoneLegivel(pronto.whatsapp)}</span>. </> : 'Sem o número da pessoa, você escolhe o contato no WhatsApp. '}
          A senha fica guardada: se a pessoa esquecer, o olho na lista de acessos mostra de novo (e fica registrado na auditoria).
        </p>
      </div>
    </Modal>
  );
}

/** A senha que o suporte escolhe: à vista (vai ser passada à pessoa), com "Gerar" e as regras. */
function CampoSenhaDoSuporte({ id, valor, onChange }: { id: string; valor: string; onChange: (v: string) => void }) {
  const regras = [
    { ok: valor.length >= 8, texto: '8 caracteres ou mais' },
    { ok: /\p{L}/u.test(valor) && /\d/.test(valor), texto: 'letras e números' },
  ];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <input className="input font-mono" id={id} autoComplete="off" spellCheck={false} value={valor} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn-secondary shrink-0" onClick={() => onChange(senhaSugerida())} title="Uma senha fácil de ditar e de digitar no celular"><Dices size={15} /> Gerar</button>
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[12px]" aria-label="O que a senha precisa ter">
        {regras.map((r) => <li key={r.texto} className={r.ok ? 'text-ok' : 'text-muted'}>{r.ok ? '✓' : '○'} {r.texto}</li>)}
      </ul>
    </div>
  );
}

/** Os contatos que já têm um acesso (a escolha da pessoa diz quem são). */
const contatosComAcesso = (lista: readonly AcessoPortal[], menos?: string): ReadonlySet<string> => new Set(lista.flatMap((a) => (a.contato && a.id !== menos ? a.contato.id : [])));

/** Dar acesso: o cliente (na aba Acessos), a pessoa (escolhida nos Contatos dele ou escrita), o WhatsApp, o e-mail, se é supervisor, o login e a senha. */
function DarAcesso({ cliente: doCliente, acessos, onClose, onPronto }: { cliente?: { id: string; nome: string }; acessos: readonly AcessoPortal[]; onClose: () => void; onPronto: (p: Pronto) => void }) {
  const [escolhido, setEscolhido] = useState('');
  const [dados, setDados] = useState<DadosDaPessoa>(PESSOA_VAZIA);
  const [login, setLogin] = useState('');
  const [loginMexido, setLoginMexido] = useState(false);
  const [emailMexido, setEmailMexido] = useState(false);
  const [supervisor, setSupervisor] = useState(false);
  const [senha, setSenha] = useState(() => senhaSugerida());
  const clientes = useQuery({ queryKey: ['clients', 'options', 'com-produtos'], queryFn: () => api.clients.options({ withProducts: true }), enabled: !doCliente, staleTime: 60_000 });
  const opcoes = useMemo(() => (clientes.data ?? []).filter((c) => (c.products ?? []).length > 0).map((c) => ({ id: c.id, nome: c.name })), [clientes.data]);
  const cliente = doCliente ?? opcoes.find((o) => o.id === escolhido) ?? { id: '', nome: '' };
  const comAcesso = useMemo(() => contatosComAcesso(acessos), [acessos]);
  // o login acompanha o nome ("Maria Souza" → maria.souza) até a pessoa mexer nele
  const loginFinal = loginMexido ? login : loginSugerido(dados.nome);
  const loginOk = LoginDoPortalSchema.safeParse(loginFinal);
  // o login que é um e-mail já preenche o e-mail
  const d = !emailMexido && !dados.email && loginOk.success && loginOk.data.includes('@') ? { ...dados, email: loginOk.data } : dados;
  const pessoa = usePessoa(d, cliente);
  const depoisDoContato = useDepoisDoContato(cliente.id);
  const senhaOk = SenhaDoPortalSchema.safeParse(senha).success;
  const dar = useMutation({
    mutationFn: () => api.portalAdmin.darAcesso(cliente.id, { nome: d.nome.trim(), login: loginFinal, senha, contato: pessoa.pedido, supervisor }),
    onSuccess: () => { void depoisDoContato(); onPronto({ nome: d.nome.trim(), login: loginOk.success ? loginOk.data : loginFinal, senha, nova: false, whatsapp: pessoa.whatsapp }); },
  });
  const pronto = !!cliente.id && pessoa.pronta && loginOk.success && senhaOk;
  const enviar = (e: FormEvent) => { e.preventDefault(); if (pronto) dar.mutate(); };
  return (
    <Modal open onClose={onClose} titulo="Dar acesso ao portal" largura="max-w-lg" rodape={<>
      <button className="btn-ghost" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" form="form-dar-acesso" disabled={!pronto || dar.isPending}>{dar.isPending ? <Spinner className="text-white" /> : <><UserPlus size={15} /> Dar acesso</>}</button>
    </>}>
      <form id="form-dar-acesso" onSubmit={enviar} className="flex flex-col gap-3">
        {!doCliente && (
          <Campo label="Cliente" dica={cliente.id ? undefined : 'Só aparecem os clientes da base (com produto ativo).'}>
            <EscolherComBusca valor={escolhido} opcoes={opcoes} onChange={(id) => { setEscolhido(id); if (dados.id) setDados(PESSOA_VAZIA); }} placeholder="Escolha o cliente…" procurar="Procurar cliente…" largura="w-[360px]" id="acesso-cliente" />
          </Campo>
        )}
        {cliente.id && <>
          <CamposDaPessoa d={d} pessoa={pessoa} cliente={cliente} comAcesso={comAcesso} nenhum="Outra pessoa"
            onChange={(n) => {
              // o e-mail só para de acompanhar o login quando alguém escreve nele, ou quando o contato já tem um
              if (n.id !== d.id) setEmailMexido(!!n.email); else if (n.email !== d.email) setEmailMexido(true);
              setDados(n.email === d.email ? { ...n, email: dados.email } : n);
            }} />
          <CampoSupervisor valor={supervisor} onChange={setSupervisor} semNenhum={semSupervisor(acessos, cliente.id)} />
          <Campo label="Login" dica="o que a pessoa digita para entrar: o e-mail dela ou um nome, sem espaço e sem acento">
            <input className="input font-mono" id="acesso-login" autoComplete="off" autoCapitalize="none" spellCheck={false} value={loginFinal}
              onChange={(e) => { setLoginMexido(true); setLogin(e.target.value); }} placeholder="maria.souza" />
          </Campo>
          {loginFinal && !loginOk.success && <p className="text-[12.5px] text-bad -mt-1.5">{loginOk.error.issues[0]?.message}</p>}
          <Campo label="Senha" dica="você escolhe e passa para a pessoa; fica guardada aqui">
            <CampoSenhaDoSuporte id="acesso-senha" valor={senha} onChange={setSenha} />
          </Campo>
        </>}
        {dar.error && <p className="text-bad text-[13.5px]" role="alert">{mensagemErro(dar.error)}</p>}
      </form>
    </Modal>
  );
}

/** Trocar a senha: a pessoa esqueceu (ou o acesso do 1.8 ainda não tinha senha). */
function TrocarSenha({ a, onClose, onPronto }: { a: AcessoPortal; onClose: () => void; onPronto: (p: Pronto) => void }) {
  const qc = useQueryClient();
  const [senha, setSenha] = useState(() => senhaSugerida());
  const trocar = useMutation({
    mutationFn: () => api.portalAdmin.trocarSenhaDoAcesso(a.id, senha),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['portal-admin', 'acessos'] }); onPronto({ nome: a.nome, login: a.login, senha, nova: true, whatsapp: a.whatsapp }); },
  });
  const ok = SenhaDoPortalSchema.safeParse(senha).success;
  return (
    <Modal open onClose={onClose} titulo={a.situacao === 'sem_senha' ? 'Definir a senha' : 'Trocar a senha'} largura="max-w-md" rodape={<>
      <button className="btn-ghost" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" form="form-trocar-senha" disabled={!ok || trocar.isPending}>{trocar.isPending ? <Spinner className="text-white" /> : <><KeyRound size={15} /> Salvar a senha</>}</button>
    </>}>
      <form id="form-trocar-senha" onSubmit={(e) => { e.preventDefault(); if (ok) trocar.mutate(); }} className="flex flex-col gap-3">
        <p className="text-[14px]"><b>{a.nome}</b> <span className="text-muted">· login <span className="font-mono">{a.login}</span></span></p>
        <Campo label="Senha nova"><CampoSenhaDoSuporte id="acesso-senha-nova" valor={senha} onChange={setSenha} /></Campo>
        {a.situacao !== 'sem_senha' && <p className="text-[12.5px] text-muted">A senha atual deixa de valer na hora: se a pessoa estiver com o portal aberto, vai precisar entrar de novo.</p>}
        {trocar.error && <p className="text-bad text-[13.5px]" role="alert">{mensagemErro(trocar.error)}</p>}
      </form>
    </Modal>
  );
}

/** Corrigir o nome, o login, o WhatsApp, o e-mail e se é supervisor: é aqui que se completa o acesso de antes, que nasceu sem isso. */
function CorrigirAcesso({ a, acessos, onClose }: { a: AcessoPortal; acessos: readonly AcessoPortal[]; onClose: () => void }) {
  const contatos = useContatosDoCliente(a.clienteId);
  // a janela abre com o que está nos Contatos (o e-mail do login não é o do contato)
  if (contatos.isLoading) return <Modal open onClose={onClose} titulo="Corrigir o acesso" largura="max-w-lg"><Carregando /></Modal>;
  const c = contatos.data?.find((x) => x.id === a.contato?.id);
  return <FormDeCorrigir a={a} inicial={c ? { ...pessoaDoContato(c), nome: a.nome } : { ...PESSOA_VAZIA, nome: a.nome }} acessos={acessos} onClose={onClose} />;
}

function FormDeCorrigir({ a, inicial, acessos, onClose }: { a: AcessoPortal; inicial: DadosDaPessoa; acessos: readonly AcessoPortal[]; onClose: () => void }) {
  const toast = useToast();
  const cliente = { id: a.clienteId, nome: a.cliente };
  const [d, setD] = useState(inicial);
  const [login, setLogin] = useState(a.login);
  const [supervisor, setSupervisor] = useState(a.supervisor);
  const pessoa = usePessoa(d, cliente);
  const depoisDoContato = useDepoisDoContato(a.clienteId);
  const comAcesso = useMemo(() => contatosComAcesso(acessos, a.id), [acessos, a.id]);
  // os Contatos não abriram e ninguém escreveu nada: o contato fica como está
  const semLer = !pessoa.contatos.data && !d.whatsapp.trim() && !d.email.trim();
  const corrigir = useMutation({
    mutationFn: () => api.portalAdmin.corrigirAcesso(a.id, { nome: d.nome.trim(), login: login.trim(), contato: semLer ? undefined : pessoa.pedido, supervisor }),
    onSuccess: () => { void depoisDoContato(); toast.push('ok', 'Acesso corrigido'); onClose(); },
  });
  return (
    <Modal open onClose={onClose} titulo="Corrigir o acesso" largura="max-w-lg" rodape={<>
      <button className="btn-ghost" onClick={onClose}>Cancelar</button>
      <button className="btn-primary" form="form-corrigir-acesso" disabled={!pessoa.pronta || corrigir.isPending}>{corrigir.isPending ? <Spinner className="text-white" /> : 'Salvar'}</button>
    </>}>
      <form id="form-corrigir-acesso" onSubmit={(e) => { e.preventDefault(); if (pessoa.pronta) corrigir.mutate(); }} className="flex flex-col gap-3">
        <CamposDaPessoa d={d} pessoa={pessoa} cliente={cliente} comAcesso={comAcesso} nenhum="Nenhum destes" nomeFica onChange={setD} />
        <CampoSupervisor valor={supervisor} onChange={setSupervisor} semNenhum={semSupervisor(acessos, a.clienteId)} />
        <Campo label="Login" dica="Trocar o login muda o que a pessoa digita para entrar (a senha continua a mesma)."><input className="input font-mono" id="acesso-login" autoCapitalize="none" spellCheck={false} value={login} onChange={(e) => setLogin(e.target.value)} /></Campo>
        {corrigir.error && <p className="text-bad text-[13.5px]" role="alert">{mensagemErro(corrigir.error)}</p>}
      </form>
    </Modal>
  );
}

/** Por onde os avisos chegam na pessoa: o WhatsApp e o e-mail (o que é o próprio login já está embaixo do nome). Sem WhatsApp, o atalho para pôr. */
function PorOndeRecebe({ a, onPor }: { a: AcessoPortal; onPor?: () => void }) {
  const falta = acessosSemWhatsApp([a]).length > 0;
  return (
    <>
      {a.whatsapp ? <div className="tnum whitespace-nowrap">{telefoneLegivel(a.whatsapp)}</div>
        : !falta ? <span className="text-muted">—</span>
          : <div className="flex items-center gap-1.5 whitespace-nowrap"><Chip tone="signal">sem WhatsApp</Chip>{onPor && <button type="button" className="link text-[12.5px]" onClick={onPor} aria-label={`Pôr o WhatsApp de ${a.nome}`}>Pôr</button>}</div>}
      {a.email && a.email !== a.login && <div className="text-[12.5px] text-muted truncate max-w-[165px]" title={a.email}>{a.email}</div>}
    </>
  );
}

/** A senha guardada: o olho mostra por alguns segundos (e fica registrado na auditoria). */
function SenhaDoAcesso({ a }: { a: AcessoPortal }) {
  const toast = useToast();
  const [senha, setSenha] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const ver = useMutation({
    mutationFn: () => api.portalAdmin.verSenhaDoAcesso(a.id),
    onSuccess: (r) => {
      setSenha(r.senha);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setSenha(null), r.visivelPorSegundos * 1000);
    },
    onError: (e) => toast.push('erro', mensagemErro(e)),
  });
  if (a.situacao === 'sem_senha') return <span className="text-muted">—</span>;
  if (!a.senhaGuardada) return <span className="text-[12.5px] text-muted" title="Criada pela própria pessoa, pelo convite do 1.8: não fica guardada. Para passar uma senha, troque.">criada pela pessoa</span>;
  if (senha) {
    return (
      <span className="inline-flex items-center gap-1">
        <code className="font-mono text-[13px] bg-surface-2 border border-line rounded px-1.5 py-0.5 select-all">{senha}</code>
        <button type="button" className="btn-ghost btn-sm px-1.5" title="Copiar" aria-label="Copiar a senha" onClick={() => { void navigator.clipboard?.writeText(senha).then(() => toast.push('ok', 'Senha copiada')).catch(() => {}); }}><Copy size={13} /></button>
        <button type="button" className="btn-ghost btn-sm px-1.5" title="Esconder" aria-label="Esconder a senha" onClick={() => setSenha(null)}><EyeOff size={13} /></button>
      </span>
    );
  }
  return (
    <button type="button" className="btn-ghost btn-sm" onClick={() => ver.mutate()} disabled={ver.isPending} title="Ver a senha (fica registrado na auditoria)">
      <span className="font-mono tracking-widest text-muted">••••••</span> {ver.isPending ? <Spinner /> : <Eye size={14} />}
    </button>
  );
}

/**
 * A lista de acessos. Com `clienteId`: os de um cliente (a aba Portal da ficha), com o aviso de
 * quando ele está fora da base. Sem: os de todos, com a coluna do cliente e a busca.
 */
export function AcessosDoPortal({ clienteId, clienteNome }: { clienteId?: string; clienteNome?: string }) {
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const pode = can('portal.access');
  const [busca, setBusca] = useState('');
  const [dando, setDando] = useState(false);
  const [pronto, setPronto] = useState<Pronto | null>(null);
  const [trocando, setTrocando] = useState<AcessoPortal | null>(null);
  const [corrigindo, setCorrigindo] = useState<AcessoPortal | null>(null);
  const [bloqueando, setBloqueando] = useState<AcessoPortal | null>(null);

  const doCliente = useQuery({ queryKey: ['portal-admin', 'acessos', 'cliente', clienteId], queryFn: () => api.portalAdmin.acessosDoCliente(clienteId!), enabled: !!clienteId });
  const todos = useQuery({ queryKey: ['portal-admin', 'acessos', 'todos'], queryFn: () => api.portalAdmin.acessos(), enabled: !clienteId });
  const q = clienteId ? doCliente : todos;
  const lista = (clienteId ? doCliente.data?.acessos : todos.data) ?? [];
  // quem está sem WhatsApp, para completar (o Quem viu dos avisos abre a lista já assim, com `?sem=whatsapp`)
  const semWhatsApp = acessosSemWhatsApp(lista);
  const soSem = sp.get('sem') === 'whatsapp' && semWhatsApp.length > 0;
  const mostrarSoSem = (v: boolean) => { const n = new URLSearchParams(sp); if (v) n.set('sem', 'whatsapp'); else n.delete('sem'); setSp(n, { replace: true }); };
  const termo = busca.trim().toLowerCase();
  const daLista = soSem ? semWhatsApp : lista;
  const visiveis = termo ? daLista.filter((a) => `${a.nome} ${a.login} ${a.cliente} ${a.email ?? ''} ${a.supervisor ? 'supervisor' : ''}`.toLowerCase().includes(termo)) : daLista;

  const bloquear = useMutation({
    mutationFn: (v: { a: AcessoPortal; bloquear: boolean }) => api.portalAdmin.bloquear(v.a.id, v.bloquear),
    onSuccess: (_r, v) => { void qc.invalidateQueries({ queryKey: ['portal-admin', 'acessos'] }); setBloqueando(null); toast.push('ok', v.bloquear ? `${v.a.nome} não entra mais no portal` : `${v.a.nome} pode entrar de novo`); },
    onError: (e) => toast.push('erro', mensagemErro(e)),
  });

  const fora = clienteId && doCliente.data && !doCliente.data.naBase;
  // com pouca largura, as ações ficam só com o desenho (o nome aparece ao passar o mouse), e a tabela cabe
  const escrito = clienteId ? 'max-xl:hidden' : 'max-2xl:hidden';
  return (
    <div className="flex flex-col gap-3">
      {clienteId && (
        <div className="card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <ShieldCheck size={22} className="text-accent shrink-0" />
          <p className="text-[13.5px] text-ink-2 flex-1">
            Cada pessoa entra com o <b>login e a senha que você cria aqui</b> (o login pode ser o e-mail dela ou um nome, como maria.souza) e vê os
            tutoriais. Os avisos chegam no WhatsApp e no e-mail dela, que são os dos Contatos. A senha fica guardada: dá para ver e trocar quando a pessoa esquecer. Se o cliente sair da base, o acesso cai sozinho.
          </p>
          {pode && <button className="btn-primary shrink-0" onClick={() => setDando(true)} disabled={!!fora}><UserPlus size={15} /> Dar acesso</button>}
        </div>
      )}
      {fora && (
        <div className="card border-signal bg-signal-soft p-3 flex gap-2 text-[13.5px]" role="status">
          <AlertTriangle size={16} className="text-signal shrink-0 mt-0.5" />
          <span>Ninguém deste cliente entra no portal agora: {doCliente.data!.motivo ?? 'ele está fora da base'}. Os acessos ficam guardados e voltam a valer sozinhos se ele voltar.</span>
        </div>
      )}
      {!clienteId && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-[220px] max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input pl-9" placeholder="Procurar por nome, login, cliente ou “supervisor”" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          {pode && <button className="btn-primary ml-auto" onClick={() => setDando(true)}><UserPlus size={15} /> Dar acesso</button>}
        </div>
      )}
      {!clienteId && (
        // decisão 0044: a equipe usa o próprio login do Gestor no portal
        <p className="text-[12.5px] text-muted -mt-1">Os acessos são das pessoas dos clientes. A equipe não precisa de acesso aqui: entra no portal com o e-mail e a senha do Gestor.</p>
      )}

      {semWhatsApp.length > 0 && (
        <p className="text-[13px] text-ink-2" id="acessos-sem-whatsapp" role="status">
          {soSem ? <>Só {semWhatsApp.length === 1 ? 'o acesso' : `os ${semWhatsApp.length} acessos`} sem WhatsApp. </>
            : <>{semWhatsApp.length === 1 ? <><b>1 acesso</b> está sem WhatsApp e não recebe</> : <><b>{semWhatsApp.length} acessos</b> estão sem WhatsApp e não recebem</>} os avisos por lá. </>}
          <button type="button" className="link" onClick={() => mostrarSoSem(!soSem)}>{soSem ? 'Ver todos' : semWhatsApp.length === 1 ? 'Ver qual' : 'Ver só esses'}</button>
        </p>
      )}

      {q.isLoading ? <Carregando /> : q.isError ? <p className="text-bad text-sm">{mensagemErro(q.error)}</p> : !visiveis.length ? (
        <Vazio titulo={termo ? `Ninguém com “${busca}”` : 'Ninguém tem acesso ainda'}
          texto={clienteId ? 'Dê acesso às pessoas do cliente que vão usar o portal (a recepção, o gestor, o TI).' : 'O acesso sai da ficha do cliente (aba Portal) ou do botão “Dar acesso”.'} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr>
              <th>Pessoa</th>{!clienteId && <th>Cliente</th>}<th>WhatsApp e e-mail</th><th>Situação</th>{pode && <th>Senha</th>}<th>Último acesso</th>{pode && <th className="!text-right">Ações</th>}
            </tr></thead>
            <tbody>
              {visiveis.map((a) => (
                <tr key={a.id}>
                  <td className="min-w-[165px]"><div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5"><span className="font-semibold">{a.nome}</span>{a.supervisor && <Chip tone="turquesa" title="Recebe e vê também o que é só para supervisores">Supervisor</Chip>}</div><div className="text-[12.5px] text-muted font-mono break-all">{a.login}</div></td>
                  {!clienteId && <td className="min-w-[125px]"><Link className="link" to={`/clientes/${a.clienteId}?aba=portal`}>{a.cliente}</Link></td>}
                  <td><PorOndeRecebe a={a} onPor={pode ? () => setCorrigindo(a) : undefined} /></td>
                  <td><ChipAcesso a={a} /></td>
                  {pode && <td className="whitespace-nowrap"><SenhaDoAcesso a={a} /></td>}
                  <td className="text-[13px] whitespace-nowrap" title={a.ultimoAcesso ? data(a.ultimoAcesso, true) : undefined}>
                    {a.ultimoAcesso ? <>{relativo(a.ultimoAcesso)}<div className="text-[12.5px] text-muted">{a.acessos} {a.acessos === 1 ? 'vez' : 'vezes'}</div></> : <span className="text-muted">nunca entrou</span>}
                  </td>
                  {pode && (
                    <td className="text-right whitespace-nowrap">
                      {a.situacao !== 'bloqueado' && a.situacao !== 'fora_da_base' && (
                        <button className="btn-ghost btn-sm" onClick={() => setTrocando(a)} title={a.situacao === 'sem_senha' ? 'Criar a senha e passar para a pessoa' : 'Trocar a senha: a pessoa esqueceu (a atual deixa de valer)'} aria-label={`${a.situacao === 'sem_senha' ? 'Definir' : 'Trocar'} a senha de ${a.nome}`}>
                          <KeyRound size={14} /> {a.situacao === 'sem_senha' ? 'Definir a senha' : <span className={escrito}>Trocar a senha</span>}
                        </button>
                      )}
                      <button className="btn-ghost btn-sm" onClick={() => setCorrigindo(a)} title="Corrigir o nome, o login, o WhatsApp, o e-mail ou se é supervisor" aria-label={`Corrigir o acesso de ${a.nome}`}><Pencil size={14} /></button>
                      {a.situacao === 'bloqueado'
                        ? <button className="btn-ghost btn-sm text-ok" onClick={() => bloquear.mutate({ a, bloquear: false })}>Desbloquear</button>
                        : <button className="btn-ghost btn-sm text-bad" onClick={() => setBloqueando(a)} title="Bloquear: a pessoa saiu da empresa e não entra mais" aria-label={`Bloquear o acesso de ${a.nome}`}><Ban size={14} /> <span className={escrito}>Bloquear</span></button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dando && <DarAcesso cliente={clienteId ? { id: clienteId, nome: clienteNome ?? 'o cliente' } : undefined} acessos={lista} onClose={() => setDando(false)} onPronto={(p) => { setDando(false); setPronto(p); }} />}
      {trocando && <TrocarSenha a={trocando} onClose={() => setTrocando(null)} onPronto={(p) => { setTrocando(null); setPronto(p); }} />}
      <AcessoPronto pronto={pronto} onClose={() => setPronto(null)} />
      {corrigindo && <CorrigirAcesso a={corrigindo} acessos={lista} onClose={() => setCorrigindo(null)} />}
      <Confirmar open={!!bloqueando} onClose={() => setBloqueando(null)} onConfirm={() => bloqueando && bloquear.mutate({ a: bloqueando, bloquear: true })} loading={bloquear.isPending}
        perigoso titulo="Bloquear o acesso" botao="Bloquear"
        texto={<>{bloqueando?.nome} sai do portal na hora (se estiver com ele aberto, cai) e não entra mais. Os outros acessos de {bloqueando?.cliente} continuam. Dá para desbloquear depois.</>} />
    </div>
  );
}
