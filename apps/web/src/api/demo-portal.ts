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
  AvisoDoPortalGravarSchema, acessosDoPublico, aQuemMandar, AVISOS_CHAMADOS_PADRAO, avisoValePara, avisoValeParaAPessoa, caminhoDoAviso, contaDoPublico, destinatariosDoAviso, EmailAjustesSchema, EmailTestarSchema, faltaNoEmail, numeroDoCaminho, PortalAbrirChamadoSchema,
  PortalAvaliacaoSchema, PortalCamposSchema, PortalComentarioSchema, PortalRelatorioSchema, PortalUsoSchema, PublicoDoAvisoSchema, resumoDasBuscas, situacaoDoAviso, termoDaBusca,
  arrumarQuemNoTutorial, contaDeQuemViu, loginsQueSaoEmail, MandarAvisoSchema, problemaDoAvisoPeloModelo, relatorioDeQuemViu, telefoneLegivel, visitasDoAviso, visitasQueValem,
  TestarAvisoSchema, tutoriaisNoUso,
  type GenteDoPublico, type QuemNoTutorial, type QuemViu, type ModeloDoLineChat, type VariaveisEscolhidas, type VisitaDoAcesso, type WhatsAppDoAviso,
  type AvisoDoPortal, type AvisoDoPortalGravar, type AvisoDoPortalNaEquipe, type DestinatariosDoAviso, type EmailAjustesTela, type EmailGuardado, type EmpresaNoPortal,
  type EnvioDoAviso, type EnvioDoCanal, type PaginaDoAviso, type PortalAjustes, type PublicoDoAviso, type TomDoAviso, type TutorialNoUso, type UsoDoPortal,
  equipamentosDoPortal, MODALIDADES_NO_PORTAL, type AparelhoParaOPortal, type EquipamentosNoPortal, type ModalidadeNoPortal,
} from '@gestor/shared';
import type { Api } from './index.js';
import { MODELO_DO_AVISO_DO_PORTAL } from './demo-atendimento-exemplos.js';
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
  acessosPortal: Array<{ id: string; clienteId: string; nome: string; login: string; contatoId?: string | null; supervisor?: boolean; senha: string | null; ativo: boolean; ultimoAcesso: string | null }>;
  tutoriais: Array<{ id: string; numero: number; titulo: string; produtoId: string | null; views: number; deletedAt: string | null; tipo: 'tutorial' | 'noticia'; soSupervisores?: boolean }>;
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
  /** o tutorial publicado que a sessão do portal vê, pelo número (nulo: não existe para ela) */
  tutorialVisivel: (numero: number) => { id: string } | null;
  /** a notícia ou o tutorial de um aviso, pelo id (2.6.6), esteja no ar ou não */
  novidade: (id: string) => { tipo: 'tutorial' | 'noticia'; titulo: string; caminho: string; noAr: boolean; soSupervisores: boolean } | null;
  /** as assinaturas ativas do cliente (o produto, desde quando) e os módulos ativos de cada uma, na ordem do catálogo */
  assinaturasAtivas: (clienteId: string) => Array<{ produtoId: string; desde: string | null; modulos: string[] }>;
};

/** O que fica guardado do WhatsApp de um aviso: o número, o modelo e o que foi em cada variável. */
type WhatsAppGuardado = { numero: string; modelo: ModeloDoLineChat; variaveis: VariaveisEscolhidas };
type AvisoRow = {
  /** o código da página do aviso (2.6.6); a novidade que ele leva; por onde o WhatsApp saiu; e o "Mandar um teste", que só a equipe abre */
  codigo: string; artigoId: string | null; whatsapp: WhatsAppGuardado | null; teste: boolean;
  id: string; titulo: string; texto: string | null; tom: TomDoAviso; publico: PublicoDoAviso; produtos: string[]; clientes: string[]; soSupervisores: boolean;
  desde: string; fim: string | null; ativo: boolean; mandarEmail: boolean; mandarWhatsapp: boolean; envio: EnvioDoAviso | null;
  /** os envios de antes, quando foi mandado de novo (do mais novo para o mais antigo) */
  enviosAnteriores?: EnvioDoAviso[];
  criadoPorId: string | null; criadoEm: string; deletedAt: string | null;
};
type Publico = { publico: PublicoDoAviso; produtos: readonly string[]; clientes: readonly string[]; soSupervisores: boolean };
type Formulario = AvisoDoPortalGravar & { soSupervisores: boolean };
type Esquema<T> = { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: Array<string | number>; message: string }> } } };

const PREVIA = 'Prévia: nada foi enviado de verdade';
/** O endereço do Gestão (o do link que iria na mensagem). */
const ENDERECO = 'https://gestao.inglinesystems.com.br';
const linkDoCodigo = (codigo: string) => `${ENDERECO}${caminhoDoAviso(codigo)}`;
/** O código da página: 12 letras e números sorteados, sem os que se confundem (como o servidor). */
const LETRAS_DO_CODIGO = 'abcdefghjkmnpqrstuvwxyz23456789';
const novoCodigo = () => Array.from({ length: 12 }, () => LETRAS_DO_CODIGO[Math.floor(Math.random() * LETRAS_DO_CODIGO.length)]).join('');
/** Quantas falhas ficam guardadas em cada canal (o resto só conta). */
const MAX_FALHAS_GUARDADAS = 100;
/** A mesma pessoa, a mesma busca, dentro deste tempo: é a página que voltou, e não outra busca. */
const BUSCA_REPETIDA_MS = 10 * 60_000;
const DIA = 86_400_000;

const bad = (mensagem: string) => new ApiError(400, mensagem);
const naoAchado = (o: string) => new ApiError(404, `${o} não encontrado`);
const naoTem = () => new ApiError(404, 'Este aviso saiu do ar ou não é para o seu acesso.');
/** O formato do pedido conferido como a rota confere (antes da sessão e da permissão): "Dados inválidos" com a lista de campos. */
function ler<T>(esquema: Esquema<T>, v: unknown): T {
  const r = esquema.safeParse(v);
  if (!r.success) throw new ApiError(400, 'Dados inválidos', r.error.issues.map((i) => ({ field: i.path.join('.') || '(geral)', message: i.message })));
  return r.data;
}
const diasAtras = (dias: number, hora = 10, minuto = 0) => { const d = new Date(); d.setDate(d.getDate() - dias); d.setHours(hora, minuto, 0, 0); return d.toISOString(); };

export type PortalNovoDemo = {
  cliente: Pick<Api['portal'], 'avaliar' | 'avisos' | 'resumo' | 'chamados' | 'relatorioDosChamados' | 'chamado' | 'abrirChamado' | 'comentar' | 'implantacao' | 'preencher' | 'empresa' | 'equipamentos' | 'aviso' | 'todosOsAvisos' | 'vistoNoAviso'>;
  equipe: Pick<Api['portalAdmin'], 'paineis' | 'avisos' | 'destinatariosDoAviso' | 'whatsappDoAviso' | 'testarAviso' | 'criarAviso' | 'atualizarAviso' | 'encerrarAviso' | 'removerAviso' | 'uso' | 'quemNoTutorial' | 'quemViuOArtigo' | 'quemViuOAviso' | 'mandarAviso' | 'email' | 'salvarEmail' | 'testarEmail'>;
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
    /** quem abriu a página de um aviso ou fechou a faixa dele (2.6.6) */
    visitasNosAvisos: [] as Array<{ avisoId: string; portalUserId: string; vezes: number; primeira: string; ultima: string }>,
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

  const publicoDe = (a: AvisoRow): Publico => ({ publico: a.publico, produtos: a.produtos, clientes: a.clientes, soSupervisores: a.soSupervisores });
  const novidadeDe = (a: AvisoRow) => (a.artigoId ? ctx.novidade(a.artigoId) : null);
  const doAviso = (a: AvisoRow) => ({ id: a.id, titulo: a.titulo, texto: a.texto, tom: a.tom, desde: a.desde, fim: a.fim, soSupervisores: a.soSupervisores });
  /** A novidade ligada ao aviso, para esta sessão: só com ela no ar e, na que é só para supervisores, só para quem é (e para a equipe). */
  function novidadePara(a: AvisoRow, s: SessaoDoPortalDemo) {
    const n = novidadeDe(a);
    return n?.noAr && (!n.soSupervisores || s.equipe || s.usuario.supervisor) ? n : null;
  }
  /** O aviso para quem está no portal. */
  function paraOCliente(a: AvisoRow, s: SessaoDoPortalDemo): AvisoDoPortal {
    const n = novidadePara(a, s);
    return { ...doAviso(a), caminho: caminhoDoAviso(a.codigo), artigo: n && { tipo: n.tipo, titulo: n.titulo, caminho: n.caminho } };
  }
  /** Fora da lixeira; os testes só existem pelo link. */
  const vivos = () => { semear(); return P.avisos.filter((a) => !a.deletedAt && !a.teste); };
  const situacaoDe = (a: AvisoRow) => situacaoDoAviso({ ativo: a.ativo, fim: a.fim });
  /** O aviso é para esta sessão? A equipe (o login do Gestor) vê todos: é como ela confere o que os clientes veem. */
  const vale = (a: AvisoRow, s: SessaoDoPortalDemo) => s.equipe || avisoValeParaAPessoa(publicoDe(a), { clienteId: s.cliente.id, produtos: s.ativos.produtos, supervisor: s.usuario.supervisor });
  /** Os avisos desta sessão, do mais novo para o mais antigo. */
  const daSessao = (s: SessaoDoPortalDemo) => vivos().filter((a) => vale(a, s)).sort(doMaisNovo('desde'));
  /** Do mais novo para o mais antigo (o que entrou depois, antes, quando a hora empata). */
  const doMaisNovo = (campo: 'desde' | 'criadoEm') => (a: AvisoRow, b: AvisoRow) => b[campo].localeCompare(a[campo]) || P.avisos.indexOf(b) - P.avisos.indexOf(a);

  // ---- quem viu (2.6.6, decisão 0082): como o `portalQuemViu.ts` do servidor ----
  type Vez = { portalUserId: string; vezes: number; primeira: string; ultima: string };
  function comQuem(v: Vez): VisitaDoAcesso {
    const a = S.acessosPortal.find((x) => x.id === v.portalUserId);
    return { clienteId: a?.clienteId ?? '', nome: a?.nome ?? '—', login: a?.login ?? '—', supervisor: !!a?.supervisor, cliente: S.clients.find((x) => x.id === a?.clienteId)?.tradeName ?? '—', vezes: v.vezes, primeira: v.primeira, ultima: v.ultima };
  }
  const visitasDoArtigo = (id: string | null) => (id ? P.visitas.filter((v) => v.tutorialId === id).map(comQuem) : []);
  const idsDe = (g: Pick<GenteDoPublico, 'clientes'>) => new Set(g.clientes.map((c) => c.id));
  /** Quem viu o aviso (a página dele e a notícia a que ele leva). `g`: a gente do público dele. */
  const quemViuEste = (a: AvisoRow, g: GenteDoPublico): VisitaDoAcesso[] =>
    visitasDoAviso(publicoDe(a), idsDe(g), visitasDoArtigo(a.artigoId), P.visitasNosAvisos.filter((v) => v.avisoId === a.id).map(comQuem));
  /** Uma pessoa do cliente viu o aviso; a equipe não conta. */
  function contarNoAviso(s: SessaoDoPortalDemo, a: AvisoRow) {
    if (s.equipe) return;
    const agora = new Date().toISOString();
    const ja = P.visitasNosAvisos.find((v) => v.avisoId === a.id && v.portalUserId === s.usuario.id);
    if (ja) Object.assign(ja, { vezes: ja.vezes + 1, ultima: agora });
    else P.visitasNosAvisos.push({ avisoId: a.id, portalUserId: s.usuario.id, vezes: 1, primeira: agora, ultima: agora });
  }
  /** Quantas pessoas do público com acesso ao portal (ou quantos supervisores) já viram. */
  const quantosViram = (a: AvisoRow) => { const g = genteDoPublico(publicoDe(a)); return contaDeQuemViu(g.acessos, quemViuEste(a, g)); };
  function quemViuOArtigo(numero: number): QuemViu {
    semear();
    const t = S.tutoriais.find((x) => x.numero === numero && !x.deletedAt);
    if (!t) throw naoAchado('Notícia');
    const publico: Publico = { publico: 'todos', produtos: [], clientes: [], soSupervisores: !!t.soSupervisores };
    const aviso = vivos().sort(doMaisNovo('criadoEm')).find((a) => a.artigoId === t.id && a.publico === 'todos' && a.soSupervisores === publico.soSupervisores && situacaoDe(a) === 'no_ar');
    const g = genteDoPublico(publico);
    return relatorioDeQuemViu({ titulo: t.titulo, soSupervisores: publico.soSupervisores, ...g, visitas: visitasQueValem(publico, idsDe(g), visitasDoArtigo(t.id)), avisoId: aviso?.id ?? null });
  }
  function quemViuOAviso(id: string): QuemViu {
    const a = avisoOu404(id);
    const g = genteDoPublico(publicoDe(a));
    return relatorioDeQuemViu({ titulo: a.titulo, soSupervisores: a.soSupervisores, ...g, visitas: quemViuEste(a, g), avisoId: situacaoDe(a) === 'no_ar' ? a.id : null });
  }

  function paraAEquipe(a: AvisoRow): AvisoDoPortalNaEquipe {
    const n = novidadeDe(a);
    return {
      ...doAviso(a), link: linkDoCodigo(a.codigo), artigo: n && { id: a.artigoId!, ...n },
      whatsapp: a.whatsapp ? { numero: a.whatsapp.numero, modelo: a.whatsapp.modelo.nome } : null,
      publico: a.publico,
      produtos: a.produtos.map((id) => ({ id, nome: S.products.find((p) => p.id === id)?.name ?? '(produto removido)' })),
      clientes: a.clientes.map((id) => ({ id, nome: S.clients.find((c) => c.id === id)?.tradeName ?? '(cliente removido)' })),
      situacao: situacaoDe(a),
      mandarEmail: a.mandarEmail, mandarWhatsapp: a.mandarWhatsapp, envio: a.envio ? (JSON.parse(JSON.stringify(a.envio)) as EnvioDoAviso) : null,
      enviosAnteriores: JSON.parse(JSON.stringify(a.enviosAnteriores ?? [])) as EnvioDoAviso[], viram: quantosViram(a),
      criadoPor: a.criadoPorId ? S.users.find((u) => u.id === a.criadoPorId)?.name ?? null : null, criadoEm: a.criadoEm,
    };
  }
  /** O que falta em cada canal para o aviso sair por ele (nulo: pronto) — o formulário mostra antes de a pessoa marcar. */
  const canais = () => ({ email: faltaNoEmail({ ...P.email, temSenha: P.temSenha }), whatsapp: chamados().whatsapp.falta() });
  /** A novidade ligada tem de estar no ar, e a que é só para supervisores só cabe num aviso só para eles (a que já estava no aviso fica). */
  function conferirNovidade(id: string | null, soSupervisores: boolean, antes?: AvisoRow) {
    if (!id || (id === antes?.artigoId && soSupervisores === antes.soSupervisores)) return;
    const n = ctx.novidade(id);
    if (!n?.noAr && id !== antes?.artigoId) throw bad('A novidade escolhida não está publicada no portal.');
    if (n?.soSupervisores && !soSupervisores) throw bad('Esta notícia é só para supervisores: o aviso também tem de ser só para eles.');
  }
  /** O número e o modelo escolhidos, conferidos com o que o LineChat tem (como o servidor). */
  function conferirWhatsApp(w: WhatsAppDoAviso | null, link: string): WhatsAppGuardado {
    if (!w) throw bad('Escolha o número e o modelo da mensagem do WhatsApp.');
    const n = chamados().whatsapp.numeros().find((x) => x.numero === w.numero);
    if (!n) throw bad(`O número ${telefoneLegivel(w.numero)} não está entre os oficiais ligados no LineChat.`);
    const modelo = n.modelos.find((m) => m.id === w.modeloId);
    if (!modelo) throw bad(`O modelo escolhido não está entre os aprovados do número ${telefoneLegivel(w.numero)}.`);
    const problema = problemaDoAvisoPeloModelo(modelo, w.variaveis, link);
    if (problema) throw bad(problema);
    return { numero: w.numero, modelo, variaveis: w.variaveis };
  }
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
  /** Para quem é, numa frase (a auditoria): "todos os clientes", "quem tem LineChat, só supervisores", "Clínica Aurora". */
  function publicoPorExtenso(a: AvisoDoPortalNaEquipe): string {
    const clientes = a.publico === 'todos' ? 'todos os clientes'
      : a.publico === 'produtos' ? `quem tem ${a.produtos.map((p) => p.nome).join(' ou ')}`
        : a.clientes.length <= 3 ? a.clientes.map((c) => c.nome).join(', ') : `${a.clientes.length} clientes`;
    return `${clientes}${a.soSupervisores ? ', só supervisores' : ''}`;
  }
  const doFormulario = (d: Formulario) => ({
    titulo: d.titulo, texto: d.texto, tom: d.tom, artigoId: d.artigoId, publico: d.publico, soSupervisores: d.soSupervisores,
    produtos: d.publico === 'produtos' ? d.produtos : [], clientes: d.publico === 'clientes' ? d.clientes : [], fim: d.fim ? new Date(d.fim).toISOString() : null,
  });

  /**
   * Os clientes do público que estão na base (fora do arquivo e da lixeira, com produto ativo; o interno não entra), as pessoas deles com
   * acesso ao portal (ou só os supervisores) e os contatos deles, com os logins que são um e-mail.
   */
  function genteDoPublico(p: Publico): GenteDoPublico {
    ctx.semear();
    const alvo = S.clients.filter((c) => !c.archived && !c.isInternal && !c.deletedAt)
      .map((c) => ({ id: c.id, nome: c.tradeName, produtos: ctx.assinaturasAtivas(c.id).map((x) => x.produtoId) }))
      .filter((c) => c.produtos.length && avisoValePara(p, { clienteId: c.id, produtos: c.produtos }));
    const ids = new Set(alvo.map((c) => c.id));
    const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, 'pt-BR');
    const contatos = S.contatos.filter((x) => ids.has(x.clientId) && x.ativo).sort(porNome).map((x) => ({ id: x.id, clienteId: x.clientId, nome: x.nome, email: x.email, whatsapp: x.whatsapp }));
    const acessos = S.acessosPortal.filter((a) => ids.has(a.clienteId) && a.ativo && a.senha).sort(porNome).map((a) => ({ clienteId: a.clienteId, nome: a.nome, login: a.login, contatoId: a.contatoId, supervisor: !!a.supervisor }));
    return { clientes: alvo.map(({ id, nome }) => ({ id, nome })), contatos: [...contatos, ...loginsQueSaoEmail(acessos)], acessos: acessosDoPublico(p, acessos) };
  }
  /** Quantas mensagens saem pelos canais marcados. */
  const quantasMensagens = (d: { mandarEmail: boolean; mandarWhatsapp: boolean }, c: { emails: number; whatsapps: number }) => (d.mandarEmail ? c.emails : 0) + (d.mandarWhatsapp ? c.whatsapps : 0);
  const porOnde = (d: { mandarEmail: boolean; mandarWhatsapp: boolean }) => (d.mandarEmail && d.mandarWhatsapp ? 'por e-mail e pelo WhatsApp' : d.mandarEmail ? 'por e-mail' : 'pelo WhatsApp');
  /** O canal marcado tem de estar pronto (o motivo vem escrito). */
  function conferirCanais(d: { mandarEmail: boolean; mandarWhatsapp: boolean }) {
    const falta = canais();
    if (d.mandarEmail && falta.email) throw bad(falta.email);
    if (d.mandarWhatsapp && falta.whatsapp) throw bad(falta.whatsapp);
  }
  /** A conta de a quem o aviso vai, antes de publicar. Com uma notícia ligada, também a de quem já a abriu e a de quem falta. */
  const destinatarios = (p: Publico & { artigoId: string | null }): DestinatariosDoAviso => contaDoPublico(genteDoPublico(p), p.artigoId ? visitasDoArtigo(p.artigoId) : null);
  const guardar = (canal: EnvioDoCanal): EnvioDoCanal => ({ ...canal, falhas: canal.falhas.slice(0, MAX_FALHAS_GUARDADAS) });
  /**
   * Manda o aviso por e-mail e pelo WhatsApp (o que estiver marcado) a cada pessoa do público com acesso ao portal, ou só a quem ainda não viu. Na prévia
   * nada sai: a conta é a mesma do servidor (quantos eram, quantos foram, quem falhou e por quê) e fica guardada no aviso.
   */
  function enviar(a: AvisoRow, como: Pick<EnvioDoAviso, 'soQuemNaoViu' | 'por'> = {}, quando = new Date()) {
    const g = genteDoPublico(publicoDe(a));
    const d = destinatariosDoAviso(aQuemMandar({ soQuemNaoViu: !!como.soQuemNaoViu, mandarEmail: a.mandarEmail, mandarWhatsapp: a.mandarWhatsapp }, a, g, quemViuEste(a, g)).contatos);
    const envio: EnvioDoAviso = { email: null, whatsapp: null, comecouEm: quando.toISOString(), terminouEm: null, ...como };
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
    // (o link dos exemplos não muda: aberto noutra aba, onde a prévia começa do zero, ele continua valendo)
    const peloExemplo: WhatsAppGuardado = { numero: AVISOS_CHAMADOS_PADRAO.numeroCliente, modelo: MODELO_DO_AVISO_DO_PORTAL, variaveis: { NOME: '{nome}', TITULO: '{titulo}', LINK: '{link}' } };
    const manutencao: AvisoRow = {
      codigo: 'sb4kq9wz7mnt', artigoId: null, whatsapp: peloExemplo, teste: false,
      id: ctx.id(), titulo: 'Manutenção programada no sábado, das 22h às 23h',
      texto: 'Vamos atualizar os servidores do LinePBX. Nesse horário as ligações podem oscilar por alguns minutos. Não é preciso fazer nada.',
      tom: 'manutencao', publico: pbx ? 'produtos' : 'todos', produtos: pbx ? [pbx] : [], clientes: [], soSupervisores: false, desde: diasAtras(1, 9), fim: sabado.toISOString(), ativo: true,
      mandarEmail: true, mandarWhatsapp: true, envio: null, criadoPorId: 'u3', criadoEm: diasAtras(1, 9), deletedAt: null,
    };
    // o do fim de ano leva a uma notícia (2.6.6): o link cai na matéria inteira
    const fimDeAno: AvisoRow = {
      codigo: 'fd7m3kx9anqw', artigoId: S.tutoriais.find((t) => t.tipo === 'noticia' && t.titulo === 'Atendimento no fim de ano' && !t.deletedAt)?.id ?? null, whatsapp: peloExemplo, teste: false,
      id: ctx.id(), titulo: 'Como atendemos no fim de ano', texto: null, tom: 'info', publico: 'todos', produtos: [], clientes: [], soSupervisores: false, desde: diasAtras(5, 10), fim: null, ativo: true,
      mandarEmail: false, mandarWhatsapp: true, envio: null, criadoPorId: 'u3', criadoEm: diasAtras(5, 10), deletedAt: null,
    };
    // um só para os supervisores (2.6.6): a Maria, da Clínica Aurora, vê; a Recepção, da mesma empresa, não
    const treinamento: AvisoRow = {
      codigo: 'tr5nk8vc2jhe', artigoId: null, whatsapp: peloExemplo, teste: false,
      id: ctx.id(), titulo: 'Treinamento dos supervisores: os relatórios', texto: 'Na quarta, às 10h, por vídeo: como acompanhar a equipe e tirar os relatórios. O convite vai pelo WhatsApp.',
      tom: 'info', publico: 'todos', produtos: [], clientes: [], soSupervisores: true, desde: diasAtras(2, 14), fim: null, ativo: true,
      mandarEmail: false, mandarWhatsapp: true, envio: null, criadoPorId: 'u3', criadoEm: diasAtras(2, 14), deletedAt: null,
    };
    // (o envio de exemplo conta como se os canais estivessem prontos naquela hora)
    for (const a of [manutencao, fimDeAno, treinamento]) {
      const d = destinatariosDoAviso(aQuemMandar({ soQuemNaoViu: false, mandarEmail: a.mandarEmail, mandarWhatsapp: a.mandarWhatsapp }, a, genteDoPublico(publicoDe(a)), []).contatos);
      a.envio = {
        email: a.mandarEmail ? { total: d.emails.length, enviados: d.emails.length, falhas: [] } : null, whatsapp: { total: d.whatsapps.length, enviados: d.whatsapps.length, falhas: [] },
        comecouEm: a.criadoEm, terminouEm: new Date(Date.parse(a.criadoEm) + 20_000).toISOString(),
      };
    }
    P.avisos.push({
      codigo: 'pr8hv2cy5gde', artigoId: null, whatsapp: null, teste: false,
      id: ctx.id(), titulo: 'Operadora com instabilidade nas ligações para celular', texto: 'Algumas ligações para celular podiam não completar. A operadora já normalizou.',
      tom: 'atencao', publico: 'todos', produtos: [], clientes: [], soSupervisores: false, desde: diasAtras(9, 14), fim: null, ativo: false,
      mandarEmail: false, mandarWhatsapp: false, envio: null, criadoPorId: 'u1', criadoEm: diasAtras(9, 14), deletedAt: null,
    }, fimDeAno, treinamento, manutencao);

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
    // e quem abriu as notícias e o aviso da manutenção (2.6.6)
    const noticia = (titulo: string) => S.tutoriais.find((t) => t.tipo === 'noticia' && t.titulo === titulo)?.numero ?? 0;
    viu(maria, noticia('O relatório chegou aos Meus chamados'), 2, 1, 1);
    viu(maria, noticia('Atendimento no fim de ano'), 1, 5, 5); viu(carlos, noticia('Atendimento no fim de ano'), 2, 4, 1); viu('patricia.gomes', noticia('Atendimento no fim de ano'), 1, 3, 3);
    viu(maria, noticia('LinePBX: a URA ficou mais rápida'), 1, 11, 11); viu(carlos, noticia('LinePBX: a URA ficou mais rápida'), 1, 9, 9);
    const daMaria = acesso(maria);
    if (daMaria) P.visitasNosAvisos.push(
      { avisoId: manutencao.id, portalUserId: daMaria.id, vezes: 1, primeira: diasAtras(1, 11), ultima: diasAtras(1, 11) }, { avisoId: treinamento.id, portalUserId: daMaria.id, vezes: 2, primeira: diasAtras(2, 15), ultima: diasAtras(1, 9) },
    );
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
      const t = n == null ? null : ctx.tutorialVisivel(n);
      if (!t) throw naoAchado('Tutorial');
      // a equipe só está olhando: a resposta dela não entra na conta
      if (!s.equipe) {
        const ja = P.avaliacoes.find((a) => a.tutorialId === t.id && a.portalUserId === s.usuario.id);
        if (ja) Object.assign(ja, { resolveu: dados.resolveu, clienteId: s.cliente.id, em: new Date().toISOString() });
        else P.avaliacoes.push({ tutorialId: t.id, portalUserId: s.usuario.id, clienteId: s.cliente.id, resolveu: dados.resolveu, em: new Date().toISOString() });
      }
      return { ok: true };
    },
    /** Os avisos no ar para esta sessão: a faixa do alto do portal. */
    async avisos() {
      await ctx.wait(40);
      const s = ctx.sessao();
      return { items: daSessao(s).filter((a) => situacaoDe(a) === 'no_ar').map((a) => paraOCliente(a, s)) };
    },
    /** A lista dos avisos (2.6.6), como a de um blog: os da empresa, os encerrados também. */
    async todosOsAvisos() {
      await ctx.wait(60);
      const s = ctx.sessao();
      return { items: daSessao(s).slice(0, 100).map((a) => ({ ...paraOCliente(a, s), situacao: situacaoDe(a), teste: false })) };
    },
    /** A página de um aviso (2.6.6), que é o link da mensagem. O que não é para este acesso e o da lixeira respondem igual; o teste, só a equipe abre. */
    async aviso(codigo): Promise<PaginaDoAviso> {
      await ctx.wait(70);
      const s = ctx.sessao(); semear();
      const a = P.avisos.find((x) => x.codigo === codigo && !x.deletedAt);
      if (!a || !(a.teste ? s.equipe : vale(a, s))) throw naoTem();
      if (!a.teste) contarNoAviso(s, a);
      return { ...paraOCliente(a, s), situacao: a.teste ? 'no_ar' : situacaoDe(a), teste: a.teste };
    },
    /** A pessoa leu na faixa e fechou: também viu (2.6.6). No aviso que leva a uma notícia, não: fechar a faixa não é ler a notícia. */
    async vistoNoAviso(codigo) {
      await ctx.wait(30);
      const s = ctx.sessao();
      const a = vivos().find((x) => x.codigo === codigo);
      if (!a || !vale(a, s)) throw naoTem();
      if (!novidadePara(a, s)) contarNoAviso(s, a);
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
    /** O número oficial e os modelos dele, para escolher (2.6.6), e a escolha do último aviso (ou teste). */
    async whatsappDoAviso() {
      await ctx.wait(300);
      ctx.requirePerm('portal.write'); semear();
      const falta = chamados().whatsapp.falta();
      const ultimo = [...P.avisos].sort(doMaisNovo('criadoEm')).find((a) => a.whatsapp)?.whatsapp;
      return {
        falta, numeros: falta ? [] : chamados().whatsapp.numeros(),
        escolha: ultimo ? { numero: ultimo.numero, modeloId: ultimo.modelo.id, variaveis: { ...ultimo.variaveis } } : null, linkDeExemplo: linkDoCodigo('exemplo'),
      };
    },
    /** Manda o aviso que está sendo escrito para um WhatsApp só (na prévia, nada sai); o link dele abre para a equipe. */
    async testarAviso(d) {
      await ctx.wait(500);
      const dados = ler(TestarAvisoSchema, d);
      ctx.requirePerm('portal.write'); semear();
      // o teste vai para um número só, da equipe: a notícia só para supervisores também pode ir nele
      conferirNovidade(dados.artigoId, true);
      const falta = chamados().whatsapp.falta();
      if (falta) throw bad(falta);
      const codigo = novoCodigo();
      const agora = new Date().toISOString();
      const a: AvisoRow = {
        codigo, artigoId: dados.artigoId, whatsapp: conferirWhatsApp(dados.whatsapp, linkDoCodigo(codigo)), teste: true,
        id: ctx.id(), titulo: dados.titulo, texto: dados.texto, tom: dados.tom, publico: 'todos', produtos: [], clientes: [], soSupervisores: false, desde: agora, fim: null, ativo: false,
        mandarEmail: false, mandarWhatsapp: true, envio: null, criadoPorId: ctx.eu()?.id ?? null, criadoEm: agora, deletedAt: null,
      };
      P.avisos.push(a);
      const r = chamados().whatsapp.mandar(dados.para);
      ctx.audit('create', 'portal', `Mandou um teste do aviso "${a.titulo}" para ${telefoneLegivel(dados.para)}${r.ok ? '' : ' (não saiu)'}`, a.id);
      return { ok: r.ok, mensagem: r.mensagem, link: linkDoCodigo(codigo) };
    },
    /**
     * Publica o aviso: aparece no portal na hora. Com o e-mail ou o WhatsApp marcados, o canal tem de estar pronto e tem de haver a quem
     * mandar (senão nada é publicado), e o envio sai uma vez.
     */
    async criarAviso(d) {
      await ctx.wait(200);
      const pedido = ler(AvisoDoPortalGravarSchema, d);
      ctx.requirePerm('portal.write'); semear();
      const dados: Formulario = { ...pedido, soSupervisores: pedido.soSupervisores ?? false, soQuemNaoViu: pedido.soQuemNaoViu && !!pedido.artigoId };
      conferirPublico(dados);
      conferirNovidade(dados.artigoId, dados.soSupervisores);
      conferirCanais(dados);
      const { soQuemNaoViu } = dados;
      if (dados.mandarEmail || dados.mandarWhatsapp) { const { ninguem } = aQuemMandar(dados, dados, genteDoPublico(dados), visitasDoArtigo(dados.artigoId)); if (ninguem) throw bad(ninguem); }
      const agora = new Date().toISOString();
      const codigo = novoCodigo();
      const a: AvisoRow = {
        codigo, whatsapp: dados.mandarWhatsapp ? conferirWhatsApp(dados.whatsapp, linkDoCodigo(codigo)) : null, teste: false,
        id: ctx.id(), ...doFormulario(dados), desde: agora, ativo: true, mandarEmail: dados.mandarEmail, mandarWhatsapp: dados.mandarWhatsapp, envio: null,
        criadoPorId: ctx.eu()?.id ?? null, criadoEm: agora, deletedAt: null,
      };
      P.avisos.push(a);
      if (a.mandarEmail || a.mandarWhatsapp) enviar(a, soQuemNaoViu ? { soQuemNaoViu } : {});
      const aviso = paraAEquipe(a);
      const envio = a.mandarEmail || a.mandarWhatsapp ? `, com envio ${porOnde(a)}${soQuemNaoViu ? ' só para quem ainda não viu' : ''}` : '';
      ctx.audit('create', 'portal', `Publicou o aviso "${aviso.titulo}" no portal (${publicoPorExtenso(aviso)})${envio}`, a.id, { after: { ...dados } });
      return aviso;
    },
    /** Corrige o aviso (o título, o texto, o tom, para quem é, até quando, o que o link abre). Não manda de novo o e-mail nem o WhatsApp. */
    async atualizarAviso(id, d) {
      await ctx.wait(160);
      const pedido = ler(AvisoDoPortalGravarSchema, d);
      ctx.requirePerm('portal.write');
      const a = avisoOu404(id);
      const dados: Formulario = { ...pedido, soSupervisores: pedido.soSupervisores ?? a.soSupervisores };
      conferirPublico(dados);
      conferirNovidade(dados.artigoId, dados.soSupervisores, a);
      const antes = paraAEquipe(a);
      Object.assign(a, doFormulario(dados));
      const aviso = paraAEquipe(a);
      const oQueMuda = (x: AvisoDoPortalNaEquipe) => ({ titulo: x.titulo, texto: x.texto, tom: x.tom, publico: x.publico, soSupervisores: x.soSupervisores, fim: x.fim, novidade: x.artigo?.titulo ?? null });
      ctx.audit('update', 'portal', `Corrigiu o aviso "${aviso.titulo}" do portal`, a.id, { before: oQueMuda(antes), after: oQueMuda(aviso) });
      return aviso;
    },
    async quemViuOArtigo(numero) { await ctx.wait(80); ctx.requirePerm('records.read'); return quemViuOArtigo(numero); },
    async quemViuOAviso(id) { await ctx.wait(80); ctx.requirePerm('records.read'); return quemViuOAviso(id); },
    /** Manda de novo o aviso que está no ar, com o mesmo link (2.6.6): só para quem ainda não viu, ou para todos os que têm acesso. O envio de antes fica guardado. */
    async mandarAviso(id, d) {
      await ctx.wait(220);
      const dados = ler(MandarAvisoSchema, d);
      ctx.requirePerm('portal.write');
      const a = avisoOu404(id);
      if (situacaoDe(a) !== 'no_ar') throw bad('Este aviso já saiu do ar: publique outro para mandar.');
      conferirCanais(dados);
      const g = genteDoPublico(publicoDe(a));
      const { conta, ninguem } = aQuemMandar(dados, a, g, quemViuEste(a, g));
      if (ninguem) throw bad(ninguem);
      const quantas = quantasMensagens(dados, conta);
      const whatsapp = dados.mandarWhatsapp ? conferirWhatsApp(dados.whatsapp, linkDoCodigo(a.codigo)) : null;
      if (a.envio) a.enviosAnteriores = [a.envio, ...(a.enviosAnteriores ?? [])];
      Object.assign(a, { mandarEmail: dados.mandarEmail, mandarWhatsapp: dados.mandarWhatsapp, whatsapp: whatsapp ?? a.whatsapp });
      enviar(a, { soQuemNaoViu: dados.soQuemNaoViu, por: ctx.eu()?.name ?? null });
      ctx.audit('update', 'portal', `Mandou de novo o aviso "${a.titulo}" ${porOnde(dados)}, ${dados.soQuemNaoViu ? 'só para quem ainda não viu' : 'para todos'} (${quantas} ${quantas === 1 ? 'mensagem' : 'mensagens'})`, a.id);
      return paraAEquipe(a);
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
