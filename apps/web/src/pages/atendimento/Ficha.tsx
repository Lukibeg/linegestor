/**
 * A ficha do chamado (Patch 2.0, decisão 0047) — /atendimento/SUP-12. É onde o chamado é trabalhado.
 *
 *  - em cima, o cabeçalho (o caminho de volta, o código na cor do painel, a etapa, a prioridade, o
 *    título que se edita ali mesmo, quem abriu e de onde) e a barra de ações;
 *  - na coluna larga, os textos (o relato do cliente, a descrição, a solução e a causa — no problema,
 *    a causa raiz, o contorno e a validação), os incidentes do problema, o checklist, os filhos e as
 *    ligações (com o desenho), a conversa com o cliente pelo portal (2.5) e a linha do tempo (tudo, anotações,
 *    histórico, trajetória);
 *  - na coluna do lado, a empresa e o contato em destaque (o pedido do Eider e do Luan), a
 *    classificação, o responsável, os prazos, a agenda (os eventos do calendário ligados ao chamado e
 *    o Agendar, 2.0.1), a operadora e o tempo gasto.
 *
 * No celular é uma coluna só, com a empresa e a barra de ações primeiro. Toda ação chama a API, que
 * devolve a ficha inteira: `useDepoisDeMudar` põe a ficha nova no lugar e relê o quadro, a lista e o
 * Meu dia. Quem só lê (o Leitor) vê tudo, sem os botões de mudar.
 *
 * Aberta de dentro do sistema (o cartão do quadro, a lista, o Meu dia, o sininho), a ficha vem numa
 * janela grande por cima da tela, que continua lá embaixo do jeito que estava — o pedido do Luan na
 * prévia. O link direto (/atendimento/SUP-12) abre em página inteira, e a janela tem o botão para ela.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Maximize2, RotateCcw } from 'lucide-react';
import { campoLigado, lerCodigo, prazoEscritoNoChamado } from '@gestor/shared';
import { api } from '../../api/index.js';
import { ApiError } from '../../api/types.js';
import { Carregando, Modal, Vazio, mensagemErro } from '../../components/ui/index.js';
import { useAuth } from '../../lib/auth.js';
import { paraALista } from '../../lib/voltar.js';
import { PontoDoPainel } from './quadro/filtros.js';
import { chaveDaFicha, enderecoDoChamado, painelDe, useFecharJanela, useFicha, useOpcoes } from './comum.js';
import { useMover } from './mover.js';
import { FichaAberta, proximaEtapa, type Aberta, type ParteDaFicha } from './ficha/base.js';
import { Cabecalho } from './ficha/Cabecalho.js';
import { BarraDeAcoes } from './ficha/Acoes.js';
import { AvisoDoQueFalta, Textos } from './ficha/Textos.js';
import { Checklist, Incidentes } from './ficha/Partes.js';
import { Ligacoes } from './ficha/Ligacoes.js';
import { LinhaDoTempo } from './ficha/LinhaDoTempo.js';
import { PortalDoCliente } from './ficha/Portal.js';
import { Empresa } from './ficha/Empresa.js';
import { Classificacao, Responsavel } from './ficha/Classificacao.js';
import { Prazos } from './ficha/Prazos.js';
import { Operadora } from './ficha/Operadora.js';
import { Tempo } from './ficha/Tempo.js';
import { NaAgenda } from './ficha/Agenda.js';
import { SimulacoesDaNegociacao } from './ficha/Simulacoes.js';
import { PropostasDaNegociacao } from './ficha/Propostas.js';
import { Negociacao } from './ficha/Negociacao.js';
import { GruposDaLateral, ImplantacoesDaNegociacao, PartesDoChamado } from './ficha/Implantacao.js';
import { CondicoesDaNegociacao } from './ficha/Condicoes.js';

/**
 * A rota. O código escrito de qualquer jeito (sup-12, SUP 12) vira o do sistema; ir de um chamado
 * para outro (o link no texto, o nó do desenho) usa a mesma rota, e a chave faz a ficha começar do
 * zero (nenhuma caixa aberta, a aba Anotações).
 */
export function FichaDoChamado() {
  const referencia = useReferencia();
  return <Ficha key={referencia} referencia={referencia} />;
}

/** O código do endereço, escrito de qualquer jeito (sup-12, SUP 12), do jeito do sistema. */
function useReferencia() {
  const { codigo = '' } = useParams();
  const lido = lerCodigo(codigo);
  return lido ? `${lido.sigla}-${lido.numero}` : codigo;
}

/**
 * A ficha numa janela grande, por cima da tela de onde ela foi aberta. Fechar (o X, o Esc, o clique
 * fora ou o Voltar do navegador) volta para a tela, do jeito que estava; ir para outro chamado dentro
 * da janela troca o chamado da janela. "Página inteira" abre a ficha sozinha, no endereço dela.
 */
export function ChamadoEmJanela() {
  const referencia = useReferencia();
  const opcoes = useOpcoes();
  const ficha = useFicha(referencia);
  const painel = painelDe(opcoes.data, ficha.data?.painelId);
  // a janela entrou no histórico por cima da tela: fechar volta para ela
  const fechar = useFecharJanela();
  return (
    <Modal open onClose={fechar} largura="max-w-[1320px] h-[calc(100vh-32px)]" titulo={(
      <span className="flex items-center gap-2 min-w-0" id="janela-do-chamado">
        {painel && <PontoDoPainel cor={painel.cor} />}
        <span className="truncate">{painel ? `${painel.nome} · ` : ''}<span className="font-mono">{ficha.data?.codigo ?? referencia}</span></span>
        <Link to={enderecoDoChamado(ficha.data?.codigo ?? referencia)} replace className="btn-ghost btn-sm text-muted font-sans font-normal text-[12.5px] ml-1"
          title="Abrir a ficha sozinha, na tela inteira (o endereço dela dá para mandar para alguém)">
          <Maximize2 size={13} aria-hidden /> Página inteira
        </Link>
      </span>
    )}>
      <Ficha key={referencia} referencia={referencia} emJanela />
    </Modal>
  );
}

function Ficha({ referencia, emJanela = false }: { referencia: string; emJanela?: boolean }) {
  const opcoes = useOpcoes();
  const q = useFicha(referencia);
  const f = q.data;
  const { user } = useAuth();
  const mover = useMover();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const clienteId = f?.cliente?.id ?? null;
  // as partes vazias que a pessoa abriu pela barra (o checklist, 2.2); a ficha nova (outro chamado) começa sem nenhuma
  const [partesAbertas, setPartesAbertas] = useState<ReadonlySet<ParteDaFicha>>(() => new Set());
  const abrirParte = useCallback((p: ParteDaFicha) => setPartesAbertas((s) => (s.has(p) ? s : new Set([...s, p]))), []);
  const cadastro = useQuery({
    queryKey: ['atendimento', 'cadastro', clienteId],
    queryFn: () => api.atendimento.cadastroDoCliente(clienteId!),
    enabled: !!clienteId,
    staleTime: 60_000,
  });

  // a aba do navegador diz qual chamado é (várias fichas abertas ao mesmo tempo)
  useEffect(() => {
    if (!f) return;
    const antes = document.title;
    document.title = `${f.codigo} · ${f.titulo}`;
    return () => { document.title = antes; };
  }, [f?.codigo, f?.titulo]);

  // aberto pelo id (um link antigo, um aviso): o endereço passa a ser o do código (na janela, continua na janela)
  useEffect(() => {
    if (f && referencia !== f.codigo && !lerCodigo(referencia)) {
      qc.setQueryData(chaveDaFicha(f.codigo), f);
      navigate(enderecoDoChamado(f.codigo), { replace: true, state: location.state });
    }
  }, [f, referencia, navigate, qc, location.state]);

  const aberta = useMemo<Aberta | null>(() => {
    if (!f || !opcoes.data) return null;
    const painel = painelDe(opcoes.data, f.painelId);
    const etapa = painel?.etapas.find((e) => e.id === f.etapaId);
    const proxima = painel ? proximaEtapa(painel.etapas, f.etapaId) : null;
    return {
      f, opcoes: opcoes.data, painel, etapa,
      pode: f.pode.trabalhar, cuida: f.pode.cuidar,
      eu: user ? { id: user.id, nome: user.name } : null,
      mover, cadastro: cadastro.data,
      // o que falta preencher só se destaca para quem pode preencher
      proxima, faltando: new Set<string>(proxima && f.pode.trabalhar ? f.faltam[proxima.id] ?? [] : []),
      recarregar: () => { void qc.invalidateQueries({ queryKey: chaveDaFicha(f.codigo) }); },
      partesAbertas, abrirParte,
    };
  }, [f, opcoes.data, user, mover, cadastro.data, qc, partesAbertas, abrirParte]);

  if (q.isLoading || opcoes.isLoading) return <Carregando texto="Abrindo…" />;
  if (q.isError || !f) return <NaoAbriu codigo={referencia} erro={q.error} tentar={() => void q.refetch()} />;
  if (opcoes.isError || !aberta) return <NaoAbriu codigo={referencia} erro={opcoes.error} tentar={() => void opcoes.refetch()} />;

  return (
    <FichaAberta value={aberta}>
      <div className="flex flex-col gap-4 min-w-0">
        <Cabecalho emJanela={emJanela} />
        {aberta.pode && <BarraDeAcoes />}
        {/* ficha-cartoes: o detalhe azul no alto de cada cartão (2.4) */}
        <div className="ficha-cartoes grid grid-cols-1 gap-4 items-start lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
          {/* no celular a empresa vem antes de tudo; no computador, no alto da coluna do lado */}
          <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <Empresa />
          </div>
          <div className="min-w-0 flex flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:row-span-2">
            <AvisoDoQueFalta />
            <Textos />
            {/* as partes da implantação (2.3): a curadoria, a configuração e os testes de cada produto */}
            <PartesDoChamado />
            <Incidentes />
            <Checklist />
            <Ligacoes />
            {/* o portal do cliente (2.5): a conversa com o cliente — o que ele escreveu por lá e o Responder */}
            <PortalDoCliente />
            <LinhaDoTempo />
          </div>
          <div className="min-w-0 flex flex-col gap-4 lg:col-start-2 lg:row-start-2">
            {/* a negociação (o painel de Vendas): o valor e o resultado — sem prazo, operadora e tempo gasto */}
            <Negociacao />
            {/* as condições especiais (2.4; refeitas no 2.4.1): o desconto na mensalidade e na ativação, a ativação em vezes ou mais tarde */}
            <CondicoesDaNegociacao />
            {/* os cards que a negociação abriu na implantação (2.3) */}
            <ImplantacoesDaNegociacao />
            {/* as simulações ligadas (o Simulador do Comercial, 2.0.2): a margem e o sinal */}
            <SimulacoesDaNegociacao />
            {/* as propostas da negociação (2.6.1): as do Gestão e as feitas fora, a Nova proposta na janela, o Ligar e o Anexar */}
            <PropostasDaNegociacao />
            <Classificacao />
            {/* os grupos de campos da lateral (2.4) */}
            <GruposDaLateral />
            <Responsavel />
            {/* sem o assunto no painel, não há prazo (2.4.8: o prazo vem do assunto): o bloco sai — a não ser no painel com o prazo
                escrito em cada chamado (2.4.11), que conta sem o assunto */}
            {aberta.painel?.tipo !== 'vendas' && (!aberta.painel || campoLigado(aberta.painel.ajustes, 'assunto') || prazoEscritoNoChamado(aberta.painel.ajustes)) && <Prazos />}
            <NaAgenda />
            <Operadora />
            {/* o tempo gasto: o painel pode desligar (2.3, a Implantação não usa) */}
            {aberta.painel?.tipo !== 'vendas' && (!aberta.painel || campoLigado(aberta.painel.ajustes, 'tempo')) && <Tempo />}
          </div>
        </div>
      </div>
      {mover.janelas}
    </FichaAberta>
  );
}

/** O chamado não abriu: não existe (ou é de um painel que a pessoa não vê, ou foi para a lixeira), ou deu erro. */
function NaoAbriu({ codigo, erro, tentar }: { codigo: string; erro: unknown; tentar: () => void }) {
  const naoExiste = erro instanceof ApiError && erro.status === 404;
  const voltar = <Link to={paraALista('/atendimento/lista')} className="btn-secondary">Voltar para a lista de chamados</Link>;
  if (naoExiste) {
    return (
      <div className="max-w-xl mx-auto mt-8">
        <Vazio titulo="Chamado não encontrado"
          texto={`Não achei o ${codigo}. O código pode estar errado, o chamado pode ter ido para a lixeira, ou ele é de um painel que você não vê.`}
          acao={<div className="flex flex-wrap justify-center gap-2">{voltar}<Link to="/atendimento" className="btn-ghost">Ver os painéis</Link></div>} />
      </div>
    );
  }
  return (
    <div className="max-w-xl mx-auto mt-8">
      <Vazio titulo={`Não deu para abrir o ${codigo}`} texto={mensagemErro(erro)}
        acao={<div className="flex flex-wrap justify-center gap-2"><button type="button" className="btn-primary" onClick={tentar}><RotateCcw size={15} /> Tentar de novo</button>{voltar}</div>} />
    </div>
  );
}
