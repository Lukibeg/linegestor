/**
 * Formatos dos dados que a interface recebe do servidor.
 * Espelham as respostas de apps/api. Se a API mudar, muda aqui — e o TypeScript aponta cada tela afetada.
 */
export type Me = {
  id: string; name: string; email: string; roleId: string; roleName: string; roleKey: string | null; permissions: string[]; twoFactor: boolean; recoveryLeft: number;
  /** O usuário SSH desta pessoa: entra no atalho "SSH" das fichas */
  sshUser: string | null;
};
/** Resposta da entrada: ou entrou, ou falta o código de 6 dígitos. */
export type Entrada = { needsCode: boolean; user: Me | null };

/** Administração › Ajustes */
export type AjustesBackup = {
  ativo: boolean; pasta: string; pastaId: string; contaDeServico: string;
  ultimoEnvioEm: string | null; ultimoEnvioOk: boolean | null; ultimoEnvioMsg: string | null; temChave: boolean;
};
export type AjustesAvisos = {
  ativo: boolean; url: string; metodo: 'POST' | 'GET'; cabecalhos: string; corpo: string;
  ultimoTesteEm: string | null; ultimoTesteOk: boolean | null; ultimoTesteMsg: string | null; temToken: boolean;
};

/** Administração › Ajustes › Chamados do LineChat. O token nunca volta: só `temToken`. */
export type AjustesLineChat = {
  ativo: boolean; url: string; appUrl: string; painelId: string; painelNome: string; temToken: boolean;
  /** a primeira leitura completa: dali em diante o histórico de etapas tem hora exata */
  inicioEm: string | null;
  ultimaEm: string | null; ultimaOk: boolean | null; ultimaMsg: string | null; ultimaCompletaEm: string | null;
  /** `excluidos` = marcados como excluídos no LineChat: fora da tela e das contas, mas guardados */
  totais: { cards: number; ativos: number; arquivados: number; movimentos: number; excluidos: number };
  /** os marcados como excluídos no LineChat, os mais recentes primeiro */
  excluidos: Array<{ id: string; key: string | null; number: number | null; title: string; createdAt: string; removedAt: string | null }>;
  execucoes: Array<{ id: string; kind: string; trigger: string; startedAt: string; finishedAt: string | null; ok: boolean; message: string | null }>;
};
export type PainelLineChat = { id: string; title: string; key: string | null; type: string | null };
export type ResultadoSincronizacao = { ok: boolean; mensagem: string; tipo: string; lidos: number; novos: number; movimentos: number; removidos: number; voltaram?: number };

/** Chamados: o que a tela precisa para montar os filtros e dizer se a leitura está em dia. */
export type OpcoesChamados = {
  configurado: boolean;
  painelId: string; painelNome: string; appUrl: string; linkDoPainel: string | null;
  sincronizadoEm: string | null; ultimaOk: boolean | null; ultimaMsg: string | null;
  historicoDesde: string | null;
  totalCards: number; movimentosRegistrados: number;
  /** `isFinal` = fecha o chamado na tela (a escolha da equipe, em Organizar); `finalNoLineChat` = o padrão de lá */
  etapas: Array<{ id: string; title: string; position: number; isInitial: boolean; isFinal: boolean; finalNoLineChat: boolean }>;
  campos: Array<{ key: string; name: string; multiplo: boolean; options: string[] }>;
  etiquetas: Array<{ id: string; name: string; color: string | null }>;
  responsaveis: string[];
  vazio: string;
  /** o dia do chamado mais antigo: o começo do atalho "Tudo" do Período */
  primeiroDia: string;
};
export type { ResumoChamados, LinhaChamado, ItemRanking, Kpi as KpiChamados, PontoSerie, ItemPainel, FormaGrafico, GrupoGrafico } from '@gestor/shared';
/**
 * A arrumação da tela de Chamados, igual para a equipe toda (vazia = a de fábrica): a ordem, a
 * largura, os escondidos, pizza ou barras e os grupos de cada gráfico, e as etapas que fecham o
 * chamado (null = as finais do LineChat).
 */
export type PainelChamados = {
  versao: number;
  itens: import('@gestor/shared').ItemPainel[];
  etapasFechadas: string[] | null;
  atualizadoEm: string | null;
  atualizadoPor: string | null;
};

/** Chamados › Relatórios (1.7): os relatórios, a peça clicada, os ajustes, a arrumação e o Raio-X. */
export type { RelatoriosChamados, RaioXChamados, AjustesRelatorios, LinhaReincidencia, LinhaEquipe, PontoFila, SepararPor, PapelCampo, Causa } from '@gestor/shared';
// os Relatórios do Inventário (1.9): o tipo é o das contas, que servidor e prévia dividem
export type { RelatoriosInventario, AparelhoDoRelatorio, LinhaQuemTem, ItemCadastro } from '@gestor/shared';
export type PecaRelatorio = { titulo: string; itens: import('@gestor/shared').LinhaChamado[]; total: number };
type CampoUsadoTela = { key: string; name: string } | null;
/** A janela "Ajustar" dos Relatórios: os campos usados e a ligação de cada Cliente do card com o cadastro. */
export type AjustesRelatoriosTela = {
  campos: {
    escolhidos: import('@gestor/shared').AjustesRelatorios['campos'];
    usados: Record<'cliente' | 'assunto' | 'tipo' | 'produto', CampoUsadoTela>;
  };
  camposDisponiveis: Array<{ key: string; name: string; multiplo: boolean }>;
  /** cada opção do Cliente do card: quantos chamados, a qual cliente está ligada e como (guardada = alguém escolheu) */
  opcoes: Array<{ opcao: string; n: number; clienteId: string | null; como: 'manual' | 'automatico' | 'nenhum'; guardada: boolean }>;
  clientes: Array<{ id: string; nome: string; razao: string | null }>;
  /** os clientes do Gestor que têm chamados (a lista do Raio-X) */
  ligados: Array<{ clienteId: string; nome: string; n: number; opcoes: string[] }>;
  /** cada tipo de chamado, o grupo do "De quem é a falha" (o valendo e o sugerido pelo nome) e se alguém escolheu */
  tipos: Array<{ tipo: string; n: number; causa: import('@gestor/shared').Causa; sugerida: import('@gestor/shared').Causa; escolhida: boolean }>;
  atualizadoEm: string | null;
  atualizadoPor: string | null;
};
/** O envio automático (1.7): um envio do histórico. */
export type RegistroEnvio = {
  id: string; em: string; dia: string; gatilho: 'agendado' | 'manual' | 'teste'; quem: string | null;
  ok: boolean; mensagem: string; pdf: { id: string; nome: string; bytes: number } | null; itens: string[];
  /** `conversa`: concluída depois de mandar, ou aberta (a FlwChat não deixou); sem ela, a opção estava desligada (2.0.1) */
  destinatarios: Array<{ nome: string; numero: string; ok: boolean; mensagem: string; conversa?: 'concluida' | 'aberta' }>;
  /** de qual envio e de onde saiu (2.4.5; os de antes, o envio que havia, do Legado) */
  envioId?: string | null; origem?: string | null; origemNome?: string | null;
};
/** Um envio da lista (2.4.5): de um painel (ou do Legado), com o horário, os dias, os números e o que vai no PDF. */
export type EnvioTela = {
  id: string; origem: string; origemNome: string; origemSigla: string | null;
  /** o que impede de mandar (o painel desativado, ou que saiu); null = nada */
  origemProblema: string | null;
  ativo: boolean; horario: string; dias: number[];
  destinatarios: import('@gestor/shared').Destinatario[];
  /** "hoje às 18:00", "amanhã às 18:00"… (null = desligado) */
  proximo: string | null;
  /** como foi o envio agendado de hoje, no horário de agora (1.7.1); null = ainda não houve */
  hoje: import('@gestor/shared').EnvioDeHoje | null;
  marcados: { graficos: Array<{ id: string; titulo: string }>; relatorios: Array<{ id: string; titulo: string }>; atualizadoEm: string | null; atualizadoPor: string | null; problema: string | null };
};
/** Administração › Envio automático: a ligação com a FlwChat (sem o token, que fica no cofre), os envios e o histórico. */
export type EnvioAjustesTela = {
  url: string; remetente: string;
  /** concluir a conversa logo depois de mandar (2.0.1; vem ligado) */
  concluirConversa: boolean;
  temToken: boolean;
  configuradoEm: string | null; configuradoPor: string | null;
  envios: EnvioTela[];
  /** de onde um envio pode sair: os painéis de chamados e o Legado do Helena */
  origens: Array<{ id: string; nome: string; sigla: string | null; ativo: boolean }>;
  historico: RegistroEnvio[];
  /** de onde a FlwChat baixa o PDF */
  enderecoPublico: string;
  linkValeDias: number;
};
export type MarcadosEnvioTela = { origem?: string; relatorios: string[]; graficos: string[]; atualizadoEm: string | null; atualizadoPor: string | null };
/** O que a página do PDF de um envio desenha: de um painel (2.4.5) ou do Legado. */
export type PacoteEnvio = PacoteDoLegado | import('@gestor/shared').PacoteDoPainel;
/** O PDF do Legado: os números e os gráficos da aba Hoje dos tickets do LineChat, e os relatórios marcados (período = hoje). */
export type PacoteDoLegado = {
  tipo: 'legado';
  geradoEm: string; dia: string; hhmm: string; painelNome: string; primeiroDia: string;
  resumo: import('@gestor/shared').ResumoChamados;
  graficos: import('@gestor/shared').ItemPainel[];
  relatorioIds: string[];
  relatorios: import('@gestor/shared').RelatoriosChamados | null;
  titulos: string[];
};
/** O Raio-X de um cliente: os chamados dele e o que ele tem no Gestor. */
/** A arrumação da página de Relatórios (igual para a equipe toda): a ordem, os escondidos e os favoritos. */
export type ArrumacaoRelatoriosTela = { ordem: string[]; ocultos: string[]; favoritos: string[]; atualizadoEm: string | null; atualizadoPor: string | null };
export type RaioXCliente = import('@gestor/shared').RaioXChamados & {
  cliente: { id: string; nome: string };
  campoCliente: string | null;
  gestor: { produtos: string[]; dids: number; aparelhos: number };
};

export type ProductChip = { code: string; name: string; color: string };
export type Links = { web: string | null; ssh: string | null; fop2: string | null };

/** Um produto do cliente como aparece na lista: com data de ativação e os módulos ligados. */
export type ClientProduct = ProductChip & { activatedAt: string | null; modules: Array<{ code: string; name: string; activatedAt: string | null }> };
/** Servidor do LinePBX (só os dados que podem virar coluna; senha nunca vem aqui). */
export type ClientServer = { hostingName: string | null; serverIp: string | null; domain: string | null; sshPort: number | null };

export type ClientListItem = {
  id: string; tradeName: string; legalName: string; cnpj: string; archived: boolean; isInternal: boolean;
  /** Endereço da logo: caminho relativo à API, ou nulo. Use `logoSrc()` para montar o src da imagem. */
  logoUrl: string | null;
  notes: string | null; createdAt: string; updatedAt: string;
  products: ClientProduct[]; server: ClientServer | null; links: Links; didCount: number; deviceCount: number; deviceValueCents: number;
};
export type SecretRef = { hasSecret: boolean; secretId: string | null };
/** Um módulo ligado dentro de um produto do cliente (ex.: FOP2 dentro do LinePBX). */
export type SubscriptionModule = {
  id: string; moduleCode: string; moduleName: string; hasSettings: boolean; active: boolean;
  activatedAt: string | null; deactivatedAt: string | null; notes: string | null; settings: Record<string, any> | null;
};
export type Subscription = {
  id: string; productCode: string; productName: string; color: string; hasSettings: boolean; active: boolean;
  activatedAt: string | null; deactivatedAt: string | null; notes: string | null;
  settings: Record<string, any> | null; modules: SubscriptionModule[];
};
/** Configuração de rede padrão dos aparelhos do cliente (aba Equipamentos). A senha do ramal sem fio só diz se existe. */
export type ClientNetwork = { ipAddress: string | null; subnetMask: string | null; defaultRouter: string | null; dns1: string | null; dns2: string | null; note: string | null; wirelessPassword: SecretRef; updatedAt: string };
/** Login e senha padrão dos aparelhos de um MODELO no cliente (todos os GXP1610 dele usam o mesmo). A senha só diz se existe. */
export type ClientDeviceLogin = { id: string; modelId: string; modelName: string; username: string | null; password: SecretRef; note: string | null; updatedAt: string };
export type ClientFull = ClientListItem & { subscriptions: Subscription[]; unitCount: number; contactCount: number; network: ClientNetwork | null; deviceLogins: ClientDeviceLogin[] };
/** Uma unidade do cliente (Matriz, filial, loja), com endereço e o IP fixo de saída da rede dela. */
export type ClientUnit = { id: string; name: string; isMain: boolean; address: string | null; egressIp: string | null; note: string | null; createdAt: string; deviceCount: number };

export type Circuit = {
  id: string; name: string; code: string; keyNumber: string | null; carrierId: string | null; carrierName: string | null; channels: number;
  ownerClientId: string | null; ownerName: string | null; monthlyValueCents: number | null;
  /** por IP (IP da operadora + IP do PBX) ou por login e senha do tronco */
  authType: 'ip' | 'login';
  signalingIp: string | null; authIp: string | null;
  authUsername: string | null; authPassword: SecretRef; notes: string | null; dids: { total: number; assigned: number; free: number };
  /** true = tronco do próprio cliente, com outra operadora. Só aparece com "links de terceiros" ligado. */
  thirdParty: boolean;
  /** o link cancelado (2.4.6): desde quando, por quê, quem registrou e quando; nulo = ativo. Só aparece com "Mostrar cancelados". */
  cancelamento: { dia: string; motivo: string | null; por: string | null; em: string | null } | null;
};
/** Os cartões no topo da tela de Circuitos (obedecem aos mesmos filtros da lista). */
export type CircuitSummary = { circuits: number; channels: number; monthlyValueCents: number; dids: { total: number; assigned: number; free: number } };
/** Os cartões no topo do Inventário (obedecem aos mesmos filtros da lista). */
export type InventorySummary = { inStock: number; withClients: number; inactive: number; valueWithClientsCents: number; filtrado: boolean };

export type Did = {
  id: string; number: string; numberFormatted: string; free: boolean; circuitId: string | null; circuitName: string | null; circuitCode: string | null; carrierName: string | null;
  clientId: string | null; clientName: string | null; ownerClientId: string | null; ownerName: string | null; note: string | null;
  /** o número está em uso no cliente (só faz sentido com cliente; livre é sempre false) */
  inUse: boolean;
  /** o circuito deste número não é da VoiceNet */
  thirdParty?: boolean;
  /** o circuito deste número foi cancelado (2.4.6) */
  cancelled?: boolean;
};

export type DeviceModel = {
  id: string; code: string; name: string; categoryId: string | null; categoryName: string | null;
  /** Caminho da foto relativo à API (use `logoSrc()`), ou nulo */
  imageUrl: string | null;
  /** Valor de cada unidade deste modelo, em centavos */
  valueCents: number | null;
  /** `ownValue` = quantos aparelhos têm valor próprio, diferente do modelo */
  counts: { total: number; inStock: number; withClients: number; sold: number; inactive: number; ownValue: number };
};
export type Device = {
  /** `mac` é nulo em aparelho sem MAC; `identificacao` já vem pronta: MAC, N/S ou "não aplicável" */
  id: string; modelId: string; modelName: string; modelCode: string; mac: string | null; macFormatted: string; macSecondary: string | null;
  serialNumber: string | null; identificacao: string; identificacaoTipo: 'mac' | 'serie' | 'nenhum';
  clientId: string | null; clientName: string | null; unit: string | null; currentModality: string | null; condition: string;
  /** o valor que vale: o próprio, ou o do modelo */
  valueCents: number | null;
  /** só o valor próprio (vazio = usa o do modelo) */
  ownValueCents: number | null;
  modelValueCents: number | null;
  modelImageUrl: string | null;
  ip: string | null; location: string | null; note: string | null;
  history?: Array<{ id: string; modality: string; modalityName: string; fromName: string | null; toName: string | null; unit: string | null; newCondition: string | null; note: string | null; userName: string; createdAt: string; recibos: ReciboDeEntrega[] }>;
};
/**
 * Um arquivo do recibo de entrega da movimentação (1.9, decisão 0042) — os dados, nunca o arquivo.
 * `url`: no sistema, o caminho na API (passa por `logoSrc`); na prévia, o próprio arquivo ("data:…").
 */
export type ReciboDeEntrega = { id: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string; url: string; quem: string | null };
export type Movement = {
  id: string; modality: string; modalityName: string; fromClientId: string | null; fromName: string | null; toClientId: string | null; toName: string | null;
  /** unidade do cliente de destino */
  unit: string | null;
  newCondition: string | null; note: string | null; userName: string; createdAt: string; items: Array<{ modelName: string; quantity: number }>;
  /** cada aparelho desta movimentação */
  devices: Array<{ id: string; modelName: string; identificacao: string }>;
  /** o recibo de entrega (só na movimentação para cliente), na ordem em que foi anexado */
  recibos: ReciboDeEntrega[];
};

export type Dashboard = {
  /** Quem está com mais valor nosso na mão (locação + comodato), para o gráfico do Painel */
  valorPorCliente: Array<{ clientId: string; nome: string; n: number; valorCents: number }>;
  clients: { active: number; byProduct: Array<ProductChip & { n: number }> };
  dids: { total: number; assigned: number; free: number };
  circuits: Array<{ id: string; name: string; carrierName: string | null; channels: number; total: number; assigned: number; free: number }>;
  devices: { inStock: number; withClients: number; inactive: number; valueWithClientsCents: number };
  alerts: Array<{ kind: string; severity: 'warning' | 'critical'; message: string; count: number; link: string }>;
  recentMovements: Array<{ id: string; modality: string; modalityName: string; fromName: string | null; toName: string | null; userName: string; createdAt: string }>;
  recentAudit: Array<{ id: string; action: string; summary: string; userName: string | null; createdAt: string }>;
  /** Como andam os projetos abertos (a faixa do Painel) */
  projetos: {
    abertos: number; atrasados: number; travados: number;
    items: Array<{ id: string; name: string; andamento: number; faltam: number; total: number; atrasado: boolean }>;
  };
};

export type SearchResult = {
  clients: Array<{ id: string; name: string; legalName: string; cnpj: string }>;
  dids: Array<{ id: string; number: string; numberFormatted: string; clientName: string | null; circuitName: string | null }>;
  circuits: Array<{ id: string; name: string; code: string; carrierName: string | null }>;
  devices: Array<{ id: string; mac: string | null; serialNumber?: string | null; macFormatted: string; unit: string | null; modelName: string; clientName: string | null }>;
};

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number; free?: number };
export type Option = { id: string; name: string; isInternal?: boolean; internalCode?: string | null; /** com withProducts: códigos dos produtos ligados */ products?: string[]; /** com withProducts: "produto:módulo" ligados */ modules?: string[] };
/** Resposta do cadastro em massa */
export type CadastroEmMassa = { created: number; modelName: string; tipo: 'mac' | 'serie' | 'nenhum' };
export type CatalogItem = { id: string; name: string; active: boolean };
export type ProductModule = {
  id: string; code: string; name: string; description: string | null; hasSettings: boolean; sortOrder: number; active: boolean;
  /** o sistema guarda campos dele na ficha do cliente (FOP2, Omniboard): não vai para a lixeira */
  protegido?: boolean;
  /** quantos clientes têm o módulo ligado hoje */
  activeClients?: number;
};
export type Product = {
  id: string; code: string; name: string; color: string; description: string | null; hasSettings: boolean; sortOrder: number; active: boolean; modules: ProductModule[];
  /** o sistema depende dele (LinePBX, VoiceNet, Equipamentos): não pode ser excluído */
  protegido?: boolean;
  /** quantos clientes assinam hoje */
  activeClients?: number;
};
/**
 * `whatsapp`: só os dígitos, com o 55 (os avisos dos chamados, 2.0.1); `whatsappAvisos` falso = pausado. `recebeNovidades`
 * falso (2.4.12): as notas de atualização não abrem no login (o usuário do Dashboard).
 */
export type User = { id: string; name: string; email: string; active: boolean; roleId: string; roleName: string; lastLoginAt: string | null; whatsapp: string | null; whatsappAvisos: boolean; recebeNovidades: boolean };
/** O papel; `userCount`: as pessoas ativas com ele; `inactiveCount` (2.4.12): as desativadas, que ainda o seguram (o Apagar recusa). */
export type Role = { id: string; key: string | null; name: string; description: string | null; permissions: string[]; isSystem: boolean; userCount: number; inactiveCount?: number };
export type AuditItem = { id: string; action: string; entityType: string; entityId: string | null; summary: string; before: unknown; after: unknown; userName: string | null; createdAt: string };
export type TrashItem = { type: string; id: string; label: string; deletedAt: string };
export type ImportPlan = { entity: string; rows: Array<{ line: number; action: 'create' | 'update' | 'error' | 'skip'; key: string; errors: string[] }>; summary: { create: number; update: number; error: number; skip: number; total: number } };

/** Um item (cartão) de uma nota de novidades. `imageUrl` é caminho relativo à API (use `logoSrc()`). */
export type NovidadeItem = { id: string; kind: 'novo' | 'melhorou' | 'corrigido' | 'atencao'; title: string; text: string | null; sortOrder: number; imageUrl: string | null };
/**
 * O vídeo do patch (1.9, decisão 0046): com vídeo, é ele que abre no login, no lugar dos cartões.
 * `url` é relativa à API (use `logoSrc()`); na prévia já vem pronta.
 */
export type VideoNovidade = { id: string; url: string; nome: string; tamanho: number; tipo: string };
/** Uma nota de versão. `publishedAt` nulo = rascunho (só quem administra enxerga). */
export type Novidade = {
  id: string; version: string; title: string; summary: string | null;
  publishedAt: string | null; createdAt: string; updatedAt: string;
  /** esta pessoa já marcou "Li e entendi" (ou "Assisti e entendi") */
  lida: boolean;
  /** quantas pessoas já leram, de quantas pessoas ativas existem */
  leituras: number; pessoas: number;
  items: NovidadeItem[];
  video: VideoNovidade | null;
};
/** A nota que abre no login: só o necessário para o pop-up. */
export type NovidadePendente = { id: string; version: string; title: string; summary: string | null; publishedAt: string | null; items: NovidadeItem[]; video: VideoNovidade | null };
/** Quem já leu uma nota e quem ainda não. */
export type LeiturasNovidade = { version: string; title: string; publishedAt: string | null; pessoas: Array<{ id: string; name: string; email: string; readAt: string | null }> };

/** As situações de um cliente dentro de um projeto. */
export type SituacaoProjeto = 'pendente' | 'andamento' | 'travado' | 'concluido' | 'nao_se_aplica';
export type ContagemProjeto = Record<SituacaoProjeto, number>;

/** Uma cor de opção, as mesmas do resto do sistema. */
export type CorOpcao = (typeof import('@gestor/shared').CORES_OPCAO)[number];
/** Uma opção de etapa em lista. `conclui` = escolher esta opção resolve a etapa. */
export type OpcaoEtapa = { id: string; label: string; tone: CorOpcao; conclui: boolean };
/** Uma etapa (coluna): caixinha (feito/não feito) ou lista de opções coloridas. */
export type EtapaProjeto = { id: string; title: string; kind: 'check' | 'escolha'; options: OpcaoEtapa[]; sortOrder: number };
/** Uma linha da lista: o cliente dentro do projeto, com as etapas que já marcaram nele. */
export type ClienteDoProjeto = {
  id: string; clientId: string; clientName: string; arquivado: boolean;
  assigneeId: string | null; assigneeName: string | null;
  status: SituacaoProjeto; blockedReason: string | null; doneAt: string | null;
  /** o que está marcado em cada etapa; `valor` é o id da opção, nas etapas de lista */
  feitas: Array<{ stepId: string; valor: string | null; doneAt: string; quem: string | null }>;
};
export type ComentarioProjeto = { id: string; projectClientId: string | null; body: string; autor: string; userId: string | null; createdAt: string };
export type AnexoProjeto = { id: string; projectClientId: string | null; fileName: string; mimeType: string; sizeBytes: number; createdAt: string; quem: string };

/** O projeto na lista: só o cabeçalho e o quanto já andou. */
export type ProjetoResumo = {
  id: string; name: string; goal: string | null; status: 'aberto' | 'concluido' | 'cancelado';
  dueDate: string | null; ownerId: string | null; ownerName: string | null;
  closedAt: string | null; createdAt: string; updatedAt: string;
  etapas: number; total: number; faltam: number; contagem: ContagemProjeto;
  andamento: number; atrasado: boolean;
};

/**
 * O projeto aberto: tudo o que a ficha mostra.
 * Os números vêm em `resumo` (na lista eles ficam soltos no cabeçalho, porque lá não há detalhe).
 */
export type Projeto = {
  id: string; name: string; goal: string | null; status: 'aberto' | 'concluido' | 'cancelado';
  dueDate: string | null; ownerId: string | null; ownerName: string | null;
  closedAt: string | null; createdAt: string; updatedAt: string;
  etapas: EtapaProjeto[];
  clientes: ClienteDoProjeto[];
  comentarios: ComentarioProjeto[];
  anexos: AnexoProjeto[];
  resumo: {
    total: number; faltam: number; contagem: ContagemProjeto; andamento: number;
    etapasFeitas: number; etapasTotais: number; atrasado: boolean;
    /** Como está cada passo: quantos clientes em cada opção (ou feito/falta, na caixinha) */
    porEtapa: Array<{
      stepId: string; title: string; kind: 'check' | 'escolha';
      total: number; resolvidas: number; faltam: number;
      faixas: Array<{ valor: string; label: string; tone: CorOpcao; conclui: boolean; n: number }>;
    }>;
  };
  podeTrabalhar: boolean; podeGerenciar: boolean;
};

/** O projeto visto da ficha do cliente: onde ele está e como. */
export type ProjetoDoCliente = {
  projectClientId: string; projectId: string; name: string; projectStatus: string; dueDate: string | null;
  status: SituacaoProjeto; blockedReason: string | null; assigneeId: string | null; assigneeName: string | null;
  feitas: number; etapas: number;
};


// ---------- Base de conhecimento (Patch 1.8) ----------

export type { LigacaoArtigo, TipoLigacao, PedacoTrecho, ArtigoCurto, LinhaDiferenca, ArtigoGravar, AnexoNovoArtigo } from '@gestor/shared';
import type { PedacoTrecho as _Trecho, TipoLigacao as _Tipo, ArtigoCurto as _Curto } from '@gestor/shared';

/** Uma ligação já com o nome (o cliente "Clínica Aurora", o chamado "IS-3607" com o título…). */
export type LigacaoMostrada = { tipo: _Tipo; alvo: string; nome: string; extra: string | null; href: string | null; existe: boolean };
export type ArtigoNaLista = {
  id: string; numero: number; codigo: string; titulo: string; situacao: 'rascunho' | 'publicado';
  obrigatoria: boolean;
  /** só nos de leitura obrigatória: esta pessoa já leu (depois do pedido)? */
  lidaPorMim: boolean | null;
  autor: string | null; atualizadoPor: string | null; atualizadoEm: string; publicadoEm: string | null;
  ligacoes: LigacaoMostrada[];
  /** o pedaço do texto onde a busca achou, com as palavras em destaque */
  trecho: _Trecho[] | null;
  /** o começo do texto, quando não há busca */
  resumo: string | null;
  /** quantos comentários o artigo tem */
  comentarios: number;
};
export type ListaBase = Page<ArtigoNaLista> & { podeEscrever: boolean; podeCuidar: boolean };
/** `url` é relativa à API (como a logo do cliente); na prévia, a imagem embutida */
export type AnexoArtigo = { id: string; fileName: string; mimeType: string; sizeBytes: number; inline: boolean; createdAt: string; url: string };
export type Artigo = {
  id: string; numero: number; codigo: string; titulo: string;
  oQueAcontece: string | null; comoResolver: string | null; porQueAcontece: string | null; palavrasDoCliente: string[];
  situacao: 'rascunho' | 'publicado'; versao: number;
  autor: { id: string; nome: string } | null; atualizadoPor: string | null;
  criadoEm: string; atualizadoEm: string; publicadoEm: string | null;
  ligacoes: LigacaoMostrada[];
  anexos: AnexoArtigo[];
  obrigatoria: { desde: string; por: string | null; lidaPorMim: boolean; lidos: number; pessoas: number } | null;
  /** do mais novo para o mais antigo */
  comentarios: ComentarioDoArtigo[];
  podeEditar: boolean; podeApagar: boolean; podeCuidar: boolean; podeComentar: boolean;
};
/** Um comentário no artigo (pedido do Luan na prévia do 1.8): fica registrado quem e quando. */
export type ComentarioDoArtigo = { id: string; texto: string; autor: string; em: string; podeApagar: boolean };
export type OpcoesBase = {
  produtos: Array<{ id: string; nome: string; cor: string; modulos: Array<{ id: string; nome: string }> }>;
  /** o nome do campo Assunto do LineChat (o mesmo dos Relatórios); null = sem LineChat */
  campoAssunto: string | null;
  assuntos: string[];
  clientes: Array<{ id: string; nome: string }>;
  modelos: Array<{ id: string; nome: string }>;
  operadoras: Array<{ id: string; nome: string }>;
  projetos: Array<{ id: string; nome: string; situacao: string }>;
  autores: Array<{ id: string; nome: string }>;
};
export type VersoesArtigo = { atual: number; versoes: Array<{ versao: number; por: string | null; em: string; nota: string | null }> };
export type TextoVersao = { versao: number; titulo: string; oQueAcontece: string | null; comoResolver: string | null; porQueAcontece: string | null; palavrasDoCliente: string[] };
export type LeiturasArtigo = { desde: string | null; lidos: Array<{ nome: string; em: string }>; faltam: Array<{ nome: string }> };
export type PendentesBase = { naoLidas: number; artigos: Array<{ numero: number; codigo: string; titulo: string; desde: string }> };
export type LigadosBase = { total: number; artigos: Array<{ id: string; numero: number; codigo: string; titulo: string }> };
export type ArtigosDosChamados = Record<string, _Curto[]>;
export type DoChamado = { chamado: { id: string; key: string | null; titulo: string; link: string | null }; titulo: string; oQueAcontece: string | null; ligacoes: LigacaoMostrada[] };
export type GravadoArtigo = { numero: number; codigo: string; situacao: string; versao: number };

// ---------- a IA da base (1.8), com o provedor que a administração escolher ----------

export type ProvedorIa = 'anthropic' | 'openai' | 'google' | 'compativel';
/** Para as telas da base: a IA está pronta? (o modelo e o provedor vão no "Perguntar à IA") */
export type SituacaoIa = { ativa: boolean; modelo: string; provedor: string };
export type RespostaIa = {
  /** a resposta, linha a linha; cada linha com os artigos de onde saiu (texto vazio = linha em branco) */
  trechos: Array<{ texto: string; fontes: number[] }>;
  /** os citados primeiro, depois os outros que foram para a IA */
  artigos: Array<{ numero: number; codigo: string; titulo: string; citado: boolean }>;
  achou: boolean;
  modelo: string;
  provedor: string;
  /** em dólar; null = o preço do modelo não foi informado em Ajustes */
  custo: number | null;
};
export type RascunhoIa = { titulo: string; oQueAcontece: string; comoResolver: string; porQueAcontece: string; palavrasDoCliente: string[]; custo: number | null; modelo: string; provedor: string };
export type AjustesIa = {
  ativo: boolean;
  provedor: ProvedorIa;
  modelo: string;
  modeloNome: string | null;
  /** só no "compatível" */
  endereco: string | null;
  /** dólar por milhão de tokens (opcional) */
  precoEntrada: number | null;
  precoSaida: number | null;
  temChave: boolean;
  /** de qual provedor é a chave guardada */
  chaveDe: ProvedorIa | null;
  /** no compatível, o serviço da chave guardada ("api.deepseek.com"): ela só vai para lá */
  chaveEndereco: string | null;
  ultimoTesteEm: string | null; ultimoTesteOk: boolean | null; ultimoTesteMsg: string | null;
  /** custo: null = sem o preço do modelo */
  uso: { mes: string; perguntas: number; rascunhos: number; propostas?: number; entrada: number; saida: number; custo: number | null };
};
export type SalvarAjustesIa = {
  ativo: boolean; provedor: ProvedorIa; modelo: string; modeloNome: string | null; endereco: string | null;
  precoEntrada: number | null; precoSaida: number | null;
  /** em branco = manter a guardada */
  chave?: string;
};
export type ModeloIa = { id: string; nome: string };

// ---------- Portal do cliente (Patch 1.8) ----------

export type { TutorialGravar, PortalAjustes, SituacaoAcesso, TipoArquivoPortal, ArquivoDoPortal } from '@gestor/shared';
// 2.5: os chamados, a implantação, a empresa, os avisos e o uso (os formatos moram no @gestor/shared)
export type {
  MostraDoPortal, SecaoDoPortal, SituacaoNoPortal, ChamadoDoPortal, ChamadoDoPortalInteiro, ComentarioDoPortal, PortalNaFicha, FaseNoPortal, CampoNoPortal, ImplantacaoNoPortal,
  PedidoDaConversa, ResultadoDoPreenchimento, SituacaoDoPedido,
  FichaDaProposta, PropostaNaLista, Proposta, VersaoDaProposta, ArquivoDaProposta, NegociacaoParaLigar, NegociacaoDaProposta, LigarProposta, ColunaDaProposta, ResumoDoGerador, PropostaDoCard, AnexarProposta, NovaVersaoAnexada, SubstituirArquivo, OrigemDaProposta, ClienteParaAFicha,
  EmpresaNoPortal, EquipamentosNoPortal, ModeloNoPortal, AparelhoNoPortal, ReciboNoPortal, ModalidadeNoPortal, ResumoDoPortal, PortalAbrirChamadoEntrada, PortalAjustesEntrada, PeriodoDoRelatorioDoPortal, RelatorioDosChamadosNoPortal,
  TomDoAviso, PublicoDoAviso, AvisoDoPortal, AvisoDoPortalNaEquipe, AvisoDoPortalGravarEntrada, PublicoDoAvisoEntrada, EnvioDoAviso, EnvioDoCanal, DestinatariosDoAviso,
  OpcoesDoWhatsAppNoAviso, WhatsAppDoAviso, TestarAvisoEntrada, MandarAvisoEntrada, QuemViu, PessoaDoPublico, PaginaDoAviso, NumeroDoLineChat, ModeloNaoAprovado,
  UsoDoPortal, TutorialNoUso, BuscaNoUso, QuemNoTutorial, RespostaNoUso, VisitaNoUso, EmailAjustesTela, EmailAjustesEntrada, SegurancaDoEmail,
} from '@gestor/shared';
import type { TipoDeArtigoDoPortal, TopicoNoCartao } from '@gestor/shared';
export type { TopicoDoPortal, TopicoNoCartao, TopicoCriar, ProdutoComIcone } from '@gestor/shared';
import type { ArquivoDoPortal, OndeChega as _OndeChega, SituacaoAcesso as _SitAcesso, PortalAjustes as _AjustesPortal, MostraDoPortal as _Mostra, AvisoDoPortalNaEquipe as _AvisoEquipe } from '@gestor/shared';

export type ProdutoDoPortal = { id: string; nome: string; cor: string };
/** O cartão do tutorial: a lista da equipe e as do cliente. `caminho` é o link (/portal/a/12-…). */
export type CartaoTutorial = {
  id: string; numero: number; titulo: string; resumo: string | null;
  /** tutorial ou notícia (08/12); o `caminho` da notícia é /portal/noticias/14-… */
  tipo: TipoDeArtigoDoPortal;
  produto: ProdutoDoPortal | null; modulo: { id: string; nome: string } | null;
  /** o tópico (2.6): a parte do produto onde o tutorial aparece no portal; nulo = "Outros" (e sempre na notícia) */
  topico: TopicoNoCartao | null;
  destaque: boolean; atualizadoEm: string; caminho: string;
  /** tem o vídeo principal (1.9) */
  temVideo: boolean;
  /** a notícia que só os supervisores dos clientes veem (2.6.6); o tutorial é sempre de todos */
  soSupervisores: boolean;
};
/** `trecho`: onde a busca bateu (só com busca) */
export type TutorialNaLista = CartaoTutorial & { situacao: 'rascunho' | 'publicado'; visualizacoes: number; autor: string | null; atualizadoPor: string | null; trecho?: Array<{ texto: string; achado: boolean }> | null };
export type Tutorial = TutorialNaLista & { texto: string | null; versao: number; criadoEm: string; publicadoEm: string | null; arquivos: ArquivoDoPortal[]; videoPrincipal: ArquivoDoPortal | null };
export type GravadoTutorial = { numero: number; versao: number; situacao: 'rascunho' | 'publicado'; caminho: string };
export type OpcoesPortal = { produtos: Array<ProdutoDoPortal & { modulos: Array<{ id: string; nome: string }> }> };
/**
 * Um acesso ao portal (1.9: o login e a senha são do suporte; `senhaGuardada` = dá para ver a senha). `contato`, `whatsapp` e `email` (2.6.6):
 * o contato do cliente que é esta pessoa, e por onde os avisos chegam nela. `supervisor` (2.6.6): recebe e vê também o que é só para eles.
 */
export type AcessoPortal = _OndeChega & {
  supervisor: boolean;
  id: string; nome: string; login: string; clienteId: string; cliente: string;
  situacao: _SitAcesso; motivo: string | null; senhaGuardada: boolean;
  ultimoAcesso: string | null; acessos: number; criadoPor: string | null; criadoEm: string;
};
export type AcessosDoCliente = { naBase: boolean; motivo: string | null; acessos: AcessoPortal[] };
export type EspacoPortal = { videos: number; bytesVideos: number; arquivos: number; bytesArquivos: number };
// o lado do cliente
/**
 * Quem está no portal. `equipe` = entrou com o login do Gestor (decisão 0044): o "cliente" é a Equipe Ingline e vê todos os tutoriais.
 * `mostra` (2.5): o que esta sessão vê além dos tutoriais — os Meus chamados, o Abrir chamado, a Implantação e a Minha empresa.
 * `icones` (2.6.4): o endereço do ícone de cada produto que tem um, pelo id; sem ícone, a tela mostra a primeira letra.
 */
export type EuPortal = {
  nome: string; login: string; equipe: boolean; cliente: { nome: string; logo: string | null }; portal: _AjustesPortal; mostra: _Mostra; icones: Record<string, string>;
};
/** O que o "Entrar" responde: quem entrou, ou que falta o código de 6 dígitos (a equipe que usa o código no Gestor). */
export type EntradaPortal = EuPortal | { precisaCodigo: true };
/** O que a tela de entrar mostra: o nome do portal e o contato do suporte (o horário de atendimento não aparece, 08/12). */
export type SobrePortal = { titulo: string; whatsapp: string | null; email: string | null };
/**
 * O Início: os produtos (com quantos tutoriais), as três notícias mais recentes (08/12, no lugar dos destaques) e os
 * tutoriais novos. `total`: os tutoriais que a pessoa vê.
 */
export type InicioPortal = {
  portal: _AjustesPortal; produtos: Array<ProdutoDoPortal & { tutoriais: number }>; geral: number;
  noticias: NoticiaNoPortal[]; recentes: CartaoTutorial[]; total: number;
};
/** Uma notícia no feed (08/12): a data em que foi publicada e a capa (a primeira imagem do texto; nula: o portal desenha). */
export type NoticiaNoPortal = {
  id: string; numero: number; titulo: string; resumo: string | null; caminho: string;
  produto: ProdutoDoPortal | null; modulo: { id: string; nome: string } | null; temVideo: boolean; soSupervisores: boolean;
  publicadaEm: string; capa: { id: string; url: string } | null;
};
/** A notícia inteira: o texto, os arquivos e o vídeo do alto. */
export type NoticiaDoCliente = NoticiaNoPortal & { texto: string | null; arquivos: ArquivoDoPortal[]; videoPrincipal: ArquivoDoPortal | null };
export type TutorialAchado = CartaoTutorial & { trecho: Array<{ texto: string; achado: boolean }> | null };
/** `minhaAvaliacao` (2.5): o que esta pessoa respondeu no "Isso resolveu?" (nulo: ainda não respondeu) */
export type TutorialDoCliente = CartaoTutorial & { texto: string | null; publicadoEm: string | null; arquivos: ArquivoDoPortal[]; videoPrincipal: ArquivoDoPortal | null; minhaAvaliacao: boolean | null };
/** Um painel que pode entrar nos Meus chamados do portal (`implantacao`: é o da implantação — os cards dele têm a página própria). */
export type PainelParaOPortal = { id: string; nome: string; sigla: string; implantacao: boolean };
/** Os avisos do portal na tela da equipe; `canais`: o que falta para o aviso sair por cada um (nulo: pronto). */
export type AvisosDoPortalNaEquipe = { items: _AvisoEquipe[]; canais: { email: string | null; whatsapp: string | null } };

export class ApiError extends Error {
  /** `details` costuma ser a lista de campos inválidos, mas alguns erros do banco mandam um texto. */
  constructor(public status: number, message: string, public details: Array<{ field: string; message: string }> | string | null = null) { super(message); }
}

// ---------- os chamados do Gestor (2.0, decisão 0047): os formatos moram no @gestor/shared ----------
export type {
  OpcoesAtendimento, QuadroAtendimento, ColunaQuadro, CartaoChamado, SugestaoDeChamado, FichaChamado, MeuDia, ResumoDoPainel, AvisosNaTela, AvisoNaTela, CadastroDoCliente, Painel, EtapaPainel,
  TextoComImagem, ImagemDoTexto, PlanoDoFaturamento, PedidoDoFaturamento, PedidoDoFaturamentoEntrada,
  AjustesDoPainel, Assunto, AssuntoCurto, EventoChamado, AnotacaoChamado, AnexoChamado, TempoGasto, CasoOperadora, PassoTrajetoria, LigacaoMostradaChamado,
  ReferenciaMostrada, GrafoChamado, NoGrafo, ArestaGrafo, Agendado, AvisosChamadosTela, WebhookTela, ChaveApiTela, IntegracoesTela, SugestaoIa,
  TipoLigacaoChamado, ChamadoCriarEntrada, ChamadoAlterarEntrada, MoverEntrada, ChecklistEntrada, ListaDoCampoEntrada, ChecklistNaImplantacaoEntrada, TempoEntrada, OperadoraCasoEntrada, PainelGravarEntrada,
  EtapaGravarEntrada, AssuntoGravarEntrada, AgendadoGravarEntrada, AvisosChamadosEntrada, WebhookGravarEntrada, AjustesPrazos,
  CampoObrigatorio, TipoEtapa, ItemChecklist, SituacaoDoChamado, Prioridade, Gravidade, Alcance, EstadoPrazo, TipoEspera, PessoaCurta, RegraAgendado,
  EventoAviso, CanaisDoAviso, CorPainel, TipoChamado, Origem, Nivel, CampoPersonalizado, CampoGravarEntrada, CaixinhasGravarEntrada, GruposGravarEntrada, GrupoDeCampos, CamposDoSistemaEntrada, CampoDoSistema, TipoCampo,
  OpcaoDoCampo, OpcaoIncluirEntrada, EtiquetaNoPainel, ValorDoCampo, ValoresDosCampos, Obrigatorio, CorEtiqueta, EtiquetaComCor, EtiquetaDoCatalogo, EtiquetaGravarEntrada, EtiquetaEditarEntrada, EtiquetaEditarPeloNomeEntrada,
  ModelosDoLineChat, ModeloDoLineChat, ModeloAprovado, EnvioAoCliente, TipoArquivoDoModelo,
  RoboTela, MapaDoRobo, MapaDoRoboEntrada, PreviaDoRobo, UltimoPedidoDoRobo,
  AjustesDaNia, AjustesDaNiaEntrada,
  TipoDePainel, ResultadoDaVenda, RelatorioDeVendas, FiltroDoRelatorioDeVendas,
  RelatoriosDoPainel, FiltroDosRelatorios, ArrumacaoDosRelatorios, ArrumacaoDosRelatoriosLida, ChamadoDoRelatorio,
} from '@gestor/shared';

/** A conversa com a IA de uma proposta (2.6.1): a IA da base (ligada ou não) e os pedidos */
export type ConversaDaProposta = { ia: { ativa: boolean; modelo: string; provedor: string }; pedidos: import('@gestor/shared').PedidoDaConversa[] };
