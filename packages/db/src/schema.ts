/**
 * =====================================================================
 *  Ingline Gestão — definição do banco de dados
 *
 *  Como ler: cada `pgTable` é uma tabela. Cada linha dentro dela é uma coluna.
 *  O comentário logo acima explica o que aquilo guarda — em português, para quem não programa.
 *
 *  Grupos: 1. Clientes e produtos · 2. Numeração · 3. Inventário · 4. Segurança e histórico · 5. Novidades
 *          6. Projetos · 7. Chamados do LineChat (cópia só de leitura, alimentada pela sincronização)
 *          8. Base de conhecimento · 9. Portal do cliente · 10. Chamados do Gestor (o módulo que substitui o painel do LineChat)
 *          11. Calendário (as visitas, as viradas, as folgas e os home offices de cada equipe)
 *
 *  Convenções:
 *   - dinheiro é guardado em CENTAVOS inteiros (R$ 603,38 → 60338), sem arredondamento
 *   - textos "limpos": CNPJ só dígitos, DID só dígitos, MAC 12 hexadecimais sem separador
 *   - `deletedAt` preenchido = está na lixeira (nunca apagamos de verdade)
 *   - senhas NUNCA ficam nas tabelas de negócio: ficam cifradas na tabela `secrets`
 *   - toda tabela tem `id` em texto (cuid), gerado pela aplicação
 * =====================================================================
 */
import { bigint, boolean, check, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

const id = () => text('id').primaryKey();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const deletedAt = () => timestamp('deleted_at', { withTimezone: true });

// ---------------------------------------------------------------------
// 1. CLIENTES E PRODUTOS
// ---------------------------------------------------------------------

/**
 * Uma linha por empresa. Inclui também as organizações internas do grupo (Ingline Systems, VoiceNet),
 * marcadas com `isInternal`, porque elas aparecem como "titular" de DIDs, circuitos e aparelhos.
 */
export const clients = pgTable(
  'clients',
  {
    id: id(),
    /** Nome fantasia — o nome pelo qual a equipe chama o cliente */
    tradeName: text('trade_name').notNull(),
    /** Razão social — o nome jurídico */
    legalName: text('legal_name').notNull(),
    /** CNPJ com 14 dígitos, sem pontuação. Único no sistema. */
    cnpj: text('cnpj').notNull(),
    /** Arquivado = some da lista padrão, mas não é apagado (era "ocultar" no Nexus) */
    archived: boolean('archived').notNull().default(false),
    /** Organização do próprio grupo (Ingline, VoiceNet). Não conta como cliente nos indicadores. */
    isInternal: boolean('is_internal').notNull().default(false),
    /** Código curto para as internas ("ingline", "voicenet"); nulo para clientes */
    internalCode: text('internal_code'),
    /** Anotações gerais sobre o cliente */
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Preenchido quando foi mandado para a lixeira */
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex('clients_cnpj_uq').on(t.cnpj),
    uniqueIndex('clients_internal_code_uq').on(t.internalCode),
    index('clients_trade_name_idx').on(t.tradeName),
  ],
);

/**
 * A logo do cliente, guardada no próprio banco (uma linha por cliente que tem logo).
 * Fica em tabela separada para não pesar as consultas de lista: a imagem só é lida quando alguém a exibe.
 * A interface reduz a imagem antes de enviar; o servidor recusa acima de 512 KB.
 */
export const clientLogos = pgTable('client_logos', {
  clientId: text('client_id').primaryKey().references(() => clients.id, { onDelete: 'cascade' }),
  /** Tipo da imagem: image/png, image/jpeg, image/webp, image/svg+xml */
  mimeType: text('mime_type').notNull(),
  /** A imagem em base64 (sem o prefixo "data:") */
  dataBase64: text('data_base64').notNull(),
  /** Tamanho aproximado em bytes, para exibir e limitar */
  sizeBytes: integer('size_bytes').notNull().default(0),
  updatedAt: updatedAt(),
});

/**
 * As UNIDADES de um cliente: matriz, filiais, lojas, andares. Todo cliente tem a "Matriz",
 * criada sozinha; as outras se cadastram na ficha do cliente. É daqui que sai a lista de
 * unidades na hora de movimentar aparelhos.
 * O aparelho guarda o NOME da unidade (`devices.unit`); renomear aqui renomeia nos aparelhos.
 */
export const clientUnits = pgTable(
  'client_units',
  {
    id: id(),
    clientId: text('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    /** Nome da unidade: "Matriz", "Loja Simões Filho" */
    name: text('name').notNull(),
    /** A matriz: existe em todo cliente, é a unidade padrão e não pode ser removida */
    isMain: boolean('is_main').notNull().default(false),
    /** Endereço da unidade (rua, número, bairro, cidade) */
    address: text('address'),
    /** IP fixo de saída da rede desta unidade — o IP que chega ao servidor quando os ramais registram */
    egressIp: text('egress_ip'),
    /** Observação ou referência, opcional */
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('client_units_client_idx').on(t.clientId)],
);

/**
 * OS CONTATOS DO CLIENTE (2.0, o pedido do Luan na prévia): as pessoas do cliente com quem a equipe
 * fala — o nome, o WhatsApp, o e-mail e o cargo (ou o setor). O Abrir chamado puxa daqui, e um contato
 * novo nasce lá também. O WhatsApp acha o cliente quando o robô abre o chamado. Não se apaga: desativa.
 */
export const clientContacts = pgTable(
  'client_contacts',
  {
    id: id(),
    clientId: text('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Só os dígitos, com o 55 */
    phone: text('phone'),
    email: text('email'),
    /**
     * O cargo ou o setor: "Recepção", "TI", "Financeiro". Desde o 2.0.2, um dos cargos da lista
     * (`contact_roles`), guardado pelo nome; o de antes, fora da lista, fica até alguém trocar.
     */
    role: text('role'),
    active: boolean('active').notNull().default(true),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('client_contacts_client_idx').on(t.clientId), index('client_contacts_phone_idx').on(t.phone)],
);

/**
 * Catálogo: OS CARGOS DOS CONTATOS (2.0.2, o pedido do Luan: "eu quero que esses cargos sejam
 * pré-seleção"). A janela do contato oferece os ativos; fica em Administração › Catálogos, como as
 * operadoras. O contato guarda o nome do cargo: renomear aqui muda o dos contatos que o têm.
 */
export const contactRoles = pgTable('contact_roles', {
  id: id(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
});

/**
 * LOGIN E SENHA PADRÃO DOS APARELHOS do cliente, POR MODELO: todos os GXP1610 de um cliente
 * entram com o mesmo login e senha; os DP722, com outro. Uma linha por cliente × modelo.
 * A senha nunca fica aqui — vai para o cofre (`secrets`). Faz par com a rede padrão.
 */
export const clientDeviceLogins = pgTable(
  'client_device_logins',
  {
    id: id(),
    clientId: text('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    /** O modelo de aparelho a que este login se aplica */
    modelId: text('model_id').notNull().references(() => deviceModels.id),
    /** Usuário/login padrão (admin, user…) */
    username: text('username'),
    /** Senha padrão — no cofre */
    passwordSecretId: text('password_secret_id').references(() => secrets.id),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('client_device_logins_client_idx').on(t.clientId)],
);

/**
 * CONFIGURAÇÃO DE REDE PADRÃO dos aparelhos do cliente: o que a equipe digita nos telefones
 * na hora de configurar (IP, máscara, gateway, DNS) e a senha do ramal sem fio. Uma linha por cliente.
 */
export const clientNetworkSettings = pgTable('client_network_settings', {
  clientId: text('client_id').primaryKey().references(() => clients.id, { onDelete: 'cascade' }),
  /** IP padrão (ou o primeiro da faixa usada nos aparelhos) */
  ipAddress: text('ip_address'),
  /** Máscara de sub-rede (255.255.255.0) */
  subnetMask: text('subnet_mask'),
  /** Roteador padrão (gateway) */
  defaultRouter: text('default_router'),
  /** DNS primário */
  dns1: text('dns1'),
  /** DNS secundário */
  dns2: text('dns2'),
  /** Senha do ramal sem fio (DECT/Wi-Fi) — no cofre */
  wirelessPasswordSecretId: text('wireless_password_secret_id').references(() => secrets.id),
  note: text('note'),
  updatedAt: updatedAt(),
});

/** Catálogo dos produtos vendidos (LinePBX, LineChat, LineReports, SZChat, VoiceNet, Equipamentos — gerenciável pela Administração). */
export const products = pgTable('products', {
  id: id(),
  /** Identificador estável usado no código ("linepbx", "fop2"...) */
  code: text('code').notNull().unique(),
  /** Nome exibido */
  name: text('name').notNull(),
  /** Cor do chip na interface (hex) */
  color: text('color').notNull().default('#2457D6'),
  /** Uma frase explicando o produto */
  description: text('description'),
  /** Tem uma tabela de configuração própria? (LinePBX, SZChat) */
  hasSettings: boolean('has_settings').notNull().default(false),
  /** Ordem nos chips e menus */
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  /**
   * Preenchido quando o produto foi para a lixeira. Some das fichas, dos filtros e dos cartões,
   * mas as assinaturas ficam guardadas e voltam se o produto for restaurado.
   */
  deletedAt: deletedAt(),
});

/**
 * Catálogo de MÓDULOS: partes opcionais dentro de um produto.
 * LinePBX tem Omniboard, FOP2 e NPS; LineChat tem Dashboard de filas e NPS. Gerenciável pela Administração.
 */
export const productModules = pgTable(
  'product_modules',
  {
    id: id(),
    productId: text('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    /** Identificador estável dentro do produto ("fop2", "nps"…) */
    code: text('code').notNull(),
    /** Nome exibido */
    name: text('name').notNull(),
    /** Uma frase explicando o módulo */
    description: text('description'),
    /** Tem configuração própria? (FOP2: ramal admin · Omniboard: login e senhas) */
    hasSettings: boolean('has_settings').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    active: boolean('active').notNull().default(true),
    /**
     * Na lixeira desde (1.5, decisão 0034). Some das telas, dos filtros e da ficha do cliente; as
     * ligações dos clientes ficam guardadas e voltam se ele for restaurado.
     */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('product_modules_product_code_uq').on(t.productId, t.code)],
);

/**
 * "O cliente X assina o produto Y." Uma linha por par cliente × produto.
 * Guarda quando começou e — diferente do Nexus — quando terminou.
 */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: id(),
    clientId: text('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    productId: text('product_id').notNull().references(() => products.id),
    /** Data em que o produto foi ativado para o cliente */
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    /** Preenchido quando o cliente deixou de assinar. Nulo = ativa. */
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    /** Anotações do produto para este cliente (regras internas, contratos...) */
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('subscriptions_client_product_uq').on(t.clientId, t.productId)],
);

/** Configuração própria do LinePBX: onde está o servidor e como acessá-lo. */
export const linepbxSettings = pgTable('linepbx_settings', {
  subscriptionId: text('subscription_id').primaryKey().references(() => subscriptions.id, { onDelete: 'cascade' }),
  /** Onde o servidor roda (catálogo: Local, Vultr, AWS...) */
  hostingId: text('hosting_id').references(() => hostingProviders.id),
  /** IP do servidor */
  serverIp: text('server_ip'),
  /** Endereço web (domínio) — alimenta o atalho "abrir" e o link do FOP2 */
  domain: text('domain'),
  /**
   * Usuário do SSH — NÃO É MAIS USADO pela tela: cada técnico entra com o próprio usuário
   * (ver `users.sshUser`). Fica guardado para não perder o que veio do Nexus.
   */
  sshUser: text('ssh_user'),
  /** Porta do SSH (22 por padrão) */
  sshPort: integer('ssh_port').default(22),
  /** Senha do SSH (no cofre) — também fora da tela, pelo mesmo motivo do usuário */
  sshPasswordSecretId: text('ssh_password_secret_id').references(() => secrets.id),
});

/**
 * "Na assinatura X, o módulo Y está ligado." Uma linha por par assinatura × módulo.
 * Só faz sentido dentro de um produto que o cliente assina (o servidor confere).
 */
export const subscriptionModules = pgTable(
  'subscription_modules',
  {
    id: id(),
    subscriptionId: text('subscription_id').notNull().references(() => subscriptions.id, { onDelete: 'cascade' }),
    moduleId: text('module_id').notNull().references(() => productModules.id),
    /** Quando o módulo foi ligado para o cliente */
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    /** Preenchido quando foi desligado. Nulo = ligado. */
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    /** Anotações do módulo para este cliente */
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('subscription_modules_sub_module_uq').on(t.subscriptionId, t.moduleId)],
);

/** Configuração própria do módulo FOP2 (dentro do LinePBX). */
export const fop2Settings = pgTable('fop2_settings', {
  subscriptionModuleId: text('subscription_module_id').primaryKey().references(() => subscriptionModules.id, { onDelete: 'cascade' }),
  /** Ramal/usuário do FOP2 usado para o acesso rápido */
  adminExtension: text('admin_extension'),
  /** Senha do ramal admin do FOP2 — no cofre (desde o 1.4, decisão 0032) */
  adminPasswordSecretId: text('admin_password_secret_id').references(() => secrets.id),
  /**
   * Senha do usuário padrão do FOP2 — no cofre. Saiu das telas no 1.4 (decisão 0032) e voltou no
   * 1.5 (decisão 0034): nesse meio-tempo nada foi apagado, então as guardadas antes reaparecem.
   */
  defaultUserPasswordSecretId: text('default_user_password_secret_id').references(() => secrets.id),
});

/** Configuração própria do módulo Omniboard (call center, dentro do LinePBX). */
export const omniboardSettings = pgTable('omniboard_settings', {
  subscriptionModuleId: text('subscription_module_id').primaryKey().references(() => subscriptionModules.id, { onDelete: 'cascade' }),
  /** E-mail do administrador */
  adminLogin: text('admin_login'),
  /** Senha do administrador — no cofre */
  adminPasswordSecretId: text('admin_password_secret_id').references(() => secrets.id),
  /** Senha padrão dos usuários novos — no cofre */
  userDefaultPasswordSecretId: text('user_default_password_secret_id').references(() => secrets.id),
});

/** Configuração própria do SZChat (legado Fortics). */
export const szchatSettings = pgTable('szchat_settings', {
  subscriptionId: text('subscription_id').primaryKey().references(() => subscriptions.id, { onDelete: 'cascade' }),
  /** E-mail do administrador */
  adminLogin: text('admin_login'),
  /** Senha do administrador — no cofre */
  adminPasswordSecretId: text('admin_password_secret_id').references(() => secrets.id),
});

/** Catálogo: onde um servidor pode estar hospedado (Local, Vultr, AWS, Contabo, Hetzner...). */
export const hostingProviders = pgTable('hosting_providers', {
  id: id(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
});

// ---------------------------------------------------------------------
// 2. NUMERAÇÃO (circuitos e DIDs)
// ---------------------------------------------------------------------

/** Catálogo: operadoras que fornecem circuitos (ALGAR, VC1...). */
export const carriers = pgTable('carriers', {
  id: id(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
});

/** Um circuito (feixe) contratado junto a uma operadora. Agrupa DIDs e tem um limite de canais. */
export const circuits = pgTable(
  'circuits',
  {
    id: id(),
    /** Nome interno ("071 Antigo", "Link - Cliente A") */
    name: text('name').notNull(),
    /** Código do circuito na operadora */
    code: text('code').notNull(),
    carrierId: text('carrier_id').references(() => carriers.id),
    /** Canais = chamadas simultâneas que o feixe suporta */
    channels: integer('channels').notNull().default(0),
    /** Número chave (número piloto): o número principal do feixe junto à operadora */
    keyNumber: text('key_number'),
    /** Titular do circuito: quem detém o contrato com a operadora (normalmente VoiceNet) */
    ownerClientId: text('owner_client_id').references(() => clients.id),
    /**
     * Circuito que NÃO é da VoiceNet: o tronco que o próprio cliente contratou de outra operadora.
     * Guardar é útil (dá para saber a numeração dele), mas polui o controle da VoiceNet — por isso
     * fica fora das listas, dos cartões e do painel até alguém ligar "links de terceiros".
     */
    thirdParty: boolean('third_party').notNull().default(false),
    /** Custo/valor mensal do feixe, em centavos */
    monthlyValueCents: integer('monthly_value_cents'),
    /**
     * Como o tronco se autentica na operadora:
     *  - `ip`: pelo IP — basta o IP da operadora e o IP do PBX
     *  - `login`: por login e senha do tronco
     */
    authType: text('auth_type').notNull().default('ip'),
    /** IP ou URL da operadora (sinalização) — tem operadora que só libera o endereço (1.6) */
    signalingIp: text('signaling_ip'),
    /** IP (ou endereço) do PBX que a operadora autoriza (só na autenticação por IP; "IP PBX" no Nexus) */
    authIp: text('auth_ip'),
    /** Login do tronco (só na autenticação por login e senha) */
    authUsername: text('auth_username'),
    /** Senha de autenticação do tronco — no cofre */
    authPasswordSecretId: text('auth_password_secret_id').references(() => secrets.id),
    notes: text('notes'),
    /**
     * O link CANCELADO (2.4.6, o Luan: "as vezes fazemos cancelamento de links… meio que excluído, porém fica um registro de que
     * ele foi na verdade cancelado"): o dia em que o cancelamento vale (AAAA-MM-DD; nulo = ativo). Como o link de terceiro, ele e
     * os números dele saem das listas, dos cartões e do painel até alguém ligar "Mostrar cancelados"; a ficha diz quando, quem e
     * por quê. Diferente da lixeira: não é engano, é história.
     */
    cancelledOn: text('cancelled_on'),
    /** Por que foi cancelado (opcional) */
    cancelReason: text('cancel_reason'),
    /** Quem registrou o cancelamento e quando */
    cancelledById: text('cancelled_by_id').references(() => users.id),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex('circuits_code_carrier_uq').on(t.code, t.carrierId), index('circuits_name_idx').on(t.name)],
);

/** Um número telefônico. "Linha" no Nexus; DID aqui (decisão V2). */
export const dids = pgTable(
  'dids',
  {
    id: id(),
    /** Número só com dígitos (DDD + 8 ou 9). Único. */
    number: text('number').notNull(),
    /**
     * Circuito ao qual pertence. Todo DID nasce dentro de um circuito (o servidor exige);
     * a coluna continua aceitando nulo só por causa de registros antigos.
     */
    circuitId: text('circuit_id').references(() => circuits.id),
    /** Cliente que USA o número. Nulo = livre. */
    clientId: text('client_id').references(() => clients.id),
    /** Titular: quem DETÉM o número junto à operadora (normalmente VoiceNet) */
    ownerClientId: text('owner_client_id').references(() => clients.id),
    /**
     * O número está EM USO no cliente? Alocar não é usar: o DID entra no cliente como "não usado"
     * e alguém marca "em uso" quando ele passa a atender. Só faz sentido com cliente (livre = false).
     */
    inUse: boolean('in_use').notNull().default(false),
    /** Observação curta */
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex('dids_number_uq').on(t.number),
    index('dids_circuit_idx').on(t.circuitId),
    index('dids_client_idx').on(t.clientId),
    index('dids_deleted_idx').on(t.deletedAt),
  ],
);

/**
 * As movimentações dos circuitos e dos DIDs (2.4.1): cada mudança numa linha — o circuito novo, alterado, na lixeira ou
 * restaurado; os DIDs novos, alterados, na lixeira ou restaurados; a importação da planilha. A aba Movimentações (Circuitos
 * e DIDs) e a ficha do circuito leem daqui. As linhas de antes do 2.4.1 vieram da auditoria (a migração 0033).
 */
export const circuitMovements = pgTable(
  'circuit_movements',
  {
    id: id(),
    /** Quem fez (nulo: o sistema, ou a pessoa que não existe mais) */
    userId: text('user_id').references(() => users.id),
    /**
     * O que aconteceu: circuito_criado | circuito_editado | circuito_lixeira | circuito_restaurado | dids_criados |
     * did_editado | dids_editados | dids_lixeira | did_restaurado | importacao
     */
    kind: text('kind').notNull(),
    /** Os circuitos envolvidos (o DID que trocou de circuito: o de antes e o de depois) */
    circuitIds: text('circuit_ids').array().notNull().default([]),
    /** Os números envolvidos, só com dígitos */
    didNumbers: text('did_numbers').array().notNull().default([]),
    /** A frase do que aconteceu, escrita na hora ("Atribuiu o DID (71) 3034-8350 a Clínica Aurora") */
    summary: text('summary').notNull(),
    /**
     * Os fatos, crus (os nomes são escritos na hora de mostrar): o antes e o depois do circuito, a senha definida ou trocada
     * (nunca a senha), cada DID com o antes e o depois, as contas da importação. Ver DetalhesDaMovimentacao no @gestor/shared.
     */
    details: jsonb('details'),
    createdAt: createdAt(),
  },
  (t) => [index('circuit_movements_created_idx').on(t.createdAt)],
);

// ---------------------------------------------------------------------
// 3. INVENTÁRIO (modelos, aparelhos, movimentações)
// ---------------------------------------------------------------------

/** Catálogo: categoria de aparelho (Telefone IP, Periférico, ATA...). */
export const deviceCategories = pgTable('device_categories', {
  id: id(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
});

/** Um modelo de aparelho (ex.: Grandstream GXP1610). Diz se é contado um a um ou por quantidade. */
export const deviceModels = pgTable('device_models', {
  id: id(),
  /** Código curto ("gxp1610") */
  code: text('code').notNull().unique(),
  /** Nome exibido */
  name: text('name').notNull(),
  categoryId: text('category_id').references(() => deviceCategories.id),
  /** Endereço de imagem externa (não usado: a foto fica em `device_model_images`) */
  imageUrl: text('image_url'),
  /**
   * Valor de cada unidade deste modelo, em centavos. É o valor que soma no cliente — o
   * aparelho só tem valor próprio quando foi cadastrado diferente do modelo.
   */
  valueCents: integer('value_cents'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

/** A foto do modelo, no próprio banco (como a logo do cliente). Reduzida no navegador antes de subir. */
export const deviceModelImages = pgTable('device_model_images', {
  modelId: text('model_id').primaryKey().references(() => deviceModels.id, { onDelete: 'cascade' }),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  updatedAt: updatedAt(),
});

/**
 * Um aparelho. Cada unidade é uma linha, sempre — inclusive as que não têm MAC
 * (headset, cabo). O MAC identifica quem tem; quem não tem fica nulo e a tela mostra
 * "não aplicável". Não existe contagem por quantidade: é um por linha, sem exceção.
 */
export const devices = pgTable(
  'devices',
  {
    id: id(),
    modelId: text('model_id').notNull().references(() => deviceModels.id),
    /** MAC principal, 12 hexadecimais maiúsculos sem separador. Único quando existe; nulo em quem não tem MAC. */
    mac: text('mac'),
    /** Segundo MAC (Wi-Fi, por exemplo), se houver */
    macSecondary: text('mac_secondary'),
    /**
     * Número de série (N/S), para o aparelho que não tem MAC mas tem etiqueta de série.
     * Não se repete dentro do mesmo modelo.
     */
    serialNumber: text('serial_number'),
    /** Atribuído a: nulo = no estoque; preenchido = com este cliente */
    clientId: text('client_id').references(() => clients.id),
    /** Unidade do cliente onde o aparelho está (filial, loja, andar): "Loja Simões Filho" */
    unit: text('unit'),
    /** Como chegou ao cliente atual: locacao | venda | comodato (nulo se em estoque) */
    currentModality: text('current_modality'),
    /** ativo | inativo. Vendido não é condição: sai da modalidade da última movimentação. */
    condition: text('condition').notNull().default('ativo'),
    /** Valor PRÓPRIO do aparelho em centavos. Vazio = vale o valor do modelo (o caso normal). */
    valueCents: integer('value_cents'),
    /** IP configurado no aparelho, se houver */
    ip: text('ip'),
    /** Onde fisicamente estava ("Prateleira B"). Saiu da tela; fica guardado para não perder o que já foi digitado. */
    location: text('location'),
    note: text('note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex('devices_mac_uq').on(t.mac), index('devices_model_idx').on(t.modelId), index('devices_client_idx').on(t.clientId), index('devices_serial_idx').on(t.serialNumber)],
);

/** Cabeçalho de uma movimentação: de onde, para onde, por quê, quem, quando. Nunca é editada. */
export const deviceMovements = pgTable(
  'device_movements',
  {
    id: id(),
    /** locacao | venda | comodato | devolucao */
    modality: text('modality').notNull(),
    /** Origem: nulo = estoque */
    fromClientId: text('from_client_id').references(() => clients.id),
    /** Destino: nulo = estoque */
    toClientId: text('to_client_id').references(() => clients.id),
    /** Condição aplicada aos aparelhos nesta movimentação (nulo = manteve) */
    newCondition: text('new_condition'),
    /** Unidade do cliente de destino para onde os aparelhos foram (nulo na devolução) */
    unit: text('unit'),
    /** Valor total da movimentação em centavos (venda, por exemplo) */
    valueCents: integer('value_cents'),
    note: text('note'),
    /** Quem executou */
    userId: text('user_id').notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('device_movements_created_idx').on(t.createdAt)],
);

/** Um aparelho dentro de uma movimentação. Uma linha por aparelho — a quantidade é o número de linhas. */
export const deviceMovementItems = pgTable('device_movement_items', {
  id: id(),
  movementId: text('movement_id').notNull().references(() => deviceMovements.id, { onDelete: 'cascade' }),
  modelId: text('model_id').notNull().references(() => deviceModels.id),
  deviceId: text('device_id').notNull().references(() => devices.id),
});

/**
 * O recibo de entrega de uma movimentação para cliente (Patch 1.9, decisão 0042): PDF ou foto,
 * até 10 MB cada e até 5 por movimentação, anexado na hora de movimentar ou depois. Fica no próprio
 * banco (entra no backup), como os anexos dos projetos. Tirar um recibo só marca `deletedAt`.
 */
export const deviceMovementReceipts = pgTable(
  'device_movement_receipts',
  {
    id: id(),
    movementId: text('movement_id').notNull().references(() => deviceMovements.id, { onDelete: 'cascade' }),
    /** O nome com que a pessoa baixa o arquivo */
    fileName: text('file_name').notNull(),
    /** O tipo de verdade, pelos primeiros bytes: application/pdf, image/jpeg, image/png ou image/webp */
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    dataBase64: text('data_base64').notNull(),
    /** Quem anexou */
    uploadedById: text('uploaded_by_id').references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('device_movement_receipts_movement_idx').on(t.movementId)],
);

// ---------------------------------------------------------------------
// 4. SEGURANÇA E HISTÓRICO
// ---------------------------------------------------------------------

/** Um papel = um nome + uma lista de permissões (ver packages/shared/src/permissoes.ts). */
export const roles = pgTable('roles', {
  id: id(),
  /** Chave estável ("administrador"); nula para papéis criados pela tela */
  key: text('key').unique(),
  name: text('name').notNull().unique(),
  description: text('description'),
  /** Lista de chaves de permissão, ex.: ["records.read","dids.assign"] */
  permissions: text('permissions').array().notNull().default([]),
  /** Papéis do sistema não podem ser apagados */
  isSystem: boolean('is_system').notNull().default(false),
});

/** Quem entra no sistema. */
export const users = pgTable('users', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  /** Senha de entrada, com hash Argon2 (nunca a senha em si) */
  passwordHash: text('password_hash').notNull(),
  roleId: text('role_id').notNull().references(() => roles.id),
  active: boolean('active').notNull().default(true),
  /**
   * O usuário SSH desta pessoa. Cada técnico tem o seu, e é o mesmo em todos os servidores —
   * por isso mora aqui, e não no cliente. O atalho "SSH" da ficha usa este usuário.
   */
  sshUser: text('ssh_user'),
  /**
   * O WhatsApp desta pessoa, só os dígitos com o 55 (5571999990000). Por ele chegam os avisos dos
   * chamados (o chamado que recebeu, o prazo vencendo, o Crítico), pelo número da equipe. Vazio = os
   * avisos só na tela. Fica em Administração › Usuários desde o 2.0.1 (no 2.0 morava nos Ajustes dos
   * chamados — o pedido do Luan: "pode ficar na parte de usuários que já existe").
   */
  whatsapp: text('whatsapp'),
  /** Recebe os avisos dos chamados no WhatsApp. Desligado (pausado), o número fica guardado e nada sai. */
  whatsappAvisos: boolean('whatsapp_avisos').notNull().default(true),
  /**
   * Recebe as Novidades (as notas de atualização, 2.4.12, decisão 0067; o Luan: "quero que o usuário dashboard n receba as
   * notas de atualização"). Desligado, a janela não abre no login, o menu não marca nota por ler e a pessoa não entra na conta
   * de quem já leu; a página Novidades continua aberta. A migração 0038 desligou o do papel Dashboard.
   */
  receivesReleaseNotes: boolean('receives_release_notes').notNull().default(true),
  /** Última vez que entrou */
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  /**
   * Verificação em duas etapas (o código de 6 dígitos do celular).
   * `totpSecret` guarda o segredo CIFRADO com a chave-mestra, no formato "iv:tag:texto".
   * Enquanto `totpEnabledAt` for nulo, o segredo é só um rascunho: foi gerado, mas a pessoa
   * ainda não confirmou com um código, então o login continua só com senha.
   */
  totpSecret: text('totp_secret'),
  totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }),
  /** Códigos de recuperação ainda não usados, guardados como hash (JSON de strings) */
  totpRecovery: text('totp_recovery'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * AJUSTES DO SISTEMA que a pessoa preenche na tela (Administração › Ajustes), em vez de
 * mexer em arquivo no servidor. Uma linha por assunto (o `id`): 'backup', 'avisos', 'linechat',
 * os da tela de Chamados e do envio automático (1.7) e 'base-ia' (a IA da base, 1.8).
 *
 *  - `value` guarda o que NÃO é segredo (pasta do Drive, endereço do aviso, se está ligado,
 *    o provedor e o modelo da IA, e o resultado do último envio ou teste), em JSON
 *  - `secretId` aponta para o cofre, onde mora o que é segredo: a chave da conta de serviço
 *    do Google, o token da API de avisos, a chave do LineChat, o token da FlwChat e a chave da IA
 */
export const settings = pgTable('settings', {
  /** 'backup' | 'avisos' | 'linechat' | 'chamados-painel' (a arrumação da tela de Chamados) | 'chamados-relatorios' (os campos, a ligação dos clientes e o grupo de cada tipo dos Relatórios, 1.7) | 'chamados-relatorios-arrumacao' (a ordem, os escondidos e os favoritos da página de Relatórios, 1.7) | 'envio-automatico' (o envio diário do PDF pelo WhatsApp: horário, números e histórico; o token no cofre, 1.7) | 'envio-automatico-marcados' (os gráficos e relatórios que vão no PDF, 1.7) | 'base-ia' (a IA da Base de conhecimento: o provedor, o modelo, o endereço do compatível, o preço, o último teste e o uso do mês; a chave no cofre, 1.8) | 'atendimento-prazos' (o horário de atendimento, os feriados, os prazos por prioridade e a matriz gravidade × alcance, 2.0) | 'atendimento-avisos' (o WhatsApp dos chamados: o número do cliente e o da equipe e quais avisos vão por onde; a chave própria no cofre, 2.0 — o número de cada pessoa mora no usuário desde o 2.0.1) | 'atendimento-integracoes' (os sites que podem abrir o Gestor dentro deles e o link da conversa no LineChat, 2.0; e o botão da NIA na ficha: ligado e as três etiquetas, 2.1) | 'atendimento-robo' (o mapa do robô do LineChat: de onde vem cada campo do chamado no JSON que o robô manda, 2.0.1) | 'atendimento-robo-ultimo' (o último pedido do robô, com o que aconteceu: a tela do mapa mostra as variáveis dele, 2.0.1) | 'calendario' (os tipos de evento do calendário, 2.0.1) | 'comercial-simulador' (os Ajustes do Simulador do Comercial: o imposto, as faixas do sinal, o prazo, a tabela de custos e os modelos por produto, 2.0.2) */
  id: text('id').primaryKey(),
  value: text('value').notNull().default('{}'),
  secretId: text('secret_id').references(() => secrets.id),
  updatedAt: updatedAt(),
  updatedBy: text('updated_by').references(() => users.id),
});

/** Sessão de login (cookie). Expira sozinha. */
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** true = entrou com a senha certa, mas ainda falta o código de 6 dígitos. Não vale como login. */
    pendingTotp: boolean('pending_totp').notNull().default(false),
    createdAt: createdAt(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/**
 * O ícone de um produto no portal do cliente (2.6.4), no próprio banco: um por produto que tem. Sem linha aqui, o portal mostra a
 * primeira letra do nome na cor do produto. Quem administra troca em Base dos clientes › Ajustes; o navegador deixa a imagem
 * quadrada (256 px) antes de mandar, e o servidor só aceita PNG, JPG e WEBP de verdade (nunca SVG).
 */
export const productIcons = pgTable('product_icons', {
  productId: text('product_id').primaryKey().references(() => products.id, { onDelete: 'cascade' }),
  /** Tipo da imagem, conferido pelos bytes: image/png, image/jpeg, image/webp */
  mimeType: text('mime_type').notNull(),
  /** A imagem em base64 (sem o prefixo "data:") */
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  /** Vai no endereço da imagem: trocou, o navegador busca a nova */
  updatedAt: updatedAt(),
});

/**
 * O COFRE. Toda senha do sistema mora aqui, cifrada (AES-256-GCM) com a chave-mestra
 * que fica FORA do banco. Sem a chave, esta tabela é ruído.
 */
export const secrets = pgTable('secrets', {
  id: id(),
  /** Rótulo legível: "Senha SSH do LinePBX", "Senha do tronco" */
  label: text('label').notNull(),
  /** Valor cifrado (base64) */
  ciphertext: text('ciphertext').notNull(),
  /** Vetor de inicialização da cifra (base64) */
  iv: text('iv').notNull(),
  /** Etiqueta de autenticação da cifra (base64) */
  authTag: text('auth_tag').notNull(),
  /** Versão da chave usada (permite rotação) */
  keyVersion: integer('key_version').notNull().default(1),
  updatedBy: text('updated_by'),
  updatedAt: updatedAt(),
  createdAt: createdAt(),
});

/**
 * Quem fez o quê, em qual registro, quando — com o antes e o depois.
 * Inclui ações sensíveis: revelar senha, exportar com senhas, edição em massa, importação.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    userId: text('user_id').references(() => users.id),
    /** create | update | delete | restore | reveal_secret | bulk_update | import | export | login | logout */
    action: text('action').notNull(),
    /** Tipo do registro: client | did | circuit | device | secret | user... */
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    /** Resumo legível: "Alterou circuito de 312 DIDs" */
    summary: text('summary').notNull(),
    /** Estado anterior, quando faz sentido */
    before: jsonb('before'),
    /** Estado posterior */
    after: jsonb('after'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_entity_idx').on(t.entityType, t.entityId), index('audit_user_idx').on(t.userId), index('audit_created_idx').on(t.createdAt)],
);


// ---------------------------------------------------------------------
// 5. NOVIDADES (notas de versão)
// ---------------------------------------------------------------------

/**
 * Uma NOTA DE VERSÃO ("o que mudou na rodada 23"). Quando publicada, aparece uma vez para
 * cada pessoa no login e só para de aparecer quando ela marca "Li e entendi" — ou, na nota com
 * vídeo (1.9, `release_note_videos`), "Assisti e entendi", depois de ver o vídeo até o fim.
 * Rascunho = `publishedAt` nulo: ninguém vê até publicar.
 */
export const releaseNotes = pgTable(
  'release_notes',
  {
    id: id(),
    /** Identificador curto e estável da versão ("rodada-23"); é por ele que a importação evita repetir */
    version: text('version').notNull(),
    /** O que aparece no topo da nota */
    title: text('title').notNull(),
    /** Uma frase resumindo a rodada */
    summary: text('summary'),
    /** Quando foi publicada. Nulo = rascunho (só quem edita enxerga). */
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex('release_notes_version_uq').on(t.version)],
);

/**
 * Um item da nota: o cartão que a pessoa vê, um por vez.
 * `kind` diz a cor e o rótulo: novo | melhorou | corrigido | atencao
 * ("atenção" é mudança de regra, o que muda o jeito de trabalhar).
 */
export const releaseNoteItems = pgTable(
  'release_note_items',
  {
    id: id(),
    noteId: text('note_id').notNull().references(() => releaseNotes.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull().default('novo'),
    title: text('title').notNull(),
    /** Duas ou três linhas explicando, em português de gente */
    text: text('text'),
    /** Ordem em que os cartões aparecem */
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('release_note_items_note_idx').on(t.noteId)],
);

/** O print de um item, no próprio banco (como a logo do cliente e a foto do modelo). */
export const releaseNoteImages = pgTable('release_note_images', {
  itemId: text('item_id').primaryKey().references(() => releaseNoteItems.id, { onDelete: 'cascade' }),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  updatedAt: updatedAt(),
});

/** "Fulano leu a nota da rodada 23 em tal dia." Uma linha por pessoa × nota. */
export const releaseNoteReads = pgTable(
  'release_note_reads',
  {
    id: id(),
    noteId: text('note_id').notNull().references(() => releaseNotes.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('release_note_reads_note_user_uq').on(t.noteId, t.userId)],
);

/**
 * O vídeo do patch (Patch 1.9, decisão 0046): quando a nota tem vídeo, é ele que abre no login, no
 * lugar dos cartões (os cartões continuam na página Novidades). Fica em disco, como os vídeos do
 * portal (`PORTAL_DIR/novidades/<disk_name>`), pelo tamanho — fora do backup diário do banco; o da
 * nota que vem pronta tem o original em `docs/novidades/`. Nasce sem nota (subiu, e a nota ainda não
 * foi salva) e passa a ser dela ao salvar. Trocar ou tirar não apaga: o anterior ganha `deleted_at`
 * e o arquivo continua no disco. Cada nota tem no máximo um vídeo valendo.
 */
export const releaseNoteVideos = pgTable(
  'release_note_videos',
  {
    id: id(),
    /** A nota do vídeo (vazio enquanto a nota em que ele subiu não foi salva) */
    noteId: text('note_id').references(() => releaseNotes.id, { onDelete: 'cascade' }),
    /** O nome do arquivo que subiu ("o-que-mudou.mp4") */
    fileName: text('file_name').notNull(),
    /** video/mp4, video/webm ou video/quicktime */
    mimeType: text('mime_type').notNull(),
    /** O tamanho, em bytes */
    sizeBytes: integer('size_bytes').notNull().default(0),
    /** O nome do arquivo no disco, na pasta `PORTAL_DIR/novidades` */
    diskName: text('disk_name').notNull(),
    /** Quem subiu (vazio = veio pronto com a nota, na publicação) */
    uploadedById: text('uploaded_by_id').references(() => users.id),
    createdAt: createdAt(),
    /** Trocado ou tirado da nota: sai das telas, o arquivo fica no disco */
    deletedAt: deletedAt(),
  },
  (t) => [
    index('release_note_videos_note_idx').on(t.noteId),
    uniqueIndex('release_note_videos_um_por_nota_uq').on(t.noteId).where(sql`deleted_at is null`),
  ],
);

// ---------------------------------------------------------------------
// 6. PROJETOS
// ---------------------------------------------------------------------

/**
 * Um projeto é uma tarefa que percorre VÁRIOS clientes até acabar
 * ("trocar o áudio da URA de todos os clientes com PBX").
 *
 * O que define o projeto: o objetivo, o prazo e as ETAPAS — as mesmas para todo cliente da lista.
 * Quem faz o trabalho vai marcando etapa por etapa; o andamento é contado a partir dessas marcas.
 */
export const projects = pgTable(
  'projects',
  {
    id: id(),
    /** Como a equipe chama o projeto ("Áudio novo das URAs") */
    name: text('name').notNull(),
    /** O que se quer alcançar e por quê — o que a pessoa lê antes de começar */
    goal: text('goal'),
    /** aberto = em andamento · concluido = acabou · cancelado = não vai acontecer */
    status: text('status').notNull().default('aberto'),
    /** Data-alvo do projeto inteiro (AAAA-MM-DD). Passou e ainda tem cliente aberto = atrasado. */
    dueDate: text('due_date'),
    /** Responsável pelo projeto como um todo (quem cobra) */
    ownerId: text('owner_id').references(() => users.id),
    /** Quando foi dado por encerrado */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('projects_status_idx').on(t.status)],
);

/**
 * Uma etapa (coluna) do projeto. Vale para todos os clientes da lista, na mesma ordem.
 *
 * São dois tipos:
 *  - **caixinha** (`check`): feito ou não feito, o caso mais comum;
 *  - **lista de opções** (`escolha`): a pessoa escolhe um rótulo colorido
 *    ("Sem necessidade · Pendente · Mensagem enviada · Configuração realizada"),
 *    como as colunas de situação que a equipe já usava na planilha.
 *
 * As opções ficam em `options`: `[{ id, label, tone, conclui }]`. `tone` é a cor
 * (as mesmas do sistema) e `conclui` diz se aquela opção **fecha** a etapa — é o que
 * faz "Sem necessidade" e "Configuração realizada" contarem como resolvido, e
 * "Pendente" não. O `id` é estável: trocar o rótulo não perde o que já foi escolhido.
 */
export const projectSteps = pgTable(
  'project_steps',
  {
    id: id(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    /** O que fazer ("Gravar o áudio") ou o nome da coluna ("Situação do contato") */
    title: text('title').notNull(),
    /** check = caixinha · escolha = lista de opções */
    kind: text('kind').notNull().default('check'),
    /** As opções, quando `kind` é "escolha" */
    options: jsonb('options').$type<Array<{ id: string; label: string; tone: string; conclui: boolean }>>().notNull().default([]),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('project_steps_project_idx').on(t.projectId)],
);

/**
 * Um cliente dentro do projeto: a linha que o técnico trabalha.
 *
 * `status` é a situação daquele cliente no projeto:
 *   pendente · andamento · travado · concluido · nao_se_aplica
 * Ela anda sozinha conforme as etapas são marcadas (primeira marca → andamento, todas → concluído);
 * "travado" e "não se aplica" são escolhas de gente, e "travado" exige dizer o motivo.
 */
export const projectClients = pgTable(
  'project_clients',
  {
    id: id(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    /** Quem ficou de fazer este cliente */
    assigneeId: text('assignee_id').references(() => users.id),
    status: text('status').notNull().default('pendente'),
    /** Por que está parado — obrigatório quando o status é "travado" */
    blockedReason: text('blocked_reason'),
    /** Quando fechou (concluído ou não se aplica) */
    doneAt: timestamp('done_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('project_clients_uq').on(t.projectId, t.clientId),
    index('project_clients_client_idx').on(t.clientId),
    index('project_clients_assignee_idx').on(t.assigneeId),
  ],
);

/**
 * O que foi marcado numa etapa, para um cliente: "fulano marcou, em tal dia".
 * Sem linha = ainda não mexeram naquela etapa.
 *
 * Em etapa de **caixinha**, a linha existir já quer dizer "feito" e `value` fica nulo.
 * Em **lista de opções**, `value` guarda o id da opção escolhida.
 */
export const projectChecks = pgTable(
  'project_checks',
  {
    id: id(),
    projectClientId: text('project_client_id').notNull().references(() => projectClients.id, { onDelete: 'cascade' }),
    stepId: text('step_id').notNull().references(() => projectSteps.id, { onDelete: 'cascade' }),
    /** O id da opção escolhida (só em etapa de lista); nulo na caixinha */
    value: text('value'),
    doneById: text('done_by_id').references(() => users.id),
    doneAt: timestamp('done_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('project_checks_uq').on(t.projectClientId, t.stepId)],
);

/**
 * Um comentário. Sem `projectClientId` é um recado do projeto inteiro;
 * com ele, é conversa sobre aquele cliente ("liguei, pediram para voltar semana que vem").
 */
export const projectComments = pgTable(
  'project_comments',
  {
    id: id(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    projectClientId: text('project_client_id').references(() => projectClients.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    body: text('body').notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('project_comments_project_idx').on(t.projectId), index('project_comments_client_idx').on(t.projectClientId)],
);

/**
 * Um anexo: planilha, documento, print, áudio da URA — qualquer formato, até o limite da tela.
 * Fica no próprio banco (como a logo do cliente), então entra no backup junto com o resto;
 * por isso o limite de tamanho é baixo de propósito. `fileName` é o nome com que a pessoa baixa.
 */
export const projectAttachments = pgTable(
  'project_attachments',
  {
    id: id(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    projectClientId: text('project_client_id').references(() => projectClients.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    dataBase64: text('data_base64').notNull(),
    uploadedById: text('uploaded_by_id').references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('project_attachments_project_idx').on(t.projectId), index('project_attachments_client_idx').on(t.projectClientId)],
);

// ---------------------------------------------------------------------
// 7. CHAMADOS DO LINECHAT
// ---------------------------------------------------------------------
//
// Os chamados de suporte são abertos e trabalhados no LineChat (o Kanban da equipe). Estas
// tabelas são uma CÓPIA SÓ DE LEITURA de um painel de lá, mantida pela sincronização
// (`apps/api/src/services/linechat.ts`): a tela de Chamados lê daqui, nunca da API do LineChat
// — a API devolve no máximo 100 cards por vez, e contar 3 mil cards a cada clique seria lento.
//
// Ninguém edita estas linhas pela tela. Os ids são os do próprio LineChat, para a sincronização
// saber qual card é qual sem tabela de equivalência.

/** As etapas (colunas) do painel, na ordem em que aparecem no Kanban. */
export const linechatSteps = pgTable('linechat_steps', {
  /** O id da etapa no LineChat */
  id: text('id').primaryKey(),
  /** O nome da coluna ("Chamado Em Tratativa N1") */
  title: text('title').notNull(),
  /** A ordem da coluna no Kanban, da esquerda para a direita */
  position: integer('position').notNull().default(0),
  /** Etapa onde o chamado nasce ("Novos Suporte") */
  isInitial: boolean('is_initial').notNull().default(false),
  /** Etapa que encerra o chamado ("Chamado Tratado", "Chamado Validado"): chegar nela = fechado */
  isFinal: boolean('is_final').notNull().default(false),
  /** A etapa foi arquivada ou apagada lá: continua aqui para os chamados antigos não perderem o nome */
  archived: boolean('archived').notNull().default(false),
  /** Última vez que a sincronização leu esta etapa */
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Os campos personalizados do painel (Cliente, Produto, Assunto, Tipo de chamado…).
 * A tela monta um filtro e um gráfico para cada campo de lista, lendo daqui — campo novo no
 * LineChat aparece sozinho, sem mexer no código.
 */
export const linechatFields = pgTable('linechat_fields', {
  /** A chave do campo no LineChat ("cliente-71", "plataforma") — é o nome dele dentro de `customFields` */
  key: text('key').primaryKey(),
  /** O nome que aparece na tela ("Cliente", "Produto") */
  name: text('name').notNull(),
  /** SINGLESELECT · MULTISELECT · TEXT · DATETIME… (o tipo que o LineChat informa) */
  type: text('type').notNull(),
  /** A ordem do campo no formulário do card */
  position: integer('position').notNull().default(0),
  /** As opções da lista, na ordem de lá (só nos campos de lista) */
  options: jsonb('options').$type<string[]>().notNull().default([]),
  /** O campo sumiu do painel: some dos filtros, mas o valor antigo continua nos cards */
  archived: boolean('archived').notNull().default(false),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
});

/** As etiquetas do painel (P/ Alta, NIA - ERRO, StandBy…), com a cor de lá. */
export const linechatTags = pgTable('linechat_tags', {
  /** O id da etiqueta no LineChat */
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** A cor de fundo que o LineChat usa (ex.: "rgb(255, 153, 255)") */
  color: text('color'),
  archived: boolean('archived').notNull().default(false),
  syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Um chamado (card do LineChat), do jeito que ele estava na última sincronização.
 *
 * Três momentos que a tela usa:
 *  - `createdAt` — quando o chamado foi aberto (o que o Grafana contava);
 *  - `closedAt` — quando ele chegou numa etapa final. Nos chamados que já estavam fechados antes
 *    da primeira sincronização não dá para saber a hora exata (a API não entrega o histórico):
 *    usamos a última alteração do card e marcamos `closedEstimated`;
 *  - `removedAt` — o card sumiu do LineChat (excluído lá). Some das contas, mas não é apagado.
 */
export const linechatCards = pgTable(
  'linechat_cards',
  {
    /** O id do card no LineChat */
    id: text('id').primaryKey(),
    /** O painel de onde o card veio */
    panelId: text('panel_id').notNull(),
    /** O número sequencial do card (3607) */
    number: integer('number'),
    /** O código que a equipe fala ("IS-3607") */
    key: text('key'),
    title: text('title').notNull().default(''),
    description: text('description'),
    /** A etapa atual (nula quando o card está arquivado: o LineChat não informa) */
    stepId: text('step_id'),
    /** O nome da etapa atual, guardado junto para a etapa apagada não virar "?" */
    stepTitle: text('step_title'),
    /** INITIAL · INTERMEDIATE · FINAL — em que ponto do fluxo a etapa está */
    stepPhase: text('step_phase'),
    /** OPEN = ativo no Kanban · ARCHIVED = arquivado lá (WON/LOST só existem em painel de vendas) */
    status: text('status').notNull().default('OPEN'),
    /** O responsável no LineChat (id e nome; nulo = sem responsável) */
    responsibleId: text('responsible_id'),
    responsibleName: text('responsible_name'),
    /** O vencimento que a equipe pôs no card */
    dueDate: timestamp('due_date', { withTimezone: true }),
    /** O LineChat diz se o card está vencido */
    isOverdue: boolean('is_overdue').notNull().default(false),
    /** As etiquetas do card (ids de `linechat_tags`) */
    tagIds: text('tag_ids').array().notNull().default([]),
    /**
     * Os campos personalizados, do jeito que o LineChat manda: a chave do campo → o valor
     * (texto nos campos de escolha única, lista de textos nos de múltipla escolha).
     */
    customFields: jsonb('custom_fields').$type<Record<string, unknown>>().notNull().default({}),
    /** Quando o chamado foi aberto no LineChat */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** A última alteração do card no LineChat */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** Quando chegou numa etapa final (nulo = ainda aberto, ou reaberto depois) */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** true = `closedAt` é a última alteração do card, não a hora exata (fechado antes de sincronizarmos) */
    closedEstimated: boolean('closed_estimated').notNull().default(false),
    /** Quando o card foi arquivado no LineChat (a hora em que percebemos) */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    /** Quando percebemos que o card foi excluído no LineChat (na conferência de 10 em 10 minutos ou na completa da meia-noite). Preenchido = fora da tela e das contas; volta a nulo se ele reaparecer */
    removedAt: timestamp('removed_at', { withTimezone: true }),
    /** Quando a sincronização viu este card pela primeira vez */
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    /** Última vez que uma conferência completa encontrou o card lá */
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('linechat_cards_panel_idx').on(t.panelId),
    index('linechat_cards_created_idx').on(t.createdAt),
    index('linechat_cards_step_idx').on(t.stepId),
  ],
);

/**
 * Cada vez que um chamado mudou de etapa. É o que a API do LineChat não entrega, então nós
 * guardamos: a sincronização compara a etapa que o card tem agora com a que tinha antes.
 * É daqui que sai o "quanto tempo ficou no N1".
 *
 * A primeira vez que um card aparece também vira uma linha (sem etapa de origem):
 *  - card aberto depois que a sincronização começou → a hora é a da abertura, exata;
 *  - card que já existia → não se sabe desde quando está naquela etapa: `estimated` = true.
 */
export const linechatCardMoves = pgTable(
  'linechat_card_moves',
  {
    id: id(),
    cardId: text('card_id').notNull().references(() => linechatCards.id, { onDelete: 'cascade' }),
    /** A etapa de onde saiu (nula na primeira vez que o card foi visto) */
    fromStepId: text('from_step_id'),
    fromStepTitle: text('from_step_title'),
    /** A etapa para onde foi */
    toStepId: text('to_step_id'),
    toStepTitle: text('to_step_title'),
    /** Quando a mudança aconteceu: a hora da alteração do card no LineChat */
    at: timestamp('at', { withTimezone: true }).notNull(),
    /** true = não sabemos a hora exata (card que já existia antes da primeira sincronização) */
    estimated: boolean('estimated').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index('linechat_card_moves_card_idx').on(t.cardId, t.at)],
);

/**
 * O registro das sincronizações: quando rodou, o que leu, o que mudou e se deu erro.
 * A de minuto em minuto só vira linha quando mudou alguma coisa ou deu erro — senão seriam
 * 1.440 linhas por dia dizendo "nada novo". Linhas com mais de 90 dias são apagadas sozinhas.
 */
export const linechatSyncRuns = pgTable(
  'linechat_sync_runs',
  {
    id: id(),
    /** completa = leu o painel inteiro · recente = só o que mudou desde a última · conferencia = releu os últimos 7 dias atrás de excluídos */
    kind: text('kind').notNull(),
    /** agendada (automática) · manual (botão "Sincronizar agora") */
    trigger: text('trigger').notNull().default('agendada'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    ok: boolean('ok').notNull().default(false),
    /** O resultado em uma frase, ou o erro */
    message: text('message'),
    /** Quantos cards vieram do LineChat */
    cardsRead: integer('cards_read').notNull().default(0),
    /** Quantos eram novos */
    cardsNew: integer('cards_new').notNull().default(0),
    /** Quantos mudaram de etapa */
    moves: integer('moves').notNull().default(0),
    /** Quantos sumiram do LineChat (na completa e na conferência) */
    cardsRemoved: integer('cards_removed').notNull().default(0),
    /** Quem apertou o botão (nulo na automática) */
    userId: text('user_id').references(() => users.id),
  },
  (t) => [index('linechat_sync_runs_started_idx').on(t.startedAt)],
);

// ---------------------------------------------------------------------
// 8. BASE DE CONHECIMENTO
// ---------------------------------------------------------------------
//
// O que alguém descobriu resolvendo um chamado (ou fazendo um procedimento) vira um ARTIGO, com o
// código curto BC-<número> para citar no card do LineChat e no WhatsApp. O modelo é o do KCS, o
// padrão das bases de suporte: o que acontece, como resolver e por que acontece.
//
// O artigo se liga ao que o Gestor já tem (produto, assunto do LineChat, cliente, modelo de aparelho,
// operadora, chamado, projeto) — é isso que o faz aparecer sozinho nas fichas e nos chamados, sem
// pastas nem etiquetas soltas para manter.

/**
 * Um artigo. O texto é "simples": uma linha que começa com número vira passo, o que está entre
 * crases vira comando com botão Copiar, e `[print:<id>]` numa linha sozinha é um print colado
 * (o arquivo mora em `knowledge_attachments`). Quem lê é a equipe toda — senha não vai aqui, vai no
 * cofre (combinado do Patch 1.8).
 */
export const knowledgeArticles = pgTable(
  'knowledge_articles',
  {
    id: id(),
    /** O número do código BC-12: sequencial, nunca reaproveitado (nem depois da lixeira) */
    number: serial('number').notNull(),
    /** O título, escrito como alguém procuraria ("Ligação cai sempre aos 32 segundos") */
    title: text('title').notNull(),
    /** O que acontece: o sintoma, nas palavras do cliente */
    symptom: text('symptom'),
    /** Como resolver: os passos (obrigatório para publicar) */
    resolution: text('resolution'),
    /** Por que acontece: a causa (opcional, mas é o que ensina a reconhecer o problema) */
    cause: text('cause'),
    /** Palavras do cliente: outros jeitos de dizer o mesmo problema ("cai sozinha"), para a busca achar */
    customerTerms: text('customer_terms').array().notNull().default([]),
    /** rascunho = só quem escreveu (e quem cuida da base) vê · publicado = a equipe toda vê */
    status: text('status').notNull().default('rascunho'),
    /** Leitura obrigatória desde quando (nulo = não é). Quem leu antes disso precisa ler de novo */
    mandatorySince: timestamp('mandatory_since', { withTimezone: true }),
    /** Quem marcou a leitura obrigatória */
    mandatoryById: text('mandatory_by_id').references(() => users.id),
    /** A versão atual do texto (sobe a cada mudança; cada uma fica guardada em `knowledge_versions`) */
    version: integer('version').notNull().default(1),
    /** Quem escreveu */
    authorId: text('author_id').references(() => users.id),
    /** Quem mexeu por último */
    updatedById: text('updated_by_id').references(() => users.id),
    /** Quando foi publicado pela primeira vez */
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex('knowledge_articles_number_uq').on(t.number), index('knowledge_articles_status_idx').on(t.status)],
);

/**
 * Cada versão do texto de um artigo, inteira, para comparar e voltar atrás. A última é igual ao
 * artigo; "voltar a esta versão" não apaga nada: grava uma versão nova com o texto antigo.
 * As ligações não entram aqui (a auditoria guarda quem as mudou).
 */
export const knowledgeVersions = pgTable(
  'knowledge_versions',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    /** 1, 2, 3… (a do artigo é a última) */
    version: integer('version').notNull(),
    title: text('title').notNull(),
    symptom: text('symptom'),
    resolution: text('resolution'),
    cause: text('cause'),
    customerTerms: text('customer_terms').array().notNull().default([]),
    /** Um recado sobre a versão ("voltou à versão 2") */
    note: text('note'),
    editedById: text('edited_by_id').references(() => users.id),
    editedAt: timestamp('edited_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('knowledge_versions_uq').on(t.articleId, t.version)],
);

/**
 * "Este artigo fala de…": a ligação com o que o Gestor já tem.
 * `kind`: produto · modulo · assunto · cliente · modelo · operadora · chamado · projeto.
 * `target` é o id do que está ligado — menos no assunto, que guarda o NOME da opção do campo
 * Assunto do LineChat (é como o card guarda o valor; o campo é o escolhido nos Relatórios).
 */
export const knowledgeLinks = pgTable(
  'knowledge_links',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    target: text('target').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('knowledge_links_uq').on(t.articleId, t.kind, t.target),
    index('knowledge_links_target_idx').on(t.kind, t.target),
  ],
);

/**
 * Um arquivo do artigo, no próprio banco (como os anexos dos projetos: entra no backup).
 * `inline` = print colado no meio do texto (só imagem PNG, JPG, WEBP ou GIF, que o navegador
 * já reduziu); senão, um anexo da lista, de qualquer formato, que sempre baixa como arquivo.
 */
export const knowledgeAttachments = pgTable(
  'knowledge_attachments',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    dataBase64: text('data_base64').notNull(),
    inline: boolean('inline').notNull().default(false),
    uploadedById: text('uploaded_by_id').references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('knowledge_attachments_article_idx').on(t.articleId)],
);

/**
 * "Fulano leu o artigo (de leitura obrigatória) em tal dia." Uma linha por pessoa × artigo;
 * ler de novo atualiza a data. Vale a leitura feita depois de `mandatorySince` do artigo.
 */
export const knowledgeReads = pgTable(
  'knowledge_reads',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('knowledge_reads_uq').on(t.articleId, t.userId)],
);

/**
 * Um comentário no artigo: o que a equipe viu depois ("aconteceu de novo, era outra coisa"), sem
 * mexer no texto. Fica registrado quem comentou e quando; apagar só marca `deletedAt`, e a auditoria
 * guarda o texto apagado. Pedido do Luan na prévia do 1.8 (07/10).
 */
export const knowledgeComments = pgTable(
  'knowledge_comments',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    /** Quem comentou */
    userId: text('user_id').references(() => users.id),
    body: text('body').notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('knowledge_comments_article_idx').on(t.articleId)],
);

// ---------------------------------------------------------------------
// 9. PORTAL DO CLIENTE (decisão 0040, Patch 1.8, migração 0010)
// ---------------------------------------------------------------------
// O autoatendimento: a pessoa do cliente entra com o login e a senha que o suporte criou e vê os
// tutoriais dos produtos que o cliente tem. O login é separado do da equipe (outra tabela, outra
// sessão, outro cookie): nada do que vale no portal abre o Gestor.

/**
 * Uma pessoa do cliente com acesso ao portal. Desde o 1.9 (decisão 0045) o suporte cria o login (o
 * e-mail ou um nome) e a senha, e a senha fica também no cofre (`secrets`), para a equipe ver e
 * trocar quando a pessoa esquecer. Só entra enquanto o cliente está na base: com produto ativo, fora
 * do arquivo e da lixeira — e a sessão aberta cai na hora em que ele sai.
 */
export const portalUsers = pgTable(
  'portal_users',
  {
    id: id(),
    clientId: text('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /**
     * O login: o e-mail da pessoa ou um nome (como "maria.souza"), em minúsculas. Único no portal
     * inteiro. A coluna se chama `email` porque no 1.8 o login era sempre o e-mail.
     */
    login: text('email').notNull(),
    /**
     * O contato do cliente que é esta pessoa (2.6.6, decisão 0083): o WhatsApp e o e-mail dela moram lá, e é por eles que os avisos chegam.
     * Nulo: nos acessos de antes, o contato ainda é achado pelo nome (`acesso-contato.ts`); ou a pessoa não está nos Contatos.
     */
    contactId: text('contact_id').references(() => clientContacts.id, { onDelete: 'set null' }),
    /** Supervisor (2.6.6, decisão 0084): recebe e vê também o que é só para os supervisores */
    supervisor: boolean('supervisor').notNull().default(false),
    /** Hash Argon2 da senha (é com ele que o login confere); nulo = ainda sem senha */
    passwordHash: text('password_hash'),
    /** A mesma senha, cifrada no cofre, para a equipe ver (fica na auditoria); nulo = criada pela pessoa no 1.8, pelo convite */
    passwordSecretId: text('password_secret_id').references(() => secrets.id),
    /** false = bloqueado pela equipe: não entra, e a sessão aberta cai */
    active: boolean('active').notNull().default(true),
    /** O convite do 1.8 (a pessoa criava a senha pelo link): sem uso desde o 1.9, quando o suporte passou a criar a senha */
    inviteTokenHash: text('invite_token_hash'),
    inviteExpiresAt: timestamp('invite_expires_at', { withTimezone: true }),
    /** Última vez que entrou, e quantas vezes entrou */
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    loginCount: integer('login_count').notNull().default(0),
    /** Quem da equipe deu o acesso */
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('portal_users_email_uq').on(t.login),
    uniqueIndex('portal_users_invite_uq').on(t.inviteTokenHash),
    index('portal_users_client_idx').on(t.clientId),
    index('portal_users_contact_idx').on(t.contactId),
  ],
);

/**
 * A sessão de quem entrou no portal (como `sessions`, mas do cliente). Dura 30 dias sem uso.
 * É de uma pessoa do cliente (`portal_user_id`) **ou** de alguém da equipe (`staff_user_id`): a
 * equipe entra no portal com o próprio login do Gestor e vê todos os tutoriais (decisão 0044,
 * Patch 1.9, migração 0012). Nunca as duas coisas, nunca nenhuma.
 */
export const portalSessions = pgTable(
  'portal_sessions',
  {
    id: id(),
    /** A pessoa do cliente (nulo quando quem entrou é da equipe) */
    portalUserId: text('portal_user_id').references(() => portalUsers.id, { onDelete: 'cascade' }),
    /** Quem da equipe entrou com o login do Gestor (nulo quando é uma pessoa do cliente) */
    staffUserId: text('staff_user_id').references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('portal_sessions_user_idx').on(t.portalUserId),
    index('portal_sessions_staff_idx').on(t.staffUserId),
    check('portal_sessions_dono_ck', sql`num_nonnulls(portal_user_id, staff_user_id) = 1`),
  ],
);

/**
 * Um tutorial do portal. O texto é o "texto simples" da base de conhecimento — linha com número
 * vira passo, crases viram comando com Copiar, `[print:<id>]` é um print — e mais `[video:<id>]`
 * (o player) e `[arquivo:<id>]` (o botão de baixar). Sem produto = Geral (todos os clientes veem).
 */
/**
 * Um tópico dos tutoriais do portal (Patch 2.6): uma parte de um produto ("Equipamento", "LinePBX Web", "Campanhas"), na ordem
 * que a equipe escolhe. Só organiza a lista do portal — quem vê o tutorial continua sendo o produto e o módulo. Um nível só.
 * O nome não repete no mesmo produto (a regra fica no servidor: sem maiúscula, acento nem espaço a mais). Tirar manda para a
 * lixeira: os tutoriais guardam o tópico e voltam para ele se for restaurado (até lá, ficam em "Outros").
 */
export const portalTopics = pgTable(
  'portal_topics',
  {
    id: id(),
    /** De qual produto (nulo = os tutoriais gerais) */
    productId: text('product_id').references(() => products.id),
    name: text('name').notNull(),
    /** A ordem dentro do produto (0 primeiro) */
    position: integer('position').notNull().default(0),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('portal_topics_product_idx').on(t.productId)],
);

export const portalArticles = pgTable(
  'portal_articles',
  {
    id: id(),
    /** O número do link (/portal/a/12-como-transferir…): sequencial, nunca reaproveitado */
    number: serial('number').notNull(),
    title: text('title').notNull(),
    /** Uma frase: aparece na lista e no começo do tutorial */
    summary: text('summary'),
    body: text('body'),
    /** De qual produto (nulo = Geral) */
    productId: text('product_id').references(() => products.id),
    /** De qual módulo do produto (nulo = o produto inteiro) */
    moduleId: text('module_id').references(() => productModules.id),
    /** O tópico (2.6): a parte do produto onde o tutorial aparece no portal (nulo = "Outros"; a notícia não tem) */
    topicId: text('topic_id').references(() => portalTopics.id),
    /**
     * tutorial | noticia (08/12): a notícia é o feed do Início do portal (no lugar do "Em destaque" dos tutoriais), com o mesmo
     * texto, os mesmos arquivos e o mesmo "quem vê". Não muda depois de criado.
     */
    kind: text('kind').notNull().default('tutorial'),
    /** A notícia que só os supervisores dos clientes veem (2.6.6, decisão 0084); o tutorial é de todos */
    onlySupervisors: boolean('only_supervisors').notNull().default(false),
    /** Em destaque na página inicial do portal (até 08/12; o Início passou a mostrar as notícias e isto ficou sem uso) */
    featured: boolean('featured').notNull().default(false),
    /** O vídeo principal (1.9): fica no topo do tutorial, logo acima do passo a passo */
    mainVideoId: text('main_video_id').references((): AnyPgColumn => portalFiles.id),
    /** rascunho = só a equipe vê · publicado = os clientes veem */
    status: text('status').notNull().default('rascunho'),
    /** Sobe a cada gravação: quem salvou no meio não é atropelado */
    version: integer('version').notNull().default(1),
    /** Quantas vezes os clientes abriram o tutorial */
    views: integer('views').notNull().default(0),
    authorId: text('author_id').references(() => users.id),
    updatedById: text('updated_by_id').references(() => users.id),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex('portal_articles_number_uq').on(t.number), index('portal_articles_product_idx').on(t.productId)],
);

/**
 * Um arquivo do portal: `imagem` (print no texto), `video` ou `arquivo` (para baixar).
 * Imagem e arquivo ficam no banco, em base64 (entram no backup diário); o vídeo fica em disco,
 * em `PORTAL_DIR/videos/<disk_name>`, pelo tamanho (e tem backup próprio, semanal).
 */
export const portalFiles = pgTable(
  'portal_files',
  {
    id: id(),
    /** O tutorial que usa o arquivo (nulo enquanto o tutorial novo não foi gravado) */
    articleId: text('article_id').references(() => portalArticles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    /** Imagem e arquivo: o conteúdo em base64 */
    dataBase64: text('data_base64'),
    /** Vídeo: o nome do arquivo em disco */
    diskName: text('disk_name'),
    uploadedById: text('uploaded_by_id').references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('portal_files_article_idx').on(t.articleId)],
);

/**
 * Um AVISO DO PORTAL (2.5): a faixa que o cliente vê no alto do portal — a operadora instável, a manutenção marcada. Vale
 * para todos os clientes, para os que têm certos produtos ou para os clientes escolhidos, de `starts_at` até `ends_at` (ou até
 * alguém encerrar). Quem publica escolhe mandar também por e-mail e pelo WhatsApp aos contatos desses clientes (o pedido do
 * Luan: "tem que ter a opção de, além desses avisos, enviar notificação por e-mail e por WhatsApp também"); o resultado do
 * envio fica em `deliveries`. Desde o 2.6.6, cada aviso tem uma página no portal (`link_code`), que é o link da mensagem, e o
 * WhatsApp sai pelo número e pelo modelo aprovado que quem publica escolheu.
 */
export const portalNotices = pgTable(
  'portal_notices',
  {
    id: id(),
    title: text('title').notNull(),
    body: text('body'),
    /** info | atencao | manutencao | resolvido (a cor e o ícone da faixa) */
    tone: text('tone').notNull().default('info'),
    /** todos | produtos | clientes */
    audience: text('audience').notNull().default('todos'),
    /** Com `audience = produtos`: os clientes que têm algum destes produtos ativos */
    productIds: text('product_ids').array().notNull().default([]),
    /** Com `audience = clientes`: só estes clientes */
    clientIds: text('client_ids').array().notNull().default([]),
    /** Dos clientes do público, só os supervisores veem e recebem (2.6.6, decisão 0084) */
    onlySupervisors: boolean('only_supervisors').notNull().default(false),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
    /** Até quando aparece (nulo: até alguém encerrar) */
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** false = encerrado à mão (sai do portal na hora) */
    active: boolean('active').notNull().default(true),
    /** Quem publicou pediu para mandar também por e-mail e pelo WhatsApp */
    sendEmail: boolean('send_email').notNull().default(false),
    sendWhatsapp: boolean('send_whatsapp').notNull().default(false),
    /** Como foi o envio: {email: {total, enviados, falhas: [{para, erro}]}, whatsapp: {…}, comecouEm, terminouEm} (nulo: nada a mandar) */
    deliveries: jsonb('deliveries'),
    /** Os envios de antes, do mais novo para o mais antigo, quando o aviso foi mandado de novo (2.6.6): cada um como o de `deliveries` */
    pastDeliveries: jsonb('past_deliveries').notNull().default([]),
    /** O código da página do aviso no portal (2.6.6): /portal/aviso/<codigo>, com login. Sorteado, e único */
    linkCode: text('link_code').notNull(),
    /** O que o link abre (2.6.6): uma notícia ou um tutorial do portal. Nulo: o próprio aviso */
    articleId: text('article_id').references(() => portalArticles.id),
    /** Por onde o WhatsApp saiu (2.6.6): {numero, modelo: {id, nome, texto, variaveis, botoes…}, variaveis: {nome: valor}}. O próximo aviso já abre com isto */
    whatsapp: jsonb('whatsapp'),
    /** O "Mandar um teste" (2.6.6): existe só para o link abrir; não aparece no portal nem na lista */
    test: boolean('test').notNull().default(false),
    createdById: text('created_by_id').references(() => users.id),
    updatedById: text('updated_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('portal_notices_ativos_idx').on(t.active, t.startsAt), uniqueIndex('portal_notices_link_uq').on(t.linkCode)],
);

/**
 * O "ISSO RESOLVEU?" de um tutorial (2.5): a última resposta de cada pessoa do cliente (sim ou não). Até o 2.4.12 a resposta
 * não era guardada. A da equipe (quem entra no portal com o login do Gestor) não conta. Serve ao relatório de Uso: os
 * tutoriais que não resolvem.
 */
export const portalFeedback = pgTable(
  'portal_feedback',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => portalArticles.id, { onDelete: 'cascade' }),
    portalUserId: text('portal_user_id').notNull().references(() => portalUsers.id, { onDelete: 'cascade' }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    helped: boolean('helped').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('portal_feedback_uq').on(t.articleId, t.portalUserId)],
);

/**
 * QUEM VIU um tutorial (ou uma notícia) do portal (08/12, o Luan: "quero poder ver quem marcou como resolveu e não resolveu, quem
 * visualizou"): uma linha por pessoa e texto, com quantas vezes ela abriu e a primeira e a última vez. A equipe (o login do Gestor)
 * não conta. O total de sempre continua em `portal_articles.views` (as visitas de antes desta tabela não têm dono).
 */
export const portalViews = pgTable(
  'portal_views',
  {
    id: id(),
    articleId: text('article_id').notNull().references(() => portalArticles.id, { onDelete: 'cascade' }),
    portalUserId: text('portal_user_id').notNull().references(() => portalUsers.id, { onDelete: 'cascade' }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    times: integer('times').notNull().default(1),
    firstAt: timestamp('first_at', { withTimezone: true }).notNull().defaultNow(),
    lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('portal_views_uq').on(t.articleId, t.portalUserId), index('portal_views_last_idx').on(t.lastAt)],
);

/**
 * QUEM VIU um aviso do portal (2.6.6, o Luan: "eu consigo ter um relatório de quem já visualizou?"): uma linha por pessoa e aviso, com
 * quantas vezes ela abriu a página dele (ou fechou a faixa) e a primeira e a última vez. A equipe (o login do Gestor) não conta. O
 * aviso que leva a uma notícia conta também quem a abriu, que está em `portal_views`.
 */
export const portalNoticeViews = pgTable(
  'portal_notice_views',
  {
    id: id(),
    noticeId: text('notice_id').notNull().references(() => portalNotices.id, { onDelete: 'cascade' }),
    portalUserId: text('portal_user_id').notNull().references(() => portalUsers.id, { onDelete: 'cascade' }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    times: integer('times').notNull().default(1),
    firstAt: timestamp('first_at', { withTimezone: true }).notNull().defaultNow(),
    lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('portal_notice_views_uq').on(t.noticeId, t.portalUserId)],
);

/**
 * Uma BUSCA feita no portal por uma pessoa do cliente (2.5): o que ela escreveu e quantos tutoriais achou. Serve ao relatório
 * de Uso: o que os clientes procuram e não acham (os próximos tutoriais a escrever). A da equipe não entra.
 */
export const portalSearches = pgTable(
  'portal_searches',
  {
    id: id(),
    /** Como a pessoa escreveu */
    query: text('query').notNull(),
    /** Sem acento e em minúsculas, para juntar "transferência" com "transferencia" */
    term: text('term').notNull(),
    /** Quantos tutoriais a busca achou (0 = não achou nada) */
    results: integer('results').notNull().default(0),
    portalUserId: text('portal_user_id').references(() => portalUsers.id, { onDelete: 'set null' }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('portal_searches_quando_idx').on(t.createdAt), index('portal_searches_term_idx').on(t.term)],
);

// ---------------------------------------------------------------------
// 10. CHAMADOS DO GESTOR (decisão 0047, Patch 2.0, migração 0015)
// ---------------------------------------------------------------------
// O módulo que substitui o painel de chamados do LineChat: aqui o chamado é aberto, trabalhado e
// fechado (as tabelas `linechat_*` continuam sendo a cópia só de leitura do painel antigo, para
// consulta e para os relatórios de 2026). As regras ficam em `packages/shared/src/atendimento.ts`
// (o servidor e a prévia usam as mesmas) e os prazos em `atendimento-prazos.ts`.

/**
 * Um PAINEL (o Kanban de uma equipe): Suporte, Desenvolvimento, e os que a administração criar
 * (Interno, Administrativo, Comercial…). Cada um tem a sua sigla e a sua numeração (SUP-12, DEV-3),
 * as suas etapas e as suas regras.
 */
export const ticketPanels = pgTable(
  'ticket_panels',
  {
    id: id(),
    /** O nome do painel ("Suporte") */
    name: text('name').notNull(),
    /** A sigla do código: 2 a 5 letras ("SUP" → SUP-12). Não muda depois do primeiro chamado. */
    key: text('key').notNull(),
    description: text('description'),
    /** A cor do painel na tela (um dos tons dos chips: accent, roxo, turquesa…) */
    color: text('color').notNull().default('accent'),
    /** gestao (os chamados) ou vendas (as negociações do comercial, 2.0.1, decisão 0050) — não muda depois de criado */
    kind: text('kind').notNull().default('gestao'),
    sortOrder: integer('sort_order').notNull().default(0),
    /** O próximo número da sequência (SUP-1, SUP-2…): nunca volta, nem depois da lixeira */
    nextNumber: integer('next_number').notNull().default(1),
    /** todos = quem tem acesso aos chamados vê · escolhidos = só as pessoas de `member_ids` (e quem cuida dos chamados) */
    access: text('access').notNull().default('todos'),
    /** As pessoas que veem e trabalham neste painel, quando o acesso é "escolhidos" */
    memberIds: text('member_ids').array().notNull().default([]),
    /** As regras do painel (as opções de Tipo, se conta prazo, em quantos dias o Resolvido fecha, o que é obrigatório ao abrir, se o pai espera os filhos, os supervisores), em JSON */
    settings: jsonb('settings').notNull().default({}),
    active: boolean('active').notNull().default(true),
    /**
     * O painel pessoal (2.4.7): de quem é. Só o dono vê e configura; cada pessoa tem um (nasce quando ela entra nos Painéis).
     * Nulo: um painel da equipe.
     */
    ownerId: text('owner_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex('ticket_panels_key_uq').on(t.key),
    // um painel pessoal por pessoa (o que saiu para a lixeira não conta)
    uniqueIndex('ticket_panels_owner_uq').on(t.ownerId).where(sql`owner_id is not null and deleted_at is null`),
  ],
);

/**
 * Uma ETAPA (coluna) de um painel, na ordem do quadro. O tipo diz o que ela significa para o chamado
 * (entrada, andamento, resolvido, fechado); o nível marca N1, N2, N3 e DEV (escalonar = subir de nível).
 * Etapa que sai não é apagada: ganha `deleted_at`, e os chamados dela vão para outra antes.
 */
export const ticketStages = pgTable(
  'ticket_stages',
  {
    id: id(),
    panelId: text('panel_id').notNull().references(() => ticketPanels.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** entrada | andamento | resolvido | fechado */
    kind: text('kind').notNull().default('andamento'),
    /** 1, 2, 3 ou 4 (N1, N2, N3, DEV); nulo nas etapas que não são nível */
    level: integer('level'),
    sortOrder: integer('sort_order').notNull().default(0),
    /** O que precisa estar preenchido para o chamado entrar aqui (lista de campos) */
    requiredFields: text('required_fields').array().notNull().default([]),
    /** Quem recebe o aviso quando um chamado chega nesta etapa (ids de pessoas) */
    notifyUserIds: text('notify_user_ids').array().notNull().default([]),
    /** No painel de Vendas: ganho ou perdido (a etapa final que diz como a negociação acabou); nas outras, nulo */
    outcome: text('outcome'),
    /**
     * No painel de Vendas (2.3): a negociação que chega aqui abre a implantação no painel com este id — cria o cliente (se
     * ainda não é), põe os produtos no cadastro e abre o card. Nulo: nada.
     */
    opensPanelId: text('opens_panel_id').references((): AnyPgColumn => ticketPanels.id),
    /**
     * No painel de Gestão (2.3, o Implantado da implantação): o chamado que chega aqui liga no cadastro do cliente os produtos
     * dele (com a data de ativação) e os módulos marcados nos campos "Módulos do produto".
     */
    activatesProducts: boolean('activates_products').notNull().default(false),
    /**
     * No painel de Vendas (2.3): a negociação vem para esta etapa sozinha quando o card da implantação chega na etapa que
     * liga no cadastro (o Implantado). Uma por painel.
     */
    receivesImplementation: boolean('receives_implementation').notNull().default(false),
    /**
     * No painel de Gestão (2.4.11, o Luan: "quando eu arraste pra concluído seja gerado um card no administrativo de
     * faturamento"): o card que chega aqui abre o card de faturamento no painel com este id — com o título, o e-mail do
     * faturamento, o vencimento, o CNPJ e as informações que a janela do mover mostra preenchidos. Nulo: nada.
     */
    opensBillingPanelId: text('opens_billing_panel_id').references((): AnyPgColumn => ticketPanels.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('ticket_stages_panel_idx').on(t.panelId)],
);

/**
 * Um ASSUNTO, em árvore (até 3 níveis), de um painel. Só diz "o quê" (o tipo, a gravidade e a
 * operadora têm o seu próprio campo). Desativar, nunca apagar; o de-para guarda os nomes da lista
 * antiga que viram este assunto. A tela nasce em branco: a equipe monta quando a lista fechar.
 */
export const ticketSubjects = pgTable(
  'ticket_subjects',
  {
    id: id(),
    panelId: text('panel_id').notNull().references(() => ticketPanels.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => ticketSubjects.id),
    name: text('name').notNull(),
    /** Quando usar este assunto (aparece ao escolher) */
    description: text('description'),
    active: boolean('active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    /** Os passos que entram no checklist do chamado quando ele ganha este assunto */
    checklist: text('checklist').array().notNull().default([]),
    /** De-para: os nomes da lista antiga que viram este assunto */
    aliases: text('aliases').array().notNull().default([]),
    /**
     * O prazo de solução do chamado com este assunto, em minutos úteis (2.4.8). Nulo: herda do assunto de
     * cima; se ninguém acima tiver, o chamado fica sem prazo.
     */
    resolutionMinutes: integer('resolution_minutes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('ticket_subjects_panel_idx').on(t.panelId)],
);

/**
 * Um CAMPO de um painel (o pedido do Luan na prévia: "vou ter outros painéis, então nem sempre vai ser
 * assuntos"): os que cada equipe cria além dos do sistema — o "Sistema" e a "Versão publicada" no
 * Desenvolvimento, por exemplo. O tipo (texto, texto longo, número, data, sim ou não, lista de uma ou de
 * várias opções) não muda depois de criado. O campo que não serve mais é desativado, nunca apagado: o
 * valor fica no chamado (`tickets.custom_fields`, pelo id do campo).
 */
export const ticketFields = pgTable(
  'ticket_fields',
  {
    id: id(),
    panelId: text('panel_id').notNull().references(() => ticketPanels.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** texto | texto_longo | numero | data | sim_nao | lista | lista_varios | caixinhas | modulos (2.3) */
    kind: text('kind').notNull(),
    /** A explicação que aparece embaixo do campo (na ficha e no Abrir chamado) */
    help: text('help'),
    /** As opções das listas: [{id, nome, ativa}] (a que sai fica desativada: o chamado que a tem continua com ela) */
    options: jsonb('options').notNull().default([]),
    /**
     * Na lista de uma opção: quem trabalha no painel inclui a opção nova ali mesmo, no Abrir chamado e na ficha
     * (2.0.3, a Indicação do Comercial: "eu tenho que conseguir criar por aqui mesmo se quiser")
     */
    inlineOptions: boolean('inline_options').notNull().default(false),
    /**
     * A parte da ficha (2.3, a implantação: "Curadoria", "Configuração", "Testes"): com ela, o campo vai para o meio da ficha,
     * junto dos outros da mesma parte. Nulo: na classificação (ou junto do relato, o texto longo), como sempre.
     */
    section: text('section'),
    /** Só aparece quando o chamado tem este produto (2.3: o bloco do LineChat, o do LinePBX); os módulos são os dele */
    productId: text('product_id').references(() => products.id),
    /**
     * O checklist dos módulos (2.3): o campo de módulos de onde vêm as opções — só os marcados lá (a Curadoria) aparecem
     * aqui (a Configuração). Nulo: o campo é a escolha.
     */
    followsFieldId: text('follows_field_id').references((): AnyPgColumn => ticketFields.id, { onDelete: 'set null' }),
    /** Recebe anexos (2.3): o Anexar do campo e o clipe de cada caixinha (os do modelo Implantação: os da Curadoria) */
    acceptsAttachments: boolean('accepts_attachments').notNull().default(false),
    /** A largura no grupo do meio da ficha (2.4.7): metade ou inteiro; nulo, pelo tipo (o texto longo, a linha inteira; o curto, metade) */
    width: text('width'),
    /**
     * O cliente preenche no portal (2.5, o Luan: "uma opção que o cliente vai preencher algumas informações necessárias para a
     * curadoria como ramais, usuários do callcenter, estrutura da URA … e isso já deve refletir no campo de curadoria"): o campo
     * aparece no formulário da implantação do portal do cliente, e o que ele escrever lá é o valor do campo no card (o mesmo
     * `tickets.custom_fields`). A equipe continua preenchendo pela ficha. Só nos tipos que o portal sabe mostrar
     * (`TIPOS_DE_CAMPO_NO_PORTAL`, no @gestor/shared).
     */
    portal: boolean('portal').notNull().default(false),
    /**
     * Como o campo aparece no portal (2.6.3, o Luan: "eu quero poder selecionar qual campo o cliente vai preencher ou visualizar"):
     * `oculto` (não aparece, nem o nome; 2.6.4), `ve` (o valor, os arquivos e quando ficou feito) ou `preenche` (vê e manda resposta,
     * que espera a equipe aprovar). `feito`: ninguém escolheu, e vale o do tipo (o de marcar aparece; o que tem texto, não). A migração
     * copiou o `portal` antigo para `preenche`; o `portal` continua sendo gravado igual ao `preenche`.
     */
    portalMode: text('portal_mode').notNull().default('feito'),
    /**
     * De onde vêm os itens do Checklist do card (2.4.8): os ids dos campos deste painel cujo conteúdo vira item (cada linha da
     * Lista de ramais da Curadoria). Vazio nos outros tipos e no checklist só com itens incluídos à mão.
     */
    sourceFieldIds: jsonb('source_field_ids').$type<string[]>().notNull().default([]),
    active: boolean('active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    /**
     * Excluído (2.4, o Luan: "eu quero poder excluir os campos e n só desativar"): some dos Ajustes, da ficha, do Abrir chamado e
     * das regras, e o nome fica livre para outro campo. O que os chamados tinham fica guardado; volta com o Restaurar
     * (Ajustes › Campos › Excluídos). Nulo: no painel.
     */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('ticket_fields_panel_idx').on(t.panelId)],
);

/**
 * Um CHAMADO. O código (SUP-12) é o do painel em que nasceu e não muda, nem se o chamado passar de
 * painel. O relato é o que o cliente disse; a descrição, o andamento e os dados técnicos; as
 * anotações ficam em `ticket_notes`, e o histórico de tudo em `ticket_events`.
 */
export const tickets = pgTable(
  'tickets',
  {
    id: id(),
    panelId: text('panel_id').notNull().references(() => ticketPanels.id),
    stageId: text('stage_id').notNull().references(() => ticketStages.id),
    /** O número dentro do painel em que nasceu */
    number: integer('number').notNull(),
    /** O código, como a equipe escreve ("SUP-12"). Único. */
    code: text('code').notNull(),
    /** chamado | problema (o registro ITIL que junta incidentes de várias empresas) */
    kind: text('kind').notNull().default('chamado'),
    title: text('title').notNull(),
    /** O relato do cliente: o que ele disse (vem da conversa) */
    customerReport: text('customer_report'),
    /** A descrição: o andamento e os dados técnicos */
    description: text('description'),
    clientId: text('client_id').references(() => clients.id),
    /** O nome de quem procurou o suporte (a pessoa do cliente) */
    contactName: text('contact_name'),
    /** O WhatsApp do contato, só dígitos com o 55 (para avisar o cliente) */
    contactPhone: text('contact_phone'),
    /** O e-mail do contato (2.3, o Luan: "todos os contatos da plataforma quero que tenha a opção de eu colocar o email dele tbm") */
    contactEmail: text('contact_email'),
    /** A sessão (conversa) do LineChat de onde o chamado veio (o robô, o botão) ou ligada à mão — o chamado ativo, 2.1 */
    sessionId: text('session_id'),
    /**
     * Os outros contatos do chamado (2.2, o Luan: "os cards permitem adicionar apenas um contato"): o nome e o WhatsApp de
     * cada um, além do principal (contact_name e contact_phone, que o aviso ao cliente, o robô e a NIA usam)
     */
    otherContacts: jsonb('other_contacts').$type<Array<{ nome: string | null; telefone: string | null; email?: string | null }>>().notNull().default([]),
    /** As outras conversas (sessões) do LineChat ligadas ao chamado (2.2: "permitir colocar mais de uma sessão"), além da principal (session_id) */
    otherSessions: jsonb('other_sessions').$type<string[]>().notNull().default([]),
    /** manual | robo | botao | agendado | api */
    origin: text('origin').notNull().default('manual'),
    assigneeId: text('assignee_id').references(() => users.id),
    /** Quem acompanha o chamado sem ser o responsável (recebe os avisos na tela) */
    watcherIds: text('watcher_ids').array().notNull().default([]),
    subjectId: text('subject_id').references(() => ticketSubjects.id),
    /** O Tipo ("que tratativa foi essa?"): uma das opções do painel */
    type: text('type'),
    /** inoperancia | intermitencia | performance | disfuncional | nao_se_aplica */
    severity: text('severity'),
    /** empresa | setor | pessoa */
    reach: text('reach'),
    /** critica | alta | media | baixa */
    priority: text('priority'),
    /** Por que a prioridade é diferente da sugerida (gravidade × alcance) */
    priorityReason: text('priority_reason'),
    /** Os produtos envolvidos (ids de `products`) — o cliente pode ter mais de um */
    productIds: text('product_ids').array().notNull().default([]),
    /** As operadoras envolvidas (ids de `carriers`) — o cliente pode ter mais de uma */
    carrierIds: text('carrier_ids').array().notNull().default([]),
    tags: text('tags').array().notNull().default([]),
    /** Os valores dos campos do painel ({id do campo: valor}); o de um campo desativado fica guardado */
    customFields: jsonb('custom_fields').notNull().default({}),
    /** A solução dada */
    solution: text('solution'),
    /** A causa (no problema: a causa raiz, ou a justificativa de não ter achado) */
    cause: text('cause'),
    /** No problema: a solução de contorno enquanto a causa não é resolvida */
    workaround: text('workaround'),
    /** No problema: como foi validado que a causa foi resolvida */
    validation: text('validation'),
    parentId: text('parent_id').references((): AnyPgColumn => tickets.id),
    /** O problema de que este chamado é incidente */
    problemId: text('problem_id').references((): AnyPgColumn => tickets.id),
    /** O checklist: [{id, texto, feito, porId, em, doAssunto}] */
    checklist: jsonb('checklist').notNull().default([]),
    /** As marcas de espera (esperando o cliente / a operadora): [{tipo, motivo, inicio, fim, porId}] */
    waits: jsonb('waits').notNull().default([]),
    /** Os alertas de prazo já mandados (para não avisar duas vezes): {resposta_perto: quando, …} */
    alertsSent: jsonb('alerts_sent').notNull().default({}),
    /** A primeira resposta de uma pessoa (assumir, anotar, avisar o cliente, sair da entrada) */
    firstResponseAt: timestamp('first_response_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** Quantas vezes foi reaberto */
    reopenCount: integer('reopen_count').notNull().default(0),
    /** A última coisa que aconteceu (anotação, etapa, campo) — para achar o parado */
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * O prazo escrito à mão (2.4.11, o Luan: "tem q ter a opção do painel dos prazos serem manuais e serem preenchidos em cada
     * chamado"): no painel com o prazo manual, é o prazo de solução do chamado (o dia e a hora). Nulo: sem prazo. No painel com
     * o prazo pelo assunto, fica guardado sem uso.
     */
    dueAt: timestamp('due_at', { withTimezone: true }),
    /** O agendado que criou este chamado */
    scheduleId: text('schedule_id'),
    /**
     * A negociação (painel de Vendas, 2.0.1): o valor — a MENSALIDADE —, em centavos (até R$ 100 milhões:
     * não cabe num integer). É o que conta no quadro, no relatório e na meta.
     */
    valueCents: bigint('value_cents', { mode: 'number' }),
    /** A negociação: a mensalidade de cada produto ({id do produto: centavos}); com ela, value_cents é a soma */
    productValues: jsonb('product_values').$type<Record<string, number>>().notNull().default({}),
    /**
     * A negociação: a ATIVAÇÃO (paga uma vez), em centavos — à parte: não soma no quadro nem na meta; o relatório tem as contas
     * dela. Uma só, para a negociação inteira, também com a mensalidade por produto (2.4.12, decisão 0067)
     */
    setupCents: bigint('setup_cents', { mode: 'number' }),
    /**
     * SEM USO desde o 2.4.12 (decisão 0067: a ativação é uma só). Era a ativação de cada produto ({id do produto: centavos}),
     * com setup_cents como a soma; a de antes fica guardada, e ninguém lê nem grava mais.
     */
    productSetup: jsonb('product_setup').$type<Record<string, number>>().notNull().default({}),
    /**
     * A negociação: as CONDIÇÕES ESPECIAIS (2.4, o Luan: "concedi um desconto de 200 reais até março do ano que vem, além disso a
     * ativação só vai ser paga a partir de março tbm e dividida em 6 vezes"; refeitas no 2.4.1) — {descontos: [{valor, ate}],
     * ativacao: {desconto, vezes, aPartirDe}, observacao}. Os descontos vêm em sequência, do 1º mês de faturamento (o do Ganho);
     * ate nulo: sem prazo (só o último); aPartirDe nulo: no 1º mês. As do 2.4 (com o "de") são lidas sem ele. Dizem como a
     * mensalidade e a ativação vão ser cobradas; não mudam o valor guardado (value_cents). Desde o 2.4.12, o desconto sem
     * prazo muda a mensalidade que CONTA no quadro e no relatório (`mensalidadeQueConta`: value_cents menos ele). Nulo: nada
     * combinado.
     */
    negotiationTerms: jsonb('negotiation_terms'),
    /** A empresa da negociação que ainda não é cliente (o lead; o cliente do cadastro fica em client_id) */
    prospect: text('prospect'),
    /** Por que a negociação foi perdida (um dos motivos do painel, ou outro escrito) */
    lostReason: text('lost_reason'),
    /**
     * De onde veio, quando veio de outro sistema (2.0.3, decisão 0054): "helena:<id do card>" — o Trazer do
     * Helena acha por aqui a negociação que já trouxe (atualiza em vez de criar outra). Único.
     */
    externalRef: text('external_ref'),
    /**
     * O lugar na coluna do quadro que a equipe escolheu arrastando (2.1, nas etapas abertas do painel de
     * Vendas): 1 é o primeiro. Nulo: ninguém arrumou depois que o chamado chegou na etapa (mudar de etapa
     * apaga), e ele vai pela regra de sempre, antes dos arrumados.
     */
    boardPosition: integer('board_position'),
    /**
     * Quem marcou cada caixinha e quando (2.3), pelo id do campo e da opção: {campo: {opção: {porId, porNome, em}}}. O valor
     * do campo (as marcadas) continua em `custom_fields`; desmarcar tira a marca.
     */
    fieldMarks: jsonb('field_marks').$type<Record<string, Record<string, { porId: string | null; porNome: string | null; em: string }>>>().notNull().default({}),
    /**
     * Os itens dos campos Checklist do card (2.4.8), pelo id do campo: {campo: [{id, texto, feito, porId, em, doAssunto}]}. Cada
     * card monta a sua lista (os ramais do telefone mudam de cliente para cliente), ao contrário das caixinhas, que são as mesmas
     * em todos os cards do painel. O valor do campo em `custom_fields` fica vazio.
     */
    fieldLists: jsonb('field_lists').$type<Record<string, Array<{ id: string; texto: string; feito: boolean; porId: string | null; em: string | null; doAssunto: boolean }>>>().notNull().default({}),
    /**
     * A negociação que abriu este card na implantação (2.3, a etapa que abre a implantação no painel de Vendas). Uma
     * negociação abre um card só (fora da lixeira).
     */
    sourceTicketId: text('source_ticket_id').references((): AnyPgColumn => tickets.id),
    /**
     * Quem do cliente abriu o chamado pelo portal (2.5, a origem `portal`): o portal mostra "aberto por Maria", e só o
     * chamado aberto por lá mostra o relato (são as palavras do próprio cliente). Nulo nos outros.
     */
    portalUserId: text('portal_user_id').references(() => portalUsers.id, { onDelete: 'set null' }),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex('tickets_code_uq').on(t.code),
    index('tickets_panel_stage_idx').on(t.panelId, t.stageId),
    index('tickets_client_idx').on(t.clientId),
    index('tickets_assignee_idx').on(t.assigneeId),
    index('tickets_parent_idx').on(t.parentId),
    index('tickets_problem_idx').on(t.problemId),
    index('tickets_session_idx').on(t.sessionId),
    index('tickets_phone_idx').on(t.contactPhone),
    uniqueIndex('tickets_external_ref_uq').on(t.externalRef),
    uniqueIndex('tickets_source_ticket_uq').on(t.sourceTicketId).where(sql`deleted_at is null`),
  ],
);

/**
 * O HISTÓRICO do chamado: cada mudança vira uma linha (etapa, responsável, campo, prioridade,
 * espera, ligação, aviso…), com quem fez e quando. `kind` e `data` seguem `textoDoEvento` do shared.
 */
export const ticketEvents = pgTable(
  'ticket_events',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    /** Quem fez (nulo = o próprio Gestor, ou uma integração: `actor_name`) */
    userId: text('user_id').references(() => users.id),
    /** O nome da integração (a chave de API usada), quando não foi uma pessoa */
    actorName: text('actor_name'),
    data: jsonb('data').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_events_ticket_idx').on(t.ticketId, t.createdAt)],
);

/** Uma ANOTAÇÃO no chamado (o que a equipe registra no meio do caminho). Apagar só marca. */
export const ticketNotes = pgTable(
  'ticket_notes',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    actorName: text('actor_name'),
    body: text('body').notNull(),
    /** quem a anotação cita com @ (recebeu o aviso, mesmo sem observar o chamado) */
    mentionedUserIds: text('mentioned_user_ids').array().notNull().default([]),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('ticket_notes_ticket_idx').on(t.ticketId)],
);

/**
 * Um ANEXO de anotação (print, PDF, planilha, áudio), no próprio banco como os anexos dos projetos:
 * entra no backup sem mudar nada. A imagem abre na tela; o resto sempre baixa como arquivo.
 */
export const ticketAttachments = pgTable(
  'ticket_attachments',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    noteId: text('note_id').references(() => ticketNotes.id, { onDelete: 'cascade' }),
    /** o campo do card a que o anexo pertence (2.3, o Luan: "em todas as opções eu quero poder anexar imagens ou docs"); nulo: o da anotação */
    fieldId: text('field_id').references(() => ticketFields.id, { onDelete: 'cascade' }),
    /** a caixinha do campo (o id da opção, que vive no campo); nulo: o campo todo */
    optionId: text('option_id'),
    /**
     * O texto do chamado a que a imagem pertence (2.4.11, o Luan: "quero poder colocar uma imagem aqui tbm nos relatos e
     * descrição"): relato ou descricao. Nulo: o anexo é de uma anotação ou de um campo do painel.
     */
    textField: text('text_field'),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    dataBase64: text('data_base64').notNull(),
    uploadedById: text('uploaded_by_id').references(() => users.id),
    /**
     * O arquivo que o cliente mandou pelo portal (2.6.3): é da resposta, e fica sem `field_id` (fora da ficha e da conta) até a
     * equipe aprovar; aprovada, ganha o `field_id` do campo. Descartada, o arquivo vai para a lixeira (`deleted_at`).
     */
    portalAnswerId: text('portal_answer_id').references((): AnyPgColumn => ticketPortalAnswers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('ticket_attachments_ticket_idx').on(t.ticketId)],
);

/**
 * Uma RESPOSTA DO PORTAL (2.6.3, o Luan: "quando ele fizer alguma alteração, vai aparecer para mim lá no card da implantação o que
 * ele fez, e eu vou ter a opção de aprovar ou então de editar antes de aprovar e de fato ela ser incluída no campo personalizado"):
 * o que o cliente mandou para um campo do card da implantação, que não entra no campo até a equipe decidir. Uma por campo esperando
 * (mandar de novo troca o valor). Aprovada, o valor que valeu fica em `final_value`; descartada, o campo fica como estava.
 */
export const ticketPortalAnswers = pgTable(
  'ticket_portal_answers',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    fieldId: text('field_id').notNull().references(() => ticketFields.id, { onDelete: 'cascade' }),
    /** O que o cliente mandou: `{ valor }` (o `valor` nulo pede para limpar o campo); nulo quando ele só mandou arquivo */
    value: jsonb('value'),
    /** esperando | aprovada | descartada */
    status: text('status').notNull().default('esperando'),
    /** A pessoa do cliente que mandou por último (nulo se o acesso saiu) e o nome dela, como aparece no card */
    portalUserId: text('portal_user_id').references(() => portalUsers.id, { onDelete: 'set null' }),
    authorName: text('author_name').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Quem da equipe decidiu, quando, e o valor que valeu (`{ valor }`: o editado, ou o que veio) */
    decidedById: text('decided_by_id').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    finalValue: jsonb('final_value'),
  },
  (t) => [index('ticket_portal_answers_ticket_idx').on(t.ticketId, t.status)],
);

/**
 * Um COMENTÁRIO DO PORTAL (2.5): a conversa entre o cliente e a equipe num chamado, pelo portal do cliente (num card da implantação, só
 * as de antes do 2.6.4: a conversa dela é o grupo do WhatsApp). Fica numa tabela à parte das anotações de propósito: a anotação (`ticket_notes`) é da equipe e o cliente nunca a lê;
 * o portal só lê daqui. De quem é: uma pessoa do cliente (`portal_user_id`) ou alguém da equipe (`user_id`, a resposta dada
 * pela ficha do chamado). Apagar só marca.
 */
export const ticketPortalComments = pgTable(
  'ticket_portal_comments',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    /** A pessoa do cliente que escreveu (nulo: foi a equipe) */
    portalUserId: text('portal_user_id').references(() => portalUsers.id, { onDelete: 'set null' }),
    /** Quem da equipe respondeu (nulo: foi o cliente) */
    userId: text('user_id').references(() => users.id),
    /** O nome de quem escreveu, como aparece no portal (o da pessoa do cliente; o primeiro nome de quem é da equipe) */
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('ticket_portal_comments_ticket_idx').on(t.ticketId, t.createdAt)],
);

/**
 * Uma LIGAÇÃO feita à mão entre dois chamados: relacionado, duplicado de, repete. (O pai e o
 * problema têm coluna própria no chamado.) Tirar a ligação só marca `deleted_at`.
 */
export const ticketLinks = pgTable(
  'ticket_links',
  {
    id: id(),
    fromId: text('from_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    toId: text('to_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    /** relacionado | duplicado | repete */
    kind: text('kind').notNull(),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('ticket_links_from_idx').on(t.fromId), index('ticket_links_to_idx').on(t.toId)],
);

/** O TEMPO GASTO: quem trabalhou no chamado, quanto e quando (o relatório da visita técnica). */
export const ticketTimeEntries = pgTable(
  'ticket_time_entries',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    minutes: integer('minutes').notNull(),
    note: text('note'),
    /** O dia do trabalho (AAAA-MM-DD, de Brasília) */
    workedOn: text('worked_on').notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('ticket_time_ticket_idx').on(t.ticketId)],
);

/**
 * O CHAMADO ABERTO NA OPERADORA: o protocolo, quando abriu, o prazo que a operadora prometeu e as
 * cobranças — num lugar só, em vez de perdido nas anotações. Tem relógio próprio (a espera pela
 * operadora não para o prazo do chamado).
 */
export const ticketCarrierCases = pgTable(
  'ticket_carrier_cases',
  {
    id: id(),
    ticketId: text('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    carrierId: text('carrier_id').references(() => carriers.id),
    /** O nome da operadora (quando não é uma do cadastro) */
    carrierName: text('carrier_name').notNull(),
    protocol: text('protocol').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    /** Quando a operadora prometeu resolver */
    promisedAt: timestamp('promised_at', { withTimezone: true }),
    /** Cobrar a operadora a cada quantas horas */
    followUpHours: integer('follow_up_hours'),
    /** aberto | fechado */
    status: text('status').notNull().default('aberto'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** O andamento: [{em, porId, acao: abriu|cobrou|fechou, texto}] */
    history: jsonb('history').notNull().default([]),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_carrier_ticket_idx').on(t.ticketId)],
);

/** Um CHAMADO AGENDADO: nasce sozinho na hora marcada (a verificação dos DIDs todo dia 15). */
export const ticketSchedules = pgTable('ticket_schedules', {
  id: id(),
  panelId: text('panel_id').notNull().references(() => ticketPanels.id),
  title: text('title').notNull(),
  customerReport: text('customer_report'),
  clientId: text('client_id').references(() => clients.id),
  assigneeId: text('assignee_id').references(() => users.id),
  subjectId: text('subject_id').references(() => ticketSubjects.id),
  priority: text('priority'),
  checklist: text('checklist').array().notNull().default([]),
  /** A regra: {frequencia: diaria|semanal|mensal|uma_vez, hora, dias, diaDoMes, data, soDiasDeAtendimento} */
  rule: jsonb('rule').notNull(),
  active: boolean('active').notNull().default(true),
  /** A próxima vez em que nasce (o relógio olha esta coluna) */
  nextRunAt: timestamp('next_run_at', { withTimezone: true }),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  /** O código do último chamado que nasceu daqui */
  lastTicketCode: text('last_ticket_code'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

/**
 * Uma RESPOSTA PRONTA: um clique manda a mensagem e muda o chamado ("Pedir teste ao cliente" manda
 * o texto e marca que o chamado espera o cliente). Sem painel = vale em todos.
 */
export const ticketMacros = pgTable('ticket_macros', {
  id: id(),
  panelId: text('panel_id').references(() => ticketPanels.id),
  name: text('name').notNull(),
  /** O texto, com {contato}, {codigo}, {cliente}, {titulo}, {responsavel} e {eu} */
  body: text('body').notNull().default(''),
  /** O que muda no chamado: {avisarCliente, etapaId, esperar, etiqueta, assumir} */
  action: jsonb('action').notNull().default({}),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

/**
 * Uma ETIQUETA e a COR dela (2.0, o pedido do Luan na prévia: "na hora de criar as etiquetas, escolher
 * a cor"). O chamado guarda os nomes (`tickets.tags`), sempre escritos como aqui. A etiqueta nova nasce
 * com a cor escolhida na tela, ou cinza (o robô, a IA, a resposta pronta); quem cuida dos chamados troca
 * a cor em Ajustes › Etiquetas. Desde o 2.0.3 cada PAINEL tem as suas (o pedido do Luan: "as etiquetas tem q
 * ser por painel, cada painel vai ter suas etiquetas"): o mesmo nome pode estar em dois painéis, cada um com a
 * sua cor (a migração 0023 pôs cada etiqueta nos painéis em que estava em uso).
 */
export const ticketTags = pgTable(
  'ticket_tags',
  {
    id: id(),
    /** O painel da etiqueta: ela só é sugerida e só tem esta cor nos chamados dele */
    panelId: text('panel_id').notNull().references(() => ticketPanels.id, { onDelete: 'cascade' }),
    /** O nome como a equipe escreveu ("Cliente VIP") */
    name: text('name').notNull(),
    /** O nome para comparar (minúsculo, sem acento, um espaço só): não se repete */
    nameKey: text('name_key').notNull(),
    /** A cor: neutral (cinza), accent (azul), roxo, turquesa, ok (verde), amarelo, signal (laranja), bad (vermelho), rosa */
    color: text('color').notNull().default('neutral'),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('ticket_tags_painel_nome_uq').on(t.panelId, t.nameKey)],
);

/**
 * O TELEFONE QUE O GESTOR JÁ CONHECE: o WhatsApp de um contato e o cliente dele, aprendido dos
 * chamados. É o que faz o chamado que chega pelo robô já vir com o cliente preenchido.
 */
export const ticketContacts = pgTable(
  'ticket_contacts',
  {
    id: id(),
    /** Só dígitos, com o 55 */
    phone: text('phone').notNull(),
    name: text('name'),
    clientId: text('client_id').references(() => clients.id),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('ticket_contacts_phone_uq').on(t.phone)],
);

/** Um AVISO NA TELA (o sininho): recebeu um chamado, o prazo está vencendo, o cliente respondeu… */
export const ticketNotifications = pgTable(
  'ticket_notifications',
  {
    id: id(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    ticketId: text('ticket_id').references(() => tickets.id, { onDelete: 'cascade' }),
    /** O evento do calendário do lembrete (2.0.2): o aviso é do calendário, e não de um chamado */
    calendarEventId: text('calendar_event_id').references(() => calendarEvents.id, { onDelete: 'cascade' }),
    /** recebeu | citado | etapa | prazo_perto | prazo_vencido | sem_dono | critico | cliente_respondeu | pai | observador | anotacao (a anotação num chamado observado, 04/12) | lembrete (o do calendário, 2.0.2) | evento_novo */
    kind: text('kind').notNull(),
    body: text('body').notNull(),
    createdAt: createdAt(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [index('ticket_notifications_user_idx').on(t.userId, t.readAt)],
);

/**
 * Um AVISO PARA FORA (webhook): o Gestor manda o que aconteceu com os chamados para outro sistema
 * (o n8n). A assinatura (o segredo) fica no cofre; o resultado do último envio fica aqui.
 */
export const ticketWebhooks = pgTable('ticket_webhooks', {
  id: id(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  /** Os eventos: chamado.criado, chamado.alterado, chamado.movido, chamado.anotacao, chamado.resolvido, chamado.fechado */
  events: text('events').array().notNull().default([]),
  active: boolean('active').notNull().default(true),
  /** O segredo da assinatura (HMAC), no cofre */
  secretId: text('secret_id').references(() => secrets.id),
  lastAt: timestamp('last_at', { withTimezone: true }),
  lastOk: boolean('last_ok'),
  lastMessage: text('last_message'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

/**
 * Uma CHAVE DE API para o robô do LineChat e o n8n abrirem e mexerem nos chamados. A chave aparece
 * uma vez, ao criar; no banco fica só o resumo (sha256) e o começo, para reconhecer na lista.
 */
export const ticketApiKeys = pgTable(
  'ticket_api_keys',
  {
    id: id(),
    name: text('name').notNull(),
    /** Os primeiros caracteres da chave (para a pessoa reconhecer qual é) */
    prefix: text('prefix').notNull(),
    /** O sha256 da chave inteira */
    hash: text('hash').notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('ticket_api_keys_hash_uq').on(t.hash)],
);

// ---------------------------------------------------------------------
// 11. CALENDÁRIO (decisão 0049, Patch 2.0.1, migração 0017)
// ---------------------------------------------------------------------
// As visitas, as viradas de sistema e para a nuvem, as folgas, os home offices e as ações no cliente
// de cada equipe. O pedido do Luan: "quero criar um módulo de calendário, para eu poder controlar com
// minha equipe… tem que ser integrado com os painéis". Cada evento é de um ou mais painéis (os dos
// chamados) e quem vê é quem vê o painel — a mesma regra dos chamados. Os tipos (Visita, Folga…), com
// nome e cor, ficam em `settings.calendario`; as regras, em `packages/shared/src/calendario.ts`.

/**
 * Uma SÉRIE do calendário (2.4.6): o evento que se repete (todo dia, todo dia útil, toda semana, todo mês). Cada data é um
 * evento de verdade em `calendar_events` (com o `series_id`); aqui fica a regra e o modelo das datas que ainda vão nascer.
 * Sem data para acabar, o relógio estende as datas até 12 meses à frente.
 */
export const calendarSeries = pgTable('calendar_series', {
  id: id(),
  /** diaria | dias_uteis | semanal | mensal */
  frequency: text('frequency').notNull(),
  /** O dia de onde as datas saem (AAAA-MM-DD): o primeiro evento, ou o que mudou "este e os próximos" */
  anchorOn: text('anchor_on').notNull(),
  /** O último dia em que pode cair (nulo = sem data para acabar) */
  untilOn: text('until_on'),
  /**
   * Toda semana, em quais dias (2.4.7: "toda terça e quinta"): 0 = segunda … 6 = domingo, com o dia da âncora. Nulo: só o dia da
   * âncora (como antes).
   */
  weekdays: integer('weekdays').array(),
  /** Até que dia as datas já foram geradas (o relógio continua daqui) */
  generatedUntil: text('generated_until').notNull(),
  /**
   * O modelo das datas novas: os campos do evento (o título, o tipo, os painéis, as pessoas, as horas, os lembretes…) e quantos
   * dias ele dura. Muda quando alguém muda "este e os próximos".
   */
  template: jsonb('template').notNull(),
  /**
   * O corte do "excluir este e os próximos": o fim de antes ({ deletedAt, untilOn, generatedUntil }). Restaurar da lixeira as datas
   * que foram juntas devolve a repetição como estava (se ninguém mudou a regra no meio).
   */
  undo: jsonb('undo'),
  createdById: text('created_by_id').references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Um EVENTO do calendário: o que acontece, de que equipe, com quem, em qual cliente e quando. */
export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: id(),
    /** O que acontece ("Virada para nuvem — Clínica Aurora") */
    title: text('title').notNull(),
    /** O tipo (o id de um dos tipos de `settings.calendario`: visita, folga…) */
    typeId: text('type_id').notNull(),
    /** Os painéis (as equipes) do evento: quem vê um deles vê o evento */
    panelIds: text('panel_ids').array().notNull().default([]),
    /** As pessoas do evento (quem vai na visita, quem está de folga) */
    participantIds: text('participant_ids').array().notNull().default([]),
    clientId: text('client_id').references(() => clients.id),
    /** O chamado que pediu o evento (a visita do SUP-12) */
    ticketId: text('ticket_id').references(() => tickets.id),
    /** O primeiro dia (AAAA-MM-DD, o dia do calendário: não tem fuso) */
    startsOn: text('starts_on').notNull(),
    /** O último dia (o mesmo do primeiro num evento de um dia só) */
    endsOn: text('ends_on').notNull(),
    /** Dia inteiro, sem hora (a folga, a virada que leva o dia) */
    allDay: boolean('all_day').notNull().default(true),
    /** A hora de começar e de terminar (HH:MM, a de Brasília), quando não é o dia inteiro */
    startTime: text('start_time'),
    endTime: text('end_time'),
    /** Onde (o endereço da visita, "remoto") */
    location: text('location'),
    notes: text('notes'),
    /** agendado | feito | cancelado (cancelar não apaga: fica riscado no calendário) */
    status: text('status').notNull().default('agendado'),
    /** Os lembretes (2.0.2): quantos minutos antes do começo cada um sai (0 = na hora; o dia inteiro começa às 8h) */
    reminders: integer('reminders').array().notNull().default([]),
    /** Quem recebe o lembrete: pessoas (as do evento; sem pessoas, quem criou) | paineis (todos que veem o evento) */
    remindWho: text('remind_who').notNull().default('pessoas'),
    /** Os lembretes que já saíram (ou foram pulados): {"<minutos>@<começo>": quando}; mudar o dia ou a hora muda o começo, e o lembrete volta a valer */
    remindersSent: jsonb('reminders_sent').notNull().default({}),
    /** A série (2.4.6): o evento que se repete; nulo = evento avulso */
    seriesId: text('series_id').references(() => calendarSeries.id),
    /**
     * A data que saiu porque a regra da repetição mudou (2.4.6: "este e os próximos" com outra frequência, outro dia, outro fim, ou
     * sem repetir). Fica no banco, com o `deleted_at`, mas fora da lixeira: não foi alguém que excluiu, e a regra nova já tem as datas.
     */
    droppedBySeries: boolean('dropped_by_series').notNull().default(false),
    createdById: text('created_by_id').references(() => users.id),
    updatedById: text('updated_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index('calendar_events_periodo_idx').on(t.startsOn, t.endsOn),
    index('calendar_events_ticket_idx').on(t.ticketId),
    index('calendar_events_series_idx').on(t.seriesId, t.startsOn),
    check('calendar_events_periodo_ck', sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);

// ---------------------------------------------------------------------
// 12. O SIMULADOR DO COMERCIAL (decisão 0052, Patch 2.0.2, migração 0021)
// ---------------------------------------------------------------------
// A conta de uma venda antes de fechar: o que o cliente paga (a mensalidade e a ativação) contra o que a
// Ingline gasta (os aparelhos, a nuvem, os números, as comissões e o imposto). Cada simulação tem um nome,
// de um a três cenários (a mesma venda em versões diferentes) e, se a pessoa quiser, a negociação ligada. A
// tabela de custos, os modelos por produto, o imposto e as faixas do sinal ficam em
// `settings.comercial-simulador`; as contas, em `packages/shared/src/simulador.ts`.

/** Uma SIMULAÇÃO do Comercial: o nome, os cenários e a negociação ligada. */
export const salesSimulations = pgTable(
  'sales_simulations',
  {
    id: id(),
    /** O nome (o cliente, a proposta: "Clínica Aurora — 10 ramais") */
    name: text('name').notNull(),
    /** A negociação ligada (um chamado de um painel de Vendas), quando a pessoa liga */
    ticketId: text('ticket_id').references(() => tickets.id),
    /**
     * Os cenários (1 a 3), cada um com todos os números: a mensalidade e a ativação em centavos, as parcelas,
     * o prazo, o imposto, os produtos (e o preço de cada um) e as linhas de custo — o formato de
     * `CenarioDaSimulacao` (`@gestor/shared`; os guardados antes de 21/10, com os ramais e a margem que se
     * queria, são lidos pelo `semOQueSaiu`). As linhas guardam o valor de quando entraram: mudar a tabela de
     * custos não muda a simulação já feita.
     */
    scenarios: jsonb('scenarios').notNull().default([]),
    /** O id do cenário principal: o que a lista e a negociação mostram */
    principal: text('principal').notNull(),
    /**
     * A principal da negociação ligada (2.3, migração 0030): a que preenche os valores do card, sozinha, a cada
     * salvamento. Uma por negociação (a primeira ligada, até a pessoa marcar outra; sem ela, a mexida por último)
     */
    isMain: boolean('is_main').notNull().default(false),
    createdById: text('created_by_id').references(() => users.id),
    updatedById: text('updated_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index('sales_simulations_ticket_idx').on(t.ticketId)],
);

/**
 * Uma PROPOSTA do Comercial (2.6, decisão 0072): a ficha de proposta do claude.ai trazida para o Gestão. O número é o nome
 * (o Comercial escreve, como na ficha: PDS.004) e o mesmo número é a mesma proposta — gerar de novo cria a v2, a v3…
 * (`proposal_versions`). A coluna do quadro sai do que ela tem: sem versão é Rascunho; com versão, Gerada; ligada a uma
 * negociação, No Comercial (o PDF vai para o campo de arquivo do card).
 */
export const proposals = pgTable(
  'proposals',
  {
    id: id(),
    /** O número, como foi escrito (vai na capa e no nome do arquivo) */
    number: text('number').notNull(),
    /** O número sem diferença de maiúscula e de espaços: o mesmo número é a mesma proposta (entre as fora da lixeira) */
    numberKey: text('number_key').notNull(),
    /** De onde veio (2.6.1, decisão 0075): `gestao` (a ficha e o Gerar) ou `fora` (feita fora e anexada: só os arquivos de cada versão) */
    origin: text('origin').notNull().default('gestao'),
    /** O cliente do cadastro (o da negociação ligada; ou o escolhido ao preencher) */
    clientId: text('client_id').references(() => clients.id),
    /** A negociação ligada (um card de um painel de Vendas) */
    ticketId: text('ticket_id').references(() => tickets.id),
    /** O campo de arquivo do card que recebia o PDF (2.6). Sem uso desde o 2.6.1: as propostas ficam na parte Propostas do card */
    ticketFieldId: text('ticket_field_id').references(() => ticketFields.id),
    /** A ficha inteira (o formato de `FichaDaProposta`, `@gestor/shared`): o rascunho que a pessoa preenche */
    form: jsonb('form').notNull(),
    /** O e-mail de envio gerado: o HTML, o assunto, a assinatura da ficha quando foi gerado e se a IA entrou */
    email: jsonb('email'),
    /**
     * O gerador ajustado pela IA (2.6.1): os arquivos do pacote que a conversa mudou ou criou nesta proposta — o nome dentro do
     * gerador, o sha256, os bytes e o caminho no volume. Entram por cima do pacote em toda geração dela, inclusive o Gerar da ficha
     */
    aiFiles: jsonb('ai_files').notNull().default([]),
    createdById: text('created_by_id').references(() => users.id),
    updatedById: text('updated_by_id').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex('proposals_number_uq').on(t.numberKey).where(sql`deleted_at is null`),
    index('proposals_ticket_idx').on(t.ticketId),
  ],
);

/**
 * Uma VERSÃO GERADA de uma proposta: o JSON que foi ao gerador, o resumo que o script imprimiu, a versão do gerador (o sha256
 * dos arquivos dele) e os arquivos — no volume do servidor (`PROPOSTAS_DIR`, uma pasta por versão). Com o JSON e a versão do
 * gerador, qualquer versão pode ser refeita igual.
 */
export const proposalVersions = pgTable(
  'proposal_versions',
  {
    id: id(),
    proposalId: text('proposal_id').notNull().references(() => proposals.id, { onDelete: 'cascade' }),
    /** 1, 2, 3… */
    n: integer('n').notNull(),
    data: jsonb('data').notNull(),
    summary: jsonb('summary').notNull(),
    generator: text('generator').notNull(),
    /** Os arquivos: o id, o nome, o tipo (pdf, docx), a empresa (Ingline, VoiceNet), os bytes e o caminho no volume */
    files: jsonb('files').notNull().default([]),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('proposal_versions_n_uq').on(t.proposalId, t.n)],
);

/**
 * A CONVERSA COM A IA de uma proposta (2.6.1, decisão 0074): cada pedido do Luan ("qualquer coisa, inclusive a estrutura") e o que
 * a IA fez. A IA trabalha numa pasta do contêiner das propostas; o resultado (os arquivos gerados e o gerador ajustado) fica
 * guardado aqui até ele aplicar (vira uma versão) ou descartar. O pedido seguinte continua do último resultado ainda não aplicado.
 */
export const proposalAiTurns = pgTable(
  'proposal_ai_turns',
  {
    id: id(),
    proposalId: text('proposal_id').notNull().references(() => proposals.id, { onDelete: 'cascade' }),
    /** 1, 2, 3… na proposta */
    n: integer('n').notNull(),
    /** O que a pessoa pediu */
    request: text('request').notNull(),
    /** As imagens que foram com o pedido (2.6.5): [{id, nome, bytes, caminho}], no volume das propostas */
    images: jsonb('images').notNull().default([]),
    /** trabalhando, pronto, respondido, erro, parado, aplicado, descartado, substituido (`SITUACOES_DO_PEDIDO`) */
    status: text('status').notNull().default('trabalhando'),
    /** O que a IA respondeu */
    answer: text('answer'),
    /** Os passos, em frases curtas, enquanto ela trabalha */
    steps: jsonb('steps').notNull().default([]),
    /** Os arquivos gerados (como os da versão), quando ela mudou alguma coisa */
    files: jsonb('files').notNull().default([]),
    /** O gerador ajustado depois deste pedido (como `proposals.ai_files`) */
    aiFiles: jsonb('ai_files').notNull().default([]),
    /** A ficha depois deste pedido (a de partida, se ela não mexeu) */
    form: jsonb('form').notNull(),
    formChanged: boolean('form_changed').notNull().default(false),
    /** A ficha da proposta quando o pedido começou (aplicar com a ficha mudada depois: ver a decisão) */
    baseFormHash: text('base_form_hash').notNull(),
    /** O resumo que o gerador imprimiu na última geração */
    summary: jsonb('summary'),
    /** Os dados que o gerador recebeu na última geração */
    data: jsonb('data'),
    /** O que gastou: os tokens lidos e escritos, os passos e o modelo */
    usage: jsonb('usage'),
    error: text('error'),
    /** A versão em que virou, quando aplicado */
    versionId: text('version_id').references(() => proposalVersions.id),
    createdById: text('created_by_id').references(() => users.id),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('proposal_ai_turns_n_uq').on(t.proposalId, t.n), index('proposal_ai_turns_status_idx').on(t.status)],
);

// ---------------------------------------------------------------------
// RELAÇÕES (para consultas com "traga junto")
// ---------------------------------------------------------------------

export const clientLogosRelations = relations(clientLogos, ({ one }) => ({
  client: one(clients, { fields: [clientLogos.clientId], references: [clients.id] }),
}));
export const clientUnitsRelations = relations(clientUnits, ({ one }) => ({
  client: one(clients, { fields: [clientUnits.clientId], references: [clients.id] }),
}));
export const clientDeviceLoginsRelations = relations(clientDeviceLogins, ({ one }) => ({
  client: one(clients, { fields: [clientDeviceLogins.clientId], references: [clients.id] }),
  model: one(deviceModels, { fields: [clientDeviceLogins.modelId], references: [deviceModels.id] }),
}));
export const clientNetworkSettingsRelations = relations(clientNetworkSettings, ({ one }) => ({
  client: one(clients, { fields: [clientNetworkSettings.clientId], references: [clients.id] }),
}));
export const clientsRelations = relations(clients, ({ many, one }) => ({
  subscriptions: many(subscriptions),
  units: many(clientUnits),
  deviceLogins: many(clientDeviceLogins),
  network: one(clientNetworkSettings, { fields: [clients.id], references: [clientNetworkSettings.clientId] }),
  didsInUse: many(dids, { relationName: 'didClient' }),
  devices: many(devices),
}));

export const productsRelations = relations(products, ({ many }) => ({
  modules: many(productModules),
  subscriptions: many(subscriptions),
}));
export const productModulesRelations = relations(productModules, ({ one }) => ({
  product: one(products, { fields: [productModules.productId], references: [products.id] }),
}));
export const subscriptionsRelations = relations(subscriptions, ({ one, many }) => ({
  client: one(clients, { fields: [subscriptions.clientId], references: [clients.id] }),
  product: one(products, { fields: [subscriptions.productId], references: [products.id] }),
  linepbx: one(linepbxSettings, { fields: [subscriptions.id], references: [linepbxSettings.subscriptionId] }),
  szchat: one(szchatSettings, { fields: [subscriptions.id], references: [szchatSettings.subscriptionId] }),
  modules: many(subscriptionModules),
}));
export const subscriptionModulesRelations = relations(subscriptionModules, ({ one }) => ({
  subscription: one(subscriptions, { fields: [subscriptionModules.subscriptionId], references: [subscriptions.id] }),
  module: one(productModules, { fields: [subscriptionModules.moduleId], references: [productModules.id] }),
  fop2: one(fop2Settings, { fields: [subscriptionModules.id], references: [fop2Settings.subscriptionModuleId] }),
  omniboard: one(omniboardSettings, { fields: [subscriptionModules.id], references: [omniboardSettings.subscriptionModuleId] }),
}));

export const linepbxRelations = relations(linepbxSettings, ({ one }) => ({
  hosting: one(hostingProviders, { fields: [linepbxSettings.hostingId], references: [hostingProviders.id] }),
}));

export const circuitsRelations = relations(circuits, ({ one, many }) => ({
  carrier: one(carriers, { fields: [circuits.carrierId], references: [carriers.id] }),
  owner: one(clients, { fields: [circuits.ownerClientId], references: [clients.id] }),
  dids: many(dids),
}));

export const didsRelations = relations(dids, ({ one }) => ({
  circuit: one(circuits, { fields: [dids.circuitId], references: [circuits.id] }),
  client: one(clients, { fields: [dids.clientId], references: [clients.id], relationName: 'didClient' }),
  owner: one(clients, { fields: [dids.ownerClientId], references: [clients.id], relationName: 'didOwner' }),
}));

export const deviceModelsRelations = relations(deviceModels, ({ one, many }) => ({
  category: one(deviceCategories, { fields: [deviceModels.categoryId], references: [deviceCategories.id] }),
  devices: many(devices),
}));

export const devicesRelations = relations(devices, ({ one }) => ({
  model: one(deviceModels, { fields: [devices.modelId], references: [deviceModels.id] }),
  client: one(clients, { fields: [devices.clientId], references: [clients.id] }),
}));

export const deviceMovementsRelations = relations(deviceMovements, ({ one, many }) => ({
  from: one(clients, { fields: [deviceMovements.fromClientId], references: [clients.id], relationName: 'movFrom' }),
  to: one(clients, { fields: [deviceMovements.toClientId], references: [clients.id], relationName: 'movTo' }),
  user: one(users, { fields: [deviceMovements.userId], references: [users.id] }),
  items: many(deviceMovementItems),
}));

export const deviceMovementItemsRelations = relations(deviceMovementItems, ({ one }) => ({
  movement: one(deviceMovements, { fields: [deviceMovementItems.movementId], references: [deviceMovements.id] }),
  model: one(deviceModels, { fields: [deviceMovementItems.modelId], references: [deviceModels.id] }),
  device: one(devices, { fields: [deviceMovementItems.deviceId], references: [devices.id] }),
}));

export const usersRelations = relations(users, ({ one }) => ({
  role: one(roles, { fields: [users.roleId], references: [roles.id] }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
  user: one(users, { fields: [auditLog.userId], references: [users.id] }),
}));

export const releaseNotesRelations = relations(releaseNotes, ({ many }) => ({
  items: many(releaseNoteItems),
  reads: many(releaseNoteReads),
}));
export const releaseNoteItemsRelations = relations(releaseNoteItems, ({ one }) => ({
  note: one(releaseNotes, { fields: [releaseNoteItems.noteId], references: [releaseNotes.id] }),
  image: one(releaseNoteImages, { fields: [releaseNoteItems.id], references: [releaseNoteImages.itemId] }),
}));
export const releaseNoteReadsRelations = relations(releaseNoteReads, ({ one }) => ({
  note: one(releaseNotes, { fields: [releaseNoteReads.noteId], references: [releaseNotes.id] }),
  user: one(users, { fields: [releaseNoteReads.userId], references: [users.id] }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  owner: one(users, { fields: [projects.ownerId], references: [users.id] }),
  steps: many(projectSteps),
  clients: many(projectClients),
}));
export const projectStepsRelations = relations(projectSteps, ({ one }) => ({
  project: one(projects, { fields: [projectSteps.projectId], references: [projects.id] }),
}));
export const projectClientsRelations = relations(projectClients, ({ one, many }) => ({
  project: one(projects, { fields: [projectClients.projectId], references: [projects.id] }),
  client: one(clients, { fields: [projectClients.clientId], references: [clients.id] }),
  assignee: one(users, { fields: [projectClients.assigneeId], references: [users.id] }),
  checks: many(projectChecks),
}));
export const projectChecksRelations = relations(projectChecks, ({ one }) => ({
  linha: one(projectClients, { fields: [projectChecks.projectClientId], references: [projectClients.id] }),
  step: one(projectSteps, { fields: [projectChecks.stepId], references: [projectSteps.id] }),
}));
