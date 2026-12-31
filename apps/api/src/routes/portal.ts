/**
 * Portal do cliente — o lado do cliente (Patch 1.8, decisão 0040).
 *
 * Login separado do da equipe: outra tabela (`portal_users`), outra sessão (`portal_sessions`) e
 * outro cookie (`gestor_portal`). Nada daqui abre o Gestor, e a sessão da equipe não vale aqui.
 * O cookie é `lax` (o da equipe é `strict`): o link do tutorial chega pelo WhatsApp e precisa
 * abrir já logado. Quem pode entrar é conferido a cada pedido — saiu da base, caiu.
 * O login e a senha da pessoa são os que o suporte criou (decisão 0045, 1.9); o convite do 1.8 saiu.
 *
 * A equipe também entra aqui (decisão 0044), com o e-mail e a senha do Gestor — e o código de 6
 * dígitos, para quem usa (`/entrar` responde `precisaCodigo` e a tela manda tudo de novo, com o
 * código, para `/entrar/codigo`). É outra sessão, a do portal: entrar aqui não abre o Gestor.
 */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  mostraDoPortal, numeroDoCaminho, PortalAbrirChamadoSchema, PortalRelatorioSchema, PortalAvaliacaoSchema, PortalCamposSchema, PortalComentarioSchema, PortalEntrarComCodigoSchema, PortalEntrarSchema,
  PortalTrocarSenhaSchema,
} from '@gestor/shared';
import { AppError, NotFound, Unauthorized } from '../plugins/errors.js';
import * as svc from '../services/portal.js';
import * as avisos from '../services/portalAvisos.js';
import * as pc from '../services/portalChamados.js';
import * as pe from '../services/portalEquipamentos.js';
import { iconesNoPortal, lerIcone } from '../services/portalIcones.js';
import * as duasEtapas from '../services/twofactor.js';
import { contentDisposition, mandarArquivo } from './portalArquivo.js';

export const COOKIE_PORTAL = 'gestor_portal';

declare module 'fastify' {
  interface FastifyRequest {
    portal: svc.SessaoPortal | null;
    portalMotivo: svc.MotivoSemSessao;
  }
}

const routes: FastifyPluginAsyncZod = async (app) => {
  const cookieOpts = {
    path: '/', httpOnly: true, sameSite: 'lax' as const, secure: app.config.NODE_ENV === 'production', signed: true,
    maxAge: svc.DIAS_DA_SESSAO * 24 * 60 * 60,
  };
  app.decorateRequest('portal', null);
  app.decorateRequest('portalMotivo', null);

  app.addHook('onRequest', async (req) => {
    req.portal = null;
    req.portalMotivo = null;
    const raw = req.cookies[COOKIE_PORTAL];
    if (!raw) return;
    const assinado = req.unsignCookie(raw);
    if (!assinado.valid || !assinado.value) return;
    const { sessao, motivo } = await svc.lerSessao(app.db, assinado.value);
    req.portal = sessao;
    req.portalMotivo = motivo;
  });

  const logado = async (req: FastifyRequest) => {
    if (req.portal) return;
    throw new Unauthorized(req.portalMotivo ? 'Seu acesso ao portal está suspenso. Fale com o suporte da Ingline.' : 'Entre para ver');
  };
  const s = (req: FastifyRequest) => req.portal!;
  const abrirSessao = async (req: FastifyRequest, reply: FastifyReply, dono: svc.DonoDaSessao) => {
    const sid = await svc.criarSessao(app.db, dono, req.ip, req.headers['user-agent']);
    reply.setCookie(COOKIE_PORTAL, sid, cookieOpts);
    return sid;
  };
  const tag = { tags: ['Portal do cliente'] };
  // contra quem tenta adivinhar a senha ou o código; nos testes, que entram muitas vezes seguidas, o limite é folgado
  const limite = (max: number, janela = '1 minute') => ({ rateLimit: { max: app.config.NODE_ENV === 'test' ? 1000 : max, timeWindow: janela } });

  /**
   * Quem sou eu, para a tela (o nome, o login, o cliente — ou a equipe — e o nome do portal). `mostra` (2.5): o que esta
   * sessão vê além dos tutoriais — os Meus chamados, o Abrir chamado, a Implantação e a Minha empresa. `icones` (2.6.4): o
   * endereço do ícone de cada produto que tem um (pelo id do produto); sem ícone, a tela mostra a primeira letra.
   */
  const eu = async (sessao: svc.SessaoPortal) => {
    const [portal, icones] = await Promise.all([svc.lerAjustes(app.db), iconesNoPortal(app.db)]);
    return {
      nome: sessao.usuario.nome, login: sessao.usuario.login, equipe: sessao.equipe,
      // o endereço leva o cliente e a versão da logo (2.6.1): o navegador guarda a imagem por uma hora, e com o endereço
      // igual para todos, quem trocava de login no mesmo navegador via a logo do cliente de antes
      cliente: {
        nome: sessao.cliente.nome,
        logo: sessao.cliente.logoVersao !== null ? `portal/logo?c=${encodeURIComponent(sessao.cliente.id)}&v=${sessao.cliente.logoVersao}` : null,
      },
      portal, mostra: mostraDoPortal(portal, sessao.equipe), icones,
    };
  };

  // ---------- entrar e sair ----------

  /** Login e senha conferidos; a falha vai para a auditoria (sem a senha, claro). */
  const conferirSenha = async (req: FastifyRequest, d: { login: string; senha: string }) => {
    try { return await svc.entrar(app.db, d.login, d.senha); } catch (e) {
      await app.audit(req, { action: 'login_failed', entityType: 'portal', summary: `Tentativa de entrar no portal falhou para ${d.login}` });
      throw e;
    }
  };

  /** Abre a sessão e responde quem entrou. A entrada da equipe fica na auditoria. */
  const abrirEResponder = async (req: FastifyRequest, reply: FastifyReply, r: svc.Entrada, como?: 'codigo' | 'recuperacao') => {
    if (r.tipo === 'equipe') {
      await app.audit({ user: { id: r.id }, ip: req.ip }, {
        action: 'login', entityType: 'portal', entityId: r.id,
        summary: `${r.nome} entrou no portal do cliente com o login da equipe${como === 'recuperacao' ? ', usando um código de recuperação' : como === 'codigo' ? ' (com verificação em duas etapas)' : ''}`,
      });
    }
    const sid = await abrirSessao(req, reply, r.tipo === 'equipe' ? { staffUserId: r.id } : { portalUserId: r.id });
    const { sessao } = await svc.lerSessao(app.db, sid);
    return eu(sessao!);
  };

  app.post('/entrar', {
    config: limite(10),
    schema: {
      ...tag, body: PortalEntrarSchema,
      summary: 'Entrar com login e senha (o acesso do cliente, ou o e-mail e a senha do Gestor para a equipe). Quem da equipe usa o código de 6 dígitos recebe { precisaCodigo: true }',
    },
  }, async (req, reply) => {
    const r = await conferirSenha(req, req.body);
    // com duas etapas ligadas no Gestor, a senha certa ainda não abre: falta o código (POST /entrar/codigo)
    if (r.tipo === 'equipe' && r.precisaCodigo) return { precisaCodigo: true as const };
    return abrirEResponder(req, reply, r);
  });

  app.post('/entrar/codigo', {
    // o mesmo limite da segunda etapa do Gestor: 10 tentativas a cada 5 minutos
    config: limite(10, '5 minutes'),
    schema: { ...tag, summary: 'Segunda etapa da equipe: e-mail, senha e o código de 6 dígitos (ou um de recuperação)', body: PortalEntrarComCodigoSchema },
  }, async (req, reply) => {
    const r = await conferirSenha(req, req.body);
    if (r.tipo !== 'equipe' || !r.precisaCodigo) return abrirEResponder(req, reply, r);
    const resultado = await duasEtapas.conferirEntrada(app.db, app.vault, r.id, req.body.codigo);
    if (resultado === 'nao') {
      await app.audit({ user: { id: r.id }, ip: req.ip }, { action: 'login_failed', entityType: 'portal', entityId: r.id, summary: 'Código de verificação incorreto ao entrar no portal do cliente' });
      throw new Unauthorized('Código incorreto. Confira o aplicativo e tente de novo.');
    }
    return abrirEResponder(req, reply, r, resultado === 'recuperacao' ? 'recuperacao' : 'codigo');
  });

  app.post('/sair', { schema: { ...tag, summary: 'Sair' } }, async (req, reply) => {
    if (req.portal) await svc.destruirSessao(app.db, req.portal.sid);
    reply.clearCookie(COOKIE_PORTAL, { path: '/' });
    return { ok: true };
  });

  app.get('/eu', { preHandler: logado, schema: { ...tag, summary: 'Quem está no portal' } }, async (req) => eu(s(req)));

  /** O que a tela de entrar mostra antes do login (o nome do portal e o contato do suporte: o WhatsApp e o e-mail — o horário
   *  de atendimento não aparece no portal, 08/12). */
  app.get('/sobre', { schema: { ...tag, summary: 'O nome do portal e o contato do suporte (antes de entrar)' } }, async () => {
    const a = await svc.lerAjustes(app.db);
    return { titulo: a.titulo, whatsapp: a.whatsapp ?? null, email: a.email || null };
  });

  app.post('/senha', { preHandler: logado, config: limite(10), schema: { ...tag, summary: 'Trocar a senha (as outras sessões caem; a equipe continua vendo a senha certa)', body: PortalTrocarSenhaSchema } },
    async (req) => {
      const u = await svc.trocarSenha(app.db, app.vault, s(req), req.body.atual, req.body.nova);
      await app.audit(req, { action: 'update', entityType: 'portal', entityId: u.id, summary: `${u.name} (login ${u.login}) trocou a própria senha do portal` });
      return { ok: true };
    });

  // ---------- o conteúdo ----------

  app.get('/inicio', { preHandler: logado, schema: { ...tag, summary: 'A página inicial: os produtos, as notícias (as três mais recentes) e os tutoriais novos' } },
    async (req) => svc.inicio(app.db, s(req)));

  // as notícias (08/12): o feed do Início, a lista inteira e a matéria
  app.get('/noticias', { preHandler: logado, schema: { ...tag, summary: 'As notícias que este cliente vê, da mais recente para a mais antiga' } },
    async (req) => svc.noticiasDoCliente(app.db, s(req)));

  app.get('/noticias/:numero', { preHandler: logado, schema: { ...tag, summary: 'Uma notícia inteira (pelo número, ou "14-o-relatorio-chegou…")', params: z.object({ numero: z.string() }) } },
    async (req) => {
      const n = numeroDoCaminho(req.params.numero);
      if (n == null) throw new AppError(404, 'Notícia não encontrada');
      return svc.noticiaDoCliente(app.db, s(req), n);
    });

  app.get('/tutoriais', {
    preHandler: logado,
    schema: {
      ...tag, summary: 'Os tutoriais que este cliente vê (busca e produto); com registrar=1, a busca enviada fica guardada para o relatório de Uso',
      querystring: z.object({ q: z.string().trim().max(200).optional(), produto: z.string().optional(), registrar: z.enum(['1', 'true']).optional() }),
    },
  }, async (req) => svc.tutoriaisDoCliente(app.db, s(req), { q: req.query.q, produto: req.query.produto, registrar: !!req.query.registrar }));

  app.get('/tutoriais/:numero', { preHandler: logado, schema: { ...tag, summary: 'Um tutorial (pelo número, ou "12-como-transferir…")', params: z.object({ numero: z.string() }) } },
    async (req) => {
      const n = numeroDoCaminho(req.params.numero);
      if (n == null) throw new NotFound('Tutorial');
      return svc.tutorialDoCliente(app.db, s(req), n);
    });

  app.post('/tutoriais/:numero/avaliacao', {
    preHandler: logado, config: limite(60),
    schema: { ...tag, summary: 'O "Isso resolveu?" de um tutorial: guarda a última resposta desta pessoa (a da equipe não conta)', params: z.object({ numero: z.string() }), body: PortalAvaliacaoSchema },
  }, async (req) => {
    const n = numeroDoCaminho(req.params.numero);
    if (n == null) throw new NotFound('Tutorial');
    await svc.avaliar(app.db, s(req), n, req.body.resolveu);
    return { ok: true };
  });

  app.get('/arquivos/:id', { preHandler: logado, schema: { ...tag, summary: 'Um arquivo de um tutorial que este cliente vê (o vídeo com Range)', params: z.object({ id: z.string() }) } },
    async (req, reply) => mandarArquivo(req, reply, await svc.arquivoParaCliente(app.db, s(req), req.params.id)));

  // ---------- os chamados, a implantação e a empresa (2.5) ----------
  // Tudo confere que a sessão é de um cliente, que os ajustes do portal ligam a parte e que o chamado é dele: o de outro
  // cliente responde 404. O que o cliente faz aqui vai para a auditoria com o nome dele e o da empresa.

  const Codigo = z.object({ codigo: z.string().trim().min(1).max(40) });

  app.get('/avisos', { preHandler: logado, schema: { ...tag, summary: 'Os avisos no ar para este cliente (a faixa no alto do portal); a equipe vê todos os que estão no ar' } },
    async (req) => avisos.vigentes(app.db, s(req)));

  // 2.6.6 (decisão 0081): a página de cada aviso, que é o link da mensagem, e a lista deles, como um blog
  app.get('/avisos/todos', { preHandler: logado, schema: { ...tag, summary: 'Todos os avisos da empresa, do mais novo ao mais antigo, com os encerrados' } },
    async (req) => avisos.todos(app.db, s(req)));

  app.get('/avisos/:codigo', { preHandler: logado, schema: { ...tag, summary: 'A página de um aviso, pelo código do link; o de outra empresa responde 404', params: Codigo } },
    async (req) => avisos.pagina(app.db, s(req), req.params.codigo));

  app.post('/avisos/:codigo/visto', { preHandler: logado, schema: { ...tag, summary: 'A pessoa leu o aviso na faixa e fechou: conta como visto (o que leva a uma notícia, não)', params: Codigo } },
    async (req, reply) => { await avisos.visto(app.db, s(req), req.params.codigo); return reply.status(204).send(null); });

  app.get('/resumo', { preHandler: logado, schema: { ...tag, summary: 'O Início: os chamados em aberto, a implantação que está andando e a empresa (cada parte nula quando desligada ou vazia)' } },
    async (req) => pc.resumo(app, s(req)));

  app.get('/chamados', { preHandler: logado, schema: { ...tag, summary: 'Os Meus chamados: os chamados da empresa (o código, o título, a situação e as mensagens)' } },
    async (req) => pc.listar(app, s(req)));

  app.get('/chamados/relatorio', {
    preHandler: logado,
    schema: { ...tag, summary: 'O relatório dos Meus chamados: os chamados da empresa no tempo, por assunto e por tipo (30 dias, 3 meses ou 12 meses)', querystring: PortalRelatorioSchema },
  }, async (req) => pc.relatorio(app, s(req), req.query.dias));

  app.get('/chamados/:codigo', { preHandler: logado, schema: { ...tag, summary: 'Um chamado da empresa: a situação e a conversa (o relato, só do que foi aberto pelo portal)', params: Codigo } },
    async (req) => pc.ler(app, s(req), req.params.codigo));

  app.post('/chamados', {
    // os prints vão junto (até 3 de 5 MB). O limite é por endereço de rede, e um escritório inteiro sai pelo mesmo: numa queda,
    // várias pessoas da mesma empresa abrem chamado ao mesmo tempo — doze em dez minutos ainda seguram um abuso
    preHandler: logado, config: limite(12, '10 minutes'), bodyLimit: 24 * 1024 * 1024,
    schema: { ...tag, summary: 'Abrir um chamado pelo portal (nasce na entrada do painel dos ajustes, com a origem "portal")', body: PortalAbrirChamadoSchema },
  }, async (req, reply) => {
    const r = await pc.abrir(app, s(req), req.body);
    await app.audit(req, { action: 'create', entityType: 'portal', entityId: r.id, summary: r.resumo });
    return reply.status(201).send({ codigo: r.codigo });
  });

  app.post('/chamados/:codigo/comentarios', {
    preHandler: logado, config: limite(30),
    schema: { ...tag, summary: 'Escrever uma mensagem num chamado ou no card da implantação (a equipe é avisada; não vira anotação)', params: Codigo, body: PortalComentarioSchema },
  }, async (req, reply) => {
    const r = await pc.comentar(app, s(req), req.params.codigo, req.body.texto);
    await app.audit(req, { action: 'create', entityType: 'portal', entityId: r.chamadoId, summary: r.resumo });
    return reply.status(201).send({ id: r.id });
  });

  app.get('/implantacao', { preHandler: logado, schema: { ...tag, summary: 'A implantação da empresa: as fases e o formulário (os campos que o cliente vê e os que ele preenche)' } },
    async (req) => pc.implantacoes(app, s(req)));

  // 2.6.3: o que o cliente manda espera a equipe conferir (aprovar, editar e aprovar, descartar); o arquivo vai até 20 MB
  app.put('/implantacao/:codigo/campos', {
    preHandler: logado, config: limite(60), bodyLimit: 30 * 1024 * 1024,
    schema: { ...tag, summary: 'Mandar respostas e arquivos para os campos que o cliente preenche: ficam esperando a equipe conferir (o campo do card não muda)', params: Codigo, body: PortalCamposSchema },
  }, async (req) => {
    const { card, feito } = await pc.preencher(app, s(req), req.params.codigo, req.body.campos, req.body.arquivos);
    if (feito?.resumo) await app.audit(req, { action: 'update', entityType: 'ticket', entityId: feito.id, summary: feito.resumo, before: feito.antes, after: feito.depois });
    return card;
  });

  app.get('/implantacao/:codigo/arquivos/:id', {
    preHandler: logado, schema: { ...tag, summary: 'Um arquivo da implantação: o de um campo que o cliente vê ou preenche, ou o que a empresa mandou; a imagem abre, o resto baixa', params: Codigo.extend({ id: z.string().min(1) }) },
  }, async (req, reply) => {
    const a = await pc.arquivoDoPortal(app, s(req), req.params.codigo, req.params.id);
    return reply.header('Content-Type', a.imagem ? a.mimeType : 'application/octet-stream').header('Content-Disposition', contentDisposition(a.imagem ? 'inline' : 'attachment', a.fileName))
      .header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=86400').send(a.buffer);
  });

  app.get('/empresa', { preHandler: logado, schema: { ...tag, summary: 'A Minha empresa: os produtos e módulos ativos, os números, os aparelhos e os contatos do cadastro (só para ler)' } },
    async (req) => pc.empresa(app, s(req)));

  // ---------- os Equipamentos (2.6) ----------
  // Os aparelhos da Ingline com a empresa. A foto e o recibo conferem que são dela: o de outra empresa responde 404.
  const Id = z.object({ id: z.string().trim().min(1).max(60) });

  app.get('/equipamentos', { preHandler: logado, schema: { ...tag, summary: 'Os Equipamentos: os aparelhos da Ingline com a empresa, por modelo (o MAC ou a série, a unidade, desde quando, como chegou) e os recibos de entrega' } },
    async (req) => pe.equipamentos(app, s(req)));

  app.get('/equipamentos/modelos/:id/foto', { preHandler: logado, schema: { ...tag, summary: 'A foto de um modelo que a empresa tem', params: Id } },
    async (req, reply) => {
      const f = await pe.fotoDoModeloParaCliente(app, s(req), req.params.id);
      return reply.header('Content-Type', f.mimeType).header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=86400')
        .header('Last-Modified', f.updatedAt.toUTCString()).send(f.buffer);
    });

  app.get('/equipamentos/recibos/:id', { preHandler: logado, schema: { ...tag, summary: 'Um recibo de entrega para a empresa: a foto abre na tela; o PDF baixa', params: Id } },
    async (req, reply) => {
      const r = await pe.reciboParaCliente(app, s(req), req.params.id);
      // como no Inventário: a foto (tipo conferido pelos bytes quando entrou, nunca SVG) abre; o PDF baixa
      return reply.header('Content-Type', r.mimeType).header('Content-Disposition', contentDisposition(r.imagem ? 'inline' : 'attachment', r.fileName))
        .header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=86400').send(r.buffer);
    });

  app.get('/logo', { preHandler: logado, schema: { ...tag, summary: 'A logo do cliente' } }, async (req, reply) => {
    const l = await svc.logoDoCliente(app.db, s(req).cliente.id);
    // a logo pode ser SVG: aberta sozinha, não roda nada
    return reply.header('Content-Type', l.mimeType).header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'").header('Cache-Control', 'private, max-age=3600').send(l.buffer);
  });

  app.get('/produtos/:id/icone', { preHandler: logado, schema: { ...tag, summary: 'O ícone de um produto (2.6.4)', params: z.object({ id: z.string().min(1) }) } }, async (req, reply) => {
    const i = await lerIcone(app.db, req.params.id);
    return reply.header('Content-Type', i.mimeType).header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'private, max-age=3600').send(i.buffer);
  });
};


export default routes;
