/**
 * As Propostas do Comercial (Patch 2.6, decisão 0072): o quadro (Rascunhos, Geradas, No Comercial), a ficha, o Gerar (o
 * gerar_proposta.py, no contêiner próprio), os arquivos de cada versão e a ligação com a negociação.
 *
 * Ver é de quem tem o Comercial (`sales.read`); criar, gerar, ligar e tirar, de quem também trabalha nas negociações
 * (`tickets.work`), como no Simulador. Tudo o que muda vai para a auditoria (`proposal`).
 */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AnexarPropostaSchema, CriarPropostaSchema, EmailComIaSchema, LigarPropostaSchema, NovaVersaoAnexadaSchema, PedidoNaConversaSchema, PreencherComIaSchema, PropostaGravarSchema, SubstituirArquivoSchema } from '@gestor/shared';
import { atorDaPessoa } from '../services/atendimento/contexto.js';
import * as svc from '../services/propostas.js';
import * as ia from '../services/propostasIa.js';
import { contentDisposition } from './portalArquivo.js';

const tags = ['Propostas do Comercial'];
const Id = z.object({ id: z.string().min(1) });

const routes: FastifyPluginAsyncZod = async (app) => {
  const ver = { preHandler: app.requirePermission('sales.read') };
  const trabalhar = { preHandler: [app.requirePermission('sales.read'), app.requirePermission('tickets.work')] };
  const ator = (req: { user: Parameters<typeof atorDaPessoa>[0] | null }) => atorDaPessoa(req.user!);
  const auditar = (req: Parameters<typeof app.audit>[0], action: string, entityId: string, summary: string) => app.audit(req, { action, entityType: 'proposal', entityId, summary });

  app.get('/', { ...ver, schema: { tags, summary: 'As propostas (o quadro): a coluna, o número, o cliente, os produtos, o total mensal, a versão e a negociação ligada' } },
    async (req) => svc.listar(app.db, ator(req)));

  app.get('/negociacoes', { ...ver, schema: { tags, summary: 'As negociações que dá para ligar (os painéis de Vendas que a pessoa vê)', querystring: z.object({ busca: z.string().max(120).default('') }) } },
    async (req) => svc.negociacoesParaLigar(app.db, ator(req), req.query.busca));

  app.get('/da-negociacao/:negociacaoId', { ...ver, schema: { tags, summary: 'A parte Propostas do card (2.6.1): as propostas ligadas a ele, com os arquivos da última versão', params: z.object({ negociacaoId: z.string().min(1) }) } },
    async (req) => svc.daNegociacao(app.db, ator(req), req.params.negociacaoId));

  app.get('/cliente-da-negociacao/:negociacaoId', { ...ver, schema: { tags, summary: 'Os dados do cliente para a Nova proposta do card (2.6.5): os da proposta mais nova dele, completados pelo cadastro', params: z.object({ negociacaoId: z.string().min(1) }) } },
    async (req) => svc.clienteDaNegociacao(app.db, ator(req), req.params.negociacaoId));

  app.get('/clientes', { ...ver, schema: { tags, summary: 'Os clientes para escolher na ficha (2.6.5), pelo nome, pela razão social ou pelo CNPJ, com os dados prontos', querystring: z.object({ busca: z.string().max(120).default('') }) } },
    async (req) => svc.clientesParaAFicha(app.db, ator(req), req.query.busca));

  app.post('/', { ...trabalhar, schema: { tags, summary: 'Criar uma proposta (o número é o nome: o mesmo número é a mesma proposta); pela Nova proposta do card, já ligada a ele', body: CriarPropostaSchema } },
    async (req, reply) => {
      const r = await svc.criar(app.db, ator(req), req.body);
      await auditar(req, 'create', r.proposta.id, r.resumo);
      return reply.status(201).send(r.proposta);
    });

  // ---------- a feita fora, anexada (2.6.1, decisão 0075): até 4 arquivos de 20 MB (o base64 cresce um terço) ----------

  app.post('/anexar', { ...trabalhar, bodyLimit: 120 * 1024 * 1024, schema: { tags, summary: 'Anexar uma proposta feita fora do Gestão (PDF ou Word): vira uma proposta com a v1; com a negociação, já ligada', body: AnexarPropostaSchema } },
    async (req, reply) => {
      const r = await svc.anexar(app, ator(req), req.body);
      await auditar(req, 'attach', r.proposta.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return reply.status(201).send(r.proposta);
    });

  app.post('/:id/anexar', { ...trabalhar, bodyLimit: 120 * 1024 * 1024, schema: { tags, summary: 'A versão nova de uma proposta feita fora (outro Anexar)', params: Id, body: NovaVersaoAnexadaSchema } },
    async (req) => {
      const r = await svc.anexarVersao(app, ator(req), req.params.id, req.body);
      await auditar(req, 'attach', req.params.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return r.proposta;
    });

  // ---------- a IA (2.6.1, decisão 0074): as observações do e-mail, o Preencher com IA e a conversa ----------

  app.post('/email-ia', { ...trabalhar, schema: { tags, summary: 'O e-mail de envio com as "Outras observações": a IA aplica as instruções ao modelo montado (a resposta passa pela limpeza)', body: EmailComIaSchema } },
    async (req) => {
      const r = await ia.emailComIa(app, ator(req), req.body);
      await app.audit(req, { action: 'ai_email', entityType: 'proposal', entityId: null, summary: `Pediu à IA o e-mail de uma proposta com as observações: ${req.body.obs.slice(0, 160)}` });
      return r;
    });

  app.post('/preencher', { ...trabalhar, schema: { tags, summary: 'Preencher com IA: o texto colado vira os campos da ficha (a tela preenche e destaca; nunca gera)', body: PreencherComIaSchema } },
    async (req) => {
      const r = await ia.preencher(app, ator(req), req.body);
      await app.audit(req, { action: 'ai_fill', entityType: 'proposal', entityId: null, summary: `Preencheu uma ficha de proposta com a IA (${r.preenchidos.length} campos)` });
      return r;
    });

  app.get('/:id/conversa', { ...ver, schema: { tags, summary: 'A conversa com a IA da proposta: a IA (ligada ou não) e os pedidos, com os passos, a resposta e o resultado', params: Id } },
    async (req) => ia.conversa(app.db, ator(req), req.params.id));

  // com as imagens (2.6.5): até 6 de 5 MB, em base64
  app.post('/:id/conversa', { ...trabalhar, bodyLimit: 45 * 1024 * 1024, schema: { tags, summary: 'Pedir à IA, com ou sem imagens (ela trabalha em segundo plano: a conversa mostra os passos até ficar pronta)', params: Id, body: PedidoNaConversaSchema } },
    async (req, reply) => {
      const r = await ia.pedir(app, ator(req), req.params.id, req.body);
      await auditar(req, 'ai_request', req.params.id, r.resumo);
      return reply.status(202).send(r.conversa);
    });

  const IdDoPedido = Id.extend({ pedidoId: z.string().min(1) });
  app.post('/:id/conversa/:pedidoId/parar', { ...trabalhar, schema: { tags, summary: 'Parar o pedido em andamento (2.6.5): sem resultado, a proposta fica como estava', params: IdDoPedido } },
    async (req) => {
      const r = await ia.parar(app, ator(req), req.params.id, req.params.pedidoId);
      await auditar(req, 'ai_stop', req.params.id, r.resumo);
      return r.conversa;
    });

  app.get('/:id/conversa/:pedidoId/imagens/:imagemId', { ...ver, schema: { tags, summary: 'Uma imagem que foi com um pedido (2.6.5)', params: IdDoPedido.extend({ imagemId: z.string().min(1) }) } },
    async (req, reply) => {
      const a = await ia.imagemDoPedido(app.db, ator(req), req.params.id, req.params.pedidoId, req.params.imagemId);
      return reply.header('Content-Type', a.mime).header('Content-Disposition', contentDisposition('inline', a.nome))
        .header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=3600').send(a.bytes);
    });

  app.post('/:id/conversa/:pedidoId/aplicar', { ...trabalhar, schema: { tags, summary: 'Aplicar o resultado da IA: vira a versão nova, e a proposta passa a guardar o gerador ajustado', params: IdDoPedido } },
    async (req) => {
      const r = await ia.aplicar(app, ator(req), req.params.id, req.params.pedidoId);
      await auditar(req, 'ai_apply', req.params.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return r.proposta;
    });

  app.post('/:id/conversa/:pedidoId/descartar', { ...trabalhar, schema: { tags, summary: 'Descartar o resultado da IA (a proposta fica como estava)', params: IdDoPedido } },
    async (req) => {
      const r = await ia.descartar(app, ator(req), req.params.id, req.params.pedidoId);
      await auditar(req, 'ai_discard', req.params.id, r.resumo);
      return r.conversa;
    });

  app.get('/:id/conversa/:pedidoId/arquivos/:arquivoId', {
    ...ver, schema: { tags, summary: 'Um arquivo do resultado da IA (o PDF abre; com ?baixar=1, baixa)', params: IdDoPedido.extend({ arquivoId: z.string().min(1) }), querystring: z.object({ baixar: z.string().optional() }) },
  }, async (req, reply) => {
    const a = await ia.arquivoDoPedido(app.db, ator(req), req.params.id, req.params.pedidoId, req.params.arquivoId);
    const baixar = !!req.query.baixar || a.mime !== 'application/pdf';
    return reply.header('Content-Type', a.mime).header('Content-Disposition', contentDisposition(baixar ? 'attachment' : 'inline', a.nome))
      .header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=3600').send(a.bytes);
  });

  app.get('/:id', { ...ver, schema: { tags, summary: 'Uma proposta: a ficha, as versões geradas e o e-mail', params: Id } },
    async (req) => svc.ler(app.db, ator(req), req.params.id));

  app.put('/:id', { ...trabalhar, schema: { tags, summary: 'Gravar a ficha (o rascunho): os valores ficam como foram escritos', params: Id, body: PropostaGravarSchema } },
    async (req) => {
      const r = await svc.gravar(app.db, ator(req), req.params.id, req.body);
      await auditar(req, 'update', req.params.id, r.resumo);
      return r.proposta;
    });

  app.post('/:id/gerar', { ...trabalhar, schema: { tags, summary: 'Gerar a versão nova (o gerar_proposta.py): um PDF só, com a proposta e o contrato; ligada a uma negociação, o histórico do card anota', params: Id } },
    async (req) => {
      const r = await svc.gerar(app, ator(req), req.params.id);
      await auditar(req, 'generate', req.params.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return r.proposta;
    });

  // ---------- o arquivo da pessoa no lugar do de uma versão (2.6.5, decisão 0080): 20 MB em base64 ----------

  const IdDoArquivo = Id.extend({ versaoId: z.string().min(1), arquivoId: z.string().min(1) });
  app.post('/:id/versoes/:versaoId/arquivos/:arquivoId/substituir', { ...trabalhar, bodyLimit: 30 * 1024 * 1024, schema: { tags, summary: 'Substituir o arquivo de uma versão por um seu (PDF ou Word), com o total e a ativação dele; o original fica guardado', params: IdDoArquivo, body: SubstituirArquivoSchema } },
    async (req) => {
      const r = await svc.substituirArquivo(app, ator(req), req.params.id, req.params.versaoId, req.params.arquivoId, req.body);
      await auditar(req, 'replace_file', req.params.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return r.proposta;
    });

  app.post('/:id/versoes/:versaoId/arquivos/:arquivoId/voltar', { ...trabalhar, schema: { tags, summary: 'Voltar ao arquivo original da versão (com o total e a ativação de antes)', params: IdDoArquivo } },
    async (req) => {
      const r = await svc.voltarAoOriginal(app, ator(req), req.params.id, req.params.versaoId, req.params.arquivoId);
      await auditar(req, 'restore_file', req.params.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return r.proposta;
    });

  app.get('/:id/versoes/:versaoId/arquivos/:arquivoId', {
    ...ver, schema: { tags, summary: 'Um arquivo de uma versão (o PDF abre; com ?baixar=1, baixa)', params: IdDoArquivo, querystring: z.object({ baixar: z.string().optional() }) },
  }, async (req, reply) => {
    const a = await svc.arquivo(app.db, ator(req), req.params.id, req.params.versaoId, req.params.arquivoId);
    const baixar = !!req.query.baixar || a.mime !== 'application/pdf';
    return reply.header('Content-Type', a.mime).header('Content-Disposition', contentDisposition(baixar ? 'attachment' : 'inline', a.nome))
      .header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=3600').send(a.bytes);
  });

  app.post('/:id/ligar', { ...trabalhar, schema: { tags, summary: 'Ligar a uma negociação: a proposta aparece na parte Propostas do card, e o histórico anota a última versão', params: Id, body: LigarPropostaSchema } },
    async (req) => {
      const r = await svc.ligar(app, ator(req), req.params.id, req.body);
      await auditar(req, 'link', req.params.id, r.resumo + (r.noCard ? `; ${r.noCard}` : ''));
      return r.proposta;
    });

  app.post('/:id/desligar', { ...trabalhar, schema: { tags, summary: 'Desligar da negociação (sai da parte Propostas do card)', params: Id } },
    async (req) => {
      const r = await svc.desligar(app.db, ator(req), req.params.id);
      await auditar(req, 'unlink', req.params.id, r.resumo);
      return r.proposta;
    });

  app.delete('/:id', { ...trabalhar, schema: { tags, summary: 'Mandar a proposta para a lixeira (Administração › Lixeira restaura)', params: Id } },
    async (req, reply) => {
      const r = await svc.apagar(app.db, ator(req), req.params.id);
      await auditar(req, 'delete', req.params.id, r.resumo);
      return reply.status(204).send();
    });
};

export default routes;
