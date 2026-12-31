/**
 * Quem já viu uma notícia ou um aviso do portal, e quem ainda não (2.6.6, decisão 0082). O Luan, 31/12: "nas noticias eu consigo ter um
 * relatório de quem já visualizou? tbm quero ter uma opção de enviar para quem ainda n visualizou" e, depois de ver a primeira versão (que
 * listava também os contatos sem acesso, por empresa), "eu quero q os que n viram sejam apenas os usuários que tem acesso ao portal e ainda n
 * visualizaram" e "seja por usuário e n por empresa".
 */
import { describe, expect, it } from 'vitest';
import type { AcessoDoCliente } from './acesso-contato.js';
import {
  acessosDoPublico, aQuemMandar, contaDeQuemViu, contaDoPublico, contatosDosAcessos, quemAindaNaoViu, relatorioDeQuemViu, semNinguemParaMandar, visitasDoAviso, visitasQueValem,
  type GenteDoPublico, type VisitaDoAcesso,
} from './quem-viu.js';
import type { ContatoParaAviso } from './portal.js';

const contato = (clienteId: string, nome: string, o: Partial<ContatoParaAviso> = {}): ContatoParaAviso => ({ clienteId, nome, email: null, whatsapp: null, ...o });
const acesso = (clienteId: string, nome: string, login: string): AcessoDoCliente => ({ clienteId, nome, login });
const CLIENTES = [{ id: 'verde', nome: 'Hospital Vale Verde' }, { id: 'norte', nome: 'Distribuidora Norte' }, { id: 'aurora', nome: 'Clínica Aurora' }];
const viu = (a: AcessoDoCliente, o: Partial<VisitaDoAcesso> = {}): VisitaDoAcesso => ({ ...a, cliente: CLIENTES.find((c) => c.id === a.clienteId)?.nome ?? '—', vezes: 1, primeira: '2026-12-30T12:00:00.000Z', ultima: '2026-12-30T12:00:00.000Z', ...o });
/** O login que é um e-mail entra também como contato (é para ele que o e-mail vai). */
const doPortal = (a: AcessoDoCliente) => contato(a.clienteId, a.nome, { email: a.login, doPortal: true });

const maria = acesso('aurora', 'Maria Souza', 'maria@aurora.com.br');
const joana = acesso('norte', 'Joana Prado', 'joana.prado');

describe('a quem a mensagem vai', () => {
  const CONTATOS = [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Joana Prado', { whatsapp: '71999990003' })];
  it('só às pessoas com acesso ao portal: o contato sem acesso não recebe (decisão 0084)', () => {
    expect(contatosDosAcessos([maria, joana], CONTATOS).map((c) => c.nome)).toEqual(['Maria Souza', 'Joana Prado']);
    expect(contatosDosAcessos([], CONTATOS)).toEqual([]);
    // dois acessos no mesmo contato (a recepção e a Maria no mesmo telefone): uma mensagem só
    expect(contatosDosAcessos([{ ...maria, contatoId: 'c1' }, { ...acesso('aurora', 'Recepção', 'recepcao'), contatoId: 'c1' }], [{ ...CONTATOS[0]!, id: 'c1' }])).toHaveLength(1);
  });
  it('só para supervisores: só os acessos marcados assim', () => {
    const supervisora = { ...maria, supervisor: true };
    expect(acessosDoPublico({ soSupervisores: true }, [supervisora, joana])).toEqual([supervisora]);
    expect(acessosDoPublico({ soSupervisores: false }, [supervisora, joana])).toEqual([supervisora, joana]);
  });
});

describe('a conta de antes de mandar', () => {
  const recepcao = acesso('aurora', 'Recepção', 'recepcao');
  const gente: GenteDoPublico = {
    clientes: CLIENTES, acessos: [maria, joana, recepcao],
    contatos: [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Joana Prado', { whatsapp: '71999990003' }), doPortal(maria)],
  };
  it('cada pessoa que recebe, em ordem de nome, com o cliente e por onde a mensagem chega nela; e os clientes que ficam de fora', () => {
    expect(contaDoPublico(gente, null)).toEqual({
      clientes: 3, emails: 1, whatsapps: 2, semAcesso: ['Hospital Vale Verde'], jaViram: 0, naoViram: null,
      pessoas: [
        { nome: 'Joana Prado', login: 'joana.prado', cliente: 'Distribuidora Norte', email: false, whatsapp: true },
        { nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', email: true, whatsapp: true },
        { nome: 'Recepção', login: 'recepcao', cliente: 'Clínica Aurora', email: false, whatsapp: false },
      ],
    });
  });
  it('com uma notícia, quantas dessas pessoas já a abriram e a conta de quem falta', () => {
    expect(contaDoPublico(gente, [viu(maria)])).toMatchObject({ jaViram: 1, naoViram: { emails: 0, whatsapps: 1 } });
    // quem abriu a notícia e não é deste público não conta
    expect(contaDoPublico({ ...gente, clientes: [CLIENTES[1]!], acessos: [joana] }, [viu(maria)])).toMatchObject({ jaViram: 0, naoViram: { emails: 0, whatsapps: 1 } });
    expect(contaDoPublico(gente, [])).toMatchObject({ jaViram: 0, naoViram: { emails: 1, whatsapps: 2 } });
  });
  it('a quem a mensagem vai: a todas as pessoas, ou só a quem ainda não viu; e o motivo, se não há ninguém', () => {
    const mandar = (o: { soQuemNaoViu?: boolean; soSupervisores?: boolean }, visitas: VisitaDoAcesso[] = [], g = gente) => {
      const r = aQuemMandar({ mandarEmail: false, mandarWhatsapp: true, soQuemNaoViu: !!o.soQuemNaoViu }, { soSupervisores: !!o.soSupervisores }, g, visitas);
      return [r.contatos.filter((c) => c.whatsapp).map((c) => c.nome), r.conta.whatsapps, r.ninguem];
    };
    expect(mandar({}, [viu(maria)])).toEqual([['Maria Souza', 'Joana Prado'], 2, null]);
    expect(mandar({ soQuemNaoViu: true }, [viu(maria)])).toEqual([['Joana Prado'], 1, null]);
    expect(mandar({ soQuemNaoViu: true }, [viu(maria), viu(joana)])).toEqual([[], 0, 'De quem ainda não viu, ninguém tem WhatsApp cadastrado.']);
    expect(mandar({ soQuemNaoViu: true }, [viu(maria), viu(joana), viu(recepcao)])[2]).toBe('Todo mundo com acesso ao portal já viu: não há para quem mandar.');
    expect(mandar({ soSupervisores: true }, [], { ...gente, acessos: [] })[2]).toBe('Nenhum cliente deste público tem um supervisor ainda: não há para quem mandar.');
  });
});

describe('quem viu, num aviso que leva a uma notícia', () => {
  // a notícia é de todo mundo; o aviso pode ser de alguns
  const visitas = [viu(maria, { supervisor: true }), viu(joana, { supervisor: false }), viu(acesso('saiu', 'Pedro', 'pedro'))];
  const nomes = (a: Parameters<typeof visitasQueValem>[0], alvo: string[]) => visitasQueValem(a, new Set(alvo), visitas).map((v) => v.nome);
  it('para todos, vale quem abriu a notícia, também de quem já saiu da base', () => {
    expect(nomes({ publico: 'todos', soSupervisores: false }, ['aurora', 'norte'])).toEqual(['Maria Souza', 'Joana Prado', 'Pedro']);
  });
  it('para alguns clientes, só quem é deles; só para supervisores, só eles', () => {
    expect(nomes({ publico: 'clientes', soSupervisores: false }, ['norte'])).toEqual(['Joana Prado']);
    expect(nomes({ publico: 'todos', soSupervisores: true }, ['aurora', 'norte'])).toEqual(['Maria Souza']);
    expect(nomes({ publico: 'produtos', soSupervisores: true }, ['norte'])).toEqual([]);
  });
  it('quem abriu a página do aviso e a notícia entra uma vez só, pela notícia', () => {
    const [daNoticia, daPagina] = [[viu(maria, { vezes: 3, supervisor: true })], [viu(maria, { supervisor: true }), viu(joana)]];
    const quem = (soSupervisores: boolean) => visitasDoAviso({ publico: 'todos', soSupervisores }, new Set(['aurora', 'norte']), daNoticia, daPagina).map((v) => `${v.nome} ${v.vezes}`);
    expect(quem(false)).toEqual(['Maria Souza 3', 'Joana Prado 1']);
    // a Joana abriu quando o aviso era de todo mundo: na lista só de supervisores ela não entra
    expect(quem(true)).toEqual(['Maria Souza 3']);
  });
});

describe('quem ainda não viu', () => {
  it('é só quem tem acesso ao portal e não abriu', () => {
    expect(quemAindaNaoViu([maria, joana], [viu(maria)])).toEqual([joana]);
    expect(quemAindaNaoViu([maria, joana], [])).toEqual([maria, joana]);
    expect(quemAindaNaoViu([], [viu(maria)])).toEqual([]);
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
    titulo: 'O LinePBX ganhou o relatório de filas', soSupervisores: false, clientes: CLIENTES, acessos: [maria, joana, recepcao], avisoId: null,
    contatos: [contato('aurora', 'Maria Souza', { whatsapp: '71999990001' }), contato('aurora', 'João Lima', { whatsapp: '71999990002' }), contato('norte', 'Joana Prado', { whatsapp: '71999990003' }), contato('verde', 'Carlos', { whatsapp: '71999990004' }), doPortal(maria)],
  };
  it('quem viu, do mais recente para o mais antigo; e quem falta, por usuário, em ordem de nome, dizendo se a mensagem chega', () => {
    const r = relatorioDeQuemViu({ ...base, visitas: [viu(maria, { vezes: 3 })] });
    expect(r.viram).toEqual([{ nome: 'Maria Souza', login: 'maria@aurora.com.br', cliente: 'Clínica Aurora', vezes: 3, primeira: '2026-12-30T12:00:00.000Z', ultima: '2026-12-30T12:00:00.000Z' }]);
    expect(r.naoViram).toEqual([
      { nome: 'Joana Prado', login: 'joana.prado', cliente: 'Distribuidora Norte', email: false, whatsapp: true },
      { nome: 'Recepção', login: 'clinica.aurora', cliente: 'Clínica Aurora', email: false, whatsapp: false },
    ]);
    // a conta de a quem a mensagem vai: a todos os que têm acesso (o João e o Carlos não têm), e só a quem falta
    expect(r.envio).toEqual({ todos: { emails: 1, whatsapps: 2 }, naoViram: { emails: 0, whatsapps: 1 } });
    // o Hospital não tem ninguém com acesso: não entra em nenhuma das listas
    expect(r).toMatchObject({ titulo: base.titulo, clientes: 3, pessoas: 3, semAcesso: ['Hospital Vale Verde'], avisoId: null });
    const dois = relatorioDeQuemViu({ ...base, visitas: [viu(maria), viu(joana, { ultima: '2026-12-31T09:00:00.000Z' })] });
    expect(dois.viram.map((v) => v.nome)).toEqual(['Joana Prado', 'Maria Souza']);
  });
  it('só para supervisores: as listas são só deles, e o cliente sem um supervisor aparece à parte', () => {
    const r = relatorioDeQuemViu({ ...base, soSupervisores: true, acessos: acessosDoPublico({ soSupervisores: true }, [{ ...maria, supervisor: true }, joana, recepcao]), visitas: [] });
    expect(r.naoViram.map((x) => x.nome)).toEqual(['Maria Souza']);
    expect(r).toMatchObject({ soSupervisores: true, semAcesso: ['Distribuidora Norte', 'Hospital Vale Verde'], envio: { todos: { emails: 1, whatsapps: 1 } } });
  });
  it('quem viu e a empresa saiu da base continua em "viram"', () => {
    const r = relatorioDeQuemViu({ ...base, visitas: [{ ...viu(acesso('saiu', 'Pedro', 'pedro')), cliente: 'Cliente antigo' }] });
    expect(r.viram.map((v) => v.cliente)).toEqual(['Cliente antigo']);
    expect(r.naoViram).toHaveLength(3);
  });
});

describe('sem ninguém para mandar, o motivo', () => {
  const nada = { emails: 0, whatsapps: 0 };
  const por = (o: { mandarEmail?: boolean; mandarWhatsapp?: boolean }) => ({ mandarEmail: false, mandarWhatsapp: false, ...o });
  const zap = por({ mandarWhatsapp: true });
  type DoPublico = Parameters<typeof semNinguemParaMandar>[2];
  const todos: DoPublico = { pessoas: 3, faltam: null, soSupervisores: false };
  it('com alguém para receber, nenhum', () => {
    expect(semNinguemParaMandar(zap, { emails: 0, whatsapps: 1 }, { ...todos, faltam: 1 })).toBeNull();
    // o canal que não foi marcado não conta
    expect(semNinguemParaMandar(por({ mandarEmail: true }), { emails: 0, whatsapps: 1 }, todos)).toBe('Ninguém com acesso ao portal neste público tem e-mail cadastrado.');
  });
  it('todos já viram, ninguém tem acesso, ou quem falta não tem o contato', () => {
    const so = (faltam: number, pessoas = 3, o = zap) => semNinguemParaMandar(o, nada, { pessoas, faltam, soSupervisores: false });
    expect(so(0)).toBe('Todo mundo com acesso ao portal já viu: não há para quem mandar.');
    expect(so(0, 0)).toBe('Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.');
    expect(so(1)).toBe('De quem ainda não viu, ninguém tem WhatsApp cadastrado.');
    expect(so(1, 3, por({ mandarWhatsapp: true, mandarEmail: true }))).toBe('De quem ainda não viu, ninguém tem WhatsApp nem e-mail cadastrado.');
    expect(semNinguemParaMandar(zap, nada, todos)).toBe('Ninguém com acesso ao portal neste público tem WhatsApp cadastrado.');
    expect(semNinguemParaMandar(zap, nada, { ...todos, pessoas: 0 })).toBe('Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.');
  });
  it('só para supervisores, o motivo fala deles', () => {
    const sup = (o: Partial<DoPublico>) => semNinguemParaMandar(zap, nada, { ...todos, ...o, soSupervisores: true });
    expect(sup({ pessoas: 0 })).toBe('Nenhum cliente deste público tem um supervisor ainda: não há para quem mandar.');
    expect(sup({ faltam: 0 })).toBe('Todos os supervisores já viram: não há para quem mandar.');
    expect(sup({ faltam: 1 })).toBe('De quem ainda não viu, ninguém tem WhatsApp cadastrado.');
    expect(sup({})).toBe('Nenhum supervisor deste público tem WhatsApp cadastrado.');
  });
});
