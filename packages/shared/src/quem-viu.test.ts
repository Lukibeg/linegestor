/**
 * Quem já viu uma notícia ou um aviso do portal, e quem ainda não (2.6.6, decisão 0082). O Luan, 31/12: "nas noticias eu consigo ter um
 * relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou" e, depois de ver a primeira versão (que
 * listava também os contatos sem acesso, por empresa), "eu quero q os que n viram sejam apenas os usuários que tem acesso ao portal e ainda n
 * visualizaram" e "seja por usuário e n por empresa".
 */
import { describe, expect, it } from 'vitest';
import { contaDeQuemViu, contatosDoAcesso, quemAindaNaoViu, relatorioDeQuemViu, semNinguemParaMandar, type AcessoDoCliente, type VisitaDoAcesso } from './quem-viu.js';
import type { ContatoParaAviso } from './portal.js';

const contato = (clienteId: string, nome: string, o: Partial<ContatoParaAviso> = {}): ContatoParaAviso => ({ clienteId, nome, email: null, whatsapp: null, ...o });
const acesso = (clienteId: string, nome: string, login: string): AcessoDoCliente => ({ clienteId, nome, login });
const CLIENTES = [{ id: 'verde', nome: 'Hospital Vale Verde' }, { id: 'norte', nome: 'Distribuidora Norte' }, { id: 'aurora', nome: 'Clínica Aurora' }];
const viu = (a: AcessoDoCliente, o: Partial<VisitaDoAcesso> = {}): VisitaDoAcesso => ({ ...a, cliente: CLIENTES.find((c) => c.id === a.clienteId)?.nome ?? '—', vezes: 1, primeira: '2026-12-30T12:00:00.000Z', ultima: '2026-12-30T12:00:00.000Z', ...o });
/** O login que é um e-mail entra também como contato (é para ele que o e-mail vai). */
const doPortal = (a: AcessoDoCliente) => contato(a.clienteId, a.nome, { email: a.login, doPortal: true });

const maria = acesso('aurora', 'Maria Souza', 'maria@aurora.com.br');
const joana = acesso('norte', 'Joana Prado', 'joana.prado');

describe('o WhatsApp de quem tem acesso vem da aba Contatos', () => {
  const nomes = (a: AcessoDoCliente, contatos: ContatoParaAviso[]) => contatosDoAcesso(a, contatos).map((c) => c.nome);
  it('pelo e-mail, que é o login, ou pelo nome, sem ligar para acento, maiúscula nem o Dr.', () => {
    expect(nomes(maria, [contato('aurora', 'Recepção', { email: ' Maria@Aurora.com.br' }), contato('aurora', 'João Lima')])).toEqual(['Recepção']);
    expect(nomes(acesso('aurora', 'Joao Lima', 'joao'), [contato('aurora', 'DR. JOÃO  LIMA'), contato('aurora', 'João Reis')])).toEqual(['DR. JOÃO  LIMA']);
  });
  it('sem o nome igual, valem o primeiro e o último; e o primeiro basta quando um dos dois só tem ele', () => {
    expect(nomes(maria, [contato('aurora', 'Maria Clara Souza'), contato('aurora', 'Maria Lima')])).toEqual(['Maria Clara Souza']);
    expect(nomes(acesso('aurora', 'Carla Menezes', 'carla'), [contato('aurora', 'carla')])).toEqual(['carla']);
    expect(nomes(acesso('aurora', 'Carla', 'carla'), [contato('aurora', 'Carla Menezes')])).toEqual(['Carla Menezes']);
    // o igual ganha do parecido
    expect(nomes(maria, [contato('aurora', 'Maria'), contato('aurora', 'Maria Souza')])).toEqual(['Maria Souza']);
  });
  it('a de mesmo nome noutra empresa não é ela; e o acesso que não está nos contatos fica sem', () => {
    expect(nomes(maria, [contato('norte', 'Maria Souza')])).toEqual([]);
    expect(nomes(acesso('aurora', 'Recepção', 'clinica.aurora'), [contato('aurora', 'Maria Souza'), contato('aurora', '')])).toEqual([]);
  });
  it('o login que é um e-mail leva o e-mail dele, junto com o contato', () => {
    const contatos = [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), doPortal(maria), doPortal(acesso('aurora', 'Maria Souza', 'outra@aurora.com.br'))];
    expect(contatosDoAcesso(maria, contatos).map((c) => c.email ?? c.whatsapp).sort()).toEqual(['71999990001', 'maria@aurora.com.br']);
  });
});

describe('quem ainda não viu', () => {
  const CONTATOS = [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Joana Prado', { whatsapp: '71999990003' })];
  it('é só quem tem acesso ao portal e não abriu: o contato sem acesso não entra', () => {
    const r = quemAindaNaoViu(CONTATOS, [maria, joana], [viu(maria)]);
    expect(r).toEqual([{ acesso: joana, contatos: [CONTATOS[2]] }]);
    expect(quemAindaNaoViu(CONTATOS, [maria, joana], []).map((f) => f.acesso.nome)).toEqual(['Maria Souza', 'Joana Prado']);
    expect(quemAindaNaoViu(CONTATOS, [], [])).toEqual([]);
  });
  it('quantas pessoas viram, de quantas têm acesso: quem viu e perdeu o acesso continua na conta', () => {
    expect(contaDeQuemViu([maria, joana], [viu(maria)])).toEqual({ pessoas: 1, de: 2 });
    expect(contaDeQuemViu([joana], [viu(maria)])).toEqual({ pessoas: 1, de: 2 });
    expect(contaDeQuemViu([], [])).toEqual({ pessoas: 0, de: 0 });
  });
});

describe('o relatório', () => {
  const recepcao = acesso('aurora', 'Recepção', 'clinica.aurora');
  const base = {
    titulo: 'O LinePBX ganhou o relatório de filas', clientes: CLIENTES, acessos: [maria, joana, recepcao], avisoId: null,
    contatos: [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Joana Prado', { whatsapp: '71999990003' }), contato('verde', 'Carlos', { whatsapp: '71999990004' }), doPortal(maria)],
  };
  it('quem viu, do mais recente para o mais antigo; e quem falta, por usuário, em ordem de nome, dizendo se a mensagem chega', () => {
    const r = relatorioDeQuemViu({ ...base, visitas: [viu(maria, { vezes: 3 })] });
    expect(r.viram).toEqual([{ nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', vezes: 3, primeira: '2026-12-30T12:00:00.000Z', ultima: '2026-12-30T12:00:00.000Z' }]);
    expect(r.naoViram).toEqual([
      { nome: 'Joana Prado', login: 'joana.prado', cliente: 'Distribuidora Norte', email: false, whatsapp: true },
      { nome: 'Recepção', login: 'clinica.aurora', cliente: 'Clínica Aurora', email: false, whatsapp: false },
    ]);
    // a conta de a quem a mensagem vai: a todos os contatos, e só a quem falta
    expect(r.envio).toEqual({ todos: { emails: 1, whatsapps: 4 }, naoViram: { emails: 0, whatsapps: 1 } });
    // o Hospital não tem ninguém com acesso: não entra em nenhuma das listas
    expect(r).toMatchObject({ titulo: base.titulo, clientes: 3, semAcesso: ['Hospital Vale Verde'], avisoId: null });
    const dois = relatorioDeQuemViu({ ...base, visitas: [viu(maria), viu(joana, { ultima: '2026-12-31T09:00:00.000Z' })] });
    expect(dois.viram.map((v) => v.nome)).toEqual(['Joana Prado', 'Maria Souza']);
  });
  it('quem viu e a empresa saiu da base continua em "viram"', () => {
    const r = relatorioDeQuemViu({ ...base, visitas: [{ ...viu(acesso('saiu', 'Pedro', 'pedro')), cliente: 'Cliente antigo' }] });
    expect(r.viram.map((v) => v.cliente)).toEqual(['Cliente antigo']);
    expect(r.naoViram).toHaveLength(3);
  });
});

describe('sem ninguém para mandar, o motivo', () => {
  const nada = { emails: 0, whatsapps: 0 };
  const falta = { nome: 'Recepção' };
  const por = (o: { mandarEmail?: boolean; mandarWhatsapp?: boolean }) => ({ mandarEmail: false, mandarWhatsapp: false, ...o });
  it('com alguém para receber, nenhum', () => {
    expect(semNinguemParaMandar(por({ mandarWhatsapp: true }), { emails: 0, whatsapps: 1 }, { faltam: [falta], alguemComAcesso: true })).toBeNull();
    // o canal que não foi marcado não conta
    expect(semNinguemParaMandar(por({ mandarEmail: true }), { emails: 0, whatsapps: 1 })).toBe('Nenhum contato deste público tem e-mail cadastrado.');
  });
  it('todos já viram, ninguém tem acesso, ou quem falta não tem o contato', () => {
    const so = (faltam: Array<{ nome: string }>, alguemComAcesso = true, o = por({ mandarWhatsapp: true })) => semNinguemParaMandar(o, nada, { faltam, alguemComAcesso });
    expect(so([])).toBe('Todo mundo com acesso ao portal já viu: não há para quem mandar.');
    expect(so([], false)).toBe('Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.');
    expect(so([falta])).toBe('De quem ainda não viu, ninguém tem WhatsApp na aba Contatos.');
    expect(so([falta], true, por({ mandarWhatsapp: true, mandarEmail: true }))).toBe('De quem ainda não viu, ninguém tem WhatsApp nem e-mail na aba Contatos.');
    expect(semNinguemParaMandar(por({ mandarWhatsapp: true }), nada)).toBe('Nenhum contato deste público tem WhatsApp cadastrado.');
  });
});
