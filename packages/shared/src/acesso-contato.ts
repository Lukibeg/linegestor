/**
 * O ACESSO AO PORTAL E O CONTATO DELE (Patch 2.6.6, decisão 0083). O Luan, 31/12: "no caso como vamos fazer essa questão dos avisos, todos
 * os acesso na hora de cadastrar vamos ter que colocar o o email e o whatsapp".
 *
 * O acesso é ligado a um contato do cliente, e o WhatsApp e o e-mail da pessoa ficam só lá (a aba Contatos): trocou num lugar, vale no outro.
 * O acesso de antes, que ainda não foi ligado, continua achando o contato pelo e-mail (quando é o login) ou pelo nome.
 *
 * As contas daqui são as mesmas na tela (o que ela diz que vai acontecer), no servidor e na prévia.
 */
import { paraBusca } from './formatos.js';
import type { ContatoNoAcesso, ContatoParaAviso } from './portal.js';

/**
 * Um acesso do portal: a pessoa do cliente que entra com o login dela. `contatoId`: o contato do cliente que é ela. `supervisor` (decisão
 * 0084): recebe e vê também o que é só para os supervisores.
 */
export type AcessoDoCliente = { clienteId: string; nome: string; login: string; contatoId?: string | null; supervisor?: boolean };

const palavras = (nome: string) => paraBusca(nome).replace(/^(dra?|sra?|eng)\.?\s+/, '').split(/\s+/).filter(Boolean);
const mesmoEmail = (a: string, b: string) => paraBusca(a) === paraBusca(b);

/** O login que é um e-mail recebe por ele também. */
export const loginsQueSaoEmail = (acessos: readonly AcessoDoCliente[]): ContatoParaAviso[] =>
  acessos.filter((a) => a.login.includes('@')).map((a) => ({ clienteId: a.clienteId, nome: a.nome, email: a.login, whatsapp: null, doPortal: true }));

/**
 * Os contatos que são a pessoa deste acesso, na empresa dela. O contato ligado vale sozinho. Sem ligação, ou com o contato desativado: os do
 * mesmo e-mail (que é o login) e os do mesmo nome; sem um nome igual, o primeiro e o último; sem isso, só o primeiro, quando um dos dois está
 * cadastrado só com ele. O login que é um e-mail só entra quando nenhum deles tem e-mail: a pessoa recebe uma mensagem só.
 */
export function contatosDoAcesso<C extends ContatoParaAviso>(a: AcessoDoCliente, contatos: readonly C[]): C[] {
  const daEmpresa = contatos.filter((c) => c.clienteId === a.clienteId);
  const doEmail = daEmpresa.filter((c) => c.email?.trim() && mesmoEmail(c.email, a.login));
  const comOLogin = (dele: C[]) => (dele.some((c) => c.email) ? dele : [...dele, ...doEmail.filter((c) => c.doPortal)]);
  const ligado = a.contatoId ? daEmpresa.find((c) => c.id === a.contatoId) : undefined;
  if (ligado) return comOLogin([ligado]);
  const nome = palavras(a.nome);
  const parecido: Array<(outro: string[]) => boolean> = [
    (x) => x.join(' ') === nome.join(' '),
    (x) => x.length > 1 && nome.length > 1 && x[0] === nome[0] && x.at(-1) === nome.at(-1),
    (x) => (x.length === 1 || nome.length === 1) && x[0] === nome[0],
  ];
  const outros = nome.length ? daEmpresa.filter((c) => !c.doPortal && !doEmail.includes(c) && palavras(c.nome).length) : [];
  const doNome = parecido.map((e) => outros.filter((c) => e(palavras(c.nome)))).find((l) => l.length) ?? [];
  return comOLogin([...doEmail.filter((c) => !c.doPortal), ...doNome]);
}

/** Para onde vai a mensagem de um acesso: o contato que é a pessoa, o WhatsApp e o e-mail (nulo: não recebe por ali). */
export type OndeChega = { contato: { id: string; nome: string } | null; whatsapp: string | null; email: string | null };
export function ondeChega(a: AcessoDoCliente, contatos: ReadonlyArray<ContatoParaAviso & { id: string }>): OndeChega {
  const dele = contatosDoAcesso(a, contatos);
  const contato = dele[0];
  return {
    contato: contato ? { id: contato.id, nome: contato.nome } : null,
    whatsapp: dele.find((c) => c.whatsapp)?.whatsapp ?? null,
    email: dele.find((c) => c.email)?.email ?? (a.login.includes('@') ? a.login : null),
  };
}

// ---------- o que acontece nos Contatos quando o acesso é salvo ----------

/** Um contato ativo do cliente. */
export type ContatoDoCadastro = { id: string; nome: string; whatsapp: string | null; email: string | null };
/** O que se escreveu da pessoa no Dar acesso ou no Corrigir. `id`: ela foi escolhida na lista dos Contatos. */
export type PessoaDoAcesso = ContatoNoAcesso & { nome: string };
/**
 * `nada`: só o nome, e ninguém com ele nos Contatos (o acesso fica sem contato). `cria`: a pessoa entra nos Contatos. `liga`: ela já está lá
 * (`escolhido`: foi escolhida na lista; senão, achada pelo WhatsApp ou pelo nome); `muda` e `fica`: o que troca no contato e como ele fica.
 */
export type ContatoDoAcesso<C extends ContatoDoCadastro = ContatoDoCadastro> =
  | { faz: 'nada' } | { faz: 'cria' } | { erro: string }
  | { faz: 'liga'; contato: C; muda: Array<'whatsapp' | 'email'>; fica: { whatsapp: string | null; email: string | null }; escolhido: boolean };

/** Um e-mail ou um telefone escrito não briga com o do contato: um dos dois não tem, ou são iguais. */
const combina = (escrito: string | null, tem: string | null) => !escrito || !tem || mesmoEmail(escrito, tem);

export function contatoDoAcesso<C extends ContatoDoCadastro>(p: PessoaDoAcesso, contatos: readonly C[]): ContatoDoAcesso<C> {
  const doNumero = p.whatsapp ? contatos.find((c) => c.whatsapp === p.whatsapp) : undefined;
  const liga = (contato: C, fica: { whatsapp: string | null; email: string | null }, escolhido: boolean): ContatoDoAcesso<C> => ({
    faz: 'liga', contato, fica, escolhido, muda: (['whatsapp', 'email'] as const).filter((k) => fica[k] !== contato[k]),
  });
  // escolhida na lista: o que está escrito é o que fica, também o que foi apagado
  if (p.id) {
    const c = contatos.find((x) => x.id === p.id);
    if (!c) return { erro: 'Esse contato não está mais na lista do cliente. Escolha de novo.' };
    if (doNumero && doNumero.id !== c.id) return { erro: `O contato ${doNumero.nome} já tem esse WhatsApp neste cliente.` };
    return liga(c, { whatsapp: p.whatsapp, email: p.email && c.email && mesmoEmail(p.email, c.email) ? c.email : p.email }, true);
  }
  // escrita à mão: só completa o que falta no contato, e nunca troca o que ele tem
  const completa = (c: C) => liga(c, { whatsapp: c.whatsapp ?? p.whatsapp, email: c.email ?? p.email }, false);
  if (doNumero) return combina(p.email, doNumero.email) ? completa(doNumero) : { erro: `O contato ${doNumero.nome} já tem esse WhatsApp, com outro e-mail (${doNumero.email}). Escolha esse contato na lista ou confira o número.` };
  const nome = palavras(p.nome).join(' ');
  const xaras = contatos.filter((c) => palavras(c.nome).join(' ') === nome && combina(p.whatsapp, c.whatsapp) && combina(p.email, c.email));
  if (nome && xaras.length === 1) return completa(xaras[0]!);
  return p.whatsapp || p.email ? { faz: 'cria' } : { faz: 'nada' };
}
