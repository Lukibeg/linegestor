/**
 * Administração: usuários, papéis, catálogos e lixeira.
 *
 * Regras:
 *  - usuário nunca é apagado, só desativado (a auditoria precisa continuar apontando para ele)
 *  - o WhatsApp de cada pessoa (os avisos dos chamados) mora no usuário desde o 2.0.1: o editar daqui o muda
 *  - o papel "administrador" sempre tem todas as permissões; ninguém remove o último administrador ativo
 *  - papéis do sistema (os 4 iniciais) não podem ser apagados; os criados pela tela podem, se não tiverem usuários
 *  - catálogos: nunca se apaga um item em uso — desativa
 *  - produto excluído vai para a lixeira (some das telas; as assinaturas ficam guardadas).
 *    LinePBX, VoiceNet e Equipamentos não podem ser excluídos: o sistema depende deles.
 */
import argon2 from 'argon2';
import { and, asc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { calendarEvents, carriers, circuits, clientContacts, clients, contactRoles, deviceCategories, deviceModels, devices, dids, hostingProviders, knowledgeArticles, newId, portalArticles, productModules, products, projects, releaseNotes, roles, salesSimulations, subscriptionModules, subscriptions, ticketEvents, tickets, users, type Db } from '@gestor/db';
import { ALL_PERMISSIONS, macFormatado, PERMISSIONS, lixeiraDoCalendario, type ModuloCatalogo, type ProdutoCriar, type UsuarioCriar } from '@gestor/shared';
import { BadRequest, NotFound } from '../plugins/errors.js';
import { derrubarSessoesDaEquipe } from './portal.js';
import { topicosNaLixeira } from './portalTopicos.js';
import { propostasNaLixeira } from './propostas.js';

// ---------- Usuários ----------

/** O que o criar e o editar devolvem (e a auditoria guarda): nunca a senha. */
const COMO_VOLTA = {
  id: users.id, name: users.name, email: users.email, active: users.active, roleId: users.roleId, whatsapp: users.whatsapp, whatsappAvisos: users.whatsappAvisos,
  recebeNovidades: users.receivesReleaseNotes,
};

export async function listUsers(db: Db) {
  return db.select({
    id: users.id, name: users.name, email: users.email, active: users.active, roleId: users.roleId, roleName: roles.name, lastLoginAt: users.lastLoginAt, createdAt: users.createdAt,
    whatsapp: users.whatsapp, whatsappAvisos: users.whatsappAvisos,
    // recebe as Novidades (2.4.12): desligado, a janela das notas de atualização não abre no login dele
    recebeNovidades: users.receivesReleaseNotes,
  })
    .from(users).innerJoin(roles, eq(roles.id, users.roleId)).orderBy(asc(users.name));
}

export async function createUser(db: Db, data: UsuarioCriar) {
  const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.email, data.email));
  if (dup) throw new BadRequest('Já existe um usuário com este e-mail');
  const [role] = await db.select().from(roles).where(eq(roles.id, data.roleId));
  if (!role) throw new NotFound('Papel');
  const [row] = await db.insert(users).values({
    id: newId(), name: data.name, email: data.email, passwordHash: await argon2.hash(data.password), roleId: data.roleId, active: data.active,
    whatsapp: data.whatsapp ?? null, whatsappAvisos: data.whatsappAvisos ?? true, receivesReleaseNotes: data.recebeNovidades ?? true,
  }).returning(COMO_VOLTA);
  return row!;
}

export async function updateUser(db: Db, id: string, data: Partial<UsuarioCriar>, actorId: string) {
  const [before] = await db.select().from(users).where(eq(users.id, id));
  if (!before) throw new NotFound('Usuário');
  if (data.email && data.email !== before.email) {
    const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.email, data.email));
    if (dup) throw new BadRequest('Já existe um usuário com este e-mail');
  }
  // proteção: não deixar o sistema sem administrador ativo
  if ((data.active === false || (data.roleId && data.roleId !== before.roleId)) ) {
    const [adminRole] = await db.select().from(roles).where(eq(roles.key, 'administrador'));
    if (adminRole && before.roleId === adminRole.id) {
      const [others] = await db.select({ n: sql<number>`count(*)` }).from(users).where(and(eq(users.roleId, adminRole.id), eq(users.active, true), ne(users.id, id)));
      if (Number(others?.n ?? 0) === 0) throw new BadRequest('Este é o único administrador ativo. Crie outro antes de rebaixar ou desativar.');
    }
  }
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (data.name) set.name = data.name;
  if (data.email) set.email = data.email;
  if (data.roleId) set.roleId = data.roleId;
  if (data.active !== undefined) set.active = data.active;
  if (data.password) set.passwordHash = await argon2.hash(data.password);
  // o WhatsApp: ausente não mexe; vazio tira o número
  if (data.whatsapp !== undefined) set.whatsapp = data.whatsapp;
  if (data.whatsappAvisos !== undefined) set.whatsappAvisos = data.whatsappAvisos;
  if (data.recebeNovidades !== undefined) set.receivesReleaseNotes = data.recebeNovidades;
  const [after] = await db.update(users).set(set).where(eq(users.id, id)).returning(COMO_VOLTA);
  // a equipe entra no portal do cliente com este mesmo login (decisão 0044): senha nova ou usuário
  // desativado derruba as sessões abertas lá — quem sabia a senha antiga não continua dentro
  if (data.password || data.active === false) await derrubarSessoesDaEquipe(db, id);
  void actorId;
  return {
    before: {
      id: before.id, name: before.name, email: before.email, active: before.active, roleId: before.roleId, whatsapp: before.whatsapp, whatsappAvisos: before.whatsappAvisos,
      recebeNovidades: before.receivesReleaseNotes,
    },
    after: after!,
  };
}

// ---------- Papéis ----------

/**
 * Os papéis com quantas pessoas têm cada um: as ativas (`userCount`) e as desativadas (que ainda seguram o papel: o Apagar
 * recusa). 2.4.12: a contagem era uma subconsulta dentro do select, e o Drizzle escreve ali o `id` sem a tabela — `u.role_id =
 * "id"` comparava o papel do usuário com o id do próprio usuário, e dava sempre 0 ("Aqui ta aparecendo 0 usuários sendo que tem
 * usuários com essas funções"). Agora é uma consulta agrupada à parte.
 */
export async function listRoles(db: Db) {
  const [rows, porPapel] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.isSystem), asc(roles.name)),
    db.select({ roleId: users.roleId, ativos: sql<number>`count(*) filter (where ${users.active})::int`, desativados: sql<number>`count(*) filter (where not ${users.active})::int` })
      .from(users).groupBy(users.roleId),
  ]);
  const conta = new Map(porPapel.map((p) => [p.roleId, p]));
  return rows.map((r) => ({ ...r, userCount: Number(conta.get(r.id)?.ativos ?? 0), inactiveCount: Number(conta.get(r.id)?.desativados ?? 0) }));
}

export function permissionCatalog() {
  return ALL_PERMISSIONS.map((key) => ({ key, label: PERMISSIONS[key] }));
}

function validatePermissions(list: string[]) {
  const bad = list.filter((p) => !(ALL_PERMISSIONS as string[]).includes(p));
  if (bad.length) throw new BadRequest(`Permissões desconhecidas: ${bad.join(', ')}`);
}

export async function createRole(db: Db, data: { name: string; description?: string | null; permissions: string[] }) {
  validatePermissions(data.permissions);
  const [row] = await db.insert(roles).values({ id: newId(), name: data.name, description: data.description ?? null, permissions: data.permissions, isSystem: false }).returning();
  return row!;
}

export async function updateRole(db: Db, id: string, data: { name?: string; description?: string | null; permissions?: string[] }) {
  const [before] = await db.select().from(roles).where(eq(roles.id, id));
  if (!before) throw new NotFound('Papel');
  if (data.permissions) validatePermissions(data.permissions);
  if (before.key === 'administrador' && data.permissions && data.permissions.length !== ALL_PERMISSIONS.length) throw new BadRequest('O papel Administrador sempre tem todas as permissões');
  const set: Record<string, unknown> = {};
  if (data.name && !before.isSystem) set.name = data.name;
  if (data.description !== undefined) set.description = data.description;
  if (data.permissions) set.permissions = data.permissions;
  const [after] = await db.update(roles).set(set).where(eq(roles.id, id)).returning();
  return { before, after: after! };
}

export async function deleteRole(db: Db, id: string) {
  const [r] = await db.select().from(roles).where(eq(roles.id, id));
  if (!r) throw new NotFound('Papel');
  if (r.isSystem) throw new BadRequest('Papéis do sistema não podem ser apagados');
  const [n] = await db.select({ n: sql<number>`count(*)` }).from(users).where(eq(users.roleId, id));
  if (Number(n?.n ?? 0) > 0) throw new BadRequest('Há usuários com este papel. Mude o papel deles antes.');
  await db.delete(roles).where(eq(roles.id, id));
  return r;
}

// ---------- Catálogos ----------

const CATALOGS = { carriers, hostings: hostingProviders, categories: deviceCategories, cargos: contactRoles } as const;
export type CatalogType = keyof typeof CATALOGS;
/** O nome de cada catálogo (a tela e a auditoria). Os cargos dos contatos entraram no 2.0.2 (decisão 0053). */
export const NOME_DO_CATALOGO: Record<CatalogType, string> = {
  carriers: 'Operadoras', hostings: 'Hospedagens', categories: 'Categorias de aparelho', cargos: 'Cargos dos contatos',
};

export async function listCatalog(db: Db, type: CatalogType) {
  const t = CATALOGS[type];
  return db.select().from(t).orderBy(asc(t.name));
}
/** Nome de item de catálogo não se repete (sem diferenciar maiúsculas). */
async function nomeDeCatalogoLivre(db: Db, type: CatalogType, name: string, exceto?: string) {
  const t = CATALOGS[type];
  const [dup] = await db.select({ id: t.id }).from(t).where(sql`lower(${t.name}) = lower(${name})`).limit(1);
  if (dup && dup.id !== exceto) throw new BadRequest(`Já existe "${name}" neste catálogo`);
}
export async function createCatalogItem(db: Db, type: CatalogType, name: string) {
  const t = CATALOGS[type];
  await nomeDeCatalogoLivre(db, type, name);
  const [row] = await db.insert(t).values({ id: newId(), name }).returning();
  return row!;
}
/**
 * Renomear vale para quem já usa o item: operadora, hospedagem e categoria são ligadas por id, então o nome novo
 * aparece em todo lugar; o contato guarda o nome do cargo, então renomear um cargo muda o dos contatos que o têm
 * (`contatos`: quantos). Desativar tira o item das listas; quem já tem continua com ele.
 */
export async function updateCatalogItem(db: Db, type: CatalogType, id: string, data: { name?: string; active?: boolean }) {
  const t = CATALOGS[type];
  if (data.name) await nomeDeCatalogoLivre(db, type, data.name, id);
  return db.transaction(async (tx) => {
    const [antes] = await tx.select().from(t).where(eq(t.id, id)).limit(1);
    if (!antes) throw new NotFound('Item');
    const [row] = await tx.update(t).set(data).where(eq(t.id, id)).returning();
    let contatos = 0;
    if (type === 'cargos' && data.name && data.name !== antes.name) {
      contatos = (await tx.update(clientContacts).set({ role: data.name }).where(eq(clientContacts.role, antes.name)).returning({ id: clientContacts.id })).length;
    }
    return { row: row!, antes, contatos };
  });
}

/** Produtos com seus módulos (o catálogo inteiro, para a Administração e para a ficha do cliente). Os da lixeira ficam de fora. */
export async function listProducts(db: Db) {
  const rows = await db.select().from(products).where(isNull(products.deletedAt)).orderBy(asc(products.sortOrder), asc(products.name));
  const mods = await db.select().from(productModules).where(isNull(productModules.deletedAt)).orderBy(asc(productModules.sortOrder));
  // quantos clientes assinam hoje — a tela usa isso para avisar antes de excluir
  const assinantes = await db.select({ productId: subscriptions.productId, n: sql<number>`count(distinct ${subscriptions.clientId})` })
    .from(subscriptions).innerJoin(clients, eq(clients.id, subscriptions.clientId))
    .where(and(isNull(subscriptions.deactivatedAt), isNull(clients.deletedAt))).groupBy(subscriptions.productId);
  // e quantos usam cada módulo (ligado em assinatura ativa) — para avisar antes de mandar para a lixeira
  const usamModulo = await db.select({ moduleId: subscriptionModules.moduleId, n: sql<number>`count(distinct ${subscriptions.clientId})` })
    .from(subscriptionModules).innerJoin(subscriptions, eq(subscriptions.id, subscriptionModules.subscriptionId)).innerJoin(clients, eq(clients.id, subscriptions.clientId))
    .where(and(isNull(subscriptionModules.deactivatedAt), isNull(subscriptions.deactivatedAt), isNull(clients.deletedAt))).groupBy(subscriptionModules.moduleId);
  return rows.map(({ deletedAt: _d, ...p }) => ({
    ...p,
    protegido: PRODUTOS_PROTEGIDOS.includes(p.code),
    activeClients: Number(assinantes.find((a) => a.productId === p.id)?.n ?? 0),
    modules: mods.filter((m) => m.productId === p.id).map(({ productId: _p, deletedAt: _dm, ...m }) => ({
      ...m,
      protegido: MODULOS_PROTEGIDOS.includes(`${p.code}:${m.code}`),
      activeClients: Number(usamModulo.find((u) => u.moduleId === m.id)?.n ?? 0),
    })),
  }));
}

/**
 * Módulos que o sistema usa por dentro: o FOP2 (ramal admin, senhas e o acesso rápido) e o
 * Omniboard (login e senhas) têm tabela própria. Não vão para a lixeira; dá para desligar o "ativo".
 */
export const MODULOS_PROTEGIDOS: string[] = ['linepbx:fop2', 'linepbx:omniboard'];

/** Produtos que o próprio sistema usa por dentro (servidor e atalhos, alerta de DIDs, movimentação de aparelhos). */
export const PRODUTOS_PROTEGIDOS: string[] = ['linepbx', 'voicenet', 'equipamentos'];

export async function createProduct(db: Db, data: ProdutoCriar) {
  const [dup] = await db.select({ id: products.id, deletedAt: products.deletedAt, name: products.name }).from(products).where(eq(products.code, data.code));
  if (dup) throw new BadRequest(dup.deletedAt ? `O código "${data.code}" é do produto ${dup.name}, que está na lixeira. Restaure-o em Lixeira ou use outro código.` : `Já existe um produto com o código "${data.code}"`);
  const [max] = await db.select({ n: sql<number>`coalesce(max(${products.sortOrder}), 0)` }).from(products);
  const [row] = await db.insert(products).values({ id: newId(), code: data.code, name: data.name, color: data.color, description: data.description ?? null, hasSettings: false, sortOrder: Number(max?.n ?? 0) + 1, active: true }).returning();
  return row!;
}

/** Manda o produto para a lixeira. As assinaturas continuam no banco e voltam se ele for restaurado. */
export async function deleteProduct(db: Db, id: string) {
  const [p] = await db.select().from(products).where(and(eq(products.id, id), isNull(products.deletedAt)));
  if (!p) throw new NotFound('Produto');
  if (PRODUTOS_PROTEGIDOS.includes(p.code)) throw new BadRequest(`O ${p.name} não pode ser excluído: o sistema depende dele. Se não quiser vê-lo, desligue o "ativo".`);
  const [n] = await db.select({ n: sql<number>`count(distinct ${subscriptions.clientId})` }).from(subscriptions).where(and(eq(subscriptions.productId, id), isNull(subscriptions.deactivatedAt)));
  const [row] = await db.update(products).set({ deletedAt: new Date() }).where(eq(products.id, id)).returning();
  return { ...row!, activeClients: Number(n?.n ?? 0) };
}

export async function restoreProduct(db: Db, id: string) {
  const [row] = await db.update(products).set({ deletedAt: null }).where(eq(products.id, id)).returning();
  if (!row) throw new NotFound('Produto');
  return row;
}

/** Cria ou atualiza um módulo dentro de um produto (o código identifica o módulo dentro do produto). */
export async function upsertModule(db: Db, productId: string, data: ModuloCatalogo) {
  const [product] = await db.select().from(products).where(eq(products.id, productId));
  if (!product) throw new NotFound('Produto');
  const [cur] = await db.select().from(productModules).where(and(eq(productModules.productId, productId), eq(productModules.code, data.code)));
  if (cur?.deletedAt) throw new BadRequest(`O código "${data.code}" é do módulo ${cur.name}, que está na lixeira. Restaure-o em Lixeira ou use outro código.`);
  if (cur) {
    const [row] = await db.update(productModules).set({ name: data.name, description: data.description ?? cur.description, hasSettings: data.hasSettings ?? cur.hasSettings, active: data.active ?? cur.active, sortOrder: data.sortOrder ?? cur.sortOrder }).where(eq(productModules.id, cur.id)).returning();
    return { ...row!, productName: product.name, created: false };
  }
  const [row] = await db.insert(productModules).values({ id: newId(), productId, code: data.code, name: data.name, description: data.description ?? null, hasSettings: data.hasSettings ?? false, active: data.active ?? true, sortOrder: data.sortOrder ?? 99 }).returning();
  return { ...row!, productName: product.name, created: true };
}
/**
 * Manda o módulo para a lixeira (1.5, pedido do Luan). Some das telas e da ficha dos clientes; quem
 * tinha o módulo ligado continua com a ligação guardada, e ela volta se o módulo for restaurado.
 */
export async function deleteModule(db: Db, productId: string, moduleId: string) {
  const [m] = await db.select({ id: productModules.id, name: productModules.name, code: productModules.code, productCode: products.code, productName: products.name })
    .from(productModules).innerJoin(products, eq(products.id, productModules.productId))
    .where(and(eq(productModules.id, moduleId), eq(productModules.productId, productId), isNull(productModules.deletedAt)));
  if (!m) throw new NotFound('Módulo');
  if (MODULOS_PROTEGIDOS.includes(`${m.productCode}:${m.code}`)) throw new BadRequest(`O ${m.name} não pode ir para a lixeira: o sistema guarda campos dele na ficha do cliente. Se não quiser vê-lo, desligue o "ativo".`);
  const [n] = await db.select({ n: sql<number>`count(distinct ${subscriptions.clientId})` }).from(subscriptionModules)
    .innerJoin(subscriptions, eq(subscriptions.id, subscriptionModules.subscriptionId))
    .where(and(eq(subscriptionModules.moduleId, moduleId), isNull(subscriptionModules.deactivatedAt), isNull(subscriptions.deactivatedAt)));
  await db.update(productModules).set({ deletedAt: new Date() }).where(eq(productModules.id, moduleId));
  return { ...m, activeClients: Number(n?.n ?? 0) };
}

export async function restoreModule(db: Db, id: string) {
  const [row] = await db.update(productModules).set({ deletedAt: null }).where(eq(productModules.id, id)).returning();
  if (!row) throw new NotFound('Módulo');
  return row;
}

export async function updateProduct(db: Db, id: string, data: { name?: string; color?: string; description?: string | null; active?: boolean; sortOrder?: number }) {
  const [row] = await db.update(products).set(data).where(eq(products.id, id)).returning();
  if (!row) throw new NotFound('Produto');
  return row;
}

/** Tira o projeto da lixeira. */
export async function restoreProject(db: Db, id: string) {
  const [row] = await db.update(projects).set({ deletedAt: null, updatedAt: new Date() }).where(eq(projects.id, id)).returning();
  if (!row) throw new NotFound('Projeto');
  return row;
}

/**
 * Tira o chamado do Gestor da lixeira (2.0). O histórico do chamado registra quem restaurou, como
 * quando a restauração é feita pela própria ficha.
 */
export async function restoreTicket(db: Db, id: string, quem: { id: string }) {
  const [antes] = await db.select({ deletedAt: tickets.deletedAt }).from(tickets).where(eq(tickets.id, id));
  if (!antes) throw new NotFound('Chamado');
  const [row] = await db.update(tickets).set({ deletedAt: null, updatedAt: new Date() }).where(eq(tickets.id, id)).returning();
  if (antes.deletedAt) await db.insert(ticketEvents).values({ id: newId(), ticketId: id, kind: 'lixeira', userId: quem.id, data: { acao: 'restaurou' } });
  return row!;
}

// ---------- Lixeira ----------

export async function listTrash(db: Db) {
  const [c, ci, d, dm, dv, pr, rn, pj, pm, ka, pa, tk, ev, sm, pt, pp] = await Promise.all([
    db.select({ id: clients.id, label: clients.tradeName, deletedAt: clients.deletedAt }).from(clients).where(isNotNull(clients.deletedAt)),
    db.select({ id: circuits.id, label: circuits.name, deletedAt: circuits.deletedAt }).from(circuits).where(isNotNull(circuits.deletedAt)),
    db.select({ id: dids.id, label: dids.number, deletedAt: dids.deletedAt }).from(dids).where(isNotNull(dids.deletedAt)),
    db.select({ id: deviceModels.id, label: deviceModels.name, deletedAt: deviceModels.deletedAt }).from(deviceModels).where(isNotNull(deviceModels.deletedAt)),
    db.select({ id: devices.id, mac: devices.mac, serial: devices.serialNumber, modelo: deviceModels.name, deletedAt: devices.deletedAt }).from(devices).innerJoin(deviceModels, eq(deviceModels.id, devices.modelId)).where(isNotNull(devices.deletedAt)),
    db.select({ id: products.id, label: products.name, deletedAt: products.deletedAt }).from(products).where(isNotNull(products.deletedAt)),
    db.select({ id: releaseNotes.id, label: releaseNotes.title, deletedAt: releaseNotes.deletedAt }).from(releaseNotes).where(isNotNull(releaseNotes.deletedAt)),
    db.select({ id: projects.id, label: projects.name, deletedAt: projects.deletedAt }).from(projects).where(isNotNull(projects.deletedAt)),
    db.select({ id: productModules.id, modulo: productModules.name, produto: products.name, deletedAt: productModules.deletedAt }).from(productModules).innerJoin(products, eq(products.id, productModules.productId)).where(isNotNull(productModules.deletedAt)),
    db.select({ id: knowledgeArticles.id, numero: knowledgeArticles.number, titulo: knowledgeArticles.title, deletedAt: knowledgeArticles.deletedAt }).from(knowledgeArticles).where(isNotNull(knowledgeArticles.deletedAt)),
    db.select({ id: portalArticles.id, numero: portalArticles.number, titulo: portalArticles.title, tipo: portalArticles.kind, deletedAt: portalArticles.deletedAt }).from(portalArticles).where(isNotNull(portalArticles.deletedAt)),
    db.select({ id: tickets.id, codigo: tickets.code, titulo: tickets.title, deletedAt: tickets.deletedAt }).from(tickets).where(isNotNull(tickets.deletedAt)),
    db.select({ id: calendarEvents.id, titulo: calendarEvents.title, inicio: calendarEvents.startsOn, fim: calendarEvents.endsOn, serieId: calendarEvents.seriesId, deletedAt: calendarEvents.deletedAt }).from(calendarEvents)
      // a data que saiu porque a regra da repetição mudou (2.4.6) não foi excluída por alguém: não entra na lixeira
      .where(and(isNotNull(calendarEvents.deletedAt), eq(calendarEvents.droppedBySeries, false))),
    // as simulações do Comercial (2.0.2)
    db.select({ id: salesSimulations.id, label: salesSimulations.name, deletedAt: salesSimulations.deletedAt }).from(salesSimulations).where(isNotNull(salesSimulations.deletedAt)),
    // os tópicos dos tutoriais do portal (2.6)
    topicosNaLixeira(db),
    // as propostas do Comercial (2.6)
    propostasNaLixeira(db),
  ]);
  return [
    ...c.map((x) => ({ type: 'client', ...x })), ...ci.map((x) => ({ type: 'circuit', ...x })), ...d.map((x) => ({ type: 'did', ...x })),
    ...dm.map((x) => ({ type: 'deviceModel', ...x })),
    ...dv.map((x) => ({ type: 'device', id: x.id, label: `${x.modelo} · ${x.mac ? macFormatado(x.mac) : x.serial ? `N/S ${x.serial}` : 'sem identificação'}`, deletedAt: x.deletedAt })),
    ...pr.map((x) => ({ type: 'product', ...x })),
    ...rn.map((x) => ({ type: 'releaseNote', ...x })),
    ...pj.map((x) => ({ type: 'project', ...x })),
    ...pm.map((x) => ({ type: 'productModule', id: x.id, label: `${x.produto} › ${x.modulo}`, deletedAt: x.deletedAt })),
    ...ka.map((x) => ({ type: 'knowledgeArticle', id: x.id, label: `BC-${x.numero} · ${x.titulo}`, deletedAt: x.deletedAt })),
    ...pa.map((x) => ({ type: 'portalArticle', id: x.id, label: `${x.tipo === 'noticia' ? 'Notícia' : 'Tutorial'} ${x.numero} · ${x.titulo}`, deletedAt: x.deletedAt })),
    ...tk.map((x) => ({ type: 'ticket', id: x.id, label: `${x.codigo} · ${x.titulo}`, deletedAt: x.deletedAt })),
    // as datas de uma repetição que foram juntas para a lixeira são uma linha só (2.4.6)
    ...lixeiraDoCalendario(ev.map((x) => ({ ...x, deletedAt: x.deletedAt! }))).map((x) => ({ type: 'calendarEvent', ...x })),
    ...sm.map((x) => ({ type: 'salesSimulation', id: x.id, label: `Simulação · ${x.label}`, deletedAt: x.deletedAt })),
    ...pt.map((x) => ({ type: 'portalTopic', ...x })),
    ...pp.map((x) => ({ type: 'proposal', ...x })),
  ].sort((a, b) => (b.deletedAt?.getTime() ?? 0) - (a.deletedAt?.getTime() ?? 0));
}
