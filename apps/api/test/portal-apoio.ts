/**
 * Apoio aos testes do portal do cliente novo (2.5): o "navegador" do cliente (guarda o cookie do portal) e o cenário de
 * sempre — a Marina (operadora: escreve no portal, dá acesso e trabalha nos chamados), a Rita (só lê), a Clínica Aurora
 * (LinePBX com FOP2) e a Distribuidora Norte (LineChat), cada uma com uma pessoa já dentro do portal, e três tutoriais.
 * As senhas são de mentira, só destes testes.
 */
import { eq } from 'drizzle-orm';
import { newId, portalUsers, productModules, products, subscriptionModules, subscriptions, users } from '@gestor/db';
import { Session, type App } from './helpers.js';

/** Um "navegador" do cliente: guarda o cookie do portal. */
export class Cliente {
  cookie = '';
  constructor(private app: App) {}
  private guardar(res: Awaited<ReturnType<App['inject']>>) {
    const set = res.headers['set-cookie'];
    const linhas = (Array.isArray(set) ? set : set ? [set] : []).map(String);
    const minha = linhas.find((l) => l.startsWith('gestor_portal='));
    if (minha) this.cookie = minha.split(';')[0]!;
    return res;
  }
  async req(method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) {
    return this.guardar(await this.app.inject({ method, url: '/api' + url, payload: payload as any, headers: { cookie: this.cookie } }));
  }
  get(url: string) { return this.req('GET', url); }
  post(url: string, payload?: unknown) { return this.req('POST', url, payload); }
  put(url: string, payload?: unknown) { return this.req('PUT', url, payload); }
  entrar(login: string, senha: string) { return this.post('/portal/entrar', { login, senha }); }
}

export const SENHA_DA_EQUIPE = 'SenhaDeTeste!123';
export const SUP = 'painel-suporte';
export const ETAPA = { novo: 'etapa-suporte-novo', n1: 'etapa-suporte-n1', resolvido: 'etapa-suporte-resolvido', fechado: 'etapa-suporte-fechado' };

export type Cenario = {
  s: Session; operador: Session; leitor: Session;
  adminId: string; marinaId: string;
  aurora: string; norte: string;
  ids: { linepbx: string; linechat: string; fop2: string };
  /** Maria Souza, da Clínica Aurora; Joana Prado, da Distribuidora Norte; o Luan (o administrador), com o login da equipe */
  maria: Cliente; joana: Cliente; equipe: Cliente;
  mariaId: string; joanaId: string;
  /** os tutoriais publicados: o geral, o do LinePBX e o do LineChat */
  numeros: { geral: number; linepbx: number; linechat: number };
};

export async function montarCenario(app: App): Promise<Cenario> {
  const s = new Session(app);
  await s.login();
  const papeis = (await s.get('/admin/roles')).json();
  const idDe = (key: string) => papeis.find((r: any) => r.key === key).id;
  await s.post('/admin/users', { name: 'Marina Costa', email: 'marina@gestor.local', password: SENHA_DA_EQUIPE, roleId: idDe('operador') });
  await s.post('/admin/users', { name: 'Rita Leitora', email: 'rita@gestor.local', password: SENHA_DA_EQUIPE, roleId: idDe('leitor') });
  const operador = new Session(app); await operador.login('marina@gestor.local', SENHA_DA_EQUIPE);
  const leitor = new Session(app); await leitor.login('rita@gestor.local', SENHA_DA_EQUIPE);
  const [admin] = await app.db.select({ id: users.id }).from(users).where(eq(users.email, 'admin@gestor.local'));
  const [marina] = await app.db.select({ id: users.id }).from(users).where(eq(users.email, 'marina@gestor.local'));

  const aurora = (await s.post('/clients', { tradeName: 'Clínica Aurora', legalName: 'Clínica Aurora LTDA', cnpj: '11.222.333/0001-81' })).json().id as string;
  const norte = (await s.post('/clients', { tradeName: 'Distribuidora Norte', legalName: 'Norte LTDA', cnpj: '22.333.444/0001-81' })).json().id as string;
  const ps = await app.db.select({ id: products.id, code: products.code }).from(products);
  const ms = await app.db.select({ id: productModules.id, code: productModules.code, productId: productModules.productId }).from(productModules);
  const ids = {
    linepbx: ps.find((p) => p.code === 'linepbx')!.id, linechat: ps.find((p) => p.code === 'linechat')!.id,
    fop2: '',
  };
  ids.fop2 = ms.find((m) => m.productId === ids.linepbx && m.code === 'fop2')!.id;
  const subAurora = newId();
  await app.db.insert(subscriptions).values([
    { id: subAurora, clientId: aurora, productId: ids.linepbx, activatedAt: new Date('2024-01-01') },
    { id: newId(), clientId: norte, productId: ids.linechat, activatedAt: new Date('2024-01-01') },
  ]);
  await app.db.insert(subscriptionModules).values({ id: newId(), subscriptionId: subAurora, moduleId: ids.fop2, activatedAt: new Date('2024-01-01') });

  const tutorial = async (o: Record<string, unknown>) => (await operador.post('/portal-admin/tutoriais', {
    titulo: 'Como transferir uma ligação', resumo: 'Passe a ligação para outro ramal sem derrubar.', texto: '1. Aperte TRANSF.\n2. Digite o ramal.', publicar: true, ...o,
  })).json().numero as number;
  const numeros = {
    geral: await tutorial({ titulo: 'Como abrir um chamado com o suporte', texto: '1. Mande mensagem no WhatsApp do suporte.' }),
    linepbx: await tutorial({ produtoId: ids.linepbx }),
    linechat: await tutorial({ titulo: 'LineChat: responder pelo celular', produtoId: ids.linechat }),
  };

  await operador.post(`/portal-admin/clientes/${aurora}/acessos`, { nome: 'Maria Souza', login: 'maria@aurora.com.br', senha: 'Aurora2026!' });
  await operador.post(`/portal-admin/clientes/${norte}/acessos`, { nome: 'Joana Prado', login: 'joana.prado', senha: 'Norte2026!' });
  const maria = new Cliente(app); await maria.entrar('maria@aurora.com.br', 'Aurora2026!');
  const joana = new Cliente(app); await joana.entrar('joana.prado', 'Norte2026!');
  const equipe = new Cliente(app); await equipe.entrar('admin@gestor.local', SENHA_DA_EQUIPE);
  const [m] = await app.db.select({ id: portalUsers.id }).from(portalUsers).where(eq(portalUsers.login, 'maria@aurora.com.br'));
  const [j] = await app.db.select({ id: portalUsers.id }).from(portalUsers).where(eq(portalUsers.login, 'joana.prado'));
  return { s, operador, leitor, adminId: admin!.id, marinaId: marina!.id, aurora, norte, ids, maria, joana, equipe, mariaId: m!.id, joanaId: j!.id, numeros };
}

/**
 * O LineChat de mentira dos avisos (2.6.6): os números ligados, os modelos do número oficial e o envio. `enviadas`: o que "saiu";
 * `lidas`: os endereços que foram lidos; `recusa`: o número em que o WhatsApp não entrega; `foraDoAr`: a leitura responde 503.
 */
export const MODELO_DO_AVISO = {
  id: 'modelo-aviso', name: 'Aviso Ingline', types: ['CAMPAIGN'], status: 'APPROVED', archived: false, category: 'UTILITY', fileType: 'UNDEFINED', headerText: null, footerText: null,
  text: 'Prezado cliente, temos um aviso para você.\n\nAcesse o link abaixo:\n[LINK]\n\nEquipe Ingline', params: [{ name: '[LINK]', location: 'BODY', order: 1 }], interactives: [],
};
export function linechatDeMentira() {
  const l = {
    canais: [
      { id: 'canal-equipe', active: true, type: 'ZAPI_WHATSAPP', number: '5571999990000' },
      { id: 'canal-oficial', active: true, type: 'CLOUDAPI_WHATSAPP', number: '557130348350' },
      { id: 'canal-desligado', active: false, type: 'CLOUDAPI_WHATSAPP', number: '557130340000' },
    ] as Array<{ id: string; active: boolean; type: string; number: string }>,
    modelos: { 'canal-oficial': [MODELO_DO_AVISO, { ...MODELO_DO_AVISO, id: 'modelo-novo', name: 'Aviso novo', status: 'INREVISION' }] } as Record<string, unknown[]>,
    enviadas: [] as Array<{ url: string; corpo: any }>, lidas: [] as string[], recusa: null as string | null, foraDoAr: false,
  };
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') {
      l.lidas.push(url);
      if (l.foraDoAr) return new Response('manutenção', { status: 503 });
      if (url.includes('/chat/v1/channel')) return new Response(JSON.stringify(l.canais), { status: 200 });
      return new Response(JSON.stringify({ hasMorePages: false, items: l.modelos[new URL(url).searchParams.get('ChannelId') ?? ''] ?? [] }), { status: 200 });
    }
    const corpo = JSON.parse(String(init!.body));
    l.enviadas.push({ url, corpo });
    return new Response(JSON.stringify(corpo.to === l.recusa ? { status: 'FAILED', failedReason: 'Message undeliverable' } : { status: 'SENT' }), { status: 200 });
  }) as unknown as typeof fetch;
  return Object.assign(l, { fetchFn });
}
