/**
 * Portal do cliente (Patch 1.8): entrar.
 *
 * Cada pessoa do cliente entra com o login e a senha que o suporte criou (1.9, decisão 0045: o
 * login é o e-mail dela ou um nome, como "maria.souza"). Esqueceu a senha? O suporte vê ou troca.
 * Chegou por um link de tutorial ou de aviso sem estar logado? Depois de entrar, cai direto nele
 * (`?volta=`). Quem veio pelo link de um aviso (2.6.6) lê que é para isso, e tem ali o pedido de acesso: ele foi para todos os
 * contatos da empresa, e muita gente ainda não tem login. O link de convite do 1.8 saiu: quem abrir um antigo é mandado falar com o suporte.
 *
 * A equipe entra aqui com o e-mail e a senha do Gestor (1.9, decisão 0044); quem usa o código de 6
 * dígitos lá digita o código aqui também (a segunda etapa, como no Gestor).
 *
 * A cara (2.5): a faixa azul-marinho da marca de um lado (em cima, no celular) e o formulário do outro.
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, LockKeyhole } from 'lucide-react';
import { api, IS_DEMO } from '../api/index.js';
import { ApiError, type EuPortal } from '../api/types.js';
import { mensagemErro, Spinner } from '../components/ui/index.js';
import { LogoIngline } from '../components/Marca.js';
import { BotaoSuporte, CampoSenha, ContatoDoSuporte, useEu, useSobre, useTituloDaAba } from './comum.js';
import { Petala } from './pecas.js';

/** Para onde ir depois de entrar: só endereço do próprio portal (nunca um site de fora). */
export function destinoSeguro(volta: string | null): string {
  return volta && /^\/portal(\/|$|\?)/.test(volta) && !volta.startsWith('//') ? volta : '/portal';
}

/**
 * A moldura das telas de fora (entrar, o convite antigo): a faixa da marca com o nome do portal — ao lado, no computador; em
 * cima, no celular — e o formulário.
 */
function TelaDeFora({ titulo, children, rodape }: { titulo: string; children: ReactNode; rodape?: ReactNode }) {
  return (
    <div className="min-h-full flex flex-col lg:flex-row bg-bg">
      <div className="p-faixa px-6 pt-9 pb-10 lg:p-14 lg:w-[44%] lg:max-w-[620px] lg:min-h-full flex flex-col rounded-b-[28px] lg:rounded-none" id="portal-entrada-faixa">
        <Petala tamanho={260} giro={16} opacidade={0.5} className="lg:hidden" style={{ right: -96, top: -76 }} />
        <Petala tamanho={520} giro={14} opacidade={0.6} className="hidden lg:block" style={{ right: -150, bottom: -90 }} />
        <Petala tamanho={240} giro={160} opacidade={0.24} className="hidden lg:block" style={{ left: -70, top: 150 }} />
        {/* a logo com o nome na faixa (08/12) */}
        <LogoIngline altura={40} fundoEscuro className="self-start" />
        <p className="p-titulo mt-5 lg:mt-auto lg:!text-[38px] lg:!leading-[42px] max-w-[14ch]">{titulo}</p>
        <p className="p-faixa-texto mt-2 text-[15.5px] leading-[24px] max-w-[38ch]">Passo a passo, vídeos e manuais dos produtos da sua empresa, e o suporte por perto.</p>
      </div>
      <div className="flex-1 flex flex-col items-center lg:justify-center px-4 py-7 lg:py-10">
        <div className="w-full max-w-[420px]">
          {/* a logo da Ingline acima da caixa (08/12); no celular a faixa, logo acima, já mostra a logo com o nome */}
          <div className="hidden lg:flex justify-center mb-8" id="portal-entrada-logo"><LogoIngline altura={44} /></div>
          {children}
          {rodape}
        </div>
      </div>
    </div>
  );
}

export function Entrar() {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const sobre = useSobre();
  const eu = useEu();
  const destino = destinoSeguro(sp.get('volta'));
  const suspenso = sp.get('suspenso') === '1';
  const peloAviso = destino.startsWith('/portal/aviso/');
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [esqueci, setEsqueci] = useState(false);
  // a equipe que usa o código de 6 dígitos no Gestor: depois da senha, o código
  const [etapa, setEtapa] = useState<'senha' | 'codigo'>('senha');
  const [codigo, setCodigo] = useState('');
  const titulo = sobre.data?.titulo ?? 'Central de ajuda';
  useTituloDaAba('Entrar', titulo);

  const entrou = (r: EuPortal) => {
    qc.removeQueries({ queryKey: ['portal'] });
    qc.setQueryData(['portal', 'eu'], r);
    navigate(destino, { replace: true });
  };
  const entrar = useMutation({
    mutationFn: () => api.portal.entrar(login.trim(), senha),
    onSuccess: (r) => { if ('precisaCodigo' in r) { setCodigo(''); setEtapa('codigo'); } else entrou(r); },
  });
  const confirmar = useMutation({
    mutationFn: () => api.portal.entrarComCodigo(login.trim(), senha, codigo.trim()),
    onSuccess: entrou,
    onError: () => setCodigo(''),
  });
  // a sessão que caiu continua com os dados antigos guardados: só volta se a conferência de agora passou
  if (eu.data && !eu.isError && !entrar.isPending && !confirmar.isPending) return <Navigate to={destino} replace />;

  const enviar = (e: FormEvent) => { e.preventDefault(); entrar.mutate(); };
  const erro = entrar.error;
  const mensagemEsqueci = `Olá! Esqueci a minha senha da ${titulo}.${login.trim() ? ` Meu login é ${login.trim()}.` : ''}`;

  if (etapa === 'codigo') {
    const voltar = () => { setEtapa('senha'); setSenha(''); setCodigo(''); entrar.reset(); confirmar.reset(); };
    const erroDoCodigo = confirmar.error;
    return (
      <TelaDeFora titulo={titulo}>
        <form onSubmit={(e) => { e.preventDefault(); confirmar.mutate(); }} className="p-superficie p-5 sm:p-7 flex flex-col gap-4">
          <div>
            <h1 className="p-subtitulo">Código de verificação</h1>
            <p className="p-miudo mt-1">Abra o aplicativo de autenticação no celular e digite os 6 dígitos da conta <b className="text-ink-2">Ingline Gestão</b> — o mesmo código de entrar no Gestor.</p>
          </div>
          <div>
            <label className="label" htmlFor="portal-codigo">Código</label>
            <input id="portal-codigo" className="input py-2.5 font-mono text-center text-lg tracking-[0.35em]" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={11}
              value={codigo} onChange={(e) => setCodigo(e.target.value)} required autoFocus />
            <p className="text-muted text-[12px] mt-1.5">Sem o celular à mão? Use um dos códigos de recuperação que você guardou.</p>
          </div>
          {erroDoCodigo && (
            <div className="text-bad text-[13.5px] flex gap-1.5" role="alert">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{erroDoCodigo instanceof ApiError && erroDoCodigo.status === 429 ? 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.' : mensagemErro(erroDoCodigo)}</span>
            </div>
          )}
          <button className="btn-primary w-full py-2.5 text-[15px]" disabled={confirmar.isPending || codigo.trim().length < 6}>{confirmar.isPending ? <Spinner className="text-white" /> : <>Confirmar <ArrowRight size={16} /></>}</button>
          <button type="button" className="btn-ghost btn-sm self-center" onClick={voltar}>Voltar</button>
        </form>
      </TelaDeFora>
    );
  }

  return (
    <TelaDeFora titulo={titulo} rodape={IS_DEMO && <DicaDaPrevia />}>
      {suspenso && !erro && (
        <div className="rounded-2xl border border-bad bg-bad-soft p-3.5 mb-3 flex gap-2 text-[14.5px]" role="alert">
          <AlertTriangle size={17} className="text-bad shrink-0 mt-0.5" />
          <span>Seu acesso ao portal está suspenso. Fale com o suporte da Ingline.</span>
        </div>
      )}
      <form onSubmit={enviar} className="p-superficie p-5 sm:p-7 flex flex-col gap-4" id="portal-entrar">
        <div>
          <h1 className="p-subtitulo">{peloAviso ? 'Entre para ver o aviso' : 'Entrar'}</h1>
          <p className="p-miudo mt-1">Com o login e a senha que o suporte da Ingline criou para você.{peloAviso ? ' O aviso abre em seguida.' : ''}</p>
        </div>
        <div>
          <label className="label" htmlFor="portal-login">Login</label>
          {/* o login pode ser o e-mail ou um nome ("maria.souza"): texto livre, sem a primeira letra maiúscula do celular */}
          <input id="portal-login" className="input py-2.5 text-[15px]" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={login} onChange={(e) => setLogin(e.target.value)} required autoFocus />
        </div>
        <CampoSenha id="portal-senha" rotulo="Senha" valor={senha} onChange={setSenha} autoComplete="current-password" />
        {erro && (
          <div className="text-bad text-[13.5px] flex gap-1.5" role="alert">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>{erro instanceof ApiError && erro.status === 429 ? 'Muitas tentativas seguidas. Espere um minuto e tente de novo.' : mensagemErro(erro)}</span>
          </div>
        )}
        <button className="btn-primary w-full py-2.5 text-[15px]" disabled={entrar.isPending}>{entrar.isPending ? <Spinner className="text-white" /> : <>Entrar <ArrowRight size={16} /></>}</button>
        {peloAviso && !esqueci && (
          <div className="rounded-2xl bg-surface-2 p-4 text-[14px] text-ink-2 flex flex-col gap-2.5" id="portal-pedir-acesso">
            <p><b className="text-ink">Ainda não tem login?</b> Peça ao suporte: ele cria o seu, e este mesmo link passa a abrir o aviso.</p>
            <BotaoSuporte sobre={sobre.data} mensagem="Olá! Recebi um aviso da Ingline e ainda não tenho acesso ao portal do cliente. Pode criar o meu login?" className="btn-secondary btn-sm self-start">Pedir o meu acesso</BotaoSuporte>
          </div>
        )}
        <button type="button" className="link text-[14px] font-semibold self-center min-h-[44px]" onClick={() => setEsqueci((v) => !v)} aria-expanded={esqueci}>{peloAviso ? 'Esqueci a senha' : 'Esqueci a senha ou não tenho acesso'}</button>
        {esqueci && (
          <div className="rounded-2xl bg-surface-2 p-4 text-[14px] text-ink-2 flex flex-col gap-2.5">
            <p>Fale com o suporte: ele vê a sua senha ou cria uma nova para você. Para ganhar acesso é o mesmo caminho: o suporte cria o seu login e a sua senha.</p>
            <BotaoSuporte sobre={sobre.data} mensagem={mensagemEsqueci} className="btn-secondary btn-sm self-start">Pedir pelo WhatsApp</BotaoSuporte>
            <ContatoDoSuporte sobre={sobre.data} />
          </div>
        )}
      </form>
      {!esqueci && <ContatoDoSuporte sobre={sobre.data} className="justify-center mt-4" />}
    </TelaDeFora>
  );
}

/** Na prévia: com quem entrar, e o que cada um mostra. */
function DicaDaPrevia() {
  const conta = (login: string, quem: string) => <li><span className="font-mono text-[12px] text-ink">{login}</span>: {quem}</li>;
  return (
    <div className="mt-4 rounded-2xl border border-signal bg-surface p-4 text-[13px] leading-[19px] text-ink-2" id="portal-dica-da-previa">
      <div className="font-semibold text-signal mb-1">Prévia de demonstração</div>
      <p>A senha de todos é <span className="font-mono">demo</span>. Cada pessoa vê só o que é da empresa dela:</p>
      <ul className="mt-1.5 flex flex-col gap-1">
        {conta('maria@clinicaaurora.com.br', 'Clínica Aurora, com um chamado aberto pelo portal, uma implantação andando (com o formulário para preencher) e um aviso de manutenção')}
        {conta('recepcao.aurora', 'a recepção da Clínica Aurora, com um login que não é e-mail')}
        {conta('carlos@hvaleverde.org.br', 'Hospital Vale Verde (LinePBX, LineReports, FOP2 e Omniboard)')}
        {conta('fernanda@oticavisaoclara.com.br', 'Ótica Visão Clara, com a implantação concluída: clique nas fases para ver as datas e o que foi feito')}
        {conta('pedro@centralfarma.com.br', 'cliente que saiu da base: o acesso cai sozinho')}
      </ul>
      <p className="mt-1.5">A equipe entra com o <b>mesmo login do Gestor</b> (<span className="font-mono text-[12px] text-ink">admin@gestor.local</span>, <span className="font-mono text-[12px] text-ink">tecnico@gestor.local</span>…) e vê todos os tutoriais; os chamados, a implantação e a empresa são de cada cliente.</p>
      <p className="mt-1.5">O acesso (o login e a senha que o suporte cria) sai da ficha do cliente, aba <b>Portal</b>, no <Link className="link" to="/clientes">Gestor</Link>. Os avisos e o que o portal mostra ficam em <Link className="link" to="/portal-do-cliente?aba=avisos">Base dos clientes</Link>.</p>
    </div>
  );
}

/**
 * O link de convite do 1.8 (`/portal/convite/…`): saiu no 1.9, quando o suporte passou a criar o
 * login e a senha. Quem abrir um link antigo vê o caminho novo.
 */
export function ConviteAntigo() {
  const sobre = useSobre();
  const titulo = sobre.data?.titulo ?? 'Central de ajuda';
  useTituloDaAba('Acesso', titulo);
  return (
    <TelaDeFora titulo={titulo}>
      <div className="p-superficie p-5 sm:p-7 flex flex-col gap-3">
        <span className="p-azulejo p-azulejo-claro" aria-hidden><LockKeyhole size={20} /></span>
        <h1 className="p-subtitulo">Este link não é mais usado</h1>
        <p className="p-texto">Agora o suporte cria o seu login e a sua senha e manda para você. Se já recebeu, é só entrar; se não, peça ao suporte.</p>
        <div className="flex flex-wrap gap-2 mt-1">
          <Link to="/portal/entrar" className="btn-primary">Entrar</Link>
          <BotaoSuporte sobre={sobre.data} mensagem={`Olá! Preciso do meu login e da minha senha da ${titulo}.`} className="btn-secondary">Pedir ao suporte</BotaoSuporte>
        </div>
        <ContatoDoSuporte sobre={sobre.data} />
      </div>
    </TelaDeFora>
  );
}
