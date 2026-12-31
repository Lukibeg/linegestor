/**
 * A QUEM VAI um aviso do portal, QUEM VIU e quem ainda não (Patch 2.6.6, decisões 0082 e 0084). Os pedidos do Luan (31/12): "nas noticias eu
 * consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou" e "eu quero que vá apenas
 * para quem tem o acesso ao portal por enquanto".
 *
 * Tudo aqui é de **usuários do portal** (o login de cada pessoa), e não de empresas nem de contatos. O que é só para supervisores conta só os
 * acessos marcados assim. O WhatsApp e o e-mail da mensagem são os do contato do cliente que é a pessoa do acesso (`acesso-contato.ts`,
 * decisão 0083). As contas daqui são as mesmas no servidor e na prévia.
 */
import { contatosDoAcesso, type AcessoDoCliente } from './acesso-contato.js';
import { contaDoEnvio, type ContaDoEnvio, type ContatoParaAviso, type PublicoDoAviso, type VisitaNoUso } from './portal.js';

/** Quem abriu, com quantas vezes, a primeira e a última. `supervisor`: a pessoa é supervisora hoje. */
export type VisitaDoAcesso = VisitaNoUso & { clienteId: string; supervisor?: boolean };

type Clientes = ReadonlyArray<{ id: string; nome: string }>;
/** Os clientes do público, as pessoas deles que entram (todas as que têm acesso ou só os supervisores) e os contatos desses clientes. */
export type GenteDoPublico = { clientes: Clientes; acessos: readonly AcessoDoCliente[]; contatos: readonly ContatoParaAviso[] };

const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
const loginsDe = (l: ReadonlyArray<{ login: string }>) => new Set(l.map((x) => x.login));

// ---------- a quem vai ----------

/** Dos acessos dos clientes do público, os que entram: todos ou, no que é só para supervisores, só eles. */
export const acessosDoPublico = <A extends AcessoDoCliente>(p: { soSupervisores: boolean }, acessos: readonly A[]): A[] => acessos.filter((a) => !p.soSupervisores || !!a.supervisor);

/** Os contatos por onde a mensagem chega nestas pessoas. O contato que não tem acesso ao portal não recebe. */
export const contatosDosAcessos = <C extends ContatoParaAviso>(acessos: readonly AcessoDoCliente[], contatos: readonly C[]): C[] => [...new Set(acessos.flatMap((a) => contatosDoAcesso(a, contatos)))];

/** Quem tem acesso ao portal e ainda não abriu. */
export const quemAindaNaoViu = <A extends AcessoDoCliente>(acessos: readonly A[], visitas: readonly VisitaDoAcesso[]): A[] => { const viu = loginsDe(visitas); return acessos.filter((a) => !viu.has(a.login)); };

/** Uma pessoa com acesso ao portal, na tela. `email` e `whatsapp`: a mensagem chega nela por ali. */
export type PessoaDoPublico = { nome: string; login: string; cliente: string; email: boolean; whatsapp: boolean };
/** Estas pessoas, em ordem de nome. */
function naTela(acessos: readonly AcessoDoCliente[], g: Pick<GenteDoPublico, 'clientes' | 'contatos'>): PessoaDoPublico[] {
  const cliente = new Map(g.clientes.map((c) => [c.id, c.nome]));
  return acessos.map((a) => {
    const conta = contaDoEnvio(contatosDoAcesso(a, g.contatos));
    return { nome: a.nome, login: a.login, cliente: cliente.get(a.clienteId) ?? '—', email: conta.emails > 0, whatsapp: conta.whatsapps > 0 };
  }).sort((a, b) => porNome(a.nome, b.nome) || porNome(a.cliente, b.cliente));
}
/** Os clientes do público sem ninguém entre estas pessoas. */
const deFora = (g: GenteDoPublico): string[] => { const tem = new Set(g.acessos.map((a) => a.clienteId)); return g.clientes.filter((c) => !tem.has(c.id)).map((c) => c.nome).sort(porNome); };

/**
 * A conta de a quem o aviso vai, antes de publicar: quantos clientes há no público, as pessoas deles que recebem e a quantos e-mails e
 * WhatsApps. `semAcesso`: os clientes que ficam de fora, por não ter ninguém com acesso ao portal (ou, no que é só para supervisores, nenhum
 * supervisor). Com uma novidade ligada: `jaViram`, quantas dessas pessoas já a abriram, e `naoViram`, a conta só das que ainda não.
 */
export type DestinatariosDoAviso = ContaDoEnvio & { clientes: number; pessoas: PessoaDoPublico[]; semAcesso: string[]; jaViram: number; naoViram: ContaDoEnvio | null };
/** `visitas`: quem já abriu a novidade ligada ao aviso (nulo: não há uma). */
export function contaDoPublico(g: GenteDoPublico, visitas: readonly VisitaDoAcesso[] | null): DestinatariosDoAviso {
  const faltam = visitas && quemAindaNaoViu(g.acessos, visitas);
  return {
    clientes: g.clientes.length, ...contaDoEnvio(contatosDosAcessos(g.acessos, g.contatos)), pessoas: naTela(g.acessos, g), semAcesso: deFora(g),
    jaViram: faltam ? g.acessos.length - faltam.length : 0, naoViram: faltam && contaDoEnvio(contatosDosAcessos(faltam, g.contatos)),
  };
}

type PorOnde = { mandarEmail: boolean; mandarWhatsapp: boolean };
/** A quem a mensagem vai, a conta e, se não há ninguém, por quê. `visitas`: quem já viu, para mandar só a quem falta. */
export function aQuemMandar(d: PorOnde & { soQuemNaoViu: boolean }, p: { soSupervisores: boolean }, g: GenteDoPublico, visitas: readonly VisitaDoAcesso[]): { contatos: ContatoParaAviso[]; conta: ContaDoEnvio; ninguem: string | null } {
  const faltam = d.soQuemNaoViu ? quemAindaNaoViu(g.acessos, visitas) : null;
  const contatos = contatosDosAcessos(faltam ?? g.acessos, g.contatos);
  const conta = contaDoEnvio(contatos);
  return { contatos, conta, ninguem: semNinguemParaMandar(d, conta, { pessoas: g.acessos.length, faltam: faltam && faltam.length, soSupervisores: p.soSupervisores }) };
}

/**
 * Por que não há para quem mandar, pelos canais marcados (nulo: há). `pessoas`: quantas do público têm acesso (ou são supervisoras); `faltam`:
 * quantas delas ainda não viram, quando a mensagem é só para essas (nulo: é para todas).
 */
export function semNinguemParaMandar(d: PorOnde, conta: ContaDoEnvio, p: { pessoas: number; faltam: number | null; soSupervisores: boolean }): string | null {
  if ((d.mandarEmail && conta.emails) || (d.mandarWhatsapp && conta.whatsapps)) return null;
  const canal = [d.mandarWhatsapp && 'WhatsApp', d.mandarEmail && 'e-mail'].filter(Boolean).join(' nem ');
  if (!p.pessoas) return p.soSupervisores ? 'Nenhum cliente deste público tem um supervisor ainda: não há para quem mandar.' : 'Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.';
  if (p.faltam === 0) return `${p.soSupervisores ? 'Todos os supervisores já viram' : 'Todo mundo com acesso ao portal já viu'}: não há para quem mandar.`;
  if (p.faltam) return `De quem ainda não viu, ninguém tem ${canal} cadastrado.`;
  return p.soSupervisores ? `Nenhum supervisor deste público tem ${canal} cadastrado.` : `Ninguém com acesso ao portal neste público tem ${canal} cadastrado.`;
}

// ---------- quem viu ----------

/**
 * De quem abriu a notícia, quem conta: a notícia é de todo mundo, e o aviso que leva a ela pode ser só de alguns clientes. No que é para todos
 * os clientes, quem abriu e já saiu da base continua na conta; no que é só para supervisores, contam só eles.
 */
export const visitasQueValem = <V extends VisitaDoAcesso>(p: { publico: PublicoDoAviso; soSupervisores: boolean }, clientesDoPublico: ReadonlySet<string>, visitas: readonly V[]): V[] =>
  visitas.filter((v) => (p.publico === 'todos' || clientesDoPublico.has(v.clienteId)) && (!p.soSupervisores || !!v.supervisor));

/** Quem viu um aviso: a notícia a que ele leva ou a página dele. A pessoa das duas entra uma vez só, pela notícia. */
export function visitasDoAviso(p: { publico: PublicoDoAviso; soSupervisores: boolean }, clientesDoPublico: ReadonlySet<string>, daNoticia: readonly VisitaDoAcesso[], daPagina: readonly VisitaDoAcesso[]): VisitaDoAcesso[] {
  const valem = visitasQueValem(p, clientesDoPublico, daNoticia);
  const logins = loginsDe(valem);
  return [...valem, ...daPagina.filter((v) => !logins.has(v.login) && (!p.soSupervisores || !!v.supervisor))];
}

/** Quantas pessoas viram, de quantas têm acesso. Quem viu e perdeu o acesso continua na conta. */
export function contaDeQuemViu(acessos: readonly AcessoDoCliente[], visitas: readonly VisitaDoAcesso[]): { pessoas: number; de: number } {
  const viram = loginsDe(visitas).size;
  return { pessoas: viram, de: viram + quemAindaNaoViu(acessos, visitas).length };
}

/** O relatório de quem viu uma notícia ou um aviso (Base dos clientes › Notícias e Avisos › Quem viu). */
export type QuemViu = {
  titulo: string;
  /** é só para supervisores: as listas são só deles */
  soSupervisores: boolean;
  viram: VisitaNoUso[]; naoViram: PessoaDoPublico[];
  /** quantos clientes há no público, quantas pessoas deles têm acesso hoje (ou são supervisoras) e os clientes que ficam de fora, sem nenhuma */
  clientes: number; pessoas: number; semAcesso: string[];
  /** a quantos e-mails e WhatsApps a mensagem vai: a todas as pessoas do público, e só às que ainda não viram */
  envio: { todos: ContaDoEnvio; naoViram: ContaDoEnvio };
  /** o aviso no ar que leva a isto: é ele que se manda de novo (nulo: não há, e mandar é publicar um) */
  avisoId: string | null;
};

export function relatorioDeQuemViu(d: GenteDoPublico & { titulo: string; soSupervisores: boolean; visitas: readonly VisitaDoAcesso[]; avisoId: string | null }): QuemViu {
  const faltam = quemAindaNaoViu(d.acessos, d.visitas);
  const conta = (acessos: readonly AcessoDoCliente[]) => contaDoEnvio(contatosDosAcessos(acessos, d.contatos));
  return {
    titulo: d.titulo, soSupervisores: d.soSupervisores,
    viram: d.visitas.map(({ clienteId: _c, supervisor: _s, ...v }) => v).sort((a, b) => b.ultima.localeCompare(a.ultima) || porNome(a.nome, b.nome)),
    naoViram: naTela(faltam, d), clientes: d.clientes.length, pessoas: d.acessos.length, semAcesso: deFora(d),
    envio: { todos: conta(d.acessos), naoViram: conta(faltam) }, avisoId: d.avisoId,
  };
}
