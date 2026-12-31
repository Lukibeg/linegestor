/**
 * O acesso ao portal e o contato dele (2.6.6, decisão 0083). O Luan, 31/12: "no caso como vamos fazer essa questão dos avisos, todos os acesso
 * na hora de cadastrar vamos ter que colocar o o email e o whatsapp". O acesso é ligado a um contato do cliente: o WhatsApp e o e-mail ficam
 * num lugar só, a aba Contatos.
 */
import { describe, expect, it } from 'vitest';
import { contatoDoAcesso, contatosDoAcesso, loginsQueSaoEmail, ondeChega, type AcessoDoCliente, type ContatoDoCadastro } from './acesso-contato.js';
import { AcessoCorrigirSchema, AcessoCriarSchema, type ContatoParaAviso } from './portal.js';

type C = ContatoParaAviso & { id: string };
const contato = (id: string, nome: string, o: Partial<C> = {}): C => ({ id, clienteId: 'aurora', nome, email: null, whatsapp: null, ...o });
const acesso = (nome: string, login: string, contatoId: string | null = null): AcessoDoCliente => ({ clienteId: 'aurora', nome, login, contatoId });

const MARIA = contato('c1', 'Maria', { whatsapp: '5571999990001', email: 'maria@aurora.com.br' });
const JOAO = contato('c2', 'João Lima', { whatsapp: '5571999990002' });

describe('o contato ligado ao acesso', () => {
  const ids = (a: AcessoDoCliente, contatos: C[]) => contatosDoAcesso(a, contatos).map((c) => c.id);
  it('é ele que vale, qualquer que seja o nome; o de mesmo nome não entra junto', () => {
    expect(ids(acesso('João Lima', 'recepcao', 'c1'), [MARIA, JOAO])).toEqual(['c1']);
    // sem ligação (os acessos de antes), continua valendo o e-mail do login ou o nome
    expect(ids(acesso('João Lima', 'recepcao'), [MARIA, JOAO])).toEqual(['c2']);
  });
  it('o que saiu dos contatos (desativado) não vale mais: procura pelo nome', () => {
    expect(ids(acesso('João Lima', 'joao', 'c9'), [MARIA, JOAO])).toEqual(['c2']);
    expect(ids(acesso('Recepção', 'recepcao', 'c9'), [MARIA, JOAO])).toEqual([]);
  });
  it('um contato de outra empresa não vale, mesmo com o id certo', () => {
    expect(ids(acesso('Ana', 'ana', 'x1'), [contato('x1', 'Ana', { clienteId: 'norte' })])).toEqual([]);
  });
  it('o login que é um e-mail só recebe quando o contato não tem e-mail: é uma pessoa só', () => {
    const doLogin = (a: AcessoDoCliente) => [MARIA, JOAO, ...loginsQueSaoEmail([a])];
    const comEmail = acesso('Maria', 'maria.antiga@aurora.com.br', 'c1');
    expect(contatosDoAcesso(comEmail, doLogin(comEmail)).map((c) => c.email)).toEqual(['maria@aurora.com.br']);
    const semEmail = acesso('João Lima', 'joao@aurora.com.br', 'c2');
    expect(contatosDoAcesso(semEmail, doLogin(semEmail)).map((c) => c.email ?? c.whatsapp).sort()).toEqual(['5571999990002', 'joao@aurora.com.br']);
  });
});

describe('o acesso de antes, sem um contato ligado', () => {
  const de = (clienteId: string, nome: string, o: Partial<ContatoParaAviso> = {}): ContatoParaAviso => ({ clienteId, nome, email: null, whatsapp: null, ...o });
  const maria: AcessoDoCliente = { clienteId: 'aurora', nome: 'Maria Souza', login: 'maria@aurora.com.br' };
  const nomes = (a: AcessoDoCliente, contatos: ContatoParaAviso[]) => contatosDoAcesso(a, contatos).map((c) => c.nome);
  it('pelo e-mail, que é o login, ou pelo nome, sem ligar para acento, maiúscula nem o Dr.', () => {
    expect(nomes(maria, [de('aurora', 'Recepção', { email: ' Maria@Aurora.com.br' }), de('aurora', 'João Lima')])).toEqual(['Recepção']);
    expect(nomes(acesso('Joao Lima', 'joao'), [de('aurora', 'DR. JOÃO  LIMA'), de('aurora', 'João Reis')])).toEqual(['DR. JOÃO  LIMA']);
  });
  it('sem o nome igual, valem o primeiro e o último; e o primeiro basta quando um dos dois só tem ele', () => {
    expect(nomes(maria, [de('aurora', 'Maria Clara Souza'), de('aurora', 'Maria Lima')])).toEqual(['Maria Clara Souza']);
    expect(nomes(acesso('Carla Menezes', 'carla'), [de('aurora', 'carla')])).toEqual(['carla']);
    expect(nomes(acesso('Carla', 'carla'), [de('aurora', 'Carla Menezes')])).toEqual(['Carla Menezes']);
    // o igual ganha do parecido
    expect(nomes(maria, [de('aurora', 'Maria'), de('aurora', 'Maria Souza')])).toEqual(['Maria Souza']);
  });
  it('a de mesmo nome noutra empresa não é ela; e o acesso que não está nos contatos fica sem', () => {
    expect(nomes(maria, [de('norte', 'Maria Souza')])).toEqual([]);
    expect(nomes(acesso('Recepção', 'clinica.aurora'), [de('aurora', 'Maria Souza'), de('aurora', '')])).toEqual([]);
  });
  it('o login que é um e-mail leva o e-mail dele, junto com o contato', () => {
    const contatos = [de('aurora', 'Maria Souza', { whatsapp: '71999990001' }), ...loginsQueSaoEmail([maria, acesso('Maria Souza', 'outra@aurora.com.br')])];
    expect(contatosDoAcesso(maria, contatos).map((c) => c.email ?? c.whatsapp).sort()).toEqual(['71999990001', 'maria@aurora.com.br']);
  });
  it('com um e-mail no contato, é só ele que recebe, e não o login também: uma pessoa, uma mensagem (é o que a tela dos acessos mostra)', () => {
    const contatos = [de('aurora', 'Maria Souza', { whatsapp: '71999990001', email: 'recepcao@aurora.com.br' }), ...loginsQueSaoEmail([maria])];
    expect(contatosDoAcesso(maria, contatos).map((c) => c.email)).toEqual(['recepcao@aurora.com.br']);
    expect(ondeChega(maria, [{ ...contatos[0]!, id: 'c1' }]).email).toBe('recepcao@aurora.com.br');
  });
});

describe('para onde vai a mensagem de um acesso', () => {
  it('o WhatsApp e o e-mail do contato; sem e-mail nele, o login que é um e-mail', () => {
    expect(ondeChega(acesso('Maria Souza', 'maria.souza', 'c1'), [MARIA, JOAO])).toEqual({ contato: { id: 'c1', nome: 'Maria' }, whatsapp: '5571999990001', email: 'maria@aurora.com.br' });
    expect(ondeChega(acesso('João Lima', 'joao@aurora.com.br'), [MARIA, JOAO])).toEqual({ contato: { id: 'c2', nome: 'João Lima' }, whatsapp: '5571999990002', email: 'joao@aurora.com.br' });
  });
  it('sem contato, nada; e o login que é um e-mail ainda recebe por e-mail', () => {
    expect(ondeChega(acesso('Recepção', 'recepcao.aurora'), [MARIA, JOAO])).toEqual({ contato: null, whatsapp: null, email: null });
    expect(ondeChega(acesso('Recepção', 'recepcao@aurora.com.br'), [])).toEqual({ contato: null, whatsapp: null, email: 'recepcao@aurora.com.br' });
  });
});

describe('o que acontece nos Contatos quando o acesso é salvo', () => {
  const LISTA: ContatoDoCadastro[] = [MARIA, JOAO];
  const pessoa = (o: Partial<Parameters<typeof contatoDoAcesso>[0]>) => ({ nome: 'Ana Reis', id: null, whatsapp: null, email: null, ...o });
  it('a pessoa escolhida nos Contatos: liga nela, e o que mudou ali muda lá também', () => {
    expect(contatoDoAcesso(pessoa({ id: 'c1', whatsapp: '5571999990001', email: 'maria@aurora.com.br' }), LISTA)).toEqual({ faz: 'liga', contato: MARIA, muda: [], fica: { whatsapp: '5571999990001', email: 'maria@aurora.com.br' }, escolhido: true });
    expect(contatoDoAcesso(pessoa({ id: 'c2', whatsapp: '5571999990002', email: 'joao@aurora.com.br' }), LISTA)).toMatchObject({ faz: 'liga', muda: ['email'], fica: { whatsapp: '5571999990002', email: 'joao@aurora.com.br' } });
    // apagar no acesso apaga no contato: é o mesmo número
    expect(contatoDoAcesso(pessoa({ id: 'c1', whatsapp: null, email: 'maria@aurora.com.br' }), LISTA)).toMatchObject({ faz: 'liga', muda: ['whatsapp'], fica: { whatsapp: null, email: 'maria@aurora.com.br' } });
  });
  it('o mesmo e-mail escrito com maiúscula não é mudança', () => {
    const ana = { id: 'c5', nome: 'Ana Reis', whatsapp: null, email: 'Ana@Aurora.com.br' };
    expect(contatoDoAcesso(pessoa({ id: 'c5', email: 'ana@aurora.com.br' }), [ana])).toMatchObject({ faz: 'liga', muda: [], fica: { email: 'Ana@Aurora.com.br' } });
  });
  it('a escolhida não existe mais, ou o número novo é de outro contato: diz o que houve', () => {
    expect(contatoDoAcesso(pessoa({ id: 'c9' }), LISTA)).toEqual({ erro: 'Esse contato não está mais na lista do cliente. Escolha de novo.' });
    expect(contatoDoAcesso(pessoa({ id: 'c1', whatsapp: '5571999990002' }), LISTA)).toEqual({ erro: 'O contato João Lima já tem esse WhatsApp neste cliente.' });
  });
  it('escrita à mão e nova: entra nos Contatos', () => {
    expect(contatoDoAcesso(pessoa({ whatsapp: '5571999990003', email: 'ana@aurora.com.br' }), LISTA)).toEqual({ faz: 'cria' });
    // o e-mail pode ser de mais de uma pessoa (contato@…): por ele, não liga em ninguém
    expect(contatoDoAcesso(pessoa({ whatsapp: '5571999990003', email: 'maria@aurora.com.br' }), LISTA)).toEqual({ faz: 'cria' });
  });
  it('escrita à mão com o WhatsApp de um contato: é ele, e o e-mail que faltava entra', () => {
    expect(contatoDoAcesso(pessoa({ nome: 'Maria Souza', whatsapp: '5571999990001' }), LISTA)).toEqual({ faz: 'liga', contato: MARIA, muda: [], fica: { whatsapp: '5571999990001', email: 'maria@aurora.com.br' }, escolhido: false });
    expect(contatoDoAcesso(pessoa({ nome: 'Joãozinho', whatsapp: '5571999990002', email: 'joao@aurora.com.br' }), LISTA)).toMatchObject({ faz: 'liga', contato: JOAO, muda: ['email'] });
    // o e-mail escrito é outro: pode ser outra pessoa com o mesmo telefone, e ninguém troca o e-mail do contato sem querer
    expect(contatoDoAcesso(pessoa({ nome: 'Ana Reis', whatsapp: '5571999990001', email: 'ana@aurora.com.br' }), LISTA)).toEqual({ erro: 'O contato Maria já tem esse WhatsApp, com outro e-mail (maria@aurora.com.br). Escolha esse contato na lista ou confira o número.' });
  });
  it('escrita à mão com o nome de um contato: é ele, se nada do que se escreveu for diferente', () => {
    expect(contatoDoAcesso(pessoa({ nome: ' joao  LIMA ' }), LISTA)).toMatchObject({ faz: 'liga', contato: JOAO, muda: [] });
    expect(contatoDoAcesso(pessoa({ nome: 'João Lima', email: 'joao@aurora.com.br' }), LISTA)).toMatchObject({ faz: 'liga', contato: JOAO, muda: ['email'] });
    // outro número: pode ser outro João Lima. O contato que existe não perde o número dele
    expect(contatoDoAcesso(pessoa({ nome: 'João Lima', whatsapp: '5571999990009' }), LISTA)).toEqual({ faz: 'cria' });
    // dois com o mesmo nome: não adivinha
    expect(contatoDoAcesso(pessoa({ nome: 'João Lima' }), [JOAO, { ...JOAO, id: 'c3', whatsapp: null }])).toEqual({ faz: 'nada' });
  });
  it('só o nome, e ninguém com ele: o acesso fica sem contato', () => {
    expect(contatoDoAcesso(pessoa({ nome: 'Recepção' }), LISTA)).toEqual({ faz: 'nada' });
  });
});

describe('o que o Dar acesso e o Corrigir mandam', () => {
  const base = { nome: 'Maria Souza', login: 'maria.souza', senha: 'mabeto38' };
  it('o WhatsApp e o e-mail são opcionais; o WhatsApp vai só com os dígitos e o 55', () => {
    expect(AcessoCriarSchema.parse(base).contato).toBeUndefined();
    expect(AcessoCriarSchema.parse({ ...base, contato: { id: 'c1', whatsapp: '(71) 99999-0001', email: ' Maria@Aurora.com.br ' } }).contato).toEqual({ id: 'c1', whatsapp: '5571999990001', email: 'maria@aurora.com.br' });
    expect(AcessoCriarSchema.parse({ ...base, contato: { id: '', whatsapp: '', email: '' } }).contato).toEqual({ id: null, whatsapp: null, email: null });
  });
  it('o que não é número nem e-mail não passa, com o motivo', () => {
    const erro = (contato: object) => AcessoCriarSchema.safeParse({ ...base, contato }).error?.issues[0]?.message;
    expect(erro({ whatsapp: '999' })).toMatch(/DDD/);
    expect(erro({ email: 'maria@' })).toMatch(/E-mail inválido/);
  });
  it('supervisor ou não (decisão 0084): ao criar, não é até alguém marcar; ao corrigir sem dizer, fica como está', () => {
    expect(AcessoCriarSchema.parse(base).supervisor).toBe(false);
    expect(AcessoCriarSchema.parse({ ...base, supervisor: true }).supervisor).toBe(true);
    expect(AcessoCorrigirSchema.parse({ nome: 'Maria Souza', login: 'maria.souza', supervisor: false }).supervisor).toBe(false);
  });
  it('corrigir sem dizer nada do contato deixa ele como está', () => {
    expect(AcessoCorrigirSchema.parse({ nome: 'Maria Souza', login: 'maria.souza' })).toEqual({ nome: 'Maria Souza', login: 'maria.souza' });
    expect(AcessoCorrigirSchema.parse({ nome: 'Maria Souza', login: 'maria.souza', contato: { whatsapp: '71 99999-0001' } }).contato).toEqual({ id: null, whatsapp: '5571999990001', email: null });
  });
});
