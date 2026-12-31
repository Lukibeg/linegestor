/**
 * OS CHAMADOS DO GESTOR (decisão 0047, Patch 2.0) — as regras e os formatos.
 *
 * O módulo que substitui o painel de chamados do LineChat: painéis que a administração cria (Suporte,
 * Desenvolvimento, Interno…), etapas editáveis em cada um (N1, N2, N3 e DEV são colunas, a pedido do
 * Luan), o chamado com cada informação no seu lugar (relato do cliente, descrição, solução e
 * causa), o assunto em árvore, a prioridade sugerida pela gravidade e pelo alcance, os prazos, o pai e
 * os filhos (inclusive em outro painel), o problema que junta incidentes, as ligações feitas à mão e o
 * histórico de tudo.
 *
 * Aqui ficam as regras que o servidor e a prévia precisam aplicar igual: o que falta para entrar numa
 * etapa, quando o pai pode fechar, quando um movimento é escalonamento, o que conta como "obrigado" do
 * cliente, as ligações num desenho, a busca e a ordem da lista. Mudou a regra, muda aqui (e o teste).
 */
import { z } from 'zod';
import { numeroWhatsApp, paraBusca, reais, telefoneLegivel } from './formatos.js';
import { CondicoesDaNegociacaoSchema, type CondicoesDaNegociacao } from './negociacao.js';
import { PedidoDoFaturamentoSchema } from './faturamento.js';
import {
  ALCANCES, ESPERA_PARA_O_PRAZO, GRAVIDADES, NOME_ALCANCE, NOME_ESPERA, NOME_GRAVIDADE, NOME_PRIORIDADE, NOME_SITUACAO_PRAZO, PESO_PRIORIDADE, PRIORIDADES, RegraAgendadoSchema,
  diaLocal, sugestaoPelosCampos,
  type Alcance, type AjustesPrazos, type Espera, type EstadoPrazo, type Gravidade, type Prioridade, type RegraAgendado, type TipoEspera,
} from './atendimento-prazos.js';

// =====================================================================
//  OS CATÁLOGOS
// =====================================================================

/** O que a etapa significa para o chamado (a coluna do quadro). */
export const TIPOS_ETAPA = ['entrada', 'andamento', 'resolvido', 'fechado'] as const;
export type TipoEtapa = (typeof TIPOS_ETAPA)[number];
export const NOME_TIPO_ETAPA: Record<TipoEtapa, string> = {
  entrada: 'Entrada (onde o chamado chega)',
  andamento: 'Em andamento',
  resolvido: 'Resolvido (espera a confirmação)',
  fechado: 'Fechado',
};
export const DICA_TIPO_ETAPA: Record<TipoEtapa, string> = {
  entrada: 'O chamado novo cai aqui, sem dono, até alguém assumir.',
  andamento: 'Alguém está tratando. O prazo de solução continua correndo.',
  resolvido: 'A solução foi dada: o prazo de solução para aqui, e o chamado fecha sozinho se o cliente não responder.',
  fechado: 'Acabou. Pode ter mais de uma (Fechado, Cancelado…).',
};

/**
 * Os níveis do escalonamento: N1, N2, N3 e, depois deles, o DEV (o desenvolvimento: 13/10, o Luan na
 * prévia, "o correto aqui é ter o nível DEV também"). Guardados como número (4 = DEV), para a ordem.
 */
export const NIVEIS = [1, 2, 3, 4] as const;
export type Nivel = (typeof NIVEIS)[number];
export const NOME_DO_NIVEL: Record<Nivel, string> = { 1: 'N1', 2: 'N2', 3: 'N3', 4: 'DEV' };
/** "N2", "DEV"… (vazio sem nível). */
export function rotuloDoNivel(n: number | null | undefined): string {
  return n ? NOME_DO_NIVEL[n as Nivel] ?? `N${n}` : '';
}

/** O campo Tipo responde só "que tratativa foi essa?"; as opções são de cada painel. */
export const TIPOS_PADRAO = ['Incidente', 'Requisição', 'Dúvida', 'Mudança'];

export const TIPOS_CHAMADO = ['chamado', 'problema'] as const;
export type TipoChamado = (typeof TIPOS_CHAMADO)[number];
export const NOME_TIPO_CHAMADO: Record<TipoChamado, string> = { chamado: 'Chamado', problema: 'Problema' };

/** `helena`: a negociação trazida do painel de vendas do Helena (2.0.3, decisão 0054) */
export const ORIGENS = ['manual', 'robo', 'botao', 'agendado', 'api', 'helena', 'comercial', 'implantacao', 'portal'] as const;
export type Origem = (typeof ORIGENS)[number];
export const NOME_ORIGEM: Record<Origem, string> = { manual: 'Aberto no Gestor', robo: 'O robô do LineChat', botao: 'O botão na conversa', agendado: 'Chamado agendado', api: 'Integração (n8n)', helena: 'Trazida do Helena', comercial: 'Aberta pelo Comercial', implantacao: 'Aberto pela implantação', portal: 'Aberto pelo portal do cliente' };

/**
 * O tipo do painel (2.0.1, decisão 0050), como no Helena: **Gestão** (os chamados: prazos, níveis,
 * problema) ou **Vendas** (as negociações do comercial: o valor, o ganho e a perda). Escolhido ao
 * criar o painel; não muda depois.
 */
export const TIPOS_DE_PAINEL = ['gestao', 'vendas'] as const;
export type TipoDePainel = (typeof TIPOS_DE_PAINEL)[number];
export const NOME_TIPO_DE_PAINEL: Record<TipoDePainel, string> = { gestao: 'Gestão', vendas: 'Vendas' };
export const DICA_TIPO_DE_PAINEL: Record<TipoDePainel, string> = {
  gestao: 'Chamados: prazos, níveis (N1, N2, N3), problema, solução e causa.',
  vendas: 'Negociações do comercial: o valor, o ganho e a perda (com o motivo) e o Relatório de Vendas.',
};
/** O fim de uma negociação: as duas etapas finais do painel de Vendas (que fecham o cartão). */
export const RESULTADOS_DA_VENDA = ['ganho', 'perdido'] as const;
export type ResultadoDaVenda = (typeof RESULTADOS_DA_VENDA)[number];
export const NOME_RESULTADO_DA_VENDA: Record<ResultadoDaVenda, string> = { ganho: 'Ganho', perdido: 'Perdido' };

/** As ligações feitas à mão (o pai, o filho e o problema têm o seu próprio lugar). */
export const TIPOS_LIGACAO_CHAMADO = ['relacionado', 'duplicado', 'repete'] as const;
export type TipoLigacaoChamado = (typeof TIPOS_LIGACAO_CHAMADO)[number];
/** Como a ligação se lê de cada lado: "SUP-3 é duplicado de SUP-1" / "SUP-1 tem o duplicado SUP-3". */
export const NOME_LIGACAO: Record<TipoLigacaoChamado, { de: string; para: string }> = {
  relacionado: { de: 'Relacionado a', para: 'Relacionado a' },
  duplicado: { de: 'Duplicado de', para: 'Tem o duplicado' },
  repete: { de: 'Repete', para: 'Repetido em' },
};

/** O que pode ser obrigatório para entrar numa etapa (as regras de cada painel). */
export const CAMPOS_CHAMADO = [
  'cliente', 'contato', 'valor', 'relato', 'descricao', 'assunto', 'tipo', 'gravidade', 'alcance', 'prioridade',
  'produto', 'operadora', 'responsavel', 'solucao', 'causa', 'checklist', 'tempo',
] as const;
export type CampoObrigatorio = (typeof CAMPOS_CHAMADO)[number];
export const NOME_CAMPO: Record<CampoObrigatorio | 'validacao' | 'filhos' | 'motivoPerda', string> = {
  cliente: 'Cliente', contato: 'Contato', valor: 'Mensalidade', relato: 'Relato do cliente', descricao: 'Descrição',
  assunto: 'Assunto', tipo: 'Tipo', gravidade: 'Gravidade', alcance: 'Alcance', prioridade: 'Prioridade', produto: 'Produto', operadora: 'Operadora',
  responsavel: 'Responsável', solucao: 'Solução', causa: 'Causa', checklist: 'O checklist inteiro marcado', tempo: 'O tempo gasto',
  validacao: 'A validação (problema)', filhos: 'Os filhos fechados', motivoPerda: 'O motivo da perda',
};
/** O que só existe num tipo de painel: o valor é da negociação; o resto, do chamado. */
export const CAMPOS_SO_DE_VENDAS: readonly CampoObrigatorio[] = ['valor'];
export const CAMPOS_SO_DE_GESTAO: readonly CampoObrigatorio[] = ['relato', 'gravidade', 'alcance', 'prioridade', 'operadora', 'solucao', 'causa', 'tempo'];
/** O campo vale neste tipo de painel? */
export const campoDoTipo = (tipo: TipoDePainel, c: CampoObrigatorio) => !(tipo === 'vendas' ? CAMPOS_SO_DE_GESTAO : CAMPOS_SO_DE_VENDAS).includes(c);


/** As cores de um painel (as mesmas dos chips do sistema). */
export const CORES_PAINEL = ['accent', 'roxo', 'turquesa', 'signal', 'ok', 'rosa', 'amarelo', 'neutral'] as const;
export type CorPainel = (typeof CORES_PAINEL)[number];

export type ItemChecklist = {
  id: string; texto: string; feito: boolean; porId: string | null; em: string | null; doAssunto: boolean;
  /** no checklist do card (2.4.8): o campo de onde o item veio (a Lista de ramais da Curadoria); nulo, incluído à mão */
  origem?: string | null;
  /**
   * o item que veio de outro campo e foi tirado deste card pelo × (2.4.8, o Luan: "tem que ter um xzinho se eu quiser remover
   * algum item"): fica guardado (senão voltaria na leitura seguinte, porque a linha continua na origem), fora da conta e da
   * lista, com o Voltar
   */
  tirado?: boolean;
};
/**
 * Os itens dos campos Checklist do card (2.4.8), pelo id do campo. Diferente das caixinhas (as mesmas em todos os cards do
 * painel), cada card monta a sua lista: "uma implantação varia muito o que tem que fazer… uma lista de ramais que tenho que
 * configurar no telefone e outra no softphone… n pode ser um check list fixo" (o Luan, 13/11).
 */
export type ListasDosCampos = Record<string, ItemChecklist[]>;

// =====================================================================
//  PAINÉIS E ETAPAS
// =====================================================================

export type EtapaPainel = {
  id: string;
  nome: string;
  tipo: TipoEtapa;
  /** N1, N2, N3, DEV: mover para um nível acima é escalonar (pede o motivo); para um abaixo, voltar de nível */
  nivel: Nivel | null;
  /** o que precisa estar preenchido para o chamado entrar aqui (os campos do sistema e os do painel) */
  obrigatorios: Obrigatorio[];
  /** quem recebe o aviso quando um chamado chega nesta etapa (a fila do N2, o Desenvolvimento…) */
  avisar: string[];
  /** no painel de Vendas: a etapa final que diz como a negociação acabou (Ganho ou Perdido); nas outras, nulo */
  resultado: ResultadoDaVenda | null;
  /**
   * No painel de Vendas (2.3): a negociação que chega aqui abre a implantação no painel com este id (cria o cliente, se
   * ainda não é, põe os produtos no cadastro e abre o card). Nulo: nada.
   */
  abreImplantacao?: string | null;
  /**
   * No painel de Gestão (2.3, o Implantado da implantação): o chamado que chega aqui liga no cadastro do cliente os produtos
   * dele (com a data de ativação) e os módulos marcados nos campos "Módulos do produto".
   */
  ligaNoCadastro?: boolean;
  /**
   * No painel de Vendas (2.3, o Implantado do Comercial): a negociação vem para esta etapa sozinha quando o card da
   * implantação dela chega na etapa que liga no cadastro. Uma por painel.
   */
  recebeImplantacao?: boolean;
  /**
   * No painel de Gestão (2.4.11, o Implantado - Concluído da implantação): o card que chega aqui abre o card de faturamento
   * no painel com este id (o administrativo), com o e-mail, o vencimento, o CNPJ e as informações que a janela mostra. Nulo: nada.
   */
  abreFaturamento?: string | null;
};

export type AjustesDoPainel = {
  /** as opções do campo Tipo */
  tipos: string[];
  /** conta prazo (SLA)? */
  contaPrazo: boolean;
  /** o Resolvido vira Fechado sozinho depois de N dias úteis sem resposta (nulo = nunca) */
  fecharSozinhoDias: number | null;
  /** o que precisa para abrir */
  obrigatoriosAoAbrir: Obrigatorio[];
  /** o pai só resolve e fecha com os filhos fechados (e diz quais faltam) */
  paiEsperaFilhos: boolean;
  /** quem recebe o que vence, o que fica sem dono e o que chega Crítico */
  supervisores: string[];
  /** os campos do sistema que este painel não usa (um painel sem assuntos, por exemplo) */
  camposDesligados: CampoDoSistema[];
  /** no painel de Vendas: os motivos de perda que a equipe escolhe ao marcar Perdido */
  motivosDePerda: string[];
  /** no painel de Vendas: a meta de cada mês, em centavos (nulo = sem meta) */
  metaMensal: number | null;
  /**
   * Os grupos de campos do painel (2.4), na ordem da ficha: cada um é uma parte com nome — no meio da ficha (um cartão
   * por grupo, com um bloco por produto: a Curadoria, os Detalhes da proposta) ou na lateral (um cartão abaixo da
   * Classificação). O campo diz o grupo pelo nome (`parte`); o grupo que só existe nos campos entra no fim, no meio.
   */
  partes: GrupoDeCampos[];
  /**
   * O prazo escrito em cada chamado (2.4.11, o Luan: "tem q ter a opção do painel dos prazos serem manuais e serem
   * preenchidos em cada chamado"): com o prazo ligado, o de cada chamado é o dia e a hora escritos no Abrir chamado e na
   * ficha (e não o do assunto). Desligado: o prazo vem do assunto (2.4.8).
   */
  prazoManual: boolean;
  /**
   * Marca o chamado parado (2.4.11, o Luan: "qualquer chamado com 24 sem atualização tem q ter um flag sinalizando que tem
   * q atualizar, eu quero que tenha uma opção no painel"): depois de tantas horas sem atividade, o cartão, a lista e a ficha
   * mostram o Atualizar. Nulo: não marca.
   */
  horasSemAtualizacao: number | null;
};

/** Onde o grupo de campos fica na ficha (2.4): no meio (a coluna larga) ou na lateral (abaixo da Classificação). */
export const LUGARES_DO_GRUPO = ['meio', 'lateral'] as const;
export type LugarDoGrupo = (typeof LUGARES_DO_GRUPO)[number];
export const NOME_LUGAR_DO_GRUPO: Record<LugarDoGrupo, string> = { meio: 'No meio da ficha', lateral: 'Na lateral' };
/** Um grupo de campos (2.4: "incluir novos grupo de campos"): o nome e onde fica na ficha. */
export type GrupoDeCampos = { nome: string; lugar: LugarDoGrupo };

export type Painel = {
  id: string;
  nome: string;
  /** a sigla do código (SUP-12): 2 a 5 letras, única */
  sigla: string;
  descricao: string | null;
  cor: CorPainel;
  /** Gestão (os chamados) ou Vendas (as negociações do comercial) */
  tipo: TipoDePainel;
  ordem: number;
  /** todos com acesso aos chamados veem; ou só as pessoas escolhidas (um painel Interno, Administrativo…) */
  acesso: 'todos' | 'escolhidos';
  pessoas: string[];
  ajustes: AjustesDoPainel;
  etapas: EtapaPainel[];
  ativo: boolean;
  /** quantos chamados abertos (o número da aba) */
  abertos: number;
  /**
   * O painel pessoal (2.4.7): de quem é. Só o dono vê e configura (nem quem cuida dos chamados vê); nulo, um painel da equipe.
   */
  donoId: string | null;
};

/**
 * O painel novo (e o que foi gravado antes de existir a escolha) nasce sem o alcance: "não precisa
 * desse alcance por enquanto" (o Luan, na prévia). Liga em Painéis › Ajustes › Campos.
 */
export const AJUSTES_PAINEL_PADRAO: AjustesDoPainel = {
  tipos: TIPOS_PADRAO, contaPrazo: true, fecharSozinhoDias: 3, obrigatoriosAoAbrir: [], paiEsperaFilhos: true, supervisores: [], camposDesligados: ['alcance'],
  motivosDePerda: [], metaMensal: null, partes: [], prazoManual: false, horasSemAtualizacao: null,
};
/** As horas sem atualização com que a marca começa, ao ligar (2.4.11: "qualquer chamado com 24 sem atualização"). */
export const HORAS_SEM_ATUALIZACAO_PADRAO = 24;
export const MAX_HORAS_SEM_ATUALIZACAO = 720;

/** Os motivos de perda com que o painel de Vendas nasce (a equipe muda nos Ajustes do painel). */
export const MOTIVOS_DE_PERDA_PADRAO = [
  'Preço', 'Fechou com a concorrência', 'Sem retorno do cliente', 'Adiou a decisão', 'Sem orçamento', 'Não atende o que precisa', 'Outro',
];
/**
 * O painel de Vendas nasce sem prazo (a negociação não tem SLA), sem fechar sozinho e só com os campos do
 * sistema que fazem sentido numa venda (os produtos; o assunto, o tipo, a gravidade, o alcance e a
 * operadora ficam desligados — dá para ligar em Ajustes › Campos).
 */
export const AJUSTES_DO_PAINEL_DE_VENDAS: AjustesDoPainel = {
  ...AJUSTES_PAINEL_PADRAO, tipos: ['Novo cliente', 'Mais produtos (cliente da base)', 'Renovação'], contaPrazo: false, fecharSozinhoDias: null,
  paiEsperaFilhos: false, camposDesligados: ['assunto', 'tipo', 'gravidade', 'alcance', 'operadoras'], motivosDePerda: MOTIVOS_DE_PERDA_PADRAO,
};
/**
 * As etapas com que o painel de Vendas nasce: o funil (o lead, a qualificação, a proposta, a negociação)
 * e as duas finais, Ganho e Perdido. A equipe renomeia, inclui e muda a ordem do funil; as finais não
 * saem (podem mudar de nome). O Ganho pede o valor; o Perdido, o motivo (sempre).
 */
export const ETAPAS_DO_PAINEL_DE_VENDAS: Array<Pick<EtapaPainel, 'nome' | 'tipo' | 'nivel' | 'obrigatorios' | 'resultado'>> = [
  { nome: 'Lead', tipo: 'entrada', nivel: null, obrigatorios: [], resultado: null },
  { nome: 'Qualificação', tipo: 'andamento', nivel: null, obrigatorios: [], resultado: null },
  { nome: 'Proposta enviada', tipo: 'andamento', nivel: null, obrigatorios: ['valor'], resultado: null },
  { nome: 'Negociação', tipo: 'andamento', nivel: null, obrigatorios: ['valor'], resultado: null },
  { nome: 'Ganho', tipo: 'fechado', nivel: null, obrigatorios: ['valor'], resultado: 'ganho' },
  { nome: 'Perdido', tipo: 'fechado', nivel: null, obrigatorios: [], resultado: 'perdido' },
];

/**
 * Os campos com que o painel de Vendas nasce: os do painel Ingline - Comercial do Helena (o print do Luan,
 * em 17/10: "vc n colocou esses campos personalizados aqui, só n precisa colocar o do área de atuação").
 * São campos do painel como os outros: a equipe muda o nome, as opções e a ordem, desativa e inclui em
 * Ajustes › Campos. Sem os Contatos principais desde o 2.3 (29/10, o Luan: "já tem essa parte de contatos na
 * lateral, ent n precisa dessa"): o contato da negociação é o da lateral (o principal e o Mais um contato).
 */
export const CAMPOS_DO_PAINEL_DE_VENDAS: ReadonlyArray<{ nome: string; tipo: TipoCampo; dica: string; opcoes: string[]; incluirNaHora?: boolean }> = [
  { nome: 'CNPJ', tipo: 'texto', dica: 'O CNPJ da empresa (o de quem já é cliente também está no cadastro).', opcoes: [] },
  {
    nome: 'Origem de lead', tipo: 'lista', dica: 'Por onde a empresa chegou até a Ingline.',
    opcoes: ['Indicação', 'Site', 'Instagram', 'Google', 'WhatsApp', 'Evento', 'Prospecção ativa', 'Cliente da base'],
  },
  // a Indicação é uma lista que cresce no próprio formulário (2.0.3: "a indicação tem q ser predefinido e eu tenho que
  // conseguir criar por aqui mesmo se quiser"); até o 2.0.2 era texto (a migração 0023 passou a de cada painel para lista)
  { nome: 'Indicação', tipo: 'lista', dica: 'Quem indicou: a pessoa ou a empresa. Não está na lista? Escreva o nome e inclua.', opcoes: [], incluirNaHora: true },
];

/** Os ajustes guardados podem ser de antes de um campo novo: completa com o padrão. */
export function ajustesDoPainelCompletos(v: Partial<AjustesDoPainel> | null | undefined): AjustesDoPainel {
  const a = { ...AJUSTES_PAINEL_PADRAO, ...(v ?? {}) };
  // as horas sem atualização (2.4.11): só um número inteiro de 1 a 720; o resto (o guardado antes do 2.4.11) não marca
  const horas = typeof a.horasSemAtualizacao === 'number' && Number.isInteger(a.horasSemAtualizacao) && a.horasSemAtualizacao >= 1 && a.horasSemAtualizacao <= MAX_HORAS_SEM_ATUALIZACAO
    ? a.horasSemAtualizacao : null;
  return {
    ...a, prazoManual: a.prazoManual === true, horasSemAtualizacao: horas,
    // os grupos (2.4): só os bem formados (o guardado antes do 2.4 não tem nenhum)
    partes: Array.isArray(a.partes) ? a.partes.filter((g) => g && typeof g.nome === 'string' && g.nome.trim()).map((g) => ({ nome: g.nome.trim(), lugar: g.lugar === 'lateral' ? 'lateral' : 'meio' })) : [],
  };
}

type EtapaInicial = Omit<EtapaPainel, 'id' | 'avisar' | 'resultado'> & { chave: string };
const CLASSIFICADO: CampoObrigatorio[] = ['cliente', 'relato', 'assunto', 'tipo', 'gravidade'];
/**
 * Os painéis com que o módulo nasce. O Suporte segue a escolha do Luan: N1, N2, N3 e DEV como colunas
 * (marcadas como nível, para o escalonamento e a trajetória), mais Novo, Em observação, Resolvido e
 * Fechado. O DEV é o chamado com o desenvolvimento (a correção em si pode andar num filho, no painel
 * Desenvolvimento). As etapas são da equipe: dá para criar, renomear, tirar e mudar a ordem.
 */
export const PAINEIS_INICIAIS: Array<{ chave: string; nome: string; sigla: string; descricao: string; cor: CorPainel; ajustes: AjustesDoPainel; etapas: EtapaInicial[] }> = [
  {
    chave: 'suporte', nome: 'Suporte', sigla: 'SUP', descricao: 'O suporte técnico aos clientes (o antigo Ingline - Suporte).', cor: 'accent',
    ajustes: { ...AJUSTES_PAINEL_PADRAO },
    etapas: [
      { chave: 'novo', nome: 'Novo', tipo: 'entrada', nivel: null, obrigatorios: [] },
      { chave: 'n1', nome: 'N1', tipo: 'andamento', nivel: 1, obrigatorios: ['cliente', 'relato'] },
      { chave: 'n2', nome: 'N2', tipo: 'andamento', nivel: 2, obrigatorios: ['cliente', 'relato', 'assunto'] },
      { chave: 'n3', nome: 'N3', tipo: 'andamento', nivel: 3, obrigatorios: ['cliente', 'relato', 'assunto'] },
      { chave: 'dev', nome: 'DEV', tipo: 'andamento', nivel: 4, obrigatorios: ['cliente', 'relato', 'assunto'] },
      { chave: 'observacao', nome: 'Em observação', tipo: 'andamento', nivel: null, obrigatorios: ['cliente', 'relato', 'assunto', 'solucao'] },
      { chave: 'resolvido', nome: 'Resolvido', tipo: 'resolvido', nivel: null, obrigatorios: [...CLASSIFICADO, 'solucao', 'causa'] },
      { chave: 'fechado', nome: 'Fechado', tipo: 'fechado', nivel: null, obrigatorios: [...CLASSIFICADO, 'solucao', 'causa'] },
    ],
  },
  {
    chave: 'desenvolvimento', nome: 'Desenvolvimento', sigla: 'DEV', descricao: 'O que precisa de programação: correções e melhorias pedidas pelo suporte.', cor: 'roxo',
    ajustes: { ...AJUSTES_PAINEL_PADRAO, contaPrazo: false, fecharSozinhoDias: null, tipos: ['Correção', 'Melhoria', 'Configuração', 'Análise'] },
    etapas: [
      { chave: 'novo', nome: 'Novo', tipo: 'entrada', nivel: null, obrigatorios: [] },
      { chave: 'analise', nome: 'Em análise', tipo: 'andamento', nivel: null, obrigatorios: ['relato'] },
      { chave: 'desenvolvimento', nome: 'Em desenvolvimento', tipo: 'andamento', nivel: null, obrigatorios: ['relato'] },
      { chave: 'teste', nome: 'Em teste', tipo: 'andamento', nivel: null, obrigatorios: ['relato'] },
      { chave: 'entregue', nome: 'Entregue', tipo: 'resolvido', nivel: null, obrigatorios: ['relato', 'solucao'] },
      { chave: 'fechado', nome: 'Fechado', tipo: 'fechado', nivel: null, obrigatorios: ['relato', 'solucao'] },
    ],
  },
];

/** A etapa em que o chamado novo cai: a primeira de entrada (ou a primeira de todas). */
export function etapaDeEntrada(etapas: EtapaPainel[]): EtapaPainel | null {
  return etapas.find((e) => e.tipo === 'entrada') ?? etapas[0] ?? null;
}
/** Para onde o "Assumir" leva o chamado que está na entrada: a primeira etapa de andamento depois dela. */
export function etapaAoAssumir(etapas: EtapaPainel[], atual: string): EtapaPainel | null {
  const i = etapas.findIndex((e) => e.id === atual);
  if (i < 0 || etapas[i]!.tipo !== 'entrada') return null;
  return etapas.slice(i + 1).find((e) => e.tipo === 'andamento') ?? null;
}
/** Para onde o "Reabrir" leva: a primeira etapa de andamento (o N1, no Suporte). */
export function etapaAoReabrir(etapas: EtapaPainel[]): EtapaPainel | null {
  return etapas.find((e) => e.tipo === 'andamento') ?? etapaDeEntrada(etapas);
}
export function situacaoDaEtapa(tipo: TipoEtapa): SituacaoDoChamado {
  return tipo === 'fechado' ? 'fechado' : tipo === 'resolvido' ? 'resolvido' : 'aberto';
}
export type SituacaoDoChamado = 'aberto' | 'resolvido' | 'fechado';
export const NOME_SITUACAO_CHAMADO: Record<SituacaoDoChamado, string> = { aberto: 'Em aberto', resolvido: 'Resolvido', fechado: 'Fechado' };

/** Mover para um nível acima é escalonar; para um abaixo, voltar de nível. Os dois pedem o motivo. */
export function movimentoDeNivel(de: Pick<EtapaPainel, 'nivel'> | null | undefined, para: Pick<EtapaPainel, 'nivel'> | null | undefined): 'sobe' | 'desce' | null {
  if (!de?.nivel || !para?.nivel || de.nivel === para.nivel) return null;
  return para.nivel > de.nivel ? 'sobe' : 'desce';
}

// =====================================================================
//  OS CAMPOS DE CADA PAINEL (o pedido do Luan na prévia: "vou ter outros painéis, então nem sempre
//  vai ser assuntos")
// =====================================================================

/**
 * Os campos que já vêm com o módulo e que cada painel liga ou desliga. Desligado, o campo some da
 * ficha, do Abrir chamado, do cartão e da lista daquele painel e deixa de ser pedido nas regras; o que
 * já estava preenchido fica guardado (volta se o campo for ligado de novo). O resto do chamado (a
 * descrição, o responsável, as etiquetas) está em todo painel: é o próprio chamado.
 *
 * Desde o 2.1.2 (o Luan: "quero poder editar tbm os campos personalizados do painel pq tem muitos que a depender
 * do painel que eu cria, n vou usar"), o painel de Gestão também desliga o cliente e o contato, o relato do
 * cliente, a solução e a causa e a prioridade — um painel de atividades internas não tem cliente nem prazo. Sem a
 * prioridade, o painel não contava prazo (desde o 2.4.8, o prazo vem do assunto: sem o assunto, não conta). O problema (ITIL) continua pedindo a solução e a causa para fechar.
 */
export const CAMPOS_DO_SISTEMA = ['assunto', 'tipo', 'gravidade', 'alcance', 'produtos', 'operadoras', 'cliente', 'relato', 'solucao', 'prioridade', 'tempo'] as const;
export type CampoDoSistema = (typeof CAMPOS_DO_SISTEMA)[number];
/** Os que o painel de Vendas liga e desliga (a negociação sempre tem a empresa e não tem relato, solução nem prioridade). */
export const CAMPOS_DO_SISTEMA_DE_VENDAS: readonly CampoDoSistema[] = ['assunto', 'tipo', 'gravidade', 'alcance', 'produtos', 'operadoras'];
/** Os campos do sistema que o painel liga e desliga, na ordem da tela (os do chamado primeiro). */
export const camposDoSistemaDoTipo = (tipo: TipoDePainel): readonly CampoDoSistema[] => (tipo === 'vendas'
  ? CAMPOS_DO_SISTEMA_DE_VENDAS
  : ['cliente', 'relato', 'prioridade', 'solucao', 'assunto', 'tipo', 'gravidade', 'alcance', 'produtos', 'operadoras', 'tempo']);
export const NOME_CAMPO_DO_SISTEMA: Record<CampoDoSistema, string> = {
  assunto: 'Assunto', tipo: 'Tipo', gravidade: 'Gravidade', alcance: 'Alcance', produtos: 'Produtos', operadoras: 'Operadoras',
  cliente: 'Cliente e contato', relato: 'Relato do cliente', solucao: 'Solução e causa', prioridade: 'Prioridade', tempo: 'Tempo gasto',
};
export const DICA_CAMPO_DO_SISTEMA: Record<CampoDoSistema, string> = {
  assunto: 'A árvore de assuntos (até 3 níveis), com a descrição, o checklist, o de-para e o prazo de solução de cada um. Desligado, o painel não conta prazo.',
  tipo: '"Que tratativa foi essa?": as opções são deste painel.',
  gravidade: 'Quanto o problema pesa (de Inoperância a Não se aplica). Sugere a prioridade (Ajustes › Prazos).',
  alcance: 'Quantos o problema atinge no cliente (a empresa toda, um setor, uma pessoa). Com a gravidade, sugere a prioridade.',
  produtos: 'Os do cliente aparecem primeiro; os outros vêm do catálogo.',
  operadoras: 'As dos circuitos do cliente aparecem primeiro.',
  cliente: 'A empresa do cadastro e quem pediu (o nome e o WhatsApp). Desligado, o chamado é interno: não tem cliente nem aviso ao cliente.',
  relato: 'O que o cliente contou, com as palavras dele.',
  solucao: 'Como foi resolvido e por que aconteceu. O problema (ITIL) continua pedindo os dois para fechar.',
  prioridade: 'Baixa, Média, Alta ou Crítica: ordena o quadro e os relatórios (o prazo vem do assunto).',
  // 2.3, o Luan no card da implantação: "n precisa disso"
  tempo: 'Os minutos de trabalho de cada um no chamado (o relatório Tempo gasto). Desligado, a ficha não mostra o Registrar tempo; o que já foi registrado fica guardado.',
};
/** O que deixa de ser pedido quando o campo é desligado. */
export const OBRIGATORIOS_DO_CAMPO: Record<CampoDoSistema, CampoObrigatorio[]> = {
  assunto: ['assunto'], tipo: ['tipo'], gravidade: ['gravidade'], alcance: ['alcance'], produtos: ['produto'], operadoras: ['operadora'],
  cliente: ['cliente', 'contato'], relato: ['relato'], solucao: ['solucao', 'causa'], prioridade: ['prioridade'], tempo: ['tempo'],
};
export const campoLigado = (ajustes: Pick<AjustesDoPainel, 'camposDesligados'>, c: CampoDoSistema) => !ajustes.camposDesligados.includes(c);
/**
 * A prioridade que o painel sugere, pelos campos que ele usa: com a gravidade e o alcance, a matriz;
 * só com a gravidade, a coluna "Só a gravidade" (Ajustes › Prazos); sem a gravidade, nenhuma.
 */
export function prioridadeSugeridaDoPainel(
  ajustes: Pick<AjustesDoPainel, 'camposDesligados'>, gravidade: Gravidade | null | undefined, alcance: Alcance | null | undefined,
  prazos: Pick<AjustesPrazos, 'matriz'> & Partial<Pick<AjustesPrazos, 'semAlcance'>>,
): Prioridade | null {
  // sem a prioridade no painel (2.1.2), nenhuma
  if (!campoLigado(ajustes, 'prioridade')) return null;
  return sugestaoPelosCampos({ gravidade: campoLigado(ajustes, 'gravidade'), alcance: campoLigado(ajustes, 'alcance') }, gravidade, alcance, prazos);
}
/**
 * O painel conta prazo? Só com o prazo ligado e o assunto (2.4.8: o prazo vem do assunto; antes, da
 * prioridade — 2.1.2). Sem o campo Assunto no painel, não há prazo — menos no prazo escrito em cada
 * chamado (2.4.11), que não depende do assunto.
 */
export const painelContaPrazo = (ajustes: Pick<AjustesDoPainel, 'contaPrazo' | 'camposDesligados'> & Partial<Pick<AjustesDoPainel, 'prazoManual'>>) =>
  ajustes.contaPrazo && (ajustes.prazoManual === true || campoLigado(ajustes, 'assunto'));
/** O prazo de cada chamado é escrito à mão (2.4.11)? Só com o prazo ligado. */
export const prazoEscritoNoChamado = (ajustes: Pick<AjustesDoPainel, 'contaPrazo'> & Partial<Pick<AjustesDoPainel, 'prazoManual'>>) =>
  ajustes.contaPrazo && ajustes.prazoManual === true;

/** Os campos que quem cuida dos chamados cria em cada painel. O tipo não muda depois de criado. */
export const TIPOS_CAMPO = ['texto', 'texto_longo', 'numero', 'data', 'sim_nao', 'lista', 'lista_varios', 'caixinhas', 'feito', 'checklist', 'modulos', 'documento'] as const;
export type TipoCampo = (typeof TIPOS_CAMPO)[number];
/**
 * Os tipos de campo que o cliente consegue preencher no portal (2.5, o formulário da implantação): os de escrever e de
 * escolher. As caixinhas, o checklist, os módulos e o documento são trabalho da equipe, na ficha.
 */
export const TIPOS_DE_CAMPO_NO_PORTAL: readonly TipoCampo[] = ['texto', 'texto_longo', 'numero', 'data', 'sim_nao', 'lista', 'lista_varios'];
/**
 * Como o campo da implantação aparece no portal (2.6.3, o Luan: "eu quero poder selecionar qual campo o cliente vai preencher ou
 * visualizar nas configurações do painel de implantação"): não aparece (é só da equipe, nem o nome vai), o cliente vê (o nome, o que
 * está preenchido, os arquivos e quando ficou feito) ou o cliente preenche (vê e manda resposta, que espera a equipe aprovar). O "só
 * se está feito" do 2.6.3 saiu no 2.6.4 (o Luan: "n precisa desse 'só se está feito'").
 */
export const MODOS_NO_PORTAL = ['oculto', 've', 'preenche'] as const;
export type ModoNoPortal = (typeof MODOS_NO_PORTAL)[number];
export const NOME_MODO_NO_PORTAL: Record<ModoNoPortal, string> = { oculto: 'Não aparece', ve: 'O cliente vê', preenche: 'O cliente preenche' };
/** Os tipos que o cliente preenche (2.6.3): os de escrever e de escolher, e o documento (só o arquivo). */
export const TIPOS_QUE_O_CLIENTE_PREENCHE: readonly TipoCampo[] = [...TIPOS_DE_CAMPO_NO_PORTAL, 'documento'];
/**
 * Os tipos de marcar (2.6.4): o que o cliente vê deles é cada item, com ✓ e a data. Não têm texto para vazar, e por isso aparecem mesmo
 * sem ninguém escolher; os arquivos deles (o print de um teste) ficam só com a equipe.
 */
export const TIPOS_DE_MARCAR: readonly TipoCampo[] = ['caixinhas', 'feito', 'checklist', 'modulos'];
/**
 * O modo do campo: o escolhido, ou o da chave antiga do 2.5 ("O cliente preenche no portal"). Sem escolha, vale o do tipo: o de marcar
 * aparece; o que tem texto ou arquivo não aparece até alguém escolher (pode ter senha ou IP). O "preenche" num tipo que não se
 * preenche só vê.
 */
export function modoDoCampo(c: { tipo: TipoCampo; modoNoPortal?: ModoNoPortal | null; noPortal?: boolean | null }): ModoNoPortal {
  const m: ModoNoPortal = c.modoNoPortal ?? (c.noPortal ? 'preenche' : TIPOS_DE_MARCAR.includes(c.tipo) ? 've' : 'oculto');
  return m === 'preenche' && !TIPOS_QUE_O_CLIENTE_PREENCHE.includes(c.tipo) ? 've' : m;
}
/**
 * A escolha do portal como se grava e se lê (o mesmo no servidor e na prévia): a escolhida, pelo tipo do campo; o que não é uma escolha
 * (o "só se está feito" do 2.6.3) vira nulo. O `noPortal` do 2.5 continua saindo igual ao "preenche".
 */
export function escolhaDoPortal(tipo: TipoCampo, c: { modoNoPortal?: string | null; noPortal?: boolean | null }): { modoNoPortal: ModoNoPortal | null; noPortal: boolean } {
  const escolhido = MODOS_NO_PORTAL.find((m) => m === c.modoNoPortal) ?? (c.noPortal ? 'preenche' : null);
  const modoNoPortal = escolhido && modoDoCampo({ tipo, modoNoPortal: escolhido });
  return { modoNoPortal, noPortal: modoNoPortal === 'preenche' };
}
export const NOME_TIPO_CAMPO: Record<TipoCampo, string> = {
  texto: 'Texto curto', texto_longo: 'Texto longo', numero: 'Número', data: 'Data', sim_nao: 'Sim ou não',
  lista: 'Lista (escolhe uma opção)', lista_varios: 'Lista (escolhe várias)',
  caixinhas: 'Caixinhas (o que já foi feito)', feito: 'Caixinha única (feito)', checklist: 'Checklist do card', modulos: 'Módulos do produto', documento: 'Documento (arquivo)',
};
export const DICA_TIPO_CAMPO: Record<TipoCampo, string> = {
  texto: 'Uma linha (até 300 letras): um protocolo, uma versão, um número de série.',
  texto_longo: 'Várias linhas; na ficha, fica junto do relato e da descrição.',
  numero: 'Só número (aceita vírgula).',
  data: 'Um dia, como a previsão de entrega.',
  sim_nao: 'Sim ou não (fica vazio até alguém responder).',
  lista: 'Uma das opções que você escrever.',
  lista_varios: 'Uma ou mais das opções que você escrever.',
  caixinhas: 'Uma lista de tarefas: cada opção é uma caixinha, e a ficha mostra quem marcou e quando (a configuração, os testes). As caixinhas são as mesmas em todos os cards do painel.',
  feito: 'Uma caixinha só, para marcar que a atividade foi feita (o nome do campo é a atividade). A ficha mostra quem marcou e quando; marcada, conta como feito na etapa e na aba.',
  checklist: 'Uma lista de tarefas que cada card monta na ficha, porque muda de cliente para cliente (os ramais a configurar no telefone, os do softphone). Cole várias linhas de uma vez: cada linha vira um item. A ficha mostra quem marcou cada um e quando.',
  modulos: 'Os módulos do produto escolhido abaixo (Administração › Produtos), para marcar os que o cliente vai usar. Na etapa que liga no cadastro, os marcados ficam ativos na ficha do cliente (o checklist, que segue outro campo de módulos, só confere o que foi ativado).',
  documento: 'Um ou mais arquivos anexados (a planilha dos ramais, o desenho da URA): PDF, imagem, Word ou Excel, de até 30 MB. Conta como feito com o primeiro arquivo.',
};
/**
 * Os tipos que trocam entre si depois de criado (2.4, o Luan no campo Estrutura da URA: "aqui tem q ter o tipo, documento"):
 * o texto curto, o longo e o documento. O texto escrito fica guardado quando vira documento (e volta se voltar a ser texto).
 * Os outros não trocam: as opções e as marcas não teriam para onde ir.
 */
export const TIPOS_QUE_TROCAM: readonly TipoCampo[] = ['texto', 'texto_longo', 'documento'];
export const tipoTroca = (de: TipoCampo, para: TipoCampo) => de === para || (TIPOS_QUE_TROCAM.includes(de) && TIPOS_QUE_TROCAM.includes(para));
export const ehLista = (t: TipoCampo) => t === 'lista' || t === 'lista_varios';
/**
 * As caixinhas (2.3): cada opção marcada guarda quem marcou e quando (`marcas` do chamado). Os módulos do produto são
 * caixinhas cujas opções vêm do catálogo (Administração › Produtos), não escritas no campo. A caixinha única (2.4.11) é uma
 * caixinha só, a "Feito", que o Gestor cria (`opcoesDaCaixinhaUnica`).
 */
export const ehCaixinhas = (t: TipoCampo) => t === 'caixinhas' || t === 'modulos' || t === 'feito';
/**
 * A caixinha única (2.4.11, o Luan: "checkbox único onde vai ser apenas um check unico identificando que a tividade já foi
 * feita, isso é diferente do check que já tem hoje"): o campo tem uma opção só, a "Feito", que ninguém escreve; o id fica o
 * mesmo quando o campo é salvo de novo (as marcas dos cards apontam para ele).
 */
export const NOME_DA_CAIXINHA_UNICA = 'Feito';
export function opcoesDaCaixinhaUnica(existentes: readonly OpcaoDoCampo[], novoId: () => string): OpcaoDoCampo[] {
  return [{ id: existentes[0]?.id ?? novoId(), nome: NOME_DA_CAIXINHA_UNICA, ativa: true }];
}
/** O campo tem opções escritas pela equipe nos Ajustes (as listas e as caixinhas; os módulos vêm do catálogo). */
export const temOpcoesEscritas = (t: TipoCampo) => ehLista(t) || t === 'caixinhas';
/** O valor do campo é uma lista de opções marcadas (a lista de várias e as caixinhas). */
export const marcaVarias = (t: TipoCampo) => t === 'lista_varios' || ehCaixinhas(t);
/**
 * Até quantos campos um painel tem (os desativados contam; os excluídos, não). Eram 30 (0047); no 2.4.9, 80: no painel da
 * implantação, cada caixinha "Checklist na Implantação" cria um campo, e o painel do Luan chegou aos 30 ("fui habilitar aqui
 * e deu isso", 17/11).
 */
export const MAX_CAMPOS_DO_PAINEL = 80;
export const MAX_OPCOES_DO_CAMPO = 50;
/** Até quantas letras cabem no texto curto e no longo. */
export const MAX_LETRAS_DO_CAMPO = { texto: 300, texto_longo: 5000 } as const;

/**
 * Uma opção do campo. A `pasta` (2.3, só nas caixinhas: "como se fosse pastas das configurações … do servidor, do asterisk,
 * do linepbx web, dos módulos"): as caixinhas da mesma pasta ficam juntas na ficha, com a conta de cada uma.
 */
export type OpcaoDoCampo = { id: string; nome: string; ativa: boolean; pasta?: string | null };
/** As caixinhas em pastas, na ordem: primeiro as sem pasta, depois cada pasta na ordem em que aparece. */
export type PastaDasCaixinhas = { pasta: string | null; opcoes: OpcaoDoCampo[] };
export function pastasDasCaixinhas(opcoes: readonly OpcaoDoCampo[]): PastaDasCaixinhas[] {
  const sem: OpcaoDoCampo[] = [];
  const pastas = new Map<string, PastaDasCaixinhas>();
  for (const o of opcoes) {
    const nome = o.pasta?.trim();
    if (!nome) { sem.push(o); continue; }
    const k = paraBusca(nome);
    const p = pastas.get(k) ?? { pasta: nome, opcoes: [] };
    p.opcoes.push(o);
    pastas.set(k, p);
  }
  return [...(sem.length ? [{ pasta: null, opcoes: sem }] : []), ...pastas.values()];
}
/**
 * O que mudou nas caixinhas (2.3, o "Editar as caixinhas" do card), para a auditoria: as incluídas, as renomeadas, as que
 * mudaram de pasta, as desativadas e as reativadas; só a ordem, quando nada disso mudou.
 */
export function mudancasDasCaixinhas(antes: readonly OpcaoDoCampo[], depois: readonly OpcaoDoCampo[]): string[] {
  const e = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
  const pasta = (o: OpcaoDoCampo) => o.pasta?.trim() || null;
  const velha = new Map(antes.map((o) => [o.id, o]));
  const incluiu: string[] = []; const renomeou: string[] = []; const mudouDePasta: string[] = []; const desativou: string[] = []; const reativou: string[] = [];
  for (const o of depois) {
    const v = velha.get(o.id);
    if (!v) { if (o.ativa) incluiu.push(pasta(o) ? `${o.nome} (${pasta(o)})` : o.nome); continue; }
    if (v.nome !== o.nome) renomeou.push(`${v.nome} para ${o.nome}`);
    if (pasta(v) !== pasta(o) && o.ativa) mudouDePasta.push(`${o.nome} ${pasta(o) ? `para a pasta ${pasta(o)}` : 'para fora das pastas'}`);
    if (v.ativa && !o.ativa) desativou.push(o.nome);
    if (!v.ativa && o.ativa) reativou.push(o.nome);
  }
  // a que sumiu da lista foi excluída (2.4: as caixinhas não ficam desativadas)
  const ficam = new Set(depois.map((o) => o.id));
  const excluiu = antes.filter((o) => !ficam.has(o.id)).map((o) => o.nome);
  const partes = [
    incluiu.length ? `incluiu ${e(incluiu)}` : '', renomeou.length ? `renomeou ${e(renomeou)}` : '', mudouDePasta.length ? `levou ${e(mudouDePasta)}` : '',
    desativou.length ? `desativou ${e(desativou)}` : '', reativou.length ? `reativou ${e(reativou)}` : '', excluiu.length ? `excluiu ${e(excluiu)}` : '',
  ].filter(Boolean);
  if (!partes.length && antes.map((o) => o.id).join() !== depois.map((o) => o.id).join()) partes.push('mudou a ordem');
  return partes;
}
export type CampoPersonalizado = {
  id: string;
  painelId: string;
  nome: string;
  tipo: TipoCampo;
  /** a explicação que aparece embaixo do campo (na ficha e no Abrir chamado) */
  dica: string | null;
  /** as opções, só nas listas (a que sai fica desativada: o chamado que já a tem continua com ela) */
  opcoes: OpcaoDoCampo[];
  /** desativado, some da ficha e do Abrir chamado; o que já foi preenchido fica guardado */
  ativo: boolean;
  ordem: number;
  /**
   * Na lista de uma opção: quem trabalha no painel inclui uma opção nova ali mesmo, no Abrir chamado e na ficha
   * (2.0.3, a Indicação: "a indicação tem q ser predefinido e eu tenho que conseguir criar por aqui mesmo").
   */
  incluirNaHora: boolean;
  /**
   * A parte da ficha (2.3, a implantação: "Curadoria", "Configuração", "Testes"): com ela, o campo sai da classificação e
   * vai para o meio da ficha, junto dos outros da mesma parte. Nulo: onde sempre ficou.
   */
  parte: string | null;
  /** Só aparece quando o chamado tem este produto (2.3: o bloco do LineChat, o do LinePBX). Nulo: sempre. */
  produtoId: string | null;
  /**
   * O checklist dos módulos (2.3, o Luan: "é a curadoria que define quais módulos devem ser ativos, aqui é só um checklist
   * do que foi solicitado na curadoria"): num campo de módulos, o outro campo de módulos do mesmo produto de onde vêm as
   * opções — só os módulos marcados lá aparecem aqui, e a conta da parte é deles. Nulo: o campo é a escolha.
   */
  escolhidosEm?: string | null;
  /**
   * Recebe anexos (2.3, o Luan: "no caso eu quis dizer todas as opções de curadoria, de configuração n precisa n"): o Anexar
   * do campo (e o clipe de cada caixinha). Desligado, o campo não recebe; o que já foi anexado continua lá.
   */
  anexos?: boolean;
  /**
   * A largura no grupo do meio da ficha (2.4.7, o Luan: "escolher na hora de cadastrar um campo se ele vai ocupar metade do
   * espaço como o de operadora doadora ou vai ser todo como esse da faixa numérica"): metade (dois lado a lado) ou a linha
   * inteira. Nulo: pelo tipo, como antes (larguraDoCampo).
   */
  largura?: LarguraDoCampo | null;
  /**
   * De onde vêm os itens (2.4.8, o Luan: "quero que os campos de outras etapas que eu selecionar … gere esse checklist na
   * implantação"): num Checklist do card, os campos deste painel cujo conteúdo vira item — cada linha de um texto longo, cada
   * opção escolhida numa lista de várias; o texto curto e a lista de uma opção viram um item com o nome do campo. O checklist
   * acompanha: o que entra lá aparece, o que sai some. Vazio: só os itens incluídos à mão.
   */
  origens?: string[];
  /**
   * O cliente preenche no portal (2.5, o Luan: "uma opção que o cliente vai preencher algumas informações necessárias para a
   * curadoria como ramais, usuários do callcenter, estrutura da URA, e a gente também vai poder preencher para ele … e isso já
   * deve refletir no campo de curadoria"): o campo aparece no formulário da implantação do portal do cliente, e o que ele
   * escrever lá é o valor do campo no card. Só nos tipos de `TIPOS_DE_CAMPO_NO_PORTAL`.
   */
  noPortal?: boolean;
  /** Como aparece no portal (2.6.3): não aparece, o cliente vê ou o cliente preenche. Nulo: ninguém escolheu, e vale o do tipo (`modoDoCampo`). */
  modoNoPortal?: ModoNoPortal | null;
};
/** Ligar ou desligar o checklist na Implantação de um campo (2.4.8): a caixinha ao lado do campo, em Configurar › Campos. */
export const ChecklistNaImplantacaoSchema = z.object({ ligar: z.boolean() });
export type ChecklistNaImplantacaoEntrada = z.input<typeof ChecklistNaImplantacaoSchema>;
/** Os tipos de campo que podem gerar os itens de um checklist do card (2.4.8). */
export const TIPOS_QUE_GERAM_ITENS: readonly TipoCampo[] = ['texto', 'texto_longo', 'lista', 'lista_varios'];
export const MAX_ORIGENS_DO_CHECKLIST = 20;
export const LARGURAS_DO_CAMPO = ['metade', 'inteiro'] as const;
export type LarguraDoCampo = (typeof LARGURAS_DO_CAMPO)[number];
export const NOME_LARGURA_DO_CAMPO: Record<LarguraDoCampo, string> = { metade: 'Metade', inteiro: 'Linha inteira' };
/**
 * A largura que o campo ocupa no grupo do meio da ficha: a escolhida ou, sem escolha, a do tipo (o texto longo, o documento e as
 * caixinhas, a linha inteira; o resto, metade, lado a lado com o vizinho).
 */
export function larguraDoCampo(c: Pick<CampoPersonalizado, 'tipo' | 'largura'>): LarguraDoCampo {
  if (c.largura === 'metade' || c.largura === 'inteiro') return c.largura;
  return c.tipo === 'texto_longo' || c.tipo === 'documento' || c.tipo === 'caixinhas' || c.tipo === 'checklist' || c.tipo === 'modulos' ? 'inteiro' : 'metade';
}
/**
 * Quem marcou cada caixinha e quando (2.3), pelo id do campo e da opção. O valor do campo continua a lista das marcadas; isto
 * é o que a ficha escreve ao lado ("Luan, 28/10 14:32"). Desmarcar tira a marca.
 */
export type MarcaDaCaixinha = { porId: string | null; porNome: string | null; em: string };
export type MarcasDosCampos = Record<string, Record<string, MarcaDaCaixinha>>;
/** O valor de um campo no chamado: texto, número, sim/não, a data (AAAA-MM-DD) ou o id das opções. */
export type ValorDoCampo = string | number | boolean | string[];
/** Os valores dos campos do painel num chamado, pelo id do campo. */
export type ValoresDosCampos = Record<string, ValorDoCampo>;

/** Nas regras (o que é obrigatório), o campo do painel aparece como "campo:<id>", ao lado dos do sistema. */
export type ChaveDeCampo = `campo:${string}`;
export type Obrigatorio = CampoObrigatorio | ChaveDeCampo;
export const chaveDoCampo = (id: string): ChaveDeCampo => `campo:${id}`;
export const idDaChave = (k: string): string | null => (k.startsWith('campo:') ? k.slice(6) : null);

/**
 * O que pode ser pedido num painel, na ordem da ficha: os campos do sistema que ele usa (sem o assunto,
 * se o assunto está desligado) e os campos dele que estão ativos.
 */
export function obrigatoriosDoPainel(ajustes: Pick<AjustesDoPainel, 'camposDesligados'>, campos: Array<Pick<CampoPersonalizado, 'id' | 'ativo'>>, tipo: TipoDePainel = 'gestao'): Obrigatorio[] {
  const fora = new Set<string>(ajustes.camposDesligados.flatMap((c) => OBRIGATORIOS_DO_CAMPO[c]));
  return [...CAMPOS_CHAMADO.filter((c) => !fora.has(c) && campoDoTipo(tipo, c)), ...campos.filter((c) => c.ativo).map((c) => chaveDoCampo(c.id))];
}
/** Só o que vale no painel, sem repetir e na ordem da ficha (o que não pode ser pedido lá sai). */
export function limparObrigatorios(xs: readonly string[], validos: readonly Obrigatorio[]): Obrigatorio[] {
  const pedidos = new Set(xs);
  return validos.filter((v) => pedidos.has(v));
}
/**
 * O nome que um campo do painel não pode ter: o de um campo que todo chamado já tem (Cliente, Solução…)
 * ou o de um campo do sistema que o painel usa (com o Assunto desligado, "Assunto" pode ser um campo do
 * painel). Devolve o nome do campo do sistema que bate, ou nulo.
 */
export function nomeDoSistemaIgual(nome: string, ajustes: Pick<AjustesDoPainel, 'camposDesligados'>, tipo: TipoDePainel = 'gestao'): string | null {
  const fora = new Set<string>(ajustes.camposDesligados.flatMap((c) => OBRIGATORIOS_DO_CAMPO[c]));
  const nomes = [
    'Título', 'Etiquetas', 'Checklist', 'Tempo gasto', 'Solução de contorno', 'Validação',
    ...(tipo === 'vendas' ? ['Empresa', 'Motivo da perda'] : []),
    ...CAMPOS_CHAMADO.filter((c) => !fora.has(c) && campoDoTipo(tipo, c)).map((c) => NOME_CAMPO[c]),
    ...CAMPOS_DO_SISTEMA.filter((c) => !ajustes.camposDesligados.includes(c)).map((c) => NOME_CAMPO_DO_SISTEMA[c]),
  ];
  return nomes.find((n) => paraBusca(n) === paraBusca(nome)) ?? null;
}

/** O nome de um obrigatório para a tela e as mensagens ("Assunto", "Versão publicada"). */
export function nomeDoObrigatorio(k: string, campos: ReadonlyArray<Pick<CampoPersonalizado, 'id' | 'nome'>> = []): string {
  const id = idDaChave(k);
  if (id) return campos.find((c) => c.id === id)?.nome ?? 'um campo do painel';
  return NOME_CAMPO[k as keyof typeof NOME_CAMPO] ?? k;
}

/** Tem valor? (o zero e o "não" contam como respondidos; o texto em branco e a lista vazia, não) */
export function valorPreenchido(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'number') return Number.isFinite(v);
  return typeof v === 'boolean';
}

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATA_BR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const diaExiste = (a: number, m: number, d: number) => {
  const x = new Date(Date.UTC(a, m - 1, d));
  return a >= 1900 && a <= 2200 && x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
};
const SIM = new Set(['sim', 's', 'true', '1', 'yes', 'y', 'verdadeiro']);
const NAO = new Set(['nao', 'n', 'false', '0', 'no', 'falso']);

export type ValorConferido = { ok: true; valor: ValorDoCampo | null } | { ok: false; erro: string };

/**
 * Confere e arruma o valor de um campo (o que vem da tela, do n8n ou do robô): o número com vírgula, a
 * data em dia/mês/ano, o "sim" escrito, a opção da lista pelo id ou pelo nome. Vazio vale como "tirar o
 * valor". A opção desativada só fica se o chamado já estava com ela (`atual`).
 */
export function normalizarValorDoCampo(campo: Pick<CampoPersonalizado, 'nome' | 'tipo' | 'opcoes'>, v: unknown, atual: ValorDoCampo | null = null): ValorConferido {
  const erro = (m: string): ValorConferido => ({ ok: false, erro: `${campo.nome}: ${m}` });
  if (v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)) return { ok: true, valor: null };
  switch (campo.tipo) {
    case 'texto':
    case 'texto_longo': {
      if (typeof v !== 'string' && typeof v !== 'number') return erro('escreva um texto');
      const s = String(v).replace(/\r\n?/g, '\n').trim();
      const max = MAX_LETRAS_DO_CAMPO[campo.tipo];
      if (s.length > max) return erro(`vai até ${max} letras`);
      return { ok: true, valor: campo.tipo === 'texto' ? s.replace(/\s*\n\s*/g, ' ') : s };
    }
    case 'numero': {
      let n = Number.NaN;
      if (typeof v === 'number') n = v;
      else if (typeof v === 'string') {
        const s = v.trim().replace(/\s/g, '');
        // "1.234,5" (do jeito brasileiro) e "1234.5"
        n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
      }
      if (!Number.isFinite(n) || Math.abs(n) > 1e12) return erro('escreva um número');
      return { ok: true, valor: n };
    }
    case 'data': {
      if (typeof v !== 'string') return erro('escreva a data (dia/mês/ano)');
      const s = v.trim();
      const iso = DATA_ISO.exec(s.slice(0, 10));
      if (iso && diaExiste(Number(iso[1]), Number(iso[2]), Number(iso[3]))) return { ok: true, valor: `${iso[1]}-${iso[2]}-${iso[3]}` };
      const br = DATA_BR.exec(s);
      if (br && diaExiste(Number(br[3]), Number(br[2]), Number(br[1]))) return { ok: true, valor: `${br[3]}-${br[2]!.padStart(2, '0')}-${br[1]!.padStart(2, '0')}` };
      return erro('escreva a data (dia/mês/ano)');
    }
    case 'sim_nao': {
      if (typeof v === 'boolean') return { ok: true, valor: v };
      const s = paraBusca(String(v)).trim();
      if (SIM.has(s)) return { ok: true, valor: true };
      if (NAO.has(s)) return { ok: true, valor: false };
      return erro('responda sim ou não');
    }
    case 'lista':
    case 'lista_varios':
    case 'caixinhas':
    case 'modulos': {
      const pedidos: unknown[] | null = Array.isArray(v) ? v : typeof v === 'string' ? (marcaVarias(campo.tipo) ? v.split(/[;\n]/) : [v]) : null;
      if (!pedidos || pedidos.some((x) => typeof x !== 'string')) return erro('escolha uma das opções');
      const ja = new Set(Array.isArray(atual) ? atual : typeof atual === 'string' ? [atual] : []);
      const ids: string[] = [];
      for (const bruto of pedidos as string[]) {
        const t = bruto.trim();
        if (!t) continue;
        const o = campo.opcoes.find((x) => x.id === t) ?? campo.opcoes.find((x) => paraBusca(x.nome) === paraBusca(t));
        if (!o || (!o.ativa && !ja.has(o.id))) {
          const ativas = campo.opcoes.filter((x) => x.ativa).map((x) => x.nome);
          return erro(`"${t}" não é uma das opções${ativas.length ? ` (${ativas.join(', ')})` : ''}`);
        }
        if (!ids.includes(o.id)) ids.push(o.id);
      }
      if (!ids.length) return { ok: true, valor: null };
      if (campo.tipo === 'lista' && ids.length > 1) return erro('escolha uma opção só');
      return { ok: true, valor: campo.tipo === 'lista' ? ids[0]! : ids };
    }
    // a caixinha única (2.4.11): marcada (a lista com a caixinha) ou não; o sim, o "feito", o "x" e o id marcam, o não desmarca
    case 'feito': {
      const o = campo.opcoes[0];
      const x: unknown = Array.isArray(v) ? (v.length === 1 ? v[0] : undefined) : v;
      const nao = () => erro('marque como feito (sim) ou desmarque (não)');
      if (!o) return nao();
      if (typeof x === 'boolean') return { ok: true, valor: x ? [o.id] : null };
      if (typeof x !== 'string') return nao();
      const s = paraBusca(x).trim();
      if (x.trim() === o.id || SIM.has(s) || s === 'x' || s === 'feito' || s === paraBusca(o.nome)) return { ok: true, valor: [o.id] };
      if (NAO.has(s)) return { ok: true, valor: null };
      return nao();
    }
    // o documento (2.4) é o que foi anexado: o Gestor conta os arquivos sozinho
    case 'documento':
      return erro('anexe o arquivo pela ficha (o Anexar do campo)');
    // o checklist do card (2.4.8): os itens moram à parte (`listas`), e entram pela ficha
    case 'checklist':
      return erro('inclua os itens pela ficha (o checklist do card)');
    default:
      return erro('tipo de campo desconhecido');
  }
}

/** O valor como se lê: "Sim", "12/10/2026", "1.234,5", os nomes das opções. Vazio = "". */
export function textoDoValor(campo: Pick<CampoPersonalizado, 'tipo' | 'opcoes'>, v: ValorDoCampo | null | undefined): string {
  if (!valorPreenchido(v)) return '';
  switch (campo.tipo) {
    case 'numero': return typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 6 }) : String(v);
    case 'data': { const m = DATA_ISO.exec(String(v)); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v); }
    case 'sim_nao': return v === true ? 'Sim' : v === false ? 'Não' : String(v);
    case 'documento': return typeof v === 'number' ? `${v} ${v === 1 ? 'arquivo' : 'arquivos'}` : String(v);
    case 'lista':
    case 'lista_varios':
    case 'caixinhas':
    case 'feito':
    case 'modulos': {
      const ids = Array.isArray(v) ? v : [String(v)];
      return ids.map((id) => campo.opcoes.find((o) => o.id === id)?.nome ?? '(opção que saiu)').join(', ');
    }
    default: return String(v);
  }
}

/** Os valores dos campos ativos, como se leem (para a busca da lista). */
export function textosDosCampos(campos: ReadonlyArray<Pick<CampoPersonalizado, 'id' | 'tipo' | 'opcoes' | 'ativo'>>, valores: ValoresDosCampos): string[] {
  return campos.filter((c) => c.ativo).map((c) => textoDoValor(c, valores[c.id])).filter(Boolean);
}

/** Os valores que o chamado mostra: só os dos campos ativos do painel dele (o resto fica guardado). */
export function valoresVisiveis(campos: ReadonlyArray<Pick<CampoPersonalizado, 'id' | 'painelId' | 'ativo'>>, painelId: string, valores: ValoresDosCampos | null | undefined): ValoresDosCampos {
  const out: ValoresDosCampos = {};
  for (const c of campos) if (c.painelId === painelId && c.ativo && valorPreenchido(valores?.[c.id])) out[c.id] = valores![c.id]!;
  return out;
}

/**
 * Acha o campo do painel pelo id ou pelo nome (o n8n e o robô podem mandar "Versão publicada" em vez do
 * id), sem ligar para maiúscula e acento.
 */
export function acharCampo<T extends Pick<CampoPersonalizado, 'id' | 'nome'>>(campos: readonly T[], chave: string): T | undefined {
  const k = chave.trim();
  return campos.find((c) => c.id === k) ?? campos.find((c) => paraBusca(c.nome) === paraBusca(k));
}

/** O mesmo valor? (a ordem das opções marcadas não conta) */
export function mesmoValorDoCampo(a: ValorDoCampo | null | undefined, b: ValorDoCampo | null | undefined): boolean {
  const norm = (v: ValorDoCampo | null | undefined) => (!valorPreenchido(v) ? null : Array.isArray(v) ? [...v].sort() : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * Os campos que vieram num pedido (abrir ou mudar o chamado), conferidos contra os campos do painel: o
 * campo existe (pelo id ou pelo nome) e está ativo, e o valor serve (`normalizarValorDoCampo`). O
 * servidor e a prévia leem igual, com as mesmas mensagens.
 */
export function lerCamposDoPedido(
  doPainel: readonly CampoPersonalizado[], painelNome: string, pedidos: Record<string, unknown>, atuais: ValoresDosCampos = {},
): { ok: true; itens: Array<{ campo: CampoPersonalizado; valor: ValorDoCampo | null }> } | { ok: false; erro: string } {
  const itens: Array<{ campo: CampoPersonalizado; valor: ValorDoCampo | null }> = [];
  for (const [chave, v] of Object.entries(pedidos)) {
    const c = acharCampo(doPainel, chave);
    if (!c) return { ok: false, erro: `O painel ${painelNome} não tem o campo "${chave}".` };
    if (!c.ativo) return { ok: false, erro: `O campo ${c.nome} foi desativado no painel ${painelNome}.` };
    if (itens.some((i) => i.campo.id === c.id)) return { ok: false, erro: `O campo ${c.nome} veio duas vezes.` };
    const r = normalizarValorDoCampo(c, v, atuais[c.id] ?? null);
    if (!r.ok) return { ok: false, erro: r.erro };
    itens.push({ campo: c, valor: r.valor });
  }
  return { ok: true, itens };
}

// =====================================================================
//  O CÓDIGO DO CHAMADO E AS REFERÊNCIAS NO TEXTO
// =====================================================================

export const SiglaSchema = z.string().trim().toUpperCase().regex(/^[A-Z]{2,5}$/, 'A sigla tem de 2 a 5 letras, sem acento (ex.: SUP)');
export const codigoDoChamado = (sigla: string, numero: number) => `${sigla}-${numero}`;
/** "sup-12", "SUP 12", "SUP-12" → { sigla: 'SUP', numero: 12 }. */
export function lerCodigo(t: string | null | undefined): { sigla: string; numero: number } | null {
  const m = /^\s*([A-Za-z]{2,5})[\s-]*(\d{1,7})\s*$/.exec(t ?? '');
  return m ? { sigla: m[1]!.toUpperCase(), numero: Number(m[2]) } : null;
}

/** Códigos escritos no texto: os do Gestor (SUP-12) e os do LineChat antigo (IS-4280). */
const REFERENCIA = /\b([A-Z]{2,5})-(\d{1,7})\b/g;
export function referenciasNoTexto(...textos: Array<string | null | undefined>): string[] {
  const vistos = new Set<string>();
  for (const t of textos) for (const m of (t ?? '').matchAll(REFERENCIA)) vistos.add(`${m[1]}-${m[2]}`);
  return [...vistos];
}
/** O texto em pedaços, com as referências separadas (a tela as transforma em link). */
export function pedacosComReferencias(t: string): Array<{ texto: string } | { codigo: string }> {
  const out: Array<{ texto: string } | { codigo: string }> = [];
  let ultimo = 0;
  for (const m of t.matchAll(REFERENCIA)) {
    if (m.index! > ultimo) out.push({ texto: t.slice(ultimo, m.index) });
    out.push({ codigo: m[0] });
    ultimo = m.index! + m[0].length;
  }
  if (ultimo < t.length) out.push({ texto: t.slice(ultimo) });
  return out;
}

// =====================================================================
//  AS CITAÇÕES NAS ANOTAÇÕES (@)
// =====================================================================

/** Uma letra sem acento e minúscula: o nome citado não liga para acento nem maiúscula. */
const letraDeBusca = (c: string) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ehLetra = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
const nomeLimpo = (n: string) => n.trim().replace(/\s+/g, ' ');

export type CitacaoNoTexto = { id: string; nome: string; inicio: number; fim: number };

/**
 * As citações de uma anotação (13/10, o pedido do Luan na prévia: "citar colegas nos comentários, e
 * nesse momento eles recebem notificação, sem necessariamente serem observadores"): o "@" seguido do
 * nome de alguém da lista — o nome inteiro ("@Bruno Teixeira") ou só o primeiro, quando só uma pessoa
 * da lista se chama assim ("@Bruno"). Maiúscula e acento não importam, e o nome mais comprido ganha.
 * O "@" grudado numa palavra (o e-mail fulano@empresa.com) não é citação.
 */
export function citacoesNoTexto(texto: string, pessoas: ReadonlyArray<{ id: string; nome: string }>): CitacaoNoTexto[] {
  if (!texto.includes('@') || !pessoas.length) return [];
  const comOPrimeiro = new Map<string, number>();
  for (const p of pessoas) {
    const k = paraBusca(nomeLimpo(p.nome).split(' ')[0]);
    comOPrimeiro.set(k, (comOPrimeiro.get(k) ?? 0) + 1);
  }
  const alvo = (n: string) => [...n].map(letraDeBusca).join('');
  const candidatos = pessoas.flatMap((p) => {
    const nome = nomeLimpo(p.nome);
    const primeiro = nome.split(' ')[0]!;
    const xs = [{ p, alvo: alvo(nome) }];
    if (primeiro !== nome && comOPrimeiro.get(paraBusca(primeiro)) === 1) xs.push({ p, alvo: alvo(primeiro) });
    return xs;
  }).filter((c) => c.alvo).sort((a, b) => b.alvo.length - a.alvo.length);
  const achadas: CitacaoNoTexto[] = [];
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] !== '@' || ehLetra(texto[i - 1])) continue;
    for (const c of candidatos) {
      const fim = i + 1 + c.alvo.length;
      if (fim > texto.length || ehLetra(texto[fim])) continue;
      if (alvo(texto.slice(i + 1, fim)) !== c.alvo) continue;
      achadas.push({ id: c.p.id, nome: nomeLimpo(c.p.nome), inicio: i, fim });
      i = fim - 1;
      break;
    }
  }
  return achadas;
}

/** "Bruno", "Bruno e Marina", "Bruno, Marina e Lúcio". */
export function emLista(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;
}

/** Quem a anotação cita: cada pessoa uma vez, na ordem em que aparece. */
export function citadosNoTexto(texto: string, pessoas: ReadonlyArray<{ id: string; nome: string }>): PessoaCurta[] {
  const vistos = new Set<string>();
  const out: PessoaCurta[] = [];
  for (const c of citacoesNoTexto(texto, pessoas)) if (!vistos.has(c.id)) { vistos.add(c.id); out.push({ id: c.id, nome: c.nome }); }
  return out;
}

/** O texto em pedaços: o que é citação (a tela destaca) e o que não é. */
export function pedacosComCitacoes(texto: string, pessoas: ReadonlyArray<{ id: string; nome: string }>): Array<{ texto: string; citado?: PessoaCurta }> {
  const out: Array<{ texto: string; citado?: PessoaCurta }> = [];
  let ultimo = 0;
  for (const c of citacoesNoTexto(texto, pessoas)) {
    if (c.inicio > ultimo) out.push({ texto: texto.slice(ultimo, c.inicio) });
    out.push({ texto: texto.slice(c.inicio, c.fim), citado: { id: c.id, nome: c.nome } });
    ultimo = c.fim;
  }
  if (ultimo < texto.length) out.push({ texto: texto.slice(ultimo) });
  return out;
}

/**
 * Enquanto a pessoa escreve: o "@" que ela está digitando antes do cursor ("…fala com @bru" → "bru"),
 * para abrir a lista dos colegas. Nulo quando o cursor não está numa citação.
 */
export function citacaoDigitando(texto: string, cursor: number): { inicio: number; busca: string } | null {
  const antes = texto.slice(0, cursor);
  const at = antes.lastIndexOf('@');
  if (at < 0 || ehLetra(antes[at - 1])) return null;
  const busca = antes.slice(at + 1);
  // nome não tem pontuação: "@Bruno Teixeira?" já é uma citação terminada, não uma busca
  if (busca.length > 40 || /^\s/.test(busca) || /[^\p{L}\p{N} '-]/u.test(busca) || (busca.match(/ /g) ?? []).length > 2) return null;
  return { inicio: at, busca };
}

// =====================================================================
//  O QUE FALTA PARA ENTRAR NUMA ETAPA
// =====================================================================

/** O que a regra dos obrigatórios precisa saber do chamado. */
export type DadosObrigatorios = {
  tipoChamado: TipoChamado;
  clienteId: string | null; contatoNome: string | null; contatoTelefone: string | null;
  /** o e-mail do contato (2.3): também conta como o contato */
  contatoEmail?: string | null;
  relato: string | null; descricao: string | null;
  assuntoId: string | null; tipo: string | null; gravidade: Gravidade | null; alcance: Alcance | null; prioridade: Prioridade | null;
  produtos: string[]; operadoras: string[];
  responsavelId: string | null;
  solucao: string | null; causa: string | null; validacao: string | null;
  checklist: ItemChecklist[];
  tempoMinutos: number;
  /** os valores dos campos do painel (pelo id do campo) */
  campos: ValoresDosCampos;
  /** os campos com um arquivo anexado (2.4.4: o anexo conta como preenchido; sem a lista, nenhum) */
  camposComAnexo?: readonly string[];
  /** os itens dos campos Checklist do card (2.4.8), pelo id do campo: o campo pedido só está feito com itens, todos marcados */
  listas?: ListasDosCampos;
  /** a negociação (painel de Vendas): o valor (a mensalidade) e a ativação em centavos, a empresa que ainda não é cliente e o motivo da perda */
  valor?: number | null;
  ativacao?: number | null;
  empresa?: string | null;
  motivoPerda?: string | null;
};

const preenchido = (v: string | null | undefined) => !!v && v.trim().length > 0;

function falta(c: DadosObrigatorios, campo: Obrigatorio): boolean {
  const id = idDaChave(campo);
  // o campo com um arquivo anexado está preenchido (2.4.4, o Luan: "um documento tem q contar como preenchido o campo")
  if (id) {
    // o checklist do card (2.4.8): com itens, falta enquanto um deles não está marcado; sem nenhum, falta (abaixo)
    // os tirados pelo × (2.4.8) não contam
    const lista = c.listas?.[id]?.filter((i) => !i.tirado);
    if (lista?.length) return lista.some((i) => !i.feito);
    return !valorPreenchido(c.campos[id]) && !c.camposComAnexo?.includes(id);
  }
  switch (campo as CampoObrigatorio) {
    // na negociação, a empresa que ainda não é cliente (escrita à mão) também conta como o cliente
    case 'cliente': return !c.clienteId && !preenchido(c.empresa);
    case 'contato': return !preenchido(c.contatoNome) && !preenchido(c.contatoTelefone) && !preenchido(c.contatoEmail ?? null);
    // o valor que a etapa pede é a mensalidade: não há venda só de ativação (o Luan, em 19/10: "n temos caso
    // de ter só venda, no caso ativação") — a ativação sozinha não basta
    case 'valor': return (c.valor ?? null) === null;
    case 'relato': return !preenchido(c.relato);
    case 'descricao': return !preenchido(c.descricao);
    case 'assunto': return !c.assuntoId;
    case 'tipo': return !preenchido(c.tipo);
    case 'gravidade': return !c.gravidade;
    case 'alcance': return !c.alcance;
    case 'prioridade': return !c.prioridade;
    case 'produto': return !c.produtos.length;
    case 'operadora': return !c.operadoras.length;
    case 'responsavel': return !c.responsavelId;
    case 'solucao': return !preenchido(c.solucao);
    case 'causa': return !preenchido(c.causa);
    // checklist vazio não trava: só o que existe precisa estar marcado
    case 'checklist': return c.checklist.some((i) => !i.feito);
    case 'tempo': return c.tempoMinutos <= 0;
    default: return false;
  }
}

/**
 * O que falta para o chamado entrar na etapa (na ordem da lista de campos). O problema (ITIL) só
 * resolve e fecha com a causa, a solução e a validação, em qualquer painel — o pedido do Eider.
 */
/**
 * Para sair da entrada (o Novo) do painel de Gestão, o chamado precisa de um responsável (2.2, o Luan: "colocar
 * responsável como botão, e ser obrigatório para tirar de novos"): o que sai da fila tem alguém com ele. Vale para
 * qualquer etapa fora da entrada (o andamento, o Resolvido, o Fechado), pelo mover de dentro do painel; trocar de
 * painel não conta. Na negociação (o painel de Vendas), não: o Lead anda sem vendedor, como antes.
 */
export function saidaDaEntradaPedeResponsavel(
  de: Pick<EtapaPainel, 'tipo'> | null | undefined, para: Pick<EtapaPainel, 'tipo'>, painel: { tipo: TipoDePainel },
): boolean {
  return painel.tipo !== 'vendas' && de?.tipo === 'entrada' && para.tipo !== 'entrada';
}

export function faltaParaEtapa(
  c: DadosObrigatorios, etapa: Pick<EtapaPainel, 'tipo' | 'obrigatorios'> & { resultado?: ResultadoDaVenda | null },
  /** de onde o chamado sai e o painel (2.2): sair da entrada do painel de Gestão pede o responsável */
  saida?: { de: Pick<EtapaPainel, 'tipo'> | null | undefined; painel: { tipo: TipoDePainel } },
): Array<Obrigatorio | 'validacao' | 'motivoPerda'> {
  const campos = new Set<Obrigatorio>(etapa.obrigatorios);
  if (saida && saidaDaEntradaPedeResponsavel(saida.de, etapa, saida.painel)) campos.add('responsavel');
  const fechando = etapa.tipo === 'resolvido' || etapa.tipo === 'fechado';
  if (c.tipoChamado === 'problema' && fechando) { campos.add('causa'); campos.add('solucao'); }
  // os do sistema na ordem da lista de campos; os do painel na ordem em que a etapa os pede
  const faltam: Array<Obrigatorio | 'validacao' | 'motivoPerda'> = [
    ...CAMPOS_CHAMADO.filter((k) => campos.has(k) && falta(c, k)),
    ...[...new Set(etapa.obrigatorios)].filter((k) => idDaChave(k) && falta(c, k)),
  ];
  if (c.tipoChamado === 'problema' && fechando && !preenchido(c.validacao)) faltam.push('validacao');
  // a negociação perdida sempre diz por quê (o motivo vem na hora de marcar)
  if (etapa.resultado === 'perdido' && !preenchido(c.motivoPerda)) faltam.push('motivoPerda');
  return faltam;
}
export function faltaParaAbrir(c: DadosObrigatorios, ajustes: Pick<AjustesDoPainel, 'obrigatoriosAoAbrir'>): Obrigatorio[] {
  const pedidos = new Set<Obrigatorio>(ajustes.obrigatoriosAoAbrir);
  return [
    ...CAMPOS_CHAMADO.filter((k) => pedidos.has(k) && falta(c, k)),
    ...[...pedidos].filter((k) => idDaChave(k) && falta(c, k)),
  ];
}
/** "Falta o Assunto e a Causa" — a mensagem que aparece ao lado do botão (os campos do painel pelo nome). */
export function mensagemDoQueFalta(faltam: Array<Obrigatorio | 'validacao' | 'filhos' | 'motivoPerda'>, etapa?: string, campos: ReadonlyArray<Pick<CampoPersonalizado, 'id' | 'nome'>> = []): string {
  if (!faltam.length) return '';
  const nomes = faltam.map((f) => nomeDoObrigatorio(f, campos));
  const lista = nomes.length === 1 ? nomes[0]! : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  return `${etapa ? `Para ir para ${etapa}, falta` : 'Falta'} preencher: ${lista}.`;
}

/**
 * O pai só resolve e fecha com os filhos fechados (quando o painel pede): devolve os códigos dos que
 * faltam, para a mensagem dizer quais — o pedido do Eider, inclusive com filhos em outro painel.
 */
export function filhosQueTravam(filhos: Array<{ codigo: string; situacao: SituacaoDoChamado }>, etapa: Pick<EtapaPainel, 'tipo'>, paiEsperaFilhos: boolean): string[] {
  if (!paiEsperaFilhos || (etapa.tipo !== 'resolvido' && etapa.tipo !== 'fechado')) return [];
  // para fechar, os filhos precisam estar fechados; para resolver, basta resolvidos
  const ok = (s: SituacaoDoChamado) => (etapa.tipo === 'fechado' ? s === 'fechado' : s !== 'aberto');
  return filhos.filter((f) => !ok(f.situacao)).map((f) => f.codigo);
}

// =====================================================================
//  O CLIENTE RESPONDEU: REABRE OU NÃO?
// =====================================================================

// =====================================================================
//  OS FORMATOS DE ENTRADA (o que a tela e as integrações mandam)
// =====================================================================

const Texto = (max: number) => z.string().max(max).transform((s) => s.replace(/\r\n?/g, '\n'));
const TextoOpcional = (max: number) => Texto(max).nullish().transform((s) => (s && s.trim() ? s.trim() : null));
const Lista = (max = 50) => z.array(z.string().trim().min(1).max(120)).max(max);
/** Um dia (AAAA-MM-DD) que existe: o dia em que a negociação acabou. */
const DiaSchema = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'A data vai como dia/mês/ano')
  .refine((d) => { const t = new Date(`${d}T12:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; }, 'Esse dia não existe');
/** O nome de uma etiqueta: até 40 letras, com um espaço só entre as palavras. */
const EtiquetaSchema = z.string().trim().min(1).max(40).transform((s) => s.replace(/\s+/g, ' '));
/**
 * As cores das etiquetas (o pedido do Luan na prévia: "na hora de criar as etiquetas, escolher a cor"),
 * na ordem da escolha. A que ninguém escolheu (o robô, a IA) nasce cinza; quem cuida
 * dos chamados troca a cor em Ajustes › Etiquetas.
 */
export const CORES_ETIQUETA = ['neutral', 'accent', 'roxo', 'turquesa', 'ok', 'amarelo', 'signal', 'bad', 'rosa'] as const;
export type CorEtiqueta = (typeof CORES_ETIQUETA)[number];
export const NOME_COR_ETIQUETA: Record<CorEtiqueta, string> = {
  neutral: 'Cinza', accent: 'Azul', roxo: 'Roxo', turquesa: 'Turquesa', ok: 'Verde', amarelo: 'Amarelo', signal: 'Laranja', bad: 'Vermelho', rosa: 'Rosa',
};
export const CorEtiquetaSchema = z.enum(CORES_ETIQUETA);
/** A cor de cada etiqueta NOVA, pelo nome (a que já existe fica com a cor dela). */
const CoresDasEtiquetasSchema = z.record(z.string().trim().min(1).max(40), CorEtiquetaSchema)
  .refine((r) => Object.keys(r).length <= 20, 'Etiquetas demais no pedido');
/** Criar uma etiqueta em Ajustes › Etiquetas: o painel (cada painel tem as suas, 2.0.3), o nome e a cor. */
export const EtiquetaGravarSchema = z.object({ painelId: z.string().trim().min(1, 'Escolha o painel da etiqueta').max(60), nome: EtiquetaSchema, cor: CorEtiquetaSchema.default('neutral') });
export type EtiquetaGravar = z.infer<typeof EtiquetaGravarSchema>;
export type EtiquetaGravarEntrada = z.input<typeof EtiquetaGravarSchema>;
/**
 * Editar uma etiqueta: o nome (sem ele, fica o de agora) e a cor — valem em todos os chamados que a têm
 * (o pedido do Luan na prévia: "uma opção de editar a etiqueta: a cor e também o nome, parecido com o
 * Helena"). Pelo id (Ajustes › Etiquetas) ou pelo nome de agora, `de` (o seletor de etiquetas).
 */
export const EtiquetaEditarSchema = z.object({ nome: EtiquetaSchema.optional(), cor: CorEtiquetaSchema });
export type EtiquetaEditar = z.infer<typeof EtiquetaEditarSchema>;
export type EtiquetaEditarEntrada = z.input<typeof EtiquetaEditarSchema>;
/** Pelo nome (o seletor de etiquetas): o nome de agora e o painel do chamado (o mesmo nome pode estar em dois painéis). */
export const EtiquetaEditarPeloNomeSchema = EtiquetaEditarSchema.extend({ painelId: z.string().trim().min(1).max(60), de: EtiquetaSchema });
export type EtiquetaEditarPeloNomeEntrada = z.input<typeof EtiquetaEditarPeloNomeSchema>;
/** O WhatsApp do contato, opcional: só os dígitos, com o 55. */
export const TelefoneSchema = z.string().trim().max(40).nullish().transform((v, ctx) => {
  if (!v) return null;
  const n = numeroWhatsApp(v);
  if (!n) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Telefone inválido: use DDD + número, como (71) 99999-0000.' }); return z.NEVER; }
  return n;
});
/** O e-mail do contato (2.3), opcional: minúsculo, no jeito nome@empresa.com.br. */
export const EmailDoContatoSchema = z.string().trim().max(200, 'O e-mail vai até 200 letras').nullish().transform((v, ctx) => {
  if (!v) return null;
  const e = v.toLowerCase();
  if (!emailValido(e)) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'E-mail inválido: use o jeito nome@empresa.com.br.' }); return z.NEVER; }
  return e;
});
/** O e-mail tem o jeito de e-mail (nome@empresa.com.br)? */
export const emailValido = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

// ---------------------------------------------------------------------
//  OS OUTROS CONTATOS E AS OUTRAS CONVERSAS (2.2)
// ---------------------------------------------------------------------
//  O documento do Luan de 27/10: "os cards permitem adicionar apenas um contato" e "permitir colocar mais de uma sessão".
//  O contato e a conversa de antes continuam os principais (o aviso ao cliente, o robô e a NIA usam eles); os outros ficam
//  numa lista à parte, que a ficha mostra embaixo do principal.

/** Um contato a mais no chamado: o nome, o WhatsApp (só dígitos, com o 55) e o e-mail (2.3). */
export type OutroContato = { nome: string | null; telefone: string | null; email?: string | null };
/** Quantos contatos e conversas a mais cabem num chamado. */
export const MAX_A_MAIS_NO_CHAMADO = 10;
export const OutroContatoSchema = z.object({ nome: TextoOpcional(120), telefone: TelefoneSchema, email: EmailDoContatoSchema })
  .refine((c) => !!(c.nome || c.telefone || c.email), 'Escreva o nome, o WhatsApp ou o e-mail do contato.');
/** O contato numa frase (o histórico): "Maria (71) 99999-0000 maria@empresa.com.br". */
export function textoDoOutroContato(c: OutroContato): string {
  const fone = c.telefone ? telefoneLegivel(c.telefone) : null;
  return [c.nome, fone, c.email].filter(Boolean).join(' ') || '(sem nome)';
}
/**
 * A lista de contatos a mais limpa: sem os vazios, sem repetir (o mesmo WhatsApp ou o mesmo e-mail; sem os dois, o mesmo
 * nome) nem o principal.
 */
export function outrosContatosLimpos(lista: readonly OutroContato[], principal: OutroContato): OutroContato[] {
  // o mesmo WhatsApp ou o mesmo e-mail (2.3) é o mesmo contato; sem os dois, vale o nome
  const chaves = (c: OutroContato) => {
    const ks = [c.telefone ? `f:${c.telefone}` : null, c.email ? `e:${c.email.toLowerCase()}` : null].filter((k): k is string => !!k);
    return ks.length ? ks : [`n:${paraBusca(c.nome ?? '')}`];
  };
  const vistos = new Set<string>();
  if (principal.nome || principal.telefone || principal.email) for (const k of chaves(principal)) vistos.add(k);
  const out: OutroContato[] = [];
  for (const c of lista) {
    // o e-mail (2.3) só entra quando tem: a lista de antes (sem ele) continua a mesma
    const email = c.email?.trim().toLowerCase() || null;
    const n: OutroContato = { nome: c.nome?.trim() || null, telefone: c.telefone || null, ...(email ? { email } : {}) };
    if (!n.nome && !n.telefone && !n.email) continue;
    const ks = chaves(n);
    if (ks.some((k) => vistos.has(k))) continue;
    for (const k of ks) vistos.add(k);
    out.push(n);
  }
  return out;
}

// ---------- os contatos do cliente (o pedido do Luan na prévia: "uma aba de contatos dos clientes, aí
// ele já puxaria de lá; e criar um contato por aqui") ----------

/** Uma pessoa do cliente com quem a equipe fala. O WhatsApp (só os dígitos, com o 55) acha o cliente quando o robô abre o chamado. */
export type ContatoDoCliente = {
  id: string;
  clienteId: string;
  nome: string;
  whatsapp: string | null;
  email: string | null;
  /** o cargo ou o setor (Recepção, TI, Financeiro…) */
  cargo: string | null;
  ativo: boolean;
  /** quantos chamados do Gestor deste cliente têm este WhatsApp */
  chamados: number;
  criadoEm: string;
  atualizadoEm: string;
};
export const MAX_CONTATOS_DO_CLIENTE = 300;
export const ContatoGravarSchema = z.object({
  nome: z.string().trim().min(2, 'Escreva o nome do contato (pelo menos 2 letras)').max(120),
  whatsapp: TelefoneSchema,
  email: z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v), z.string().trim().max(200).email('E-mail inválido').nullish()).transform((v) => v ?? null),
  cargo: TextoOpcional(80),
  ativo: z.boolean().default(true),
});
export type ContatoGravar = z.infer<typeof ContatoGravarSchema>;
export type ContatoGravarEntrada = z.input<typeof ContatoGravarSchema>;

/**
 * O CARGO DO CONTATO VEM DE UMA LISTA (2.0.2, decisão 0053; o Luan, 21/10: "eu quero que esses cargos sejam
 * pré-seleção"). Os cargos ficam em Administração › Catálogos › Cargos dos contatos, e a janela do contato só
 * oferece os ativos. O contato que já tinha um cargo fora da lista (de antes, ou que saiu dela) fica com ele
 * até alguém trocar. Os de fábrica (a migração 0022 põe estes no banco):
 */
export const CARGOS_DE_FABRICA = [
  'Administrativo', 'Atendimento', 'Comercial', 'Compras', 'Diretoria', 'Financeiro', 'Gerência', 'Pós-vendas',
  'Proprietário ou sócio', 'Recepção', 'RH', 'TI',
] as const;

/**
 * O cargo que o contato pode ter: nenhum, um dos ativos da lista (escrito como na lista, mesmo que tenha vindo
 * em minúsculas) ou o que ele já tinha (`atual`). Fora disso, o erro.
 */
export function cargoDaLista(cargo: string | null, ativos: readonly string[], atual: string | null = null): { cargo: string | null } | { erro: string } {
  if (!cargo) return { cargo: null };
  if (cargo === atual) return { cargo };
  const igual = ativos.find((x) => x.toLocaleLowerCase('pt-BR') === cargo.toLocaleLowerCase('pt-BR'));
  return igual ? { cargo: igual } : { erro: `O cargo "${cargo}" não está na lista (Administração › Catálogos › Cargos dos contatos).` };
}
/** O contato pelo WhatsApp (os dígitos) ou, sem o WhatsApp, pelo nome (sem ligar para acento e maiúscula). */
export function acharContato<T extends Pick<ContatoDoCliente, 'nome' | 'whatsapp'>>(contatos: T[], c: { nome?: string | null; telefone?: string | null }): T | undefined {
  const fone = c.telefone ? numeroWhatsApp(c.telefone) : null;
  if (fone) return contatos.find((x) => x.whatsapp === fone);
  const nome = paraBusca(c.nome ?? '');
  return nome ? contatos.find((x) => paraBusca(x.nome) === nome) : undefined;
}

/** Um obrigatório: um campo do sistema ("assunto") ou um campo do painel ("campo:<id>"). */
const ChaveDeCampoSchema = z.custom<ChaveDeCampo>((v) => typeof v === 'string' && /^campo:[A-Za-z0-9_-]{1,60}$/.test(v), 'Campo inválido');
export const ObrigatorioSchema = z.union([z.enum(CAMPOS_CHAMADO), ChaveDeCampoSchema]);
const MAX_OBRIGATORIOS = CAMPOS_CHAMADO.length + MAX_CAMPOS_DO_PAINEL;

export const EtapaGravarSchema = z.object({
  /** sem id = etapa nova */
  id: z.string().min(1).max(60).optional(),
  nome: z.string().trim().min(1, 'Dê um nome à etapa').max(40),
  tipo: z.enum(TIPOS_ETAPA),
  nivel: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable().default(null),
  obrigatorios: z.array(ObrigatorioSchema).max(MAX_OBRIGATORIOS).default([]),
  avisar: z.array(z.string()).max(50).default([]),
  /** no painel de Vendas: Ganho ou Perdido (só numa etapa que fecha) */
  resultado: z.enum(RESULTADOS_DA_VENDA).nullable().default(null),
  /** no painel de Vendas (2.3): a negociação que chega aqui abre a implantação neste painel (de Gestão); nulo, nada */
  abreImplantacao: z.string().trim().max(60).nullish().transform((v) => v || null),
  /** no painel de Gestão (2.3): o chamado que chega aqui liga os produtos e os módulos no cadastro do cliente */
  ligaNoCadastro: z.boolean().default(false),
  /** no painel de Vendas (2.3): a negociação vem para cá quando a implantação termina (o card chega no Implantado) */
  recebeImplantacao: z.boolean().default(false),
  /** no painel de Gestão (2.4.11): o card que chega aqui abre o card de faturamento neste painel (de Gestão); nulo, nada */
  abreFaturamento: z.string().trim().max(60).nullish().transform((v) => v || null),
});
/** A meta e o valor: em centavos (R$ 1.234,56 = 123456), até R$ 100 milhões. */
export const MAX_VALOR_EM_CENTAVOS = 10_000_000_000;
export const ValorEmCentavosSchema = z.number().int('O valor vai em centavos').min(0, 'O valor não pode ser negativo').max(MAX_VALOR_EM_CENTAVOS, 'Valor alto demais');

/**
 * O VALOR DA NEGOCIAÇÃO: a **mensalidade** e a **ativação** (o pedido do Luan na prévia, em 17/10: "aqui
 * tem q ter mensalidade e ativação" — e "a ativação n muda nada nos relatórios, ela só vai ter registro").
 * O valor que conta (o quadro, o relatório, a meta) é a **mensalidade** (`valor`); a **ativação** (paga uma
 * vez) fica registrada na negociação, no Ganho e na planilha, e não soma em lugar nenhum.
 *
 * A mensalidade pode ser **por produto** (o pedido do mesmo dia: "dividir o valor por produtos e no final tenha
 * o total"): a de cada produto da negociação, em centavos, pelo id do produto. Com pelo menos um produto
 * com valor, a da negociação é o **total** (a soma); sem nenhum, vale a única. O produto que sai da
 * negociação leva a mensalidade dele junto. Sem quantidade.
 *
 * A **ativação é uma só**, para a negociação inteira, também no "Por produto" (2.4.12, decisão 0067; o Luan: "aqui a
 * ativação eu n divido entre produtos, é uma ativação para todos os produtos"). Até o 2.4.11 ela também era por produto;
 * a de antes ficou guardada sem uso (`tickets.product_setup`), e a da negociação já era a soma.
 */
export type ValoresDosProdutos = Record<string, number>;
export const ValoresDosProdutosSchema = z.record(z.string().trim().min(1).max(60), ValorEmCentavosSchema)
  .refine((r) => Object.keys(r).length <= 50, 'Produtos demais no valor por produto');
export const NOME_MENSALIDADE = 'Mensalidade';
export const NOME_ATIVACAO = 'Ativação';
export const NOME_VALOR_POR_PRODUTO = 'Mensalidade por produto';
export const VALOR_E_A_SOMA = 'A mensalidade desta negociação é o total dos produtos: mude a de cada produto (ou volte para Um valor só).';
export const VALOR_SO_DOS_PRODUTOS = 'O valor por produto é só dos produtos da negociação.';

/**
 * A ativação do pedido de abrir a negociação (2.4.12: uma só). A tela de antes do 2.4.12 (aberta antes de atualizar a página)
 * ainda pode mandar a ativação de cada produto (`ativacoesDosProdutos`): sem a única no pedido, vale a soma delas — é o que a
 * negociação guardava. `undefined`: o pedido não diz a ativação. (No Alterar, só vale a única: ver o `ChamadoAlterarSchema`.)
 */
export function ativacaoDoPedido(d: { ativacao?: number | null; ativacoesDosProdutos?: ValoresDosProdutos | null }): number | null | undefined {
  if (d.ativacao !== undefined && d.ativacao !== null) return d.ativacao;
  const soma = somaDosProdutos(d.ativacoesDosProdutos);
  return soma !== null ? soma : d.ativacao;
}

/** O total do valor por produto (nulo: a negociação não está dividida por produto). */
export function somaDosProdutos(v: ValoresDosProdutos | null | undefined): number | null {
  const valores = Object.values(v ?? {});
  return valores.length ? valores.reduce((s, x) => s + x, 0) : null;
}

/** Os produtos com valor, na ordem dos produtos da negociação (para mostrar e para o histórico). */
export function linhasDoValorPorProduto<P extends { id: string }>(produtos: P[], valores: ValoresDosProdutos | null | undefined): Array<P & { valor: number }> {
  return produtos.filter((p) => valores?.[p.id] !== undefined).map((p) => ({ ...p, valor: valores![p.id]! }));
}

export type ValorDaNegociacao = { produtos: string[]; valores: ValoresDosProdutos; valor: number | null };

/**
 * O que fica gravado depois de criar ou mudar a negociação: os produtos, a mensalidade por produto e a mensalidade.
 * `pedido.valores` troca a mensalidade por produto inteira (vazio ou nulo: volta para o valor único); sem ele,
 * a por produto fica como estava, menos a dos produtos que saíram. Com a mensalidade por produto, a mensalidade
 * é a soma (um valor diferente no pedido é recusado); a divisão que acabou porque os produtos saíram leva
 * o valor junto. O servidor e a prévia usam esta mesma conta. (Até o 2.4.11, a ativação também passava por aqui.)
 */
export function valorPorProduto(
  atual: ValorDaNegociacao,
  pedido: { produtos?: string[]; valores?: ValoresDosProdutos | null; valor?: number | null },
): ({ ok: true } & ValorDaNegociacao) | { ok: false; erro: string } {
  const produtos = pedido.produtos ?? atual.produtos;
  if (pedido.valores && Object.keys(pedido.valores).some((id) => !produtos.includes(id))) return { ok: false, erro: VALOR_SO_DOS_PRODUTOS };
  const valores: ValoresDosProdutos = pedido.valores !== undefined
    ? { ...(pedido.valores ?? {}) }
    : Object.fromEntries(Object.entries(atual.valores).filter(([id]) => produtos.includes(id)));
  const soma = somaDosProdutos(valores);
  if (soma !== null) {
    if (soma > MAX_VALOR_EM_CENTAVOS) return { ok: false, erro: 'Valor alto demais' };
    if (pedido.valor !== undefined && pedido.valor !== soma) return { ok: false, erro: VALOR_E_A_SOMA };
    return { ok: true, produtos, valores, valor: soma };
  }
  const dividida = somaDosProdutos(atual.valores) !== null;
  const valor = pedido.valor !== undefined ? pedido.valor : dividida && pedido.valores === undefined ? null : atual.valor;
  return { ok: true, produtos, valores: {}, valor };
}

/** O mesmo valor por produto? (a ordem não conta) */
export function mesmoValorPorProduto(a: ValoresDosProdutos | null | undefined, b: ValoresDosProdutos | null | undefined): boolean {
  const ka = Object.keys(a ?? {});
  return ka.length === Object.keys(b ?? {}).length && ka.every((k) => (a ?? {})[k] === (b ?? {})[k]);
}

/** O valor por produto em texto, para o histórico: "PABX em nuvem R$ 8.000,00 · URA R$ 1.500,00" (vazio: nulo). */
export function textoDoValorPorProduto(produtos: Array<{ id: string; nome: string }>, valores: ValoresDosProdutos | null | undefined): string | null {
  const linhas = linhasDoValorPorProduto(produtos, valores);
  return linhas.length ? linhas.map((l) => `${l.nome} ${reais(l.valor)}`).join(' · ') : null;
}
export const AjustesDoPainelSchema = z.object({
  /** as opções do Tipo (sem a lista, ficam como estão; o painel novo nasce com as do tipo de painel) */
  tipos: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  contaPrazo: z.boolean().default(true),
  fecharSozinhoDias: z.number().int().min(1).max(60).nullable().default(3),
  obrigatoriosAoAbrir: z.array(ObrigatorioSchema).max(MAX_OBRIGATORIOS).default([]),
  /** sem o campo, fica como está (o painel novo de Gestão espera os filhos; o de Vendas, não) */
  paiEsperaFilhos: z.boolean().optional(),
  supervisores: z.array(z.string()).max(30).default([]),
  /** sem a lista, fica como está (quem liga e desliga é a aba Campos) */
  camposDesligados: z.array(z.enum(CAMPOS_DO_SISTEMA)).max(CAMPOS_DO_SISTEMA.length).optional(),
  /** no painel de Vendas: os motivos de perda (sem a lista, ficam como estão) */
  motivosDePerda: z.array(z.string().trim().min(1, 'Dê um nome ao motivo').max(60, 'O motivo vai até 60 letras')).max(30, 'Até 30 motivos').optional(),
  /** no painel de Vendas: a meta do mês, em centavos (nulo = sem meta; sem o campo, fica como está) */
  metaMensal: ValorEmCentavosSchema.nullable().optional(),
  /** o prazo escrito em cada chamado, e não o do assunto (2.4.11; sem o campo, fica como está) */
  prazoManual: z.boolean().optional(),
  /** marca o chamado parado depois de tantas horas sem atualização (2.4.11; nulo, não marca; sem o campo, fica como está) */
  horasSemAtualizacao: z.number().int('As horas vão inteiras').min(1, 'De 1 hora para cima').max(MAX_HORAS_SEM_ATUALIZACAO, `Até ${MAX_HORAS_SEM_ATUALIZACAO} horas (30 dias)`).nullable().optional(),
});
/** Um painel vai até 20 etapas (colunas do quadro). */
export const MAX_ETAPAS_DO_PAINEL = 20;
/**
 * As etapas de um painel, na ordem do quadro. As mesmas regras ao criar o painel (já com as etapas,
 * na mesma janela — o pedido do Luan na prévia) e ao mudar as etapas depois.
 */
export const ListaDeEtapasSchema = z.array(EtapaGravarSchema)
  .min(2, 'O painel precisa de pelo menos duas etapas')
  .max(MAX_ETAPAS_DO_PAINEL, `Um painel vai até ${MAX_ETAPAS_DO_PAINEL} etapas`)
  .superRefine((etapas, ctx) => {
    if (!etapas.some((e) => e.tipo === 'fechado')) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Pelo menos uma etapa precisa fechar o chamado' });
    if (!etapas.some((e) => e.tipo === 'entrada' || e.tipo === 'andamento')) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Pelo menos uma etapa precisa ser de entrada ou de andamento' });
    const vistos = new Set<string>();
    for (const e of etapas) {
      const k = paraBusca(e.nome);
      if (vistos.has(k)) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duas etapas com o nome ${e.nome}` }); break; }
      vistos.add(k);
    }
  });
/** As etapas que saíram e têm chamados: para onde eles vão (id da que saiu → id de uma que fica). */
const DestinoDosChamadosSchema = z.record(z.string(), z.string()).default({});
export const PainelGravarSchema = z.object({
  nome: z.string().trim().min(1, 'Dê um nome ao painel').max(40),
  sigla: SiglaSchema,
  descricao: TextoOpcional(300),
  cor: z.enum(CORES_PAINEL).default('accent'),
  /** Gestão ou Vendas: vale ao criar (depois, o tipo não muda) */
  tipo: z.enum(TIPOS_DE_PAINEL).default('gestao'),
  acesso: z.enum(['todos', 'escolhidos']).default('todos'),
  pessoas: z.array(z.string()).max(200).default([]),
  ajustes: AjustesDoPainelSchema,
  ativo: z.boolean().default(true),
  /**
   * As etapas, na ordem (opcional). Ao criar, o painel nasce com elas (sem a lista, com Novo, Em
   * andamento, Resolvido e Fechado). Ao mudar, valem as regras de `EtapasGravarSchema`, gravadas junto
   * com o painel: ou vai tudo, ou nada.
   */
  etapas: ListaDeEtapasSchema.optional(),
  destino: DestinoDosChamadosSchema,
  /**
   * O modelo do painel novo (2.3): 'implantacao' cria o painel de Gestão com as etapas, os campos e os ajustes da
   * implantação (MODELO_DA_IMPLANTACAO). Vale só ao criar.
   */
  modelo: z.enum(['implantacao']).nullish(),
});
/**
 * As etapas de um painel de Vendas: uma etapa Ganho e uma Perdido, as duas finais (que fecham a
 * negociação); nenhuma de Resolvido nem de nível. Nas de Gestão, nenhuma etapa tem resultado. Devolve a
 * primeira frase do que não serve (ou nulo).
 */
export function problemaNasEtapasDoTipo(tipo: TipoDePainel, etapas: ReadonlyArray<Pick<EtapaPainel, 'nome' | 'tipo' | 'nivel'> & { resultado?: ResultadoDaVenda | null }>): string | null {
  if (tipo === 'gestao') {
    return etapas.some((e) => e.resultado) ? 'Ganho e Perdido são etapas do painel de Vendas.' : null;
  }
  for (const r of RESULTADOS_DA_VENDA) {
    const n = etapas.filter((e) => e.resultado === r).length;
    if (!n) return `O painel de Vendas precisa da etapa ${NOME_RESULTADO_DA_VENDA[r]}.`;
    if (n > 1) return `O painel de Vendas tem uma etapa ${NOME_RESULTADO_DA_VENDA[r]} só (a lista tem ${n}).`;
  }
  const errada = etapas.find((e) => e.resultado && e.tipo !== 'fechado');
  if (errada) return `A etapa ${errada.nome} fecha a negociação: o tipo dela é Fechado.`;
  const fechaSemResultado = etapas.find((e) => e.tipo === 'fechado' && !e.resultado);
  if (fechaSemResultado) return `No painel de Vendas, só o Ganho e o Perdido fecham a negociação (${fechaSemResultado.nome} não pode fechar).`;
  if (etapas.some((e) => e.tipo === 'resolvido')) return 'O painel de Vendas não tem a etapa Resolvido: a negociação acaba em Ganho ou Perdido.';
  if (etapas.some((e) => e.nivel)) return 'O painel de Vendas não tem níveis (N1, N2, N3).';
  return null;
}
/**
 * A troca de painel não muda o que o registro é: a negociação só passa para outro painel de Vendas, e o
 * chamado para outro de Gestão (entre os dois, abre-se o outro lá: a negociação não se liga a chamados).
 */
export const trocaEntreTiposDePainel = (codigo: string, de: { tipo: TipoDePainel }, para: { nome: string }) => (de.tipo === 'vendas'
  ? `${codigo} é uma negociação: só passa para outro painel de Vendas. Para levar o trabalho ao ${para.nome}, abra um chamado lá.`
  : `O ${para.nome} é um painel de Vendas: um chamado não vira negociação trocando de painel. Crie a negociação lá.`);
/**
 * A negociação fica sozinha no painel de Vendas (os pedidos do Luan na prévia, em 17/10): não tem pai nem
 * filhos ("n precisa de pais e filhas aqui"), não entra num problema e não se liga a chamados nem a outras
 * negociações ("n precisa ligações"). O código citado num texto continua virando link (não é ligação).
 */
export const NEGOCIACAO_SEM_PAI = 'A negociação não tem pai nem filhos.';
export const negociacaoNaoEPai = (codigo: string) => `${codigo} é uma negociação, e a negociação não tem filhos.`;
export const NEGOCIACAO_SEM_PROBLEMA = 'A negociação não entra em problema: o problema junta os chamados dos painéis de Gestão.';
export const negociacaoNaoEIncidente = (codigo: string) => `${codigo} é uma negociação: o incidente de um problema é um chamado.`;
export const NEGOCIACAO_SEM_LIGACAO = 'A negociação não se liga a chamados nem a outras negociações.';
export const negociacaoNaoSeLiga = (codigo: string) => `${codigo} é uma negociação, e a negociação não se liga a chamados nem a outras negociações.`;
/** Na troca entre painéis de Vendas, a negociação entra no funil: o resultado se marca na janela dele. */
export const TROCA_ENTRA_NO_FUNIL = 'Na troca de painel, a negociação entra numa etapa do funil: o Ganho e o Perdido se marcam depois (com o valor ou o motivo).';

export const EtapasGravarSchema = z.object({
  etapas: ListaDeEtapasSchema,
  destino: DestinoDosChamadosSchema,
});

/** As etapas com que um painel novo nasce, se ninguém mudar a lista: o mínimo para funcionar. */
export const ETAPAS_DO_PAINEL_NOVO: Array<Pick<EtapaPainel, 'nome' | 'tipo' | 'nivel' | 'obrigatorios'>> = [
  { nome: 'Novo', tipo: 'entrada', nivel: null, obrigatorios: [] },
  { nome: 'Em andamento', tipo: 'andamento', nivel: null, obrigatorios: [] },
  { nome: 'Resolvido', tipo: 'resolvido', nivel: null, obrigatorios: [] },
  { nome: 'Fechado', tipo: 'fechado', nivel: null, obrigatorios: [] },
];

/**
 * O PAINEL PESSOAL (2.4.7, o Luan: "quero que nativamente todos os usuários tenham um painel pessoal de atividades, ele vai vir
 * seco e o usuário vai habilitando os campos que achar necessário, mais as etapas vão ser padrão: standby (parado), novos
 * (início), em andamento, concluído, validado"). Nasce com estas etapas; o dono muda as dele depois.
 */
export const ETAPAS_DO_PAINEL_PESSOAL: Array<Pick<EtapaPainel, 'nome' | 'tipo' | 'nivel' | 'obrigatorios'>> = [
  { nome: 'Stand By', tipo: 'andamento', nivel: null, obrigatorios: [] },
  { nome: 'Novos', tipo: 'entrada', nivel: null, obrigatorios: [] },
  { nome: 'Em andamento', tipo: 'andamento', nivel: null, obrigatorios: [] },
  { nome: 'Concluído', tipo: 'resolvido', nivel: null, obrigatorios: [] },
  { nome: 'Validado', tipo: 'fechado', nivel: null, obrigatorios: [] },
];
/** Seco: todos os campos do sistema desligados, sem prazo, sem fechar sozinho; o dono liga o que quiser no Configurar. */
export const AJUSTES_DO_PAINEL_PESSOAL: AjustesDoPainel = {
  ...AJUSTES_PAINEL_PADRAO, contaPrazo: false, fecharSozinhoDias: null, paiEsperaFilhos: false,
  camposDesligados: [...camposDoSistemaDoTipo('gestao')],
};
/** "Marina Souza" → "Marina - Pessoal" (como o do Luan, que já existia: "Luan - Pessoal"). */
export function nomeDoPainelPessoal(nomeDaPessoa: string): string {
  const primeiro = nomeDaPessoa.trim().split(/\s+/)[0] || 'Meu';
  return `${primeiro.slice(0, 29)} - Pessoal`;
}
/**
 * As siglas que o painel pessoal tenta, na ordem (a primeira livre fica): as iniciais com P ("Marina Souza" → MSP), o começo do
 * nome com P (MARP), as iniciais (MS)… Só letras de A a Z, de 2 a 5 (o servidor ainda acrescenta letras se todas estiverem em uso).
 */
export function siglasDoPainelPessoal(nomeDaPessoa: string): string[] {
  const letras = (t: string) => t.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
  const partes = nomeDaPessoa.trim().split(/\s+/).map(letras).filter(Boolean);
  const iniciais = partes.map((x) => x[0]).join('').slice(0, 4);
  const primeiro = partes[0] ?? 'EU';
  const candidatas = [
    `${iniciais}P`, `${primeiro.slice(0, 4)}P`, iniciais, `${primeiro.slice(0, 2)}${(partes[1] ?? '').slice(0, 2)}P`, primeiro.slice(0, 5),
  ];
  return [...new Set(candidatas.filter((s) => /^[A-Z]{2,5}$/.test(s)))];
}

/** O prazo de solução do assunto (2.4.8): de 15 minutos a 2.000 horas úteis. */
export const MIN_PRAZO_DO_ASSUNTO = 15;
export const MAX_PRAZO_DO_ASSUNTO = 2000 * 60;

export const AssuntoGravarSchema = z.object({
  paiId: z.string().nullish().transform((v) => v || null),
  nome: z.string().trim().min(1, 'Dê um nome ao assunto').max(80),
  descricao: TextoOpcional(400),
  ativo: z.boolean().default(true),
  checklist: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
  /** de-para: os nomes antigos (da lista atual do LineChat) que viram este assunto */
  dePara: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  /**
   * o prazo de solução, em minutos úteis (2.4.8); nulo: herda do assunto de cima. Sem a chave, ao
   * alterar, fica o que estava (quem não conhece o prazo não apaga o prazo).
   */
  prazoSolucao: z.number().int().min(MIN_PRAZO_DO_ASSUNTO, 'O prazo vai de 15 minutos para cima').max(MAX_PRAZO_DO_ASSUNTO, `O prazo vai até ${MAX_PRAZO_DO_ASSUNTO / 60} horas úteis`).nullable().optional(),
});
export const AssuntosColarSchema = z.object({ texto: Texto(50_000) });

const OpcoesGravarSchema = z.array(z.object({
  id: z.string().min(1).max(60).optional(),
  nome: z.string().trim().min(1, 'Dê um nome à opção').max(60, 'O nome da opção vai até 60 letras'),
  ativa: z.boolean().default(true),
  /** a pasta da caixinha (2.3); nas listas, não vale */
  pasta: z.string().trim().max(40, 'O nome da pasta vai até 40 letras').nullish().transform((v) => v || null),
})).max(MAX_OPCOES_DO_CAMPO, `Uma lista vai até ${MAX_OPCOES_DO_CAMPO} opções`);
/** As opções não repetem o nome (a desativada conta). */
function opcoesSemRepetir(opcoes: ReadonlyArray<{ nome: string }>, ctx: z.RefinementCtx) {
  const vistas = new Set<string>();
  for (const o of opcoes) {
    const k = paraBusca(o.nome);
    if (vistas.has(k)) { ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['opcoes'], message: `Duas opções com o nome ${o.nome}` }); return; }
    vistas.add(k);
  }
}

/** Criar ou mudar um campo do painel. Sem `id` na opção = opção nova; a opção que não vier fica desativada. */
export const CampoGravarSchema = z.object({
  nome: z.string().trim().min(1, 'Dê um nome ao campo').max(40, 'O nome do campo vai até 40 letras'),
  tipo: z.enum(TIPOS_CAMPO),
  dica: TextoOpcional(200),
  opcoes: OpcoesGravarSchema.default([]),
  ativo: z.boolean().default(true),
  /** o chamado só abre com ele preenchido */
  obrigatorioAoAbrir: z.boolean().default(false),
  /** as etapas (ids) em que ele é obrigatório para o chamado entrar */
  etapas: z.array(z.string().min(1).max(60)).max(MAX_ETAPAS_DO_PAINEL).default([]),
  /** a lista de uma opção em que quem trabalha inclui a opção nova ali mesmo (2.0.3) */
  incluirNaHora: z.boolean().default(false),
  /**
   * A parte da ficha (2.3: "Curadoria", "Configuração", "Testes"): com ela, o campo vai para o meio da ficha, junto dos
   * outros da mesma parte. Vazio: na classificação (ou junto do relato, o texto longo), como sempre.
   */
  parte: z.string().trim().max(40, 'O nome da parte vai até 40 letras').nullish().transform((v) => v || null),
  /** Só aparece no chamado que tem este produto (2.3). Os módulos do produto precisam dele. */
  produtoId: z.string().trim().max(60).nullish().transform((v) => v || null),
  /** Nos módulos (2.3): o campo de módulos de onde vêm as opções (o checklist do que foi escolhido na Curadoria) */
  escolhidosEm: z.string().trim().max(60).nullish().transform((v) => v || null),
  // de onde vêm os itens do checklist do card (2.4.8): sem repetir; nos outros tipos, nada
  origens: z.array(z.string().trim().min(1).max(60)).max(MAX_ORIGENS_DO_CHECKLIST, `Até ${MAX_ORIGENS_DO_CHECKLIST} campos`).default([])
    .transform((v) => [...new Set(v)]),
  /** recebe anexos (2.3): o Anexar do campo e o clipe de cada caixinha */
  anexos: z.boolean().default(false),
  /** a largura no grupo do meio da ficha (2.4.7): metade ou a linha inteira; vazio, pelo tipo */
  largura: z.enum(LARGURAS_DO_CAMPO).nullish().transform((v) => v ?? null),
  /** o cliente preenche no portal (2.5): a chave antiga; desde o 2.6.3, `modoNoPortal` */
  noPortal: z.boolean().default(false),
  /** como aparece no portal (2.6.3); nulo: sem escolha. O 'feito' é da aba aberta desde o 2.6.3 (o "só se está feito", que saiu) */
  modoNoPortal: z.union([z.enum(MODOS_NO_PORTAL), z.literal('feito')]).nullish(),
}).superRefine((c, ctx) => {
  if (c.tipo === 'modulos' && !c.produtoId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['produtoId'], message: 'Escolha o produto: os módulos são os dele' });
  if (c.escolhidosEm && c.tipo !== 'modulos') ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['escolhidosEm'], message: 'Só os módulos do produto seguem outro campo' });
  // o checklist do card (2.4.8) é montado na ficha, depois de aberto: pedir na abertura travaria todo chamado novo
  if (c.tipo === 'checklist' && c.obrigatorioAoAbrir) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['obrigatorioAoAbrir'], message: 'O checklist do card é montado depois de aberto: peça-o numa etapa' });
  if (!temOpcoesEscritas(c.tipo)) return;
  // a que se inclui na hora pode começar vazia: as opções nascem nos chamados; as caixinhas também (2.4, o Luan: "quero poder
  // deixar todos os testes desativados" — o campo sem caixinha nenhuma não conta na parte)
  if (!c.opcoes.some((o) => o.ativa) && !(c.tipo === 'lista' && c.incluirNaHora) && c.tipo !== 'caixinhas') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['opcoes'], message: 'A lista precisa de pelo menos uma opção' });
  }
  opcoesSemRepetir(c.opcoes, ctx);
}).transform((c) => (c.tipo === 'documento' ? { ...c, anexos: true, opcoes: [], origens: [] } : c.tipo === 'checklist' ? { ...c, opcoes: [], incluirNaHora: false }
  // a caixinha única (2.4.11): a opção é a do Gestor (opcoesDaCaixinhaUnica), e não a que veio escrita
  : c.tipo === 'feito' ? { ...c, opcoes: [], origens: [], incluirNaHora: false } : { ...c, origens: [] }))
  // a escolha do portal (2.6.3), pelo tipo; sem escolha, fica nula
  .transform((c) => ({ ...c, ...escolhaDoPortal(c.tipo, c) }));
/**
 * Só as caixinhas do campo (2.3, o "Editar as caixinhas" do card: criar, renomear, tirar, mudar a ordem e as pastas), sem
 * mexer no resto do campo. Vale para todos os cards do painel. Desde o 2.4 a que sai é excluída de verdade (o Luan: "aqui eu
 * quero excluir de fato e n desativar"): some de todos os cards, mesmo dos que a marcaram; a auditoria guarda a lista de antes.
 * Pode ficar sem nenhuma.
 */
export const CaixinhasGravarSchema = z.object({ opcoes: OpcoesGravarSchema }).superRefine((c, ctx) => {
  opcoesSemRepetir(c.opcoes, ctx);
});
/**
 * Os grupos de campos do painel (2.4, o Luan: "tem q ter um conjunto para eu alterar as abas laterais, desativar ou ativar,
 * incluir novos grupo de campos, ou excluir/desativar"): a lista inteira, na ordem da ficha. `antes` é o nome que o grupo
 * tinha (renomear leva os campos junto); `ativo` liga ou desliga todos os campos do grupo de uma vez. O grupo que existia e
 * não veio é excluído, com os campos dele.
 */
export const GruposGravarSchema = z.object({
  grupos: z.array(z.object({
    nome: z.string().trim().min(1, 'Dê um nome ao grupo').max(40, 'O nome do grupo vai até 40 letras'),
    antes: z.string().trim().max(40).nullish().transform((v) => v || null),
    lugar: z.enum(LUGARES_DO_GRUPO).default('meio'),
    ativo: z.boolean().default(true),
  })).max(20, 'Um painel vai até 20 grupos de campos'),
}).superRefine((g, ctx) => {
  const vistos = new Set<string>();
  for (const x of g.grupos) {
    const k = paraBusca(x.nome);
    if (vistos.has(k)) { ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['grupos'], message: `Dois grupos com o nome ${x.nome}` }); return; }
    vistos.add(k);
  }
});
export type GruposGravar = z.infer<typeof GruposGravarSchema>;
export type GruposGravarEntrada = z.input<typeof GruposGravarSchema>;
/** Os campos do sistema que o painel usa (desligados) e as opções do Tipo. */
export const CamposDoSistemaSchema = z.object({
  desligados: z.array(z.enum(CAMPOS_DO_SISTEMA)).max(CAMPOS_DO_SISTEMA.length).default([]),
  tipos: z.array(z.string().trim().min(1).max(40)).max(30),
});
/** A ordem dos campos do painel (todos os ids, na ordem nova). */
export const OrdemDosCamposSchema = z.object({ ids: z.array(z.string().min(1).max(60)).max(200) });

/**
 * Os valores dos campos do painel no pedido: pelo id do campo (ou pelo nome, para o n8n e o robô). Nulo
 * ou vazio tira o valor. Cada um é conferido contra o campo com `normalizarValorDoCampo`.
 */
const ValorEntradaSchema = z.union([z.string().max(MAX_LETRAS_DO_CAMPO.texto_longo + 100), z.number(), z.boolean(), z.array(z.string().max(120)).max(MAX_OPCOES_DO_CAMPO)]);
const ValoresEntradaSchema = z.record(z.string().trim().min(1).max(60), ValorEntradaSchema.nullable())
  .refine((r) => Object.keys(r).length <= 60, 'Campos demais no pedido');

/**
 * Os textos do chamado que recebem anexo: o relato do cliente e a descrição — as imagens desde o 2.4.11 e, desde o 2.4.12, também
 * os arquivos (o Luan: "Em descrição tem q ter a opção de eu colocar um arquivo tbm anexado"). Os nomes continuam os do 2.4.11
 * (`TEXTOS_COM_IMAGEM`, `imagensDosTextos`): mudar a palavra mexeria na tela, no servidor e nos testes sem mudar o que fazem.
 */
export const TEXTOS_COM_IMAGEM = ['relato', 'descricao'] as const;
export type TextoComImagem = (typeof TEXTOS_COM_IMAGEM)[number];
export const NOME_TEXTO_COM_IMAGEM: Record<TextoComImagem, string> = { relato: 'Relato do cliente', descricao: 'Descrição' };
/** Até quantos anexos (as imagens e os arquivos) cabem em cada texto, e de quantos em quantos sobem (o Abrir chamado manda os dos dois juntos). */
export const MAX_IMAGENS_DO_TEXTO = 20;
export const MAX_IMAGENS_DE_UMA_VEZ = 10;
/** O tamanho de cada anexo do texto (2.4.12): até 30 MB, como o dos campos do card (a imagem do 2.4.11 ia até 10 MB). */
export const MAX_MB_ANEXO_DO_TEXTO = 30;
export const MAX_BYTES_ANEXO_DO_TEXTO = MAX_MB_ANEXO_DO_TEXTO * 1024 * 1024;
/** Um anexo que chega para um texto (o nome e o conteúdo em data URL; até 30 MB — o base64 tem uns 42 milhões de letras —, conferido no servidor). */
export const ImagemDoTextoSchema = z.object({
  campo: z.enum(TEXTOS_COM_IMAGEM),
  fileName: z.string().trim().min(1).max(200),
  conteudo: z.string().min(1).max(42_000_000),
});
export type ImagemDoTextoEntrada = z.input<typeof ImagemDoTextoSchema>;
/** Anexar imagens ou arquivos num texto do chamado, na ficha (o campo vem no endereço; a tela manda um de cada vez). */
export const ImagensDoTextoSchema = z.object({
  imagens: z.array(ImagemDoTextoSchema.omit({ campo: true })).min(1, 'Escolha o arquivo.').max(MAX_IMAGENS_DE_UMA_VEZ, `Até ${MAX_IMAGENS_DE_UMA_VEZ} arquivos de uma vez.`),
});

/**
 * O prazo escrito à mão (2.4.11): o instante (com o fuso: a tela manda em UTC, do dia e da hora de Brasília), de 2020 até 5
 * anos à frente.
 */
export const PrazoEscritoSchema = z.string().datetime({ offset: true, message: 'Escreva o prazo com o dia e a hora.' })
  .refine((v) => { const t = Date.parse(v); return t >= Date.UTC(2020, 0, 1) && t <= Date.now() + 5 * 366 * 86_400_000; }, 'O prazo fica entre 2020 e daqui a 5 anos.');

export const ChamadoCriarSchema = z.object({
  painelId: z.string().min(1),
  tipoChamado: z.enum(TIPOS_CHAMADO).default('chamado'),
  /**
   * Pelo menos 3 letras; na negociação (o painel de Vendas) é opcional — vazio, ela fica com o nome da empresa
   * (2.0.3, o pedido do Luan: "se eu n colocar nada vai ser o nome do cliente"). Quem confere é o servidor, que
   * sabe o tipo do painel (`tituloQueFica`).
   */
  titulo: z.string().trim().max(200).default(''),
  relato: TextoOpcional(20_000),
  descricao: TextoOpcional(20_000),
  clienteId: z.string().nullish().transform((v) => v || null),
  contatoNome: TextoOpcional(120),
  contatoTelefone: TelefoneSchema,
  /** o e-mail do contato (2.3) */
  contatoEmail: EmailDoContatoSchema,
  /**
   * a conversa do LineChat: o código da sessão (o robô, o botão da conversa) ou o link colado na tela (o
   * chamado ativo, 2.1); quem lê o link é o servidor (`sessaoDaConversa`)
   */
  sessaoId: TextoOpcional(500),
  assuntoId: z.string().nullish().transform((v) => v || null),
  tipo: TextoOpcional(40),
  gravidade: z.enum(GRAVIDADES).nullish().transform((v) => v ?? null),
  alcance: z.enum(ALCANCES).nullish().transform((v) => v ?? null),
  prioridade: z.enum(PRIORIDADES).nullish().transform((v) => v ?? null),
  motivoPrioridade: TextoOpcional(300),
  produtos: Lista().default([]),
  operadoras: Lista().default([]),
  etiquetas: z.array(EtiquetaSchema).max(20).default([]),
  /** a cor de cada etiqueta nova (pelo nome); a que já existe fica com a cor dela */
  coresDasEtiquetas: CoresDasEtiquetasSchema.default({}),
  responsavelId: z.string().nullish().transform((v) => v || null),
  /** quem observa: recebe os avisos de toda atualização do chamado (como no Helena) */
  observadores: z.array(z.string()).max(30).default([]),
  /** filho de quem (pode ser de outro painel) */
  paiId: z.string().nullish().transform((v) => v || null),
  /** incidente de qual problema */
  problemaId: z.string().nullish().transform((v) => v || null),
  /** para o problema novo: os incidentes que ele junta */
  incidentes: z.array(z.string()).max(200).default([]),
  /** manda ao cliente o número do chamado pelo WhatsApp (o atendente escolhe: decisão "cliente", opção b) */
  avisarCliente: z.boolean().default(false),
  origem: z.enum(['manual', 'botao']).default('manual'),
  /** os campos do painel (pelo id ou pelo nome) */
  campos: ValoresEntradaSchema.default({}),
  /** a negociação (painel de Vendas): o valor em centavos e a empresa que ainda não é cliente */
  valor: ValorEmCentavosSchema.nullish().transform((v) => v ?? null),
  /** a negociação: a mensalidade de cada produto (com ela, o valor é o total) */
  valoresDosProdutos: ValoresDosProdutosSchema.optional(),
  /** a negociação: a ativação (paga uma vez; à parte da mensalidade) — uma só, também no por produto (2.4.12) */
  ativacao: ValorEmCentavosSchema.nullish().transform((v) => v ?? null),
  /** só a tela de antes do 2.4.12 (aberta antes de atualizar) manda: vira a soma (`ativacaoDoPedido`) */
  ativacoesDosProdutos: ValoresDosProdutosSchema.refine((r) => (somaDosProdutos(r) ?? 0) <= MAX_VALOR_EM_CENTAVOS, 'Valor alto demais').optional(),
  empresa: TextoOpcional(120),
  /** o prazo escrito à mão (2.4.11, no painel com o prazo manual): o dia e a hora; nulo, sem prazo */
  prazo: PrazoEscritoSchema.nullish().transform((v) => v ?? null),
  /** os anexos do relato e da descrição (as imagens, 2.4.11; os arquivos, 2.4.12), colados ou anexados no Abrir chamado: gravados junto com o chamado */
  imagens: z.array(ImagemDoTextoSchema).max(MAX_IMAGENS_DE_UMA_VEZ, `Até ${MAX_IMAGENS_DE_UMA_VEZ} anexos ao abrir o chamado.`).default([]),
});
export type ChamadoCriar = z.infer<typeof ChamadoCriarSchema>;

/** Mudar o chamado: só os campos que vierem. */
export const ChamadoAlterarSchema = z.object({
  /** pelo menos 3 letras; na negociação, vazio volta ao nome da empresa (o servidor confere: `tituloQueFica`) */
  titulo: z.string().trim().max(200).optional(),
  relato: TextoOpcional(20_000).optional(),
  descricao: TextoOpcional(20_000).optional(),
  clienteId: z.string().nullish().transform((v) => v || null).optional(),
  contatoNome: TextoOpcional(120).optional(),
  contatoTelefone: TelefoneSchema.optional(),
  /** o e-mail do contato (2.3); nulo ou vazio tira */
  contatoEmail: EmailDoContatoSchema.optional(),
  /**
   * ligar (ou trocar) a conversa do LineChat (2.1): o link da conversa ou o código da sessão; nulo ou
   * vazio tira. O servidor acha a sessão no que veio (`sessaoDaConversa`)
   */
  sessaoId: TextoOpcional(500).optional(),
  /** os outros contatos, a lista inteira (2.2): a que vier toma o lugar da de antes; vazia tira todos */
  outrosContatos: z.array(OutroContatoSchema).max(MAX_A_MAIS_NO_CHAMADO, `Até ${MAX_A_MAIS_NO_CHAMADO} contatos a mais.`).optional(),
  /** as outras conversas do LineChat, a lista inteira (2.2): o link ou o código de cada uma (`sessaoDaConversa`) */
  outrasConversas: z.array(z.string().trim().min(1).max(500)).max(MAX_A_MAIS_NO_CHAMADO, `Até ${MAX_A_MAIS_NO_CHAMADO} conversas a mais.`).optional(),
  assuntoId: z.string().nullish().transform((v) => v || null).optional(),
  tipo: TextoOpcional(40).optional(),
  gravidade: z.enum(GRAVIDADES).nullable().optional(),
  alcance: z.enum(ALCANCES).nullable().optional(),
  prioridade: z.enum(PRIORIDADES).nullable().optional(),
  /** por que outra prioridade que não a sugerida (opcional desde o 2.2: trocar não pede mais o motivo) */
  motivoPrioridade: TextoOpcional(300).optional(),
  produtos: Lista().optional(),
  operadoras: Lista().optional(),
  etiquetas: z.array(EtiquetaSchema).max(20).optional(),
  /** a cor de cada etiqueta nova (pelo nome); a que já existe fica com a cor dela */
  coresDasEtiquetas: CoresDasEtiquetasSchema.optional(),
  solucao: TextoOpcional(20_000).optional(),
  causa: TextoOpcional(5_000).optional(),
  contorno: TextoOpcional(10_000).optional(),
  validacao: TextoOpcional(5_000).optional(),
  observadores: z.array(z.string()).max(30).optional(),
  responsavelId: z.string().nullish().transform((v) => v || null).optional(),
  /** só os campos do painel que vierem (nulo ou vazio tira o valor) */
  campos: ValoresEntradaSchema.optional(),
  /** a negociação (painel de Vendas); a mensalidade por produto vem inteira (vazio ou nulo: volta para o valor único) */
  valor: ValorEmCentavosSchema.nullable().optional(),
  valoresDosProdutos: ValoresDosProdutosSchema.nullable().optional(),
  /**
   * a ativação: uma só, também no por produto (2.4.12). A de cada produto que a tela de antes do 2.4.12 ainda mande fica de fora:
   * ela mandaria só a do produto mexido, e a soma apagaria a ativação de verdade
   */
  ativacao: ValorEmCentavosSchema.nullable().optional(),
  /** as condições especiais da negociação (2.4; 2.4.1: o desconto na mensalidade, com prazo ou sem, e na ativação, a ativação em vezes ou mais tarde); nulo tira */
  condicoes: CondicoesDaNegociacaoSchema.nullable().optional(),
  empresa: TextoOpcional(120).optional(),
  motivoPerda: TextoOpcional(200).optional(),
  /** o prazo escrito à mão (2.4.11, no painel com o prazo manual): o dia e a hora; nulo tira */
  prazo: PrazoEscritoSchema.nullable().optional(),
});
export type ChamadoAlterar = z.infer<typeof ChamadoAlterarSchema>;

export const MoverSchema = z.object({
  etapaId: z.string().min(1),
  /** escalonar (ou voltar de nível) pede o motivo */
  motivo: TextoOpcional(500),
  /** para quem, ao escalonar (sem ninguém = fica na fila do nível) */
  responsavelId: z.string().nullish(),
  /** marcar como Perdido pede o motivo (um dos motivos do painel, ou outro escrito) */
  motivoPerda: TextoOpcional(200),
  /** Ganho e Perdido: o dia em que a negociação acabou (hoje ou antes; sem ele, agora) */
  concluidoEm: DiaSchema.nullish().transform((v) => v || null),
  /**
   * Arrastada para um lugar da coluna (2.1, só onde vale a ordem à mão): o cartão que fica logo acima (nulo:
   * o alto). Sem ele, ela chega no alto da etapa, pela regra de sempre.
   */
  depoisDe: z.string().min(1).nullish(),
  /**
   * A negociação que chega na etapa que abre a implantação (2.3): o cliente — um que já está no cadastro, ou o que vai ser
   * criado (o nome fantasia, a razão social e o CNPJ). Sem isto, vale o que a negociação tem (a empresa e o campo CNPJ).
   */
  implantacao: z.object({
    clienteId: z.string().min(1).max(60).nullish(),
    nomeFantasia: TextoOpcional(120),
    razaoSocial: TextoOpcional(200),
    cnpj: z.string().trim().max(30).nullish(),
  }).optional(),
  /**
   * O card que chega na etapa que abre o faturamento (2.4.11): o título, o e-mail, o vencimento, o CNPJ e as informações da
   * janela. Sem isto, vai o que o Gestor preencheu (o plano).
   */
  faturamento: PedidoDoFaturamentoSchema.optional(),
});
/** O que a etapa faz ao chegar (2.3): a etapa e, na implantação, o cliente escolhido ou o CNPJ escrito na janela. */
export const AoMoverSchema = z.object({
  etapaId: z.string().min(1).max(60),
  clienteId: z.string().max(60).nullish(),
  cnpj: z.string().trim().max(30).nullish(),
  nomeFantasia: z.string().trim().max(120).nullish(),
  razaoSocial: z.string().trim().max(200).nullish(),
});
/** Mudar o lugar na coluna do quadro, arrastando (2.1): o cartão que fica logo acima; nulo, o alto. */
export const PosicaoNoQuadroSchema = z.object({ depoisDe: z.string().min(1).nullable() });
export const EsperarSchema = z.object({ tipo: z.enum(['cliente', 'operadora']).nullable(), motivo: TextoOpcional(300) });
export const ReabrirSchema = z.object({ motivo: TextoOpcional(500), etapaId: z.string().nullish() });
export const TrocarPainelSchema = z.object({ painelId: z.string().min(1), etapaId: z.string().nullish() });
/** Um arquivo que chega (o nome e o conteúdo em data URL ou base64): até 10 MB, conferido no servidor. */
const ArquivoQueChegaSchema = z.object({ fileName: z.string().trim().min(1).max(200), conteudo: z.string().min(1).max(15_000_000) });
export const AnotacaoSchema = z.object({
  texto: Texto(20_000).transform((s) => s.trim()),
  anexos: z.array(ArquivoQueChegaSchema).max(5).default([]),
}).refine((a) => a.texto.length > 0 || a.anexos.length > 0, 'Escreva a anotação ou anexe um arquivo');
/** O arquivo de um campo do card (2.4.7): até 30 MB (o base64 de 30 MB tem uns 42 milhões de letras), conferido no servidor. */
const ArquivoDoCampoSchema = z.object({ fileName: z.string().trim().min(1).max(200), conteudo: z.string().min(1).max(42_000_000) });
/** Anexar num campo do card (2.3): no campo todo ou numa caixinha (`opcaoId`); até 5 arquivos de uma vez. */
export const AnexosDoCampoSchema = z.object({
  opcaoId: z.string().trim().max(60).nullish().transform((v) => v || null),
  anexos: z.array(ArquivoDoCampoSchema).min(1, 'Escolha o arquivo').max(5, 'Até 5 arquivos de uma vez'),
});
export const LigarChamadoSchema = z.object({ para: z.string().trim().min(1).max(40), tipo: z.enum(TIPOS_LIGACAO_CHAMADO) });
export const PaiSchema = z.object({ pai: z.string().trim().max(40).nullable() });
export const ProblemaSchema = z.object({ problema: z.string().trim().max(40).nullable() });
/** Até quantos itens cabem num checklist do card (2.4.8), e até quantas letras em cada um. */
export const MAX_ITENS_DA_LISTA = 200;
export const MAX_LETRAS_DO_ITEM = 200;
/**
 * O checklist do card (2.4.8): incluir (um ou vários: cada linha colada vira um item), marcar, corrigir o texto e tirar.
 */
export const ListaDoCampoSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('incluir'), textos: z.array(z.string().max(2000)).min(1, 'Escreva o item').max(MAX_ITENS_DA_LISTA) }),
  z.object({ acao: z.literal('marcar'), itemId: z.string().min(1).max(60), feito: z.boolean() }),
  z.object({ acao: z.literal('editar'), itemId: z.string().min(1).max(60), texto: z.string().trim().min(1, 'Escreva o item').max(MAX_LETRAS_DO_ITEM, `O item vai até ${MAX_LETRAS_DO_ITEM} letras`) }),
  z.object({ acao: z.literal('tirar'), itemId: z.string().min(1).max(60) }),
  // o que veio de outro campo e foi tirado volta (2.4.8)
  z.object({ acao: z.literal('voltar'), itemId: z.string().min(1).max(60) }),
]);
export type ListaDoCampoEntrada = z.input<typeof ListaDoCampoSchema>;
export const ChecklistSchema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('marcar'), itemId: z.string(), feito: z.boolean() }),
  z.object({ acao: z.literal('incluir'), texto: z.string().trim().min(1).max(160) }),
  z.object({ acao: z.literal('tirar'), itemId: z.string() }),
]);
export const TempoSchema = z.object({
  minutos: z.number().int().min(1, 'Pelo menos 1 minuto').max(24 * 60, 'No máximo 24 horas por registro'),
  nota: TextoOpcional(300),
  /** o dia do trabalho (AAAA-MM-DD); sem dia = hoje */
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
});
export const OperadoraCasoSchema = z.object({
  operadoraId: z.string().nullish().transform((v) => v || null),
  operadoraNome: TextoOpcional(80),
  protocolo: z.string().trim().min(1, 'Escreva o protocolo').max(80),
  /** quando a operadora prometeu resolver */
  prometidoPara: z.string().datetime({ offset: true }).nullish(),
  /** cobrar a cada quantas horas */
  cobrarACadaHoras: z.number().int().min(1).max(240).nullish(),
  nota: TextoOpcional(500),
});
export const OperadoraAndamentoSchema = z.object({ acao: z.enum(['cobrar', 'fechar']), texto: TextoOpcional(500) });
export const AvisarClienteSchema = z.object({ texto: z.string().trim().min(1, 'Escreva a mensagem').max(3000) });
export const ObservarSchema = z.object({ observar: z.boolean() });

export const ListarChamadosSchema = z.object({
  painel: z.string().optional(),
  etapa: z.string().optional(),
  situacao: z.enum(['abertos', 'resolvidos', 'fechados', 'todos']).default('abertos'),
  prazo: z.enum(['vencidos', 'perto', 'parados']).optional(),
  responsavel: z.string().optional(),
  cliente: z.string().optional(),
  prioridade: z.enum(PRIORIDADES).optional(),
  assunto: z.string().optional(),
  etiqueta: z.string().optional(),
  tipoChamado: z.enum(TIPOS_CHAMADO).optional(),
  espera: z.enum(['cliente', 'operadora']).optional(),
  q: z.string().trim().max(200).optional(),
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100_000).default(50),
  sort: z.string().trim().max(40).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});
export type FiltrosAtendimento = z.infer<typeof ListarChamadosSchema>;

export const AgendadoGravarSchema = z.object({
  painelId: z.string().min(1),
  titulo: z.string().trim().min(3).max(200),
  relato: TextoOpcional(5000),
  clienteId: z.string().nullish().transform((v) => v || null),
  responsavelId: z.string().nullish().transform((v) => v || null),
  assuntoId: z.string().nullish().transform((v) => v || null),
  prioridade: z.enum(PRIORIDADES).nullish().transform((v) => v ?? null),
  checklist: z.array(z.string().trim().min(1).max(160)).max(30).default([]),
  regra: RegraAgendadoSchema,
  ativo: z.boolean().default(true),
});

/** Os avisos: quem recebe o quê, na tela e no WhatsApp. */
/**
 * O "cliente respondeu" saiu da lista no 2.0.1 (o Gestor não ouve mais as mensagens do cliente pelo n8n); o
 * aviso antigo desse tipo continua aparecendo no sininho (`TIPOS_AVISO`).
 */
export const EVENTOS_AVISO = ['recebeu', 'citado', 'etapa', 'prazo_perto', 'prazo_vencido', 'sem_dono', 'critico', 'observador', 'portal', 'lembrete', 'evento_novo'] as const;
export type EventoAviso = (typeof EVENTOS_AVISO)[number];
export const NOME_EVENTO_AVISO: Record<EventoAviso, { titulo: string; quem: string }> = {
  recebeu: { titulo: 'Recebeu um chamado (atribuído ou escalonado)', quem: 'quem recebeu' },
  // o pedido do Luan na prévia (13/10): citar o colega com @ avisa na hora, mesmo quem não observa o chamado
  citado: { titulo: 'Alguém citou a pessoa numa anotação (@)', quem: 'quem foi citado' },
  etapa: { titulo: 'Chegou um chamado na etapa', quem: 'quem a etapa avisa (Ajustes › Painéis)' },
  prazo_perto: { titulo: 'O prazo chegou ao percentual do aviso', quem: 'o responsável' },
  prazo_vencido: { titulo: 'O prazo venceu', quem: 'o responsável e os supervisores' },
  sem_dono: { titulo: 'Sem responsável depois do tempo combinado', quem: 'os supervisores' },
  critico: { titulo: 'Chegou um chamado Crítico', quem: 'os supervisores' },
  // como no Helena (o pedido do Luan na prévia): quem observa recebe toda atualização do chamado
  observador: { titulo: 'Novidade num chamado que a pessoa observa (anotação, etapa, responsável, espera, campos)', quem: 'os observadores' },
  // o portal do cliente (2.5): o cliente abriu um chamado, escreveu uma mensagem ou preencheu as informações da implantação
  portal: { titulo: 'O cliente abriu um chamado, escreveu ou preencheu pelo portal', quem: 'o responsável e os observadores (sem responsável, os supervisores do painel)' },
  // o lembrete do calendário (2.0.2): "quanto tempo antes", escolhido no evento
  lembrete: { titulo: 'Lembrete de um evento do calendário', quem: 'quem o evento lembra (as pessoas dele, ou todos que veem)' },
  // o aviso de que o evento entrou (2.0.2, o pedido do Luan: "uma notificação de inclusão opcional"): quem põe o evento escolhe
  evento_novo: { titulo: 'Um evento entrou no calendário (quando quem pôs pede o aviso)', quem: 'quem o evento avisa (as pessoas dele, ou todos que veem), menos quem pôs' },
};
export type CanaisDoAviso = { tela: boolean; whatsapp: boolean };
/** O que o documento de prioridade sugeriu (a tabela "Alertas e escalonamento"). */
export const EVENTOS_AVISO_PADRAO: Record<EventoAviso, CanaisDoAviso> = {
  recebeu: { tela: true, whatsapp: true }, citado: { tela: true, whatsapp: true }, etapa: { tela: true, whatsapp: true }, prazo_perto: { tela: true, whatsapp: true },
  prazo_vencido: { tela: true, whatsapp: true }, sem_dono: { tela: true, whatsapp: false }, critico: { tela: true, whatsapp: true },
  observador: { tela: true, whatsapp: false }, portal: { tela: true, whatsapp: true }, lembrete: { tela: true, whatsapp: true }, evento_novo: { tela: true, whatsapp: true },
};
const CanaisSchema = z.object({ tela: z.boolean(), whatsapp: z.boolean() });

// =====================================================================
//  A MENSAGEM DE CADA AVISO NO WHATSAPP (2.0.2)
// =====================================================================

/**
 * A mensagem de cada aviso no WhatsApp da equipe. O pedido do Luan, em 20/10: "a notificação dos
 * observadores tbm n ficou legal, veja como tínhamos antes, era bem melhor, faça algo que dê para nós
 * personalizarmos inclusive as variáveis". Cada aviso tem a sua mensagem, com as variáveis entre chaves
 * ({painel}, {nota}…). A padrão segue a do fluxo antigo do n8n, o "Atualização de Card" (Painel, Card,
 * Nota, Quem comentou, Cliente, Link), uma informação por linha. A linha em que todas as variáveis vêm
 * vazias não é enviada: sem cliente, não chega "Cliente:" em branco. O sininho continua com a frase curta.
 */
export type VariavelDoAviso = { chave: string; dica: string };
const variavel = (chave: string, dica: string): VariavelDoAviso => ({ chave, dica });

/** As do chamado: valem em todos os avisos de chamado. */
const VARIAVEIS_DO_CHAMADO: readonly VariavelDoAviso[] = [
  variavel('painel', 'o painel'), variavel('etapa', 'a etapa em que ele está'), variavel('codigo', 'o código (SUP-12)'),
  variavel('titulo', 'o título'), variavel('prioridade', 'a prioridade'), variavel('cliente', 'a empresa'),
  variavel('contato', 'o nome do contato'), variavel('responsavel', 'o responsável'), variavel('assunto', 'o assunto'),
  variavel('relato', 'o relato do cliente (o começo)'), variavel('link', 'o endereço do chamado no Gestor'),
];
const AVISO_NUMA_FRASE = variavel('aviso', 'o aviso numa frase, como no sininho');
const QUEM_FEZ = variavel('quem', 'quem fez');
const A_NOTA = variavel('nota', 'o texto da anotação');
/** Só no do observador: o que mudou, sem quem fez ("Moveu para N2"). Na anotação fica vazia: a {nota} já diz. */
const A_NOVIDADE = variavel('novidade', 'o que mudou ("Moveu para N2"; na anotação, vazio: vale a nota)');
/** As do evento do calendário: valem no lembrete e no aviso de que o evento entrou. */
const VARIAVEIS_DO_EVENTO: readonly VariavelDoAviso[] = [
  variavel('evento', 'o que é (o título do evento)'),
  variavel('tipo', 'o tipo (Visita, Reunião…)'), variavel('quando', 'o dia e a hora'), variavel('local', 'onde'),
  variavel('cliente', 'a empresa'), variavel('chamado', 'o chamado ligado (SUP-12)'), variavel('pessoas', 'as pessoas do evento'),
  variavel('paineis', 'os painéis do evento'), variavel('observacao', 'a observação'), variavel('link', 'o endereço do evento no Gestor'),
];

/** As variáveis de um aviso, na ordem dos botões: primeiro as do que aconteceu, depois as do chamado (ou do evento). */
export function variaveisDoAviso(e: EventoAviso): readonly VariavelDoAviso[] {
  if (e === 'lembrete') return [variavel('aviso', 'o lembrete numa frase, como no sininho'), ...VARIAVEIS_DO_EVENTO];
  if (e === 'evento_novo') return [variavel('aviso', 'o aviso numa frase, como no sininho'), variavel('quem', 'quem pôs o evento'), ...VARIAVEIS_DO_EVENTO];
  const doQueAconteceu = e === 'observador' ? [AVISO_NUMA_FRASE, A_NOVIDADE, QUEM_FEZ, A_NOTA]
    // no do portal (2.5), quem fez é a pessoa do cliente, e a nota é a mensagem dela (ou o que ela preencheu)
    : e === 'citado' || e === 'portal' ? [AVISO_NUMA_FRASE, QUEM_FEZ, A_NOTA]
      // o relógio do Gestor avisa os prazos e o sem responsável: ninguém "fez"
      : e === 'prazo_perto' || e === 'prazo_vencido' || e === 'sem_dono' ? [AVISO_NUMA_FRASE]
        : [AVISO_NUMA_FRASE, QUEM_FEZ];
  return [...doQueAconteceu, ...VARIAVEIS_DO_CHAMADO];
}

/** O fim de cada mensagem de chamado: o cliente e o link (como no fluxo antigo). */
const FIM_DO_CHAMADO = '👨‍💼 *Cliente:* {cliente}\n🔗 *Link do Card:* {link}';
/** As mensagens padrão: a do observador é a do fluxo antigo; as outras seguem o mesmo jeito. */
export const MODELOS_DOS_AVISOS_PADRAO: Readonly<Record<EventoAviso, string>> = Object.freeze({
  recebeu: `📥 *{aviso}*\n🔎 *Painel:* {painel} · {etapa}\n📌 *Card:* {codigo} · {titulo}\n⚡ *Prioridade:* {prioridade}\n👤 *Quem passou:* {quem}\n${FIM_DO_CHAMADO}`,
  citado: `💬 *{quem} citou você*\n🔎 *Painel:* {painel}\n📌 *Card:* {codigo} · {titulo}\n📝 *Nota:* {nota}\n${FIM_DO_CHAMADO}`,
  etapa: `📥 *{aviso}*\n🔎 *Painel:* {painel} · {etapa}\n📌 *Card:* {codigo} · {titulo}\n⚡ *Prioridade:* {prioridade}\n👤 *Responsável:* {responsavel}\n${FIM_DO_CHAMADO}`,
  prazo_perto: `⏰ *{aviso}*\n🔎 *Painel:* {painel} · {etapa}\n📌 *Card:* {codigo} · {titulo}\n⚡ *Prioridade:* {prioridade}\n${FIM_DO_CHAMADO}`,
  prazo_vencido: `🚨 *{aviso}*\n🔎 *Painel:* {painel} · {etapa}\n📌 *Card:* {codigo} · {titulo}\n⚡ *Prioridade:* {prioridade}\n👤 *Responsável:* {responsavel}\n${FIM_DO_CHAMADO}`,
  sem_dono: `🙋 *{aviso}*\n🔎 *Painel:* {painel} · {etapa}\n📌 *Card:* {codigo} · {titulo}\n⚡ *Prioridade:* {prioridade}\n${FIM_DO_CHAMADO}`,
  critico: `🔴 *{aviso}*\n🔎 *Painel:* {painel}\n📌 *Card:* {codigo} · {titulo}\n📝 *Relato:* {relato}\n👤 *Quem abriu:* {quem}\n${FIM_DO_CHAMADO}`,
  observador: '🔎 *Painel:* {painel}\n📌 *Card:* {codigo} · {titulo}\n🔔 *Novidade:* {novidade}\n📝 *Nota:* {nota}\n👤 *Quem:* {quem}\n👨‍💼 *Cliente:* {cliente}\n🔗 *Link do Card/Painel:* {link}',
  portal: `🧑‍💼 *{aviso}*\n🔎 *Painel:* {painel} · {etapa}\n📌 *Card:* {codigo} · {titulo}\n📝 *Mensagem:* {nota}\n${FIM_DO_CHAMADO}`,
  lembrete: '⏰ *Lembrete:* {evento}\n🗓️ *Quando:* {quando}\n📍 *Local:* {local}\n👨‍💼 *Cliente:* {cliente}\n📌 *Chamado:* {chamado}\n📝 *Observação:* {observacao}\n🔗 *Link:* {link}',
  evento_novo: '🗓️ *Novo no calendário:* {evento}\n⏰ *Quando:* {quando}\n📍 *Local:* {local}\n👨‍💼 *Cliente:* {cliente}\n📌 *Chamado:* {chamado}\n👥 *Pessoas:* {pessoas}\n📝 *Observação:* {observacao}\n👤 *Quem pôs:* {quem}\n🔗 *Link:* {link}',
});

/** O tamanho de cada mensagem: até 2.000 letras escritas; a mensagem cheia vai até 4.000 (o WhatsApp aceita 4.096). */
export const MAX_MODELO_DO_AVISO = 2000;
const MAX_MENSAGEM_DO_AVISO = 4000;

/** A mensagem que vale para o aviso: a escrita nos Ajustes ou, sem ela, a padrão. */
export function modeloDoAviso(modelos: Partial<Record<EventoAviso, string>> | null | undefined, e: EventoAviso): string {
  const escrito = modelos?.[e];
  return escrito && escrito.trim() ? escrito : MODELOS_DOS_AVISOS_PADRAO[e];
}

/** As palavras entre chaves que parecem variável ({cotato}, {Cliente}…). */
const PALAVRA_ENTRE_CHAVES = /\{([A-Za-zÀ-ÿ_]+)\}/g;

/** As variáveis escritas que o aviso não conhece (o erro de digitação: "{cotato}" sairia assim no WhatsApp). */
export function variaveisDesconhecidas(e: EventoAviso, modelo: string): string[] {
  const conhecidas = new Set(variaveisDoAviso(e).map((v) => v.chave));
  const fora = [...modelo.matchAll(PALAVRA_ENTRE_CHAVES)].map((m) => m[1]!).filter((k) => !conhecidas.has(k.toLowerCase()));
  return [...new Set(fora)].map((k) => `{${k}}`);
}

export type ValoresDoAviso = Partial<Record<string, string | null>>;

/**
 * A mensagem pronta: cada variável troca pelo valor (sem distinguir maiúscula) e a linha em que todas as
 * variáveis vieram vazias não vai. O que não é variável do aviso fica como foi escrito. Linhas em branco
 * seguidas viram uma só.
 */
export function preencherAviso(e: EventoAviso, modelo: string, valores: ValoresDoAviso): string {
  const conhecidas = new Set(variaveisDoAviso(e).map((v) => v.chave));
  const linhas = modelo.replace(/\r\n?/g, '\n').split('\n').flatMap((linha) => {
    let usadas = 0;
    let cheias = 0;
    const nova = linha.replace(PALAVRA_ENTRE_CHAVES, (todo, k: string) => {
      const chave = k.toLowerCase();
      if (!conhecidas.has(chave)) return todo;
      usadas++;
      const v = (valores[chave] ?? '').trim();
      if (v) cheias++;
      return v;
    });
    return usadas > 0 && cheias === 0 ? [] : [nova.trimEnd()];
  });
  const texto = linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return texto.length > MAX_MENSAGEM_DO_AVISO ? `${texto.slice(0, MAX_MENSAGEM_DO_AVISO - 1).trimEnd()}…` : texto;
}

/** Os valores de exemplo de cada aviso: a prévia nos Ajustes e o "Mandar o exemplo". */
const EXEMPLO_DO_CHAMADO: ValoresDoAviso = {
  painel: 'Suporte', etapa: 'N1', codigo: 'SUP-12', titulo: 'LineChat - Labchecap - MarIA Espirometria', prioridade: 'Alta',
  cliente: 'Labchecap', contato: 'Maria', responsavel: 'Luan França', assunto: 'LineChat › Robô',
  relato: 'A MarIA parou de responder os pacientes desde ontem à noite.', link: 'https://gestao.inglinesystems.com.br/atendimento/SUP-12',
};
export const EXEMPLOS_DOS_AVISOS: Readonly<Record<EventoAviso, ValoresDoAviso>> = Object.freeze({
  recebeu: { ...EXEMPLO_DO_CHAMADO, aviso: 'Você recebeu o chamado SUP-12', quem: 'Lúcio Andrade' },
  citado: { ...EXEMPLO_DO_CHAMADO, aviso: 'Lúcio Andrade citou você no SUP-12', quem: 'Lúcio Andrade', nota: '@Luan França, consegue olhar o fluxo da MarIA hoje?' },
  etapa: { ...EXEMPLO_DO_CHAMADO, etapa: 'N2', aviso: 'SUP-12 chegou em N2', quem: 'Lúcio Andrade' },
  prazo_perto: { ...EXEMPLO_DO_CHAMADO, aviso: 'O prazo de solução do SUP-12 está perto de vencer: faltam 45 min úteis' },
  prazo_vencido: { ...EXEMPLO_DO_CHAMADO, aviso: 'O prazo de solução do SUP-12 venceu' },
  sem_dono: { ...EXEMPLO_DO_CHAMADO, etapa: 'Novo', responsavel: '', aviso: 'O SUP-12 está sem responsável há mais de 30 min' },
  critico: { ...EXEMPLO_DO_CHAMADO, etapa: 'Novo', prioridade: 'Crítica', aviso: 'Chegou um chamado Crítico: SUP-12', quem: 'Lúcio Andrade' },
  observador: { ...EXEMPLO_DO_CHAMADO, aviso: 'Lúcio Andrade anotou no SUP-12', novidade: '', quem: 'Lúcio Andrade', nota: 'Encaminhado para Luan' },
  portal: { ...EXEMPLO_DO_CHAMADO, aviso: 'Maria Souza (Labchecap) escreveu pelo portal no SUP-12', quem: 'Maria Souza', nota: 'Voltou a funcionar agora de manhã, podem encerrar.' },
  lembrete: {
    aviso: 'Lembrete: Visita — Clínica Aurora, amanhã, 21/10, às 09:00', evento: 'Visita — Clínica Aurora', tipo: 'Visita',
    quando: 'amanhã, 21/10, às 09:00', local: 'Av. Tancredo Neves, 1632 — Salvador', cliente: 'Clínica Aurora', chamado: 'SUP-12',
    pessoas: 'Luan França, Lúcio Andrade', paineis: 'Suporte', observacao: 'Levar o aparelho reserva.',
    link: 'https://gestao.inglinesystems.com.br/calendario?mes=2026-10&dia=2026-10-21',
  },
  evento_novo: {
    aviso: 'Luan França pôs no calendário: Visita — Clínica Aurora, amanhã, 21/10, às 09:00', quem: 'Luan França', evento: 'Visita — Clínica Aurora',
    tipo: 'Visita', quando: 'amanhã, 21/10, às 09:00', local: 'Av. Tancredo Neves, 1632 — Salvador', cliente: 'Clínica Aurora', chamado: 'SUP-12',
    pessoas: 'Luan França, Lúcio Andrade', paineis: 'Suporte', observacao: 'Levar o aparelho reserva.',
    link: 'https://gestao.inglinesystems.com.br/calendario?mes=2026-10&dia=2026-10-21',
  },
});

/** As mensagens escritas nos Ajustes (sem a do aviso = a padrão). Cada uma até 2.000 letras e só com as variáveis do aviso. */
export const ModelosDosAvisosSchema = z.object(
  Object.fromEntries(EVENTOS_AVISO.map((e) => [e, z.string().max(MAX_MODELO_DO_AVISO, `A mensagem do aviso "${NOME_EVENTO_AVISO[e].titulo}" passou de 2.000 letras.`).optional()])) as
    Record<EventoAviso, z.ZodOptional<z.ZodString>>,
).superRefine((m, ctx) => {
  for (const e of EVENTOS_AVISO) {
    const fora = variaveisDesconhecidas(e, m[e] ?? '');
    if (fora.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom, path: [e],
        message: `Na mensagem do aviso "${NOME_EVENTO_AVISO[e].titulo}", ${fora.join(', ')} não ${fora.length === 1 ? 'é variável' : 'são variáveis'} dele: confira o nome (os botões põem certo).`,
      });
    }
  }
});
export type ModelosDosAvisos = Partial<Record<EventoAviso, string>>;

/** Para guardar: só as que mudaram da padrão (a vazia e a igual à padrão voltam a seguir a padrão). */
export function modelosParaGuardar(m: ModelosDosAvisos | null | undefined): ModelosDosAvisos {
  const fica = (e: EventoAviso) => {
    const t = m?.[e]?.replace(/\r\n?/g, '\n').trim();
    return t && t !== MODELOS_DOS_AVISOS_PADRAO[e] ? t : null;
  };
  return Object.fromEntries(EVENTOS_AVISO.flatMap((e) => { const t = fica(e); return t ? [[e, t]] : []; })) as ModelosDosAvisos;
}

/**
 * Como a mensagem ao cliente sai pelo número oficial (o pedido do Luan na prévia: "vou usar no meu
 * WhatsApp oficial, então temos que usar os templates pré-criados na plataforma"): pelo modelo aprovado
 * — o WhatsApp oficial só começa conversa com ele —, ou texto livre (só até 24 h depois da última
 * mensagem do cliente; passou disso, vai o modelo).
 */
export const ENVIOS_AO_CLIENTE = ['modelo', 'texto'] as const;
export type EnvioAoCliente = (typeof ENVIOS_AO_CLIENTE)[number];
/** O arquivo do cabeçalho do modelo, como o LineChat diz (UNDEFINED = sem arquivo). */
export const TIPOS_ARQUIVO_DO_MODELO = ['UNDEFINED', 'IMAGE', 'VIDEO', 'DOCUMENT'] as const;
export type TipoArquivoDoModelo = (typeof TIPOS_ARQUIVO_DO_MODELO)[number];
export const NOME_TIPO_ARQUIVO_DO_MODELO: Record<TipoArquivoDoModelo, string> = { UNDEFINED: 'sem arquivo', IMAGE: 'imagem', VIDEO: 'vídeo', DOCUMENT: 'documento' };
/**
 * O modelo aprovado (template) da API do LineChat (`POST /chat/v1/message/send`, `body.templateId`,
 * `body.parameters` e `body.fileUrl`): o id, as variáveis — cada uma com o que vai nela, um texto com os
 * marcadores do chamado — e o arquivo do cabeçalho, quando o modelo tem imagem, vídeo ou documento.
 */
export const ModeloAprovadoSchema = z.object({
  id: z.string().trim().min(1, 'Escolha o modelo aprovado (ou escreva o id dele)').max(120),
  /** o nome do modelo no LineChat (para mostrar) */
  nome: z.string().trim().max(200).default(''),
  /** o texto do modelo como foi aprovado (para a prévia), com as variáveis {{nome}} */
  texto: z.string().max(2000).default(''),
  variaveis: z.array(z.object({
    /** o nome da variável no modelo, como o LineChat mostra (ex.: 1, nome, chamado) */
    nome: z.string().trim().min(1, 'Escreva o nome da variável').max(60),
    /** o que vai nela: um texto com os marcadores {contato}, {codigo}, {titulo}, {cliente}, {texto}… */
    valor: z.string().trim().max(1000),
  })).max(20).default([])
    .refine((vs) => new Set(vs.map((v) => v.nome.toLowerCase())).size === vs.length, 'Uma variável repetida no modelo'),
  tipoArquivo: z.enum(TIPOS_ARQUIVO_DO_MODELO).default('UNDEFINED'),
  /** a URL pública do arquivo do cabeçalho (`fileUrl`) */
  arquivo: z.string().trim().max(500).default('')
    .refine((u) => !u || /^https:\/\/\S+$/i.test(u), 'O arquivo do cabeçalho precisa de um endereço com https://'),
});
export type ModeloAprovado = z.infer<typeof ModeloAprovadoSchema>;

/** O WhatsApp dos chamados: o número oficial para o cliente, um não oficial para a equipe. */
export const AvisosChamadosSchema = z.object({
  /** liga o envio pelo WhatsApp (os avisos na tela valem sempre) */
  ativo: z.boolean(),
  /** a API de mensagens (a mesma plataforma do LineChat): https://api…/chat/v1/message/send */
  url: z.string().trim().url('Endereço inválido').max(300),
  /** usar a chave do LineChat (a da leitura dos chamados), ou uma própria */
  usarChaveDoLineChat: z.boolean(),
  /** a chave própria (vai para o cofre; vazio = mantém a guardada) */
  chave: z.string().trim().max(500).optional(),
  numeroCliente: z.string().trim().max(30).transform((v) => numeroWhatsApp(v) ?? ''),
  numeroEquipe: z.string().trim().max(30).transform((v) => numeroWhatsApp(v) ?? ''),
  /** como a mensagem ao cliente sai: pelo modelo aprovado (o WhatsApp oficial exige) ou texto livre */
  envioCliente: z.enum(ENVIOS_AO_CLIENTE).default('modelo'),
  /** o texto livre ao cliente: {contato}, {codigo}, {titulo}, {cliente}, {texto} */
  modeloCliente: z.string().trim().max(2000),
  /** o modelo aprovado (template) do número oficial: sempre, ou só depois das 24 h no texto livre */
  template: ModeloAprovadoSchema.nullable().default(null),
  /** a equipe do LineChat que fica com a conversa que a mensagem abrir (`department.name`; vazio = o LineChat decide) */
  equipeLineChat: z.string().trim().max(120).default(''),
  /** quem manda a mensagem fica com a conversa que ela abrir, pelo e-mail (o mesmo do LineChat: `user.email`) */
  atribuirAQuemManda: z.boolean().default(false),
  // (o WhatsApp de cada pessoa saiu daqui no 2.0.1: mora no usuário, em Administração › Usuários)
  eventos: z.object(Object.fromEntries(EVENTOS_AVISO.map((e) => [e, CanaisSchema])) as Record<EventoAviso, typeof CanaisSchema>),
  /** a mensagem de cada aviso no WhatsApp da equipe (2.0.2); sem a do aviso, vale a padrão */
  modelos: ModelosDosAvisosSchema.default({}),
});
export type AvisosChamadosGravar = z.infer<typeof AvisosChamadosSchema>;

export const EVENTOS_WEBHOOK = ['chamado.criado', 'chamado.alterado', 'chamado.movido', 'chamado.anotacao', 'chamado.resolvido', 'chamado.fechado'] as const;
export type EventoWebhook = (typeof EVENTOS_WEBHOOK)[number];
export const NOME_EVENTO_WEBHOOK: Record<EventoWebhook, string> = {
  'chamado.criado': 'Chamado criado', 'chamado.alterado': 'Chamado alterado (campos)', 'chamado.movido': 'Chamado movido de etapa',
  'chamado.anotacao': 'Anotação nova', 'chamado.resolvido': 'Chamado resolvido', 'chamado.fechado': 'Chamado fechado',
};
export const WebhookGravarSchema = z.object({
  nome: z.string().trim().min(1).max(60),
  url: z.string().trim().url('Endereço inválido').max(500).refine((u) => /^https:\/\//i.test(u), 'O endereço precisa começar com https://'),
  eventos: z.array(z.enum(EVENTOS_WEBHOOK)).min(1, 'Escolha pelo menos um evento'),
  ativo: z.boolean().default(true),
  /** gerar uma assinatura nova (o segredo aparece uma vez) */
  novoSegredo: z.boolean().default(false),
});
export const ChaveCriarSchema = z.object({ nome: z.string().trim().min(1, 'Dê um nome (ex.: n8n, robô do LineChat)').max(60) });
/** Os sites que podem abrir o Gestor dentro deles (o menu do LineChat, outros programas). */
/**
 * O modelo do link da conversa a partir do que foi colado (2.4.10, o Luan: "adicionar o link direto para o email/sessão do
 * linechat"): com o {sessao}, fica como está; o endereço de uma conversa aberta no LineChat (com o código dela, um uuid) vira o
 * modelo sozinho — o código dá lugar ao {sessao}. O resto fica como veio (e a validação diz o que falta).
 */
export function modeloDoLinkDaConversa(texto: string): string {
  const t = texto.trim();
  if (!t || t.includes('{sessao}')) return t;
  const uuids = [...new Set(t.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [])];
  return uuids.length === 1 ? t.split(uuids[0]!).join('{sessao}') : t;
}

export const LinkConversaSchema = z.object({
  linkConversa: z.string().trim().max(300).transform(modeloDoLinkDaConversa)
    .refine((s) => !s || (/^https:\/\//i.test(s) && s.includes('{sessao}')), 'Cole o endereço de uma conversa aberta no LineChat (com https://), ou use o {sessao} no lugar do número da conversa'),
});
export const SitesIframeSchema = z.object({
  sites: z.array(z.string().trim().max(200).transform((s) => s.replace(/\/+$/, '')).refine((s) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s), 'Use só o endereço do site, com https:// e sem caminho (ex.: https://app.inglinechat.com.br)')).max(20),
});

/** O que o robô do LineChat (ou o n8n) manda para abrir um chamado. Tudo é opcional, menos algo que diga do que se trata. */
export const EntradaChamadoSchema = z.object({
  /** a sigla ou o id do painel; sem painel = o primeiro (o Suporte) */
  painel: z.string().trim().max(60).optional(),
  titulo: z.string().trim().max(200).optional(),
  relato: z.string().max(20_000).optional(),
  /** o que a equipe lê (o relato é o que o cliente disse) */
  descricao: z.string().max(20_000).optional(),
  telefone: z.string().trim().max(40).optional(),
  nome: z.string().trim().max(120).optional(),
  sessaoId: z.string().trim().max(120).optional(),
  clienteId: z.string().trim().max(60).optional(),
  assunto: z.string().trim().max(200).optional(),
  prioridade: z.enum(PRIORIDADES).optional(),
  etiquetas: z.array(EtiquetaSchema).max(20).optional(),
  /** os campos do painel, pelo nome ou pelo id ({"Sistema": "LinePBX"}) */
  campos: ValoresEntradaSchema.optional(),
}).refine((e) => !!(e.titulo || e.relato || e.telefone || e.sessaoId), 'Mande pelo menos o título, o relato, o telefone ou a sessão');
/** O n8n mexendo num chamado (a NIA, as atualizações). */
export const IntegracaoAlterarSchema = ChamadoAlterarSchema.extend({
  /** o assunto pelo nome ou pelo caminho ("Ramal › Configuração") */
  assunto: z.string().trim().max(200).optional(),
});

// =====================================================================
//  OS FORMATOS DE SAÍDA (o que a tela recebe)
// =====================================================================

export type PessoaCurta = { id: string; nome: string };
export type AssuntoCurto = { id: string; nome: string; caminho: string; ativo: boolean };
export type Assunto = {
  id: string; painelId: string; paiId: string | null; nome: string; descricao: string | null; ativo: boolean; ordem: number; checklist: string[]; dePara: string[];
  /** o prazo de solução, em minutos úteis (2.4.8); nulo: herda do assunto de cima (`prazoDoAssunto`) */
  prazoSolucao: number | null;
};

/** O chamado no quadro e na lista. */
export type CartaoChamado = {
  id: string;
  codigo: string;
  numero: number;
  tipoChamado: TipoChamado;
  titulo: string;
  painelId: string;
  etapaId: string;
  situacao: SituacaoDoChamado;
  nivel: Nivel | null;
  cliente: { id: string; nome: string } | null;
  /** o contato (o e-mail, 2.3: "todos os contatos da plataforma quero que tenha a opção de eu colocar o email dele tbm") */
  contato: { nome: string | null; telefone: string | null; email?: string | null } | null;
  responsavel: PessoaCurta | null;
  prioridade: Prioridade | null;
  gravidade: Gravidade | null;
  alcance: Alcance | null;
  tipo: string | null;
  assunto: AssuntoCurto | null;
  produtos: Array<{ id: string; nome: string; cor: string }>;
  operadoras: Array<{ id: string; nome: string }>;
  etiquetas: string[];
  /** os campos do painel que têm valor (só os ativos do painel do chamado), pelo id do campo */
  campos: ValoresDosCampos;
  espera: { tipo: TipoEspera; motivo: string | null; desde: string } | null;
  prazos: { resposta: EstadoPrazo; solucao: EstadoPrazo };
  pai: { id: string; codigo: string } | null;
  problema: { id: string; codigo: string } | null;
  filhos: { total: number; abertos: number };
  /** no problema: quantos incidentes ele junta */
  incidentes: number;
  anotacoes: number;
  origem: Origem;
  reaberto: number;
  criadoEm: string;
  atualizadoEm: string;
  ultimaAtividadeEm: string;
  resolvidoEm: string | null;
  fechadoEm: string | null;
  /** a negociação (painel de Vendas): o valor em centavos e a empresa que ainda não é cliente */
  valor: number | null;
  /** a negociação: a mensalidade de cada produto, pelo id (vazio: o valor é um só; com ela, o valor é o total) */
  valoresDosProdutos: ValoresDosProdutos;
  /**
   * a negociação: a ativação (paga uma vez: não soma no quadro nem na meta; o relatório tem as contas dela) — uma só, para a
   * negociação inteira, também com a mensalidade por produto (2.4.12)
   */
  ativacao: number | null;
  /**
   * SEMPRE VAZIO desde o 2.4.12 (a ativação é uma só). Fica só para a tela de antes do 2.4.12, ainda aberta em algum navegador
   * depois de atualizar o sistema: sem ele, ela quebrava ao abrir a negociação. Pode sair num patch depois deste.
   */
  ativacoesDosProdutos: ValoresDosProdutos;
  /** a negociação: o que foi combinado além do valor (as Condições especiais: o desconto na mensalidade e na ativação, a ativação em vezes ou mais tarde) */
  condicoes: CondicoesDaNegociacao | null;
  empresa: string | null;
  /** como acabou (a etapa final do painel de Vendas: Ganho ou Perdido) e, no Perdido, o motivo */
  resultado: ResultadoDaVenda | null;
  motivoPerda: string | null;
  /**
   * O lugar na coluna do quadro que a equipe escolheu arrastando (2.1, nas etapas abertas do painel de Vendas;
   * desde o 2.1.3, também do painel de Gestão que não conta prazo: `ordemAMao`): 1 é o primeiro. Nulo: ninguém
   * arrumou depois que ele chegou na etapa (mudar de etapa apaga), e ele vai pela regra de sempre, antes dos
   * arrumados.
   */
  ordemNoQuadro: number | null;
  /**
   * As partes da ficha (2.3, a implantação: a Curadoria, a Configuração, os Testes), com quanto já foi feito em cada uma —
   * só dos campos que o chamado mostra (os do produto que ele tem). Vazio no painel sem partes.
   */
  partes: ProgressoDaParte[];
  /** o prazo escrito no chamado (2.4.11, no painel com o prazo manual): o dia e a hora; nulo, sem prazo escrito */
  prazoEscrito?: string | null;
  /** quantas respostas do cliente pelo portal esperam a equipe conferir (2.6.3): o selo "Resposta do cliente" */
  respostasParaConferir?: number;
};

// =====================================================================
//  O CHAMADO PARADO (2.4.11, o Luan: "qualquer chamado com 24 sem atualização tem q ter um flag sinalizando que tem
//  q atualizar, eu quero que tenha uma opção no painel sinalizando se eu vou querer ativar essa função ou n")
// =====================================================================

/**
 * As horas sem atualização do chamado em aberto, quando passou do que o painel aceita (`horasSemAtualizacao`); nulo quando o
 * painel não marca, o chamado já está resolvido ou fechado, ou ainda está dentro do limite. A atualização é a última atividade
 * do chamado (uma anotação, a etapa, um campo, um anexo, o responsável — o que a equipe faz nele); os avisos que o Gestor
 * manda não contam.
 */
export function horasSemAtualizacao(
  c: Pick<CartaoChamado, 'situacao' | 'ultimaAtividadeEm'>, ajustes: Pick<AjustesDoPainel, 'horasSemAtualizacao'> | null | undefined, agora: Date = new Date(),
): number | null {
  const limite = ajustes?.horasSemAtualizacao;
  if (!limite || c.situacao !== 'aberto') return null;
  const horas = (agora.getTime() - Date.parse(c.ultimaAtividadeEm)) / 3_600_000;
  return Number.isFinite(horas) && horas >= limite ? Math.floor(horas) : null;
}
/** "Sem atualização há 26 h", "há 3 dias" (a marca do cartão, da lista e da ficha). */
export function textoSemAtualizacao(horas: number): string {
  if (horas < 48) return `Sem atualização há ${horas} h`;
  return `Sem atualização há ${Math.floor(horas / 24)} dias`;
}

// =====================================================================
//  AS IMAGENS DO RELATO E DA DESCRIÇÃO (2.4.11, o Luan: "quero poder colocar uma imagem aqui tbm nos relatos e descrição")
// =====================================================================

/**
 * Um anexo de um texto, na ficha (a imagem, 2.4.11, abre grande na tela; o arquivo, 2.4.12, aparece com o nome e baixa — o PDF abre
 * no leitor); sai quem anexou ou quem cuida dos chamados (os schemas ficam junto do Abrir chamado).
 */
export type ImagemDoTexto = AnexoChamado & { campo: TextoComImagem; por: PessoaCurta | null; em: string; podeTirar: boolean };
/** Uma parte da ficha e quanto já foi feito: os campos preenchidos e as caixinhas marcadas (os módulos não contam). */
export type ProgressoDaParte = { parte: string; feitos: number; total: number };
/** O card da implantação, visto da negociação (2.3): onde ele está. */
/** Um card que a negociação abriu na implantação (2.3). `podeAbrir`: quem olha vê o painel dele. */
export type ImplantacaoDaNegociacao = { id: string; codigo: string; titulo: string; painelId: string; painel: string; etapa: string; situacao: SituacaoDoChamado; podeAbrir: boolean };

export const TIPOS_EVENTO = [
  'criado', 'etapa', 'responsavel', 'campo', 'prioridade', 'espera', 'ligacao', 'pai', 'filho', 'problema', 'incidente',
  'checklist', 'tempo', 'operadora', 'aviso_cliente', 'aviso_equipe', 'reaberto', 'painel', 'ia', 'resposta_pronta',
  'cliente_respondeu', 'prazo', 'fechou_sozinho', 'observador', 'lixeira',
  // uma linha do histórico do Helena que não tem um jeito do Gestor ("A etiqueta X foi adicionada"): 2.0.3
  'helena',
  // a implantação (2.3): a negociação que abriu o card na Implantação (e o cliente criado); o card que ligou no cadastro
  'implantacao', 'cadastro',
  // o anexo de um campo do card ou de uma caixinha (2.3)
  'anexo',
  // o /nia no card (2.4.2): a pessoa aplicou o que a NIA propôs (a frase é o resumo do que foi gravado)
  'nia',
  // o card de faturamento (2.4.11): o card da implantação que o abriu; o de faturamento, de onde veio
  'faturamento',
  // o portal do cliente (2.5): a mensagem do cliente, a resposta da equipe e a mensagem apagada (o texto fica no cartão do portal)
  'portal',
] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];
export type EventoChamado = {
  id: string;
  tipo: TipoEvento;
  em: string;
  /** quem fez (nulo = o próprio Gestor, ou uma integração: `porNome`) */
  por: PessoaCurta | null;
  porNome: string | null;
  dados: Record<string, any>;
  /** a frase pronta ("escalonou de N1 para N2: o cliente precisa de rota") */
  texto: string;
};

export type AnexoChamado = { id: string; nome: string; tipo: string; tamanho: number; imagem: boolean; url: string };
/**
 * O anexo de um campo do card (2.3, o Luan: "em todas as opções eu quero poder anexar imagens ou docs que vão ter pré
 * visualização"): do campo todo (`opcaoId` nulo) ou de uma caixinha. Sai do card quem anexou ou quem cuida dos chamados.
 */
export type AnexoDoCampo = AnexoChamado & { campoId: string; opcaoId: string | null; por: PessoaCurta | null; em: string; podeTirar: boolean };
/**
 * A resposta do cliente pelo portal que espera a equipe (2.6.3, o Luan: "vai aparecer para mim lá no card da implantação o que ele
 * fez, e eu vou ter a opção de aprovar ou então de editar antes de aprovar"): o valor que ele mandou (nulo: pediu para limpar), os
 * arquivos, quem (a pessoa e a empresa) e quando.
 */
export type RespostaNaFicha = {
  id: string; campoId: string; valor: ValorDoCampo | null; arquivos: AnexoChamado[]; por: string; em: string;
  /** mandou um valor (o `valor` nulo, então, pede para limpar o campo); falso: só mandou arquivo */
  mandouValor: boolean;
};
/** Aprovar a resposta (2.6.3): sem `valor`, o que veio; com ele, o editado (`null` limpa o campo). */
/**
 * Aprovar e descartar levam o `em` da resposta como a equipe viu (a hora dela na ficha): se o cliente mandou de novo depois, a decisão
 * é recusada — a equipe decide o que viu, nunca o que não viu. Sem o `em` (uma integração), decide a que estiver esperando.
 */
export const AprovarRespostaSchema = z.object({ valor: z.unknown().optional(), em: z.string().max(40).optional() });
export type AprovarRespostaEntrada = z.input<typeof AprovarRespostaSchema>;
export const DescartarRespostaSchema = z.object({ em: z.string().max(40).optional() });
export type DescartarRespostaEntrada = z.input<typeof DescartarRespostaSchema>;
export const RESPOSTA_MUDOU = 'O cliente mudou esta resposta depois que você abriu o card. Confira a nova antes de decidir.';
/** Até quantos anexos cabem em cada campo (ou em cada caixinha). */
export const MAX_ANEXOS_DO_CAMPO = 20;
/**
 * O tamanho de cada anexo de um campo do card (2.4.7, o Luan, com o contrato assinado de 15 MB: "Aumente esse limite n ta
 * cabendo minhas propostas"): 30 MB, contra os 10 MB da anotação. Cada arquivo vai sozinho para o servidor, então o pedido
 * fica em uns 40 MB (o base64 cresce um terço). A NIA continua lendo só até 10 MB por arquivo.
 */
export const MAX_MB_ANEXO_DO_CAMPO = 30;
export const MAX_BYTES_ANEXO_DO_CAMPO = MAX_MB_ANEXO_DO_CAMPO * 1024 * 1024;
export type AnotacaoChamado = {
  id: string; texto: string; por: PessoaCurta | null; porNome: string | null; em: string; anexos: AnexoChamado[]; podeApagar: boolean;
  /** quem a anotação citou com @ (e recebeu o aviso) */
  citados: PessoaCurta[];
};
export type TempoGasto = { id: string; minutos: number; nota: string | null; dia: string; por: PessoaCurta | null; em: string; podeApagar: boolean };
export type CasoOperadora = {
  id: string; operadora: { id: string | null; nome: string }; protocolo: string; abertoEm: string; prometidoPara: string | null;
  cobrarACadaHoras: number | null; proximaCobrancaEm: string | null; situacao: 'aberto' | 'fechado'; fechadoEm: string | null;
  andamentos: Array<{ em: string; por: string | null; texto: string; acao: 'abriu' | 'cobrou' | 'fechou' }>;
};
export type PassoTrajetoria = { etapa: string; nivel: Nivel | null; desde: string; ate: string | null; minutos: number; motivo: string | null; por: string | null; sentido: 'sobe' | 'desce' | null };
export type LigacaoMostradaChamado = { id: string; tipo: TipoLigacaoChamado; texto: string; chamado: CartaoChamado };
export type ReferenciaMostrada = { codigo: string; existe: boolean; titulo: string | null; situacao: string | null; /** id do chamado do Gestor */ id: string | null; /** card antigo do LineChat */ url: string | null };

/**
 * Uma mensagem do portal do cliente (2.5): a conversa entre a pessoa do cliente e a equipe num chamado ou num card da
 * implantação. Mora à parte das anotações (que o cliente nunca lê). `podeApagar` só vem para a equipe (quem escreveu ou quem
 * cuida dos chamados).
 */
export type ComentarioDoPortal = { id: string; texto: string; de: 'cliente' | 'equipe'; autor: string; em: string; podeApagar?: boolean };
/**
 * A conversa do portal na ficha do chamado (2.5): `visivel`, o cliente acompanha este chamado nos Meus chamados e lê o que a equipe
 * responde. `onde`: por onde ele acompanha (nulo: não acompanha mais). A implantação não tem conversa pelo portal (2.6.4: é o grupo do
 * WhatsApp): a que já houve fica na ficha, só para ler.
 */
export type PortalNaFicha = { visivel: boolean; onde: 'chamados' | 'implantacao' | null; comentarios: ComentarioDoPortal[] };

/** O chamado inteiro (a ficha). */
export type FichaChamado = CartaoChamado & {
  relato: string | null;
  descricao: string | null;
  solucao: string | null;
  causa: string | null;
  contorno: string | null;
  validacao: string | null;
  motivoPrioridade: string | null;
  prioridadeSugerida: Prioridade | null;
  sessaoId: string | null;
  /** o link da conversa no LineChat (com a sessão) */
  conversaUrl: string | null;
  /** os outros contatos (2.2), além do principal (`contato`) */
  outrosContatos: OutroContato[];
  /** as outras conversas do LineChat (2.2), além da principal (`sessaoId`): a sessão e o link */
  outrasConversas: Array<{ sessaoId: string; url: string | null }>;
  checklist: ItemChecklist[];
  /** os itens dos campos Checklist do card (2.4.8), pelo id do campo */
  listas: ListasDosCampos;
  observadores: PessoaCurta[];
  /** quem pode ser citado com @ nas anotações: as pessoas ativas que veem o painel */
  citaveis: PessoaCurta[];
  criadoPor: PessoaCurta | null;
  esperas: Espera[];
  filhosLista: CartaoChamado[];
  incidentesLista: CartaoChamado[];
  ligacoes: LigacaoMostradaChamado[];
  referencias: ReferenciaMostrada[];
  anotacoesLista: AnotacaoChamado[];
  historico: EventoChamado[];
  tempo: { total: number; itens: TempoGasto[] };
  operadora: CasoOperadora[];
  trajetoria: PassoTrajetoria[];
  /** quem marcou cada caixinha e quando (2.3), pelo id do campo e da opção */
  marcas: MarcasDosCampos;
  /** os anexos dos campos e das caixinhas (2.3), na ordem em que chegaram */
  anexosDosCampos: AnexoDoCampo[];
  /** as respostas do cliente pelo portal que esperam a equipe conferir (2.6.3), uma por campo */
  respostasDoPortal?: RespostaNaFicha[];
  /** os anexos do relato e da descrição (as imagens, 2.4.11; os arquivos, 2.4.12), na ordem em que chegaram */
  imagensDosTextos: ImagemDoTexto[];
  /**
   * De onde o card veio (2.3): no card da implantação, a negociação; no card de faturamento (2.4.11), o card da implantação
   * (`deVendas` falso). Os cards que este abriu ficam em `implantacoes` (na negociação, o da implantação; no da implantação,
   * o de faturamento).
   */
  daNegociacao: { id: string; codigo: string; titulo: string; podeAbrir: boolean; deVendas?: boolean; painel?: string } | null;
  implantacoes: ImplantacaoDaNegociacao[];
  /** etapa (id) → o que falta para entrar nela */
  faltam: Record<string, Array<Obrigatorio | 'validacao' | 'motivoPerda'>>;
  /** etapa (id) → os filhos que travam (vazio = nada trava) */
  filhosTravam: Record<string, string[]>;
  grafo: GrafoChamado;
  /**
   * O portal do cliente (2.5): se o cliente acompanha este chamado por lá e as mensagens trocadas com ele. Nulo quando o
   * cliente não vê o chamado e não há mensagem nenhuma (o cartão do portal nem aparece na ficha).
   */
  portal: PortalNaFicha | null;
  observando: boolean;
  pode: { trabalhar: boolean; cuidar: boolean };
};

export type NoGrafo = { id: string; codigo: string; titulo: string; situacao: SituacaoDoChamado; tipoChamado: TipoChamado; centro: boolean; profundidade: number };
export type ArestaGrafo = { de: string; para: string; tipo: 'filho' | 'incidente' | 'citado' | TipoLigacaoChamado };
export type GrafoChamado = { nos: NoGrafo[]; arestas: ArestaGrafo[]; cortado: boolean };

export type Agendado = {
  id: string; painelId: string; titulo: string; relato: string | null; clienteId: string | null; clienteNome: string | null;
  responsavelId: string | null; responsavelNome: string | null; assuntoId: string | null; prioridade: Prioridade | null; checklist: string[];
  regra: RegraAgendado; textoRegra: string; ativo: boolean; proximaEm: string | null; ultimaEm: string | null; ultimoCodigo: string | null;
};

export type OpcoesAtendimento = {
  paineis: Painel[];
  pessoas: Array<PessoaCurta & { ativo: boolean }>;
  assuntos: Assunto[];
  /** os campos dos painéis (os desativados também: o chamado antigo pode ter valor neles), na ordem */
  campos: CampoPersonalizado[];
  produtos: Array<{ id: string; nome: string; cor: string }>;
  operadoras: Array<{ id: string; nome: string }>;
  /**
   * as etiquetas, com a cor, de cada painel que a pessoa vê (2.0.3: cada painel tem as suas) — as do catálogo
   * do painel e as usadas nos chamados dele (para sugerir e desenhar; a de um painel que ela não vê não aparece).
   * Para um painel, `etiquetasDoPainel`.
   */
  etiquetas: EtiquetaNoPainel[];
  prazos: AjustesPrazos;
  /** o WhatsApp está pronto para mandar ao cliente? e à equipe? */
  whatsapp: {
    cliente: boolean; equipe: boolean;
    /**
     * a mensagem ao cliente, para a ficha preencher com o chamado e mostrar antes de mandar (pelo modelo
     * aprovado ou no texto livre); nula quando o cliente não está pronto
     */
    mensagemCliente: MensagemAoCliente | null;
  };
  ia: { ativa: boolean; modelo: string | null };
  /**
   * A NIA (2.1, a IA do suporte no n8n): as etiquetas do combinado com o fluxo dela, para o botão da ficha
   * (`resumoDaNia`). Nula quando o botão está desligado nos Ajustes › IA.
   */
  nia: { pedir: string; pronto: string; erro: string } | null;
  /** o endereço do LineChat (para abrir a conversa e o card antigo) */
  linechatUrl: string | null;
  /**
   * o modelo do link da conversa (Painéis › Ajustes › Integrações, "https://…/{sessao}"), para a tela achar a
   * sessão no link colado e mostrar o link antes de salvar (2.1); nulo sem modelo
   */
  linkConversa: string | null;
  pode: { trabalhar: boolean; cuidar: boolean; integrar: boolean };
};

/** Uma coluna do quadro; no painel de Vendas, `valor` é a soma (em centavos) das negociações dela (as escondidas também). */
export type ColunaQuadro = {
  etapa: EtapaPainel; chamados: CartaoChamado[]; total: number; escondidos: number; valor: number;
  /**
   * No quadro de Vendas (2.4.11, o Luan: "não só o valor dos contratos mas tbm o valor do meu lucro, vc tem que pegar o valor das
   * simulações"): a soma da sobra por mês da simulação principal de cada negociação da coluna (as sem simulação não somam) e
   * quantas têm simulação. Ausente nos outros painéis.
   */
  lucro?: { valor: number; comSimulacao: number };
};
export type QuadroAtendimento = { painelId: string; colunas: ColunaQuadro[]; foraDoHorario: boolean; agora: string };

/**
 * `anotacao` (04/12): a anotação num chamado que a pessoa observa. O evento é o do observador (os Ajustes e o WhatsApp são
 * os dele); o tipo próprio é para o sininho, que a mostra na aba Citações, junto das citações com @.
 * `portal` (2.5): o cliente abriu um chamado, escreveu ou preencheu pelo portal — também na aba Citações (é alguém falando com a equipe).
 */
export const TIPOS_AVISO = ['recebeu', 'citado', 'etapa', 'prazo_perto', 'prazo_vencido', 'sem_dono', 'critico', 'cliente_respondeu', 'pai', 'observador', 'anotacao', 'portal', 'lembrete', 'evento_novo'] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number];
/** Um aviso do sininho: de um chamado, ou (2.0.2) o lembrete de um evento do calendário. */
export type AvisoNaTela = {
  id: string; tipo: TipoAviso; texto: string;
  chamado: { id: string; codigo: string; titulo: string } | null;
  /** o evento do calendário do lembrete (o primeiro dia, para abrir o calendário nele) */
  evento: { id: string; titulo: string; inicio: string } | null;
  em: string; lido: boolean;
};
export type AvisosNaTela = { naoLidos: number; itens: AvisoNaTela[] };

/**
 * A tela inicial dos chamados (os painéis, como no Helena: o Luan escolhe o quadro ali, e não numa
 * faixa de abas que não cabe quando houver muitos painéis): os números de cada painel.
 */
export type ResumoDoPainel = {
  painelId: string;
  /** em aberto (fora do Resolvido e do Fechado) */
  abertos: number;
  /** abertos com quem está vendo */
  meus: number;
  /** abertos sem responsável */
  semDono: number;
  /** abertos com a resposta ou a solução vencida */
  vencidos: number;
  /** abertos perto de vencer (e ainda não vencidos) */
  perto: number;
  /** abertos esperando o cliente ou a operadora */
  esperando: number;
  /** no Resolvido: esperam o cliente confirmar (ou fecham sozinhos) */
  resolvidos: number;
  /** quantos em cada etapa que não fecha, na ordem do painel */
  porEtapa: Array<{ etapaId: string; total: number }>;
  /** o último movimento num chamado do painel */
  ultimaAtividadeEm: string | null;
  /** no painel de Vendas: o que está em negociação e o que foi ganho no mês (com a meta) */
  vendas: {
    emAndamento: number; emAndamentoQtd: number;
    ganhoNoMes: number; ganhosNoMes: number; perdidosNoMes: number;
    metaMensal: number | null;
  } | null;
};

export type MeuDia = {
  meus: CartaoChamado[];
  vencendo: CartaoChamado[];
  semDono: CartaoChamado[];
  esperandoCliente: CartaoChamado[];
  observando: CartaoChamado[];
  agendadosHoje: Array<{ id: string; titulo: string; hora: string; painelId: string }>;
  fechadosHoje: number;
  abertosHoje: number;
};

export type AvisosChamadosTela = Omit<AvisosChamadosGravar, 'chave'> & {
  temChavePropria: boolean;
  temChaveLineChat: boolean;
  /**
   * as pessoas ativas e o WhatsApp de cada uma (vazio = sem número), só para ler: o número se muda em
   * Administração › Usuários (2.0.1). `ativo` falso = pausada (tem o número, mas não recebe)
   */
  pessoas: Array<{ userId: string; nome: string; numero: string; ativo: boolean }>;
  ultimoTesteEm: string | null; ultimoTesteOk: boolean | null; ultimoTesteMsg: string | null;
};
export const AVISOS_CHAMADOS_PADRAO: Omit<AvisosChamadosTela, 'pessoas' | 'temChavePropria' | 'temChaveLineChat'> = {
  ativo: false, url: 'https://api.inglinechat.com.br/chat/v1/message/send', usarChaveDoLineChat: true,
  // o número oficial do suporte, o mesmo do "não ajudou" do portal
  numeroCliente: '557130348350', numeroEquipe: '',
  envioCliente: 'modelo',
  modeloCliente: 'Olá, {contato}! Sobre o seu chamado {codigo} ({titulo}):\n\n{texto}\n\nEquipe de suporte Ingline',
  template: null, equipeLineChat: '', atribuirAQuemManda: false, eventos: EVENTOS_AVISO_PADRAO, modelos: {},
  ultimoTesteEm: null, ultimoTesteOk: null, ultimoTesteMsg: null,
};

export type WebhookTela = { id: string; nome: string; url: string; eventos: EventoWebhook[]; ativo: boolean; ultimoEm: string | null; ultimoOk: boolean | null; ultimaMsg: string | null; temSegredo: boolean };
export type ChaveApiTela = { id: string; nome: string; inicio: string; criadaEm: string; criadaPor: string | null; usadaEm: string | null; revogadaEm: string | null };
export type IntegracoesTela = {
  webhooks: WebhookTela[]; chaves: ChaveApiTela[];
  /** os sites que podem abrir o Gestor dentro deles */
  sites: string[];
  /** o modelo do link da conversa no LineChat, com {sessao} */
  linkConversa: string;
  /** o endereço do Gestor (para montar os exemplos de como ligar o robô e o n8n) */
  endereco: string;
};

export type SugestaoIa = {
  titulo: string | null; relato: string | null; descricao: string | null;
  assuntoId: string | null; tipo: string | null; gravidade: Gravidade | null; alcance: Alcance | null;
  produtos: string[]; etiquetas: string[]; resumo: string | null;
  /** de onde a IA leu: a conversa do LineChat, ou só o que está no chamado */
  fonte: 'conversa' | 'chamado';
  modelo: string; provedor: string; custo: number | null;
};

/** O cadastro do cliente na ficha e no abrir: os produtos, as operadoras, o que ele tem (o resumo do cartão da empresa) e os chamados recentes. */
export type CadastroDoCliente = {
  produtos: Array<{ id: string; nome: string; cor: string }>;
  operadoras: Array<{ id: string; nome: string }>;
  circuitos: Array<{ id: string; nome: string; operadora: string | null }>;
  dids: Array<{ id: string; numero: string; circuito: string | null }>;
  aparelhos: Array<{ id: string; nome: string }>;
  unidades: Array<{ id: string; nome: string }>;
  /** os chamados dos últimos 7 dias deste cliente (para reabrir em vez de abrir outro) */
  recentes: CartaoChamado[];
  /** os contatos dele (os ativos, pelo nome): o Abrir chamado puxa daqui */
  contatos: ContatoDoCliente[];
};

// =====================================================================
//  AS FRASES DO HISTÓRICO
// =====================================================================

const nomeNivel = (n: unknown) => (n ? ` (${rotuloDoNivel(n as number)})` : '');
/** Uma frase por evento, a mesma no servidor e na prévia. */
export function textoDoEvento(tipo: TipoEvento, d: Record<string, any>): string {
  switch (tipo) {
    // a negociação (o painel de Vendas) é criada; o chamado é aberto
    case 'criado': return `${d.venda ? 'criou a negociação' : 'abriu o chamado'}${d.origem && d.origem !== 'manual' ? ` (${NOME_ORIGEM[d.origem as Origem] ?? d.origem}${d.noHelena ? `, era ${d.noHelena}` : ''})` : ''}${d.etapa ? ` em ${d.etapa}` : ''}`;
    case 'etapa': {
      // a negociação que acabou: "marcou como ganho (R$ 12.000,00/mês), estava em Negociação" (o valor é a mensalidade)
      if (d.resultado === 'ganho') return `marcou como ganho${typeof d.valor === 'number' ? ` (${reais(d.valor)}/mês)` : ''}, estava em ${d.de?.nome ?? '?'}${d.concluidoEm ? ` — fechou em ${diaComAno(d.concluidoEm)}` : ''}`;
      if (d.resultado === 'perdido') return `marcou como perdido${d.motivoPerda ? `: ${d.motivoPerda}` : ''} (estava em ${d.de?.nome ?? '?'})${d.concluidoEm ? ` — em ${diaComAno(d.concluidoEm)}` : ''}`;
      const verbo = d.sentido === 'sobe' ? 'escalonou' : d.sentido === 'desce' ? 'voltou de nível' : 'moveu';
      return `${verbo} de ${d.de?.nome ?? '?'}${nomeNivel(d.de?.nivel)} para ${d.para?.nome ?? '?'}${nomeNivel(d.para?.nivel)}${d.motivo ? `: ${d.motivo}` : ''}`;
    }
    case 'responsavel': return d.para ? (d.de ? `passou de ${d.de.nome} para ${d.para.nome}` : `ficou com ${d.para.nome}`) : `tirou o responsável${d.de ? ` (${d.de.nome})` : ''}`;
    // texto longo (relato, descrição, solução): o histórico diz só que mudou (o texto está no chamado)
    case 'campo': {
      if (d.longo) return `editou ${d.campo}`;
      // a caixinha única (2.4.11): o nome do campo é a atividade
      if (d.unica) return (d.marcou as string[] | undefined)?.length ? `marcou ${d.campo} como feito` : `desmarcou ${d.campo} (não está mais feito)`;
      // as caixinhas (2.3): o que foi marcado e desmarcado, e não a lista inteira de antes e de depois
      if (d.marcou || d.desmarcou) {
        const m = (d.marcou as string[] | undefined) ?? [];
        const x = (d.desmarcou as string[] | undefined) ?? [];
        return [m.length ? `marcou em ${d.campo}: ${m.join(', ')}` : '', x.length ? `${m.length ? 'e desmarcou' : `desmarcou em ${d.campo}:`} ${x.join(', ')}` : ''].filter(Boolean).join(' ');
      }
      return `mudou ${d.campo}${d.de ? ` de "${d.de}"` : ''} para ${d.para ? `"${d.para}"` : '(vazio)'}`;
    }
    case 'prioridade': return `mudou a prioridade${d.de ? ` de ${NOME_PRIORIDADE[d.de as Prioridade] ?? d.de}` : ''} para ${d.para ? NOME_PRIORIDADE[d.para as Prioridade] ?? d.para : '(vazio)'}${d.sugerida && d.para !== d.sugerida ? ` (a sugerida era ${NOME_PRIORIDADE[d.sugerida as Prioridade]})` : ''}${d.motivo ? `: ${d.motivo}` : ''}`;
    case 'espera': return d.tipo ? `marcou: ${NOME_ESPERA[d.tipo as TipoEspera]}${d.motivo ? ` (${d.motivo})` : ''}` : `tirou a marca de espera${d.antes ? ` (${NOME_ESPERA[d.antes as TipoEspera]})` : ''}${d.minutos ? `, depois de ${d.duracao ?? ''}` : ''}`;
    case 'ligacao': return `${d.acao === 'desligou' ? 'desligou' : 'ligou'} ${d.texto ?? NOME_LIGACAO[d.tipo as TipoLigacaoChamado]?.de ?? d.tipo} ${d.com}`;
    case 'pai': return d.acao === 'tirou' ? `deixou de ser filho de ${d.pai}` : `virou filho de ${d.pai}`;
    case 'filho': return d.acao === 'tirou' ? `${d.filho} deixou de ser filho deste` : `ganhou o filho ${d.filho}${d.painel ? ` (${d.painel})` : ''}`;
    case 'problema': return d.acao === 'tirou' ? `deixou de ser incidente do problema ${d.problema}` : `virou incidente do problema ${d.problema}`;
    case 'incidente': return d.acao === 'tirou' ? `${d.incidente} deixou de ser incidente deste problema` : `juntou o incidente ${d.incidente}`;
    case 'checklist': {
      // o checklist do card (2.4.8) diz o campo ("incluiu em Ramais no telefone: 201, 202"); o do chamado, "no checklist"
      const em = d.campo ? `em ${d.campo}` : 'no checklist';
      const itens = Array.isArray(d.itens) ? (d.itens as string[]).join(', ') : d.item;
      if (d.acao === 'incluiu') return `incluiu ${em}: ${itens}`;
      if (d.acao === 'tirou') return `tirou ${d.campo ? `de ${d.campo}` : 'do checklist'}: ${d.item}`;
      if (d.acao === 'editou') return `corrigiu ${em}: "${d.de}" para "${d.item}"`;
      if (d.acao === 'voltou') return `trouxe de volta ${em}: ${d.item}`;
      return `${d.feito ? 'marcou' : 'desmarcou'} ${em}: ${d.item}`;
    }
    case 'tempo': return `registrou ${d.duracao ?? `${d.minutos} min`} de trabalho${d.nota ? `: ${d.nota}` : ''}`;
    case 'operadora': return d.acao === 'abriu' ? `abriu chamado na ${d.operadora} (protocolo ${d.protocolo})` : d.acao === 'fechou' ? `a ${d.operadora} fechou o protocolo ${d.protocolo}${d.texto ? `: ${d.texto}` : ''}` : `cobrou a ${d.operadora} (protocolo ${d.protocolo})${d.texto ? `: ${d.texto}` : ''}`;
    case 'aviso_cliente': return d.ok ? `avisou o cliente pelo WhatsApp${d.modelo ? ' (com o modelo aprovado)' : ''}` : `tentou avisar o cliente pelo WhatsApp, mas não foi: ${d.erro ?? 'erro'}`;
    case 'aviso_equipe': return d.ok ? `o Gestor avisou ${d.para} pelo WhatsApp` : `o aviso para ${d.para} pelo WhatsApp não foi: ${d.erro ?? 'erro'}`;
    case 'reaberto': return `reabriu ${d.venda ? 'a negociação' : 'o chamado'}${d.motivo ? `: ${d.motivo}` : ''}`;
    case 'painel': return `passou do painel ${d.de} para ${d.para}`;
    case 'ia': return `preencheu com a IA: ${(d.campos as string[] | undefined)?.join(', ') || 'nada mudou'}`;
    // o /nia (2.4.2): "aplicou a NIA (Corrigir o português): mudou Relato do cliente e Causa" — a frase é o resumo
    case 'nia': {
      const resumo = typeof d.resumo === 'string' && d.resumo.trim() ? d.resumo.trim() : `NIA: ${emLista((d.campos as string[] | undefined) ?? []) || 'nada mudou'}`;
      return `aplicou a ${/^NIA\b/.test(resumo) ? resumo : `NIA: ${resumo}`}`;
    }
    case 'resposta_pronta': return `usou a resposta pronta "${d.nome}"`;
    case 'cliente_respondeu': return d.reabriu ? `o cliente respondeu e o chamado reabriu: "${d.texto}"` : `o cliente respondeu: "${d.texto}"`;
    case 'prazo': return d.texto ?? 'alerta de prazo';
    case 'fechou_sozinho': return `fechou sozinho: ${d.dias} ${d.dias === 1 ? 'dia útil' : 'dias úteis'} no ${d.etapa ?? 'Resolvido'} sem resposta do cliente`;
    case 'observador': return d.acao === 'saiu' ? `deixou de observar` : `passou a observar`;
    case 'lixeira': return d.acao === 'restaurou' ? 'restaurou da lixeira' : 'mandou para a lixeira';
    // o portal do cliente (2.5): a mensagem em si fica no cartão do portal, e não no histórico
    case 'portal': {
      // 2.6.3: a resposta do cliente que espera a equipe conferir
      if (d.acao === 'mandou') return `mandou pelo portal para conferir: ${Array.isArray(d.campos) ? (d.campos as string[]).join(', ') : d.campo}`;
      if (d.acao === 'aprovou') return `aprovou a resposta do portal em ${d.campo}${d.editada ? ' (editada antes de aprovar)' : ''}`;
      if (d.acao === 'descartou') return `descartou a resposta do portal em ${d.campo}`;
      return d.acao === 'apagou' ? 'apagou uma mensagem do portal' : d.de === 'equipe' ? 'respondeu ao cliente pelo portal' : 'escreveu pelo portal do cliente';
    }
    // a linha do Helena como estava escrita lá ("A etiqueta P/R Ingline foi adicionada")
    case 'helena': return `no Helena: ${d.texto ?? ''}`;
    case 'implantacao': {
      // na negociação: "abriu a implantação IMP-3 (criou o cliente Clínica Aurora; LinePBX e LineChat no cadastro)"
      if (d.acao === 'abriu') {
        const extras = [d.clienteNovo ? `criou o cliente ${d.cliente}` : d.cliente ? `o cliente ${d.cliente}` : '', (d.produtos as string[] | undefined)?.length ? `${emLista(d.produtos as string[])} no cadastro` : ''].filter(Boolean);
        return `abriu a implantação ${d.codigo}${d.painel ? ` no painel ${d.painel}` : ''}${extras.length ? ` (${extras.join('; ')})` : ''}`;
      }
      // no card, no fim: "a negociação COM-12 foi para Implantado"
      if (d.acao === 'negociacao') return `a negociação ${d.codigo} foi para ${d.etapa ?? '?'}`;
      // no card: "veio da negociação CIG-12"
      return `veio da negociação ${d.codigo}${d.titulo ? ` (${d.titulo})` : ''}`;
    }
    // o card de faturamento (2.4.11): no card da implantação, "abriu o card de faturamento GLA-67 no painel Grupo Line - ADM";
    // no de faturamento, "veio da implantação IMP-6 (Implantação — Clínica SOS)"
    case 'faturamento': {
      if (d.acao === 'abriu') return `abriu o card de faturamento ${d.codigo}${d.painel ? ` no painel ${d.painel}` : ''}`;
      return `veio da implantação ${d.codigo}${d.titulo ? ` (${d.titulo})` : ''}`;
    }
    // "anexou print.png em Configuração do ambiente (LinePBX) › Configuração dos ramais"
    case 'anexo': {
      const arquivos = emLista((d.arquivos as string[] | undefined) ?? []) || 'um arquivo';
      const onde = `${d.campo ?? 'um campo'}${d.opcao ? ` › ${d.opcao}` : ''}`;
      return d.acao === 'tirou' ? `tirou ${arquivos} de ${onde}` : `anexou ${arquivos} em ${onde}`;
    }
    case 'cadastro': {
      const p = (d.produtos as string[] | undefined) ?? [];
      const m = (d.modulos as string[] | undefined) ?? [];
      if (!p.length && !m.length) return `chegou em ${d.etapa ?? 'Implantado'}: o cadastro de ${d.cliente ?? 'cliente'} já estava em dia`;
      return `ligou no cadastro de ${d.cliente ?? 'cliente'}${p.length ? ` ${p.length === 1 ? 'o produto' : 'os produtos'} ${emLista(p)}` : ''}${m.length ? `${p.length ? ' e' : ''} ${m.length === 1 ? 'o módulo' : 'os módulos'} ${emLista(m)}` : ''}${d.dia ? `, desde ${diaComAno(d.dia)}` : ''}`;
    }
    default: return String(tipo);
  }
}

// criados uma vez só (2.1.2): o quadro do Comercial escreve um valor por cartão e por coluna a cada desenho
const REAIS_COM_CENTAVOS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const REAIS_SEM_CENTAVOS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 2 });
/**
 * "R$ 12.500" (os centavos só quando há: "R$ 12.500,50") — o valor no cartão, na coluna e nos números. Desde o 2.1.2,
 * é o único jeito de escrever reais nas telas do Comercial: o valor nunca é arredondado (o Luan, 26/10: "to vendo que
 * ele arredonda os valores, n quero isso"; o "R$ 12 mil" e o "R$ 2.740" do reaisCurto saíram).
 */
export function reaisInteiros(centavos: number): string {
  return (centavos % 100 ? REAIS_COM_CENTAVOS : REAIS_SEM_CENTAVOS).format(centavos / 100);
}
/**
 * O valor escrito pela pessoa ("12.000", "12000,50", "R$ 1.234,56", "1,5 mil") em centavos; nulo se não
 * for um valor. Ponto como milhar, vírgula como decimal (o jeito do Brasil).
 */
export function lerReais(texto: string): number | null {
  let t = texto.trim().toLowerCase().replace(/r\$\s*/g, '').replace(/\s+/g, '');
  if (!t) return null;
  let mult = 1;
  if (t.endsWith('mil')) { mult = 1000; t = t.slice(0, -3); } else if (/(mi|milhão|milhões|milhao|milhoes)$/.test(t)) { mult = 1_000_000; t = t.replace(/(mi|milhão|milhões|milhao|milhoes)$/, ''); }
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(/\./g, '').replace(',', '.')) * mult;
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
/** O dia (AAAA-MM-DD) como a pessoa lê: 31/10/2026. */
export const diaComAno = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

// =====================================================================
//  A TRAJETÓRIA (quem passou, quando, por quê, quanto tempo em cada nível)
// =====================================================================

/**
 * A trajetória do chamado pelas etapas, a partir dos eventos de mudança de etapa (o pedido do
 * Miguel: a trajetória inteira, e não só quem está com o chamado agora).
 */
export function trajetoria(
  criadoEm: string,
  etapaInicial: { nome: string; nivel: Nivel | null },
  movimentos: Array<{ em: string; para: { nome: string; nivel: Nivel | null }; motivo: string | null; por: string | null; sentido: 'sobe' | 'desce' | null }>,
  agora: Date = new Date(),
): PassoTrajetoria[] {
  const passos: PassoTrajetoria[] = [{ etapa: etapaInicial.nome, nivel: etapaInicial.nivel, desde: criadoEm, ate: null, minutos: 0, motivo: null, por: null, sentido: null }];
  for (const m of [...movimentos].sort((a, b) => a.em.localeCompare(b.em))) {
    passos[passos.length - 1]!.ate = m.em;
    passos.push({ etapa: m.para.nome, nivel: m.para.nivel, desde: m.em, ate: null, minutos: 0, motivo: m.motivo, por: m.por, sentido: m.sentido });
  }
  for (const p of passos) p.minutos = Math.max(0, Math.round(((p.ate ? Date.parse(p.ate) : agora.getTime()) - Date.parse(p.desde)) / 60_000));
  return passos;
}

// =====================================================================
//  AS LIGAÇÕES NUM DESENHO
// =====================================================================

export type NoParaGrafo = { id: string; codigo: string; titulo: string; situacao: SituacaoDoChamado; tipoChamado: TipoChamado; paiId: string | null; problemaId: string | null };

/**
 * As ligações do chamado num desenho (o pedido do Luciu e do Carlos): o pai e os filhos, o problema e
 * os incidentes, as ligações feitas à mão e as citações no texto — até 2 passos do chamado, no máximo
 * 40 chamados (o resto fica de fora, e o desenho diz que cortou).
 */
export function grafoDeLigacoes(
  centroId: string,
  chamados: Map<string, NoParaGrafo>,
  ligacoes: Array<{ de: string; para: string; tipo: TipoLigacaoChamado }>,
  citacoes: Array<{ de: string; para: string }>,
  profundidade = 2,
  maximo = 40,
): GrafoChamado {
  const arestas: ArestaGrafo[] = [];
  for (const c of chamados.values()) {
    if (c.paiId && chamados.has(c.paiId)) arestas.push({ de: c.paiId, para: c.id, tipo: 'filho' });
    if (c.problemaId && chamados.has(c.problemaId)) arestas.push({ de: c.problemaId, para: c.id, tipo: 'incidente' });
  }
  for (const l of ligacoes) if (chamados.has(l.de) && chamados.has(l.para)) arestas.push({ de: l.de, para: l.para, tipo: l.tipo });
  const ja = new Set(arestas.map((a) => `${a.de}|${a.para}`));
  for (const c of citacoes) {
    if (c.de === c.para || !chamados.has(c.de) || !chamados.has(c.para)) continue;
    if (ja.has(`${c.de}|${c.para}`) || ja.has(`${c.para}|${c.de}`)) continue;
    ja.add(`${c.de}|${c.para}`);
    arestas.push({ de: c.de, para: c.para, tipo: 'citado' });
  }
  const vizinhos = new Map<string, string[]>();
  for (const a of arestas) {
    vizinhos.set(a.de, [...(vizinhos.get(a.de) ?? []), a.para]);
    vizinhos.set(a.para, [...(vizinhos.get(a.para) ?? []), a.de]);
  }
  const dist = new Map<string, number>([[centroId, 0]]);
  const fila = [centroId];
  let cortado = false;
  while (fila.length) {
    const atual = fila.shift()!;
    const d = dist.get(atual)!;
    if (d >= profundidade) continue;
    for (const v of vizinhos.get(atual) ?? []) {
      if (dist.has(v)) continue;
      if (dist.size >= maximo) { cortado = true; continue; }
      dist.set(v, d + 1);
      fila.push(v);
    }
  }
  const nos: NoGrafo[] = [...dist.entries()].map(([id, p]) => {
    const c = chamados.get(id)!;
    return { id, codigo: c.codigo, titulo: c.titulo, situacao: c.situacao, tipoChamado: c.tipoChamado, centro: id === centroId, profundidade: p };
  }).filter((n) => !!n.codigo);
  return { nos, arestas: arestas.filter((a) => dist.has(a.de) && dist.has(a.para)), cortado };
}

/**
 * O desenho em círculos: o chamado no meio, os vizinhos em volta, os vizinhos dos vizinhos mais longe.
 * Devolve a posição de cada um (de 0 a 1), para a tela desenhar no tamanho que tiver.
 */
export function posicoesDoGrafo(g: GrafoChamado): Record<string, { x: number; y: number }> {
  const pos: Record<string, { x: number; y: number }> = {};
  const porNivel = new Map<number, NoGrafo[]>();
  for (const n of g.nos) porNivel.set(n.profundidade, [...(porNivel.get(n.profundidade) ?? []), n]);
  for (const [p, lista] of porNivel) {
    if (p === 0) { for (const n of lista) pos[n.id] = { x: 0.5, y: 0.5 }; continue; }
    const raio = p === 1 ? 0.3 : 0.45;
    // o segundo anel gira meio passo, para os nomes não ficarem em fila com os do primeiro
    const giro = p === 1 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / Math.max(lista.length, 1);
    lista.forEach((n, i) => {
      const ang = giro + (2 * Math.PI * i) / lista.length;
      pos[n.id] = { x: 0.5 + raio * Math.cos(ang), y: 0.5 + raio * 0.82 * Math.sin(ang) };
    });
  }
  return pos;
}

// =====================================================================
//  ASSUNTOS EM ÁRVORE
// =====================================================================

/** "Operadora VC1 › DID Entrada › Inoperância" — o caminho inteiro, para escolher sem errar. */
export function caminhoDoAssunto(id: string | null | undefined, assuntos: Pick<Assunto, 'id' | 'paiId' | 'nome'>[]): string {
  if (!id) return '';
  const porId = new Map(assuntos.map((a) => [a.id, a]));
  const partes: string[] = [];
  let atual = porId.get(id);
  for (let n = 0; atual && n < 5; n++) { partes.unshift(atual.nome); atual = atual.paiId ? porId.get(atual.paiId) : undefined; }
  return partes.join(' › ');
}

/**
 * O prazo de solução que vale para o assunto (2.4.8): o dele, ou o do mais próximo acima — o subtópico
 * sem prazo próprio herda o do assunto de cima. Nulo: ninguém no caminho tem prazo cadastrado.
 */
type AssuntoComPrazo = { id: string; paiId: string | null; nome: string; prazoSolucao?: number | null };
export function prazoDoAssunto(
  id: string | null | undefined,
  assuntos: ReadonlyArray<AssuntoComPrazo> | ReadonlyMap<string, AssuntoComPrazo>,
): { minutos: number; deId: string; deNome: string } | null {
  if (!id) return null;
  const porId: ReadonlyMap<string, AssuntoComPrazo> = assuntos instanceof Map ? assuntos : new Map((assuntos as ReadonlyArray<AssuntoComPrazo>).map((a) => [a.id, a]));
  let atual = porId.get(id);
  for (let n = 0; atual && n < 5; n++) {
    if (atual.prazoSolucao) return { minutos: atual.prazoSolucao, deId: atual.id, deNome: atual.nome };
    atual = atual.paiId ? porId.get(atual.paiId) : undefined;
  }
  return null;
}

/** "Ramal › Configuração", "ramal > configuracao", "Ramal - Configuração": o mesmo caminho. */
const SEPARADOR_DO_CAMINHO = /\s*[>›»]\s*|\s+-\s+/;
/** Uma parte do caminho como se compara: sem acento, maiúscula, pontuação nem emoji ("☎️ LinePBX:" = "linepbx"). */
const parteComparavel = (s: string) => paraBusca(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const caminhoComparavel = (s: string) => s.split(SEPARADOR_DO_CAMINHO).map(parteComparavel).filter(Boolean).join(' › ');

/**
 * O assunto do painel pelo caminho inteiro, só pelo nome ou por um nome do de-para (sem ligar para
 * acento, maiúscula e enfeite). O nome que aparece em dois lugares da árvore pede o caminho; o que não
 * existe (ou foi desativado) volta como erro — gravar outro assunto no lugar seria pior que avisar. O
 * n8n e o robô do LineChat procuram por aqui; o de-para entrou no 2.0.1, para a resposta do menu do
 * robô ("Suporte Técnico") virar o assunto pelo nome que a equipe põe no de-para.
 */
export function procurarAssunto(
  assuntos: Assunto[], painel: Pick<Painel, 'id' | 'nome'>, texto: string,
): { ok: true; assunto: Assunto } | { ok: false; erro: string } {
  const pedido = texto.trim();
  const alvo = caminhoComparavel(pedido);
  const doPainel = assuntos.filter((a) => a.painelId === painel.id);
  const porCaminho = (a: Assunto) => caminhoComparavel(caminhoDoAssunto(a.id, assuntos)) === alvo;
  const porNome = (a: Assunto) => caminhoComparavel(a.nome) === alvo;
  const peloDePara = (a: Assunto) => a.dePara.some((d) => caminhoComparavel(d) === alvo);
  const caminhos = (l: Assunto[]) => l.map((a) => caminhoDoAssunto(a.id, assuntos)).join(' ou ');
  if (alvo) {
    const ativos = doPainel.filter((a) => a.ativo);
    const peloCaminho = ativos.filter(porCaminho);
    if (peloCaminho.length === 1) return { ok: true, assunto: peloCaminho[0]! };
    const peloNome = ativos.filter(porNome);
    if (peloNome.length === 1) return { ok: true, assunto: peloNome[0]! };
    if (peloNome.length > 1) return { ok: false, erro: `Há mais de um assunto "${pedido}" no painel ${painel.nome}: mande o caminho inteiro (${caminhos(peloNome)}).` };
    const doDePara = ativos.filter(peloDePara);
    if (doDePara.length === 1) return { ok: true, assunto: doDePara[0]! };
    if (doDePara.length > 1) return { ok: false, erro: `"${pedido}" está no de-para de mais de um assunto do painel ${painel.nome} (${caminhos(doDePara)}): deixe em um só.` };
    if (doPainel.some((a) => !a.ativo && (porCaminho(a) || porNome(a) || peloDePara(a)))) return { ok: false, erro: `O assunto "${pedido}" foi desativado no painel ${painel.nome}.` };
  }
  return { ok: false, erro: `Não achei o assunto "${pedido}" no painel ${painel.nome}.` };
}
/** O assunto e todos os de baixo (filtrar por "Ramal" acha "Ramal › Configuração"). */
export function assuntoEDescendentes(id: string, assuntos: Pick<Assunto, 'id' | 'paiId'>[]): Set<string> {
  const ids = new Set([id]);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const a of assuntos) if (a.paiId && ids.has(a.paiId) && !ids.has(a.id)) { ids.add(a.id); mudou = true; }
  }
  return ids;
}
/** A profundidade de um assunto (1 = raiz). A árvore vai até 3 níveis. */
export function nivelDoAssunto(id: string | null, assuntos: Pick<Assunto, 'id' | 'paiId'>[]): number {
  const porId = new Map(assuntos.map((a) => [a.id, a]));
  let n = 0;
  for (let atual = id ? porId.get(id) : undefined; atual && n < 10; n++) atual = atual.paiId ? porId.get(atual.paiId) : undefined;
  return n;
}
export const MAX_NIVEL_ASSUNTO = 3;

/** Os assuntos em ordem de árvore (pai, filhos, netos), para as listas e a tela de Ajustes. */
export function emOrdemDeArvore<T extends Pick<Assunto, 'id' | 'paiId' | 'ordem' | 'nome'>>(assuntos: T[]): Array<T & { profundidade: number }> {
  const filhos = new Map<string | null, T[]>();
  for (const a of assuntos) filhos.set(a.paiId, [...(filhos.get(a.paiId) ?? []), a]);
  for (const l of filhos.values()) l.sort((x, y) => x.ordem - y.ordem || x.nome.localeCompare(y.nome, 'pt-BR'));
  const out: Array<T & { profundidade: number }> = [];
  const visitar = (pai: string | null, p: number) => {
    for (const a of filhos.get(pai) ?? []) { out.push({ ...a, profundidade: p }); if (p < 6) visitar(a.id, p + 1); }
  };
  visitar(null, 1);
  // um pai que não existe mais (não deveria acontecer): os órfãos aparecem no fim, como raiz
  const vistos = new Set(out.map((a) => a.id));
  for (const a of assuntos) if (!vistos.has(a.id)) out.push({ ...a, profundidade: 1 });
  return out;
}

/**
 * A lista colada (para montar a árvore de uma vez, quando a lista nova fechar): uma linha por assunto,
 * com o nível pelo caminho — "Ramal - Configuração - Identidade", como a lista da equipe já é escrita,
 * ou "Ramal > Configuração" — ou pela indentação (2 espaços ou um tab). A descrição vai depois de
 * " — " ou " | ". Caminho com mais de 3 partes junta as últimas no 3º nível ("Configuração - Ativação"),
 * para nada se perder. Devolve os assuntos na ordem, cada um com o caminho do pai.
 */
export function lerListaDeAssuntos(texto: string): Array<{ caminho: string[]; nome: string; descricao: string | null }> {
  const out: Array<{ caminho: string[]; nome: string; descricao: string | null }> = [];
  const ja = (cam: string[], nome: string) => out.some((o) => paraBusca(o.nome) === paraBusca(nome) && paraBusca(o.caminho.join('›')) === paraBusca(cam.join('›')));
  const pilha: string[] = [];
  for (const bruta of texto.replace(/\r\n?/g, '\n').split('\n')) {
    if (!bruta.trim()) continue;
    const recuo = bruta.match(/^[\t ]*/)![0].replace(/\t/g, '  ').length;
    let linha = bruta.trim().replace(/^[*•]\s+/, '').replace(/^-\s+/, '');
    let descricao: string | null = null;
    const corte = linha.search(/\s[—–|]\s/);
    if (corte > 0) { descricao = linha.slice(corte + 3).trim() || null; linha = linha.slice(0, corte).trim(); }
    const partes = linha.split(/\s*[>›]\s*|\s+-\s+/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!partes.length) continue;
    if (partes.length > 1) {
      const cam = partes.length > MAX_NIVEL_ASSUNTO ? [...partes.slice(0, MAX_NIVEL_ASSUNTO - 1), partes.slice(MAX_NIVEL_ASSUNTO - 1).join(' - ')] : partes;
      // garante os pais do caminho (sem repetir)
      for (let i = 0; i < cam.length - 1; i++) if (!ja(cam.slice(0, i), cam[i]!)) out.push({ caminho: cam.slice(0, i), nome: cam[i]!, descricao: null });
      if (!ja(cam.slice(0, -1), cam[cam.length - 1]!)) out.push({ caminho: cam.slice(0, -1), nome: cam[cam.length - 1]!, descricao });
      pilha.length = 0; pilha.push(...cam);
      continue;
    }
    const nivel = Math.min(MAX_NIVEL_ASSUNTO - 1, Math.floor(recuo / 2));
    pilha.length = Math.min(pilha.length, nivel);
    if (!ja([...pilha], partes[0]!)) out.push({ caminho: [...pilha], nome: partes[0]!, descricao });
    pilha.push(partes[0]!);
  }
  return out.filter((o) => o.nome.length <= 80);
}

// =====================================================================
//  RESPOSTAS PRONTAS
// =====================================================================

/** Troca {contato}, {codigo}, {cliente}, {titulo}, {responsavel} e {eu} pelo que vale neste chamado. */
export function preencherModelo(modelo: string, v: Partial<Record<'contato' | 'codigo' | 'cliente' | 'titulo' | 'responsavel' | 'eu' | 'texto', string | null>>): string {
  return modelo
    .replace(/\{(contato|codigo|cliente|titulo|responsavel|eu|texto)\}/g, (_, k: string) => v[k as keyof typeof v]?.trim() || '')
    // o que sobra quando falta um valor: "Olá, !" vira "Olá!", "()" some
    .replace(/,\s*!/g, '!').replace(/\(\s*\)/g, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([,.!?:;])/g, '$1')
    .trim();
}

// =====================================================================
//  O MODELO APROVADO (template) DO WHATSAPP OFICIAL
// =====================================================================

/** Os valores que a mensagem ao cliente usa (os marcadores do chamado). */
export type ValoresDaMensagem = Partial<Record<'contato' | 'codigo' | 'cliente' | 'titulo' | 'responsavel' | 'eu' | 'texto', string | null>>;

/**
 * O valor de uma variável do modelo, do jeito que o WhatsApp aceita: sem quebra de linha nem tabulação,
 * sem mais de 3 espaços seguidos, até 1.000 letras e nunca vazio (vazio, ele recusa o modelo inteiro).
 */
export function valorDaVariavel(valor: string): string {
  const v = valor.replace(/\s*[\r\n]+\s*/g, ' · ').replace(/\t/g, ' ').replace(/ {4,}/g, '   ').trim();
  return (v.length > 1000 ? `${v.slice(0, 999)}…` : v) || '-';
}

/** As variáveis do modelo preenchidas com os valores deste chamado (o `parameters` da API). */
export function parametrosDoModelo(m: Pick<ModeloAprovado, 'variaveis'>, valores: ValoresDaMensagem): Record<string, string> {
  return Object.fromEntries(m.variaveis.map((v) => [v.nome, valorDaVariavel(preencherModelo(v.valor, valores))]));
}

/**
 * Troca as variáveis do texto do modelo pelo que vai em cada uma (a prévia): `[nome]`, como o LineChat escreve (2.6.6), ou
 * `{{nome}}`, como a Meta. A que não tem valor fica como está.
 */
export function textoDoModelo(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{\{\s*([^{}]+?)\s*\}\}|\[\s*([^[\]]+?)\s*\]/g, (todo, chaves: string | undefined, colchetes: string | undefined) => {
    const nome = (chaves ?? colchetes)!.trim().toLowerCase();
    const achado = Object.entries(valores).find(([k]) => k.toLowerCase() === nome);
    return achado ? achado[1] : todo;
  });
}

/**
 * A mensagem ao cliente do jeito que os Ajustes mandam: pelo modelo aprovado (o texto dele e o que vai
 * em cada variável) ou o texto livre (com os marcadores). A ficha preenche com o chamado e mostra antes.
 */
export type MensagemAoCliente = { peloModelo: boolean; nomeDoModelo: string | null; texto: string; variaveis: Array<{ nome: string; valor: string }> };

export function mensagemAoCliente(a: { envioCliente: EnvioAoCliente; modeloCliente: string; template: ModeloAprovado | null }): MensagemAoCliente {
  const m = a.envioCliente === 'modelo' ? a.template : null;
  return m
    ? { peloModelo: true, nomeDoModelo: m.nome || m.id || null, texto: m.texto, variaveis: m.variaveis.map((v) => ({ nome: v.nome, valor: v.valor })) }
    : { peloModelo: false, nomeDoModelo: null, texto: a.modeloCliente, variaveis: [] };
}

/**
 * A mensagem como o cliente vai receber, com os valores do chamado: pelo modelo, o texto dele com cada
 * variável como vai para a API (sem quebra de linha, nunca vazia) — sem o texto do modelo, as variáveis
 * uma por linha; no texto livre, o próprio texto com os marcadores trocados.
 */
export function mensagemPreenchida(m: Pick<MensagemAoCliente, 'peloModelo' | 'texto' | 'variaveis'>, valores: ValoresDaMensagem): string {
  if (!m.peloModelo) return preencherModelo(m.texto, valores);
  const p = parametrosDoModelo(m, valores);
  return m.texto.trim() ? textoDoModelo(m.texto, p) : m.variaveis.map((v) => `${v.nome}: ${p[v.nome] ?? ''}`).join('\n');
}

/**
 * O que vai em cada variável quando o modelo chega do LineChat: pelo nome dela (nome, cliente, chamado,
 * mensagem…); com número (1, 2, 3), na ordem de um aviso de chamado — o contato, o código e o texto.
 */
export function valorSugeridoDaVariavel(nome: string, posicao: number): string {
  const n = paraBusca(nome).replace(/[^a-z0-9]/g, '');
  if (/^(nome|contato|cliente_?nome)/.test(n) || n.includes('contato')) return '{contato}';
  if (/(codigo|chamado|ticket|protocolo|numero)/.test(n)) return '{codigo}';
  if (/(texto|mensagem|atualiza|descri|resposta|detalhe)/.test(n)) return '{texto}';
  if (/(titulo|assunto|problema)/.test(n)) return '{titulo}';
  if (/(empresa|cliente)/.test(n)) return '{cliente}';
  if (/(atendente|responsavel|tecnico)/.test(n)) return '{responsavel}';
  if (/^\d+$/.test(n)) return ['{contato}', '{codigo}', '{texto}', '{titulo}', '{cliente}'][Number(n) - 1] ?? '';
  return ['{contato}', '{codigo}', '{texto}'][posicao] ?? '';
}

/** Por que o modelo aprovado ainda não serve para mandar (nulo = pronto): sem modelo, ou sem o arquivo que ele pede. */
export function faltaNoModeloAprovado(m: ModeloAprovado | null | undefined): string | null {
  if (!m?.id) return 'Falta escolher o modelo aprovado da mensagem ao cliente (Painéis › Ajustes › Avisos e WhatsApp).';
  if (m.tipoArquivo !== 'UNDEFINED' && !m.arquivo) return `O modelo ${m.nome || m.id} tem ${NOME_TIPO_ARQUIVO_DO_MODELO[m.tipoArquivo]} no cabeçalho: falta o endereço do arquivo (Painéis › Ajustes › Avisos e WhatsApp).`;
  return null;
}

/** Um modelo aprovado no LineChat, para escolher em Ajustes › Avisos e WhatsApp e no Novo aviso do portal (2.6.6). */
export type ModeloDoLineChat = {
  id: string; nome: string; texto: string; rodape: string | null; variaveis: string[];
  tipoArquivo: TipoArquivoDoModelo; categoria: string | null;
  /** o cabeçalho, quando é um texto (2.6.6) */
  cabecalho: string | null;
  /** os botões (2.6.6); no de link, o endereço, com a parte que muda entre colchetes no fim */
  botoes: Array<{ texto: string; url: string | null }>;
};
/** Um modelo do número que ainda não dá para usar (2.6.6): em análise, recusado, pausado… A tela diz qual e por quê. */
export type ModeloNaoAprovado = { nome: string; situacao: string };
export type ModelosDoLineChat = {
  /** o canal do número oficial no LineChat (os modelos são dele) */
  canal: { id: string; numero: string; oficial: boolean };
  modelos: ModeloDoLineChat[];
  naoAprovados: ModeloNaoAprovado[];
};
/** Um número oficial ligado no LineChat, com os modelos dele (o Novo aviso do portal, 2.6.6). */
export type NumeroDoLineChat = { numero: string; modelos: ModeloDoLineChat[]; naoAprovados: ModeloNaoAprovado[] };

// =====================================================================
//  A BUSCA E A ORDEM DA LISTA (as mesmas no servidor e na prévia)
// =====================================================================

/** O chamado com o texto que a busca procura (montado por quem carrega: servidor ou prévia). */
export type CartaoParaLista = CartaoChamado & { busca: string };

/** O texto de busca de um chamado: código, título, cliente, contato, telefone, assunto, etiquetas e os textos. */
export function textoDeBusca(c: CartaoChamado, textos: Array<string | null | undefined> = []): string {
  return paraBusca([
    c.codigo, c.titulo, c.cliente?.nome, c.empresa, c.contato?.nome, c.contato?.telefone, c.contato?.email, c.assunto?.caminho, c.tipo,
    ...c.etiquetas, ...c.produtos.map((p) => p.nome), ...c.operadoras.map((o) => o.nome), ...textos,
  ].filter(Boolean).join(' \n '));
}

export type ContextoLista = { euId: string; assuntos: Pick<Assunto, 'id' | 'paiId'>[] };

const noDia = (iso: string, de?: string, ate?: string) => {
  // o dia de criação em Brasília
  const d = new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(0, 10);
  return (!de || d >= de) && (!ate || d <= ate);
};

export function filtrarCartoes<T extends CartaoParaLista>(lista: T[], f: Partial<FiltrosAtendimento>, ctx: ContextoLista): T[] {
  const assuntos = f.assunto ? assuntoEDescendentes(f.assunto, ctx.assuntos) : null;
  const termos = paraBusca(f.q ?? '').split(/\s+/).filter(Boolean);
  const codigo = f.q ? lerCodigo(f.q) : null;
  return lista.filter((c) => {
    if (f.painel && c.painelId !== f.painel) return false;
    if (f.etapa && c.etapaId !== f.etapa) return false;
    const sit = f.situacao ?? 'abertos';
    if (sit === 'abertos' && c.situacao !== 'aberto') return false;
    if (sit === 'resolvidos' && c.situacao !== 'resolvido') return false;
    if (sit === 'fechados' && c.situacao !== 'fechado') return false;
    if (f.prazo === 'vencidos' && c.prazos.solucao.situacao !== 'vencido' && c.prazos.resposta.situacao !== 'vencido') return false;
    if (f.prazo === 'perto' && c.prazos.solucao.situacao !== 'perto' && c.prazos.resposta.situacao !== 'perto') return false;
    // "parados": só a espera que para o prazo (o cliente); esperando a operadora, o prazo continua correndo
    if (f.prazo === 'parados' && !(c.espera && ESPERA_PARA_O_PRAZO[c.espera.tipo])) return false;
    if (f.responsavel === 'eu' && c.responsavel?.id !== ctx.euId) return false;
    if (f.responsavel === 'ninguem' && c.responsavel) return false;
    if (f.responsavel && f.responsavel !== 'eu' && f.responsavel !== 'ninguem' && c.responsavel?.id !== f.responsavel) return false;
    if (f.cliente && c.cliente?.id !== f.cliente) return false;
    if (f.prioridade && c.prioridade !== f.prioridade) return false;
    if (assuntos && (!c.assunto || !assuntos.has(c.assunto.id))) return false;
    if (f.etiqueta && !c.etiquetas.some((e) => paraBusca(e) === paraBusca(f.etiqueta))) return false;
    if (f.tipoChamado && c.tipoChamado !== f.tipoChamado) return false;
    if (f.espera && c.espera?.tipo !== f.espera) return false;
    if ((f.de || f.ate) && !noDia(c.criadoEm, f.de, f.ate)) return false;
    // a busca pelo código exato acha o chamado, mesmo fechado de outro jeito na tela
    if (termos.length && !(codigo && c.codigo === `${codigo.sigla}-${codigo.numero}`) && !termos.every((t) => c.busca.includes(t))) return false;
    return true;
  });
}

// =====================================================================
//  AS SUGESTÕES DO CHAMADO LIGADO (2.6.3, o Luan: "eu vou botando int, ele já indica todos os chamados que tem lá, do mais
//  recente para o mais antigo… às vezes eu não vou decorar qual é o código do chamado… de 10 em 10… e já fala também o nome")
// =====================================================================

/** Quantas sugestões de cada vez. */
export const SUGESTOES_POR_VEZ = 10;
export type SugestaoDeChamado = Pick<CartaoChamado, 'id' | 'codigo' | 'titulo' | 'cliente' | 'situacao' | 'criadoEm'>;
export const SugestoesDeChamadoSchema = z.object({ q: z.string().trim().max(200).default(''), pagina: z.coerce.number().int().min(1).max(500).default(1) });
/**
 * Os chamados para ligar, do mais novo para o mais antigo, 10 por vez. O que foi escrito pode ser o começo do código ("int", "imp-7",
 * "imp 7": os daquele painel, e com o número, os que começam por ele) ou o nome (o título, o cliente e o resto do que a busca da
 * lista acha). Começo de código é o que bate com o começo da sigla de algum painel (`siglas`); o resto é nome.
 */
export function sugestoesDeChamado<T extends CartaoParaLista>(lista: readonly T[], q: string, siglas: readonly string[], pagina = 1): { itens: SugestaoDeChamado[]; temMais: boolean } {
  const termo = paraBusca(q).trim();
  const comoCodigo = /^([a-z]{1,5})(?:[\s-]+(\d{0,7})|(\d{1,7}))?$/.exec(termo);
  const letras = comoCodigo?.[1] ?? '';
  const numero = comoCodigo?.[2] || comoCodigo?.[3] || '';
  const porCodigo = !!comoCodigo && siglas.some((s) => paraBusca(s).startsWith(letras));
  const termos = termo.split(/\s+/).filter(Boolean);
  const achados = lista.filter((c) => {
    if (!termo) return true;
    if (porCodigo) {
      const [sigla, num] = paraBusca(c.codigo).split('-');
      return !!sigla && (numero ? sigla === letras && (num ?? '').startsWith(numero) : sigla.startsWith(letras));
    }
    return termos.every((t) => c.busca.includes(t));
  }).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.numero - a.numero);
  const inicio = (pagina - 1) * SUGESTOES_POR_VEZ;
  return {
    itens: achados.slice(inicio, inicio + SUGESTOES_POR_VEZ).map((c) => ({ id: c.id, codigo: c.codigo, titulo: c.titulo, cliente: c.cliente, situacao: c.situacao, criadoEm: c.criadoEm })),
    temMais: achados.length > inicio + SUGESTOES_POR_VEZ,
  };
}

const prazoVencido = (c: CartaoChamado) => c.prazos.resposta.situacao === 'vencido' || c.prazos.solucao.situacao === 'vencido';
const prazoPerto = (c: CartaoChamado) => !prazoVencido(c) && (c.prazos.resposta.situacao === 'perto' || c.prazos.solucao.situacao === 'perto');

/** Os números de cada painel para a tela inicial (o servidor e a prévia contam igual). */
export function resumoDosPaineis(paineis: Array<Pick<Painel, 'id' | 'etapas'> & Partial<Pick<Painel, 'tipo' | 'ajustes'>>>, cartoes: CartaoChamado[], euId: string | null, agora: Date = new Date()): ResumoDoPainel[] {
  const mes = diaLocal(agora).slice(0, 7);
  return paineis.map((p) => {
    const doPainel = cartoes.filter((c) => c.painelId === p.id);
    const abertos = doPainel.filter((c) => c.situacao === 'aberto');
    const porEtapa = new Map<string, number>();
    for (const c of doPainel) if (c.situacao !== 'fechado') porEtapa.set(c.etapaId, (porEtapa.get(c.etapaId) ?? 0) + 1);
    const ultima = doPainel.reduce<string | null>((m, c) => (!m || c.ultimaAtividadeEm > m ? c.ultimaAtividadeEm : m), null);
    return {
      painelId: p.id,
      abertos: abertos.length,
      meus: euId ? abertos.filter((c) => c.responsavel?.id === euId).length : 0,
      semDono: abertos.filter((c) => !c.responsavel).length,
      vencidos: abertos.filter(prazoVencido).length,
      perto: abertos.filter(prazoPerto).length,
      esperando: abertos.filter((c) => !!c.espera).length,
      resolvidos: doPainel.filter((c) => c.situacao === 'resolvido').length,
      porEtapa: p.etapas.filter((e) => e.tipo !== 'fechado').map((e) => ({ etapaId: e.id, total: porEtapa.get(e.id) ?? 0 })),
      ultimaAtividadeEm: ultima,
      vendas: p.tipo === 'vendas' ? resumoDeVendas(doPainel, mes, p.ajustes?.metaMensal ?? null) : null,
    };
  });
}

/** Os números do painel de Vendas no cartão da tela dos painéis (o mês é o de Brasília). */
function resumoDeVendas(cartoes: CartaoChamado[], mes: string, metaMensal: number | null): NonNullable<ResumoDoPainel['vendas']> {
  const abertas = cartoes.filter((c) => c.situacao === 'aberto');
  const doMes = (c: CartaoChamado) => !!c.fechadoEm && diaLocal(new Date(c.fechadoEm)).startsWith(mes);
  const ganhas = cartoes.filter((c) => c.resultado === 'ganho' && doMes(c));
  return {
    emAndamento: abertas.reduce((t, c) => t + (c.valor ?? 0), 0), emAndamentoQtd: abertas.length,
    ganhoNoMes: ganhas.reduce((t, c) => t + (c.valor ?? 0), 0), ganhosNoMes: ganhas.length,
    perdidosNoMes: cartoes.filter((c) => c.resultado === 'perdido' && doMes(c)).length,
    metaMensal,
  };
}

const URGENCIA: Record<EstadoPrazo['situacao'], number> = { vencido: 0, perto: 1, no_prazo: 2, pausado: 3, sem: 4, estourou: 5, cumprido: 6 };
/** O mais urgente primeiro: vencido, perto de vencer, a prioridade, o que vence antes, o mais antigo. */
export function compararUrgencia(a: CartaoChamado, b: CartaoChamado): number {
  const ua = Math.min(URGENCIA[a.prazos.solucao.situacao], URGENCIA[a.prazos.resposta.situacao]);
  const ub = Math.min(URGENCIA[b.prazos.solucao.situacao], URGENCIA[b.prazos.resposta.situacao]);
  if (ua !== ub) return ua - ub;
  const pa = a.prioridade ? PESO_PRIORIDADE[a.prioridade] : 9; const pb = b.prioridade ? PESO_PRIORIDADE[b.prioridade] : 9;
  if (pa !== pb) return pa - pb;
  const va = a.prazos.solucao.venceEm ?? '9'; const vb = b.prazos.solucao.venceEm ?? '9';
  if (va !== vb) return va.localeCompare(vb);
  return a.criadoEm.localeCompare(b.criadoEm);
}

/**
 * A ordem das negociações abertas (o painel de Vendas não tem prazo): a de maior valor primeiro (a sem
 * valor no fim), depois a mais antiga.
 */
export function compararNegociacoes(a: Pick<CartaoChamado, 'valor' | 'criadoEm'>, b: Pick<CartaoChamado, 'valor' | 'criadoEm'>): number {
  const va = a.valor ?? -1; const vb = b.valor ?? -1;
  if (va !== vb) return vb - va;
  return a.criadoEm.localeCompare(b.criadoEm);
}

// ---------------------------------------------------------------------
//  A ORDEM À MÃO NO QUADRO (2.1)
// ---------------------------------------------------------------------
//  O pedido do Luan (23/10), no quadro do Comercial: "quero poder trocar a ordem aqui, pra cima ou pra baixo da
//  mesma forma que mudo de fase arrastando". No 2.1.3, também no painel de Gestão que não conta prazo (o Luan,
//  27/10, no painel pessoal dele: "eu quero tbm poder alterar a ordem dos cards dentro da etapa, hj ele ficam
//  ordenados fixos"). Sempre nas etapas abertas. No painel que conta prazo (o Suporte), o quadro continua pondo o
//  mais urgente primeiro (o prazo manda: arrumar à mão esconderia o que vence); no Resolvido, no Fechado, no Ganho
//  e no Perdido, o mais recente.

type PainelDaOrdem = { tipo: TipoDePainel; ajustes: Pick<AjustesDoPainel, 'contaPrazo' | 'camposDesligados'> };

/** O painel aceita a ordem à mão? O de Vendas e o de Gestão que não conta prazo (2.1.3). */
export function painelComOrdemAMao(painel: PainelDaOrdem): boolean {
  return painel.tipo === 'vendas' || !painelContaPrazo(painel.ajustes);
}

/** A coluna aceita a ordem à mão? (o painel que aceita, nas etapas abertas: a entrada e o andamento) */
export function ordemAMao(painel: PainelDaOrdem, etapa: { tipo: TipoEtapa }): boolean {
  return painelComOrdemAMao(painel) && (etapa.tipo === 'entrada' || etapa.tipo === 'andamento');
}

/**
 * A ordem de uma etapa aberta do quadro do painel: no de Vendas, `compararNoQuadroDeVendas`; no de Gestão que não
 * conta prazo, `compararNoQuadroDeGestao`; no que conta prazo, o mais urgente primeiro. O servidor, a prévia e a
 * tela usam a mesma, para o cartão arrastado cair onde a linha mostrou.
 */
export function compararNoQuadro(painel: PainelDaOrdem): (a: CartaoChamado, b: CartaoChamado) => number {
  if (painel.tipo === 'vendas') return compararNoQuadroDeVendas;
  return painelComOrdemAMao(painel) ? compararNoQuadroDeGestao : compararUrgencia;
}

/**
 * A regra de sempre do painel de Gestão sem prazo, sem precisar dos prazos (o servidor arruma a etapa só com o que
 * está no banco): a prioridade (a sem prioridade no fim), depois o mais antigo. É a mesma do `compararUrgencia`
 * quando nenhum chamado tem prazo.
 */
function compararSemPrazo(a: Pick<CartaoChamado, 'prioridade' | 'criadoEm'>, b: Pick<CartaoChamado, 'prioridade' | 'criadoEm'>): number {
  const pa = a.prioridade ? PESO_PRIORIDADE[a.prioridade] : 9; const pb = b.prioridade ? PESO_PRIORIDADE[b.prioridade] : 9;
  if (pa !== pb) return pa - pb;
  return a.criadoEm.localeCompare(b.criadoEm);
}

/**
 * A ordem de uma etapa aberta do painel de Gestão sem prazo (2.1.3), como a do painel de Vendas: primeiro os que
 * ninguém arrumou depois que chegaram (pela regra de sempre: a prioridade, depois o mais antigo) — o que acabou de
 * chegar aparece no alto —, depois os arrumados, na ordem que a equipe deixou.
 */
export function compararNoQuadroDeGestao(a: Pick<CartaoChamado, 'prioridade' | 'criadoEm' | 'ordemNoQuadro'>, b: Pick<CartaoChamado, 'prioridade' | 'criadoEm' | 'ordemNoQuadro'>): number {
  const pa = a.ordemNoQuadro; const pb = b.ordemNoQuadro;
  if (pa == null && pb == null) return compararSemPrazo(a, b);
  if (pa == null) return -1;
  if (pb == null) return 1;
  return pa !== pb ? pa - pb : compararSemPrazo(a, b);
}

type NoQuadro = Pick<CartaoChamado, 'valor' | 'criadoEm' | 'ordemNoQuadro'>;
/**
 * A ordem de uma etapa aberta do painel de Vendas: primeiro as que ninguém arrumou depois que chegaram (a regra
 * de sempre: a de maior valor, depois a mais antiga) — a que acabou de chegar aparece no alto —, depois as
 * arrumadas, na ordem que a equipe deixou.
 */
export function compararNoQuadroDeVendas(a: NoQuadro, b: NoQuadro): number {
  const pa = a.ordemNoQuadro; const pb = b.ordemNoQuadro;
  if (pa == null && pb == null) return compararNegociacoes(a, b);
  if (pa == null) return -1;
  if (pb == null) return 1;
  return pa !== pb ? pa - pb : compararNegociacoes(a, b);
}

/**
 * A ordem nova da etapa depois de arrastar: `ordem` é a etapa como o quadro mostra (os ids), `id` o que foi
 * arrastado e `depoisDe` o cartão que fica logo acima dele (nulo: ele vai para o alto). Nula quando o
 * `depoisDe` não está mais na etapa (o quadro mudou enquanto a pessoa arrastava).
 */
export function ordemDepoisDeArrastar(ordem: readonly string[], id: string, depoisDe: string | null): string[] | null {
  const sem = ordem.filter((x) => x !== id);
  if (depoisDe === null) return [id, ...sem];
  const i = sem.indexOf(depoisDe);
  if (i < 0) return null;
  return [...sem.slice(0, i + 1), id, ...sem.slice(i + 1)];
}

export function ordenarCartoes<T extends CartaoChamado>(lista: T[], sort: string | undefined, dir: 'asc' | 'desc' | undefined, ordemDasEtapas: Map<string, number>): T[] {
  const col = sort || 'urgencia';
  const valores: Record<string, (c: T) => string | number | null> = {
    codigo: (c) => c.numero, titulo: (c) => c.titulo.toLocaleLowerCase('pt-BR'), cliente: (c) => c.cliente?.nome.toLocaleLowerCase('pt-BR') ?? null,
    etapa: (c) => ordemDasEtapas.get(c.etapaId) ?? 999, prioridade: (c) => (c.prioridade ? PESO_PRIORIDADE[c.prioridade] : null),
    responsavel: (c) => c.responsavel?.nome.toLocaleLowerCase('pt-BR') ?? null, assunto: (c) => c.assunto?.caminho.toLocaleLowerCase('pt-BR') ?? null,
    prazo: (c) => c.prazos.solucao.venceEm ?? (c.prazos.solucao.situacao === 'vencido' ? '0' : null), criado: (c) => c.criadoEm, atualizado: (c) => c.ultimaAtividadeEm,
    // a negociação: o valor (o maior primeiro) e a empresa (o cliente ou a que ainda não é)
    valor: (c) => c.valor, empresa: (c) => (c.cliente?.nome ?? c.empresa)?.toLocaleLowerCase('pt-BR') ?? null,
  };
  if (col === 'urgencia' || !valores[col]) return [...lista].sort((a, b) => (dir === 'desc' ? -1 : 1) * compararUrgencia(a, b));
  const pegar = valores[col]!;
  // datas, o "atualizado" e o valor nascem do maior; o resto, crescendo. O vazio fica sempre no fim.
  const sentido = dir ?? (col === 'criado' || col === 'atualizado' || col === 'valor' ? 'desc' : 'asc');
  return [...lista].sort((a, b) => {
    const x = pegar(a); const y = pegar(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR');
    return sentido === 'asc' ? r : -r;
  });
}

// =====================================================================
//  O CSV DA LISTA (Exportar)
// =====================================================================

const celula = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const dataHora = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(Date.parse(iso) - 3 * 3_600_000).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;
};
/** O valor (centavos) como o Excel do Brasil lê um número: 12345,67. */
const valorNaPlanilha = (centavos: number | null) => (centavos === null ? '' : (centavos / 100).toFixed(2).replace('.', ','));

/**
 * O CSV (separado por ponto e vírgula, como o Excel do Brasil abre) com as colunas da lista e, no fim,
 * uma coluna para cada campo ativo dos painéis que estão no arquivo (com o nome do painel, quando há mais
 * de um painel no arquivo). As negociações (os painéis de Vendas) levam o valor, o resultado e o motivo
 * da perda; o arquivo só de negociações deixa de fora o que é do chamado (o assunto, a gravidade,
 * os prazos…) e leva os produtos.
 */
export function csvDosChamados(
  lista: CartaoChamado[], nomes: { painel: (id: string) => string; etapa: (id: string) => string; vendas?: (painelId: string) => boolean },
  campos: readonly CampoPersonalizado[] = [],
): string {
  const noArquivo = new Set(lista.map((c) => c.painelId));
  const extras = campos.filter((c) => c.ativo && noArquivo.has(c.painelId));
  const deVendas = [...noArquivo].filter((id) => nomes.vendas?.(id));
  const soVendas = deVendas.length > 0 && deVendas.length === noArquivo.size;
  const venda = (c: CartaoChamado) => [
    valorNaPlanilha(c.valor), valorNaPlanilha(c.ativacao), c.resultado ? NOME_RESULTADO_DA_VENDA[c.resultado] : '', c.motivoPerda,
  ];
  const cabVenda = ['Mensalidade (R$)', 'Ativação (R$)', 'Resultado', 'Motivo da perda'];
  // na negociação por produto, a coluna dos produtos leva a mensalidade de cada um (a ativação é uma só, 2.4.12: a coluna Ativação)
  const produtosDaVenda = (c: CartaoChamado) => c.produtos.map((p) => {
    const m = c.valoresDosProdutos?.[p.id];
    return m !== undefined ? `${p.nome} (${reais(m)}/mês)` : p.nome;
  }).join(', ');
  const cabExtras = extras.map((c) => (noArquivo.size > 1 ? `${c.nome} (${nomes.painel(c.painelId)})` : c.nome));
  const valoresExtras = (c: CartaoChamado) => extras.map((x) => (x.painelId === c.painelId ? textoDoValor(x, c.campos?.[x.id]) : ''));
  const cab = soVendas ? [
    'Código', 'Título', 'Painel', 'Etapa', 'Situação', 'Cliente', 'Contato', 'Telefone', 'Responsável', ...cabVenda, 'Produtos', 'Tipo', 'Etiquetas',
    'Aberto em', 'Fechado em', 'Origem', ...cabExtras,
  ] : [
    'Código', 'Título', 'Painel', 'Etapa', 'Situação', 'Cliente', 'Contato', 'Telefone', 'Responsável', 'Assunto', 'Tipo', 'Gravidade', 'Alcance', 'Prioridade', 'Etiquetas', 'Esperando',
    // 2.4.8: a primeira resposta não tem prazo; o de solução vem do assunto
    'Prazo de solução', 'Aberto em', 'Resolvido em', 'Fechado em', 'Origem', ...(deVendas.length ? cabVenda : []), ...cabExtras,
  ];
  const linhas = lista.map((c) => (soVendas ? [
    c.codigo, c.titulo, nomes.painel(c.painelId), nomes.etapa(c.etapaId), NOME_SITUACAO_CHAMADO[c.situacao], c.cliente?.nome ?? c.empresa, c.contato?.nome, c.contato?.telefone,
    c.responsavel?.nome, ...venda(c), produtosDaVenda(c), c.tipo, c.etiquetas.join(', '),
    dataHora(c.criadoEm), dataHora(c.fechadoEm), NOME_ORIGEM[c.origem], ...valoresExtras(c),
  ] : [
    c.codigo, c.titulo, nomes.painel(c.painelId), nomes.etapa(c.etapaId), NOME_SITUACAO_CHAMADO[c.situacao], c.cliente?.nome ?? c.empresa, c.contato?.nome, c.contato?.telefone,
    c.responsavel?.nome, c.assunto?.caminho, c.tipo, c.gravidade ? NOME_GRAVIDADE[c.gravidade] : '', c.alcance ? NOME_ALCANCE[c.alcance] : '',
    c.prioridade ? NOME_PRIORIDADE[c.prioridade] : '', c.etiquetas.join(', '), c.espera ? NOME_ESPERA[c.espera.tipo] : '',
    c.prazos.solucao.situacao === 'sem' ? '' : NOME_SITUACAO_PRAZO[c.prazos.solucao.situacao],
    dataHora(c.criadoEm), dataHora(c.resolvidoEm), dataHora(c.fechadoEm), NOME_ORIGEM[c.origem],
    ...(deVendas.length ? (nomes.vendas?.(c.painelId) ? venda(c) : cabVenda.map(() => '')) : []), ...valoresExtras(c),
  ]).map(celula).join(';'));
  return '﻿' + [cab.join(';'), ...linhas].join('\r\n');
}

// =====================================================================
//  A IA NO CHAMADO
// =====================================================================

/** As instruções para a IA preencher o chamado (a NIA de hoje, no Gestor). */
export const INSTRUCOES_IA_CHAMADO = `Você ajuda a equipe de suporte técnico da Ingline (telefonia: PABX, ramais, troncos SIP, DIDs, operadoras) a preencher um chamado.
Leia a conversa (ou o que já está no chamado) e devolva SÓ um objeto JSON, sem texto antes ou depois, com estas chaves:
- "titulo": uma frase curta com o problema, como alguém procuraria depois (máx. 90 letras);
- "relato": o que o cliente disse, em 1 a 4 frases, nas palavras dele (sem inventar);
- "descricao": o que já foi feito e os dados técnicos citados (ramal, número, IP, horário), em tópicos curtos; "" se nada;
- "assunto": o caminho do assunto escolhido EXATAMENTE como aparece na lista de assuntos, ou "" se nenhum serve;
- "tipo": uma das opções de tipo da lista, ou "";
- "gravidade": uma de: inoperancia, intermitencia, performance, disfuncional, nao_se_aplica — ou "";
- "alcance": uma de: empresa, setor, pessoa — ou "";
- "produtos": os nomes dos produtos da lista que aparecem no problema (pode ser []);
- "etiquetas": até 3 palavras-chave curtas (pode ser []);
- "resumo": o andamento em 1 ou 2 frases, para quem pegar o chamado agora.
Nunca invente dado que não está no texto. Senhas e tokens que aparecerem não vão para o JSON.`;

/**
 * Confere o que a IA devolveu contra as opções de verdade (o assunto pelo caminho, o tipo e os produtos
 * pelos nomes): o que não bate fica de fora, nunca entra um valor inventado.
 */
export function lerSugestaoDaIa(
  j: Record<string, unknown> | null,
  opcoes: { assuntos: Array<{ id: string; caminho: string; ativo: boolean }>; tipos: string[]; produtos: Array<{ id: string; nome: string }> },
): Omit<SugestaoIa, 'fonte' | 'modelo' | 'provedor' | 'custo'> {
  const s = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()) : []);
  const o = j ?? {};
  const caminho = paraBusca(s(o.assunto, 300) ?? '');
  const assunto = caminho ? opcoes.assuntos.find((a) => a.ativo && paraBusca(a.caminho) === caminho)
    ?? opcoes.assuntos.find((a) => a.ativo && paraBusca(a.caminho).endsWith(caminho)) : undefined;
  const tipo = s(o.tipo, 40);
  const g = s(o.gravidade, 30); const al = s(o.alcance, 30);
  return {
    titulo: s(o.titulo, 200), relato: s(o.relato, 5000), descricao: s(o.descricao, 8000),
    assuntoId: assunto?.id ?? null,
    tipo: tipo ? opcoes.tipos.find((t) => paraBusca(t) === paraBusca(tipo)) ?? null : null,
    gravidade: (GRAVIDADES as readonly string[]).includes(g ?? '') ? (g as Gravidade) : null,
    alcance: (ALCANCES as readonly string[]).includes(al ?? '') ? (al as Alcance) : null,
    produtos: [...new Set(lista(o.produtos).map((n) => opcoes.produtos.find((p) => paraBusca(p.nome) === paraBusca(n))?.id).filter((x): x is string => !!x))],
    etiquetas: lista(o.etiquetas).slice(0, 3).map((e) => e.slice(0, 40)),
    resumo: s(o.resumo, 1000),
  };
}

/** A sugestão da IA sem o que o painel não usa (o assunto de um painel sem assuntos, por exemplo). */
export function sugestaoDoQueOPainelUsa<T extends Pick<SugestaoIa, 'assuntoId' | 'tipo' | 'gravidade' | 'alcance' | 'produtos'>>(s: T, ajustes: Pick<AjustesDoPainel, 'camposDesligados'>): T {
  const usa = (c: CampoDoSistema) => campoLigado(ajustes, c);
  return {
    ...s, assuntoId: usa('assunto') ? s.assuntoId : null, tipo: usa('tipo') ? s.tipo : null,
    gravidade: usa('gravidade') ? s.gravidade : null, alcance: usa('alcance') ? s.alcance : null, produtos: usa('produtos') ? s.produtos : [],
  };
}

/** A conversa do LineChat em texto para a IA (cada mensagem numa linha, "Cliente:" ou "Equipe:"). */
export function conversaEmTexto(mensagens: Array<{ deCliente: boolean; texto: string; em?: string | null }>, maxLetras = 24_000): string {
  const linhas = mensagens.filter((m) => m.texto.trim()).map((m) => `${m.deCliente ? 'Cliente' : 'Equipe'}: ${m.texto.trim().replace(/\s+/g, ' ')}`);
  let total = 0; const out: string[] = [];
  // o fim da conversa pesa mais: se não couber tudo, vão as últimas mensagens
  for (let i = linhas.length - 1; i >= 0; i--) { total += linhas[i]!.length + 1; if (total > maxLetras) break; out.unshift(linhas[i]!); }
  return out.join('\n');
}

/**
 * Uma mensagem da API do LineChat, em qualquer um dos formatos que ela já devolveu: o texto e se veio
 * do cliente. Leitura tolerante de propósito — a API não documenta o formato da mensagem.
 */
export function lerMensagemDoLineChat(m: unknown): { deCliente: boolean; texto: string; em: string | null } | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, any>;
  const texto = [o.text, o.body?.text, o.content?.text, o.message, o.caption, o.body?.caption].find((x) => typeof x === 'string' && x.trim()) as string | undefined;
  if (!texto) return null;
  const dir = String(o.direction ?? o.origin ?? '').toUpperCase();
  // a API da plataforma marca a mensagem que chega como TO_HUB e a que a empresa manda como FROM_HUB
  const marca = [o.isFromMe, o.fromMe, o.isOutgoing].find((x) => typeof x === 'boolean') as boolean | undefined;
  const deCliente = marca !== undefined ? !marca
    : /TO_HUB|INBOUND|RECEIVED|FROM_CONTACT/.test(dir) ? true
      : /FROM_HUB|OUTBOUND|SENT|FROM_USER|AGENT|BOT|SYSTEM/.test(dir) ? false : true;
  return { deCliente, texto, em: typeof o.createdAt === 'string' ? o.createdAt : null };
}

// =====================================================================
//  ETIQUETAS E CONTATOS
// =====================================================================

/** A chave de uma etiqueta para comparar: minúscula, sem acento, com um espaço só ("Cliente  VIP" = "cliente vip"). */
export function chaveDaEtiqueta(nome: string): string {
  return paraBusca(nome).replace(/\s+/g, ' ');
}

/** Etiquetas sem repetir (sem ligar para maiúscula, acento e espaço a mais), na ordem em que vieram. */
export function etiquetasUnicas(xs: string[]): string[] {
  const vistas = new Map<string, string>();
  for (const x of xs) {
    const t = x.trim().replace(/\s+/g, ' ');
    if (t && !vistas.has(chaveDaEtiqueta(t))) vistas.set(chaveDaEtiqueta(t), t);
  }
  return [...vistas.values()];
}

/**
 * As etiquetas de um chamado com uma etiqueta renomeada — achada pela chave
 * do nome antigo, escrita de qualquer jeito. Nula quando ela não está na lista (nada a mudar).
 */
export function renomearEtiqueta(lista: string[], deChave: string, para: string): string[] | null {
  if (!lista.some((e) => chaveDaEtiqueta(e) === deChave)) return null;
  const nova = etiquetasUnicas(lista.map((e) => (chaveDaEtiqueta(e) === deChave ? para : e)));
  return nova.length === lista.length && nova.every((e, i) => e === lista[i]) ? null : nova;
}

/**
 * O título que fica (2.0.3): o chamado precisa de pelo menos 3 letras; a negociação, sem título, fica com o nome
 * da empresa (o cliente ou a empresa que ainda não é cliente). Nulo = recusar, com `MENSAGEM_DO_TITULO`.
 */
export function tituloQueFica(titulo: string, o: { vendas: boolean; empresa: string | null }): string | null {
  const t = titulo.trim().replace(/\s+/g, ' ');
  if (t.length >= 3) return t;
  if (!o.vendas || t.length) return null;
  const empresa = (o.empresa ?? '').trim();
  return empresa ? empresa.slice(0, 200) : null;
}
export const MENSAGEM_DO_TITULO = {
  chamado: 'Escreva um título (pelo menos 3 letras)',
  negociacao: 'Escreva o que está sendo negociado com pelo menos 3 letras, ou deixe vazio: fica o nome da empresa',
  semEmpresa: 'Escreva o que está sendo negociado ou escolha a empresa: sem título, a negociação fica com o nome da empresa',
} as const;
/** A mensagem de quando o `tituloQueFica` recusa. */
export function mensagemDoTitulo(titulo: string, vendas: boolean): string {
  if (!vendas) return MENSAGEM_DO_TITULO.chamado;
  return titulo.trim() ? MENSAGEM_DO_TITULO.negociacao : MENSAGEM_DO_TITULO.semEmpresa;
}

/** Uma etiqueta e a cor dela (o que a tela precisa para desenhar). */
export type EtiquetaComCor = { nome: string; cor: CorEtiqueta };
/**
 * Uma etiqueta de um painel (2.0.3, o pedido do Luan: "as etiquetas tem q ser por painel, cada painel vai ter suas
 * etiquetas"): o mesmo nome pode estar em dois painéis, cada um com a sua cor.
 */
export type EtiquetaNoPainel = EtiquetaComCor & { painelId: string };
/** Uma etiqueta em Ajustes › Etiquetas: o painel e em quantos chamados dele ela está (fora da lixeira). */
export type EtiquetaDoCatalogo = EtiquetaNoPainel & { id: string; chamados: number; criadaEm: string };

/** As etiquetas de um painel (o seletor, a cor dos cartões, o filtro da lista). */
export function etiquetasDoPainel<E extends { painelId: string }>(lista: readonly E[], painelId: string): E[] {
  return lista.filter((e) => e.painelId === painelId);
}

/**
 * A cor de uma etiqueta pelo nome (sem ligar para maiúscula e acento). A que não está na lista: a cor
 * escolhida para ela agora (`novas`, no Abrir chamado), ou cinza.
 */
export function corDaEtiqueta(lista: readonly EtiquetaComCor[], nome: string, novas?: Record<string, CorEtiqueta>): CorEtiqueta {
  const k = chaveDaEtiqueta(nome);
  const achada = lista.find((e) => chaveDaEtiqueta(e.nome) === k);
  if (achada) return achada.cor;
  const nova = novas ? Object.entries(novas).find(([n]) => chaveDaEtiqueta(n) === k) : undefined;
  return nova ? nova[1] : 'neutral';
}

/**
 * O link da conversa no LineChat, pelo modelo que a administração escreveu nas Integrações
 * ("https://…/{sessao}"). Sem modelo, não há link: o endereço da conversa é do LineChat e muda com ele.
 */
export function linkDaConversa(modelo: string | null | undefined, sessaoId: string | null | undefined): string | null {
  if (!modelo || !sessaoId || !modelo.includes('{sessao}')) return null;
  return modelo.replace('{sessao}', encodeURIComponent(sessaoId));
}

/** O nome que o histórico e a auditoria dão à conversa do LineChat ligada ao chamado. */
export const NOME_CONVERSA = 'Conversa no LineChat';
/** E às listas a mais (2.2). */
export const NOME_OUTRAS_CONVERSAS = 'Outras conversas no LineChat';
export const NOME_OUTROS_CONTATOS = 'Outros contatos';
/** O código da sessão guardado no chamado: o do LineChat é um uuid (36 letras). */
export const MAX_LETRAS_DA_SESSAO = 120;
/** O que a pessoa cola (o link inteiro, com o que vier depois dele). */
export const MAX_LETRAS_DO_LINK_DA_CONVERSA = 500;
const UUID_NO_TEXTO = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const SO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PARECE_LINK = /^([a-z][a-z0-9+.-]*:\/\/|www\.)/i;
const CODIGO_DA_SESSAO = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const escaparRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type ConversaLida = { ok: true; sessaoId: string | null } | { ok: false; erro: string };

/**
 * A sessão (a conversa do LineChat) do que a pessoa colou (2.1, o pedido do Luan: o chamado ativo —
 * a equipe chamou o cliente — não vem do robô, e a conversa entra à mão, para a ficha ter o link e a NIA
 * ler o que foi dito). Vale:
 *  - o link da conversa: pelo modelo das Integrações ("https://…/{sessao}": o que está no lugar do
 *    {sessao}) ou, sem ele ou com outro endereço, pelo código de sessão do LineChat (um uuid) que estiver nele;
 *  - o código da sessão sozinho (o "sessão 8385…" copiado da ficha também serve);
 *  - vazio: o chamado fica sem conversa.
 * O uuid volta em minúsculas, como o LineChat manda (o robô acha o chamado aberto da conversa por ele).
 */
export function sessaoDaConversa(texto: string | null | undefined, modelo?: string | null): ConversaLida {
  const t = (texto ?? '').trim();
  if (!t) return { ok: true, sessaoId: null };
  if (t.length > MAX_LETRAS_DO_LINK_DA_CONVERSA) return { ok: false, erro: 'Esse texto é comprido demais para ser o link de uma conversa: cole só o link (ou o código da sessão).' };
  const pronto = (s: string): ConversaLida => {
    const v = SO_UUID.test(s) ? s.toLowerCase() : s;
    if (v.length > MAX_LETRAS_DA_SESSAO) return { ok: false, erro: 'O código da sessão nesse link é comprido demais. Confira o link da conversa.' };
    return { ok: true, sessaoId: v };
  };
  // 1. pelo modelo do link: o pedaço no lugar do {sessao}
  if (modelo && modelo.includes('{sessao}')) {
    const [antes] = modelo.split('{sessao}');
    const m = new RegExp(`${escaparRegex(antes!).replace(/^https?:/i, 'https?:')}([^/?#&\\s]+)`, 'i').exec(t);
    if (m) {
      let s = m[1]!;
      try { s = decodeURIComponent(s); } catch { /* fica como veio */ }
      if (CODIGO_DA_SESSAO.test(s)) return pronto(s);
    }
  }
  // 2. o código de sessão do LineChat (um uuid) no meio do link ou do texto
  const uuids = [...new Set((t.match(UUID_NO_TEXTO) ?? []).map((u) => u.toLowerCase()))];
  if (uuids.length === 1) return pronto(uuids[0]!);
  if (uuids.length > 1) return { ok: false, erro: 'Esse link tem mais de um código: cole só o código da sessão (o que vem depois do último "/" do link da conversa).' };
  // 3. outro link: não dá para saber onde está a sessão
  if (PARECE_LINK.test(t)) return { ok: false, erro: 'Não achei a sessão nesse link. Cole o link da conversa no LineChat (o endereço da conversa aberta) ou só o código da sessão.' };
  // 4. o código sozinho
  if (/\s/.test(t)) return { ok: false, erro: 'O código da sessão não tem espaço: cole o link da conversa no LineChat ou só o código da sessão.' };
  if (t.length < 6) return { ok: false, erro: 'Esse código é curto demais para ser uma sessão: cole o link da conversa no LineChat.' };
  if (!CODIGO_DA_SESSAO.test(t)) return { ok: false, erro: 'Isso não parece o código de uma sessão: cole o link da conversa no LineChat.' };
  return pronto(t);
}


// =====================================================================
//  O QUE A TELA MANDA (antes das transformações do servidor)
// =====================================================================

export type ChamadoCriarEntrada = z.input<typeof ChamadoCriarSchema>;
export type ChamadoAlterarEntrada = z.input<typeof ChamadoAlterarSchema>;
export type MoverEntrada = z.input<typeof MoverSchema>;
export type AoMoverEntrada = z.input<typeof AoMoverSchema>;
export type ChecklistEntrada = z.input<typeof ChecklistSchema>;
export type TempoEntrada = z.input<typeof TempoSchema>;
export type OperadoraCasoEntrada = z.input<typeof OperadoraCasoSchema>;
export type PainelGravarEntrada = z.input<typeof PainelGravarSchema>;
export type EtapaGravarEntrada = z.input<typeof EtapaGravarSchema>;
export type AssuntoGravarEntrada = z.input<typeof AssuntoGravarSchema>;
export type AgendadoGravarEntrada = z.input<typeof AgendadoGravarSchema>;
export type AvisosChamadosEntrada = z.input<typeof AvisosChamadosSchema>;
export type WebhookGravarEntrada = z.input<typeof WebhookGravarSchema>;
export type CampoGravarEntrada = z.input<typeof CampoGravarSchema>;
export type CaixinhasGravarEntrada = z.input<typeof CaixinhasGravarSchema>;
/** Incluir uma opção numa lista do painel ali mesmo (só nas que permitem: `incluirNaHora`). */
export const OpcaoIncluirSchema = z.object({ nome: z.string().trim().min(1, 'Escreva o nome da opção').max(60, 'O nome da opção vai até 60 letras').transform((s) => s.replace(/\s+/g, ' ')) });
export type OpcaoIncluirEntrada = z.input<typeof OpcaoIncluirSchema>;
export type CamposDoSistemaEntrada = z.input<typeof CamposDoSistemaSchema>;
