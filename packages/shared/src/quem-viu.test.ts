/**
 * Quem já viu uma notícia ou um aviso do portal, e quem ainda não (2.6.6, decisão 0082). O Luan, 31/12: "nas noticias eu consigo ter um
 * relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou".
 */
import { describe, expect, it } from 'vitest';
import { loginDaEmpresa, mesmaPessoa, relatorioDeQuemViu, separarQuemViu, type AcessoDoCliente, type VisitaDoAcesso } from './quem-viu.js';
import type { ContatoParaAviso } from './portal.js';

const contato = (clienteId: string, nome: string, o: Partial<ContatoParaAviso> = {}): ContatoParaAviso => ({ clienteId, nome, email: null, whatsapp: null, ...o });
const acesso = (clienteId: string, nome: string, login: string): AcessoDoCliente => ({ clienteId, nome, login });
const viu = (a: AcessoDoCliente, o: Partial<VisitaDoAcesso> = {}): VisitaDoAcesso => ({ ...a, cliente: a.clienteId === 'aurora' ? 'Clínica Aurora' : 'Distribuidora Norte', vezes: 1, primeira: '2026-12-30T12:00:00.000Z', ultima: '2026-12-30T12:00:00.000Z', ...o });
const nomes = (cs: readonly ContatoParaAviso[]) => cs.map((c) => c.nome);

describe('o contato e o acesso são a mesma pessoa?', () => {
  const e = (nome: string, email: string | null, a: { nome: string; login: string }) => mesmaPessoa({ nome, email }, a);
  it('pelo e-mail, que é o login', () => {
    expect(e('Recepção', 'Maria@Aurora.com.br ', { nome: 'Maria Souza', login: 'maria@aurora.com.br' })).toBe(true);
  });
  it('pelo nome, sem ligar para acento, maiúscula nem o Dr.', () => {
    expect(e('DR. JOÃO  LIMA', null, { nome: 'Joao Lima', login: 'joao.lima' })).toBe(true);
    expect(e('Maria Souza', null, { nome: 'Maria Lima', login: 'maria' })).toBe(false);
  });
  it('quando um dos dois está só com o primeiro nome, ele basta', () => {
    expect(e('carla', null, { nome: 'Carla Menezes', login: 'carla.menezes' })).toBe(true);
    expect(e('Carla Menezes', null, { nome: 'Carla', login: 'carla' })).toBe(true);
    expect(e('Maria', null, { nome: 'Recepção', login: 'aurora' })).toBe(false);
    expect(e('', null, { nome: '', login: 'aurora' })).toBe(false);
  });
});

describe('o login é de uma pessoa ou da empresa?', () => {
  const da = (nome: string, cliente = 'Clínica Aurora') => loginDaEmpresa({ nome, cliente });
  it('o de um setor e o que tem só o nome da empresa são de todos de lá', () => {
    for (const nome of ['Recepção', 'recepcao aurora', 'Financeiro', 'TI da Clínica Aurora', 'Aurora', 'Loja 2']) expect([nome, da(nome)]).toEqual([nome, true]);
  });
  it('o que tem um nome de gente é só dela, mesmo com o setor junto', () => {
    for (const nome of ['Carlos Lima', 'Carlos', 'Fernanda Financeiro', 'João (recepção)', '']) expect([nome, da(nome)]).toEqual([nome, false]);
  });
});

describe('quem do público já viu e quem ainda não', () => {
  const maria = acesso('aurora', 'Maria Souza', 'maria@aurora.com.br');
  const recepcao = acesso('aurora', 'Recepção', 'clinica.aurora');
  const CONTATOS = [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Maria Souza', { whatsapp: '71999990003' })];

  it('sem ninguém ter visto, faltam todos', () => {
    expect(separarQuemViu(CONTATOS, [maria], [])).toMatchObject({ viram: [], naoViram: CONTATOS });
  });
  it('sai só a pessoa que viu: o colega dela e a de mesmo nome noutra empresa continuam faltando', () => {
    const r = separarQuemViu(CONTATOS, [maria], [viu(maria)]);
    expect(r.viram).toEqual([CONTATOS[0]]);
    expect(r.naoViram).toEqual([CONTATOS[1], CONTATOS[2]]);
  });
  it('o acesso que não é de nenhum contato (como o da Recepção) vale por quem da empresa não tem um acesso seu', () => {
    // a Maria tem o acesso dela, e não abriu; o João não tem nenhum: quem abriu pela Recepção pode ter sido ele
    const r = separarQuemViu(CONTATOS, [maria, recepcao], [viu(recepcao)]);
    expect(nomes(r.viram)).toEqual(['João Lima']);
    expect(r.naoViram).toEqual([CONTATOS[0], CONTATOS[2]]);
    // sem o acesso da Maria, os dois
    expect(separarQuemViu(CONTATOS, [recepcao], [viu(recepcao)]).naoViram).toEqual([CONTATOS[2]]);
  });
  it('o acesso de uma pessoa que não está nos contatos vale só por ela: os contatos de lá continuam faltando', () => {
    const carlos = acesso('aurora', 'Carlos Dias', 'carlos@aurora.com.br');
    expect(separarQuemViu(CONTATOS, [carlos], [viu(carlos)])).toMatchObject({ viram: [], naoViram: CONTATOS });
  });
  it('o número (ou o e-mail) de quem já viu não recebe de novo, nem com outro nome', () => {
    const doMesmo = contato('norte', 'Compras', { whatsapp: '(71) 99999-0001' });
    const doMesmoEmail = contato('norte', 'Financeiro', { email: 'MARIA@aurora.com.br' });
    const r = separarQuemViu([contato('aurora', 'Maria Souza', { whatsapp: '71999990001', email: 'maria@aurora.com.br' }), doMesmo, doMesmoEmail], [maria], [viu(maria)]);
    expect(r.naoViram).toEqual([]);
  });
  it('o login que é um e-mail vale só por ele', () => {
    const doPortal = (a: AcessoDoCliente) => contato(a.clienteId, a.nome, { email: a.login, doPortal: true });
    const ana = acesso('aurora', 'Ana Dias', 'ana@aurora.com.br');
    const r = separarQuemViu([doPortal(maria), doPortal(ana)], [maria, ana], [viu(maria)]);
    expect([nomes(r.viram), nomes(r.naoViram)]).toEqual([['Maria Souza'], ['Ana Dias']]);
  });
});

describe('o relatório', () => {
  const maria = acesso('aurora', 'Maria Souza', 'maria@aurora.com.br');
  const joana = acesso('norte', 'Joana Prado', 'joana.prado');
  const CLIENTES = [{ id: 'verde', nome: 'Hospital Vale Verde' }, { id: 'norte', nome: 'Distribuidora Norte' }, { id: 'aurora', nome: 'Clínica Aurora' }, { id: 'bahia', nome: 'Bahia Log' }];
  const base = {
    titulo: 'O LinePBX ganhou o relatório de filas', clientes: CLIENTES, acessos: [maria, joana], avisoId: null,
    contatos: [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Joana Prado'), contato('verde', 'Carlos'), contato('aurora', 'Maria Souza', { email: maria.login, doPortal: true })],
  };
  it('quem viu, do mais recente para o mais antigo, e quem falta, por cliente', () => {
    const r = relatorioDeQuemViu({ ...base, visitas: [viu(maria, { vezes: 3, ultima: '2026-12-30T15:00:00.000Z' }), viu(joana, { ultima: '2026-12-31T09:00:00.000Z' })] });
    expect(r.viram.map((v) => [v.nome, v.cliente, v.vezes])).toEqual([['Joana Prado', 'Distribuidora Norte', 1], ['Maria Souza', 'Clínica Aurora', 3]]);
    expect(r).toMatchObject({ titulo: base.titulo, clientes: 4, clientesQueViram: 2, pessoasQueFaltam: 2, avisoId: null });
    // a conta de a quem a mensagem vai: para todos, e só para quem falta
    expect(r.envio).toEqual({ todos: { emails: 1, whatsapps: 2 }, naoViram: { emails: 0, whatsapps: 1 } });
    expect(r.naoViram).toEqual([
      { clienteId: 'bahia', cliente: 'Bahia Log', pessoas: [], temAcesso: false, outraViu: false },
      { clienteId: 'aurora', cliente: 'Clínica Aurora', pessoas: ['João Lima'], temAcesso: true, outraViu: true },
      { clienteId: 'verde', cliente: 'Hospital Vale Verde', pessoas: ['Carlos'], temAcesso: false, outraViu: false },
    ]);
  });
  it('ninguém some do relatório: quem não recebe de novo por causa de outra pessoa aparece junto dela', () => {
    const recepcao = acesso('aurora', 'Recepção', 'clinica.aurora');
    // o João usa o login da Recepção; a Compras da Norte tem o WhatsApp da Maria, que também é contato da Bahia Log
    const contatos = [...base.contatos, contato('norte', 'Compras', { whatsapp: '71999990001' }), contato('bahia', 'Maria Souza', { whatsapp: '71999990001' })];
    const r = relatorioDeQuemViu({ ...base, acessos: [...base.acessos, recepcao], contatos, visitas: [viu(maria), viu(recepcao, { ultima: '2026-12-29T12:00:00.000Z' })] });
    expect(r.viram.map((v) => [v.nome, v.valePor])).toEqual([['Maria Souza', ['Compras (Distribuidora Norte)', 'Maria Souza (Bahia Log)']], ['Recepção', ['João Lima']]]);
    expect(r.naoViram.map((c) => [c.cliente, c.pessoas])).toEqual([['Distribuidora Norte', ['Joana Prado']], ['Hospital Vale Verde', ['Carlos']]]);
  });
  it('a pessoa que é contato e tem login aparece uma vez só', () => {
    const r = relatorioDeQuemViu({ ...base, visitas: [] });
    expect(r.naoViram.find((c) => c.clienteId === 'aurora')!.pessoas).toEqual(['João Lima', 'Maria Souza']);
    expect(r.pessoasQueFaltam).toBe(4);
    // dois contatos com nomes diferentes são duas pessoas, mesmo começando igual
    const duas = relatorioDeQuemViu({ ...base, contatos: [contato('aurora', 'Maria'), ...base.contatos], visitas: [] });
    expect(duas.naoViram.find((c) => c.clienteId === 'aurora')!.pessoas).toEqual(['João Lima', 'Maria', 'Maria Souza']);
  });
  it('quem viu e a empresa saiu da base continua em "viram", e não entra na conta dos clientes', () => {
    const antigo = acesso('saiu', 'Pedro', 'pedro');
    const r = relatorioDeQuemViu({ ...base, visitas: [{ ...viu(antigo), cliente: 'Cliente antigo' }] });
    expect(r.viram.map((v) => v.cliente)).toEqual(['Cliente antigo']);
    expect(r.clientesQueViram).toBe(0);
  });
});
