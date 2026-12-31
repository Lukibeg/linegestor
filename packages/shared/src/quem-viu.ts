/**
 * QUEM VIU uma notícia ou um aviso do portal, e quem ainda não (Patch 2.6.6, decisão 0082). O pedido do Luan (31/12): "nas noticias eu
 * consigo ter um relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou".
 *
 * As duas listas são de **usuários do portal** (o login de cada pessoa), e não de empresas nem de contatos: "eu quero q os que n viram sejam
 * apenas os usuários que tem acesso ao portal e ainda n visualizaram", "por usuário e n por empresa". O contato sem acesso não entra: ele não
 * tem como abrir.
 *
 * O WhatsApp e o e-mail da mensagem são os do contato do cliente que é a pessoa do acesso (`acesso-contato.ts`, decisão 0083). As contas
 * daqui são as mesmas no servidor e na prévia.
 */
import { contatosDoAcesso, type AcessoDoCliente } from './acesso-contato.js';
import { contaDoEnvio, type ContaDoEnvio, type ContatoParaAviso, type VisitaNoUso } from './portal.js';

/** Quem abriu, com quantas vezes, a primeira e a última. */
export type VisitaDoAcesso = VisitaNoUso & { clienteId: string };

/** Um acesso que ainda não viu, com os contatos por onde a mensagem chega nele. */
export type AcessoQueFalta<C extends ContatoParaAviso = ContatoParaAviso> = { acesso: AcessoDoCliente; contatos: C[] };
/** Quem tem acesso ao portal e ainda não abriu. */
export function quemAindaNaoViu<C extends ContatoParaAviso>(contatos: readonly C[], acessos: readonly AcessoDoCliente[], visitas: readonly VisitaDoAcesso[]): Array<AcessoQueFalta<C>> {
  const viu = new Set(visitas.map((v) => v.login));
  return acessos.filter((a) => !viu.has(a.login)).map((acesso) => ({ acesso, contatos: contatosDoAcesso(acesso, contatos) }));
}
/** A quem a mensagem vai, quando é só para quem falta. */
export const contatosDeQuemFalta = <C extends ContatoParaAviso>(faltam: ReadonlyArray<AcessoQueFalta<C>>): C[] => [...new Set(faltam.flatMap((f) => f.contatos))];

/** Quantas pessoas viram, de quantas têm acesso. Quem viu e perdeu o acesso continua na conta. */
export function contaDeQuemViu(acessos: readonly AcessoDoCliente[], visitas: readonly VisitaDoAcesso[]): { pessoas: number; de: number } {
  const viu = new Set(visitas.map((v) => v.login));
  return { pessoas: viu.size, de: viu.size + acessos.filter((a) => !viu.has(a.login)).length };
}

/** Quem tem acesso e ainda não viu, na tela. `email` e `whatsapp`: a mensagem chega nele por ali. */
export type FaltaVer = { nome: string; login: string; cliente: string; email: boolean; whatsapp: boolean };
/** O relatório de quem viu uma notícia ou um aviso (Base dos clientes › Notícias e Avisos › Quem viu). */
export type QuemViu = {
  titulo: string;
  viram: VisitaNoUso[]; naoViram: FaltaVer[];
  /** quantos clientes há no público, e os que não têm ninguém com acesso ao portal (não entram em nenhuma das listas) */
  clientes: number; semAcesso: string[];
  /** a quantos e-mails e WhatsApps a mensagem vai: a todos os contatos do público, e só a quem ainda não viu */
  envio: { todos: ContaDoEnvio; naoViram: ContaDoEnvio };
  /** o aviso no ar que leva a isto: é ele que se manda de novo (nulo: não há, e mandar é publicar um) */
  avisoId: string | null;
};

const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR');

export function relatorioDeQuemViu(d: {
  titulo: string; clientes: ReadonlyArray<{ id: string; nome: string }>; contatos: readonly ContatoParaAviso[]; acessos: readonly AcessoDoCliente[];
  visitas: readonly VisitaDoAcesso[]; avisoId: string | null;
}): QuemViu {
  const faltam = quemAindaNaoViu(d.contatos, d.acessos, d.visitas);
  const nomeDoCliente = new Map(d.clientes.map((c) => [c.id, c.nome]));
  const comAcesso = new Set(d.acessos.map((a) => a.clienteId));
  return {
    titulo: d.titulo,
    viram: d.visitas.map(({ clienteId: _c, ...v }) => v).sort((a, b) => b.ultima.localeCompare(a.ultima) || porNome(a.nome, b.nome)),
    naoViram: faltam.map(({ acesso, contatos }) => {
      const conta = contaDoEnvio(contatos);
      return { nome: acesso.nome, login: acesso.login, cliente: nomeDoCliente.get(acesso.clienteId) ?? '—', email: conta.emails > 0, whatsapp: conta.whatsapps > 0 };
    }).sort((a, b) => porNome(a.nome, b.nome) || porNome(a.cliente, b.cliente)),
    clientes: d.clientes.length, semAcesso: d.clientes.filter((c) => !comAcesso.has(c.id)).map((c) => c.nome).sort(porNome),
    envio: { todos: contaDoEnvio(d.contatos), naoViram: contaDoEnvio(contatosDeQuemFalta(faltam)) }, avisoId: d.avisoId,
  };
}

/** Por que não há para quem mandar, pelos canais marcados (nulo: há). `so`: a mensagem é só para quem ainda não viu. */
export function semNinguemParaMandar(d: { mandarEmail: boolean; mandarWhatsapp: boolean }, conta: ContaDoEnvio, so?: { faltam: readonly unknown[]; alguemComAcesso: boolean }): string | null {
  if ((d.mandarEmail && conta.emails) || (d.mandarWhatsapp && conta.whatsapps)) return null;
  const canal = [d.mandarWhatsapp && 'WhatsApp', d.mandarEmail && 'e-mail'].filter(Boolean).join(' nem ');
  if (!so) return `Nenhum contato deste público tem ${canal} cadastrado.`;
  if (so.faltam.length) return `De quem ainda não viu, ninguém tem ${canal} cadastrado.`;
  return so.alguemComAcesso ? 'Todo mundo com acesso ao portal já viu: não há para quem mandar.' : 'Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.';
}
