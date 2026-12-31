/**
 * Portal do cliente — o lado da equipe (Patch 1.8, decisão 0040): os tutoriais, os arquivos
 * (vídeo, print, arquivo para baixar), os acessos das pessoas dos clientes e os ajustes.
 * Ver é de todo mundo da equipe (`records.read`); escrever tutorial é `portal.write`; dar e tirar
 * acesso é `portal.access` — inclusive criar e ver a senha da pessoa (decisão 0045, 1.9); os ajustes
 * (nome do portal, contato do suporte) são `admin.manage`.
 * Tudo o que muda vai para a auditoria (`entityType = portal`), e ver a senha também — nunca a senha.
 */
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import multipart from '@fastify/multipart';
import { z } from 'zod';
import {
  AcessoCorrigirSchema, AcessoCriarSchema, AcessoSenhaSchema, AvisoDoPortalGravarSchema, caminhoDoArtigo, EmailAjustesSchema, EmailTestarSchema, IconeGravarSchema, LIMITES_PORTAL, PortalAjustesSchema,
  MandarAvisoSchema, PortalUsoSchema, PublicoDoAvisoSchema, TestarAvisoSchema, TIPOS_ARQUIVO_PORTAL, TopicoCriarSchema, TopicoRenomearSchema, TopicosOrdemSchema, TutorialGravarSchema,
  TutoriaisListarSchema, type AvisoDoPortalNaEquipe,
} from '@gestor/shared';
import { BadRequest } from '../plugins/errors.js';
import { resumoDoContato } from '../services/clients.js';
import * as email from '../services/email.js';
import * as svc from '../services/portal.js';
import * as avisos from '../services/portalAvisos.js';
import * as icones from '../services/portalIcones.js';
import * as quemViu from '../services/portalQuemViu.js';
import * as topicos from '../services/portalTopicos.js';
import { quemNoTutorial, usoDoPortal } from '../services/portalUso.js';
import { mandarArquivo } from './portalArquivo.js';

const Numero = z.object({ numero: z.coerce.number().int().min(1) });
const Id = z.object({ id: z.string().min(1) });

const routes: FastifyPluginAsyncZod = async (app) => {
  // um arquivo por vez; o tamanho de cada tipo é conferido no pedido (o vídeo vai até 300 MB)
  await app.register(multipart, { limits: { files: 1, fields: 5, fileSize: LIMITES_PORTAL.video } });

  const ver = { preHandler: app.requirePermission('records.read') };
  const escrever = { preHandler: app.requirePermission('portal.write') };
  const acessos = { preHandler: app.requirePermission('portal.access') };
  const quem = (req: { user: { id: string; name: string; permissions: string[] } | null }) => req.user!;
  const tag = { tags: ['Portal do cliente (equipe)'] };

  app.get('/opcoes', { ...ver, schema: { ...tag, summary: 'Os produtos e módulos (o formulário e os filtros)' } }, async () => svc.opcoes(app.db));

  // ---------- os tutoriais ----------

  app.get('/tutoriais', { ...ver, schema: { ...tag, summary: 'Os tutoriais (ou as notícias, com tipo=noticia): busca, produto e situação', querystring: TutoriaisListarSchema } },
    async (req) => svc.listarTutoriais(app.db, req.query));

  app.get('/tutoriais/:numero', { ...ver, schema: { ...tag, summary: 'Um tutorial inteiro (inclusive o rascunho)', params: Numero } },
    async (req) => svc.lerTutorial(app.db, req.params.numero));

  app.get('/tutoriais/:numero/quem-viu', { ...ver, schema: { ...tag, summary: 'Quem dos clientes já abriu a notícia (ou o tutorial), quem ainda não e o aviso no ar que leva a ela', params: Numero } },
    async (req) => quemViu.quemViuOArtigo(app.db, req.params.numero));

  app.post('/tutoriais', { ...escrever, schema: { ...tag, summary: 'Escrever um tutorial ou uma notícia (rascunho, ou já publicado)', body: TutorialGravarSchema } },
    async (req, reply) => {
      const t = await svc.criarTutorial(app.db, req.body, quem(req));
      const noticia = t.kind === 'noticia';
      const oQue = t.status === 'publicado' ? `Publicou ${noticia ? 'a notícia' : 'o tutorial'}` : `Escreveu o rascunho ${noticia ? 'da notícia' : 'do tutorial'}`;
      await app.audit(req, { action: 'create', entityType: 'portal', entityId: t.id, summary: `${oQue} ${t.number} "${t.title}"${noticia ? '' : ' no portal'}${t.onlySupervisors ? ', só para supervisores' : ''}` });
      return reply.status(201).send({ numero: t.number, versao: t.version, situacao: t.status, caminho: caminhoDoArtigo(noticia ? 'noticia' : 'tutorial', t.number, t.title) });
    });

  app.put('/tutoriais/:numero', { ...escrever, schema: { ...tag, summary: 'Melhorar um tutorial (quem salvou no meio não é atropelado)', params: Numero, body: TutorialGravarSchema } },
    async (req) => {
      const { antes, depois } = await svc.atualizarTutorial(app.db, req.params.numero, req.body, quem(req));
      const acao = antes.status !== depois.status ? (depois.status === 'publicado' ? 'Publicou' : 'Tirou do portal (voltou a rascunho)') : 'Editou';
      const quemVe = antes.onlySupervisors === depois.onlySupervisors ? '' : `: agora é ${depois.onlySupervisors ? 'só para supervisores' : 'para todo mundo'}`;
      await app.audit(req, {
        action: 'update', entityType: 'portal', entityId: depois.id, summary: `${acao} ${svc.nomeDoArtigo(depois)} "${depois.title}"${quemVe}`,
        before: { title: antes.title, status: antes.status, productId: antes.productId, onlySupervisors: antes.onlySupervisors },
        after: { title: depois.title, status: depois.status, productId: depois.productId, onlySupervisors: depois.onlySupervisors },
      });
      return { numero: depois.number, versao: depois.version, situacao: depois.status, caminho: caminhoDoArtigo(depois.kind === 'noticia' ? 'noticia' : 'tutorial', depois.number, depois.title) };
    });

  app.delete('/tutoriais/:numero', { ...escrever, schema: { ...tag, summary: 'Mandar o tutorial para a lixeira (sai do portal na hora)', params: Numero } },
    async (req) => {
      const t = await svc.apagarTutorial(app.db, req.params.numero);
      await app.audit(req, { action: 'delete', entityType: 'portal', entityId: t.id, summary: `Mandou ${svc.nomeDoArtigo(t)} "${t.title}" para a lixeira` });
      return { ok: true };
    });

  // ---------- os tópicos dos tutoriais (2.6) ----------

  app.get('/topicos', { ...ver, schema: { ...tag, summary: 'Os tópicos dos tutoriais: de cada produto (e do Geral), na ordem da equipe, com quantos tutoriais cada um tem' } },
    async () => topicos.listarTopicos(app.db));

  app.post('/topicos', { ...escrever, schema: { ...tag, summary: 'Criar um tópico (entra no fim da ordem do produto)', body: TopicoCriarSchema } },
    async (req, reply) => {
      const t = await topicos.criarTopico(app.db, req.body, quem(req));
      const onde = await topicos.ondeDoTopico(app.db, t.produtoId);
      await app.audit(req, { action: 'create', entityType: 'portal', entityId: t.id, summary: `Criou o tópico “${t.nome}” (${onde.nome}) dos tutoriais do portal` });
      return reply.status(201).send(t);
    });

  // antes do /topicos/:id: "ordem" não é um tópico
  app.put('/topicos/ordem', { ...escrever, schema: { ...tag, summary: 'Mudar a ordem dos tópicos de um produto (a lista inteira, na ordem nova)', body: TopicosOrdemSchema } },
    async (req) => {
      const lista = await topicos.ordenarTopicos(app.db, req.body);
      const onde = await topicos.ondeDoTopico(app.db, req.body.produtoId);
      await app.audit(req, { action: 'update', entityType: 'portal', entityId: req.body.produtoId ?? 'geral', summary: `Mudou a ordem dos tópicos ${onde.no === 'nos tutoriais gerais' ? 'dos tutoriais gerais' : `do ${onde.nome}`}: ${lista.map((t) => t.nome).join(', ')}` });
      return lista;
    });

  app.put('/topicos/:id', { ...escrever, schema: { ...tag, summary: 'Renomear um tópico (os tutoriais acompanham)', params: Id, body: TopicoRenomearSchema } },
    async (req) => {
      const { antes, depois } = await topicos.renomearTopico(app.db, req.params.id, req.body);
      if (antes !== depois.nome) await app.audit(req, { action: 'update', entityType: 'portal', entityId: depois.id, summary: `Renomeou o tópico “${antes}” para “${depois.nome}”` });
      return depois;
    });

  app.delete('/topicos/:id', { ...escrever, schema: { ...tag, summary: 'Mandar o tópico para a lixeira (os tutoriais dele vão para "Outros" até restaurar)', params: Id } },
    async (req) => {
      const t = await topicos.apagarTopico(app.db, req.params.id);
      const onde = await topicos.ondeDoTopico(app.db, t.productId);
      await app.audit(req, { action: 'delete', entityType: 'portal', entityId: t.id, summary: `Mandou o tópico “${t.name}” (${onde.nome}) para a lixeira` });
      return { ok: true };
    });

  // ---------- os arquivos ----------

  app.post('/arquivos', {
    ...escrever,
    schema: { ...tag, summary: 'Subir um arquivo: imagem (print), vídeo (até 300 MB, fica em disco) ou arquivo para baixar', querystring: z.object({ tipo: z.enum(TIPOS_ARQUIVO_PORTAL) }), consumes: ['multipart/form-data'] },
  }, async (req, reply) => {
    const { tipo } = req.query;
    const parte = await req.file({ limits: { fileSize: LIMITES_PORTAL[tipo] + 1 } });
    if (!parte) throw new BadRequest('Escolha um arquivo.');
    const f = tipo === 'video'
      ? await svc.guardarVideo(app.db, parte.filename, parte.mimetype, parte.file, () => parte.file.truncated, quem(req))
      : await (async () => {
        let conteudo: Buffer;
        try { conteudo = await parte.toBuffer(); } catch { throw new BadRequest(`Arquivo grande demais: o limite é ${Math.round(LIMITES_PORTAL[tipo] / 1024 / 1024)} MB.`); }
        return svc.guardarNoBanco(app.db, tipo, parte.filename, parte.mimetype, conteudo, quem(req));
      })();
    await app.audit(req, { action: 'create', entityType: 'portal', entityId: f.id, summary: `Subiu ${tipo === 'video' ? 'o vídeo' : tipo === 'imagem' ? 'a imagem' : 'o arquivo'} "${f.nome}" (${Math.max(1, Math.round(f.tamanho / 1024))} KB) para o portal` });
    return reply.status(201).send(f);
  });

  app.get('/espaco', { ...ver, schema: { ...tag, summary: 'Quanto o portal ocupa (os vídeos no disco do servidor e o resto no banco)' } }, async () => svc.espaco(app.db));

  app.get('/arquivos/:id', { ...ver, schema: { ...tag, summary: 'Um arquivo (a equipe vê também o de rascunho)', params: Id } },
    async (req, reply) => mandarArquivo(req, reply, await svc.arquivoParaEquipe(app.db, req.params.id)));

  // ---------- os acessos ----------

  app.get('/acessos', { ...ver, schema: { ...tag, summary: 'Quem tem acesso ao portal, de todos os clientes', querystring: z.object({ q: z.string().trim().max(120).optional(), cliente: z.string().optional() }) } },
    async (req) => svc.listarAcessos(app.db, { q: req.query.q, clienteId: req.query.cliente }));

  app.get('/clientes/:id/acessos', { ...ver, schema: { ...tag, summary: 'Os acessos de um cliente, e se ele está na base (a aba Portal da ficha)', params: Id } },
    async (req) => svc.acessosDoCliente(app.db, req.params.id));

  /** O contato que entrou ou mudou junto com o acesso: fica na história do cliente, como quando se mexe na aba Contatos. */
  const auditarContato = async (req: FastifyRequest, clienteId: string, cliente: string, m: svc.MudouNosContatos) => {
    if (m) await app.audit(req, { action: m.antes ? 'update' : 'create', entityType: 'client', entityId: clienteId, summary: resumoDoContato(m.antes, m.depois, cliente), before: m.antes ?? undefined, after: m.depois });
  };

  app.post('/clientes/:id/acessos', { ...acessos, schema: { ...tag, summary: 'Dar acesso a uma pessoa do cliente (supervisor ou não), com o login e a senha que o suporte escolheu; o WhatsApp e o e-mail dela ficam nos Contatos do cliente', params: Id, body: AcessoCriarSchema } },
    async (req, reply) => {
      const { acesso, cliente, contato } = await svc.criarAcesso(app.db, app.vault, req.params.id, req.body, quem(req));
      await auditarContato(req, acesso.clientId, cliente, contato);
      await app.audit(req, { action: 'create', entityType: 'portal', entityId: acesso.id, summary: `Deu acesso ao portal a ${acesso.name} (login ${acesso.login}), de ${cliente}${acesso.supervisor ? ', como supervisor' : ''}` });
      return reply.status(201).send({ id: acesso.id });
    });

  app.post('/acessos/:id/senha', {
    ...acessos, config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { ...tag, summary: 'Trocar a senha da pessoa (esqueceu, ou o acesso do 1.8 ainda não tinha): as sessões abertas caem', params: Id, body: AcessoSenhaSchema },
  }, async (req) => {
    const { acesso, cliente } = await svc.definirSenha(app.db, app.vault, req.params.id, req.body.senha, quem(req));
    await app.audit(req, { action: 'update', entityType: 'portal', entityId: acesso.id, summary: `Trocou a senha do portal de ${acesso.name} (login ${acesso.login}), de ${cliente}` });
    return { ok: true };
  });

  app.post('/acessos/:id/ver-senha', {
    ...acessos, config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    schema: { ...tag, summary: 'Ver a senha guardada da pessoa (fica na auditoria)', params: Id },
  }, async (req) => {
    const { acesso, cliente, senha } = await svc.verSenha(app.db, app.vault, req.params.id);
    await app.audit(req, { action: 'reveal_secret', entityType: 'portal', entityId: acesso.id, summary: `${req.user!.name} viu a senha do portal de ${acesso.name} (login ${acesso.login}), de ${cliente}` });
    return { senha, visivelPorSegundos: app.config.REVEAL_SECONDS };
  });

  app.post('/acessos/:id/bloqueio', { ...acessos, schema: { ...tag, summary: 'Bloquear (a sessão aberta cai na hora) ou desbloquear o acesso', params: Id, body: z.object({ bloquear: z.boolean() }) } },
    async (req) => {
      const u = await svc.bloquearAcesso(app.db, req.params.id, req.body.bloquear);
      await app.audit(req, { action: 'update', entityType: 'portal', entityId: u.id, summary: `${req.body.bloquear ? 'Bloqueou' : 'Desbloqueou'} o acesso de ${u.name} (login ${u.login}) ao portal` });
      return { ok: true };
    });

  app.put('/acessos/:id', { ...acessos, schema: { ...tag, summary: 'Corrigir o nome, o login, o WhatsApp, o e-mail e se é supervisor (a senha fica a mesma; o que não vier, sem `contato` ou sem `supervisor`, fica como está)', params: Id, body: AcessoCorrigirSchema } },
    async (req) => {
      const { antes, depois, cliente, contato } = await svc.atualizarAcesso(app.db, req.params.id, req.body, quem(req));
      await auditarContato(req, depois.clientId, cliente, contato);
      const supervisor = antes.supervisor === depois.supervisor ? '' : depois.supervisor ? ': agora é supervisor' : ': não é mais supervisor';
      await app.audit(req, {
        action: 'update', entityType: 'portal', entityId: depois.id, summary: `Corrigiu o acesso de ${depois.name} ao portal${supervisor}`,
        before: { nome: antes.name, login: antes.login, supervisor: antes.supervisor }, after: { nome: depois.name, login: depois.login, supervisor: depois.supervisor },
      });
      return { ok: true };
    });

  // ---------- os ajustes ----------

  app.get('/ajustes', { ...ver, schema: { ...tag, summary: 'O nome do portal, as boas-vindas e o contato do suporte' } }, async () => svc.lerAjustes(app.db));

  app.get('/paineis', { ...ver, schema: { ...tag, summary: 'Os painéis que podem entrar nos Meus chamados do portal (os de Gestão da equipe) e qual é o da implantação' } },
    async () => svc.paineisParaOPortal(app.db));

  // ---------- os avisos (2.5) ----------
  const paraAAuditoria = (a: AvisoDoPortalNaEquipe) => ({ titulo: a.titulo, texto: a.texto, tom: a.tom, publico: a.publico, soSupervisores: a.soSupervisores, fim: a.fim, novidade: a.artigo?.titulo ?? null });
  // A faixa no alto do portal, e o envio por e-mail e pelo WhatsApp. Ver é de todo mundo da equipe; publicar, corrigir e
  // encerrar é de quem escreve no portal (`portal.write`). Tudo vai para a auditoria.

  app.get('/avisos', { ...ver, schema: { ...tag, summary: 'Os avisos do portal (os que estão no ar primeiro), com o resultado do envio e o que falta em cada canal' } },
    async () => avisos.listar(app));

  app.post('/avisos/destinatarios', { ...ver, schema: { ...tag, summary: 'A conta de a quem o aviso vai por e-mail e pelo WhatsApp (antes de publicar)', body: PublicoDoAvisoSchema } },
    async (req) => avisos.destinatarios(app.db, req.body));

  // o WhatsApp do aviso (2.6.6): o número oficial e o modelo, lidos do LineChat na hora, e o teste para um número só
  app.get('/avisos/whatsapp', { ...escrever, schema: { ...tag, summary: 'O que dá para escolher para o WhatsApp do aviso: os números oficiais do LineChat, os modelos aprovados de cada um e a escolha do último aviso' } },
    async () => avisos.opcoesDoWhatsApp(app));

  app.post('/avisos/testar', { ...escrever, config: { rateLimit: { max: app.config.NODE_ENV === 'test' ? 1000 : 10, timeWindow: '1 minute' } }, schema: { ...tag, summary: 'Mandar um teste do aviso pelo WhatsApp para um número só, antes de publicar (o link abre só para a equipe; não aparece no portal nem na lista)', body: TestarAvisoSchema } },
    async (req) => {
      const r = await avisos.testar(app, req.body, quem(req));
      await app.audit(req, { action: 'create', entityType: 'portal', entityId: r.id, summary: r.resumo });
      return { ok: r.resultado.ok, mensagem: r.resultado.mensagem, link: r.link };
    });

  app.post('/avisos', { ...escrever, schema: { ...tag, summary: 'Publicar um aviso no portal (e, se marcado, mandar por e-mail e pelo WhatsApp aos contatos dos clientes)', body: AvisoDoPortalGravarSchema } },
    async (req, reply) => {
      const r = await avisos.criar(app, req.body, quem(req));
      await app.audit(req, { action: 'create', entityType: 'portal', entityId: r.aviso.id, summary: r.resumo, after: { ...req.body } });
      return reply.status(201).send(r.aviso);
    });

  app.put('/avisos/:id', { ...escrever, schema: { ...tag, summary: 'Corrigir um aviso (não manda de novo o e-mail nem o WhatsApp)', params: Id, body: AvisoDoPortalGravarSchema } },
    async (req) => {
      const r = await avisos.atualizar(app, req.params.id, req.body, quem(req));
      await app.audit(req, {
        action: 'update', entityType: 'portal', entityId: r.aviso.id, summary: r.resumo,
        before: paraAAuditoria(r.antes), after: paraAAuditoria(r.aviso),
      });
      return r.aviso;
    });

  app.get('/avisos/:id/quem-viu', { ...ver, schema: { ...tag, summary: 'Quem dos clientes já viu o aviso (a página dele, a faixa ou a notícia que ele leva) e quem do público ainda não', params: Id } },
    async (req) => quemViu.quemViuOAviso(app.db, req.params.id));

  app.post('/avisos/:id/mandar', { ...escrever, schema: { ...tag, summary: 'Mandar de novo um aviso no ar, com o mesmo link: só para quem ainda não viu ou para todos', params: Id, body: MandarAvisoSchema } },
    async (req) => {
      const r = await avisos.mandarDeNovo(app, req.params.id, req.body, quem(req));
      await app.audit(req, { action: 'update', entityType: 'portal', entityId: r.aviso.id, summary: r.resumo });
      return r.aviso;
    });

  app.post('/avisos/:id/encerrar', { ...escrever, schema: { ...tag, summary: 'Encerrar um aviso (sai do portal na hora)', params: Id } },
    async (req) => {
      const r = await avisos.encerrar(app, req.params.id, quem(req));
      await app.audit(req, { action: 'update', entityType: 'portal', entityId: r.aviso.id, summary: r.resumo });
      return r.aviso;
    });

  app.delete('/avisos/:id', { ...escrever, schema: { ...tag, summary: 'Mandar um aviso para a lixeira (some do portal e da lista)', params: Id } },
    async (req) => {
      const r = await avisos.apagar(app.db, req.params.id, quem(req));
      await app.audit(req, { action: 'delete', entityType: 'portal', entityId: r.id, summary: r.resumo });
      return { ok: true };
    });

  // ---------- o e-mail de envio (2.5) ----------
  // A conta SMTP que manda os avisos por e-mail: só quem administra configura; a senha vai para o cofre e nunca volta.

  app.get('/email', { ...ver, schema: { ...tag, summary: 'O e-mail de envio dos avisos (sem a senha): os ajustes, se tem senha guardada, o que falta e o último teste' } },
    async () => email.lerAjustes(app.db));

  app.put('/email', { preHandler: app.requirePermission('admin.manage'), schema: { ...tag, summary: 'Configurar o e-mail de envio (a senha só vem quando muda e vai para o cofre)', body: EmailAjustesSchema } },
    async (req) => {
      const antes = await email.lerAjustes(app.db);
      const depois = await email.gravarAjustes(app.db, app.vault, req.body, req.user!.id);
      const semTeste = ({ ultimoTeste: _t, ...resto }: typeof depois) => resto;
      await app.audit(req, {
        action: 'update', entityType: 'portal', summary: `Mudou o e-mail de envio dos avisos do portal${req.body.senha ? ' (e trocou a senha)' : ''}`,
        before: semTeste(antes), after: semTeste(depois),
      });
      return depois;
    });

  app.post('/email/testar', {
    preHandler: app.requirePermission('admin.manage'), config: { rateLimit: { max: app.config.NODE_ENV === 'test' ? 1000 : 10, timeWindow: '1 minute' } },
    schema: { ...tag, summary: 'Mandar um e-mail de teste pela conta configurada (guarda o resultado)', body: EmailTestarSchema },
  }, async (req) => {
    const r = await email.testar(app.db, app.vault, req.body.para, (await svc.lerAjustes(app.db)).titulo);
    await app.audit(req, { action: 'update', entityType: 'portal', summary: `Testou o e-mail de envio dos avisos do portal: ${r.ok ? 'deu certo' : 'não foi'}` });
    return r;
  });

  // ---------- o uso (2.5) ----------

  app.get('/uso', {
    ...ver,
    schema: { ...tag, summary: 'O relatório de Uso do portal: quem entrou, os tutoriais que não resolvem ("Isso resolveu?") e o que os clientes procuram e não acham', querystring: PortalUsoSchema },
  }, async (req) => usoDoPortal(app.db, req.query.dias));

  // quem respondeu o "Isso resolveu?" e quem viu um tutorial, no período (08/12)
  app.get('/uso/tutoriais/:numero', {
    ...ver,
    schema: { ...tag, summary: 'Quem respondeu o "Isso resolveu?" de um tutorial e quem o abriu, no período (a pessoa, a empresa, quando, quantas vezes)', params: Numero, querystring: PortalUsoSchema },
  }, async (req) => quemNoTutorial(app.db, req.params.numero, req.query.dias));

  app.put('/ajustes', { preHandler: app.requirePermission('admin.manage'), schema: { ...tag, summary: 'Mudar os ajustes do portal', body: PortalAjustesSchema } },
    async (req) => {
      const antes = await svc.lerAjustes(app.db);
      const depois = await svc.gravarAjustes(app.db, req.body, req.user!.id);
      await app.audit(req, { action: 'update', entityType: 'portal', summary: 'Mudou os ajustes do portal do cliente', before: antes, after: depois });
      return depois;
    });

  // ---------- o ícone de cada produto no portal (2.6.4) ----------

  const administra = { preHandler: app.requirePermission('admin.manage') };

  app.get('/icones', { ...ver, schema: { ...tag, summary: 'Os produtos com o ícone que o cliente vê no portal' } }, async () => icones.listarIcones(app.db));

  app.get('/produtos/:id/icone', { ...ver, schema: { ...tag, summary: 'A imagem do ícone de um produto', params: Id } }, async (req, reply) => {
    const i = await icones.lerIcone(app.db, req.params.id);
    return reply.header('Content-Type', i.mimeType).header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=3600').send(i.buffer);
  });

  app.put('/produtos/:id/icone', { ...administra, schema: { ...tag, summary: 'Pôr ou trocar o ícone de um produto no portal (PNG, JPG ou WEBP, até 300 KB)', params: Id, body: IconeGravarSchema } },
    async (req) => {
      const { produto, trocou } = await icones.guardarIcone(app.db, req.params.id, req.body.dataUrl);
      await app.audit(req, {
        action: 'update', entityType: 'portal', entityId: produto.id,
        summary: trocou ? `Trocou o ícone do produto ${produto.nome} no portal do cliente` : `Pôs um ícone no produto ${produto.nome} do portal do cliente`,
      });
      return produto;
    });

  app.delete('/produtos/:id/icone', { ...administra, schema: { ...tag, summary: 'Tirar o ícone de um produto (o portal volta a mostrar a primeira letra)', params: Id } },
    async (req) => {
      const produto = await icones.tirarIcone(app.db, req.params.id);
      await app.audit(req, { action: 'update', entityType: 'portal', entityId: produto.id, summary: `Tirou o ícone do produto ${produto.nome} do portal do cliente` });
      return produto;
    });
};

export default routes;
