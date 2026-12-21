/**
 * A PRÉVIA DO PORTAL DO CLIENTE NOVO (Patch 2.5): os avisos (com o envio por e-mail e pelo WhatsApp), o e-mail de envio, o
 * "Isso resolveu?", as buscas e o relatório de Uso, a Minha empresa — e a ponte para os chamados (os Meus chamados, o Abrir
 * chamado, a conversa e a Implantação moram em `demo-atendimento.ts`, com as regras dos chamados).
 *
 * As mesmas regras do servidor (`portalAvisos.ts`, `portalUso.ts`, `email.ts` e as rotas do `portal.ts` e do
 * `portalAdmin.ts`), com as contas do `@gestor/shared/portal.ts`: o pedido é conferido como a rota confere, depois a sessão
 * (ou a permissão), e o que muda vai para a auditoria — o que o cliente faz pelo portal entra sem usuário do Gestor, com o nome
 * dele e o da empresa na frase.
 *
 * Nada sai de verdade: o e-mail e o WhatsApp conferem tudo como o servidor e param aí (a conta do envio fica guardada no aviso,
 * como ficaria). A conta de e-mail da prévia já vem configurada, como o WhatsApp e a IA — é um exemplo: a senha não existe
 * (só a marca de que há uma guardada).
 */
import {
  AvisoDoPortalGravarSchema, avisoValePara, destinatariosDoAviso, EmailAjustesSchema, EmailTestarSchema, faltaNoEmail, mensagemDoAvisoDoPortal, numeroDoCaminho, PortalAbrirChamadoSchema,
  PortalAvaliacaoSchema, PortalCamposSchema, PortalComentarioSchema, PortalRelatorioSchema, PortalUsoSchema, PublicoDoAvisoSchema, resumoDasBuscas, situacaoDoAviso, termoDaBusca,
  arrumarQuemNoTutorial, tutoriaisNoUso, type QuemNoTutorial,
  type AvisoDoPortal, type AvisoDoPortalGravar, type AvisoDoPortalNaEquipe, type ContatoParaAviso, type DestinatariosDoAviso, type EmailAjustesTela, type EmailGuardado, type EmpresaNoPortal,
  type EnvioDoAviso, type EnvioDoCanal, type PortalAjustes, type PublicoDoAviso, type TomDoAviso, type TutorialNoUso, type UsoDoPortal,
  equipamentosDoPortal, MODALIDADES_NO_PORTAL, type AparelhoParaOPortal, type EquipamentosNoPortal, type ModalidadeNoPortal,
} from '@gestor/shared';
import type { Api } from './index.js';
import { acessoDoPortalDemo, type SessaoDoPortalDemo } from './demo-atendimento.js';
import { ApiError } from './types.js';

// =====================================================================
//  O QUE A PRÉVIA (demo.ts) EMPRESTA AO MÓDULO
// =====================================================================

/** O pedaço do estado da prévia que o portal novo lê (o cadastro dos clientes, os acessos e os tutoriais). */
export type EstadoDoPortalDemo = {
  users: Array<{ id: string; name: string }>;
  clients: Array<{ id: string; tradeName: string; legalName: string; cnpj: string; archived: boolean; isInternal: boolean; deletedAt: string | null }>;
  products: Array<{ id: string; code: string; name: string; color: string; sortOrder: number; deletedAt: string | null }>;
  modules: Array<{ id: string; name: string }>;
  models: Array<{ id: string; name: string; categoryId: string | null; image: string | null }>;
  categories: Array<{ id: string; name: string }>;
  devices: Array<{
    id: string; modelId: string; mac: string | null; macSecondary: string | null; serialNumber: string | null; clientId: string | null; unit: string | null;
    currentModality: string | null; condition: string; deletedAt: string | null;
  }>;
  /** as movimentações do Inventário (o "desde" de cada aparelho e os recibos de entrega dos Equipamentos, 2.6) */
  movements: Array<{ id: string; modality: string; toClientId: string | null; unit: string | null; createdAt: string; items: Array<{ deviceId: string }> }>;
  recibos: Array<{ id: string; movementId: string; fileName: string; mimeType: string; conteudo: string; deletedAt: string | null }>;
  contatos: Array<{ id: string; clientId: string; nome: string; whatsapp: string | null; email: string | null; cargo: string | null; ativo: boolean }>;
  acessosPortal: Array<{ id: string; clienteId: string; nome: string; login: string; ativo: boolean; ultimoAcesso: string | null }>;
  tutoriais: Array<{ id: string; numero: number; titulo: string; produtoId: string | null; views: number; deletedAt: string | null; tipo: 'tutorial' | 'noticia' }>;
  ajustesPortal: PortalAjustes;
  audit: Array<{ id: string; action: string; entityType: string; entityId: string | null; summary: string; before: unknown; after: unknown; userName: string | null; userId: string | null; createdAt: string }>;
};

export type ContextoDoPortalDemo = {
  S: EstadoDoPortalDemo;
  id: () => string;
  wait: (ms?: number) => Promise<unknown>;
  /** a auditoria da equipe (com quem está no Gestor) */
  audit: (action: string, entityType: string, summary: string, entityId?: string | null, extra?: { before?: unknown; after?: unknown }) => void;
  requirePerm: (perm: string) => void;
  /** quem está no Gestor agora (publicou o aviso) */
  eu: () => { id: string; name: string } | null;
  /** os tutoriais e os acessos de exemplo (na primeira vez que alguém abre o portal) */
  semear: () => void;
  /** a sessão do portal, conferida a cada pedido (401 sem sessão ou com o acesso suspenso) */
  sessao: () => SessaoDoPortalDemo;
  /** o tutorial publicado que esta sessão vê, pelo número (nulo: não existe para ela) */
  tutorialVisivel: (s: SessaoDoPortalDemo, numero: number) => { id: string } | null;
  /** as assinaturas ativas do cliente (o produto, desde quando) e os módulos ativos de cada uma, na ordem do catálogo */
  assinaturasAtivas: (clienteId: string) => Array<{ produtoId: string; desde: string | null; modulos: string[] }>;
};

type AvisoRow = {
  id: string; titulo: string; texto: string | null; tom: TomDoAviso; publico: PublicoDoAviso; produtos: string[]; clientes: string[];
  desde: string; fim: string | null; ativo: boolean; mandarEmail: boolean; mandarWhatsapp: boolean; envio: EnvioDoAviso | null;
  criadoPorId: string | null; criadoEm: string; deletedAt: string | null;
};
type Publico = { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[] };
type Esquema<T> = { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } } };

const PREVIA = 'Prévia: nada foi enviado de verdade';
const WHATSAPP_NAO_PRONTO = 'O WhatsApp para o cliente não está pronto (Painéis › Ajustes › Avisos e WhatsApp): sem ele, o aviso não vai pelo WhatsApp.';
/** Quantas falhas ficam guardadas em cada canal (o resto só conta). */
const MAX_FALHAS_GUARDADAS = 100;
/** A mesma pessoa, a mesma busca, dentro deste tempo: é a página que voltou, e não outra busca. */
const BUSCA_REPETIDA_MS = 10 * 60_000;
const DIA = 86_400_000;

const bad = (mensagem: string) => new ApiError(400, mensagem);
const naoAchado = (o: string) => new ApiError(404, `${o} não encontrado`);
/** O formato do pedido conferido como a rota confere (antes da sessão e da permissão): "Dados inválidos" com a lista de campos. */
function ler<T>(esquema: Esquema<T>, v: unknown): T {
  const r = esquema.safeParse(v);
  if (!r.success) throw new ApiError(400, 'Dados inválidos', r.error.issues.map((i) => ({ field: i.path.join('.') || '(geral)', message: i.message })));
  return r.data;
}
const diasAtras = (dias: number, hora = 10, minuto = 0) => { const d = new Date(); d.setDate(d.getDate() - dias); d.setHours(hora, minuto, 0, 0); return d.toISOString(); };

export type PortalNovoDemo = {
  cliente: Pick<Api['portal'], 'avaliar' | 'avisos' | 'resumo' | 'chamados' | 'relatorioDosChamados' | 'chamado' | 'abrirChamado' | 'comentar' | 'implantacao' | 'preencher' | 'empresa' | 'equipamentos'>;
  equipe: Pick<Api['portalAdmin'], 'paineis' | 'avisos' | 'destinatariosDoAviso' | 'criarAviso' | 'atualizarAviso' | 'encerrarAviso' | 'removerAviso' | 'uso' | 'quemNoTutorial' | 'email' | 'salvarEmail' | 'testarEmail'>;
  /** guarda a busca que a pessoa do cliente enviou (a da equipe, a de uma letra só e a repetida logo em seguida não entram) */
  registrarBusca: (s: SessaoDoPortalDemo, q: string, resultados: number) => void;
  /** o que esta pessoa respondeu no "Isso resolveu?" de um tutorial (nulo: ainda não respondeu; a equipe não responde) */
  minhaAvaliacao: (s: SessaoDoPortalDemo, tutorialId: string) => boolean | null;
  /** a pessoa do cliente abriu o tutorial ou a notícia (08/12: quem viu); a equipe não conta */
  registrarVisita: (s: SessaoDoPortalDemo, tutorialId: string) => void;
};

export function criarPortalDemo(ctx: ContextoDoPortalDemo): PortalNovoDemo {
  const { S } = ctx;
  const P = {
    semeado: false,
    avisos: [] as AvisoRow[],
    /** o "Isso resolveu?": uma resposta por pessoa e tutorial (a última) */
    avaliacoes: [] as Array<{ tutorialId: string; portalUserId: string; clienteId: string; resolveu: boolean; em: string }>,
    buscas: [] as Array<{ q: string; termo: string; resultados: number; portalUserId: string; clienteId: string; em: string }>,
    /** quem viu (08/12): uma linha por pessoa e texto, com as vezes, a primeira e a última */
    visitas: [] as Array<{ tutorialId: string; portalUserId: string; clienteId: string; vezes: number; primeira: string; ultima: string }>,
    /** a conta de e-mail de exemplo (a senha não existe: só a marca de que há uma guardada) */
    email: {
      ativo: true, servidor: 'smtp.exemplo.com.br', porta: 587, seguranca: 'starttls', usuario: 'avisos@exemplo.com.br',
      remetenteNome: 'Central de ajuda Ingline', remetenteEmail: 'avisos@exemplo.com.br', ultimoTeste: null,
    } as EmailGuardado,
    temSenha: true,
  };
  const chamados = () => acessoDoPortalDemo();

  /** O que o cliente faz pelo portal vai para a auditoria sem usuário do Gestor (o nome dele e o da empresa estão na frase). */
  function auditarDoPortal(action: string, entityType: string, summary: string, entityId: string | null, extra: { before?: unknown; after?: unknown } = {}) {
    S.audit.unshift({ id: ctx.id(), action, entityType, entityId, summary, before: extra.before ?? null, after: extra.after ?? null, userName: null, userId: null, createdAt: new Date().toISOString() });
  }

  // =====================================================================
  //  OS AVISOS
  // =====================================================================

  const publicoDe = (a: AvisoRow): Publico => ({ publico: a.publico, produtos: a.produtos, clientes: a.clientes });
  const paraOCliente = (a: AvisoRow): AvisoDoPortal => ({ id: a.id, titulo: a.titulo, texto: a.texto, tom: a.tom, desde: a.desde, fim: a.fim });
  const vivos = () => { semear(); return P.avisos.filter((a) => !a.deletedAt); };
  /** Do mais novo para o mais antigo (o que entrou depois, antes, quando a hora empata). */
  const doMaisNovo = (campo: 'desde' | 'criadoEm') => (a: AvisoRow, b: AvisoRow) => b[campo].localeCompare(a[campo]) || P.avisos.indexOf(b) - P.avisos.indexOf(a);

  function paraAEquipe(a: AvisoRow): AvisoDoPortalNaEquipe {
    return {
      ...paraOCliente(a),
      publico: a.publico,
      produtos: a.produtos.map((id) => ({ id, nome: S.products.find((p) => p.id === id)?.name ?? '(produto removido)' })),
      clientes: a.clientes.map((id) => ({ id, nome: S.clients.find((c) => c.id === id)?.tradeName ?? '(cliente removido)' })),
      situacao: situacaoDoAviso({ ativo: a.ativo, fim: a.fim }),
      mandarEmail: a.mandarEmail, mandarWhatsapp: a.mandarWhatsapp, envio: a.envio ? (JSON.parse(JSON.stringify(a.envio)) as EnvioDoAviso) : null,
      criadoPor: a.criadoPorId ? S.users.find((u) => u.id === a.criadoPorId)?.name ?? null : null, criadoEm: a.criadoEm,
    };
  }
  /** O que falta em cada canal para o aviso sair por ele (nulo: pronto) — o formulário mostra antes de a pessoa marcar. */
  const canais = () => ({ email: faltaNoEmail({ ...P.email, temSenha: P.temSenha }), whatsapp: chamados().whatsapp.pronto() ? null : WHATSAPP_NAO_PRONTO });
  function avisoOu404(id: string): AvisoRow {
    const a = vivos().find((x) => x.id === id);
    if (!a) throw naoAchado('Aviso');
    return a;
  }
  /** Os produtos e os clientes escolhidos existem (fora da lixeira). */
  function conferirPublico(p: Publico) {
    if (p.publico === 'produtos' && p.produtos.some((id) => !S.products.some((x) => x.id === id && !x.deletedAt))) throw bad('Um dos produtos escolhidos não existe (ou está na lixeira).');
    if (p.publico === 'clientes' && p.clientes.some((id) => !S.clients.some((x) => x.id === id && !x.deletedAt))) throw bad('Um dos clientes escolhidos não existe (ou está na lixeira).');
  }
  /** Para quem é, numa frase (a auditoria): "todos os clientes", "quem tem LineChat", "Clínica Aurora". */
  function publicoPorExtenso(a: AvisoDoPortalNaEquipe): string {
    if (a.publico === 'todos') return 'todos os clientes';
    if (a.publico === 'produtos') return `quem tem ${a.produtos.map((p) => p.nome).join(' ou ')}`;
    return a.clientes.length <= 3 ? a.clientes.map((c) => c.nome).join(', ') : `${a.clientes.length} clientes`;
  }
  const doFormulario = (d: AvisoDoPortalGravar) => ({
    titulo: d.titulo, texto: d.texto, tom: d.tom, publico: d.publico,
    produtos: d.publico === 'produtos' ? d.produtos : [], clientes: d.publico === 'clientes' ? d.clientes : [], fim: d.fim ? new Date(d.fim).toISOString() : null,
  });

  /**
   * Os clientes do público que estão na base (fora do arquivo e da lixeira, com produto ativo; o interno não entra) e os
   * contatos deles: os da aba Contatos que estão ativos, e os logins ativos do portal que são um e-mail.
   */
  function contatosDoPublico(p: Publico): { clientes: Array<{ id: string; nome: string }>; contatos: ContatoParaAviso[] } {
    ctx.semear();
    const alvo = S.clients.filter((c) => !c.archived && !c.isInternal && !c.deletedAt)
      .map((c) => ({ id: c.id, nome: c.tradeName, produtos: ctx.assinaturasAtivas(c.id).map((x) => x.produtoId) }))
      .filter((c) => c.produtos.length && avisoValePara(p, { clienteId: c.id, produtos: c.produtos }));
    const ids = new Set(alvo.map((c) => c.id));
    const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR');
    const contatos = S.contatos.filter((x) => ids.has(x.clientId) && x.ativo).sort(porNome).map((x) => ({ clienteId: x.clientId, nome: x.nome, email: x.email, whatsapp: x.whatsapp }));
    const logins = S.acessosPortal.filter((a) => ids.has(a.clienteId) && a.ativo && a.login.includes('@')).sort(porNome).map((a) => ({ clienteId: a.clienteId, nome: a.nome, email: a.login, whatsapp: null }));
    return { clientes: alvo.map(({ id, nome }) => ({ id, nome })), contatos: [...contatos, ...logins] };
  }
  /** A conta de a quem o aviso vai, antes de publicar; `semContato`: os clientes do público sem e-mail e sem WhatsApp cadastrados. */
  function destinatarios(p: Publico): DestinatariosDoAviso {
    const { clientes, contatos } = contatosDoPublico(p);
    const d = destinatariosDoAviso(contatos);
    const comContato = new Set([...d.emails, ...d.whatsapps].map((x) => x.clienteId));
    return {
      clientes: clientes.length, emails: d.emails.length, whatsapps: d.whatsapps.length,
      semContato: clientes.filter((c) => !comContato.has(c.id)).map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }
  const guardar = (canal: EnvioDoCanal): EnvioDoCanal => ({ ...canal, falhas: canal.falhas.slice(0, MAX_FALHAS_GUARDADAS) });
  /**
   * Manda o aviso por e-mail e pelo WhatsApp (o que estiver marcado) a cada contato do público. Na prévia nada sai: a conta
   * é a mesma do servidor (quantos eram, quantos foram, quem falhou e por quê) e fica guardada no aviso.
   */
  function enviar(a: AvisoRow, quando = new Date()) {
    const d = destinatariosDoAviso(contatosDoPublico(publicoDe(a)).contatos);
    // a mensagem que iria (o assunto do e-mail e o texto do WhatsApp): na prévia, só para a conta ser a mesma
    void mensagemDoAvisoDoPortal({ titulo: a.titulo, texto: a.texto, tom: a.tom }, { portal: S.ajustesPortal.titulo, link: 'https://gestao.inglinesystems.com.br/portal' });
    const envio: EnvioDoAviso = { email: null, whatsapp: null, comecouEm: quando.toISOString(), terminouEm: null };
    if (a.mandarEmail) {
      const falta = faltaNoEmail({ ...P.email, temSenha: P.temSenha });
      envio.email = guardar({ total: d.emails.length, enviados: falta ? 0 : d.emails.length, falhas: falta ? d.emails.map((e) => ({ para: e.para, erro: falta })) : [] });
    }
    if (a.mandarWhatsapp) {
      const canal: EnvioDoCanal = { total: d.whatsapps.length, enviados: 0, falhas: [] };
      for (const w of d.whatsapps) {
        const r = chamados().whatsapp.mandar(w.para);
        if (r.ok) canal.enviados++; else canal.falhas.push({ para: w.para, erro: r.mensagem });
      }
      envio.whatsapp = guardar(canal);
    }
    envio.terminouEm = new Date(quando.getTime() + 1000 * Math.max(1, d.emails.length + d.whatsapps.length)).toISOString();
    a.envio = envio;
  }

  // =====================================================================
  //  O E-MAIL DE ENVIO
  // =====================================================================

  const emailParaTela = (): EmailAjustesTela => ({ ...P.email, temSenha: P.temSenha, falta: faltaNoEmail({ ...P.email, temSenha: P.temSenha }) });
  const semTeste = ({ ultimoTeste: _t, ...resto }: EmailAjustesTela) => resto;

  // =====================================================================
  //  O USO: o "Isso resolveu?" e as buscas
  // =====================================================================

  function registrarBusca(s: SessaoDoPortalDemo, q: string, resultados: number) {
    semear();
    if (s.equipe) return;
    const termo = termoDaBusca(q);
    if (termo.length < 2) return;
    const desde = Date.now() - BUSCA_REPETIDA_MS;
    if (P.buscas.some((b) => b.portalUserId === s.usuario.id && b.termo === termo && Date.parse(b.em) > desde)) return;
    P.buscas.push({ q: q.trim().slice(0, 200), termo: termo.slice(0, 200), resultados, portalUserId: s.usuario.id, clienteId: s.cliente.id, em: new Date().toISOString() });
  }
  function minhaAvaliacao(s: SessaoDoPortalDemo, tutorialId: string): boolean | null {
    semear();
    if (s.equipe) return null;
    return P.avaliacoes.find((a) => a.tutorialId === tutorialId && a.portalUserId === s.usuario.id)?.resolveu ?? null;
  }
  function registrarVisita(s: SessaoDoPortalDemo, tutorialId: string) {
    semear();
    if (s.equipe) return;
    const agora = new Date().toISOString();
    const ja = P.visitas.find((v) => v.tutorialId === tutorialId && v.portalUserId === s.usuario.id);
    if (ja) Object.assign(ja, { vezes: ja.vezes + 1, ultima: agora, clienteId: s.cliente.id });
    else P.visitas.push({ tutorialId, portalUserId: s.usuario.id, clienteId: s.cliente.id, vezes: 1, primeira: agora, ultima: agora });
  }
  const nomeDoProduto = (id: string | null) => (id ? S.products.find((p) => p.id === id)?.name ?? null : null);
  /** Os tutoriais (a notícia não tem "Isso resolveu?"), fora da lixeira. */
  const tutoriaisVivos = () => S.tutoriais.filter((t) => !t.deletedAt && t.tipo !== 'noticia');
  function usoDoPortal(dias: number): UsoDoPortal {
    semear();
    const desde = new Date(Date.now() - dias * DIA);
    const depois = (em: string | null) => !!em && Date.parse(em) > desde.getTime();
    const entraram = S.acessosPortal.filter((a) => depois(a.ultimoAcesso));
    // os tutoriais com resposta ou com alguém que viu no período, como o servidor
    const tutoriais: TutorialNoUso[] = tutoriaisNoUso(
      tutoriaisVivos().map((t) => ({ id: t.id, numero: t.numero, titulo: t.titulo, produto: nomeDoProduto(t.produtoId), visualizacoes: t.views })),
      P.avaliacoes.filter((a) => depois(a.em)).map((a) => ({ tutorialId: a.tutorialId, resolveu: a.resolveu })),
      P.visitas.filter((v) => depois(v.ultima)).map((v) => ({ tutorialId: v.tutorialId, portalUserId: v.portalUserId })),
    );
    return {
      dias,
      pessoasQueEntraram: entraram.length, clientesQueEntraram: new Set(entraram.map((a) => a.clienteId)).size,
      ...chamados().uso(desde),
      tutoriais,
      buscas: resumoDasBuscas(P.buscas.filter((b) => depois(b.em))),
    };
  }

  /** O detalhe de um tutorial no Uso (08/12), como o servidor: quem respondeu e quem viu, no período. */
  function quemNoTutorial(numero: number, dias: number): QuemNoTutorial {
    semear();
    const t = tutoriaisVivos().find((x) => x.numero === numero);
    if (!t) throw naoAchado('Tutorial');
    const desde = Date.now() - dias * DIA;
    const pessoa = (portalUserId: string) => {
      const a = S.acessosPortal.find((x) => x.id === portalUserId);
      const c = a ? S.clients.find((x) => x.id === a.clienteId) : undefined;
      return { nome: a?.nome ?? '—', login: a?.login ?? '—', cliente: c?.tradeName ?? '—' };
    };
    const arrumado = arrumarQuemNoTutorial(
      P.avaliacoes.filter((a) => a.tutorialId === t.id && Date.parse(a.em) > desde).map((a) => ({ ...pessoa(a.portalUserId), resolveu: a.resolveu, em: a.em })),
      P.visitas.filter((v) => v.tutorialId === t.id && Date.parse(v.ultima) > desde).map((v) => ({ ...pessoa(v.portalUserId), vezes: v.vezes, primeira: v.primeira, ultima: v.ultima })),
    );
    return { numero: t.numero, titulo: t.titulo, produto: nomeDoProduto(t.produtoId), dias, ...arrumado };
  }

  // =====================================================================
  //  OS EXEMPLOS (na primeira vez)
  // =====================================================================

  function semear() {
    if (P.semeado) return;
    P.semeado = true;
    ctx.semear();
    const idDoProduto = (code: string) => S.products.find((p) => p.code === code)?.id;
    const pbx = idDoProduto('linepbx');

    // ---- os avisos: uma manutenção no ar (para quem tem o LinePBX, com o envio) e um que já foi encerrado ----
    const sabado = new Date();
    sabado.setDate(sabado.getDate() + ((6 - sabado.getDay() + 7) % 7 || 7));
    sabado.setHours(23, 0, 0, 0);
    const manutencao: AvisoRow = {
      id: ctx.id(), titulo: 'Manutenção programada no sábado, das 22h às 23h',
      texto: 'Vamos atualizar os servidores do LinePBX. Nesse horário as ligações podem oscilar por alguns minutos. Não é preciso fazer nada.',
      tom: 'manutencao', publico: pbx ? 'produtos' : 'todos', produtos: pbx ? [pbx] : [], clientes: [], desde: diasAtras(1, 9), fim: sabado.toISOString(), ativo: true,
      mandarEmail: true, mandarWhatsapp: true, envio: null, criadoPorId: 'u3', criadoEm: diasAtras(1, 9), deletedAt: null,
    };
    // (o envio de exemplo conta como se os dois canais estivessem prontos naquela hora)
    const d = destinatariosDoAviso(contatosDoPublico(publicoDe(manutencao)).contatos);
    manutencao.envio = {
      email: { total: d.emails.length, enviados: d.emails.length, falhas: [] }, whatsapp: { total: d.whatsapps.length, enviados: d.whatsapps.length, falhas: [] },
      comecouEm: manutencao.criadoEm, terminouEm: new Date(Date.parse(manutencao.criadoEm) + 20_000).toISOString(),
    };
    P.avisos.push({
      id: ctx.id(), titulo: 'Operadora com instabilidade nas ligações para celular', texto: 'Algumas ligações para celular podiam não completar. A operadora já normalizou.',
      tom: 'atencao', publico: 'todos', produtos: [], clientes: [], desde: diasAtras(9, 14), fim: null, ativo: false,
      mandarEmail: false, mandarWhatsapp: false, envio: null, criadoPorId: 'u1', criadoEm: diasAtras(9, 14), deletedAt: null,
    }, manutencao);

    // ---- o "Isso resolveu?" e as buscas: o que o relatório de Uso mostra ----
    const acesso = (login: string) => S.acessosPortal.find((a) => a.login === login);
    const tutorial = (numero: number) => S.tutoriais.find((t) => t.numero === numero && !t.deletedAt);
    const avaliou = (login: string, numero: number, resolveu: boolean, dias: number) => {
      const a = acesso(login); const t = tutorial(numero);
      if (a && t) P.avaliacoes.push({ tutorialId: t.id, portalUserId: a.id, clienteId: a.clienteId, resolveu, em: diasAtras(dias, 11) });
    };
    const buscou = (login: string, q: string, resultados: number, dias: number) => {
      const a = acesso(login);
      if (a) P.buscas.push({ q, termo: termoDaBusca(q), resultados, portalUserId: a.id, clienteId: a.clienteId, em: diasAtras(dias, 15) });
    };
    const [maria, carlos, joana, pedro] = ['maria@clinicaaurora.com.br', 'carlos@hvaleverde.org.br', 'joana@distnorte.com.br', 'pedro@centralfarma.com.br'] as const;
    // o "Usar o seu ramal no celular" (4) é o que mais não resolve: o próximo a melhorar
    avaliou(maria, 1, true, 12); avaliou(maria, 2, true, 5); avaliou(maria, 4, false, 3); avaliou(maria, 5, false, 8);
    avaliou(carlos, 2, true, 6); avaliou(carlos, 4, false, 6); avaliou(carlos, 6, true, 15); avaliou(carlos, 8, true, 10);
    avaliou(joana, 2, true, 41); avaliou(joana, 7, false, 40); avaliou(pedro, 1, false, 95);
    // quem viu (08/12): quem respondeu também abriu, umas vezes antes; e quem só olhou
    const viu = (login: string, numero: number, vezes: number, primeira: number, ultima: number) => {
      const a = acesso(login); const t = tutorial(numero);
      if (a && t) P.visitas.push({ tutorialId: t.id, portalUserId: a.id, clienteId: a.clienteId, vezes, primeira: diasAtras(primeira, 9), ultima: diasAtras(ultima, 10, 30) });
    };
    viu(maria, 1, 2, 30, 12); viu(maria, 2, 4, 20, 5); viu(maria, 4, 3, 9, 3); viu(maria, 5, 1, 8, 8); viu(maria, 3, 2, 11, 2);
    viu(carlos, 2, 1, 6, 6); viu(carlos, 4, 2, 7, 6); viu(carlos, 6, 1, 15, 15); viu(carlos, 8, 2, 12, 10); viu(carlos, 3, 1, 4, 4);
    viu(joana, 2, 1, 41, 41); viu(joana, 7, 3, 44, 40); viu(pedro, 1, 1, 95, 95);
    // o que os clientes procuram e não acham: os próximos tutoriais a escrever
    buscou(maria, 'segunda via do boleto', 0, 2); buscou(carlos, 'Segunda via do boleto', 0, 9); buscou(joana, 'segunda via boleto', 0, 45);
    buscou(maria, 'URA de feriado', 0, 6); buscou(carlos, 'ura de feriado', 0, 20);
    buscou(maria, 'gravar ligação', 0, 4); buscou(carlos, 'gravar ligação', 1, 11);
    buscou(carlos, 'desvio de chamadas', 0, 1); buscou(joana, 'desvio de chamadas', 0, 50);
    buscou(maria, 'ramal no celular', 1, 7); buscou(carlos, 'transferir', 2, 3); buscou(maria, 'transferir', 2, 14);
    buscou(pedro, 'senha do wifi', 0, 100);
  }

  // =====================================================================
  //  A MINHA EMPRESA
  // =====================================================================

  /** A sessão é de um cliente e os ajustes do portal ligam a Minha empresa (como o `exigir` do servidor). */
  function sessaoParaAEmpresa(): SessaoDoPortalDemo {
    const s = ctx.sessao();
    if (s.equipe) throw new ApiError(403, 'Você entrou com o login da equipe: os chamados, a implantação e a empresa aparecem só para o cliente.');
    if (!S.ajustesPortal.mostrar.empresa) throw new ApiError(403, 'Esta parte do portal não está disponível. Fale com o suporte da Ingline.');
    return s;
  }
  /** O que o cadastro diz do próprio cliente — os produtos e módulos ativos, os números, os aparelhos e os contatos. */
  function empresa(s: SessaoDoPortalDemo): EmpresaNoPortal {
    const c = S.clients.find((x) => x.id === s.cliente.id && !x.deletedAt);
    if (!c) throw naoAchado('Cliente');
    const produtos = ctx.assinaturasAtivas(c.id).flatMap((a) => {
      const p = S.products.find((x) => x.id === a.produtoId);
      return p ? [{ id: p.id, nome: p.name, cor: p.color, ordem: p.sortOrder, desde: a.desde, modulos: a.modulos }] : [];
    }).sort((a, b) => a.ordem - b.ordem).map(({ ordem: _o, ...p }) => p);
    const porModelo = new Map<string, number>();
    for (const d of S.devices) {
      if (d.clientId !== c.id || d.deletedAt) continue;
      const modelo = S.models.find((m) => m.id === d.modelId)?.name ?? '—';
      porModelo.set(modelo, (porModelo.get(modelo) ?? 0) + 1);
    }
    return {
      nome: c.tradeName, razaoSocial: c.legalName || null, cnpj: c.cnpj || null,
      produtos,
      numeros: chamados().numeros(c.id),
      aparelhos: [...porModelo].map(([modelo, quantidade]) => ({ modelo, quantidade })).sort((a, b) => a.modelo.localeCompare(b.modelo, 'pt-BR')),
      contatos: S.contatos.filter((x) => x.clientId === c.id && x.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        .map((x) => ({ nome: x.nome, cargo: x.cargo, email: x.email, whatsapp: x.whatsapp })),
    };
  }

  // =====================================================================
  //  OS EQUIPAMENTOS (2.6)
  // =====================================================================

  /** A sessão é de um cliente e os ajustes do portal ligam os Equipamentos (como o `exigir` do servidor). */
  function sessaoParaOsEquipamentos(): SessaoDoPortalDemo {
    const s = ctx.sessao();
    if (s.equipe) throw new ApiError(403, 'Você entrou com o login da equipe: os chamados, a implantação e a empresa aparecem só para o cliente.');
    if (!S.ajustesPortal.mostrar.equipamentos) throw new ApiError(403, 'Esta parte do portal não está disponível. Fale com o suporte da Ingline.');
    return s;
  }
  /**
   * Os aparelhos da Ingline com a empresa, por modelo, e os recibos das entregas para ela — como o `portalEquipamentos.ts` do
   * servidor, campo a campo (sem o valor, o IP, a anotação nem o login). Aqui a foto e o recibo são o próprio arquivo.
   */
  function equipamentos(s: SessaoDoPortalDemo): EquipamentosNoPortal {
    const id = s.cliente.id;
    const meus = S.devices.filter((d) => d.clientId === id && !d.deletedAt);
    const paraEla = S.movements.filter((m) => m.toClientId === id);
    const desde = (deviceId: string) => paraEla.filter((m) => m.items.some((i) => i.deviceId === deviceId)).map((m) => m.createdAt).sort().pop() ?? null;
    const aparelhos: AparelhoParaOPortal[] = meus.map((d) => {
      const m = S.models.find((x) => x.id === d.modelId);
      return {
        id: d.id, modeloId: d.modelId, modelo: m?.name ?? '—', categoria: S.categories.find((c) => c.id === m?.categoryId)?.name ?? null, foto: m?.image ?? null,
        mac: d.mac, macSecundario: d.macSecondary, serie: d.serialNumber, unidade: d.unit, modalidade: d.currentModality, condicao: d.condition, desde: desde(d.id),
      };
    });
    const recibos = S.recibos.flatMap((r) => {
      const m = paraEla.find((x) => x.id === r.movementId);
      if (!m || r.deletedAt) return [];
      return [{
        id: r.id, nome: r.fileName, imagem: r.mimeType.startsWith('image/'), em: m.createdAt, unidade: m.unit?.trim() || null, aparelhos: m.items.length,
        modalidade: (MODALIDADES_NO_PORTAL as readonly string[]).includes(m.modality) ? (m.modality as ModalidadeNoPortal) : null,
        arquivo: r.conteudo,
      }];
    });
    return equipamentosDoPortal(aparelhos, recibos);
  }

  // =====================================================================
  //  A API (o que as telas chamam)
  // =====================================================================

  const cliente: PortalNovoDemo['cliente'] = {
    async avaliar(numero, resolveu) {
      await ctx.wait(60);
      const dados = ler(PortalAvaliacaoSchema, { resolveu });
      const s = ctx.sessao(); semear();
      const n = numeroDoCaminho(numero);
      const t = n == null ? null : ctx.tutorialVisivel(s, n);
      if (!t) throw naoAchado('Tutorial');
      // a equipe só está olhando: a resposta dela não entra na conta
      if (!s.equipe) {
        const ja = P.avaliacoes.find((a) => a.tutorialId === t.id && a.portalUserId === s.usuario.id);
        if (ja) Object.assign(ja, { resolveu: dados.resolveu, clienteId: s.cliente.id, em: new Date().toISOString() });
        else P.avaliacoes.push({ tutorialId: t.id, portalUserId: s.usuario.id, clienteId: s.cliente.id, resolveu: dados.resolveu, em: new Date().toISOString() });
      }
      return { ok: true };
    },
    /** Os avisos no ar para esta sessão. A equipe (o login do Gestor) vê todos os que estão no ar: é como ela confere a faixa. */
    async avisos() {
      await ctx.wait(40);
      const s = ctx.sessao();
      return {
        items: vivos().filter((a) => a.ativo).sort(doMaisNovo('desde'))
          .filter((a) => situacaoDoAviso({ ativo: a.ativo, fim: a.fim }) === 'no_ar')
          .filter((a) => s.equipe || avisoValePara(publicoDe(a), { clienteId: s.cliente.id, produtos: s.ativos.produtos }))
          .map(paraOCliente),
      };
    },
    async resumo() { await ctx.wait(60); return chamados().resumo(ctx.sessao()); },
    async chamados() { await ctx.wait(80); return chamados().listar(ctx.sessao()); },
    async relatorioDosChamados(dias) {
      await ctx.wait(80);
      const s = ctx.sessao();
      return chamados().relatorio(s, ler(PortalRelatorioSchema, { dias }).dias);
    },
    async chamado(codigo) { await ctx.wait(80); return chamados().ler(ctx.sessao(), codigo); },
    async abrirChamado(d) {
      await ctx.wait(220);
      const dados = ler(PortalAbrirChamadoSchema, d);
      const r = chamados().abrir(ctx.sessao(), dados);
      auditarDoPortal('create', 'portal', r.resumo, r.id);
      return { codigo: r.codigo };
    },
    async comentar(codigo, texto) {
      await ctx.wait(160);
      const dados = ler(PortalComentarioSchema, { texto });
      const r = chamados().comentar(ctx.sessao(), codigo, dados.texto);
      auditarDoPortal('create', 'portal', r.resumo, r.chamadoId);
      return { id: r.id };
    },
    async implantacao() { await ctx.wait(80); return chamados().implantacoes(ctx.sessao()); },
    async preencher(codigo, campos, arquivos = []) {
      await ctx.wait(160);
      const dados = ler(PortalCamposSchema, { campos, arquivos });
      const { card, feito } = chamados().preencher(ctx.sessao(), codigo, dados.campos, dados.arquivos);
      if (feito) auditarDoPortal('update', 'ticket', feito.resumo, feito.id, { before: feito.antes, after: feito.depois });
      return card;
    },
    async empresa() { await ctx.wait(80); return empresa(sessaoParaAEmpresa()); },
    async equipamentos() { await ctx.wait(80); return equipamentos(sessaoParaOsEquipamentos()); },
  };

  const equipe: PortalNovoDemo['equipe'] = {
    async paineis() { await ctx.wait(40); ctx.requirePerm('records.read'); return chamados().paineis(); },
    /** Os avisos (fora da lixeira): os que estão no ar primeiro, do mais novo para o mais antigo; os 200 mais recentes. */
    async avisos() {
      await ctx.wait(60); ctx.requirePerm('records.read');
      const items = vivos().sort(doMaisNovo('criadoEm')).slice(0, 200).map(paraAEquipe);
      return { items: [...items.filter((a) => a.situacao === 'no_ar'), ...items.filter((a) => a.situacao !== 'no_ar')], canais: canais() };
    },
    async destinatariosDoAviso(d) {
      await ctx.wait(60);
      const dados = ler(PublicoDoAvisoSchema, d);
      ctx.requirePerm('records.read');
      return destinatarios(dados);
    },
    /**
     * Publica o aviso: aparece no portal na hora. Com o e-mail ou o WhatsApp marcados, o canal tem de estar pronto (senão nada
     * é publicado) e o envio sai uma vez.
     */
    async criarAviso(d) {
      await ctx.wait(200);
      const dados = ler(AvisoDoPortalGravarSchema, d);
      ctx.requirePerm('portal.write'); semear();
      conferirPublico(dados);
      if (dados.mandarEmail || dados.mandarWhatsapp) {
        const falta = canais();
        if (dados.mandarEmail && falta.email) throw bad(falta.email);
        if (dados.mandarWhatsapp && falta.whatsapp) throw bad(falta.whatsapp);
      }
      const agora = new Date().toISOString();
      const a: AvisoRow = {
        id: ctx.id(), ...doFormulario(dados), desde: agora, ativo: true, mandarEmail: dados.mandarEmail, mandarWhatsapp: dados.mandarWhatsapp, envio: null,
        criadoPorId: ctx.eu()?.id ?? null, criadoEm: agora, deletedAt: null,
      };
      P.avisos.push(a);
      if (a.mandarEmail || a.mandarWhatsapp) enviar(a);
      const aviso = paraAEquipe(a);
      const envio = a.mandarEmail && a.mandarWhatsapp ? ', com envio por e-mail e pelo WhatsApp' : a.mandarEmail ? ', com envio por e-mail' : a.mandarWhatsapp ? ', com envio pelo WhatsApp' : '';
      ctx.audit('create', 'portal', `Publicou o aviso "${aviso.titulo}" no portal (${publicoPorExtenso(aviso)})${envio}`, a.id, { after: { ...dados } });
      return aviso;
    },
    /** Corrige o aviso (o título, o texto, o tom, para quem é, até quando). Não manda de novo o e-mail nem o WhatsApp. */
    async atualizarAviso(id, d) {
      await ctx.wait(160);
      const dados = ler(AvisoDoPortalGravarSchema, d);
      ctx.requirePerm('portal.write');
      const a = avisoOu404(id);
      conferirPublico(dados);
      const antes = paraAEquipe(a);
      Object.assign(a, doFormulario(dados));
      const aviso = paraAEquipe(a);
      const oQueMuda = (x: AvisoDoPortalNaEquipe) => ({ titulo: x.titulo, texto: x.texto, tom: x.tom, publico: x.publico, fim: x.fim });
      ctx.audit('update', 'portal', `Corrigiu o aviso "${aviso.titulo}" do portal`, a.id, { before: oQueMuda(antes), after: oQueMuda(aviso) });
      return aviso;
    },
    /** Encerra o aviso: sai do portal na hora (continua na lista da equipe, como encerrado). */
    async encerrarAviso(id) {
      await ctx.wait(120); ctx.requirePerm('portal.write');
      const a = avisoOu404(id);
      a.ativo = false;
      ctx.audit('update', 'portal', `Encerrou o aviso "${a.titulo}" do portal`, a.id);
      return paraAEquipe(a);
    },
    /** Manda o aviso para a lixeira: some do portal e da lista (a linha fica, marcada). */
    async removerAviso(id) {
      await ctx.wait(120); ctx.requirePerm('portal.write');
      const a = avisoOu404(id);
      a.deletedAt = new Date().toISOString();
      ctx.audit('delete', 'portal', `Mandou o aviso "${a.titulo}" do portal para a lixeira`, a.id);
      return { ok: true };
    },
    async uso(dias) {
      await ctx.wait(100);
      const dados = ler(PortalUsoSchema, dias === undefined ? {} : { dias });
      ctx.requirePerm('records.read');
      return usoDoPortal(dados.dias);
    },
    async quemNoTutorial(numero, dias) {
      await ctx.wait(80);
      const dados = ler(PortalUsoSchema, { dias });
      ctx.requirePerm('records.read');
      return quemNoTutorial(numero, dados.dias);
    },
    async email() { await ctx.wait(40); ctx.requirePerm('records.read'); return emailParaTela(); },
    /** Grava os ajustes; a senha só muda quando vem (vazia: fica a guardada) — na prévia, só a marca de que há uma. */
    async salvarEmail(d) {
      await ctx.wait(160);
      const { senha, ...resto } = ler(EmailAjustesSchema, d);
      ctx.requirePerm('admin.manage');
      const antes = emailParaTela();
      P.email = { ...resto, ultimoTeste: P.email.ultimoTeste };
      if (senha) P.temSenha = true;
      const depois = emailParaTela();
      ctx.audit('update', 'portal', `Mudou o e-mail de envio dos avisos do portal${senha ? ' (e trocou a senha)' : ''}`, null, { before: semTeste(antes), after: semTeste(depois) });
      return depois;
    },
    /** O teste confere a conta como o servidor e guarda o resultado; na prévia, o e-mail não sai. */
    async testarEmail(para) {
      await ctx.wait(260);
      ler(EmailTestarSchema, { para });
      ctx.requirePerm('admin.manage');
      const falta = faltaNoEmail({ ...P.email, temSenha: P.temSenha });
      const resultado = falta ? { ok: false, mensagem: falta } : { ok: true, mensagem: PREVIA };
      P.email = { ...P.email, ultimoTeste: { em: new Date().toISOString(), ...resultado } };
      ctx.audit('update', 'portal', `Testou o e-mail de envio dos avisos do portal: ${resultado.ok ? 'deu certo' : 'não foi'}`, null);
      return resultado;
    },
  };

  return { cliente, equipe, registrarBusca, minhaAvaliacao, registrarVisita };
}
