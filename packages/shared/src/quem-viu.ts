/**
 * QUEM VIU uma notícia ou um aviso do portal, e quem ainda não (Patch 2.6.6, decisão 0082). O pedido do Luan (31/12): "nas noticias eu
 * consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou".
 *
 * Quem abre é um acesso do portal (o login); quem recebe a mensagem é um contato do cliente. As contas daqui juntam os dois, e são as
 * mesmas no servidor, na tela e na prévia:
 *  - o contato que tem um acesso (o mesmo e-mail ou o mesmo nome, na mesma empresa) vale pelo acesso dele;
 *  - o acesso da empresa toda (o da "Recepção") vale também por quem de lá não tem um acesso seu; o de uma pessoa, só por ela;
 *  - o número e o e-mail de quem já viu não recebem de novo, nem com outro nome;
 *  - quem não recebe de novo por causa de outra pessoa aparece junto dela no relatório (`valePor`): ninguém some.
 */
import { numeroWhatsApp, paraBusca } from './formatos.js';
import { contaDoEnvio, type ContaDoEnvio, type ContatoParaAviso, type VisitaNoUso } from './portal.js';

/** Um acesso do portal: a pessoa do cliente que entra com o login dela. */
export type AcessoDoCliente = { clienteId: string; nome: string; login: string };
/** Quem abriu, com quantas vezes, a primeira e a última. */
export type VisitaDoAcesso = VisitaNoUso & { clienteId: string };

const palavras = (nome: string) => paraBusca(nome).replace(/^(dr|dra|sr|sra)\.?\s+/, '').split(/\s+/).filter(Boolean);

/** O contato e o acesso (da mesma empresa) são a mesma pessoa: o e-mail é o login, ou o nome é o mesmo. Com um dos dois só no primeiro nome, ele basta. */
export function mesmaPessoa(c: Pick<ContatoParaAviso, 'nome' | 'email'>, a: Pick<AcessoDoCliente, 'nome' | 'login'>): boolean {
  if (c.email?.trim() && paraBusca(c.email) === paraBusca(a.login)) return true;
  const [x, y] = [palavras(c.nome), palavras(a.nome)];
  if (!x.length || !y.length || x[0] !== y[0]) return false;
  return x.length === 1 || y.length === 1 || x.join(' ') === y.join(' ');
}

/** As palavras de setor: o acesso que só tem delas (ou do nome da empresa) não é de uma pessoa. */
const DE_SETOR = new Set((
  'acesso administracao administrativo atendimento callcenter central clinica comercial compras contabilidade contato diretoria empresa equipe escritorio faturamento filial financeiro geral gerencia login loja '
  + 'marketing matriz operacao operacional portal portaria producao recepcao rh secretaria setor sistema suporte supervisao ti time unidade usuario vendas de do da dos das e'
).split(' '));
/** O acesso é da empresa toda ou de um setor ("Recepção", "Financeiro", "Clínica Aurora"), e não de uma pessoa? */
export function loginDaEmpresa(a: { nome: string; cliente: string }): boolean {
  const daEmpresa = new Set(palavras(a.cliente));
  const p = palavras(a.nome);
  return p.length > 0 && p.every((x) => DE_SETOR.has(x) || daEmpresa.has(x) || /^\d+$/.test(x));
}

const emailDe = (c: ContatoParaAviso) => (c.email ?? '').trim().toLowerCase() || null;
const numeroDe = (c: ContatoParaAviso) => numeroWhatsApp(c.whatsapp) || null;

/** Separa os contatos do público entre quem já viu e quem ainda não. `por`: a visita pela qual cada um já viu. */
export function separarQuemViu<C extends ContatoParaAviso>(contatos: readonly C[], acessos: readonly AcessoDoCliente[], visitas: readonly VisitaDoAcesso[]): { viram: C[]; naoViram: C[]; por: Map<C, VisitaDoAcesso> } {
  const daCasa = (c: C) => contatos.filter((o) => o.clienteId === c.clienteId && !o.doPortal);
  const visitaDe = (c: C): VisitaDoAcesso | undefined => {
    const daEmpresa = visitas.filter((v) => v.clienteId === c.clienteId);
    const dele = daEmpresa.find((v) => mesmaPessoa(c, v));
    // tem um acesso seu, e não abriu: o da empresa não vale por ele
    if (dele || c.doPortal || acessos.some((a) => a.clienteId === c.clienteId && mesmaPessoa(c, a))) return dele;
    return daEmpresa.find((v) => loginDaEmpresa(v) && !daCasa(c).some((o) => mesmaPessoa(o, v)));
  };
  const por = new Map<C, VisitaDoAcesso>();
  for (const c of contatos) { const v = visitaDe(c); if (v) por.set(c, v); }
  // o mesmo número ou o mesmo e-mail é a mesma pessoa, com outro nome ou noutra empresa
  const jaViram = [...por];
  for (const c of contatos) {
    const [email, numero] = [emailDe(c), numeroDe(c)];
    const igual = por.has(c) ? undefined : jaViram.find(([o]) => (email && emailDe(o) === email) || (numero && numeroDe(o) === numero));
    if (igual) por.set(c, igual[1]);
  }
  return { viram: contatos.filter((c) => por.has(c)), naoViram: contatos.filter((c) => !por.has(c)), por };
}

/** Um cliente com alguém que ainda não viu. */
export type FaltaVerNoCliente = {
  clienteId: string; cliente: string;
  /** os contatos de lá que faltam (vazio: o cliente não tem contato cadastrado) */
  pessoas: string[];
  /** alguém de lá tem acesso ao portal: sem nenhum, ninguém consegue abrir */
  temAcesso: boolean;
  /** outra pessoa de lá já viu */
  outraViu: boolean;
};
/** O relatório de quem viu uma notícia ou um aviso (Base dos clientes › Notícias e Avisos › Quem viu). */
export type QuemViu = {
  titulo: string;
  /** quem abriu. `valePor`: quem não recebe de novo por causa desta pessoa (usa o acesso da empresa, ou tem o mesmo WhatsApp ou e-mail) */
  viram: Array<VisitaNoUso & { valePor: string[] }>; naoViram: FaltaVerNoCliente[];
  /** os clientes do público, os que já têm alguém que viu e quantas pessoas ainda faltam */
  clientes: number; clientesQueViram: number; pessoasQueFaltam: number;
  /** a quantos e-mails e WhatsApps a mensagem vai: a todos do público, e só a quem ainda não viu */
  envio: { todos: ContaDoEnvio; naoViram: ContaDoEnvio };
  /** o aviso no ar que leva a isto: é ele que se manda de novo (nulo: não há, e mandar é publicar um) */
  avisoId: string | null;
};

const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

export function relatorioDeQuemViu(d: {
  titulo: string; clientes: ReadonlyArray<{ id: string; nome: string }>; contatos: readonly ContatoParaAviso[]; acessos: readonly AcessoDoCliente[];
  visitas: readonly VisitaDoAcesso[]; avisoId: string | null;
}): QuemViu {
  const { naoViram, por } = separarQuemViu(d.contatos, d.acessos, d.visitas);
  const nomeDoCliente = new Map(d.clientes.map((c) => [c.id, c.nome]));
  const valePor = (v: VisitaDoAcesso) => {
    const outros = [...por].flatMap(([c, dela]) => (dela === v && !(c.clienteId === v.clienteId && mesmaPessoa(c, v)) ? [c] : []));
    return [...new Set(outros.map((c) => (c.clienteId === v.clienteId ? c.nome : `${c.nome} (${nomeDoCliente.get(c.clienteId)})`)))].sort(porNome);
  };
  const viu = new Set(d.visitas.map((v) => v.clienteId));
  const temContato = new Set(d.contatos.map((c) => c.clienteId));
  const temAcesso = new Set(d.acessos.map((a) => a.clienteId));
  const faltam = d.clientes.flatMap((c): FaltaVerNoCliente[] => {
    // quem é contato e também tem login aparece uma vez só
    const daqui = naoViram.filter((x) => x.clienteId === c.id);
    const repetida = (x: ContatoParaAviso, i: number) => daqui.some((o, j) => (x.doPortal ? !o.doPortal && mesmaPessoa(o, { nome: x.nome, login: x.email ?? '' }) : j < i && paraBusca(o.nome) === paraBusca(x.nome)));
    const pessoas = daqui.filter((x, i) => !repetida(x, i));
    if (!pessoas.length && (temContato.has(c.id) || viu.has(c.id))) return [];
    return [{ clienteId: c.id, cliente: c.nome, pessoas: pessoas.map((x) => x.nome).sort(porNome), temAcesso: temAcesso.has(c.id), outraViu: viu.has(c.id) }];
  });
  return {
    titulo: d.titulo,
    viram: d.visitas.map((v) => ({ nome: v.nome, login: v.login, cliente: v.cliente, vezes: v.vezes, primeira: v.primeira, ultima: v.ultima, valePor: valePor(v) })).sort((a, b) => b.ultima.localeCompare(a.ultima) || porNome(a.nome, b.nome)),
    naoViram: faltam.sort((a, b) => porNome(a.cliente, b.cliente)),
    clientes: d.clientes.length, clientesQueViram: d.clientes.filter((c) => viu.has(c.id)).length,
    pessoasQueFaltam: faltam.reduce((n, c) => n + c.pessoas.length, 0),
    envio: { todos: contaDoEnvio(d.contatos), naoViram: contaDoEnvio(naoViram) }, avisoId: d.avisoId,
  };
}
