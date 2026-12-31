/**
 * OS DADOS DE EXEMPLO DOS CHAMADOS NA PRÉVIA (Patch 2.0, decisão 0047) — o que o Luan vê ao abrir o
 * módulo: a equipe, a árvore de assuntos da equipe (já arrumada em 3 níveis), os agendados e uns 50
 * chamados com a vida inteira de cada um.
 *
 * Os chamados não estão escritos "prontos" (com etapa, datas e histórico à mão): cada um é uma história
 * — quem abriu, quando assumiu, para quem escalonou e por quê, o que anotou, quando resolveu — que o
 * `demo-atendimento.ts` vive de novo pelas mesmas funções da tela, com o relógio dos chamados rodando
 * entre os passos. O histórico, a trajetória, os prazos e os avisos saem das regras, e não da mão de
 * quem escreveu o exemplo: se uma história pedir algo que a regra não deixa (resolver sem a causa, por
 * exemplo), ela não passa — e o teste da prévia acusa.
 *
 * As horas são em MINUTOS DE ATENDIMENTO (o calendário dos Ajustes: segunda a sexta, das 8h às 18h,
 * sábado até o meio-dia): `idade` é há quanto tempo o chamado foi aberto, contando para trás a partir
 * de agora; `aos` é quando cada passo aconteceu, contando da abertura. Assim a prévia aberta num
 * sábado à noite ou numa terça de manhã mostra os mesmos chamados vencidos, perto de vencer e no prazo.
 *
 * Os telefones são fictícios ((71) 99999-…): na prévia nada é enviado, mas nenhum número de verdade fica
 * escrito aqui.
 */
import { MODELO_DA_IMPLANTACAO, MODELO_SUGERIDO, type CampoDoModelo } from '@gestor/shared';
import type { Alcance, CorEtiqueta, Gravidade, ModeloAprovado, ModeloDoLineChat, ModeloNaoAprovado, Prioridade, RegraAgendado, TipoChamado, TipoLigacaoChamado } from '@gestor/shared';

// =====================================================================
//  A EQUIPE
// =====================================================================

export type Pessoa = 'luan' | 'lucio' | 'marina' | 'bruno' | 'camila' | 'diego';

/** Quem é quem (pelo e-mail de entrada da prévia; o Luan, o Lúcio e a Marina já existem nela). */
export const EMAIL_DA_PESSOA: Record<Pessoa, string> = {
  luan: 'admin@gestor.local', lucio: 'tecnico@gestor.local', marina: 'operador@gestor.local',
  bruno: 'bruno@gestor.local', camila: 'camila@gestor.local', diego: 'diego@gestor.local',
};

/**
 * As pessoas que entram na prévia com o módulo (os mesmos nomes dos chamados do LineChat da prévia). A
 * Camila e o Diego são o Comercial (2.0.1): o papel Comercial vê o menu Comercial e os painéis de Vendas,
 * e trabalha também nos chamados que vê (como nos exemplos do Suporte e do Desenvolvimento).
 */
export const EQUIPE_NOVA: Array<{ nome: string; email: string; papel: 'tecnico' | 'operador' | 'comercial' }> = [
  { nome: 'Bruno Teixeira', email: 'bruno@gestor.local', papel: 'tecnico' },
  { nome: 'Camila Duarte', email: 'camila@gestor.local', papel: 'comercial' },
  { nome: 'Diego Farias', email: 'diego@gestor.local', papel: 'comercial' },
];

/** O WhatsApp de cada pessoa nos avisos (fictício: na prévia nada sai). */
export const WHATSAPP_DA_EQUIPE: Record<Pessoa, string> = {
  luan: '5571999990101', lucio: '5571999990102', marina: '5571999990103', bruno: '5571999990104', camila: '5571999990105', diego: '5571999990106',
};
export const NUMERO_DA_EQUIPE = '5571999990100';

/**
 * Os modelos aprovados do número oficial, como o LineChat devolve (o "Buscar os modelos" dos Ajustes,
 * 2.0: o pedido do Luan — "vou usar o meu WhatsApp oficial, então temos que usar os templates"). Os
 * ids são de exemplo; o texto tem as variáveis entre colchetes, como o LineChat escreve. Os dois de aviso são os do Novo aviso
 * do portal (2.6.6): um com o link no texto, o outro com o link num botão.
 */
export const MODELOS_DO_LINECHAT: ModeloDoLineChat[] = [
  {
    id: '6b1f2c9e-3d4a-4b7e-9c10-2a8e5f7d1c01', nome: 'ticket_atualizacao', categoria: 'Utilidade', tipoArquivo: 'UNDEFINED', cabecalho: null, rodape: 'Ingline Systems', botoes: [],
    // o corpo do modelo pode ter quebra de linha (a variável é que não pode)
    texto: 'Olá, [nome]! Temos uma novidade sobre o seu chamado [chamado]:\n\n[mensagem]\n\nSe precisar, é só responder por aqui.',
    variaveis: ['nome', 'chamado', 'mensagem'],
  },
  {
    id: '6b1f2c9e-3d4a-4b7e-9c10-2a8e5f7d1c02', nome: 'ticket_aberto', categoria: 'Utilidade', tipoArquivo: 'UNDEFINED', cabecalho: null, rodape: null, botoes: [],
    texto: 'Olá, [1]! Abrimos o chamado [2] para o seu atendimento. Qualquer novidade, avisamos por aqui.',
    variaveis: ['1', '2'],
  },
  {
    id: '6b1f2c9e-3d4a-4b7e-9c10-2a8e5f7d1c03', nome: 'manutencao_programada', categoria: 'Utilidade', tipoArquivo: 'IMAGE', cabecalho: null, rodape: 'Ingline Systems', botoes: [],
    texto: 'Olá, [1]! Haverá uma manutenção programada em [2]. Durante a janela, as ligações podem cair por alguns minutos.',
    variaveis: ['1', '2'],
  },
  {
    id: '6b1f2c9e-3d4a-4b7e-9c10-2a8e5f7d1c04', nome: 'Aviso do portal', categoria: 'Utilidade', tipoArquivo: 'UNDEFINED', cabecalho: null, rodape: null, botoes: [],
    texto: MODELO_SUGERIDO, variaveis: ['NOME', 'TITULO', 'LINK'],
  },
  {
    id: '6b1f2c9e-3d4a-4b7e-9c10-2a8e5f7d1c05', nome: 'Aviso com botão', categoria: 'Utilidade', tipoArquivo: 'UNDEFINED', cabecalho: 'Aviso da Ingline', rodape: 'Ingline Systems',
    texto: 'Olá, [Nome]! Tudo bem? 😊\n\nPassando para te deixar por dentro de algo importante:\n\n📢 *[Título]*\n\nOs detalhes estão no portal do cliente: é só tocar no botão.',
    variaveis: ['Nome', 'Título', 'codigo'], botoes: [{ texto: 'Ver o aviso', url: 'https://gestao.inglinesystems.com.br/portal/aviso/[codigo]' }],
  },
];
/** O que está no LineChat e ainda não dá para usar (a tela diz qual e por quê). */
export const MODELOS_SEM_APROVACAO: ModeloNaoAprovado[] = [{ nome: 'Aviso de fim de ano', situacao: 'em análise no WhatsApp' }];
/** O modelo que saiu nos avisos de exemplo do portal. */
export const MODELO_DO_AVISO_DO_PORTAL = MODELOS_DO_LINECHAT[3]!;
/** O modelo que a prévia já traz escolhido (o de atualização do chamado, com as variáveis ligadas ao chamado). */
export const MODELO_ESCOLHIDO: ModeloAprovado = {
  id: MODELOS_DO_LINECHAT[0]!.id, nome: MODELOS_DO_LINECHAT[0]!.nome, texto: MODELOS_DO_LINECHAT[0]!.texto, tipoArquivo: 'UNDEFINED', arquivo: '',
  variaveis: [{ nome: 'nome', valor: '{contato}' }, { nome: 'chamado', valor: '{codigo}' }, { nome: 'mensagem', valor: '{texto}' }],
};

// =====================================================================
//  OS ASSUNTOS
// =====================================================================

/** A lista da equipe, do jeito que ela é escrita ("Ramal - Configuração - Criação"): vira a árvore pela `lerListaDeAssuntos`. */
export const LISTA_DE_ASSUNTOS_DO_SUPORTE = `Ramal - Configuração - Identidade
Ramal - Configuração - Criação
Ramal - Configuração - Exclusão
Ramal - Configuração - WebRTC
Ramal - Configuração - Outros
Ramal - Incidente - Sem serviço
Ramal - Incidente - WebRTC
Equipamentos - Solicitação - Headset
Equipamentos - Solicitação - Telefone
Equipamentos - Solicitação - Troca
Equipamentos - Ajustes e configurações
SBC e Tronco - Configuração - Ativação
SBC e Tronco - Configuração - Rota de entrada
SBC e Tronco - Configuração - Rota de saída
SBC e Tronco - Configuração - Apontamento de IP
Operadora - Incidente - DID de entrada
Operadora - Incidente - DID de saída
Operadora - Incidente - Canais
Infraestrutura do cliente - Rede - Energia
Infraestrutura do cliente - Rede - Interna
Infraestrutura do cliente - Rede - Externa
Infraestrutura do cliente - Periféricos
Infraestrutura do cliente - Recursos
Fortics - Incidente
Fortics - Solicitação
Centrais terceiras - Configuração
Centrais terceiras - Incidente
LinePBX - Configuração - URA
LinePBX - Configuração - Horários de funcionamento
LinePBX - Configuração - Dial plan
LinePBX - Configuração - Firewall
LinePBX - Incidente - Erro de firewall
LinePBX - Incidente - Processos travados
LinePBX - Incidente - Certificado
Filas - Configuração - Agentes
Filas - Configuração - Geral
Filas - Configuração - Anúncios
Filas - Incidente - Distribuição de atendimentos
Relatórios - LineReports - Ativação
Relatórios - LineReports - Criação de logins
Relatórios - LineReports - Erro de exportação
Relatórios - LineReports - Erro de visualização
Relatórios - LineChat - Solicitação
FOP2 - Configuração - Credenciais
FOP2 - Configuração - Logins
FOP2 - Configuração - Grupos e permissões
FOP2 - Incidente - Falha massiva
FOP2 - Incidente - Erro de pausa
FOP2 - Incidente - Callback
Omniboard - Configuração - Credenciais
Omniboard - Configuração - Logins
Omniboard - Configuração - Grupos e permissões
Omniboard - Incidente - Falha massiva
Omniboard - Incidente - Transferência
Omniboard - Incidente - Sincronismo de status
BM - Configuração - Conta do WhatsApp
BM - Incidente - Meio de pagamento`;

/**
 * O que a equipe já preencheu em alguns assuntos: a descrição, o checklist, o de-para (os nomes antigos do LineChat) e
 * o prazo de solução (2.4.8, em minutos úteis: o subtópico sem prazo herda o do de cima). A Infraestrutura do cliente e
 * o BM ficam sem prazo, para a prévia mostrar o "Sem prazo: o assunto selecionado não tem prazo cadastrado".
 */
export const DETALHES_DOS_ASSUNTOS: Array<{ caminho: string; descricao?: string; checklist?: string[]; dePara?: string[]; ativo?: boolean; prazo?: number }> = [
  { caminho: 'Ramal', descricao: 'Tudo do ramal: criar, configurar e quando ele para de funcionar.', prazo: 16 * 60 },
  { caminho: 'Ramal › Incidente', prazo: 8 * 60 },
  { caminho: 'Operadora', prazo: 8 * 60 },
  { caminho: 'SBC e Tronco', prazo: 8 * 60 },
  { caminho: 'LinePBX', prazo: 24 * 60 },
  { caminho: 'Filas', prazo: 16 * 60 },
  { caminho: 'FOP2', prazo: 16 * 60 },
  { caminho: 'FOP2 › Incidente › Falha massiva', prazo: 4 * 60 },
  { caminho: 'Omniboard', prazo: 16 * 60 },
  { caminho: 'Relatórios', prazo: 24 * 60 },
  { caminho: 'Equipamentos', prazo: 40 * 60 },
  {
    caminho: 'Ramal › Configuração › Criação', descricao: 'Ramal novo (um ou vários) pedido pelo cliente.',
    checklist: ['Criar o ramal no LinePBX', 'Testar ligação interna', 'Mandar o login ao cliente'], dePara: ['Ramal - Criação'],
  },
  { caminho: 'Ramal › Configuração › Identidade', descricao: 'O nome e o número que aparecem nas ligações.' },
  { caminho: 'Ramal › Configuração › Outros', dePara: ['Ramal - Configuração'] },
  {
    caminho: 'Ramal › Incidente › Sem serviço', descricao: 'O ramal não toca, não liga ou está mudo.',
    checklist: ['Conferir o registro do ramal no LinePBX', 'Pedir ao cliente para reiniciar o aparelho', 'Fazer uma ligação de teste'],
    dePara: ['LinePBX - Ramal mudo', 'Ramal - Telefone Sem Serviço'],
  },
  {
    caminho: 'Operadora › Incidente › DID de entrada', descricao: 'As ligações para o número do cliente não chegam.',
    checklist: ['Ligar para o número do cliente', 'Conferir a rota de entrada no SBC', 'Abrir o protocolo na operadora'], dePara: ['Tronco - Queda'],
  },
  { caminho: 'SBC e Tronco › Configuração › Rota de entrada', dePara: ['Tronco - Configuração Rota de Entrada/Saída'] },
  {
    caminho: 'LinePBX › Configuração › URA', descricao: 'Os áudios e os menus da URA.',
    checklist: ['Receber o áudio do cliente', 'Subir o áudio no LinePBX', 'Ligar para a URA e ouvir'], dePara: ['URA - Ajuste'],
  },
  { caminho: 'Filas › Configuração › Geral', dePara: ['LinePBX - Fila - Configuração'] },
  { caminho: 'Filas › Incidente › Distribuição de atendimentos', dePara: ['LinePBX - Fila - Falha'] },
  { caminho: 'FOP2 › Incidente › Erro de pausa', dePara: ['LinePBX Web - Erro Pausa'] },
  { caminho: 'Omniboard › Configuração › Credenciais', dePara: ['Omniboard - configuração'] },
  { caminho: 'Relatórios › LineReports › Erro de visualização', dePara: ['Relatórios - Ajuste'] },
  { caminho: 'Infraestrutura do cliente', descricao: 'Rede, energia e aparelhos do próprio cliente (não é falha da Ingline).' },
  { caminho: 'Infraestrutura do cliente › Rede › Interna', dePara: ['Falha Infraestrutura Cliente'] },
  { caminho: 'Fortics › Solicitação', descricao: 'A Fortics é legado: só para os clientes antigos.', ativo: false },
];

// =====================================================================
//  OS CAMPOS DE CADA PAINEL (Ajustes › Campos)
// =====================================================================

/**
 * O Desenvolvimento não usa assunto nem operadora (o pedido do Luan na prévia: "pode ter algum painel
 * que não tenha assuntos e sim outro campo personalizado"): no lugar, o Sistema (obrigatório para abrir),
 * a Versão publicada (pedida para entrar em Entregue), a Previsão de entrega e o Como reproduzir. O
 * Suporte usa todos os do sistema e ganhou a Responsabilidade (de quem era a falha, para os relatórios).
 */
export const DESLIGADOS_NO_DESENVOLVIMENTO = ['assunto', 'alcance', 'operadoras'] as const;
/** O Suporte usa todos, menos o alcance ("não precisa desse alcance por enquanto", o Luan na prévia). */
export const DESLIGADOS_NO_SUPORTE = ['alcance'] as const;
export const CAMPOS_DE_EXEMPLO: Array<{
  painel: 'SUP' | 'DEV'; nome: string; tipo: 'texto' | 'texto_longo' | 'numero' | 'data' | 'sim_nao' | 'lista' | 'lista_varios';
  dica?: string; opcoes?: string[]; paraAbrir?: boolean; etapas?: ChaveEtapa[];
}> = [
  {
    painel: 'SUP', nome: 'Responsabilidade', tipo: 'lista', opcoes: ['Ingline', 'Cliente', 'Operadora', 'Fornecedor'],
    dica: 'De quem era a falha (para os relatórios).',
  },
  {
    painel: 'DEV', nome: 'Sistema', tipo: 'lista', paraAbrir: true, opcoes: ['LinePBX', 'LineChat', 'LineReports', 'Gestor', 'Integrações e n8n', 'Servidores'],
    dica: 'Onde está o que precisa de programação.',
  },
  { painel: 'DEV', nome: 'Como reproduzir', tipo: 'texto_longo', dica: 'os passos para ver o problema acontecer' },
  { painel: 'DEV', nome: 'Versão publicada', tipo: 'texto', etapas: ['entregue'], dica: 'A versão em que a correção ou a melhoria foi publicada.' },
  { painel: 'DEV', nome: 'Previsão de entrega', tipo: 'data' },
];

// =====================================================================
//  OS AGENDADOS
// =====================================================================

export type ChaveEtapa = 'novo' | 'n1' | 'n2' | 'n3' | 'dev' | 'observacao' | 'resolvido' | 'fechado' | 'analise' | 'desenvolvimento' | 'teste' | 'entregue';

export type AgendadoDeExemplo = {
  chave: string; titulo: string; relato: string; cliente: string | null; responsavel: Pessoa | null; prioridade: Prioridade | null;
  checklist: string[]; regra: RegraAgendado;
  /** já rodou (na última vez que a regra mandava): o chamado dele está entre os exemplos */
  rodou: boolean;
};

export const AGENDADOS_DE_EXEMPLO: AgendadoDeExemplo[] = [
  {
    chave: 'dids', titulo: 'Verificar os DIDs em uso', cliente: 'VoiceNet', responsavel: 'lucio', prioridade: 'baixa',
    relato: 'Todo mês: conferir os DIDs alocados contra o uso de verdade e a fatura da Algar e da VC1.',
    checklist: ['Exportar a lista de DIDs em uso', 'Conferir com a fatura das operadoras', 'Liberar os DIDs sem uso'],
    regra: { frequencia: 'mensal', hora: '09:00', dias: [], diaDoMes: 15, data: null, soDiasDeAtendimento: false },
    rodou: false,
  },
  {
    chave: 'backups', titulo: 'Conferir os backups dos PABX', cliente: 'Ingline Systems', responsavel: 'lucio', prioridade: null,
    relato: 'Rotina de toda segunda: conferir se o backup de cada PABX rodou na última semana e testar a restauração de um deles.',
    checklist: ['Abrir o painel de backups', 'Conferir o backup de cada PABX', 'Testar a restauração de um backup', 'Anotar os que falharam'],
    regra: { frequencia: 'semanal', hora: '08:30', dias: [1], diaDoMes: null, data: null, soDiasDeAtendimento: false },
    rodou: true,
  },
];

// =====================================================================
//  OS CHAMADOS
// =====================================================================

/** o nome, o WhatsApp e (2.3, opcional) o e-mail */
export type Contato = [nome: string | null, telefone: string, email?: string];

/** Os campos do chamado pelos nomes que a pessoa vê (o cliente, o caminho do assunto, o código do produto…). */
export type DadosDoExemplo = {
  titulo?: string; tipoChamado?: TipoChamado; relato?: string; descricao?: string; cliente?: string; contato?: Contato; sessao?: string;
  /** os outros contatos e as outras conversas (2.2) */
  outrosContatos?: Contato[]; outrasSessoes?: string[];
  assunto?: string; tipo?: string; gravidade?: Gravidade; alcance?: Alcance; prioridade?: Prioridade; motivoPrioridade?: string;
  produtos?: string[]; operadoras?: string[]; etiquetas?: string[]; responsavel?: Pessoa;
  /** os campos do painel, pelo nome do campo e da opção ({ Sistema: 'LineReports' }) */
  campos?: Record<string, string | number | boolean | string[]>;
  /** a chave de outro exemplo */
  pai?: string; incidentes?: string[];
  /**
   * O que a IA "leu" na conversa do robô e sugeriu (só na prévia, que não tem IA de verdade): a
   * conversa inteira do WhatsApp não mora na prévia, então a sugestão vem escrita aqui, como uma IA
   * responderia. Os caminhos de assunto e os produtos precisam existir (o `lerSugestaoDaIa` confere).
   */
  ia?: IaDoExemplo;
};
export type IaDoExemplo = {
  titulo: string; relato: string; descricao: string; assunto: string; tipo: string; gravidade: Gravidade | ''; alcance: Alcance | '';
  produtos: string[]; etiquetas: string[]; resumo: string;
  /** quantas letras tinha a conversa (a conta do uso do mês) */
  letras: number;
};
export type DadosAlterarExemplo = Omit<DadosDoExemplo, 'tipoChamado' | 'sessao' | 'pai' | 'incidentes'> & {
  solucao?: string; causa?: string; contorno?: string; validacao?: string;
};

/**
 * Um passo da história. `aos`: minutos de atendimento depois da abertura. Nos textos, `{#chave}` vira o
 * código do chamado de exemplo com essa chave, e `{LC}` vira um card antigo da cópia do LineChat da prévia.
 */
export type Passo =
  | { aos: number; faz: 'assumir'; por: Pessoa }
  | { aos: number; faz: 'mover'; para: ChaveEtapa; por: Pessoa; motivo?: string; responsavel?: Pessoa | null }
  | { aos: number; faz: 'alterar'; por: Pessoa; dados: DadosAlterarExemplo }
  | { aos: number; faz: 'anotar'; por: Pessoa; texto: string; foto?: string }
  | { aos: number; faz: 'esperar'; por: Pessoa; tipo: 'cliente' | 'operadora' | null; motivo?: string }
  | { aos: number; faz: 'tempo'; por: Pessoa; minutos: number; nota?: string }
  | { aos: number; faz: 'marcar'; por: Pessoa; quantos: number }
  | { aos: number; faz: 'operadora'; por: Pessoa; operadora: string; protocolo: string; cobrarACadaHoras?: number; prometidoEmHoras?: number; nota?: string }
  | { aos: number; faz: 'cobrar' | 'fecharProtocolo'; por: Pessoa; texto: string }
  | { aos: number; faz: 'avisarCliente'; por: Pessoa; texto: string }
  | { aos: number; faz: 'ligar'; por: Pessoa; com: string; tipo: TipoLigacaoChamado }
  | { aos: number; faz: 'observar'; por: Pessoa }
  /** o cliente escreveu no WhatsApp que não resolveu, e o atendente reabriu */
  | { aos: number; faz: 'reabrir'; por: Pessoa; motivo: string }
  /** o botão da NIA (2.1): a pessoa pede, e a NIA de exemplo responde em seguida (o título, a descrição e as anotações) */
  | { aos: number; faz: 'nia'; por: Pessoa }
  /** o portal do cliente (2.5): a equipe responde ao cliente pela ficha, e o cliente escreve por lá */
  | { aos: number; faz: 'responderNoPortal'; por: Pessoa; texto: string }
  | { aos: number; faz: 'escreverNoPortal'; texto: string };

export type Exemplo = {
  chave: string;
  painel: 'SUP' | 'DEV';
  /** há quantos minutos de atendimento foi aberto; `agendado` = na última vez em que o agendado rodou */
  idade: number | { agendado: string };
  /**
   * quem abriu: uma pessoa, o robô do LineChat (com a chave de API), o agendado (o próprio Gestor) ou o cliente, pelo portal
   * (2.5: a pessoa do `LOGIN_DO_PORTAL_DE_EXEMPLO`; o primeiro produto e o telefone do contato vão no pedido)
   */
  abre: Pessoa | 'robo' | 'agendado' | 'portal';
  dados: DadosDoExemplo;
  passos?: Passo[];
};

// os contatos dos clientes (os telefones são fictícios); o cargo de cada um mora na aba Contatos do cliente
const MARIA: Contato = ['Maria Souza', '(71) 99999-2010'];
const JULIANA: Contato = ['Juliana Prates', '(71) 99999-2030'];
const CARLOS: Contato = ['Carlos Menezes', '(71) 99999-3321'];
const RENATA: Contato = ['Renata Lopes', '(71) 99999-4455'];
const FABIO: Contato = ['Dr. Fábio Nunes', '(71) 99999-4566'];
const RICARDO_ROBO: Contato = ['Ricardo Prado', '(71) 99999-5566'];
const FERNANDA: Contato = ['Fernanda Rocha', '(71) 99999-6677'];
const ANTONIO: Contato = ['Antônio Reis', '(71) 99999-7788'];
const SERGIO: Contato = ['Sérgio Almeida', '(71) 99999-8899'];
const PAULO: Contato = ['Eng. Paulo Matos', '(71) 99999-9900'];
const PATRICIA: Contato = ['Patrícia Gomes', '(71) 99999-0011'];
const JOANA_ROBO: Contato = ['Joana Silva', '(71) 99999-1122'];
const RAFAEL: Contato = ['Rafael (não disse a empresa)', '(71) 99999-2233'];

const AURORA = 'Clínica Aurora';
const NORTE = 'Distribuidora Norte';
const HOSPITAL = 'Hospital Vale Verde';
const BOMPRECO = 'Supermercado Bom Preço';
const EXAME = 'Laboratório Exame Certo';
const HORIZONTE = 'Construtora Horizonte';
const VIVERBEM = 'Home Care Viver Bem';

/**
 * Os contatos dos clientes (a aba Contatos, 2.0, o pedido do Luan na prévia): os mesmos dos chamados de
 * exemplo, com o cargo. Os do robô (Ricardo, Joana, Rafael) ficam de fora: o robô abre sem saber o
 * cliente. Uma ex-recepcionista desativada, para a tela ter o exemplo. Os e-mails são de exemplo.
 */
/**
 * As cores das etiquetas dos exemplos (2.0, o pedido do Luan na prévia: escolher a cor ao criar). As que
 * não estão aqui nasceram cinza nos chamados (como as do robô).
 */
export const CORES_DAS_ETIQUETAS: Array<[string, CorEtiqueta]> = [
  ['urgente', 'bad'], ['vip', 'amarelo'], ['algar', 'roxo'], ['reincidente', 'signal'], ['fop2', 'turquesa'], ['whatsapp', 'ok'], ['ramal', 'accent'],
  ['casa de apoio', 'rosa'],
  // as da NIA (2.1), com as cores do Helena: o botão da ficha põe a de pedir; o fluxo do n8n troca pela de pronto ou de erro
  ['NIA - PREENCHER', 'roxo'], ['NIA - CONCLUIDO', 'ok'], ['NIA - ERRO', 'bad'],
];

export const CONTATOS_DOS_CLIENTES: Array<{ cliente: string; contato: Contato; cargo: string; email?: string; ativo?: boolean }> = [
  { cliente: AURORA, contato: MARIA, cargo: 'Recepção', email: 'recepcao@aurora.exemplo.com.br' },
  { cliente: AURORA, contato: JULIANA, cargo: 'Gerência' },
  { cliente: AURORA, contato: ['Lúcia Ramos', '(71) 99999-2099'], cargo: 'Recepção', ativo: false },
  { cliente: NORTE, contato: CARLOS, cargo: 'TI', email: 'carlos@norte.exemplo.com.br' },
  { cliente: HOSPITAL, contato: RENATA, cargo: 'TI' },
  { cliente: HOSPITAL, contato: FABIO, cargo: 'Diretoria' },
  { cliente: BOMPRECO, contato: FERNANDA, cargo: 'Administrativo' },
  { cliente: BOMPRECO, contato: ANTONIO, cargo: 'Gerência' },
  { cliente: EXAME, contato: SERGIO, cargo: 'TI' },
  // o cargo é um da lista (2.0.2, Administração › Catálogos); o do Paulo ficou fora dela, para a prévia mostrar o de antes
  { cliente: HORIZONTE, contato: PAULO, cargo: 'Engenharia' },
  { cliente: VIVERBEM, contato: PATRICIA, cargo: 'Gerência' },
];

/**
 * Os chamados, do mais antigo para o mais novo. O número de cada um sai da ordem em que foram abertos:
 * os 16 primeiros (fechados há duas a quatro semanas) são sempre SUP-1 a SUP-16 — o SUP-7 é o ramal da
 * recepção da Clínica Aurora que volta a falhar no fim da lista ("igual ao SUP-7"). Os mais novos podem
 * trocar de lugar com o chamado do agendado de segunda, conforme o dia em que a prévia é aberta.
 */
export const EXEMPLOS: Exemplo[] = [
  // ------------------------------------------------------------------
  //  Fechados nas últimas semanas
  // ------------------------------------------------------------------
  {
    chave: 'gravacoes', painel: 'SUP', idade: 11400, abre: 'lucio',
    dados: {
      titulo: 'Gravações de ontem não aparecem no LineReports', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata (TI) disse que as gravações das ligações de ontem à tarde não aparecem na busca do LineReports. As de hoje aparecem.',
      assunto: 'Relatórios › LineReports › Erro de visualização', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor',
      produtos: ['linereports', 'linepbx'], etiquetas: ['gravação'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'lucio' },
      { aos: 50, faz: 'anotar', por: 'lucio', texto: 'As gravações estão no servidor; a indexação do LineReports parou às 22h. Rodei a indexação de novo.' },
      { aos: 80, faz: 'tempo', por: 'lucio', minutos: 35, nota: 'Indexação das gravações' },
      {
        aos: 95, faz: 'alterar', por: 'lucio', dados: {
          solucao: 'Rodamos de novo a indexação das gravações do dia: as 214 gravações apareceram na busca.',
          causa: 'A tarefa noturna de indexação do LineReports travou por falta de espaço em disco.',
        },
      },
      // o cliente não respondeu: o relógio fecha sozinho depois de 3 dias úteis
      { aos: 100, faz: 'mover', para: 'resolvido', por: 'lucio' },
    ],
  },
  {
    chave: 'ramais-cd', painel: 'SUP', idade: 11100, abre: 'marina',
    dados: {
      titulo: 'Criar 4 ramais para o CD de Feira de Santana', cliente: NORTE, contato: CARLOS,
      relato: 'O Carlos pediu 4 ramais para a equipe nova do CD de Feira de Santana: Ana, Bruno, Caio e Débora.',
      assunto: 'Ramal › Configuração › Criação', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'setor',
      produtos: ['linepbx'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'marina' },
      { aos: 60, faz: 'marcar', por: 'marina', quantos: 1 },
      { aos: 75, faz: 'marcar', por: 'marina', quantos: 1 },
      { aos: 90, faz: 'tempo', por: 'marina', minutos: 45, nota: 'Criação e teste dos 4 ramais' },
      { aos: 120, faz: 'marcar', por: 'marina', quantos: 1 },
      {
        aos: 125, faz: 'alterar', por: 'marina', dados: {
          solucao: 'Criamos os ramais 4101 a 4104 com os nomes da equipe do CD e mandamos os logins por e-mail ao Carlos.',
          causa: 'Pedido do cliente: equipe nova no CD de Feira de Santana.',
        },
      },
      { aos: 130, faz: 'mover', para: 'resolvido', por: 'marina' },
      { aos: 400, faz: 'mover', para: 'fechado', por: 'marina' },
    ],
  },
  {
    chave: 'ura-outubro', painel: 'SUP', idade: 10800, abre: 'camila',
    dados: {
      titulo: 'Trocar o áudio da URA (campanha do mês)', cliente: BOMPRECO, contato: FERNANDA,
      relato: 'A Fernanda mandou o áudio novo da URA com a campanha do mês. Quer no ar a partir de segunda.',
      assunto: 'LinePBX › Configuração › URA', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'empresa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'camila' },
      { aos: 30, faz: 'anotar', por: 'camila', texto: 'Áudio recebido por e-mail (MP3, 42 s). Converti para o formato da URA.' },
      { aos: 40, faz: 'marcar', por: 'camila', quantos: 2 },
      { aos: 60, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 62, faz: 'alterar', por: 'camila', dados: { solucao: 'Subimos o áudio novo na URA principal e ouvimos a ligação de teste.', causa: 'Pedido do cliente: campanha do mês.' } },
      { aos: 65, faz: 'mover', para: 'resolvido', por: 'camila' },
      { aos: 300, faz: 'mover', para: 'fechado', por: 'camila' },
    ],
  },
  {
    chave: 'fop2-desligados', painel: 'SUP', idade: 10200, abre: 'marina',
    dados: {
      titulo: 'FOP2 mostra todos os ramais como desligados', cliente: AURORA, contato: JULIANA,
      relato: 'Depois da atualização de ontem, o painel do FOP2 da recepção mostra todos os ramais como desligados, mas as ligações funcionam.',
      assunto: 'FOP2 › Incidente › Falha massiva', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linepbx'], etiquetas: ['fop2'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'marina' },
      { aos: 25, faz: 'anotar', por: 'marina', texto: 'Reiniciei o FOP2 pelo painel e não voltou.' },
      { aos: 40, faz: 'mover', para: 'n2', por: 'marina', motivo: 'Precisa olhar os logs do servidor do FOP2 (o N1 não tem acesso)' },
      { aos: 43, faz: 'assumir', por: 'bruno' },
      { aos: 120, faz: 'anotar', por: 'bruno', texto: 'O FOP2 perdeu a conexão com o Asterisk depois da atualização: a senha do usuário de controle mudou.' },
      { aos: 140, faz: 'tempo', por: 'bruno', minutos: 40, nota: 'Análise dos logs e ajuste da senha do AMI' },
      {
        aos: 150, faz: 'alterar', por: 'bruno', dados: {
          solucao: 'Atualizamos a senha do usuário de controle (AMI) no FOP2 e reiniciamos o serviço: os ramais voltaram a aparecer.',
          causa: 'A atualização do LinePBX trocou a senha do usuário de controle que o FOP2 usa.',
        },
      },
      // também fecha sozinho
      { aos: 155, faz: 'mover', para: 'resolvido', por: 'bruno' },
    ],
  },
  {
    chave: 'whatsapp-meta', painel: 'SUP', idade: 9900, abre: 'camila',
    dados: {
      titulo: 'WhatsApp oficial parou de enviar mensagens', cliente: VIVERBEM, contato: PATRICIA,
      relato: 'Desde as 10h nenhuma mensagem sai pelo WhatsApp oficial; o LineChat mostra erro de pagamento.',
      assunto: 'BM › Incidente › Meio de pagamento', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'empresa', produtos: ['linechat'], etiquetas: ['whatsapp', 'meta'],
    },
    passos: [
      { aos: 2, faz: 'assumir', por: 'camila' },
      { aos: 10, faz: 'anotar', por: 'camila', texto: 'O Business Manager mostra "pagamento recusado". Pedi à Patrícia para conferir o cartão cadastrado na Meta.' },
      { aos: 12, faz: 'esperar', por: 'camila', tipo: 'cliente', motivo: 'A Patrícia vai atualizar o cartão na Meta' },
      { aos: 90, faz: 'esperar', por: 'camila', tipo: null },
      { aos: 95, faz: 'anotar', por: 'camila', texto: 'Cartão atualizado; as mensagens voltaram a sair às 11h40.' },
      {
        aos: 100, faz: 'alterar', por: 'camila', dados: {
          solucao: 'O cliente atualizou o cartão de crédito no Business Manager da Meta; os envios voltaram.',
          causa: 'O cartão cadastrado na Meta venceu e a cobrança das conversas foi recusada.',
        },
      },
      { aos: 105, faz: 'mover', para: 'resolvido', por: 'camila' },
      { aos: 200, faz: 'mover', para: 'fechado', por: 'camila' },
    ],
  },
  {
    chave: 'fila-agente-nova', painel: 'SUP', idade: 9600, abre: 'lucio',
    dados: {
      titulo: 'Agente nova não recebe ligações da fila da recepção', cliente: EXAME, contato: SERGIO,
      relato: 'O Sérgio disse que a atendente nova (ramal 2045) entra na fila, mas não recebe nenhuma ligação.',
      assunto: 'Filas › Configuração › Agentes', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'pessoa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 6, faz: 'assumir', por: 'lucio' },
      { aos: 20, faz: 'anotar', por: 'lucio', texto: 'O ramal 2045 estava na fila com penalidade 5: só recebia quando todos os outros estavam ocupados.' },
      { aos: 25, faz: 'tempo', por: 'lucio', minutos: 15 },
      { aos: 28, faz: 'alterar', por: 'lucio', dados: { solucao: 'Tiramos a penalidade do ramal 2045 na fila da recepção.', causa: 'O ramal novo foi copiado de um agente de reserva, com penalidade.' } },
      { aos: 30, faz: 'mover', para: 'resolvido', por: 'lucio' },
      { aos: 250, faz: 'mover', para: 'fechado', por: 'lucio' },
    ],
  },
  {
    // o SUP-7: volta a falhar no fim da lista ("igual ao SUP-7")
    chave: 'ramal-2010', painel: 'SUP', idade: 9300, abre: 'marina',
    dados: {
      titulo: 'Ramal 2010 da recepção sem áudio', cliente: AURORA, contato: MARIA,
      relato: 'A Maria (recepção) diz que o ramal 2010 não dá áudio: ela atende e ninguém escuta nada dos dois lados.',
      assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'pessoa', produtos: ['linepbx'], etiquetas: ['ramal'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'marina' },
      { aos: 15, faz: 'marcar', por: 'marina', quantos: 1 },
      { aos: 30, faz: 'marcar', por: 'marina', quantos: 1 },
      { aos: 40, faz: 'anotar', por: 'marina', texto: 'Foto do aparelho que a Maria mandou: o cabo de rede estava solto atrás do telefone.', foto: 'foto-do-aparelho-ramal-2010.jpg' },
      { aos: 55, faz: 'marcar', por: 'marina', quantos: 1 },
      { aos: 58, faz: 'tempo', por: 'marina', minutos: 30, nota: 'Acompanhamento com a recepção' },
      {
        aos: 60, faz: 'alterar', por: 'marina', dados: {
          solucao: 'Reconfiguramos o ramal 2010 e o cabo de rede do aparelho foi trocado; ligação de teste com áudio dos dois lados.',
          causa: 'Cabo de rede do aparelho com mau contato.',
        },
      },
      { aos: 62, faz: 'mover', para: 'resolvido', por: 'marina' },
      { aos: 180, faz: 'mover', para: 'fechado', por: 'marina' },
    ],
  },
  {
    // aberto pelo robô do LineChat: o telefone ainda não era conhecido, então o cliente veio em branco
    chave: 'relatorio-mes', painel: 'SUP', idade: 9000, abre: 'robo',
    dados: {
      titulo: 'Relatório de atendimentos do WhatsApp do mês passado', contato: RICARDO_ROBO, sessao: '4d1c8a20-7b3e-4f51-9a6c-2e8b5d07c311',
      relato: 'Cliente pelo WhatsApp: "Bom dia! Preciso do relatório dos atendimentos do WhatsApp do mês passado para a reunião de sócios."',
    },
    passos: [
      { aos: 9, faz: 'assumir', por: 'camila' },
      {
        aos: 10, faz: 'alterar', por: 'camila', dados: {
          cliente: 'Escritório Prado & Lima', contato: ['Dr. Ricardo Prado', '(71) 99999-5566'], assunto: 'Relatórios › LineChat › Solicitação',
          tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'pessoa', produtos: ['linechat'],
        },
      },
      { aos: 11, faz: 'mover', para: 'n1', por: 'camila' },
      { aos: 60, faz: 'anotar', por: 'camila', texto: 'Relatório exportado do LineChat (PDF) e enviado ao Dr. Ricardo por e-mail.' },
      { aos: 62, faz: 'avisarCliente', por: 'camila', texto: 'Mandamos o relatório para o seu e-mail. Qualquer dúvida, é só chamar por aqui.' },
      { aos: 65, faz: 'alterar', por: 'camila', dados: { solucao: 'Exportamos o relatório de atendimentos do mês e enviamos por e-mail.', causa: 'Pedido do cliente.' } },
      { aos: 66, faz: 'mover', para: 'resolvido', por: 'camila' },
      { aos: 300, faz: 'mover', para: 'fechado', por: 'camila' },
    ],
  },
  {
    chave: 'headset-chiado', painel: 'SUP', idade: 8700, abre: 'lucio',
    dados: {
      titulo: 'Headset do call center com chiado', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata avisou que um headset do call center está com chiado alto; a atendente não consegue trabalhar com ele.',
      assunto: 'Equipamentos › Solicitação › Troca', tipo: 'Incidente', gravidade: 'performance', alcance: 'pessoa', produtos: ['equipamentos'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'lucio' },
      { aos: 45, faz: 'anotar', por: 'lucio', texto: 'Foto do aparelho: o fio do microfone está descascado perto do conector.', foto: 'foto-do-headset.jpg' },
      { aos: 120, faz: 'anotar', por: 'lucio', texto: 'Levei um headset novo do estoque e trouxe o com defeito (as movimentações estão no Inventário).' },
      { aos: 125, faz: 'tempo', por: 'lucio', minutos: 60, nota: 'Visita ao hospital para a troca' },
      { aos: 130, faz: 'alterar', por: 'lucio', dados: { solucao: 'Trocamos o headset por um novo do estoque; o com defeito voltou para avaliação.', causa: 'Fio do microfone danificado.' } },
      { aos: 135, faz: 'mover', para: 'resolvido', por: 'lucio' },
      { aos: 200, faz: 'mover', para: 'fechado', por: 'lucio' },
    ],
  },
  {
    chave: 'eco-celular', painel: 'SUP', idade: 8400, abre: 'lucio',
    dados: {
      titulo: 'Ligações para celular com eco', cliente: HORIZONTE, contato: PAULO,
      relato: 'O Eng. Paulo diz que todas as ligações da construtora para celular estão com eco desde ontem; para fixo está normal.',
      assunto: 'SBC e Tronco › Configuração › Rota de saída', tipo: 'Incidente', gravidade: 'performance', alcance: 'empresa', produtos: ['voicenet'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'lucio' },
      { aos: 25, faz: 'anotar', por: 'lucio', texto: 'Testei para dois celulares: eco forte do nosso lado. Para fixo, normal.' },
      { aos: 35, faz: 'mover', para: 'n2', por: 'lucio', motivo: 'Precisa ajustar o codec no SBC (o N1 não tem acesso)' },
      { aos: 38, faz: 'assumir', por: 'bruno' },
      { aos: 90, faz: 'anotar', por: 'bruno', texto: 'A rota de saída para celular estava com G.729 e transcodificação dupla no SBC.' },
      { aos: 110, faz: 'tempo', por: 'bruno', minutos: 50, nota: 'Ajuste da rota de saída no SBC' },
      {
        aos: 115, faz: 'alterar', por: 'bruno', dados: {
          solucao: 'Trocamos o codec da rota de saída para G.711 e tiramos a transcodificação dupla no SBC.',
          causa: 'Codec G.729 com transcodificação dupla na rota de saída para celular.',
        },
      },
      { aos: 120, faz: 'mover', para: 'resolvido', por: 'bruno' },
      { aos: 400, faz: 'mover', para: 'fechado', por: 'bruno' },
    ],
  },
  {
    chave: 'loja-sem-energia', painel: 'SUP', idade: 7800, abre: 'marina',
    dados: {
      titulo: 'Telefones da Loja Simões Filho sem sinal', cliente: BOMPRECO, contato: ANTONIO,
      relato: 'O Antônio (gerente da Loja Simões Filho) diz que nenhum telefone da loja funciona desde cedo.',
      assunto: 'Infraestrutura do cliente › Rede › Energia', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'marina' },
      { aos: 20, faz: 'anotar', por: 'marina', texto: 'Nenhum ramal da loja está registrado. O Antônio disse que houve queda de luz de madrugada.' },
      { aos: 22, faz: 'esperar', por: 'marina', tipo: 'cliente', motivo: 'O cliente vai chamar o eletricista para olhar o rack' },
      { aos: 200, faz: 'esperar', por: 'marina', tipo: null },
      { aos: 205, faz: 'anotar', por: 'marina', texto: 'A energia do rack voltou; os 6 ramais registraram sozinhos.' },
      {
        aos: 210, faz: 'alterar', por: 'marina', dados: {
          solucao: 'Depois que a energia do rack voltou, os telefones registraram sozinhos; ligações de teste ok.',
          causa: 'Queda de energia no rack da loja (disjuntor desarmado).',
        },
      },
      { aos: 212, faz: 'mover', para: 'resolvido', por: 'marina' },
      { aos: 500, faz: 'mover', para: 'fechado', por: 'marina' },
    ],
  },
  {
    // a trajetória inteira: N1 → N2 → N3
    chave: 'omniboard-status', painel: 'SUP', idade: 7200, abre: 'camila',
    dados: {
      titulo: 'Status das agentes não sincroniza no Omniboard', cliente: NORTE, contato: CARLOS,
      relato: 'O Carlos diz que no Omniboard as agentes aparecem como livres mesmo em ligação, e a distribuição está errada.',
      assunto: 'Omniboard › Incidente › Sincronismo de status', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linepbx', 'linechat'], etiquetas: ['omniboard'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'camila' },
      { aos: 30, faz: 'anotar', por: 'camila', texto: 'Reiniciei a sessão das agentes; o status volta a errar depois de alguns minutos.' },
      { aos: 40, faz: 'mover', para: 'n2', por: 'camila', motivo: 'Precisa de acesso ao servidor do Omniboard', responsavel: 'lucio' },
      { aos: 150, faz: 'anotar', por: 'lucio', texto: 'O serviço de eventos do Omniboard está atrasando 2 a 3 minutos: a fila de eventos no banco está enorme.' },
      { aos: 170, faz: 'mover', para: 'n3', por: 'lucio', motivo: 'Precisa limpar e ajustar o banco do Omniboard (só o N3 tem acesso)', responsavel: 'luan' },
      { aos: 330, faz: 'anotar', por: 'luan', texto: 'Limpei a fila de eventos antigos e criei o índice que faltava: o atraso caiu para menos de 1 segundo.' },
      { aos: 340, faz: 'tempo', por: 'luan', minutos: 90, nota: 'Ajuste no banco do Omniboard' },
      {
        aos: 345, faz: 'alterar', por: 'luan', dados: {
          solucao: 'Limpamos a fila de eventos antigos e criamos o índice que faltava no banco do Omniboard; o status voltou a sincronizar na hora.',
          causa: 'Fila de eventos sem limpeza e sem índice: o Omniboard atrasava a leitura do status.',
        },
      },
      { aos: 350, faz: 'mover', para: 'resolvido', por: 'luan' },
      { aos: 700, faz: 'mover', para: 'fechado', por: 'camila' },
    ],
  },
  {
    chave: 'horario-feriado', painel: 'SUP', idade: 6600, abre: 'lucio',
    dados: {
      titulo: 'Horário especial para o feriado', cliente: EXAME, contato: SERGIO,
      relato: 'O Sérgio pediu para o laboratório atender só meio período na véspera do feriado e ficar fechado no feriado, com a mensagem gravada.',
      assunto: 'LinePBX › Configuração › Horários de funcionamento', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'empresa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 8, faz: 'assumir', por: 'lucio' },
      { aos: 40, faz: 'tempo', por: 'lucio', minutos: 20 },
      { aos: 45, faz: 'alterar', por: 'lucio', dados: { solucao: 'Cadastramos o horário especial e a mensagem de feriado na URA; testamos com o relógio adiantado.', causa: 'Pedido do cliente para o feriado.' } },
      { aos: 50, faz: 'mover', para: 'resolvido', por: 'lucio' },
      { aos: 52, faz: 'avisarCliente', por: 'lucio', texto: 'O horário do feriado já está configurado: na véspera, o atendimento vai até as 12h; no feriado, toca a mensagem gravada.' },
      { aos: 300, faz: 'mover', para: 'fechado', por: 'lucio' },
    ],
  },
  {
    // o pai do Suporte com o filho no Desenvolvimento (os dois já fechados: o pai fechou depois do filho)
    chave: 'exportacao-lr', painel: 'SUP', idade: 6300, abre: 'lucio',
    dados: {
      titulo: 'Exportação do LineReports dá erro com mais de 10 mil ligações', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata tenta exportar o relatório de ligações do mês e a tela fica carregando até dar erro. Com uma semana só, funciona.',
      assunto: 'Relatórios › LineReports › Erro de exportação', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linereports'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'lucio' },
      { aos: 160, faz: 'anotar', por: 'lucio', texto: 'Reproduzi: acima de 10 mil linhas a exportação estoura o tempo. Abri o {#dev-exportacao-lr} no Desenvolvimento; enquanto isso, a Renata exporta semana a semana.' },
      { aos: 165, faz: 'alterar', por: 'lucio', dados: { contorno: 'Exportar o relatório semana a semana até a correção.' } },
      {
        aos: 1250, faz: 'alterar', por: 'lucio', dados: {
          solucao: 'A correção da exportação (no {#dev-exportacao-lr}) foi publicada; exportamos o mês inteiro com a Renata.',
          causa: 'A exportação montava o arquivo inteiro na memória e estourava o tempo acima de 10 mil linhas.',
          campos: { Responsabilidade: 'Ingline' },
        },
      },
      { aos: 1260, faz: 'mover', para: 'resolvido', por: 'lucio' },
      { aos: 1500, faz: 'mover', para: 'fechado', por: 'lucio' },
    ],
  },
  {
    chave: 'dev-exportacao-lr', painel: 'DEV', idade: 6150, abre: 'lucio',
    dados: {
      titulo: 'Corrigir a exportação de relatórios grandes no LineReports', pai: 'exportacao-lr', responsavel: 'diego',
      relato: 'Vem do {#exportacao-lr}: acima de 10 mil ligações a exportação do LineReports estoura o tempo e não baixa nada.',
      tipo: 'Correção', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linereports'],
      campos: {
        Sistema: 'LineReports',
        'Como reproduzir': '1. Abrir o relatório de ligações do Hospital\n2. Escolher o mês inteiro (85 mil ligações)\n3. Exportar: depois de uns 2 minutos, a tela mostra o erro',
      },
    },
    passos: [
      { aos: 20, faz: 'assumir', por: 'diego' },
      { aos: 120, faz: 'anotar', por: 'diego', texto: 'O relatório monta o arquivo inteiro na memória. Vou mudar para gerar em partes.' },
      { aos: 125, faz: 'mover', para: 'desenvolvimento', por: 'diego' },
      { aos: 600, faz: 'mover', para: 'teste', por: 'diego' },
      { aos: 700, faz: 'anotar', por: 'diego', texto: 'Testado com 85 mil ligações do Hospital: exportou em 40 segundos.' },
      { aos: 720, faz: 'alterar', por: 'diego', dados: { solucao: 'A exportação passou a gerar o arquivo em partes (streaming); testada com 85 mil linhas.', campos: { 'Versão publicada': 'LineReports 4.2.1' } } },
      { aos: 725, faz: 'mover', para: 'entregue', por: 'diego' },
      { aos: 1050, faz: 'mover', para: 'fechado', por: 'diego' },
    ],
  },
  {
    // pelo robô: o telefone da Patrícia já era conhecido, então o cliente veio preenchido sozinho
    chave: 'ramal-plantao', painel: 'SUP', idade: 6000, abre: 'robo',
    dados: {
      titulo: 'Ramal do plantão não funciona', contato: ['Patrícia Gomes', '(71) 99999-0011'], sessao: '9b27e5d4-1f6a-4c08-b3d2-7a5e91c04f86',
      relato: 'Cliente pelo WhatsApp: "O ramal da enfermeira de plantão (305) não está funcionando, não dá sinal."',
    },
    passos: [
      { aos: 7, faz: 'assumir', por: 'camila' },
      { aos: 9, faz: 'alterar', por: 'camila', dados: { assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'pessoa', produtos: ['linepbx'] } },
      { aos: 40, faz: 'anotar', por: 'camila', texto: 'O ramal 305 não registra desde a troca do roteador da casa de apoio.' },
      { aos: 41, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 60, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 70, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 75, faz: 'alterar', por: 'camila', dados: { solucao: 'O aparelho estava com IP fixo da faixa antiga; voltamos para DHCP e o ramal registrou.', causa: 'A troca do roteador do cliente mudou a faixa de IP da rede.', campos: { Responsabilidade: 'Cliente' } } },
      { aos: 78, faz: 'mover', para: 'resolvido', por: 'camila' },
      { aos: 82, faz: 'avisarCliente', por: 'camila', texto: 'O ramal 305 voltou a funcionar. Pode testar e nos avisar?' },
      { aos: 260, faz: 'mover', para: 'fechado', por: 'camila' },
    ],
  },
  {
    // o mesmo pedido, por telefone: duplicado do anterior
    chave: 'ramal-plantao-dup', painel: 'SUP', idade: 5985, abre: 'lucio',
    dados: {
      titulo: 'Ramal 305 do plantão sem registro', cliente: VIVERBEM, contato: PATRICIA,
      relato: 'A Patrícia ligou: o ramal 305 (plantão) está sem registro.',
      assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'pessoa',
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'lucio' },
      { aos: 8, faz: 'ligar', por: 'lucio', com: 'ramal-plantao', tipo: 'duplicado' },
      { aos: 10, faz: 'alterar', por: 'lucio', dados: { solucao: 'Duplicado do {#ramal-plantao}: o atendimento seguiu lá.', causa: 'Chamado aberto duas vezes (pelo WhatsApp e por telefone).' } },
      { aos: 12, faz: 'mover', para: 'fechado', por: 'lucio' },
    ],
  },

  // ------------------------------------------------------------------
  //  O Desenvolvimento
  // ------------------------------------------------------------------
  {
    chave: 'dev-importar-assuntos', painel: 'DEV', idade: 4800, abre: 'luan',
    dados: {
      titulo: 'Importar os cards antigos com a lista nova de assuntos', responsavel: 'diego', tipo: 'Melhoria', prioridade: 'baixa', campos: { Sistema: 'Gestor' }, etiquetas: ['assuntos'],
      relato: 'Quando a equipe fechar a lista nova de assuntos, importar os cards antigos do LineChat usando o de-para de cada assunto.',
    },
    passos: [
      { aos: 30, faz: 'assumir', por: 'diego' },
      { aos: 200, faz: 'anotar', por: 'diego', texto: 'O de-para já está nos Ajustes de cada assunto. Falta a lista final da equipe.' },
    ],
  },
  {
    chave: 'dev-botao-linechat', painel: 'DEV', idade: 3600, abre: 'luan',
    dados: {
      titulo: 'Botão "Abrir chamado" dentro da conversa do LineChat', responsavel: 'diego', tipo: 'Melhoria', prioridade: 'media', campos: { Sistema: 'LineChat' },
      relato: 'Pedido da equipe: um botão no menu da conversa do LineChat que abre o chamado no Gestor já com o contato e a conversa.',
    },
    passos: [
      { aos: 40, faz: 'assumir', por: 'diego' },
      { aos: 45, faz: 'observar', por: 'luan' },
      { aos: 300, faz: 'anotar', por: 'diego', texto: 'O LineChat aceita um item de menu com link. A tela de abrir chamado já entende a origem "botão"; falta montar o endereço com a sessão.' },
      { aos: 310, faz: 'mover', para: 'desenvolvimento', por: 'diego' },
      { aos: 1500, faz: 'mover', para: 'teste', por: 'diego' },
      { aos: 1800, faz: 'tempo', por: 'diego', minutos: 240, nota: 'O item de menu e o endereço com a sessão' },
      {
        aos: 1810, faz: 'alterar', por: 'diego', dados: {
          solucao: 'O item "Abrir chamado no Gestor" entrou no menu da conversa: abre a tela de abrir chamado com o contato, o telefone e a conversa (origem "botão").',
          campos: { 'Versão publicada': 'Gestor 2.0' },
        },
      },
      { aos: 1815, faz: 'mover', para: 'entregue', por: 'diego' },
      { aos: 1820, faz: 'anotar', por: 'diego', texto: 'Entregue. Luan, pode conferir na conversa de teste antes de eu fechar?' },
    ],
  },

  // ------------------------------------------------------------------
  //  A semana: a queda da Algar (o problema que junta três incidentes)
  // ------------------------------------------------------------------
  {
    chave: 'algar-bompreco', painel: 'SUP', idade: 2400, abre: 'marina',
    dados: {
      titulo: 'Ligações caindo depois de 2 minutos', cliente: BOMPRECO, contato: FERNANDA,
      relato: 'A Fernanda diz que as ligações que entram no supermercado caem sozinhas depois de uns 2 minutos, desde segunda.',
      assunto: 'Operadora › Incidente › Canais', tipo: 'Incidente', gravidade: 'intermitencia', alcance: 'empresa',
      produtos: ['voicenet'], operadoras: ['ALGAR'], etiquetas: ['algar'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'marina' },
      { aos: 30, faz: 'anotar', por: 'marina', texto: 'Liguei três vezes para a loja: as três caíram com 2 min e 2 s.' },
      { aos: 40, faz: 'mover', para: 'n2', por: 'marina', motivo: 'Precisa olhar o tronco no SBC' },
      { aos: 43, faz: 'assumir', por: 'bruno' },
      { aos: 120, faz: 'anotar', por: 'bruno', texto: 'O SBC mostra a sessão caindo quando renova o session timer com a Algar.' },
      {
        aos: 1700, faz: 'alterar', por: 'bruno', dados: {
          solucao: 'Aplicamos o contorno do {#algar-problema}: desligamos o session timer na rota da Algar. Sem quedas desde então.',
          causa: 'Instabilidade no enlace da Algar (ver o problema {#algar-problema}).',
          campos: { Responsabilidade: 'Operadora' },
        },
      },
      { aos: 1710, faz: 'mover', para: 'resolvido', por: 'bruno' },
      { aos: 1712, faz: 'avisarCliente', por: 'bruno', texto: 'Aplicamos uma correção no tronco e as quedas pararam. Seguimos acompanhando com a operadora.' },
    ],
  },
  {
    chave: 'algar-exame', painel: 'SUP', idade: 2100, abre: 'lucio',
    dados: {
      titulo: 'Ligações recebidas caem no meio da conversa', cliente: EXAME, contato: SERGIO,
      relato: 'O Sérgio diz que as ligações recebidas no laboratório estão caindo no meio da conversa, várias vezes por dia.',
      assunto: 'Operadora › Incidente › Canais', tipo: 'Incidente', gravidade: 'intermitencia', alcance: 'empresa',
      produtos: ['voicenet'], operadoras: ['ALGAR'], etiquetas: ['algar'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'lucio' },
      { aos: 20, faz: 'ligar', por: 'lucio', com: 'algar-bompreco', tipo: 'relacionado' },
      { aos: 30, faz: 'mover', para: 'n2', por: 'lucio', motivo: 'Mesmo sintoma do {#algar-bompreco}: precisa olhar o tronco no SBC' },
      { aos: 33, faz: 'assumir', por: 'bruno' },
      { aos: 1410, faz: 'alterar', por: 'bruno', dados: { solucao: 'Aplicamos o contorno do {#algar-problema} (session timer desligado na rota da Algar); o cliente vai acompanhar por dois dias.' } },
      { aos: 1420, faz: 'mover', para: 'observacao', por: 'bruno' },
    ],
  },
  {
    // o pai que não pode fechar: o filho no Desenvolvimento ainda está em teste
    chave: 'filas-zerado', painel: 'SUP', idade: 2050, abre: 'camila',
    dados: {
      titulo: 'Relatório de filas mostra o tempo de espera zerado', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata diz que o relatório de filas do LineReports mostra o tempo médio de espera zerado em todas as filas desde o começo do mês.',
      assunto: 'Relatórios › LineReports › Erro de visualização', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linereports'],
    },
    passos: [
      { aos: 6, faz: 'assumir', por: 'camila' },
      { aos: 30, faz: 'mover', para: 'n2', por: 'camila', motivo: 'Precisa olhar o banco do LineReports', responsavel: 'lucio' },
      { aos: 200, faz: 'anotar', por: 'lucio', texto: 'O cálculo do tempo de espera ignora as ligações transferidas entre filas. É correção no LineReports: vou abrir o filho no Desenvolvimento.' },
      {
        aos: 260, faz: 'alterar', por: 'lucio', dados: {
          solucao: 'A correção do cálculo está no {#dev-filas-zerado}; enquanto isso, mandamos o relatório de filas corrigido por e-mail toda manhã.',
          contorno: 'Relatório de filas corrigido enviado por e-mail toda manhã, até a correção.',
        },
      },
      { aos: 265, faz: 'alterar', por: 'lucio', dados: { prioridade: 'baixa', motivoPrioridade: 'O relatório corrigido vai por e-mail todo dia enquanto o Desenvolvimento corrige.' } },
      { aos: 270, faz: 'mover', para: 'observacao', por: 'lucio' },
    ],
  },
  {
    chave: 'dev-filas-zerado', painel: 'DEV', idade: 1800, abre: 'lucio',
    dados: {
      titulo: 'Corrigir o cálculo do tempo de espera no relatório de filas', pai: 'filas-zerado', responsavel: 'diego',
      relato: 'Vem do {#filas-zerado}: o tempo médio de espera fica zerado quando a ligação passa por mais de uma fila.',
      tipo: 'Correção', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linereports'], campos: { Sistema: 'LineReports' },
    },
    passos: [
      { aos: 30, faz: 'assumir', por: 'diego' },
      { aos: 200, faz: 'mover', para: 'desenvolvimento', por: 'diego' },
      { aos: 900, faz: 'anotar', por: 'diego', texto: 'Corrigido: o cálculo agora soma a espera de todas as filas por onde a ligação passou.' },
      { aos: 920, faz: 'mover', para: 'teste', por: 'diego' },
      { aos: 1000, faz: 'anotar', por: 'lucio', texto: 'Conferi com os dados de ontem do Hospital: os tempos batem com o que a Renata mediu.' },
    ],
  },
  {
    chave: 'aparelho-recepcao', painel: 'SUP', idade: 2000, abre: 'lucio',
    dados: {
      titulo: 'Telefone novo para a recepção da Loja Centro', cliente: BOMPRECO, contato: FERNANDA,
      relato: 'A Fernanda pediu mais um telefone para a recepção da Loja Centro: a recepcionista nova começa na semana que vem.',
      assunto: 'Equipamentos › Solicitação › Telefone', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'setor', produtos: ['equipamentos'],
    },
    passos: [
      { aos: 6, faz: 'assumir', por: 'lucio' },
      { aos: 40, faz: 'anotar', por: 'lucio', texto: 'Separei um Grandstream GXP1610 do estoque; falta configurar o ramal 1012.' },
      { aos: 45, faz: 'tempo', por: 'lucio', minutos: 25, nota: 'Separar e testar o aparelho' },
    ],
  },
  {
    // esperando a operadora: o protocolo da Algar aberto e cobrado
    chave: 'algar-hospital', painel: 'SUP', idade: 1700, abre: 'camila',
    dados: {
      titulo: 'Ligações para o hospital caindo e às vezes sem completar', cliente: HOSPITAL, contato: FABIO,
      relato: 'O Dr. Fábio (diretoria) reclamou que as ligações para o hospital caem depois de 1 ou 2 minutos e algumas nem completam.',
      assunto: 'Operadora › Incidente › Canais', tipo: 'Incidente', gravidade: 'intermitencia', alcance: 'empresa',
      produtos: ['voicenet'], operadoras: ['ALGAR'], etiquetas: ['algar', 'vip'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'camila' },
      { aos: 15, faz: 'mover', para: 'n2', por: 'camila', motivo: 'Mesmo sintoma dos outros clientes da Algar' },
      { aos: 18, faz: 'assumir', por: 'bruno' },
      { aos: 25, faz: 'observar', por: 'luan' },
      {
        aos: 60, faz: 'operadora', por: 'bruno', operadora: 'ALGAR', protocolo: '2026100845123', cobrarACadaHoras: 4, prometidoEmHoras: 24,
        nota: 'Aberto pelo 0800 empresarial da Algar; prometeram retorno em 24 h.',
      },
      { aos: 300, faz: 'cobrar', por: 'bruno', texto: 'Liguei e cobrei: a Algar confirmou instabilidade no POP de Salvador.' },
      { aos: 800, faz: 'cobrar', por: 'bruno', texto: 'Cobrei de novo: a correção definitiva ficou para a próxima janela de manutenção.' },
      { aos: 900, faz: 'tempo', por: 'bruno', minutos: 70, nota: 'Testes e contato com a Algar' },
    ],
  },
  {
    // o PROBLEMA: junta os três incidentes de clientes diferentes; a causa raiz e o contorno já estão escritos
    chave: 'algar-problema', painel: 'SUP', idade: 1650, abre: 'luan',
    dados: {
      tipoChamado: 'problema', titulo: 'Quedas no tronco da Algar em Salvador', cliente: 'VoiceNet', responsavel: 'luan',
      relato: 'Três clientes nos troncos da Algar (071 Principal e 071 Hospitalar) relatam ligações caindo depois de 1 a 3 minutos, desde segunda.',
      assunto: 'Operadora › Incidente › Canais', tipo: 'Incidente', gravidade: 'intermitencia', alcance: 'empresa',
      prioridade: 'baixa', motivoPrioridade: 'O problema não tem prazo de cliente: cada incidente segue o prazo dele.',
      produtos: ['voicenet'], operadoras: ['ALGAR'], etiquetas: ['algar'],
      incidentes: ['algar-bompreco', 'algar-exame', 'algar-hospital'],
    },
    passos: [
      { aos: 2, faz: 'assumir', por: 'luan' },
      { aos: 5, faz: 'mover', para: 'n3', por: 'luan', motivo: 'Problema de operadora com vários clientes: fica com o N3 até a Algar corrigir' },
      { aos: 8, faz: 'observar', por: 'marina' },
      {
        aos: 100, faz: 'alterar', por: 'luan', dados: {
          causa: 'Instabilidade no enlace da Algar entre o POP de Salvador e o nosso SBC: a sessão SIP cai quando o session timer renova (o re-INVITE fica sem resposta).',
          contorno: 'Desligar o session timer na rota da Algar e subir a expiração do registro para 3600 s. Aplicado nos três clientes: as quedas pararam enquanto a Algar corrige.',
        },
      },
      { aos: 120, faz: 'anotar', por: 'luan', texto: 'A Algar confirmou a instabilidade no POP de Salvador (protocolo no {#algar-hospital}). A correção definitiva fica para a janela de manutenção.' },
      { aos: 130, faz: 'tempo', por: 'luan', minutos: 120, nota: 'Análise das sessões SIP no SBC com o Bruno' },
    ],
  },
  {
    chave: 'dev-alerta-backup', painel: 'DEV', idade: 1500, abre: 'lucio',
    dados: {
      titulo: 'Avisar quando o backup de um PABX falhar', responsavel: 'diego', tipo: 'Melhoria', prioridade: 'media', campos: { Sistema: 'Servidores' },
      relato: 'Hoje a conferência dos backups é manual (o agendado de toda segunda). A ideia: o servidor avisar no WhatsApp da equipe quando um backup falhar.',
    },
    passos: [
      { aos: 60, faz: 'assumir', por: 'diego' },
      { aos: 200, faz: 'mover', para: 'desenvolvimento', por: 'diego' },
      { aos: 400, faz: 'anotar', por: 'diego', texto: 'O script de backup já grava o resultado; falta mandar para o webhook do n8n quando der erro.' },
    ],
  },

  // ------------------------------------------------------------------
  //  Os abertos de agora
  // ------------------------------------------------------------------
  {
    // esperando o cliente: o prazo para
    chave: 'agentes-caem', painel: 'SUP', idade: 1300, abre: 'marina',
    dados: {
      titulo: 'Agentes caem da fila depois do almoço', cliente: NORTE, contato: CARLOS,
      relato: 'O Carlos diz que, depois do almoço, as agentes precisam entrar de novo na fila: o sistema tira todas sozinho.',
      assunto: 'Filas › Incidente › Distribuição de atendimentos', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'marina' },
      { aos: 60, faz: 'anotar', por: 'marina', texto: 'A pausa de almoço tira a agente da fila depois de 60 min. Mudei para 90 min.' },
      { aos: 70, faz: 'tempo', por: 'marina', minutos: 20 },
      { aos: 600, faz: 'esperar', por: 'marina', tipo: 'cliente', motivo: 'O Carlos vai testar com as agentes depois do almoço' },
    ],
  },
  {
    // pelo robô, de um telefone novo: a Camila preencheu o cliente (e o Gestor aprendeu o telefone)
    chave: 'sala3', painel: 'SUP', idade: 1290, abre: 'robo',
    dados: {
      titulo: 'Telefone da sala 3 não liga', contato: JOANA_ROBO, sessao: '2f8a6c13-95e4-4b7d-8d21-c6a0e3b5f7d9',
      relato: 'Cliente pelo WhatsApp: "O telefone da sala 3 (fisioterapia) não liga nem recebe desde ontem."',
    },
    passos: [
      { aos: 20, faz: 'assumir', por: 'camila' },
      { aos: 22, faz: 'alterar', por: 'camila', dados: { cliente: VIVERBEM, assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'pessoa', produtos: ['linepbx'] } },
      { aos: 23, faz: 'mover', para: 'n1', por: 'camila' },
      { aos: 25, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 90, faz: 'anotar', por: 'camila', texto: 'O aparelho da sala 3 não acende nem a tela. Pedi à Joana para trocar a tomada; continua apagado.' },
      { aos: 95, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 100, faz: 'avisarCliente', por: 'camila', texto: 'Vamos mandar um técnico com um aparelho reserva. Confirmamos o horário por aqui.' },
      { aos: 400, faz: 'anotar', por: 'camila', texto: 'O técnico só consegue ir quando a sala estiver livre (sem paciente).' },
    ],
  },
  {
    chave: 'apontamento-ip', painel: 'SUP', idade: 1200, abre: 'lucio',
    dados: {
      titulo: 'Apontar o IP da central nova da construtora no SBC', cliente: HORIZONTE, contato: PAULO,
      relato: 'O Eng. Paulo avisou que a construtora trocou a central telefônica (de outro fornecedor) e o IP de saída mudou para 200.165.10.45.',
      assunto: 'SBC e Tronco › Configuração › Apontamento de IP', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'empresa', produtos: ['voicenet'],
    },
    passos: [
      { aos: 6, faz: 'assumir', por: 'lucio' },
      { aos: 30, faz: 'mover', para: 'n2', por: 'lucio', motivo: 'O N1 não tem acesso ao SBC para liberar o IP novo' },
      { aos: 35, faz: 'alterar', por: 'lucio', dados: { responsavel: 'bruno' } },
      { aos: 300, faz: 'anotar', por: 'bruno', texto: 'Liberado o IP novo no SBC; falta o cliente testar uma ligação de saída.' },
    ],
  },
  {
    // reaberto: o cliente escreveu no WhatsApp que ainda não resolveu, e o responsável reabriu
    chave: 'fila-sac', painel: 'SUP', idade: 1100, abre: 'marina',
    dados: {
      titulo: 'Fila do SAC sem música de espera', cliente: NORTE, contato: CARLOS, responsavel: 'luan',
      relato: 'O Carlos diz que quem liga para o SAC fica no silêncio enquanto espera; antes tocava música.',
      assunto: 'Filas › Configuração › Anúncios', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 10, faz: 'assumir', por: 'luan' },
      { aos: 200, faz: 'anotar', por: 'luan', texto: 'A música de espera da fila do SAC apontava para um arquivo apagado na limpeza do servidor. Subi o arquivo de novo.' },
      { aos: 210, faz: 'alterar', por: 'luan', dados: { solucao: 'Subimos de novo o arquivo da música de espera e apontamos a fila do SAC para ele.', causa: 'O arquivo da música foi apagado na limpeza do servidor.' } },
      { aos: 700, faz: 'mover', para: 'resolvido', por: 'luan' },
      { aos: 1010, faz: 'reabrir', por: 'luan', motivo: 'O Carlos disse no WhatsApp que ainda está sem música para quem liga do celular' },
    ],
  },
  {
    // perto de vencer
    chave: 'ura-feriado', painel: 'SUP', idade: 1000, abre: 'lucio',
    dados: {
      titulo: 'URA não toca a mensagem de feriado', cliente: EXAME, contato: SERGIO,
      relato: 'O Sérgio testou a URA do laboratório com o horário de feriado ligado e ela continua tocando o menu normal.',
      assunto: 'LinePBX › Configuração › URA', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'empresa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'lucio' },
      { aos: 30, faz: 'marcar', por: 'lucio', quantos: 1 },
      { aos: 120, faz: 'anotar', por: 'lucio', texto: 'A regra de feriado está cadastrada, mas a URA está ligada direto no menu, sem passar pela verificação de horário.' },
      { aos: 130, faz: 'tempo', por: 'lucio', minutos: 30 },
    ],
  },
  {
    chave: 'callback-fop2', painel: 'SUP', idade: 990, abre: 'camila',
    dados: {
      titulo: 'Callback do FOP2 não liga de volta', cliente: AURORA, contato: JULIANA,
      relato: 'A Juliana diz que, quando a recepção clica em "retornar ligação" no FOP2, nada acontece.',
      assunto: 'FOP2 › Incidente › Callback', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linepbx'], etiquetas: ['fop2'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'camila' },
      { aos: 15, faz: 'ligar', por: 'camila', com: 'fop2-desligados', tipo: 'relacionado' },
      { aos: 40, faz: 'mover', para: 'n2', por: 'camila', motivo: 'Precisa ver os logs do FOP2 no servidor', responsavel: 'lucio' },
      { aos: 200, faz: 'anotar', por: 'lucio', texto: 'O callback chama o contexto antigo da URA. Vou corrigir o contexto no FOP2.' },
    ],
  },
  {
    // o checklist pela metade
    chave: 'medicos', painel: 'SUP', idade: 900, abre: 'camila',
    dados: {
      titulo: 'Criar ramais para 3 médicos novos', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata pediu ramais para os médicos novos do ambulatório: Dra. Lívia, Dr. Otávio e Dra. Sueli.',
      assunto: 'Ramal › Configuração › Criação', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'camila' },
      { aos: 60, faz: 'marcar', por: 'camila', quantos: 1 },
      { aos: 65, faz: 'tempo', por: 'camila', minutos: 20, nota: 'Criação dos 3 ramais' },
      { aos: 70, faz: 'anotar', por: 'camila', texto: 'Ramais 3051, 3052 e 3053 criados. Falta testar a ligação interna com o ambulatório.' },
    ],
  },
  {
    chave: 'picotando', painel: 'SUP', idade: 880, abre: 'lucio',
    dados: {
      titulo: 'Áudio picotando nas ligações da Loja Centro', cliente: BOMPRECO, contato: FERNANDA,
      relato: 'A Fernanda diz que as ligações da Loja Centro estão picotando no fim da tarde, quando a loja enche.',
      assunto: 'Infraestrutura do cliente › Rede › Interna', tipo: 'Incidente', gravidade: 'performance', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'lucio' },
      { aos: 100, faz: 'anotar', por: 'lucio', texto: 'A rede da loja divide o link com as câmeras e o Wi-Fi dos clientes; no fim da tarde o link fica cheio.' },
      { aos: 400, faz: 'anotar', por: 'lucio', texto: 'O TI da loja ativou a prioridade para a voz (QoS) no roteador.' },
      { aos: 410, faz: 'alterar', por: 'lucio', dados: { solucao: 'O TI da loja ativou a prioridade para a voz (QoS) no roteador; vamos acompanhar no fim da tarde.' } },
      { aos: 420, faz: 'mover', para: 'observacao', por: 'lucio' },
    ],
  },
  {
    chave: 'nome-ramal', painel: 'SUP', idade: 800, abre: 'marina',
    dados: {
      titulo: 'Nome do ramal aparece errado nas ligações internas', cliente: EXAME, contato: SERGIO,
      relato: 'O Sérgio diz que o ramal 2031 aparece como "Recepção 2" nas ligações internas, mas agora é a sala da coleta.',
      assunto: 'Ramal › Configuração › Identidade', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'pessoa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'marina' },
      { aos: 40, faz: 'alterar', por: 'marina', dados: { solucao: 'Trocamos o nome do ramal 2031 para "Coleta".', causa: 'Pedido do cliente: a sala mudou de uso.' } },
      { aos: 45, faz: 'mover', para: 'resolvido', por: 'marina' },
      { aos: 50, faz: 'avisarCliente', por: 'marina', texto: 'O ramal 2031 já aparece como "Coleta". Pode conferir?' },
    ],
  },
  {
    // o chamado do desenho aprovado: N2 com o Bruno, o filho no Desenvolvimento, a VC1 e o card antigo citado
    chave: 'saida-0300', painel: 'SUP', idade: 700, abre: 'lucio',
    dados: {
      titulo: 'Ligações de saída não completam', cliente: AURORA, contato: MARIA,
      relato: 'Desde as 9h nenhuma ligação para 0300 e 0800 completa: dá ocupado. Para celular e fixo está normal.',
      descricao: 'Só as ligações para 0300 e 0800 dão ocupado; para celular e fixo, normal.\nNo LineChat, o mesmo cliente teve o {LC} com um sintoma parecido.',
      assunto: 'Operadora › Incidente › DID de saída', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'setor',
      produtos: ['linepbx', 'voicenet'], operadoras: ['VC1'], etiquetas: ['saída'],
    },
    passos: [
      { aos: 5, faz: 'assumir', por: 'lucio' },
      { aos: 35, faz: 'mover', para: 'n2', por: 'lucio', motivo: 'Precisa de acesso ao SBC' },
      { aos: 38, faz: 'assumir', por: 'bruno' },
      { aos: 40, faz: 'observar', por: 'lucio' },
      { aos: 90, faz: 'operadora', por: 'bruno', operadora: 'VC1', protocolo: '88213381', cobrarACadaHoras: 24, nota: 'Pedimos para a VC1 conferir a rota de 0300 e 0800.' },
      { aos: 200, faz: 'fecharProtocolo', por: 'bruno', texto: 'A VC1 confirmou que a rota está normal: o problema é no nosso plano de discagem.' },
      { aos: 230, faz: 'anotar', por: 'bruno', texto: 'Abri o {#dev-plano-0300} no Desenvolvimento para corrigir o plano de discagem. Enquanto isso, a recepção liga para 0800 pelo celular.' },
      { aos: 235, faz: 'alterar', por: 'bruno', dados: { contorno: 'A recepção liga para 0300 e 0800 pelo celular até a correção do plano de discagem.' } },
      { aos: 240, faz: 'tempo', por: 'bruno', minutos: 45, nota: 'Testes de rota e contato com a VC1' },
      // o nível DEV: o chamado fica com o desenvolvimento enquanto o filho é corrigido
      { aos: 245, faz: 'mover', para: 'dev', por: 'bruno', motivo: 'A correção é no plano de discagem: fica com o Desenvolvimento ({#dev-plano-0300})' },
      // a citação (@): o Luan recebe o aviso sem observar o chamado
      { aos: 250, faz: 'anotar', por: 'bruno', texto: '@Luan França, a Maria pediu um retorno da diretoria sobre o prazo da correção. Consegue ligar para ela hoje?' },
    ],
  },
  {
    chave: 'login-lr', painel: 'SUP', idade: 690, abre: 'camila',
    dados: {
      titulo: 'Login do LineReports para a nova coordenadora', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata pediu um login do LineReports para a coordenadora nova do call center, Bianca.',
      assunto: 'Relatórios › LineReports › Criação de logins', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'pessoa', produtos: ['linereports'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'camila' },
      { aos: 30, faz: 'anotar', por: 'camila', texto: 'Login criado (bianca.lima). Mandei o acesso para o e-mail da Renata.' },
      // avisa o cliente pelo WhatsApp e marca "esperando o cliente"
      { aos: 32, faz: 'avisarCliente', por: 'camila', texto: 'O login da Bianca está pronto e o acesso foi para o seu e-mail. Pode testar e nos contar se funcionou?' },
      { aos: 32, faz: 'esperar', por: 'camila', tipo: 'cliente', motivo: 'Pedimos o teste do login ao cliente' },
    ],
  },
  {
    chave: 'logins-fop2', painel: 'SUP', idade: 650, abre: 'camila',
    dados: {
      titulo: 'Logins do FOP2 para a supervisão', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata pediu logins do FOP2 para as 2 supervisoras do call center acompanharem as filas.',
      assunto: 'FOP2 › Configuração › Logins', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'camila' },
      { aos: 50, faz: 'tempo', por: 'camila', minutos: 15 },
      { aos: 52, faz: 'alterar', por: 'camila', dados: { solucao: 'Criamos os 2 logins de supervisão no FOP2, com a visão das filas.', causa: 'Pedido do cliente.' } },
      { aos: 55, faz: 'mover', para: 'resolvido', por: 'camila' },
      { aos: 610, faz: 'mover', para: 'fechado', por: 'camila' },
    ],
  },
  {
    chave: 'certificado', painel: 'SUP', idade: 600, abre: 'luan',
    dados: {
      titulo: 'Navegador acusa certificado vencido no LinePBX Web', cliente: HOSPITAL, contato: RENATA,
      relato: 'A Renata diz que o navegador mostra "conexão não segura" ao abrir o LinePBX Web do hospital.',
      assunto: 'LinePBX › Incidente › Certificado', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'empresa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'luan' },
      { aos: 60, faz: 'anotar', por: 'luan', texto: 'O certificado venceu ontem: a renovação automática falhou porque a porta 80 está fechada no firewall do hospital.' },
      { aos: 65, faz: 'esperar', por: 'luan', tipo: 'cliente', motivo: 'A Renata vai pedir ao TI do hospital para liberar a porta 80' },
      { aos: 80, faz: 'tempo', por: 'luan', minutos: 20 },
    ],
  },
  {
    chave: 'dev-plano-0300', painel: 'DEV', idade: 480, abre: 'bruno',
    dados: {
      titulo: 'Ajuste no plano de discagem para números 0300 e 0800', pai: 'saida-0300', responsavel: 'diego',
      relato: 'Vem do {#saida-0300}: as ligações para 0300 e 0800 saem com o prefixo errado depois da mudança de rota da VC1.',
      tipo: 'Correção', gravidade: 'inoperancia', alcance: 'setor', produtos: ['linepbx'], campos: { Sistema: 'LinePBX' },
    },
    passos: [
      { aos: 20, faz: 'assumir', por: 'diego' },
      { aos: 60, faz: 'mover', para: 'desenvolvimento', por: 'diego' },
      { aos: 150, faz: 'anotar', por: 'diego', texto: 'Achei: a regra nova da rota da VC1 pega o 0300 antes da regra de números especiais. Corrigindo a ordem.' },
    ],
  },
  {
    // N1 → N2 → N3: chega para o Luan ("Você recebeu o chamado")
    chave: 'firewall', painel: 'SUP', idade: 430, abre: 'lucio',
    dados: {
      titulo: 'Firewall bloqueando o IP novo do CD de Feira de Santana', cliente: NORTE, contato: CARLOS,
      relato: 'O Carlos avisou que o CD de Feira de Santana trocou de provedor de internet e os ramais de lá não registram mais.',
      assunto: 'LinePBX › Configuração › Firewall', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'lucio' },
      { aos: 30, faz: 'mover', para: 'n2', por: 'lucio', motivo: 'Precisa de acesso ao firewall do servidor' },
      { aos: 33, faz: 'assumir', por: 'bruno' },
      { aos: 90, faz: 'anotar', por: 'bruno', texto: 'O IP novo do CD (177.38.20.14) não está na lista liberada do firewall. A lista do servidor de produção é só do N3.' },
      { aos: 100, faz: 'mover', para: 'n3', por: 'bruno', motivo: 'Só o N3 mexe no firewall do servidor de produção', responsavel: 'luan' },
    ],
  },
  {
    chave: 'omniboard-transfer', painel: 'SUP', idade: 495, abre: 'marina',
    dados: {
      titulo: 'Transferência do Omniboard cai na caixa postal', cliente: VIVERBEM, contato: PATRICIA,
      relato: 'A Patrícia diz que, quando transfere uma ligação pelo Omniboard, ela cai na caixa postal em vez de tocar no ramal.',
      assunto: 'Omniboard › Incidente › Transferência', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'setor', produtos: ['linepbx'],
    },
    passos: [
      { aos: 4, faz: 'assumir', por: 'marina' },
      { aos: 40, faz: 'mover', para: 'n2', por: 'marina', motivo: 'Precisa olhar o dial plan do LinePBX', responsavel: 'lucio' },
      { aos: 120, faz: 'anotar', por: 'lucio', texto: 'A transferência do Omniboard usa o contexto antigo, que manda para a caixa postal depois de 1 toque.' },
    ],
  },
  {
    // resolvido: a anotação do teste e o movimento
    chave: 'caixa4', painel: 'SUP', idade: 450, abre: 'lucio',
    dados: {
      titulo: 'Ramal do caixa 4 sem registro depois da troca do switch', cliente: BOMPRECO, contato: ANTONIO,
      relato: 'O Antônio diz que, depois da troca do switch da Loja Simões Filho, o ramal do caixa 4 não liga.',
      assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'pessoa', produtos: ['linepbx'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'lucio' },
      { aos: 30, faz: 'marcar', por: 'lucio', quantos: 3 },
      {
        aos: 300, faz: 'alterar', por: 'lucio', dados: {
          solucao: 'Reconfiguramos o ramal do caixa 4 na VLAN de voz do switch novo.', causa: 'O switch novo veio sem a VLAN de voz configurada na porta do caixa 4.',
          campos: { Responsabilidade: 'Cliente' },
        },
      },
      { aos: 310, faz: 'anotar', por: 'lucio', texto: 'Reconfiguramos o ramal e fizemos uma ligação de teste com o cliente: está funcionando.' },
      { aos: 310, faz: 'mover', para: 'resolvido', por: 'lucio' },
    ],
  },
  {
    // a reincidência: cita o SUP-7 no relato e fica ligado a ele ("Repete")
    chave: 'ramal-2010-denovo', painel: 'SUP', idade: 410, abre: 'marina',
    dados: {
      titulo: 'Ramal 2010 da recepção mudo de novo', cliente: AURORA, contato: MARIA,
      relato: 'Igual ao {#ramal-2010}: a Maria diz que o ramal 2010 da recepção ficou mudo de novo hoje cedo.',
      assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'pessoa', produtos: ['linepbx'], etiquetas: ['ramal', 'reincidente'],
    },
    passos: [
      { aos: 3, faz: 'assumir', por: 'marina' },
      { aos: 8, faz: 'ligar', por: 'marina', com: 'ramal-2010', tipo: 'repete' },
      { aos: 20, faz: 'marcar', por: 'marina', quantos: 1 },
      { aos: 40, faz: 'anotar', por: 'marina', texto: 'Pedi para a recepção conferir o cabo de rede, como da outra vez. O cabo está bom; o ramal registra e cai.' },
    ],
  },
  {
    chave: 'dev-perdidas', painel: 'DEV', idade: 300, abre: 'camila',
    dados: {
      titulo: 'Relatório de ligações perdidas por ramal', tipo: 'Melhoria', prioridade: 'baixa', campos: { Sistema: 'LineReports' },
      relato: 'Os clientes pedem muito: um relatório com as ligações perdidas de cada ramal no dia, para mandar aos gestores.',
    },
  },
  {
    // aberto pela cliente, no portal (2.5): a Marina pegou, respondeu por lá e espera a resposta — no portal, "Aguardando você"
    chave: 'portal-ramal-novo', painel: 'SUP', idade: 200, abre: 'portal',
    dados: {
      titulo: 'Ramal novo para a sala de vacinas', cliente: AURORA, contato: MARIA, produtos: ['linepbx'],
      relato: 'Vamos abrir a sala de vacinas na segunda-feira e precisamos de um ramal lá. Pode ser o 2015, tocando junto com a recepção. Já temos um aparelho sobrando aqui.',
    },
    passos: [
      { aos: 10, faz: 'assumir', por: 'marina' },
      { aos: 25, faz: 'responderNoPortal', por: 'marina', texto: 'Olá, Maria! Já criei o ramal 2015 no grupo da recepção. Para configurar o aparelho, preciso do MAC dele: são 12 letras e números na etiqueta embaixo do telefone. Pode me mandar por aqui?' },
      { aos: 26, faz: 'esperar', por: 'marina', tipo: 'cliente', motivo: 'O MAC do aparelho da sala de vacinas' },
    ],
  },
  {
    // na entrada, sem dono
    chave: 'ramal-celular', painel: 'SUP', idade: 140, abre: 'camila',
    dados: {
      titulo: 'Ramal no celular para o plantão do laboratório', cliente: EXAME, contato: SERGIO,
      relato: 'O Sérgio quer que o plantonista atenda o ramal 2000 pelo celular nos fins de semana.',
      assunto: 'Ramal › Configuração › WebRTC', tipo: 'Requisição', gravidade: 'nao_se_aplica', alcance: 'pessoa', produtos: ['linepbx'],
    },
  },
  {
    // assumido, mas fica na entrada: falta o cliente para ir ao N1
    chave: 'desconhecido', painel: 'SUP', idade: 90, abre: 'marina',
    dados: {
      titulo: 'Ligação de um número que não está no cadastro', contato: RAFAEL, gravidade: 'disfuncional', alcance: 'setor',
      relato: 'Uma pessoa ligou pedindo suporte para "a central que não toca", mas não soube dizer a empresa. Ficou de mandar o CNPJ pelo WhatsApp.',
    },
    passos: [
      { aos: 2, faz: 'assumir', por: 'marina' },
      { aos: 5, faz: 'esperar', por: 'marina', tipo: 'cliente', motivo: 'Aguardando o CNPJ da empresa pelo WhatsApp' },
    ],
  },
  {
    // pelo robô: o telefone da Joana já é conhecido (o Gestor aprendeu no chamado da sala 3)
    chave: 'robo-joana', painel: 'SUP', idade: 50, abre: 'robo',
    dados: {
      contato: JOANA_ROBO, sessao: '7c4e2a91-3d6b-4f80-a5c2-91e8d3b60a47',
      relato: 'Cliente pelo WhatsApp: "Boa tarde, o telefone da recepção da casa de apoio está mudo."',
      ia: {
        titulo: 'Telefone da recepção da casa de apoio mudo',
        relato: 'A Joana disse que o telefone da recepção da casa de apoio está mudo desde depois do almoço: não dá sinal para ligar e não toca quando ligam.',
        descricao: '- Ramal 305 (recepção da casa de apoio)\n- O aparelho está ligado na tomada e com a tela acesa\n- Os outros telefones da casa funcionam',
        assunto: 'Ramal › Incidente › Sem serviço', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'setor',
        produtos: ['LinePBX'], etiquetas: ['ramal', 'casa de apoio'],
        resumo: 'A recepção da casa de apoio está sem telefone desde depois do almoço. Conferir o registro do ramal 305 e pedir para a Joana reiniciar o aparelho.',
        letras: 1460,
      },
    },
  },
  {
    // pelo robô, Crítico: avisa os supervisores na hora; sem dono, a primeira resposta vence em 15 min
    chave: 'robo-critico', painel: 'SUP', idade: 35, abre: 'robo',
    dados: {
      titulo: 'Nenhuma ligação entra na central', contato: ['Carlos Menezes', '(71) 99999-3321'], sessao: 'e3b0c442-98fc-4c14-9afb-f4c8996fb924',
      // o gerente também escreveu, por outro número (2.2: mais de um contato e de uma conversa)
      outrosContatos: [['Patrícia Lopes', '(71) 98877-4410', 'patricia@norte.exemplo.com.br']], outrasSessoes: ['7f9a2c10-4e5b-4d3a-8c21-0b6e5f4a9d77'],
      relato: 'Cliente pelo WhatsApp: "URGENTE: ninguém consegue ligar para a distribuidora desde agora há pouco, dá número inexistente!"',
      prioridade: 'critica', etiquetas: ['urgente'],
      ia: {
        titulo: 'Ligações para a distribuidora dão número inexistente',
        relato: 'O Carlos (TI) disse que ninguém consegue ligar para a Distribuidora Norte: quem liga ouve "número inexistente". As ligações de saída funcionam.',
        descricao: '- Começou há uns 20 minutos\n- Todos os números da empresa (o principal e os da fila do SAC)\n- As ligações de saída continuam saindo',
        assunto: 'Operadora › Incidente › DID de entrada', tipo: 'Incidente', gravidade: 'inoperancia', alcance: 'empresa',
        produtos: ['VoiceNet', 'LinePBX'], etiquetas: ['urgente', 'did', 'entrada'],
        resumo: 'Nenhuma ligação entra na Distribuidora Norte; as de saída funcionam. Conferir o tronco na operadora e a rota de entrada no SBC.',
        letras: 2310,
      },
    },
  },
  {
    // pelo robô, de um telefone que o Gestor não conhece: sem título, sem nome, sem cliente — a Marina pediu à NIA
    // (2.1), e ela preencheu o título, a descrição e as anotações da Situação e do Diagnóstico
    chave: 'robo-whatsapp', painel: 'SUP', idade: 8, abre: 'robo',
    dados: {
      contato: [null, '(71) 99999-4321'], sessao: '5a9d3f7e-2c41-4b6e-8f05-d17c3e9a2b68',
      relato: 'Cliente pelo WhatsApp: "Oi, o sistema de vocês está fora? Não consigo entrar no painel de relatórios."',
      ia: {
        titulo: 'Não consegue entrar no LineReports',
        relato: 'O cliente perguntou se o sistema está fora: ele não consegue entrar no painel de relatórios. Disse que a senha é a mesma de sempre.',
        descricao: '- A tela de entrada do LineReports abre, mas a senha não é aceita\n- O cliente não disse o nome nem a empresa',
        assunto: 'Relatórios › LineReports › Criação de logins', tipo: 'Incidente', gravidade: 'disfuncional', alcance: 'pessoa',
        produtos: ['LineReports'], etiquetas: ['linereports', 'login'],
        resumo: 'Alguém de um número que o Gestor não conhece não consegue entrar no LineReports. Perguntar o nome e a empresa e conferir o login.',
        letras: 980,
      },
    },
    passos: [{ aos: 2, faz: 'nia', por: 'marina' }],
  },
  {
    // o chamado que o agendado abriu na última segunda (o checklist dele está pela metade)
    chave: 'backups', painel: 'SUP', idade: { agendado: 'backups' }, abre: 'agendado', dados: {},
    passos: [
      { aos: 15, faz: 'assumir', por: 'lucio' },
      { aos: 40, faz: 'marcar', por: 'lucio', quantos: 1 },
      { aos: 90, faz: 'marcar', por: 'lucio', quantos: 1 },
      { aos: 100, faz: 'anotar', por: 'lucio', texto: 'Dois PABX com o backup falhando (Clínica Aurora e Laboratório Exame Certo): disco cheio no servidor de backup.' },
    ],
  },
];

// =====================================================================
//  O COMERCIAL (2.0.1, decisão 0050): AS NEGOCIAÇÕES DO PAINEL DE VENDAS
// =====================================================================

/**
 * Uma negociação de exemplo, vivida pelas mesmas funções da tela (abrir, mover, marcar como ganha ou
 * perdida). Os dias contam para trás a partir de hoje (dias corridos, às 10h de Brasília). O valor é em
 * reais; os produtos, pelo código.
 */
export type NegociacaoDeExemplo = {
  chave: string; titulo: string;
  /** um cliente da prévia (venda para a base) ou a empresa que ainda não é cliente */
  cliente?: string; empresa?: string;
  contato?: Contato; valor?: number; produtos?: string[];
  /** a mensalidade por produto, em reais, pelo código do produto (a soma é o valor) */
  porProduto?: Record<string, number>;
  /** a ativação (paga uma vez, à parte da mensalidade), em reais: uma só, também com a mensalidade por produto (2.4.12) */
  ativacao?: number;
  /** os campos do painel (os do Comercial do Helena), pelo nome do campo */
  campos?: Record<string, string>;
  /** as etiquetas (as do Comercial: cada painel tem as suas, 2.0.3) */
  etiquetas?: string[];
  por: Pessoa; responsavel: Pessoa | null;
  abriu: number;
  /** as etapas do funil por onde passou, com o dia (a "Em processo de Implantação", 2.3, abre o card da implantação) */
  passos?: Array<{ para: 'Qualificação' | 'Proposta enviada' | 'Negociação' | typeof ETAPA_QUE_ABRE_A_IMPLANTACAO; dias: number }>;
  /** como acabou: o dia em que foi marcada e, se for outro, o dia em que fechou de verdade */
  fim?: { resultado: 'ganho' | 'perdido'; dias: number; motivo?: string; fechouHaDias?: number };
  descricao?: string;
  /** a anotação, e o arquivo anexado nela (só a proposta de exemplo: o PDF que abre no leitor do Gestor) */
  anotacao?: { dias: number; por: Pessoa; texto: string; proposta?: string };
};

/**
 * A etapa do Comercial que abre a implantação (2.3, decisão 0057): o Luan só marca o Ganho quando começa a faturar, e a
 * implantação começa antes (na prévia, depois da Negociação).
 */
export const ETAPA_QUE_ABRE_A_IMPLANTACAO = 'Em processo de Implantação';

/** A meta do mês do Comercial, em reais de mensalidade (a ativação não conta). */
export const META_DO_COMERCIAL = 4_000;

/** As etiquetas do Comercial (2.0.3: cada painel tem as suas; as do Suporte não aparecem aqui). */
export const CORES_DAS_ETIQUETAS_DO_COMERCIAL: Array<[string, CorEtiqueta]> = [['quente', 'bad'], ['concorrência', 'signal'], ['retornar', 'accent'], ['indicação', 'ok']];

/**
 * Os campos que vieram do Helena no Comercial (os do Ingline - Comercial, com os nomes de lá): na prévia, como se o
 * Trazer já tivesse passado. Ficam nos Detalhes da proposta (2.3).
 */
export const CAMPOS_DO_HELENA_NO_COMERCIAL: Array<{ nome: string; tipo: 'numero' | 'texto' }> = [
  { nome: 'Licenças Coorporativas Voz', tipo: 'numero' },
  { nome: 'Licenças Callcenter Voz', tipo: 'numero' },
  { nome: 'Canais Simultâneos', tipo: 'numero' },
  { nome: 'Faixa Numérica', tipo: 'texto' },
  { nome: 'Licenças Callcenter WhatsApp', tipo: 'numero' },
  { nome: 'Licenças Números Oficiais', tipo: 'texto' },
];

export const NEGOCIACOES_DE_EXEMPLO: NegociacaoDeExemplo[] = [
  // ---- o ano que passou (os ganhos mês a mês do relatório) ----
  { chave: 'norte-pabx', titulo: 'PABX em nuvem — 12 ramais', cliente: 'Distribuidora Norte', contato: ['Paulo', '5571999990202'], valor: 650, ativacao: 900, produtos: ['linepbx'],
    por: 'diego', responsavel: 'diego', abriu: 352, passos: [{ para: 'Qualificação', dias: 349 }, { para: 'Proposta enviada', dias: 343 }, { para: 'Negociação', dias: 336 }],
    fim: { resultado: 'ganho', dias: 330 } },
  { chave: 'exame-ura', titulo: 'URA com fila de espera', cliente: 'Laboratório Exame Certo', contato: ['Beatriz', '5571999990216'], valor: 980, ativacao: 700, produtos: ['linepbx'],
    por: 'camila', responsavel: 'camila', abriu: 318, passos: [{ para: 'Qualificação', dias: 315 }, { para: 'Proposta enviada', dias: 310 }],
    fim: { resultado: 'ganho', dias: 300 } },
  { chave: 'mar-azul', titulo: 'PABX para o hotel', empresa: 'Hotel Mar Azul', contato: ['Ricardo', '5571999990221'], valor: 1_100, produtos: ['linepbx'],
    por: 'camila', responsavel: 'camila', abriu: 300, passos: [{ para: 'Qualificação', dias: 297 }, { para: 'Proposta enviada', dias: 290 }],
    fim: { resultado: 'perdido', dias: 281, motivo: 'Fechou com a concorrência' } },
  { chave: 'sol-nascente', titulo: 'LineChat — 3 atendentes', empresa: 'Pousada Sol Nascente', contato: ['Marta', '5571999990220'], valor: 420, ativacao: 450, produtos: ['linechat'],
    por: 'camila', responsavel: 'camila', abriu: 285, passos: [{ para: 'Qualificação', dias: 282 }, { para: 'Proposta enviada', dias: 277 }],
    fim: { resultado: 'ganho', dias: 270 } },
  { chave: 'horizonte-matriz', titulo: 'Central da matriz com 50 ramais', cliente: 'Construtora Horizonte', contato: ['Edson', '5571999990211'], valor: 1_200, ativacao: 3_200, produtos: ['linepbx', 'equipamentos'],
    por: 'diego', responsavel: 'diego', abriu: 262, passos: [{ para: 'Qualificação', dias: 259 }, { para: 'Proposta enviada', dias: 252 }, { para: 'Negociação', dias: 246 }],
    fim: { resultado: 'ganho', dias: 240 } },
  { chave: 'clinica-vida', titulo: 'LineChat — 5 atendentes', empresa: 'Clínica Vida', contato: ['Sônia', '5571999990222'], valor: 490, produtos: ['linechat'],
    por: 'diego', responsavel: 'diego', abriu: 240, passos: [{ para: 'Qualificação', dias: 238 }],
    fim: { resultado: 'perdido', dias: 229, motivo: 'Preço' } },
  { chave: 'prado-tronco', titulo: 'Tronco SIP para o escritório', cliente: 'Escritório Prado & Lima', contato: ['Dra. Lívia', '5571999990218'], valor: 790, ativacao: 500, produtos: ['voicenet'],
    por: 'camila', responsavel: 'camila', abriu: 226, passos: [{ para: 'Qualificação', dias: 223 }, { para: 'Proposta enviada', dias: 218 }],
    fim: { resultado: 'ganho', dias: 210 } },
  { chave: 'bompreco-filiais', titulo: 'Telefonia das 3 filiais', cliente: 'Supermercado Bom Preço', contato: ['Anderson', '5571999990206'], valor: 1_550, produtos: ['linepbx', 'voicenet'],
    porProduto: { linepbx: 970, voicenet: 580 }, ativacao: 2_900,
    por: 'diego', responsavel: 'diego', abriu: 198, passos: [{ para: 'Qualificação', dias: 196 }, { para: 'Proposta enviada', dias: 191 }, { para: 'Negociação', dias: 186 }],
    fim: { resultado: 'ganho', dias: 180 } },
  // ---- as que acabaram nos últimos meses ----
  { chave: 'aurora-fop2', titulo: 'LinePBX com FOP2 — 25 ramais', cliente: 'Clínica Aurora', contato: ['Débora', '5571999990201'], valor: 1_120, ativacao: 1_400, produtos: ['linepbx'],
    por: 'camila', responsavel: 'camila', abriu: 170, passos: [{ para: 'Qualificação', dias: 166 }, { para: 'Proposta enviada', dias: 160 }, { para: 'Negociação', dias: 153 }],
    fim: { resultado: 'ganho', dias: 147 } },
  { chave: 'norte-chat', titulo: 'LineChat — 4 atendentes', cliente: 'Distribuidora Norte', contato: ['Paulo', '5571999990202'], valor: 490, ativacao: 500, produtos: ['linechat'],
    por: 'diego', responsavel: 'diego', abriu: 131, passos: [{ para: 'Qualificação', dias: 129 }, { para: 'Proposta enviada', dias: 124 }],
    fim: { resultado: 'ganho', dias: 117 } },
  { chave: 'nova-era', titulo: 'PABX para 80 ramais', empresa: 'Faculdade Nova Era', contato: ['Sérgio', '5571999990203'], valor: 2_400, ativacao: 3_000, produtos: ['linepbx', 'voicenet'],
    por: 'camila', responsavel: 'camila', abriu: 112, passos: [{ para: 'Qualificação', dias: 108 }, { para: 'Proposta enviada', dias: 101 }, { para: 'Negociação', dias: 94 }],
    fim: { resultado: 'perdido', dias: 86, motivo: 'Fechou com a concorrência' } },
  { chave: 'vale-tronco', titulo: 'Tronco SIP com 60 canais', cliente: 'Hospital Vale Verde', contato: ['Renata', '5571999990204'], valor: 1_800, ativacao: 1_200, produtos: ['voicenet'],
    por: 'diego', responsavel: 'diego', abriu: 104, passos: [{ para: 'Qualificação', dias: 103 }, { para: 'Proposta enviada', dias: 99 }, { para: 'Negociação', dias: 93 }],
    fim: { resultado: 'ganho', dias: 88 } },
  { chave: 'amigo-fiel', titulo: 'LineChat — 6 atendentes', empresa: 'Pet Shop Amigo Fiel', contato: ['Lúcia', '5571999990205'], valor: 390, produtos: ['linechat'],
    por: 'diego', responsavel: 'diego', abriu: 75, passos: [{ para: 'Qualificação', dias: 74 }, { para: 'Proposta enviada', dias: 70 }],
    fim: { resultado: 'perdido', dias: 61, motivo: 'Preço' } },
  { chave: 'bompreco-loja', titulo: 'Central para a nova loja', cliente: 'Supermercado Bom Preço', contato: ['Anderson', '5571999990206'], valor: 730, ativacao: 1_600, produtos: ['linepbx', 'equipamentos'],
    por: 'camila', responsavel: 'camila', abriu: 68, passos: [{ para: 'Qualificação', dias: 67 }, { para: 'Proposta enviada', dias: 64 }, { para: 'Negociação', dias: 60 }],
    fim: { resultado: 'ganho', dias: 57 } },
  // ---- o começo do mês passado (a comparação do "Este mês" com o mesmo pedaço do mês passado) ----
  { chave: 'aurora-chat', titulo: 'LineChat para a recepção', cliente: 'Clínica Aurora', contato: ['Débora', '5571999990201'], valor: 320, ativacao: 350, produtos: ['linechat'],
    por: 'camila', responsavel: 'camila', abriu: 52, passos: [{ para: 'Qualificação', dias: 50 }, { para: 'Proposta enviada', dias: 46 }],
    fim: { resultado: 'ganho', dias: 41 } },
  { chave: 'mundo-kids', titulo: 'PABX para a escola', empresa: 'Escola Mundo Kids', contato: ['Patrícia', '5571999990219'], valor: 690, produtos: ['linepbx'],
    por: 'diego', responsavel: 'diego', abriu: 50, passos: [{ para: 'Qualificação', dias: 48 }, { para: 'Proposta enviada', dias: 43 }],
    fim: { resultado: 'perdido', dias: 38, motivo: 'Sem orçamento' } },
  { chave: 'vale-ramais', titulo: 'Mais 20 ramais para o anexo', cliente: 'Hospital Vale Verde', contato: ['Renata', '5571999990204'], valor: 560, produtos: ['linepbx'],
    por: 'diego', responsavel: 'diego', abriu: 49, passos: [{ para: 'Qualificação', dias: 47 }, { para: 'Proposta enviada', dias: 44 }, { para: 'Negociação', dias: 40 }],
    fim: { resultado: 'ganho', dias: 35 } },
  { chave: 'sao-jorge', titulo: 'Troca de operadora — 10 linhas', empresa: 'Mercadinho São Jorge', contato: ['Jorge', '5571999990207'], valor: 180, produtos: ['voicenet'],
    por: 'camila', responsavel: 'diego', abriu: 44, passos: [{ para: 'Qualificação', dias: 41 }],
    fim: { resultado: 'perdido', dias: 30, motivo: 'Sem retorno do cliente' } },
  { chave: 'viver-bem', titulo: 'Omniboard e pesquisa de satisfação', cliente: 'Home Care Viver Bem', contato: ['Cláudia', '5571999990208'], valor: 540, ativacao: 800, produtos: ['linepbx'],
    por: 'diego', responsavel: 'diego', abriu: 39, passos: [{ para: 'Qualificação', dias: 38 }, { para: 'Proposta enviada', dias: 34 }, { para: 'Negociação', dias: 31 }],
    fim: { resultado: 'ganho', dias: 27 } },
  // ---- as que acabaram neste mês ----
  { chave: 'visao-clara', titulo: 'PABX em nuvem — 15 ramais', empresa: 'Ótica Visão Clara', contato: ['Fernanda', '5571999990209'], valor: 610, ativacao: 1_100, produtos: ['linepbx', 'voicenet'],
    campos: { CNPJ: '45.812.033/0001-74' },
    por: 'camila', responsavel: 'camila', abriu: 24,
    passos: [{ para: 'Qualificação', dias: 22 }, { para: 'Proposta enviada', dias: 17 }, { para: 'Negociação', dias: 13 }, { para: ETAPA_QUE_ABRE_A_IMPLANTACAO, dias: 12 }],
    fim: { resultado: 'ganho', dias: 9 } },
  { chave: 'rota-sul', titulo: 'URA para o SAC', empresa: 'Transportadora Rota Sul', contato: ['Marcos', '5571999990210'], valor: 750, produtos: ['linepbx'],
    por: 'diego', responsavel: 'diego', abriu: 26, passos: [{ para: 'Qualificação', dias: 25 }, { para: 'Proposta enviada', dias: 19 }, { para: 'Negociação', dias: 12 }],
    fim: { resultado: 'perdido', dias: 5, motivo: 'Preço' } },
  { chave: 'horizonte-renova', titulo: 'Renovação do contrato de telefonia', cliente: 'Construtora Horizonte', contato: ['Edson', '5571999990211'], valor: 840, produtos: ['voicenet'],
    por: 'camila', responsavel: 'camila', abriu: 20, passos: [{ para: 'Proposta enviada', dias: 16 }, { para: 'Negociação', dias: 8 }],
    fim: { resultado: 'ganho', dias: 2, fechouHaDias: 3 } },
  { chave: 'norte-reports', titulo: 'LineReports para a supervisão', cliente: 'Distribuidora Norte', contato: ['Paulo', '5571999990202'], valor: 240, produtos: ['linereports'],
    por: 'diego', responsavel: 'diego', abriu: 15, passos: [{ para: 'Qualificação', dias: 14 }, { para: 'Proposta enviada', dias: 10 }],
    fim: { resultado: 'perdido', dias: 2, motivo: 'Adiou a decisão' } },
  { chave: 'movimento', titulo: 'LineChat — 12 atendentes', empresa: 'Academia Movimento', contato: ['Tiago', '5571999990212'], valor: 990, ativacao: 900, produtos: ['linechat'],
    campos: { CNPJ: '37.654.012/0001-40' },
    por: 'diego', responsavel: 'diego', abriu: 12,
    passos: [{ para: 'Qualificação', dias: 11 }, { para: 'Proposta enviada', dias: 7 }, { para: 'Negociação', dias: 5 }, { para: ETAPA_QUE_ABRE_A_IMPLANTACAO, dias: 4 }],
    fim: { resultado: 'ganho', dias: 1 } },
  // ---- o funil de agora ----
  { chave: 'beira-mar', etiquetas: ['concorrência', 'retornar'], titulo: 'Atendimento com URA e filas', empresa: 'Hotel Beira Mar', contato: ['Vânia', '5571999990213', 'vania@hotelbeiramar.exemplo.com.br'], valor: 1_580, ativacao: 2_500, produtos: ['linepbx', 'linechat'],
    campos: {
      'Origem de lead': 'Site', CNPJ: '29.184.765/0001-00',
      'Licenças Coorporativas Voz': '14', 'Licenças Callcenter Voz': '6', 'Canais Simultâneos': '12', 'Faixa Numérica': '(71) 3333-4400 a 4419',
      'Licenças Callcenter WhatsApp': '4', 'Licenças Números Oficiais': '1 (o das reservas)',
    },
    por: 'diego', responsavel: 'diego', abriu: 33,
    passos: [{ para: 'Qualificação', dias: 31 }, { para: 'Proposta enviada', dias: 23 }, { para: 'Negociação', dias: 14 }, { para: ETAPA_QUE_ABRE_A_IMPLANTACAO, dias: 2 }],
    descricao: 'Hotel com 60 apartamentos, recepção 24h e central de reservas. Hoje usam uma central analógica alugada.' },
  { chave: 'estrela', etiquetas: ['quente'], titulo: 'PABX em nuvem — 40 ramais', empresa: 'Padaria Estrela', contato: ['Rosa', '5571999990214', 'rosa@padariaestrela.exemplo.com.br'], valor: 1_250, produtos: ['linepbx', 'voicenet'],
    porProduto: { linepbx: 980, voicenet: 270 }, ativacao: 1_900,
    campos: {
      'Origem de lead': 'Instagram',
      'Licenças Coorporativas Voz': '32', 'Licenças Callcenter Voz': '8', 'Canais Simultâneos': '10', 'Faixa Numérica': '(71) 3022-4000 a 4049',
    },
    por: 'camila', responsavel: 'camila', abriu: 18, passos: [{ para: 'Qualificação', dias: 16 }, { para: 'Proposta enviada', dias: 10 }, { para: 'Negociação', dias: 3 }],
    descricao: 'Três lojas e a fábrica. Querem o mesmo número para todas as lojas e a fila do delivery.',
    anotacao: { dias: 1, por: 'camila', texto: 'Mandei a proposta revisada com 10% de desconto na ativação. A Rosa vai falar com o sócio e responde até sexta.', proposta: 'Proposta Padaria Estrela - revisão 2.pdf' } },
  { chave: 'horizonte-canteiro', titulo: 'Central telefônica para o canteiro', cliente: 'Construtora Horizonte', contato: ['Edson', '5571999990211'], valor: 940, ativacao: 1_800, produtos: ['linepbx', 'equipamentos'],
    por: 'diego', responsavel: 'diego', abriu: 13,
    passos: [{ para: 'Qualificação', dias: 12 }, { para: 'Proposta enviada', dias: 6 }, { para: 'Negociação', dias: 5 }, { para: ETAPA_QUE_ABRE_A_IMPLANTACAO, dias: 4 }] },
  { chave: 'bompreco-chat', etiquetas: ['indicação'], titulo: 'LineChat com 8 atendentes', cliente: 'Supermercado Bom Preço', contato: ['Anderson', '5571999990206'], valor: 680, produtos: ['linechat'],
    campos: { 'Origem de lead': 'Cliente da base' },
    por: 'camila', responsavel: 'diego', abriu: 9, passos: [{ para: 'Qualificação', dias: 8 }, { para: 'Proposta enviada', dias: 4 }] },
  { chave: 'farma-mais', titulo: 'Migração das filiais para a nuvem', empresa: 'Rede Farma Mais', contato: ['Gustavo', '5571999990215', 'gustavo@farmamais.exemplo.com.br'], valor: 3_000, produtos: ['linepbx', 'voicenet', 'linechat'],
    porProduto: { linepbx: 1_600, voicenet: 850, linechat: 550 }, ativacao: 6_000,
    campos: {
      'Origem de lead': 'Indicação', 'Indicação': 'Anderson, do Supermercado Bom Preço',
      'Licenças Coorporativas Voz': '84', 'Licenças Callcenter Voz': '14', 'Canais Simultâneos': '30', 'Licenças Callcenter WhatsApp': '14', 'Licenças Números Oficiais': '14 (um por loja)',
    },
    por: 'camila', responsavel: 'camila', abriu: 7, passos: [{ para: 'Qualificação', dias: 5 }],
    descricao: '14 farmácias com central própria em cada uma. Querem uma só central e o atendimento do WhatsApp das lojas junto.' },
  { chave: 'exame-gravacao', titulo: 'Gravação de chamadas', cliente: 'Laboratório Exame Certo', contato: ['Beatriz', '5571999990216'], valor: 360, produtos: ['linepbx'],
    por: 'camila', responsavel: 'camila', abriu: 6, passos: [{ para: 'Qualificação', dias: 4 }] },
  { chave: 'saber', titulo: 'Troca de operadora — 30 linhas', empresa: 'Colégio Saber', contato: ['Helena', '5571999990217'], valor: 420, produtos: ['voicenet'],
    por: 'camila', responsavel: 'camila', abriu: 3 },
  { chave: 'prado-remoto', titulo: 'Ramais para o home office', cliente: 'Escritório Prado & Lima', contato: ['Dra. Lívia', '5571999990218'], produtos: ['linepbx'],
    por: 'luan', responsavel: null, abriu: 1, descricao: 'Pediram pelo WhatsApp: 6 advogados trabalhando de casa, com o ramal no celular.' },
];

// =====================================================================
//  A IMPLANTAÇÃO (Patch 2.3): os cards que as negociações abriram, cada um vivido pelas funções da tela
// =====================================================================

/** Um ponto da Curadoria na prévia. Sem o tipo, é um do modelo (com a dica e o resto dele); o `era` é o nome dele lá. */
type PontoDaCuradoria = { nome: string; era?: string; tipo?: CampoDoModelo['tipo']; opcoes?: string[] };
/**
 * A Curadoria de cada produto como está no painel do Luan (31/12, o comentário dele na lista do LinePBX, no portal da prévia: "ta
 * faltando pontos aqui"): os pontos que ele criou depois do modelo, com os nomes e a ordem dele. Só na prévia: o modelo de um painel
 * novo continua o mesmo.
 */
const CURADORIA_DO_PAINEL_DELE: Record<'linechat' | 'linepbx', PontoDaCuradoria[]> = {
  linechat: [
    { nome: 'Lista de usuários' }, { nome: 'Números' }, { nome: 'Estrutura do chatbot' }, { nome: 'Horário de atendimento' }, { nome: 'Acesso à BM' },
    { nome: 'Documentação API CRM', tipo: 'texto_longo' }, { nome: 'Módulos a ativar' },
  ],
  linepbx: [
    { nome: 'Email Supervisor Callcenter', tipo: 'texto' }, { nome: 'Lista de ramais' }, { nome: 'Usuários do callcenter' }, { nome: 'Horário de atendimento' },
    { nome: 'Modalidade IP Interno', tipo: 'lista', opcoes: ['Fixo', 'Dinâmico'] }, { nome: 'IP do cliente' }, { nome: 'Liberação SBC operadora atual', tipo: 'sim_nao' },
    { nome: 'Contato TI', tipo: 'texto' }, { nome: 'Faixa numérica/rotas de entrada', era: 'Números da rota de entrada' }, { nome: 'Estrutura da URA' }, { nome: 'Módulos a ativar' },
  ],
};
/** Os campos com que o painel da prévia nasce: os do modelo, com a Curadoria acima. */
export const CAMPOS_DA_IMPLANTACAO: CampoDoModelo[] = [
  ...(['linechat', 'linepbx'] as const).flatMap((produto) => CURADORIA_DO_PAINEL_DELE[produto].map((p): CampoDoModelo => {
    if (p.tipo) return { nome: p.nome, tipo: p.tipo, parte: 'Curadoria', produto, dica: '', opcoes: p.opcoes ?? [] };
    const doModelo = MODELO_DA_IMPLANTACAO.campos.find((c) => c.parte === 'Curadoria' && c.produto === produto && c.nome === (p.era ?? p.nome));
    if (!doModelo) throw new Error(`o ponto ${p.nome} (${produto}) não é do modelo`);
    return { ...doModelo, nome: p.nome };
  })),
  ...MODELO_DA_IMPLANTACAO.campos.filter((c) => c.parte !== 'Curadoria'),
];

/** Um campo do card da implantação: pelo nome e pelo produto (o mesmo nome existe no LineChat e no LinePBX). */
export type CampoDaImplantacaoDeExemplo = { produto: 'linechat' | 'linepbx'; nome: string; valor: string | boolean | string[] };
/** Um passo do card: quem mexe, quando, o que preenche (e as caixinhas que marca, pelos nomes) e para onde vai. */
// =====================================================================
//  O PORTAL DO CLIENTE (2.5)
// =====================================================================

/** Quem abre, escreve e preenche pelo portal nos exemplos: a Maria, da Clínica Aurora (o login dela na prévia). */
export const LOGIN_DO_PORTAL_DE_EXEMPLO = 'maria@clinicaaurora.com.br';

/**
 * Os campos da Curadoria que já vêm marcados "O cliente preenche no portal" na prévia (2.5, o pedido do Luan: "uma opção que
 * o cliente vai preencher algumas informações necessárias para a curadoria como ramais, usuários do callcenter, estrutura da
 * URA"): o que o cliente sabe dizer. O IP do cliente, a liberação do SBC, o acesso à BM e os módulos ficam com a equipe.
 */
export const CAMPOS_DO_PORTAL_NA_IMPLANTACAO: Array<{ produto: 'linepbx' | 'linechat'; nome: string }> = [
  { produto: 'linechat', nome: 'Lista de usuários' }, { produto: 'linechat', nome: 'Números' }, { produto: 'linechat', nome: 'Estrutura do chatbot' },
  { produto: 'linechat', nome: 'Horário de atendimento' }, { produto: 'linechat', nome: 'Documentação API CRM' },
  { produto: 'linepbx', nome: 'Email Supervisor Callcenter' }, { produto: 'linepbx', nome: 'Lista de ramais' }, { produto: 'linepbx', nome: 'Usuários do callcenter' },
  { produto: 'linepbx', nome: 'Horário de atendimento' }, { produto: 'linepbx', nome: 'Modalidade IP Interno' }, { produto: 'linepbx', nome: 'Contato TI' },
  { produto: 'linepbx', nome: 'Faixa numérica/rotas de entrada' }, { produto: 'linepbx', nome: 'Estrutura da URA' },
];
/** Os campos que a cliente só vê no portal (2.6.3): o que a equipe colheu e ela confere. */
export const CAMPOS_QUE_O_CLIENTE_VE: Array<{ produto: 'linepbx' | 'linechat'; nome: string }> = [{ produto: 'linepbx', nome: 'IP do cliente' }];

/** Um passo da implantação que o cliente acompanha pelo portal: quem fez (a equipe ou a cliente) e o que preencheu. */
export type PassoDaImplantacaoDoPortal = {
  dias: number; hora: string; de: Pessoa | 'cliente';
  campos?: Array<{ produto: 'linepbx' | 'linechat'; nome: string; valor: string }>;
  /** a equipe aprova o que a cliente mandou e ainda espera (2.6.3) */
  aprovar?: boolean;
};
/**
 * A implantação que a cliente acompanha pelo portal: a unidade nova da Clínica Aurora, na Curadoria (o card foi aberto
 * direto no painel, pelo Lúcio). A Maria preencheu os ramais e o horário pelo portal, a equipe preencheu os usuários do call
 * center por ela ("a gente também vai poder preencher para ele"). Falta o resto. A conversa é no grupo do WhatsApp (2.6.4).
 */
export const IMPLANTACAO_DO_PORTAL: { titulo: string; cliente: string; produtos: string[]; por: Pessoa; dias: number; hora: string; passos: PassoDaImplantacaoDoPortal[] } = {
  titulo: 'Implantação — Clínica Aurora (unidade Pituba)', cliente: AURORA, produtos: ['linepbx', 'linechat'], por: 'lucio', dias: 6, hora: '09:30',
  passos: [
    { dias: 6, hora: '09:40', de: 'lucio', campos: [{ produto: 'linepbx', nome: 'IP do cliente', valor: '187.45.210.18 (o link da unidade Pituba)' }] },
    {
      dias: 4, hora: '15:10', de: 'cliente', campos: [
        { produto: 'linepbx', nome: 'Email Supervisor Callcenter', valor: LOGIN_DO_PORTAL_DE_EXEMPLO },
        { produto: 'linepbx', nome: 'Modalidade IP Interno', valor: 'Dinâmico' },
        { produto: 'linepbx', nome: 'Contato TI', valor: 'Rafael (TI da clínica): (71) 99999-2044' },
        { produto: 'linepbx', nome: 'Lista de ramais', valor: '300 Recepção Pituba\n301 Consultório 1\n302 Consultório 2\n303 Sala de vacinas\n304 Gerência (Juliana)' },
        { produto: 'linepbx', nome: 'Horário de atendimento', valor: 'Segunda a sexta, das 7h às 19h; sábado, das 7h às 12h. Fora do horário: a mensagem de fechado e o WhatsApp da recepção.' },
      ],
    },
    // 2.6.3: o que a cliente manda espera a equipe conferir
    { dias: 4, hora: '16:02', de: 'lucio', aprovar: true },
    { dias: 3, hora: '10:20', de: 'lucio', campos: [{ produto: 'linepbx', nome: 'Usuários do callcenter', valor: 'Recepção Pituba: Ana (300, manhã) e Paula (300, tarde)' }] },
    // a URA que a cliente mandou e ainda espera a equipe (o quadro amarelo no card)
    {
      dias: 1, hora: '17:40', de: 'cliente', campos: [
        { produto: 'linepbx', nome: 'Estrutura da URA', valor: '"Olá, você ligou para a Clínica Aurora, unidade Pituba."\n1 Agendamento → Recepção (300)\n2 Resultados de exames → 303\n3 Falar com a gerência → 304' },
      ],
    },
  ],
};

export type PassoDaImplantacao = {
  dias: number; hora: string; por: Pessoa;
  campos?: CampoDaImplantacaoDeExemplo[];
  /**
   * O checklist do card (2.4.8): os itens que a pessoa inclui (cada linha, um item) e os que ela marca, pelo texto. Os campos
   * Ramais no telefone (os itens vêm da Lista de ramais da Curadoria) e Ramais no softphone (LinePBX, na aba Implantação) só
   * existem na prévia: o modelo não os traz.
   */
  listas?: Array<{ nome: 'Ramais no telefone' | 'Ramais no softphone'; incluir?: string; marcar?: string[] }>;
  para?: 'Configuração' | 'Testes' | 'Concluído' | 'Implantado';
  /** quem fica com o card ao sair da Curadoria (sair da entrada pede o responsável) */
  responsavel?: Pessoa;
};
export const IMPLANTACOES_DE_EXEMPLO: Array<{ negociacao: string; passos: PassoDaImplantacao[] }> = [
  // a Ótica Visão Clara: cliente novo (criado pelo CNPJ da negociação), já implantada — o LinePBX e o VoiceNet ativos, com os módulos
  {
    negociacao: 'visao-clara',
    passos: [
      {
        dias: 12, hora: '14:00', por: 'luan', responsavel: 'bruno', para: 'Configuração',
        campos: [
          { produto: 'linepbx', nome: 'Email Supervisor Callcenter', valor: 'fernanda@oticavisaoclara.com.br' },
          { produto: 'linepbx', nome: 'Modalidade IP Interno', valor: 'Fixo' },
          { produto: 'linepbx', nome: 'IP do cliente', valor: '177.38.90.14' },
          { produto: 'linepbx', nome: 'Liberação SBC operadora atual', valor: true },
          { produto: 'linepbx', nome: 'Contato TI', valor: 'Igor (TI da loja): (71) 99999-6612' },
          { produto: 'linepbx', nome: 'Lista de ramais', valor: '200 Recepção (loja do centro)\n201 Laboratório de lentes\n202 Gerência (Fernanda)\n210 a 221 Vendedores' },
          { produto: 'linepbx', nome: 'Horário de atendimento', valor: 'Seg a sex, 9h às 19h; sáb, 9h às 13h. Fora do horário: a mensagem com o horário e o WhatsApp da loja.' },
          { produto: 'linepbx', nome: 'Faixa numérica/rotas de entrada', valor: '(71) 3322-1500 → URA\n(71) 3322-1501 → direto no laboratório' },
          { produto: 'linepbx', nome: 'Estrutura da URA', valor: '"Bem-vindo à Ótica Visão Clara."\n1 Vendas → fila Vendedores\n2 Óculos prontos e consertos → Laboratório\n3 Falar com a gerência → 202' },
          // a curadoria escolhe os módulos; a configuração marca conforme ativa
          { produto: 'linepbx', nome: 'Módulos a ativar', valor: ['Line Reports', 'NPS'] },
        ],
      },
      {
        dias: 11, hora: '16:30', por: 'bruno', responsavel: 'marina', para: 'Testes',
        listas: [
          { nome: 'Ramais no telefone', marcar: ['200 Recepção (loja do centro)', '201 Laboratório de lentes', '202 Gerência (Fernanda)', '210 a 221 Vendedores'] },
          // o notebook do vendedor ainda não estava na loja: o softphone dele ficou para depois
          { nome: 'Ramais no softphone', incluir: '202 Gerência (Fernanda), no celular\n210 Vendedor (notebook)', marcar: ['202 Gerência (Fernanda), no celular'] },
        ],
        campos: [
          {
            produto: 'linepbx', nome: 'Configuração do ambiente', valor: [
              'Criação do ambiente', 'Configuração dos ramais', 'Configuração da rota de entrada', 'Configuração das URAs e filas',
              'Configuração do FHA', 'Alinhamento do tronco', 'Configuração dos usuários', 'Configuração das equipes',
              'Instalação do LineReports', 'Configuração dos telefones',
            ],
          },
          { produto: 'linepbx', nome: 'Ativação dos módulos', valor: ['Line Reports', 'NPS'] },
        ],
      },
      {
        dias: 10, hora: '11:00', por: 'marina', para: 'Concluído',
        campos: [{ produto: 'linepbx', nome: 'Testes realizados', valor: ['Registro do ramal no ambiente do cliente', 'Login nos acessos do LinePBX Web', 'Ligações ativas e receptivas', 'IP do ambiente estável'] }],
      },
      // a implantação feita junto com o cliente: o cliente ativo
      { dias: 10, hora: '15:30', por: 'luan', para: 'Implantado' },
    ],
  },
  // a Construtora Horizonte (já cliente): o canteiro novo, nos testes
  {
    negociacao: 'horizonte-canteiro',
    passos: [
      {
        dias: 4, hora: '15:00', por: 'luan', responsavel: 'lucio', para: 'Configuração',
        campos: [
          { produto: 'linepbx', nome: 'Modalidade IP Interno', valor: 'Dinâmico' },
          { produto: 'linepbx', nome: 'IP do cliente', valor: '200.165.33.7 (o link do canteiro)' },
          { produto: 'linepbx', nome: 'Lista de ramais', valor: '300 Portaria do canteiro\n301 Engenheiro residente (Edson)\n302 Almoxarifado\n303 a 310 Mestres de obra (sem fio)' },
          { produto: 'linepbx', nome: 'Horário de atendimento', valor: 'Seg a sáb, 7h às 17h. Fora do horário: a portaria (300) toca sempre.' },
          { produto: 'linepbx', nome: 'Módulos a ativar', valor: ['FOP2', 'Callback'] },
        ],
      },
      {
        dias: 3, hora: '10:00', por: 'lucio', responsavel: 'marina', para: 'Testes',
        listas: [
          { nome: 'Ramais no telefone', marcar: ['300 Portaria do canteiro', '302 Almoxarifado'] },
          { nome: 'Ramais no softphone', incluir: '301 Engenheiro residente (Edson)' },
        ],
        campos: [
          {
            produto: 'linepbx', nome: 'Configuração do ambiente', valor: [
              'Criação do ambiente', 'Configuração dos ramais', 'Configuração da rota de entrada', 'Configuração das URAs e filas',
              'Alinhamento do tronco', 'Configuração dos usuários', 'Configuração dos telefones',
            ],
          },
          // o Callback ainda falta ativar
          { produto: 'linepbx', nome: 'Ativação dos módulos', valor: ['FOP2'] },
        ],
      },
      {
        dias: 1, hora: '17:00', por: 'marina',
        campos: [{ produto: 'linepbx', nome: 'Testes realizados', valor: ['Registro do ramal no ambiente do cliente', 'Ligações ativas e receptivas'] }],
      },
    ],
  },
  // a Academia Movimento: cliente novo, na configuração do LineChat
  {
    negociacao: 'movimento',
    passos: [
      {
        dias: 4, hora: '16:00', por: 'luan', responsavel: 'lucio', para: 'Configuração',
        campos: [
          { produto: 'linechat', nome: 'Lista de usuários', valor: 'Tiago (gerente): tiago@academiamovimento.com.br, equipe Gerência\nAna, Bia e Caio (recepção): equipe Recepção\nDuda (vendas de planos): equipe Planos' },
          { produto: 'linechat', nome: 'Números', valor: '(71) 3555-0012 — o WhatsApp da academia (hoje no celular da recepção)' },
          { produto: 'linechat', nome: 'Estrutura do chatbot', valor: '1 Planos e preços → equipe Planos\n2 Horário das aulas → a tabela de horários\n3 Falar com a recepção → equipe Recepção' },
          { produto: 'linechat', nome: 'Horário de atendimento', valor: 'Seg a sex, 6h às 22h; sáb, 8h às 14h. Fora do horário: "Voltamos às 6h" e a tabela de horários.' },
          { produto: 'linechat', nome: 'Acesso à BM', valor: true },
          { produto: 'linechat', nome: 'Módulos a ativar', valor: ['WebChat', 'Dashboard de filas'] },
        ],
      },
      {
        dias: 2, hora: '11:30', por: 'lucio',
        campos: [
          { produto: 'linechat', nome: 'Configuração do ambiente', valor: ['Criação dos usuários', 'Criação das equipes', 'Configuração dos chatbots'] },
          { produto: 'linechat', nome: 'Ativação dos módulos', valor: ['WebChat'] },
        ],
      },
    ],
  },
  // o Hotel Beira Mar: cliente novo, na curadoria (os dois produtos)
  {
    negociacao: 'beira-mar',
    passos: [
      {
        dias: 1, hora: '10:00', por: 'luan',
        campos: [
          { produto: 'linepbx', nome: 'IP do cliente', valor: '189.45.12.90' },
          { produto: 'linepbx', nome: 'Lista de ramais', valor: '200 Recepção (24h)\n201 Reservas\n202 Governança\n210 a 269 Apartamentos' },
          { produto: 'linechat', nome: 'Números', valor: '(71) 3333-4400 — reservas (WhatsApp Business)' },
          { produto: 'linechat', nome: 'Acesso à BM', valor: false },
        ],
      },
    ],
  },
];
