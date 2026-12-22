/** Clientes e assinaturas de produto. */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  AssinaturaGravarSchema, ClienteAtualizarSchema, ClienteCriarSchema, ClienteListarSchema, ContatoGravarSchema, LoginModeloGravarSchema, LogoGravarSchema,
  ModuloGravarSchema, RedePadraoSchema, SEM_LIMITE, UnidadeGravarSchema, Booleano, type ContatoDoCliente,
} from '@gestor/shared';
import * as clientsSvc from '../services/clients.js';
import * as didsSvc from '../services/dids.js';
import * as inv from '../services/inventory.js';
import * as audit from '../services/audit.js';
import * as projetos from '../services/projects.js';

const Id = z.object({ id: z.string() });

/** A frase da auditoria de um contato que mudou ("Desativou o contato Maria de Clínica Aurora"; "Alterou …: WhatsApp, Cargo"). */
function resumoDoContato(antes: ContatoDoCliente, depois: ContatoDoCliente, cliente: string): string {
  if (antes.ativo !== depois.ativo) return `${depois.ativo ? 'Reativou' : 'Desativou'} o contato ${depois.nome} de ${cliente}`;
  const mudou = [
    antes.nome !== depois.nome ? 'Nome' : '', antes.whatsapp !== depois.whatsapp ? 'WhatsApp' : '',
    antes.email !== depois.email ? 'E-mail' : '', antes.cargo !== depois.cargo ? 'Cargo' : '',
  ].filter(Boolean);
  return mudou.length ? `Alterou o contato ${depois.nome} de ${cliente}: ${mudou.join(', ')}` : `Salvou o contato ${depois.nome} de ${cliente} sem mudanças`;
}

const routes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'Listar clientes (busca, filtro por produtos AND/OR, arquivados)', querystring: ClienteListarSchema.extend({ includeInternal: Booleano.default(false) }) } },
    async (req) => clientsSvc.list(app.db, req.query));

  app.get('/options', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'Lista curta (id + nome) para seletores; withDevices=true traz só quem está com aparelho nosso; withProducts=true acrescenta os produtos e módulos ligados de cada um', querystring: z.object({ includeInternal: Booleano.default(false), productCode: z.string().optional(), withDevices: Booleano.default(false), withProducts: Booleano.default(false) }) } },
    async (req) => clientsSvc.options(app.db, req.query));

  app.get('/:id', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'Ficha completa do cliente', params: Id } },
    async (req) => clientsSvc.get(app.db, req.params.id));

  app.post('/', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Criar cliente', body: ClienteCriarSchema } },
    async (req, reply) => {
      const row = await clientsSvc.create(app.db, req.body);
      await app.audit(req, { action: 'create', entityType: 'client', entityId: row.id, summary: `Criou o cliente ${row.tradeName}`, after: row });
      return reply.status(201).send(row);
    });

  app.patch('/:id', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Editar cliente (inclui arquivar/desarquivar)', params: Id, body: ClienteAtualizarSchema } },
    async (req) => {
      const { before, after } = await clientsSvc.update(app.db, req.params.id, req.body);
      const what = req.body.archived === true ? 'arquivou' : req.body.archived === false ? 'desarquivou' : 'editou';
      await app.audit(req, { action: 'update', entityType: 'client', entityId: after.id, summary: `${req.user!.name} ${what} o cliente ${after.tradeName}`, before, after });
      return after;
    });

  app.delete('/:id', { preHandler: app.requirePermission('records.delete'), schema: { tags: ['Clientes'], summary: 'Mandar para a lixeira', params: Id } },
    async (req) => {
      const row = await clientsSvc.softDelete(app.db, req.params.id);
      await app.audit(req, { action: 'delete', entityType: 'client', entityId: row.id, summary: `Mandou o cliente ${row.tradeName} para a lixeira` });
      return { ok: true };
    });

  app.post('/:id/restore', { preHandler: app.requirePermission('records.delete'), schema: { tags: ['Clientes'], summary: 'Restaurar da lixeira', params: Id } },
    async (req) => {
      const row = await clientsSvc.restore(app.db, req.params.id);
      await app.audit(req, { action: 'restore', entityType: 'client', entityId: row.id, summary: `Restaurou o cliente ${row.tradeName}` });
      return row;
    });

  app.put('/:id/subscriptions', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Marcar/atualizar um produto do cliente (com a configuração própria dele)', params: Id, body: AssinaturaGravarSchema } },
    async (req) => {
      // dados de servidor exigem permissão extra
      const st = (req.body.settings ?? {}) as Record<string, unknown>;
      const touchesServer = ['serverIp', 'domain', 'sshUser', 'sshPort', 'sshPassword', 'hostingId'].some((k) => k in st);
      if (touchesServer && !req.user!.permissions.includes('servers.write')) {
        return app.requirePermission('servers.write')(req, undefined as any);
      }
      const r = await clientsSvc.upsertSubscription(app.db, app.vault, req.params.id, req.body, req.user!.id);
      await app.audit(req, { action: r.created ? 'subscribe' : 'update', entityType: 'subscription', entityId: r.subscriptionId, summary: `${r.created ? 'Marcou' : 'Atualizou'} o produto ${req.body.productCode} no cliente ${req.params.id}`, after: { ...req.body, settings: st } });
      return clientsSvc.get(app.db, req.params.id);
    });

  app.delete('/:id/subscriptions/:productCode', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Encerrar um produto do cliente (mantém histórico)', params: Id.extend({ productCode: z.string() }) } },
    async (req) => {
      const row = await clientsSvc.deactivateSubscription(app.db, req.params.id, req.params.productCode);
      await app.audit(req, { action: 'unsubscribe', entityType: 'subscription', entityId: row.id, summary: `Encerrou o produto ${req.params.productCode} no cliente ${req.params.id}` });
      return clientsSvc.get(app.db, req.params.id);
    });

  app.put('/:id/modules', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Ligar/ajustar um módulo de um produto do cliente (ex.: FOP2 dentro do LinePBX)', params: Id, body: ModuloGravarSchema } },
    async (req) => {
      const r = await clientsSvc.upsertModule(app.db, app.vault, req.params.id, req.body, req.user!.id);
      await app.audit(req, { action: r.created ? 'subscribe' : 'update', entityType: 'subscription_module', entityId: r.subscriptionModuleId, summary: `${r.created ? 'Ligou' : 'Ajustou'} o módulo ${r.moduleName} (${r.productName}) no cliente ${req.params.id}`, after: { ...req.body, settings: req.body.settings ?? {} } });
      return clientsSvc.get(app.db, req.params.id);
    });

  app.delete('/:id/modules/:productCode/:moduleCode', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Desligar um módulo (mantém histórico)', params: Id.extend({ productCode: z.string(), moduleCode: z.string() }) } },
    async (req) => {
      const row = await clientsSvc.deactivateModule(app.db, req.params.id, req.params.productCode, req.params.moduleCode);
      await app.audit(req, { action: 'unsubscribe', entityType: 'subscription_module', entityId: row.id, summary: `Desligou o módulo ${row.moduleName} (${row.productName}) no cliente ${req.params.id}` });
      return clientsSvc.get(app.db, req.params.id);
    });

  // ---- logo (aparece no cartão do cliente) ----
  app.get('/:id/logo', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'A imagem da logo do cliente', params: Id } },
    async (req, reply) => {
      const { mimeType, buffer, updatedAt } = await clientsSvc.readLogo(app.db, req.params.id);
      return reply.header('Content-Type', mimeType).header('Cache-Control', 'private, max-age=86400').header('Last-Modified', updatedAt.toUTCString()).send(buffer);
    });

  app.put('/:id/logo', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Enviar/trocar a logo (imagem embutida em base64, até 512 KB)', params: Id, body: LogoGravarSchema } },
    async (req) => {
      const r = await clientsSvc.saveLogo(app.db, req.params.id, req.body.dataUrl);
      await app.audit(req, { action: 'update', entityType: 'client', entityId: req.params.id, summary: `Trocou a logo de ${r.clientName}` });
      return clientsSvc.get(app.db, req.params.id);
    });

  app.delete('/:id/logo', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Remover a logo', params: Id } },
    async (req) => {
      const r = await clientsSvc.removeLogo(app.db, req.params.id);
      await app.audit(req, { action: 'update', entityType: 'client', entityId: req.params.id, summary: `Removeu a logo de ${r.clientName}` });
      return clientsSvc.get(app.db, req.params.id);
    });

  // a ficha mostra TODOS os números do cliente (a tela pagina, mas sempre deixa ver tudo)
  app.get('/:id/dids', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'DIDs do cliente (todos)', params: Id, querystring: z.object({ page: z.coerce.number().default(1), pageSize: z.coerce.number().max(SEM_LIMITE).default(SEM_LIMITE), includeCancelled: Booleano.default(false) }) } },
    // na ficha do cliente a pergunta é "o que este cliente tem": o tronco dele com outra operadora entra
    // o número de um link cancelado (2.4.6) só com `includeCancelled`: a ficha esconde e mostra quando a pessoa pede
    async (req) => didsSvc.list(app.db, { ...req.query, clientId: req.params.id, includeThirdParty: true, sort: 'number', dir: 'asc' }));

  app.get('/:id/devices', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'Aparelhos com o cliente (todos)', params: Id } },
    async (req) => ({ devices: await inv.listDevices(app.db, { clientId: req.params.id, page: 1, pageSize: SEM_LIMITE }) }));

  // ---- unidades (matriz, filiais, lojas) ----
  app.get('/:id/projetos', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'Projetos de que este cliente participa', params: Id } },
    async (req) => projetos.doCliente(app.db, req.params.id));

  app.get('/:id/units', { preHandler: app.requirePermission('records.read'), schema: { tags: ['Clientes'], summary: 'Unidades do cliente (sempre tem uma padrão)', params: Id } },
    async (req) => clientsSvc.listUnits(app.db, req.params.id));

  app.post('/:id/units', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Cadastrar unidade', params: Id, body: UnidadeGravarSchema } },
    async (req, reply) => {
      const row = await clientsSvc.createUnit(app.db, req.params.id, req.body);
      await app.audit(req, { action: 'create', entityType: 'client', entityId: req.params.id, summary: `Cadastrou a unidade "${row.name}" em ${row.clientName}`, after: row });
      return reply.status(201).send(row);
    });

  app.patch('/:id/units/:unitId', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Renomear unidade (os aparelhos dela acompanham)', params: Id.extend({ unitId: z.string() }), body: UnidadeGravarSchema } },
    async (req) => {
      const r = await clientsSvc.updateUnit(app.db, req.params.id, req.params.unitId, req.body);
      const extra = r.movidos ? ` (${r.movidos} aparelho(s) acompanharam)` : '';
      await app.audit(req, { action: 'update', entityType: 'client', entityId: req.params.id, summary: r.before.name === r.after.name ? `Editou a unidade "${r.after.name}"` : `Renomeou a unidade "${r.before.name}" para "${r.after.name}"${extra}`, before: r.before, after: r.after });
      return r.after;
    });

  app.post('/:id/units/:unitId/padrao', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Tornar a unidade a padrão do cliente (os aparelhos ficam onde estão)', params: Id.extend({ unitId: z.string() }) } },
    async (req) => {
      const r = await clientsSvc.tornarPadrao(app.db, req.params.id, req.params.unitId);
      if (r.antiga) await app.audit(req, { action: 'update', entityType: 'client', entityId: req.params.id, summary: `Tornou "${r.unidade.name}" a unidade padrão de ${r.clientName} (antes era "${r.antiga.name}")`, before: { padrao: r.antiga.name }, after: { padrao: r.unidade.name, aparelhosSemUnidadeFicaramEm: r.preenchidos ? r.antiga.name : undefined } });
      return r.unidade;
    });

  app.delete('/:id/units/:unitId', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Remover unidade (só sem aparelhos; a padrão não sai)', params: Id.extend({ unitId: z.string() }) } },
    async (req) => {
      const row = await clientsSvc.removeUnit(app.db, req.params.id, req.params.unitId);
      await app.audit(req, { action: 'delete', entityType: 'client', entityId: req.params.id, summary: `Removeu a unidade "${row.name}"` });
      return { ok: true };
    });

  // ---- os contatos (2.0): o cadastro mexe, e quem trabalha nos chamados também (o Abrir chamado cria contato) ----
  // os cargos que a janela do contato oferece (2.0.2): os ativos do catálogo Cargos dos contatos
  app.get('/cargos', { preHandler: app.requireAnyPermission('records.read', 'support.read', 'records.write', 'tickets.work'), schema: { tags: ['Clientes'], summary: 'Os cargos que o contato pode ter (os ativos do catálogo, em ordem alfabética)' } },
    async () => clientsSvc.cargosDosContatos(app.db));

  app.get('/:id/contatos', { preHandler: app.requireAnyPermission('records.read', 'support.read'), schema: { tags: ['Clientes'], summary: 'Os contatos do cliente (os ativos primeiro), com quantos chamados cada WhatsApp tem', params: Id } },
    async (req) => clientsSvc.listarContatos(app.db, req.params.id));

  app.post('/:id/contatos', { preHandler: app.requireAnyPermission('records.write', 'tickets.work'), schema: { tags: ['Clientes'], summary: 'Incluir um contato no cliente (o WhatsApp não se repete entre os ativos)', params: Id, body: ContatoGravarSchema } },
    async (req, reply) => {
      const r = await clientsSvc.criarContato(app.db, req.params.id, req.body, req.user!.id);
      await app.audit(req, { action: 'create', entityType: 'client', entityId: req.params.id, summary: `Incluiu o contato ${r.contato.nome}${r.contato.cargo ? ` (${r.contato.cargo})` : ''} em ${r.cliente}`, after: r.contato });
      return reply.status(201).send(r.contato);
    });

  app.put('/:id/contatos/:contatoId', { preHandler: app.requireAnyPermission('records.write', 'tickets.work'), schema: { tags: ['Clientes'], summary: 'Editar, desativar ou reativar um contato do cliente', params: Id.extend({ contatoId: z.string() }), body: ContatoGravarSchema } },
    async (req) => {
      const r = await clientsSvc.alterarContato(app.db, req.params.id, req.params.contatoId, req.body);
      await app.audit(req, { action: 'update', entityType: 'client', entityId: req.params.id, summary: resumoDoContato(r.antes, r.depois, r.cliente), before: r.antes, after: r.depois });
      return r.depois;
    });

  // ---- login e senha padrão dos aparelhos, por modelo ----
  app.put('/:id/device-logins', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Gravar o login e senha padrão de um modelo de aparelho no cliente (um por modelo; senha vai para o cofre)', params: Id, body: LoginModeloGravarSchema } },
    async (req) => {
      const r = await clientsSvc.saveDeviceLogin(app.db, app.vault, req.params.id, req.body, req.user!.id);
      await app.audit(req, { action: r.created ? 'create' : 'update', entityType: 'client', entityId: req.params.id, summary: `${r.created ? 'Cadastrou' : 'Alterou'} o login padrão dos ${r.modelName} de ${r.clientName}${r.senhaTrocada ? ' (senha trocada)' : ''}`, after: { modelId: req.body.modelId, username: req.body.username } });
      return clientsSvc.get(app.db, req.params.id);
    });

  app.delete('/:id/device-logins/:loginId', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Remover o login padrão de um modelo', params: Id.extend({ loginId: z.string() }) } },
    async (req) => {
      const r = await clientsSvc.removeDeviceLogin(app.db, req.params.id, req.params.loginId);
      await app.audit(req, { action: 'delete', entityType: 'client', entityId: req.params.id, summary: `Removeu o login padrão dos ${r.modelName} de ${r.clientName}` });
      return clientsSvc.get(app.db, req.params.id);
    });

  // ---- configuração de rede padrão dos aparelhos ----
  app.put('/:id/network', { preHandler: app.requirePermission('records.write'), schema: { tags: ['Clientes'], summary: 'Gravar a rede padrão dos aparelhos (IP, máscara, gateway, DNS, senha do ramal sem fio)', params: Id, body: RedePadraoSchema } },
    async (req) => {
      const { wirelessPassword, ...resto } = req.body;
      const r = await clientsSvc.saveNetwork(app.db, app.vault, req.params.id, req.body, req.user!.id);
      await app.audit(req, { action: 'update', entityType: 'client', entityId: req.params.id, summary: `Alterou a rede padrão dos aparelhos de ${r.clientName}${wirelessPassword ? ' (senha do ramal sem fio trocada)' : ''}`, before: r.before ? { ipAddress: r.before.ipAddress, subnetMask: r.before.subnetMask, defaultRouter: r.before.defaultRouter, dns1: r.before.dns1, dns2: r.before.dns2 } : null, after: resto });
      return clientsSvc.get(app.db, req.params.id);
    });

  app.get('/:id/history', { preHandler: app.requirePermission('audit.read'), schema: { tags: ['Clientes'], summary: 'Histórico (auditoria) do cliente', params: Id } },
    async (req) => audit.list(app.db, { page: 1, pageSize: 100, entityId: req.params.id }));
};

export default routes;
