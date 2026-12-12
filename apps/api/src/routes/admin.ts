/** Administração: usuários, papéis, catálogos, produtos, auditoria, lixeira. */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AuditoriaListarSchema, CatalogoItemSchema, ModuloCatalogoSchema, PapelGravarSchema, ProdutoCriarSchema, textoDoPeriodo, UsuarioAtualizarSchema, UsuarioCriarSchema } from '@gestor/shared';
import * as svc from '../services/admin.js';
import * as baseSvc from '../services/base.js';
import * as calendarioSvc from '../services/calendario.js';
import * as simuladorSvc from '../services/simulador.js';
import * as portalSvc from '../services/portal.js';
import { restaurarTopico } from '../services/portalTopicos.js';
import * as propostasSvc from '../services/propostas.js';
import * as audit from '../services/audit.js';
import * as clientsSvc from '../services/clients.js';
import * as circuitsSvc from '../services/circuits.js';
import * as didsSvc from '../services/dids.js';
import * as movCircuitos from '../services/movimentacoesCircuitos.js';
import * as inv from '../services/inventory.js';
import * as novidades from '../services/releaseNotes.js';
import { BadRequest, Forbidden } from '../plugins/errors.js';

const Id = z.object({ id: z.string() });
const CatalogType = z.enum(['carriers', 'hostings', 'categories', 'cargos']);

const routes: FastifyPluginAsyncZod = async (app) => {
  // ---- usuários ----
  app.get('/users', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Listar usuários' } }, async () => svc.listUsers(app.db));
  app.post('/users', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Criar usuário', body: UsuarioCriarSchema } },
    async (req, reply) => { const row = await svc.createUser(app.db, req.body); await app.audit(req, { action: 'create', entityType: 'user', entityId: row.id, summary: `Criou o usuário ${row.name} (${row.email})` }); return reply.status(201).send(row); });
  app.patch('/users/:id', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Editar usuário (nome, e-mail, papel, ativo, senha, WhatsApp dos avisos)', params: Id, body: UsuarioAtualizarSchema } },
    async (req) => { const { before, after } = await svc.updateUser(app.db, req.params.id, req.body, req.user!.id); await app.audit(req, { action: 'update', entityType: 'user', entityId: after.id, summary: `Editou o usuário ${after.name}${req.body.password ? ' (senha redefinida)' : ''}`, before, after }); return after; });

  // ---- papéis ----
  app.get('/roles', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Listar papéis' } }, async () => svc.listRoles(app.db));
  app.get('/permissions', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Catálogo de permissões com descrição' } }, async () => svc.permissionCatalog());
  app.post('/roles', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Criar papel', body: PapelGravarSchema } },
    async (req, reply) => { const row = await svc.createRole(app.db, req.body); await app.audit(req, { action: 'create', entityType: 'role', entityId: row.id, summary: `Criou o papel ${row.name}`, after: row }); return reply.status(201).send(row); });
  app.patch('/roles/:id', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Editar papel (permissões)', params: Id, body: PapelGravarSchema.partial() } },
    async (req) => { const { before, after } = await svc.updateRole(app.db, req.params.id, req.body); await app.audit(req, { action: 'update', entityType: 'role', entityId: after.id, summary: `Editou o papel ${after.name}`, before, after }); return after; });
  app.delete('/roles/:id', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Apagar papel (só os criados pela tela, sem usuários)', params: Id } },
    async (req) => { const row = await svc.deleteRole(app.db, req.params.id); await app.audit(req, { action: 'delete', entityType: 'role', entityId: row.id, summary: `Apagou o papel ${row.name}` }); return { ok: true }; });

  // ---- catálogos ----
  app.get('/catalogs/:type', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Administração'], summary: 'Itens de um catálogo (operadoras, hospedagens, categorias, cargos dos contatos)', params: z.object({ type: CatalogType }) } }, async (req) => svc.listCatalog(app.db, req.params.type));
  app.post('/catalogs/:type', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Adicionar item ao catálogo', params: z.object({ type: CatalogType }), body: CatalogoItemSchema } },
    async (req, reply) => { const row = await svc.createCatalogItem(app.db, req.params.type, req.body.name); await app.audit(req, { action: 'create', entityType: `catalog:${req.params.type}`, entityId: row.id, summary: `Adicionou "${row.name}" ao catálogo ${svc.NOME_DO_CATALOGO[req.params.type]}` }); return reply.status(201).send(row); });
  app.patch('/catalogs/:type/:id', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Renomear/ativar/desativar item', params: z.object({ type: CatalogType, id: z.string() }), body: CatalogoItemSchema.partial() } },
    async (req) => {
      const { row, antes, contatos } = await svc.updateCatalogItem(app.db, req.params.type, req.params.id, req.body);
      // "Cargos dos contatos: renomeou "Gerente" para "Gerência" (3 contatos passaram para o nome novo)"
      const partes = [
        antes.name !== row.name ? `renomeou "${antes.name}" para "${row.name}"${contatos ? ` (${contatos} ${contatos === 1 ? 'contato passou' : 'contatos passaram'} para o nome novo)` : ''}` : '',
        antes.active !== row.active ? `${row.active ? 'reativou' : 'desativou'} "${row.name}"` : '',
      ].filter(Boolean);
      await app.audit(req, { action: 'update', entityType: `catalog:${req.params.type}`, entityId: row.id, summary: `${svc.NOME_DO_CATALOGO[req.params.type]}: ${partes.join('; ') || `alterou "${row.name}"`}` });
      return row;
    });
  app.get('/products', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Administração'], summary: 'Produtos do portfólio' } }, async () => svc.listProducts(app.db));
  app.patch('/products/:id', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Editar produto (nome, cor, descrição, ativo, ordem)', params: Id, body: z.object({ name: z.string().min(1).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), description: z.string().nullable().optional(), active: z.boolean().optional(), sortOrder: z.number().int().optional() }) } },
    async (req) => { const row = await svc.updateProduct(app.db, req.params.id, req.body); await app.audit(req, { action: 'update', entityType: 'product', entityId: row.id, summary: `Editou o produto ${row.name}` }); return row; });

  app.post('/products', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Criar produto no portfólio', body: ProdutoCriarSchema } },
    async (req, reply) => { const row = await svc.createProduct(app.db, req.body); await app.audit(req, { action: 'create', entityType: 'product', entityId: row.id, summary: `Criou o produto ${row.name}`, after: row }); return reply.status(201).send(row); });
  app.delete('/products/:id', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Mandar produto para a lixeira (as assinaturas ficam guardadas)', params: Id } },
    async (req) => { const row = await svc.deleteProduct(app.db, req.params.id); await app.audit(req, { action: 'delete', entityType: 'product', entityId: row.id, summary: `Mandou o produto ${row.name} para a lixeira (${row.activeClients} cliente(s) assinavam)` }); return { ok: true }; });

  app.put('/products/:id/modules', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Criar/editar um módulo de um produto', params: Id, body: ModuloCatalogoSchema } },
    async (req) => { const row = await svc.upsertModule(app.db, req.params.id, req.body); await app.audit(req, { action: row.created ? 'create' : 'update', entityType: 'product_module', entityId: row.id, summary: `${row.created ? 'Criou' : 'Editou'} o módulo ${row.name} em ${row.productName}` }); return row; });
  app.delete('/products/:id/modules/:moduleId', { preHandler: app.requirePermission('admin.manage'), schema: { tags: ['Administração'], summary: 'Mandar um módulo para a lixeira (as ligações dos clientes ficam guardadas)', params: z.object({ id: z.string(), moduleId: z.string() }) } },
    async (req) => { const m = await svc.deleteModule(app.db, req.params.id, req.params.moduleId); await app.audit(req, { action: 'delete', entityType: 'product_module', entityId: m.id, summary: `Mandou o módulo ${m.name} (${m.productName}) para a lixeira (${m.activeClients} cliente(s) usavam)` }); return { ok: true }; });

  // ---- auditoria ----
  app.get('/audit', { preHandler: app.requirePermission('audit.read'), schema: { tags: ['Administração'], summary: 'Auditoria: quem fez o quê', querystring: AuditoriaListarSchema } }, async (req) => audit.list(app.db, req.query));

  // ---- lixeira ----
  app.get('/trash', { preHandler: app.requirePermission('records.delete'), schema: { tags: ['Administração'], summary: 'O que está na lixeira' } }, async () => svc.listTrash(app.db));
  app.post('/trash/:type/:id/restore', { preHandler: app.requirePermission('records.delete'), schema: { tags: ['Administração'], summary: 'Restaurar um item da lixeira', params: z.object({ type: z.enum(['client', 'circuit', 'did', 'deviceModel', 'device', 'product', 'productModule', 'releaseNote', 'project', 'knowledgeArticle', 'portalArticle', 'portalTopic', 'ticket', 'calendarEvent', 'salesSimulation', 'proposal']), id: z.string() }) } },
    async (req) => {
      const { type, id } = req.params;
      // o chamado do Gestor (2.0) é da lixeira de quem cuida dos chamados
      if (type === 'ticket' && !req.user!.permissions.includes('tickets.manage')) throw new Forbidden('Esta ação exige a permissão "tickets.manage"');
      let label = id;
      if (type === 'client') label = (await clientsSvc.restore(app.db, id)).tradeName;
      else if (type === 'circuit') { const c = await circuitsSvc.restore(app.db, id); await movCircuitos.aoMexerNaLixeiraDoCircuito(app.db, req.user!.id, c, 'circuito_restaurado'); label = c.name; }
      else if (type === 'did') { const d = await didsSvc.restore(app.db, id); await movCircuitos.aoMexerNaLixeiraDosDids(app.db, req.user!.id, [d], 'did_restaurado'); label = d.number; }
      else if (type === 'device') label = inv.nomeAparelho(await inv.restoreDevice(app.db, id), id);
      else if (type === 'deviceModel') label = (await inv.restoreModel(app.db, id)).name;
      else if (type === 'product') label = (await svc.restoreProduct(app.db, id)).name;
      else if (type === 'productModule') label = `o módulo ${(await svc.restoreModule(app.db, id)).name}`;
      else if (type === 'releaseNote') label = (await novidades.restore(app.db, id)).title;
      else if (type === 'project') label = (await svc.restoreProject(app.db, id)).name;
      else if (type === 'knowledgeArticle') { const a = await baseSvc.restaurar(app.db, id); label = `o artigo BC-${a.number} "${a.title}"`; }
      else if (type === 'portalArticle') { const t = await portalSvc.restaurarTutorial(app.db, id); label = `o tutorial ${t.number} "${t.title}" do portal`; }
      else if (type === 'portalTopic') { const t = await restaurarTopico(app.db, id); label = `o tópico “${t.name}” dos tutoriais do portal`; }
      else if (type === 'ticket') { const t = await svc.restoreTicket(app.db, id, req.user!); label = `o chamado ${t.code} "${t.title}"`; }
      else if (type === 'calendarEvent') { const e = await calendarioSvc.restaurar(app.db, id); label = `o evento do calendário "${e.title}" (${textoDoPeriodo({ inicio: e.startsOn, fim: e.endsOn })}${e.juntos > 1 ? ` e as outras ${e.juntos - 1} datas da repetição` : ''})`; }
      else if (type === 'salesSimulation') { const s = await simuladorSvc.restaurar(app.db, id); label = `a simulação "${s.name}" do Comercial`; }
      else if (type === 'proposal') { const p = await propostasSvc.restaurar(app.db, id); label = `a proposta ${p.number} do Comercial`; }
      else throw new BadRequest('Tipo desconhecido');
      // o evento do calendário e a simulação ficam na auditoria com o mesmo nome das outras ações deles (calendar_event, sales_simulation)
      await app.audit(req, { action: 'restore', entityType: type === 'calendarEvent' ? 'calendar_event' : type === 'salesSimulation' ? 'sales_simulation' : type, entityId: id, summary: `Restaurou ${label} da lixeira` });
      return { ok: true };
    });
};

export default routes;
