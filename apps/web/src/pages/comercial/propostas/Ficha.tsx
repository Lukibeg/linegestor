/**
 * A ficha de uma proposta do Comercial (Patch 2.6, decisão 0072): a ficha de proposta do Luan, dentro do Gestão. O pedido
 * dele (11/12): "você vai fazer como se fosse uma aba de preenchimento. Eu que vou preencher o nome da proposta". Os mesmos
 * campos, as mesmas contas e os mesmos avisos da ficha (`montarProposta`, no pacote comum); o resumo fica do lado, e o
 * Gerar manda a ficha para o gerador no servidor (o script e os modelos de sempre, sem mudar nada) e guarda cada versão.
 *
 * O número é o nome: a proposta nasce quando ele é escrito, e daí em diante salva sozinha. Ligada a uma negociação, o PDF
 * de cada versão nova vai para o card dela.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Bot, Check, Download, Eye, FileText, Link2, Trash2, Unlink, WandSparkles } from 'lucide-react';
import {
  cnpjNaMascara, dicaDoValor, fichaNova, FichaDaPropostaSchema, hojeNaFicha, montarProposta,
  type ArquivoDaProposta, type FichaDaProposta, type Proposta, type VersaoDaProposta,
} from '@gestor/shared';
import { api, IS_DEMO, logoSrc } from '../../../api/index.js';
import { ApiError } from '../../../api/types.js';
import { Pagina } from '../../../components/layout/AppShell.js';
import { Abas, Carregando, Confirmar, Modal, Spinner, Vazio, useToast } from '../../../components/ui/index.js';
import { estadoDaConversa, linhasDoResumo, mesclarPreenchimento, textoDaEtapaDoGerar } from './logica.js';
import { ConversaComIa, chaveDaConversa } from './Conversa.js';
import { JanelaDeLigar } from './Ligar.js';
import { Marcar, SecaoDoEmail } from './Email.js';
import { CHAVE_DAS_PROPOSTAS, ChipDaNegociacaoDaProposta, SemOComercialNasPropostas, enderecoParaBaixar, erroDasPropostas, quandoDaProposta, tamanhoDoArquivo, usePermissoesDasPropostas } from './comum.js';

const LeitorDePdf = lazy(() => import('../../../components/LeitorDePdf.js'));
const ESPERA_PARA_SALVAR = 1200;
const OPERADORAS = ['Algar Telecom', 'Claro', 'Embratel', 'Oi', 'TIM', 'Vivo'];
const normal = (f: unknown) => FichaDaPropostaSchema.parse(f);

export function PropostaTela() {
  const { id = 'nova' } = useParams();
  const pode = usePermissoesDasPropostas();
  const nova = id === 'nova';
  const q = useQuery({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'proposta', id], queryFn: () => api.propostas.ler(id), enabled: pode.ver && !nova });
  if (!pode.ver) return <SemOComercialNasPropostas />;
  if (nova && !pode.trabalhar) return <Vazio titulo="Só lendo" texto="Para criar propostas, a pessoa precisa do Comercial e de trabalhar os chamados (o card da negociação recebe o PDF)." />;
  if (!nova && q.isLoading) return <Carregando />;
  if (!nova && (q.isError || !q.data)) {
    const sumiu = q.error instanceof ApiError && q.error.status === 404;
    return <Vazio titulo={sumiu ? 'Essa proposta não existe mais' : 'Não deu para abrir a proposta'} texto={sumiu ? 'Ela pode ter ido para a lixeira.' : erroDasPropostas(q.error)}
      acao={<Link to="/comercial/propostas" className="btn-secondary">Ver as propostas</Link>} />;
  }
  // a mesma chave nas duas: ao nascer (nova → o id), a tela continua a mesma, com o que está sendo digitado
  return <Editor key="ficha" inicial={nova ? null : q.data!} podeMexer={pode.trabalhar} />;
}

type Estado = { tipo: 'ok' | 'salvando' | 'erro'; quando?: Date; erro?: string };

function Editor({ inicial, podeMexer }: { inicial: Proposta | null; podeMexer: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  const [ficha, setFicha] = useState<FichaDaProposta>(() => (inicial ? normal(inicial.ficha) : fichaNova(hojeNaFicha())));
  const [proposta, setProposta] = useState<Proposta | null>(inicial);
  const [salvo, setSalvo] = useState(() => (inicial ? JSON.stringify(normal(inicial.ficha)) : ''));
  const [estado, setEstado] = useState<Estado>({ tipo: 'ok' });
  const [ligando, setLigando] = useState(false);
  const [desligar, setDesligar] = useState(false);
  const [lixeira, setLixeira] = useState(false);
  const [vendo, setVendo] = useState<ArquivoDaProposta | null>(null);
  const [aba, setAba] = useState<'ficha' | 'conversa'>('ficha');
  const [preenchendo, setPreenchendo] = useState(false);
  const [preenchidos, setPreenchidos] = useState<string[]>([]);
  const agora = JSON.stringify(ficha);
  const m = useMemo(() => montarProposta(ficha, hojeNaFicha()), [ficha]);
  const caixas = useMemo(() => linhasDoResumo(ficha, m), [ficha, m]);
  const temNumero = !!ficha.geral.numero.trim();
  const pendente = podeMexer && agora !== salvo && (!!proposta || temNumero);

  // ---------- salvar sozinho ----------
  const fichaRef = useRef(ficha); fichaRef.current = ficha;
  const propostaRef = useRef(proposta); propostaRef.current = proposta;
  const salvoRef = useRef(salvo); salvoRef.current = salvo;
  const voo = useRef<Promise<boolean> | null>(null);
  const montado = useRef(true);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);
  const depois = useCallback((p: Proposta) => {
    qc.setQueryData([...CHAVE_DAS_PROPOSTAS, 'proposta', p.id], p);
    void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS, 'lista'] });
  }, [qc]);

  const salvarAgora = useCallback(async (): Promise<boolean> => {
    if (!podeMexer) return true;
    while (voo.current) await voo.current;
    const f = fichaRef.current;
    const enviada = JSON.stringify(f);
    if (enviada === salvoRef.current && propostaRef.current) return true;
    if (!propostaRef.current && !f.geral.numero.trim()) return false;
    if (montado.current) setEstado({ tipo: 'salvando' });
    const p = (async () => {
      try {
        const antes = propostaRef.current;
        const r = antes ? await api.propostas.gravar(antes.id, f) : await api.propostas.criar(f);
        salvoRef.current = enviada;
        propostaRef.current = r;
        depois(r);
        if (!montado.current) return true;
        setSalvo(enviada);
        setProposta(r);
        setEstado({ tipo: 'ok', quando: new Date() });
        if (!antes) {
          nav(`/comercial/propostas/${r.id}`, { replace: true });
          toast.push('ok', `A proposta ${r.numero} foi criada. Daqui em diante, ela salva sozinha.`);
        }
        return true;
      } catch (e) {
        if (montado.current) setEstado({ tipo: 'erro', erro: erroDasPropostas(e) });
        return false;
      }
    })();
    voo.current = p;
    try { return await p; } finally { if (voo.current === p) voo.current = null; }
  }, [podeMexer, depois, nav, toast]);

  useEffect(() => {
    if (!pendente) return;
    const t = window.setTimeout(() => { void salvarAgora(); }, ESPERA_PARA_SALVAR);
    return () => window.clearTimeout(t);
  }, [agora, pendente, salvarAgora]);
  // ao sair da tela, o que falta salvar vai junto
  useEffect(() => () => { void salvarAgora(); }, [salvarAgora]);

  // ---------- mudar a ficha ----------
  const mudar = <K extends keyof FichaDaProposta>(secao: K, d: Partial<FichaDaProposta[K]>) => setFicha((f) => ({ ...f, [secao]: { ...f[secao], ...d } }));

  // ---------- gerar ----------
  const [segundos, setSegundos] = useState(0);
  const gerar = useMutation({
    mutationFn: async () => {
      if (!(await salvarAgora())) throw new Error('A ficha não foi salva: confira o número da proposta e tente de novo.');
      return api.propostas.gerar(propostaRef.current!.id);
    },
    onSuccess: (p) => {
      setProposta(p); propostaRef.current = p; depois(p);
      if (p.negociacao) void qc.invalidateQueries({ queryKey: ['atendimento'] });
      const v = p.versoes[0]!;
      toast.push('ok', `A v${v.n} da ${p.numero} saiu${p.negociacao ? ` e foi para o card da ${p.negociacao.codigo}` : ''}.`);
      const pdf = v.arquivos.find((a) => a.tipo === 'pdf');
      if (pdf) setVendo(pdf);
    },
  });
  useEffect(() => {
    if (!gerar.isPending) { setSegundos(0); return; }
    const inicio = Date.now();
    const t = window.setInterval(() => setSegundos((Date.now() - inicio) / 1000), 250);
    return () => window.clearInterval(t);
  }, [gerar.isPending]);

  const tirarDaNegociacao = useMutation({
    mutationFn: () => api.propostas.desligar(proposta!.id),
    onSuccess: (p) => { setProposta(p); depois(p); setDesligar(false); toast.push('ok', 'A proposta saiu da negociação. Os PDFs continuam no card.'); },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });
  const apagar = useMutation({
    mutationFn: () => api.propostas.apagar(proposta!.id),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: [...CHAVE_DAS_PROPOSTAS] }); toast.push('ok', `A ${proposta!.numero} foi para a lixeira (a Administração restaura).`); nav('/comercial/propostas'); },
    onError: (e) => toast.push('erro', erroDasPropostas(e)),
  });

  const conversa = useQuery({ queryKey: chaveDaConversa(proposta?.id ?? '-'), queryFn: () => api.propostas.conversa(proposta!.id), enabled: !!proposta,
    refetchInterval: (query) => (query.state.data?.pedidos.some((x) => x.situacao === 'trabalhando') ? 3000 : false) });
  const naConversa = conversa.data?.pedidos.length ?? 0;
  const iaTrabalhando = !!estadoDaConversa(conversa.data?.pedidos ?? []).trabalhando;
  /** o Aplicar da conversa: a versão nova e, se a IA mudou a ficha, a ficha nova na tela */
  const aplicada = (p: Proposta) => {
    const f = normal(p.ficha);
    const texto = JSON.stringify(f);
    setFicha(f); fichaRef.current = f;
    setSalvo(texto); salvoRef.current = texto;
    setProposta(p); propostaRef.current = p; depois(p);
  };

  const g = ficha.geral, P = ficha.prod;
  const titulo = proposta ? `Proposta ${proposta.numero}` : 'Nova proposta';
  const desativado = !podeMexer;
  const proxima = (proposta?.versoes[0]?.n ?? 0) + 1;

  return (
    <Pagina titulo={titulo} sub={proposta ? (g.cliente.trim() || g.razao.trim() || 'Sem cliente ainda') : 'Escreva o número da proposta: ele é o nome dela, e daí em diante a ficha salva sozinha.'}
      voltar={<Link to="/comercial/propostas" className="link text-[13px] inline-flex items-center gap-1"><ArrowLeft size={14} aria-hidden /> Propostas</Link>}
      acoes={podeMexer ? <AvisoDoSalvar estado={estado} pendente={pendente} semNumero={!proposta && !temNumero} tentar={() => void salvarAgora()} /> : <span className="chip bg-surface-2 text-muted">Só lendo</span>}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div className="flex flex-col gap-4 min-w-0" id="proposta-ficha">
          {proposta && (
            <Abas<'ficha' | 'conversa'> atual={aba} onChange={setAba} abas={[
              { id: 'ficha', label: 'Ficha' },
              { id: 'conversa', label: <span className="inline-flex items-center gap-1.5"><Bot size={14} aria-hidden /> Conversa com a IA{naConversa ? <span className="chip py-0 px-1.5 text-[11px] bg-surface-2 text-muted">{naConversa}</span> : null}{iaTrabalhando && <Spinner className="h-3 w-3" />}</span> },
            ]} />
          )}
          {aba === 'conversa' && proposta ? (
            <ConversaComIa proposta={proposta} podeMexer={podeMexer} salvarAntes={salvarAgora} onAplicada={aplicada} ver={setVendo} />
          ) : (<>
          {podeMexer && (
            <div className="card p-3 flex items-center justify-between gap-3 flex-wrap" id="proposta-preencher">
              <p className="text-[13px] text-muted min-w-0 flex-1">{preenchidos.length
                ? <><b className="text-ink">A IA preencheu:</b> {preenchidos.join(', ')}. Confira antes de gerar.</>
                : 'Tem o pedido do cliente num e-mail ou numa conversa? Cole aqui e a IA preenche a ficha.'}</p>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setPreenchendo(true)} id="proposta-preencher-abrir"><WandSparkles size={14} aria-hidden /> Preencher com IA</button>
            </div>
          )}
          <fieldset disabled={desativado} className="flex flex-col gap-4 min-w-0">
            <Secao id="cli" titulo="Cliente" intro={<>Campos com <Req /> são obrigatórios.</>}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Texto id="g-numero" rotulo="Nº da proposta" obrig valor={g.numero} onChange={(v) => mudar('geral', { numero: v })} placeholder="PES.002" ajuda="O nome da proposta: vai na capa e no nome do arquivo." mono
                  erro={estado.tipo === 'erro' && /proposta/i.test(estado.erro ?? '') && /existe|número/i.test(estado.erro ?? '') ? estado.erro : undefined} autoFocus={!proposta} />
                <div>
                  <label className="label" htmlFor="g-data">Data de emissão</label>
                  <input type="date" className="input" id="g-data" value={g.data} onChange={(e) => mudar('geral', { data: e.target.value })} />
                  <p className="text-[12.5px] text-muted mt-1">Sai por extenso na proposta e no contrato.</p>
                </div>
                <Texto id="g-cliente" rotulo="Nome curto do cliente" valor={g.cliente} onChange={(v) => mudar('geral', { cliente: v })} placeholder="Padaria Estrela" ajuda="Na capa, no rodapé e na assinatura. Vazio: usa a razão social." largo />
                <Texto id="g-razao" rotulo="Razão social" obrig valor={g.razao} onChange={(v) => mudar('geral', { razao: v })} placeholder="NOME EMPRESARIAL LTDA" largo />
                <div>
                  <label className="label" htmlFor="g-cnpj">CNPJ<Req /></label>
                  <input className="input tabular-nums" id="g-cnpj" value={g.cnpj} onChange={(e) => mudar('geral', { cnpj: e.target.value })} onBlur={(e) => mudar('geral', { cnpj: cnpjNaMascara(e.target.value) })}
                    placeholder="00.000.000/0001-00" autoComplete="off" />
                  <p className="text-[12.5px] text-muted mt-1">Pode colar só os números: a máscara entra sozinha.</p>
                </div>
                <Texto id="g-end" rotulo="Endereço" obrig valor={g.endereco} onChange={(v) => mudar('geral', { endereco: v })} placeholder="Rua X, 123, Bairro, Cidade - BA, CEP 00000-000" ajuda="Com bairro, cidade, UF e CEP." largo />
                <Texto id="g-email-com" rotulo="E-mail de comunicações" valor={g.email_com} onChange={(v) => mudar('geral', { email_com: v })} placeholder="contato@cliente.com.br" tipo="email" />
                <Texto id="g-email-fin" rotulo="E-mail financeiro" valor={g.email_fin} onChange={(v) => mudar('geral', { email_fin: v })} placeholder="financeiro@cliente.com.br" ajuda="Vazio: usa o de comunicações." tipo="email" />
              </div>
            </Secao>

            <Secao id="prod" titulo="Produtos" intro="LinePBX, LineChat e SIP Trunk saem juntos na proposta da Ingline, com o contrato da Ingline. Se precisar, o SIP Trunk também gera a proposta e o contrato próprios da VoiceNet, num PDF separado.">
              <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Os produtos da proposta">
                <Produto id="p-pbx" marcado={P.pbx} onChange={(v) => mudar('prod', { pbx: v })} nome="LinePBX" sub="Ingline · ramais, call center e servidor" />
                <Produto id="p-chat" marcado={P.chat} onChange={(v) => mudar('prod', { chat: v })} nome="LineChat" sub="Ingline · licenças de atendente e canais" />
                <Produto id="p-vn" marcado={P.vn} onChange={(v) => mudar('prod', { vn: v })} nome="SIP Trunk" sub="VoiceNet · canais e DDRs" />
              </div>
            </Secao>

            {P.pbx && (
              <Secao id="pbx" titulo="LinePBX" marca="Ingline" intro="Quantidade 0 tira a linha da proposta. Sem licenças de agente, a página do LinePBX Web (call center) também sai.">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Numero id="pbx-ramais" rotulo="Licenças de ramal" obrig valor={ficha.pbx.ramais} onChange={(v) => mudar('pbx', { ramais: v })} placeholder="70" ajuda="Telefones IP e softphones." />
                  <Numero id="pbx-agentes" rotulo="Licenças de agente" valor={ficha.pbx.agentes} onChange={(v) => mudar('pbx', { agentes: v })} placeholder="0" ajuda="Call center no LinePBX Web." />
                  <Numero id="pbx-servidores" rotulo="Servidores em nuvem" valor={ficha.pbx.servidores} onChange={(v) => mudar('pbx', { servidores: v })} placeholder="1" ajuda="Dedicado, na Vultr em São Paulo." />
                </div>
                <Sub>Equipamentos em comodato</Sub>
                <Marcar id="pbx-comodato" marcado={ficha.pbx.comodato} onChange={(v) => mudar('pbx', { comodato: v })}>Telefones IP, headsets e gateways em comodato</Marcar>
                <p className="text-[12.5px] text-muted -mt-1">Desmarcado, os equipamentos saem da proposta. Marcado e sem quantidades, a proposta cita os três tipos, sem número.</p>
                {ficha.pbx.comodato && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Numero id="pbx-eq-tel" rotulo="Telefones IP" valor={ficha.pbx.eq_tel} onChange={(v) => mudar('pbx', { eq_tel: v })} placeholder="opcional" />
                    <Numero id="pbx-eq-head" rotulo="Headsets" valor={ficha.pbx.eq_head} onChange={(v) => mudar('pbx', { eq_head: v })} placeholder="opcional" />
                    <Numero id="pbx-eq-gw" rotulo="Gateways" valor={ficha.pbx.eq_gw} onChange={(v) => mudar('pbx', { eq_gw: v })} placeholder="opcional" />
                  </div>
                )}
                <Sub>Mensalidade</Sub>
                <Mensalidade id="pbx" s={ficha.pbx} mudar={(d) => mudar('pbx', d)} cheio="1.900,00" />
              </Secao>
            )}

            {P.chat && (
              <Secao id="chat" titulo="LineChat" marca="Ingline" intro="Cada canal de atendimento pode ser WhatsApp oficial, WhatsApp não oficial, WebChat, Instagram ou Messenger.">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Numero id="chat-licencas" rotulo="Licenças de atendente" obrig valor={ficha.chat.licencas} onChange={(v) => mudar('chat', { licencas: v })} placeholder="10" />
                  <Numero id="chat-canais" rotulo="Canais de atendimento" valor={ficha.chat.canais} onChange={(v) => mudar('chat', { canais: v })} placeholder="1" ajuda="Vazio: 1 canal." />
                </div>
                <Sub>Mensalidade</Sub>
                <Mensalidade id="chat" s={ficha.chat} mudar={(d) => mudar('chat', d)} cheio="1.490,00" />
              </Secao>
            )}

            {(P.pbx || P.chat) && (
              <Secao id="ativ" titulo="Ativação do Sistema" marca="Ingline" intro="Cobrada uma vez. Cobre a montagem, a configuração e a ativação dos sistemas da proposta (e do tronco SIP, se houver), com treinamento ilimitado e, com LinePBX, a instalação dos equipamentos.">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Valor id="ativ-cheio" rotulo="Valor cheio" obrig valor={ficha.ativ.cheio} onChange={(v) => mudar('ativ', { cheio: v })} modo="std" placeholder="5.000,00" />
                  <div>
                    {!ficha.ativ.isento && <Valor id="ativ-final" rotulo="Valor com desconto" valor={ficha.ativ.final} onChange={(v) => mudar('ativ', { final: v })} modo="ing" placeholder="opcional" ajuda="Vazio: cobra o valor cheio." />}
                    <div className={ficha.ativ.isento ? 'pt-6' : 'mt-1'}><Marcar id="ativ-isento" marcado={ficha.ativ.isento} onChange={(v) => mudar('ativ', { isento: v })}>Isentar a ativação</Marcar></div>
                    {ficha.ativ.isento && <p className="text-[12.5px] text-muted">Na proposta, o valor cheio sai riscado e a ativação como isenta.</p>}
                  </div>
                  {!ficha.ativ.isento && <Numero id="ativ-parc" rotulo="Parcelas" valor={ficha.ativ.parcelas} onChange={(v) => mudar('ativ', { parcelas: v })} placeholder="1" ajuda="1 = parcela única." />}
                </div>
              </Secao>
            )}

            {P.vn && (
              <Secao id="vn" titulo="SIP Trunk" marca="VoiceNet" intro="Entra como solução na proposta da Ingline, com página própria e uma linha na tabela de mensalidades, somada ao total.">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Numero id="vn-canais" rotulo="Canais simultâneos" obrig valor={ficha.vn.canais} onChange={(v) => mudar('vn', { canais: v })} placeholder="30" />
                  <Numero id="vn-ddr" rotulo="DDRs" valor={ficha.vn.ddr} onChange={(v) => mudar('vn', { ddr: v })} placeholder="opcional" ajuda="Números para a portabilidade." />
                </div>
                <Sub>Mensalidade</Sub>
                <Mensalidade id="vn" s={ficha.vn} mudar={(d) => mudar('vn', d)} cheio="900,00" nota="Com desconto, o valor cheio sai riscado na proposta da Ingline (de/por) e na proposta própria da VoiceNet." />
                <Sub>Documentos da VoiceNet</Sub>
                <Marcar id="vn-docs" marcado={ficha.vn.docs} onChange={(v) => mudar('vn', { docs: v })}>Gerar também a proposta e o contrato próprios da VoiceNet</Marcar>
                <p className="text-[12.5px] text-muted -mt-1">Saem num segundo PDF. Pedem os DDRs, a operadora doadora e a ativação da VoiceNet.</p>
                {ficha.vn.docs && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Texto id="vn-numero" rotulo="Nº da proposta VoiceNet" valor={ficha.vn.numero} onChange={(v) => mudar('vn', { numero: v })} placeholder={g.numero.trim() ? `Vazio: usa ${g.numero.trim()}` : 'Vazio: usa o nº geral'} ajuda="Ex.: BA-PES.002" mono />
                      <div>
                        <label className="label" htmlFor="vn-oper">Operadora doadora<Req /></label>
                        <input className="input" id="vn-oper" list="proposta-operadoras" value={ficha.vn.operadora} onChange={(e) => mudar('vn', { operadora: e.target.value })} placeholder="Algar Telecom" autoComplete="off" />
                        <datalist id="proposta-operadoras">{OPERADORAS.map((o) => <option key={o} value={o} />)}</datalist>
                      </div>
                    </div>
                    <Sub>Ativação da VoiceNet</Sub>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Valor id="vn-ativ-cheio" rotulo="Valor cheio" obrig valor={ficha.vn.ativ_cheio} onChange={(v) => mudar('vn', { ativ_cheio: v })} modo="isento" placeholder="1.500,00" />
                      <div>
                        {!ficha.vn.isento && <Valor id="vn-ativ-final" rotulo="Valor com desconto" valor={ficha.vn.ativ_final} onChange={(v) => mudar('vn', { ativ_final: v })} modo="isento" placeholder="opcional" ajuda="Vazio: cobra o valor cheio." />}
                        <div className={ficha.vn.isento ? 'pt-6' : 'mt-1'}><Marcar id="vn-isento" marcado={ficha.vn.isento} onChange={(v) => mudar('vn', { isento: v })}>Isentar a ativação</Marcar></div>
                        {ficha.vn.isento && <p className="text-[12.5px] text-muted">O valor cheio aparece e o final sai como ISENTO.</p>}
                      </div>
                      {!ficha.vn.isento && <Numero id="vn-parc" rotulo="Parcelas" valor={ficha.vn.parcelas} onChange={(v) => mudar('vn', { parcelas: v })} placeholder="1" ajuda="1 = parcela única." />}
                    </div>
                  </>
                )}
              </Secao>
            )}
          </fieldset>

          <SecaoDoEmail ficha={ficha} montada={m} mudar={(d) => mudar('email', d)} desativado={desativado} />
          <p className="text-[12.5px] text-muted px-1">Já vêm prontos nos modelos, não precisa preencher: gravação de 364 dias / 100 GB, validade de 10 dias, implantação em 15 dias úteis, treinamento ilimitado, instalação dos equipamentos, textos institucionais e cláusulas dos contratos. Para mudar algo deles numa proposta, peça na Conversa com a IA.</p>
          </>)}
        </div>

        {/* o lado: o resumo, o Gerar, a negociação e as versões */}
        <aside className="flex flex-col gap-3 lg:sticky lg:top-4" id="proposta-lado">
          <section className="card p-4 flex flex-col gap-3" aria-labelledby="proposta-h-resumo">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 id="proposta-h-resumo" className="font-display text-[17px] font-semibold">Resumo</h2>
              <span className={`chip ${m.faltas.length ? 'bg-signal-soft text-signal' : 'bg-ok-soft text-ok'}`} id="proposta-status">
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
                {m.faltas.length ? (m.faltas.length === 1 ? 'Falta 1 item' : `Faltam ${m.faltas.length} itens`) : 'Pronto para gerar'}
              </span>
            </div>
            {!!m.faltas.length && <Lista itens={m.faltas} cor="text-bad" id="proposta-faltas" />}
            {!!m.avisos.length && <Lista itens={m.avisos} cor="text-signal" id="proposta-avisos" />}
            {!caixas.length ? <p className="text-[13px] text-muted">Marque um produto para ver os valores e os arquivos.</p> : caixas.map((c) => (
              <div key={c.titulo} className="border-t border-line pt-3" data-caixa={c.titulo}>
                <h3 className="font-display font-semibold text-[14.5px] mb-1.5">{c.titulo}</h3>
                <dl className="flex flex-col gap-1">
                  {c.linhas.map((l) => (
                    <div key={l.rotulo} className={`flex justify-between gap-3 text-[13.5px] ${l.total ? 'border-t border-dashed border-line pt-1.5 mt-0.5' : ''}`}>
                      <dt className="text-muted">{l.rotulo}</dt>
                      <dd className={`text-right font-semibold tabular-nums min-w-0 [overflow-wrap:anywhere] ${l.total ? 'text-[14.5px]' : ''}`}>
                        {l.riscado && <s className="font-normal text-muted mr-1.5">{l.riscado}</s>}{l.valor}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="font-mono text-[11.5px] text-muted mt-2 [overflow-wrap:anywhere]">{c.arquivo}</p>
              </div>
            ))}
            {podeMexer && (
              <div className="flex flex-col gap-1.5 pt-1">
                <button type="button" className="btn-primary h-11 justify-center" id="proposta-gerar" disabled={!!m.faltas.length || !temNumero || gerar.isPending} onClick={() => gerar.mutate()}>
                  {gerar.isPending ? <><Spinner className="text-white" /> {textoDaEtapaDoGerar(segundos)}</> : proxima > 1 ? `Gerar a v${proxima}` : 'Gerar proposta'}
                </button>
                {gerar.isError && <p className="text-bad text-[13px]" role="alert" id="proposta-gerar-erro">{erroDasPropostas(gerar.error)}</p>}
                {!gerar.isError && (
                  <p className="text-[12.5px] text-muted">
                    {m.faltas.length ? 'Complete o que falta para gerar.' : proposta?.negociacao ? `O PDF vai direto para o card da ${proposta.negociacao.codigo}.` : 'O PDF fica guardado aqui; depois, dá para ligar a uma negociação.'}
                  </p>
                )}
              </div>
            )}
          </section>

          {proposta && (
            <section className="card p-4 flex flex-col gap-2" aria-labelledby="proposta-h-negociacao" id="proposta-negociacao">
              <h2 id="proposta-h-negociacao" className="font-display text-[15px] font-semibold">Negociação</h2>
              {proposta.negociacao ? (
                <>
                  <div className="min-w-0"><ChipDaNegociacaoDaProposta n={proposta.negociacao} /></div>
                  <p className="text-[12.5px] text-muted">{proposta.negociacao.titulo}. Cada versão nova vai para o card.</p>
                  {podeMexer && <button type="button" className="btn-ghost btn-sm self-start -ml-2" onClick={() => setDesligar(true)}><Unlink size={14} aria-hidden /> Desligar</button>}
                </>
              ) : (
                <>
                  <p className="text-[12.5px] text-muted">Em espera. Ligada a uma negociação do Comercial, o PDF entra no card dela.</p>
                  {podeMexer && <button type="button" className="btn-secondary btn-sm self-start" onClick={() => setLigando(true)} id="proposta-ligar-abrir"><Link2 size={14} aria-hidden /> Ligar a uma negociação</button>}
                </>
              )}
            </section>
          )}

          {!!proposta?.versoes.length && <Versoes versoes={proposta.versoes} ver={setVendo} />}

          {proposta && podeMexer && (
            <button type="button" className="btn-ghost btn-sm self-start text-muted" onClick={() => setLixeira(true)}><Trash2 size={14} aria-hidden /> Mandar para a lixeira</button>
          )}
        </aside>
      </div>

      {preenchendo && <JanelaDePreencher onFechar={() => setPreenchendo(false)} onPreenchido={(campos) => {
        const r = mesclarPreenchimento(fichaRef.current, campos);
        setFicha(r.ficha);
        setPreenchidos(r.nomes);
        setPreenchendo(false);
        toast.push(r.nomes.length ? 'ok' : 'erro', r.nomes.length ? `A IA preencheu ${r.nomes.length === 1 ? '1 campo' : `${r.nomes.length} campos`}. Confira antes de gerar.` : 'A IA não achou nada para a ficha nesse texto.');
      }} />}
      {ligando && proposta && <JanelaDeLigar proposta={proposta} onFechar={() => setLigando(false)} onLigada={(p) => { setProposta(p); depois(p); }} />}
      <Confirmar open={desligar} onClose={() => setDesligar(false)} onConfirm={() => tirarDaNegociacao.mutate()} loading={tirarDaNegociacao.isPending} botao="Desligar"
        titulo="Desligar da negociação?" texto={<>A proposta volta para Geradas. Os PDFs que já foram para o card da {proposta?.negociacao?.codigo ?? 'negociação'} continuam lá.</>} />
      <Confirmar open={lixeira} onClose={() => setLixeira(false)} onConfirm={() => apagar.mutate()} loading={apagar.isPending} perigoso botao="Mandar para a lixeira"
        titulo={`Mandar a ${proposta?.numero ?? ''} para a lixeira?`} texto="Ela sai do quadro, com as versões. A Administração restaura pela lixeira. Os PDFs que já foram para um card continuam lá." />
      {vendo && (
        <Modal open onClose={() => setVendo(null)} largura="max-w-4xl" titulo={vendo.nome}
          rodape={<a className="btn-secondary" href={enderecoParaBaixar(vendo)} download={vendo.nome}><Download size={15} aria-hidden /> Baixar</a>}>
          {IS_DEMO && <p className="text-[12.5px] text-muted mb-2">Na prévia, o PDF é sempre o de exemplo (Padaria Estrela). No servidor, sai o desta ficha.</p>}
          <Suspense fallback={<Carregando />}>
            <LeitorDePdf id={vendo.id} nome={vendo.nome} carregar={() => fetch(logoSrc(vendo.url)!, { credentials: 'include' }).then((r) => { if (!r.ok) throw new Error('Não deu para abrir o PDF.'); return r.arrayBuffer(); })} />
          </Suspense>
        </Modal>
      )}
    </Pagina>
  );
}


function JanelaDePreencher({ onFechar, onPreenchido }: { onFechar: () => void; onPreenchido: (campos: Record<string, string | boolean>) => void }) {
  const [texto, setTexto] = useState('');
  const m = useMutation({ mutationFn: () => api.propostas.preencher(texto), onSuccess: (r) => onPreenchido(r.campos) });
  return (
    <Modal open onClose={onFechar} titulo="Preencher com IA" largura="max-w-2xl"
      rodape={<>
        <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-primary" id="proposta-preencher-ir" disabled={texto.trim().length < 10 || m.isPending} onClick={() => m.mutate()}>
          {m.isPending ? <><Spinner className="text-white" /> Lendo o texto</> : <><WandSparkles size={15} aria-hidden /> Preencher</>}
        </button>
      </>}>
      <div className="flex flex-col gap-2">
        <p className="text-[13.5px] text-muted">Cole o e-mail, a conversa ou as anotações do cliente: CNPJ, razão social, endereço, quantos ramais, licenças, canais, valores. A IA põe na ficha só o que achar; o número da proposta não muda, e o que o texto não traz fica como está.</p>
        {IS_DEMO && <p className="text-[12.5px] text-signal font-semibold">Na prévia, quem lê é uma regra simples (CNPJ, razão social, e-mail, CEP, ramais, licenças, canais). No servidor, é a IA.</p>}
        <label className="label mb-0" htmlFor="proposta-preencher-texto">O texto do cliente</label>
        <textarea id="proposta-preencher-texto" className="input min-h-[200px] py-2 leading-relaxed" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus
          placeholder={'Ex.: Padaria Estrela - PADARIA ESTRELA LTDA - CNPJ 00.793.490/0001-20\nRua A, 10, Centro, Salvador - BA, CEP 40000-000\nQuer 40 ramais e 6 licenças de LineChat'} />
        {m.isError && <p className="text-bad text-[13px]" role="alert">{erroDasPropostas(m.error)}</p>}
      </div>
    </Modal>
  );
}

function Versoes({ versoes, ver }: { versoes: VersaoDaProposta[]; ver: (a: ArquivoDaProposta) => void }) {
  return (
    <section className="card p-4 flex flex-col gap-3" aria-labelledby="proposta-h-versoes" id="proposta-versoes">
      <h2 id="proposta-h-versoes" className="font-display text-[15px] font-semibold">Versões</h2>
      <ol className="flex flex-col gap-3">
        {versoes.map((v, i) => (
          <li key={v.id} className={i ? 'border-t border-line pt-3' : ''} data-versao={v.n}>
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-semibold text-ink">v{v.n}{i === 0 && <span className="chip bg-ok-soft text-ok ml-1.5 py-0 text-[11px]">a última</span>}</span>
              <span className="text-muted">{quandoDaProposta(v.em)}{v.por ? ` · ${v.por}` : ''}</span>
            </div>
            {(v.resumo.total_mensal || v.resumo.ativacao) && (
              <p className="text-[12.5px] text-muted mt-0.5">{v.resumo.total_mensal && <>{v.resumo.total_mensal}/mês</>}{v.resumo.ativacao && <> · ativação {v.resumo.ativacao}</>}</p>
            )}
            {v.layoutAntigo && (
              <p className="text-[12.5px] text-signal font-semibold mt-1 flex gap-1.5"><AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden /> O contrato saiu no layout do Word (o Chrome falhou no servidor). Gere de novo; se repetir, avise o suporte.</p>
            )}
            <ul className="flex flex-col gap-1 mt-1.5">
              {v.arquivos.map((a) => (
                <li key={a.id} className="flex items-center gap-2 text-[12.5px] min-w-0">
                  <FileText size={14} className={`shrink-0 ${a.tipo === 'pdf' ? 'text-bad' : 'text-accent'}`} aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={a.nome}>{a.nome}</span>
                  <span className="text-muted tabular-nums shrink-0">{tamanhoDoArquivo(a.bytes)}</span>
                  {a.tipo === 'pdf' && <button type="button" className="btn-ghost btn-xs px-1.5" onClick={() => ver(a)} title={`Ver ${a.nome}`} aria-label={`Ver ${a.nome}`}><Eye size={14} /></button>}
                  <a className="btn-ghost btn-xs px-1.5" href={enderecoParaBaixar(a)} download={a.nome} title={`Baixar ${a.nome}`} aria-label={`Baixar ${a.nome}`}><Download size={14} /></a>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-muted mt-1 font-mono">gerador {v.gerador}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function AvisoDoSalvar({ estado, pendente, semNumero, tentar }: { estado: Estado; pendente: boolean; semNumero: boolean; tentar: () => void }) {
  const base = 'text-[12.5px] inline-flex items-center gap-1.5';
  if (semNumero) return <span className={`${base} text-muted`} role="status" id="proposta-salvo" data-estado="falta">Escreva o número para salvar</span>;
  if (estado.tipo === 'erro') {
    return (
      <span className={`${base} text-bad font-semibold max-w-[420px]`} role="status" id="proposta-salvo" data-estado="erro">
        <AlertTriangle size={14} className="shrink-0" aria-hidden /> <span>Não salvo: {estado.erro}</span> <button type="button" className="link font-semibold shrink-0" onClick={tentar}>Tentar de novo</button>
      </span>
    );
  }
  if (estado.tipo === 'salvando' || pendente) return <span className={`${base} text-muted`} role="status" id="proposta-salvo" data-estado="salvando"><Spinner /> Salvando…</span>;
  return <span className={`${base} text-ok font-semibold`} role="status" id="proposta-salvo" data-estado="salvo"><Check size={14} aria-hidden /> {estado.quando ? `Salvo às ${estado.quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Salvo'}</span>;
}

// ---------- os pedaços da ficha ----------

const Req = () => <span className="text-bad ml-0.5" aria-hidden>*</span>;
function Sub({ children }: { children: ReactNode }) { return <h3 className="font-semibold text-[13.5px] text-ink mt-1">{children}</h3>; }
function Secao({ id, titulo, marca, intro, children }: { id: string; titulo: string; marca?: 'Ingline' | 'VoiceNet'; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 sm:p-5 flex flex-col gap-3" aria-labelledby={`proposta-h-${id}`} id={`proposta-sec-${id}`}>
      <div>
        <h2 id={`proposta-h-${id}`} className="font-display text-[17px] font-semibold flex items-center gap-2">
          {titulo}{marca && <span className={`chip py-0 text-[11px] ${marca === 'VoiceNet' ? 'bg-roxo-soft text-roxo-ink' : 'bg-accent-soft text-accent-ink'}`}>{marca}</span>}
        </h2>
        {intro && <p className="text-[13px] text-muted mt-1">{intro}</p>}
      </div>
      {children}
    </section>
  );
}
function Lista({ itens, cor, id }: { itens: string[]; cor: string; id: string }) {
  return <ul className={`flex flex-col gap-1 text-[13px] leading-snug ${cor}`} id={id}>{itens.map((x) => <li key={x} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden />{x}</li>)}</ul>;
}
function Produto({ id, marcado, onChange, nome, sub }: { id: string; marcado: boolean; onChange: (v: boolean) => void; nome: string; sub: string }) {
  return (
    <label htmlFor={id} className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer select-none transition-colors ${marcado ? 'border-accent bg-accent-soft/50' : 'border-line-strong hover:bg-surface-2'}`}>
      <input type="checkbox" id={id} className="mt-1 accent-[var(--accent)]" checked={marcado} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0"><span className="font-semibold text-ink block">{nome}</span><span className="text-[12px] text-muted">{sub}</span></span>
    </label>
  );
}
function Texto({ id, rotulo, obrig, valor, onChange, placeholder, ajuda, erro, largo, mono, tipo = 'text', autoFocus }: {
  id: string; rotulo: string; obrig?: boolean; valor: string; onChange: (v: string) => void; placeholder?: string; ajuda?: string; erro?: string; largo?: boolean; mono?: boolean; tipo?: 'text' | 'email'; autoFocus?: boolean;
}) {
  return (
    <div className={largo ? 'sm:col-span-2' : ''}>
      <label className="label" htmlFor={id}>{rotulo}{obrig && <Req />}</label>
      <input type={tipo} className={`input ${mono ? 'font-mono' : ''} ${erro ? 'border-bad' : ''}`} id={id} value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" autoFocus={autoFocus} aria-invalid={!!erro} />
      {erro ? <p className="text-[12.5px] text-bad mt-1">{erro}</p> : ajuda ? <p className="text-[12.5px] text-muted mt-1">{ajuda}</p> : null}
    </div>
  );
}
function Numero({ id, rotulo, obrig, valor, onChange, placeholder, ajuda }: { id: string; rotulo: string; obrig?: boolean; valor: string; onChange: (v: string) => void; placeholder?: string; ajuda?: string }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{rotulo}{obrig && <Req />}</label>
      <input type="number" min={0} step={1} inputMode="numeric" className="input tabular-nums" id={id} value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {ajuda && <p className="text-[12.5px] text-muted mt-1">{ajuda}</p>}
    </div>
  );
}
const TOM_DA_DICA = { ok: 'text-ok', warn: 'text-signal font-semibold', bad: 'text-bad font-semibold' } as const;
function Valor({ id, rotulo, obrig, valor, onChange, modo, placeholder, ajuda }: {
  id: string; rotulo: string; obrig?: boolean; valor: string; onChange: (v: string) => void; modo: 'std' | 'ing' | 'isento'; placeholder?: string; ajuda?: string;
}) {
  const d = dicaDoValor(valor, modo);
  return (
    <div>
      <label className="label" htmlFor={id}>{rotulo}{obrig && <Req />}</label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-muted pointer-events-none" aria-hidden>R$</span>
        <input type="text" inputMode="decimal" className="input pl-9 tabular-nums" id={id} value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
      </div>
      {/* "Lido como R$ 1.673,00": o valor é lido como o gerador lê, e nunca é arredondado nem reescrito */}
      <p className={`text-[12.5px] mt-1 ${d ? TOM_DA_DICA[d.tom] : 'text-muted'}`} data-dica={id}>{d?.texto ?? ajuda ?? ''}</p>
    </div>
  );
}
function Mensalidade({ id, s, mudar, cheio, nota }: { id: string; s: { cheio: string; valor: string }; mudar: (d: { cheio?: string; valor?: string }) => void; cheio: string; nota?: string }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Valor id={`${id}-cheio`} rotulo="Valor cheio" obrig valor={s.cheio} onChange={(v) => mudar({ cheio: v })} modo="std" placeholder={cheio} />
        <Valor id={`${id}-valor`} rotulo="Valor com desconto" valor={s.valor} onChange={(v) => mudar({ valor: v })} modo="std" placeholder="opcional" ajuda="Vazio: cobra o valor cheio." />
      </div>
      <p className="text-[12.5px] text-muted">{nota ?? 'Com desconto, a proposta mostra o valor cheio riscado e o valor com desconto (de/por), na tabela de mensalidades e no total mensal.'}</p>
    </>
  );
}
