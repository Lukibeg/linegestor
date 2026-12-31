/**
 * As contas das telas da Base dos clientes › Avisos e Uso (2.5): o que a tela diz do envio de um aviso (enviando, terminou,
 * parou no meio), a frase de cada canal, a conta de a quem vai e para quem é o aviso.
 */
import { describe, expect, it } from 'vitest';
import type { AvisoDoPortalNaEquipe, ContatoDoAcesso, EnvioDoAviso, ModeloDoLineChat, OpcoesDoWhatsAppNoAviso, QuemNoTutorial } from '@gestor/shared';
import type { AcessoPortal } from '../../api/types.js';
import {
  acessosSemWhatsApp, clientesDeFora, contaDosDestinatarios, envioDeAntes, envioPorExtenso, escolhaInicial, mensagensQueSaem, oQueMudaNosContatos, paraQuemVai, quantosJaViram, quemNaoRecebe, estadoDoEnvio, listaDoUso, naoResolveuEmCem,
  novidadesParaEscolher, paineisSemQuemAvisar, paraQuemE, quandoDoAviso, resumoDoCanal, semSupervisor, trocarDeLugar,
} from './contas.js';

const AGORA = new Date('2026-12-07T15:00:00.000Z');
const haMinutos = (n: number) => new Date(AGORA.getTime() - n * 60_000).toISOString();
const aviso = (o: Partial<AvisoDoPortalNaEquipe> = {}): AvisoDoPortalNaEquipe => ({
  id: 'a1', titulo: 'Manutenção', texto: null, tom: 'manutencao', desde: haMinutos(5), fim: null, soSupervisores: false, link: 'https://gestao.exemplo.com.br/portal/aviso/abc', artigo: null, whatsapp: null, publico: 'todos', produtos: [], clientes: [], situacao: 'no_ar',
  mandarEmail: false, mandarWhatsapp: false, envio: null, enviosAnteriores: [], viram: { pessoas: 0, de: 12 }, criadoPor: 'Marina Costa', criadoEm: haMinutos(5), ...o,
});
const envio = (o: Partial<EnvioDoAviso> = {}): EnvioDoAviso => ({ email: null, whatsapp: null, comecouEm: haMinutos(5), terminouEm: null, ...o });

describe('o envio de um aviso, como a tela conta', () => {
  it('sem canal marcado, não há envio', () => {
    expect(estadoDoEnvio(aviso(), AGORA)).toBe('sem_envio');
  });
  it('com o canal marcado e sem o fim, está enviando (o servidor manda em segundo plano)', () => {
    expect(estadoDoEnvio(aviso({ mandarEmail: true }), AGORA)).toBe('enviando');
    expect(estadoDoEnvio(aviso({ mandarWhatsapp: true, envio: envio() }), AGORA)).toBe('enviando');
  });
  it('com o fim guardado, terminou', () => {
    expect(estadoDoEnvio(aviso({ mandarEmail: true, envio: envio({ terminouEm: haMinutos(4) }) }), AGORA)).toBe('terminou');
  });
  it('meia hora sem terminar: parou no meio (o servidor reiniciou durante o envio)', () => {
    expect(estadoDoEnvio(aviso({ mandarEmail: true, criadoEm: haMinutos(31) }), AGORA)).toBe('parou');
    expect(estadoDoEnvio(aviso({ mandarEmail: true, criadoEm: haMinutos(90), envio: envio({ comecouEm: haMinutos(31) }) }), AGORA)).toBe('parou');
    // o que começou há pouco ainda está indo, mesmo num aviso antigo que não tinha o começo guardado
    expect(estadoDoEnvio(aviso({ mandarEmail: true, criadoEm: haMinutos(90), envio: envio({ comecouEm: haMinutos(2) }) }), AGORA)).toBe('enviando');
  });
});

describe('a frase de cada canal', () => {
  it('quantos foram, do total; e quantos não foram', () => {
    expect(resumoDoCanal('email', { total: 18, enviados: 18, falhas: [] })).toBe('18 de 18 e-mails');
    expect(resumoDoCanal('whatsapp', { total: 15, enviados: 14, falhas: [{ para: '5571999990000', erro: 'x' }] })).toBe('14 de 15 WhatsApps (1 não foi)');
    expect(resumoDoCanal('whatsapp', { total: 9, enviados: 6, falhas: [] })).toBe('6 de 9 WhatsApps (3 não foram)');
    expect(resumoDoCanal('email', { total: 1, enviados: 1, falhas: [] })).toBe('1 de 1 e-mail');
  });
  it('enquanto manda, só até onde foi: o que falta ainda não é "não foi"', () => {
    expect(resumoDoCanal('whatsapp', { total: 50, enviados: 20, falhas: [] }, true)).toBe('20 de 50 WhatsApps');
  });
  it('sem ninguém para receber, diz; canal não marcado, nada', () => {
    expect(resumoDoCanal('email', { total: 0, enviados: 0, falhas: [] })).toBe('nenhum e-mail cadastrado para mandar');
    expect(resumoDoCanal('whatsapp', { total: 0, enviados: 0, falhas: [] })).toBe('nenhum WhatsApp cadastrado para mandar');
    expect(resumoDoCanal('email', null)).toBeNull();
  });
});

describe('o que já foi mandado por fora, numa frase (2.6.6)', () => {
  const d = (iso: string) => `[${iso}]`;
  const zap = { total: 15, enviados: 14, falhas: [] };
  const pelo = { numero: '557130348350', modelo: 'Aviso do portal' };
  it('o primeiro envio: quantos foram, por qual número e com qual modelo', () => {
    expect(envioPorExtenso({ envio: envio({ email: { total: 18, enviados: 18, falhas: [] }, whatsapp: zap }), whatsapp: pelo }, d)).toBe('Mandado por fora: 18 de 18 e-mails e 14 de 15 WhatsApps (1 não foi), pelo (71) 3034-8350 (modelo Aviso do portal).');
    expect(envioPorExtenso({ envio: envio({ whatsapp: zap, soQuemNaoViu: true }), whatsapp: pelo }, d)).toBe('Mandado por fora, só para quem ainda não tinha visto: 14 de 15 WhatsApps (1 não foi), pelo (71) 3034-8350 (modelo Aviso do portal).');
  });
  it('mandado de novo: quando, por quem e para quem', () => {
    const de = (o: Partial<EnvioDoAviso>) => envioPorExtenso({ envio: envio({ por: 'Marina Costa', comecouEm: '2026-12-31T13:00:00.000Z', whatsapp: { total: 2, enviados: 2, falhas: [] }, ...o }), whatsapp: pelo }, d);
    expect(de({ soQuemNaoViu: true })).toBe('Mandado de novo em [2026-12-31T13:00:00.000Z] por Marina Costa, só para quem ainda não tinha visto: 2 de 2 WhatsApps, pelo (71) 3034-8350 (modelo Aviso do portal).');
    expect(de({ soQuemNaoViu: false })).toMatch(/^Mandado de novo em \[.*\] por Marina Costa, para todos: 2 de 2 WhatsApps, pelo/);
    // só o e-mail foi desta vez: o número e o modelo são os do envio de antes, e não entram
    expect(de({ soQuemNaoViu: true, whatsapp: null, email: { total: 3, enviados: 3, falhas: [] } })).toMatch(/: 3 de 3 e-mails\.$/);
  });
  it('os de antes: quando, quantos e para quem', () => {
    expect(envioDeAntes(envio({ comecouEm: '2026-12-30T12:00:00.000Z', whatsapp: zap }), d)).toBe('[2026-12-30T12:00:00.000Z]: 14 de 15 WhatsApps (1 não foi)');
    expect(envioDeAntes(envio({ comecouEm: '2026-12-30T12:00:00.000Z', whatsapp: zap, soQuemNaoViu: true, por: 'Luan' }), d)).toBe('[2026-12-30T12:00:00.000Z], por Luan: 14 de 15 WhatsApps (1 não foi), só para quem ainda não tinha visto');
  });
  it('quantas mensagens saem, pelos canais marcados', () => {
    const c = { emails: 1, whatsapps: 61 };
    expect(mensagensQueSaem({ mandarEmail: true, mandarWhatsapp: true }, c)).toBe('1 e-mail e 61 WhatsApps');
    expect(mensagensQueSaem({ mandarEmail: false, mandarWhatsapp: true }, c)).toBe('61 WhatsApps');
    expect(mensagensQueSaem({ mandarEmail: true, mandarWhatsapp: false }, { emails: 0, whatsapps: 3 })).toBe('nenhum e-mail');
  });
});

describe('quantas pessoas já viram a notícia ou o aviso (2.6.6)', () => {
  it('de quantas têm acesso ao portal, com o singular certo', () => {
    const viram = (pessoas: number, de: number) => quantosJaViram({ pessoas, de });
    expect(viram(9, 40)).toBe('9 de 40 pessoas com acesso ao portal já viram');
    expect(viram(1, 40)).toBe('1 de 40 pessoas com acesso ao portal já viu');
    expect(viram(0, 40)).toBe('Nenhuma das 40 pessoas com acesso ao portal viu ainda');
    expect(viram(40, 40)).toBe('As 40 pessoas com acesso ao portal já viram');
    expect(viram(1, 1)).toBe('A única pessoa com acesso ao portal já viu');
    expect(viram(0, 1)).toBe('A única pessoa com acesso ao portal ainda não viu');
    expect(viram(0, 0)).toBe('Ninguém deste público tem acesso ao portal ainda');
  });
  it('no que é só para supervisores, de quantos supervisores', () => {
    const viram = (pessoas: number, de: number) => quantosJaViram({ pessoas, de }, true);
    expect(viram(3, 5)).toBe('3 de 5 supervisores já viram');
    expect(viram(1, 5)).toBe('1 de 5 supervisores já viu');
    expect(viram(0, 5)).toBe('Nenhum dos 5 supervisores viu ainda');
    expect(viram(5, 5)).toBe('Os 5 supervisores já viram');
    expect(viram(1, 1)).toBe('O único supervisor já viu');
    expect(viram(0, 1)).toBe('O único supervisor ainda não viu');
    expect(viram(0, 0)).toBe('Nenhum cliente deste público tem um supervisor ainda');
  });
  it('de quem falta, quem não recebe pelos canais marcados', () => {
    const f = (nome: string, whatsapp: boolean, email = false) => ({ nome, login: nome, cliente: 'Clínica Aurora', email, whatsapp });
    const so = { mandarEmail: false, mandarWhatsapp: true };
    expect(quemNaoRecebe([f('Juliana', true)], so)).toBeNull();
    expect(quemNaoRecebe([f('Juliana', true), f('Recepção', false)], so)).toBe('1 não recebe, sem WhatsApp cadastrado: Recepção.');
    expect(quemNaoRecebe([f('Ana', false, true), f('Recepção', false)], so)).toBe('2 não recebem, sem WhatsApp cadastrado: Ana, Recepção.');
    expect(quemNaoRecebe([f('Ana', false, true), f('Recepção', false)], { mandarEmail: true, mandarWhatsapp: true })).toBe('1 não recebe, sem WhatsApp nem e-mail cadastrado: Recepção.');
    expect(quemNaoRecebe(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => f(n, false)), so)).toBe('7 não recebem, sem WhatsApp cadastrado: A, B, C, D, E e mais 2.');
    // nada marcado ainda: não há o que dizer
    expect(quemNaoRecebe([f('Recepção', false)], { mandarEmail: false, mandarWhatsapp: false })).toBeNull();
  });
});

describe('o acesso com o WhatsApp e o e-mail da pessoa (2.6.6, decisão 0083)', () => {
  const duda = { id: 'c1', nome: 'Duda', whatsapp: '5571999990104', email: null };
  const diz = (r: Parameters<typeof oQueMudaNosContatos>[0], nome = 'Eduarda Alves', whatsapp: string | null = duda.whatsapp) => oQueMudaNosContatos(r, { nome, whatsapp, cliente: 'Clínica Aurora' });
  const liga = (o: Partial<Extract<ContatoDoAcesso, { faz: 'liga' }>> = {}): ContatoDoAcesso => ({ faz: 'liga', contato: duda, muda: [], fica: { whatsapp: duda.whatsapp, email: null }, escolhido: true, ...o });
  it('a pessoa escrita à mão: entra nos Contatos, ou já está lá', () => {
    expect(diz({ faz: 'cria' })).toBe('Eduarda Alves entra nos Contatos de Clínica Aurora.');
    expect(diz(liga({ escolhido: false }))).toBe('Já está nos Contatos, com o nome Duda: o acesso usa esse contato.');
    expect(diz(liga({ escolhido: false, muda: ['email'], fica: { whatsapp: duda.whatsapp, email: 'duda@aurora.com.br' } }))).toBe('Já está nos Contatos, com o nome Duda: o acesso usa esse contato, e o e-mail entra nele.');
    expect(diz(liga({ escolhido: false }), 'Duda')).toBe('Já está nos Contatos: o acesso usa esse contato.');
    expect(diz(liga({ escolhido: false, muda: ['whatsapp', 'email'], fica: { whatsapp: '5571999990105', email: 'duda@aurora.com.br' } }), 'duda')).toBe('Já está nos Contatos: o acesso usa esse contato, e o WhatsApp e o e-mail entram nele.');
  });
  it('achada só pelo nome: diz de quem é o número que vai valer', () => {
    expect(diz(liga({ escolhido: false }), 'Duda', null)).toBe('Já está nos Contatos: o acesso usa esse contato. O WhatsApp é o (71) 99999-0104.');
    // o contato também não tem número: quem avisa que falta é a tela
    expect(diz(liga({ escolhido: false, fica: { whatsapp: null, email: null } }), 'Duda', null)).toBe('Já está nos Contatos: o acesso usa esse contato.');
  });
  it('a escolhida nos Contatos: o que troca e o que sai de lá', () => {
    expect(diz(liga())).toBeNull();
    expect(diz(liga({ muda: ['whatsapp', 'email'], fica: { whatsapp: '5571999990105', email: 'duda@aurora.com.br' } }))).toBe('Nos Contatos, muda também o WhatsApp e o e-mail de Duda.');
    expect(diz(liga({ muda: ['whatsapp'], fica: { whatsapp: null, email: null } }))).toBe('Nos Contatos, Duda fica sem WhatsApp.');
    expect(diz(liga({ muda: ['whatsapp', 'email'], fica: { whatsapp: null, email: 'duda@aurora.com.br' } }))).toBe('Nos Contatos, muda também o e-mail de Duda. Nos Contatos, Duda fica sem WhatsApp.');
  });
  it('sem nada escrito, ou com o que não confere, não há o que dizer (o erro aparece à parte)', () => {
    expect(diz({ faz: 'nada' })).toBeNull();
    expect(diz({ erro: 'O contato João já tem esse WhatsApp neste cliente.' })).toBeNull();
    expect(diz({ faz: 'cria' }, ' ')).toBeNull();
  });
  it('o cliente que ainda não tem um supervisor (o bloqueado não conta), para o Dar acesso lembrar', () => {
    const a = (clienteId: string, supervisor: boolean, situacao: AcessoPortal['situacao'] = 'ativo') => ({ clienteId, supervisor, situacao }) as AcessoPortal;
    expect(semSupervisor([a('aurora', false), a('norte', true)], 'aurora')).toBe(true);
    expect(semSupervisor([a('aurora', false), a('aurora', true)], 'aurora')).toBe(false);
    expect(semSupervisor([a('aurora', true, 'bloqueado')], 'aurora')).toBe(true);
    expect(semSupervisor([], 'aurora')).toBe(true);
  });
  it('quem está sem WhatsApp: só entre os que recebem (o bloqueado e o de fora da base não contam)', () => {
    const a = (nome: string, situacao: AcessoPortal['situacao'], whatsapp: string | null = null) => ({ nome, situacao, whatsapp }) as AcessoPortal;
    expect(acessosSemWhatsApp([a('Ana', 'ativo'), a('Bia', 'ativo', '5571999990101'), a('Caio', 'sem_senha'), a('Davi', 'bloqueado'), a('Eva', 'fora_da_base')]).map((x) => x.nome)).toEqual(['Ana', 'Caio']);
  });
});

describe('o número e o modelo do WhatsApp do aviso (2.6.6)', () => {
  const modelo = (o: Partial<ModeloDoLineChat> = {}): ModeloDoLineChat => ({
    id: 'm1', nome: 'Aviso Ingline', texto: 'Veja:\n[LINK]\nIngline', cabecalho: null, rodape: null, variaveis: ['LINK'], botoes: [], tipoArquivo: 'UNDEFINED', categoria: 'Utilidade', ...o,
  });
  const boleto = modelo({ id: 'm2', nome: 'boleto_do_mes', texto: 'Olá, [nome]! Seu boleto.', variaveis: ['nome'] });
  const opcoes = (o: Partial<OpcoesDoWhatsAppNoAviso> = {}): OpcoesDoWhatsAppNoAviso => ({
    falta: null, numeros: [{ numero: '557130348350', modelos: [modelo(), boleto], naoAprovados: [] }], escolha: null, linkDeExemplo: 'https://gestao.exemplo.com.br/portal/aviso/exemplo', ...o,
  });

  it('na primeira vez: o único número, e o modelo que tem cara de aviso, com o link já no lugar', () => {
    expect(escolhaInicial(opcoes())).toEqual({ numero: '557130348350', modeloId: 'm1', variaveis: { LINK: '{link}' } });
    // dois com cara de aviso, ou nenhum: a pessoa escolhe
    expect(escolhaInicial(opcoes({ numeros: [{ numero: '557130348350', modelos: [modelo(), modelo({ id: 'm3', nome: 'Novidades do mês' })], naoAprovados: [] }] }))).toEqual({ numero: '557130348350', modeloId: '', variaveis: {} });
    expect(escolhaInicial(opcoes({ numeros: [{ numero: '557130348350', modelos: [boleto], naoAprovados: [] }] })).modeloId).toBe('');
    // mais de um número oficial: idem
    expect(escolhaInicial(opcoes({ numeros: [{ numero: '1', modelos: [modelo()], naoAprovados: [] }, { numero: '2', modelos: [], naoAprovados: [] }] }))).toEqual({ numero: '', modeloId: '', variaveis: {} });
    expect(escolhaInicial(opcoes({ numeros: [] }))).toEqual({ numero: '', modeloId: '', variaveis: {} });
  });
  it('depois, abre com a escolha do último aviso — se o número e o modelo ainda estão lá', () => {
    const escolha = { numero: '557130348350', modeloId: 'm2', variaveis: { nome: 'cliente' } };
    expect(escolhaInicial(opcoes({ escolha }))).toEqual({ numero: '557130348350', modeloId: 'm2', variaveis: { nome: 'cliente' } });
    // o modelo saiu do LineChat (ou perdeu a aprovação): vale como na primeira vez
    expect(escolhaInicial(opcoes({ escolha: { ...escolha, modeloId: 'saiu' } }))).toEqual({ numero: '557130348350', modeloId: 'm1', variaveis: { LINK: '{link}' } });
  });
});

describe('o que o link do aviso abre', () => {
  it('as notícias primeiro, depois os tutoriais, cada um dizendo o que é', () => {
    const t = (id: string, titulo: string, produto: string | null = null) => ({ id, titulo, soSupervisores: false, produto: produto ? { id: 'p', nome: produto, cor: '#000' } : null });
    expect(novidadesParaEscolher([t('n1', 'A URA ficou mais rápida', 'LinePBX'), t('n2', 'Fim de ano')], [t('t1', 'Como transferir', 'LinePBX')])).toEqual([
      { id: 'n1', nome: 'A URA ficou mais rápida', dica: 'notícia · LinePBX' }, { id: 'n2', nome: 'Fim de ano', dica: 'notícia' }, { id: 't1', nome: 'Como transferir', dica: 'tutorial · LinePBX' },
    ]);
    expect(novidadesParaEscolher([{ ...t('n3', 'O painel novo', 'LineChat'), soSupervisores: true }], [])).toEqual([{ id: 'n3', nome: 'O painel novo', dica: 'notícia · LineChat · só supervisores' }]);
  });
});

describe('a conta de a quem o aviso vai', () => {
  const pessoa = (nome: string) => ({ nome, login: nome, cliente: 'Clínica Aurora', email: true, whatsapp: true });
  const conta = (clientes: number, pessoas: number, semAcesso: string[] = []) => ({ clientes, semAcesso, pessoas: Array.from({ length: pessoas }, (_, i) => pessoa(`P${i}`)) });
  it('as pessoas que recebem e de quantos clientes elas são, com o singular certo', () => {
    expect(contaDosDestinatarios(conta(7, 9, ['A', 'B']), false)).toBe('Neste público hoje: 9 pessoas com acesso ao portal, de 5 clientes.');
    expect(contaDosDestinatarios(conta(1, 1), false)).toBe('Neste público hoje: 1 pessoa com acesso ao portal, de 1 cliente.');
    expect(contaDosDestinatarios(conta(7, 3, ['A', 'B', 'C', 'D']), true)).toBe('Neste público hoje: 3 supervisores, de 3 clientes.');
    expect(contaDosDestinatarios(conta(4, 1, ['A', 'B', 'C']), true)).toBe('Neste público hoje: 1 supervisor, de 1 cliente.');
  });
  it('sem cliente no público, ou sem ninguém para receber, diz', () => {
    expect(contaDosDestinatarios(conta(0, 0), false)).toBe('Nenhum cliente da base entra neste público.');
    expect(contaDosDestinatarios(conta(2, 0, ['A', 'B']), false)).toBe('Ninguém deste público tem acesso ao portal ainda.');
    expect(contaDosDestinatarios(conta(2, 0, ['A', 'B']), true)).toBe('Nenhum cliente deste público tem um supervisor ainda.');
  });
  it('os clientes que ficam de fora, por não ter ninguém com acesso ao portal (ou nenhum supervisor)', () => {
    const fora = (clientes: number, semAcesso: string[], soSupervisores = false) => clientesDeFora({ clientes, semAcesso }, soSupervisores);
    expect(fora(12, [])).toBeNull();
    expect(fora(12, ['Clínica Aurora'])).toBe('1 cliente fica de fora, sem ninguém com acesso ao portal: Clínica Aurora.');
    expect(fora(12, ['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toBe('7 clientes ficam de fora, sem ninguém com acesso ao portal: A, B, C, D, E e mais 2.');
    expect(fora(12, ['A', 'B'], true)).toBe('2 clientes ficam de fora, sem supervisor: A, B.');
    // todos de fora: a conta já disse
    expect(fora(2, ['A', 'B'])).toBeNull();
  });
  it('no mandar de novo: quem falta ou todos', () => {
    const vai = (o: { pessoas?: number; faltam?: number; soSupervisores?: boolean }, so: boolean) => paraQuemVai({ pessoas: o.pessoas ?? 6, soSupervisores: !!o.soSupervisores, naoViram: Array.from({ length: o.faltam ?? 0 }, (_, i) => pessoa(`P${i}`)) }, so);
    expect(vai({ faltam: 4 }, true)).toBe('4 pessoas com acesso ao portal ainda não viram.');
    expect(vai({ faltam: 1 }, true)).toBe('1 pessoa com acesso ao portal ainda não viu.');
    expect(vai({ faltam: 2, soSupervisores: true }, true)).toBe('2 supervisores ainda não viram.');
    expect(vai({ faltam: 4 }, false)).toBe('6 pessoas com acesso ao portal, também quem já viu.');
    expect(vai({ pessoas: 1, soSupervisores: true }, false)).toBe('1 supervisor, também quem já viu.');
    // ninguém falta, ou ninguém tem acesso: a tela diz, e não manda
    expect(vai({}, true)).toBe('Todo mundo com acesso ao portal já viu: não há para quem mandar.');
    expect(vai({ soSupervisores: true }, true)).toBe('Todos os supervisores já viram: não há para quem mandar.');
    expect(vai({ pessoas: 0 }, true)).toBe('Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.');
    expect(vai({ pessoas: 0, soSupervisores: true }, false)).toBe('Nenhum cliente deste público tem um supervisor ainda: não há para quem mandar.');
  });
});

describe('para quem é o aviso', () => {
  it('todos, por produto e os clientes escolhidos (os três primeiros, e quantos mais)', () => {
    expect(paraQuemE(aviso())).toBe('Todos os clientes');
    expect(paraQuemE(aviso({ publico: 'produtos', produtos: [{ id: 'p1', nome: 'LinePBX' }, { id: 'p2', nome: 'LineChat' }] }))).toBe('Quem tem LinePBX ou LineChat');
    expect(paraQuemE(aviso({ publico: 'clientes', clientes: [{ id: 'c1', nome: 'Clínica Aurora' }] }))).toBe('Clínica Aurora');
    const cinco = ['A', 'B', 'C', 'D', 'E'].map((nome) => ({ id: nome, nome }));
    expect(paraQuemE(aviso({ publico: 'clientes', clientes: cinco }))).toBe('A, B, C e mais 2');
  });
});

describe('o tutorial que não resolve', () => {
  it('de cada cem respostas, quantas disseram que não', () => {
    expect(naoResolveuEmCem({ sim: 1, nao: 3 })).toBe(75);
    expect(naoResolveuEmCem({ sim: 2, nao: 0 })).toBe(0);
    expect(naoResolveuEmCem({ sim: 0, nao: 0 })).toBe(0);
    expect(naoResolveuEmCem({ sim: 1, nao: 2 })).toBe(67);
  });
});

describe('o número da tabela do Uso abre quem está nele (08/12)', () => {
  const pessoa = (nome: string, cliente: string) => ({ nome, login: nome.toLowerCase(), cliente });
  const q: QuemNoTutorial = {
    numero: 7, titulo: 'Usar o seu ramal no celular', produto: 'LinePBX', dias: 30,
    respostas: [
      { ...pessoa('Carlos', 'Hospital Vale Verde'), resolveu: false, em: '2026-12-08T10:00:00.000Z' },
      { ...pessoa('Maria', 'Clínica Aurora'), resolveu: true, em: '2026-12-07T10:00:00.000Z' },
      { ...pessoa('Joana', 'Distribuidora Norte'), resolveu: true, em: '2026-12-06T10:00:00.000Z' },
    ],
    visitas: [{ ...pessoa('Maria', 'Clínica Aurora'), vezes: 3, primeira: '2026-12-01T10:00:00.000Z', ultima: '2026-12-07T09:00:00.000Z' }],
  };
  it('o "resolveu" mostra só quem marcou que resolveu; o "não resolveu", só quem marcou que não', () => {
    expect(listaDoUso(q, 'sim').map((p) => p.nome)).toEqual(['Maria', 'Joana']);
    expect(listaDoUso(q, 'nao').map((p) => p.nome)).toEqual(['Carlos']);
  });
  it('o "quem viu" mostra quem abriu, com quantas vezes', () => {
    expect(listaDoUso(q, 'viu')).toEqual([{ nome: 'Maria', login: 'maria', cliente: 'Clínica Aurora', vezes: 3, primeira: '2026-12-01T10:00:00.000Z', ultima: '2026-12-07T09:00:00.000Z' }]);
  });
});

describe('desde quando e até quando o aviso fica no ar, como a linha conta', () => {
  // a data é escrita por quem chama (a tela usa o formato de sempre): aqui, só o instante entre colchetes
  const d = (iso: string) => `[${iso}]`;
  const desde = '2026-12-06T12:00:00.000Z';
  it('no ar sem fim marcado: fica até alguém encerrar', () => {
    expect(quandoDoAviso(aviso({ desde }), d)).toBe(`No ar desde [${desde}], até alguém encerrar. Publicado por Marina Costa.`);
  });
  it('no ar com o fim marcado: diz quando sai sozinho', () => {
    const fim = '2026-12-13T02:00:00.000Z';
    expect(quandoDoAviso(aviso({ desde, fim }), d)).toBe(`No ar desde [${desde}], sai sozinho em [${fim}]. Publicado por Marina Costa.`);
  });
  it('encerrado porque o fim chegou: de quando até quando ficou', () => {
    const fim = '2026-12-07T02:00:00.000Z';
    expect(quandoDoAviso(aviso({ desde, fim, situacao: 'encerrado' }), d, AGORA)).toBe(`Ficou no ar de [${desde}] até [${fim}]. Publicado por Marina Costa.`);
  });
  it('encerrado por alguém (sem fim, ou antes do fim marcado): não inventa até quando', () => {
    expect(quandoDoAviso(aviso({ desde, situacao: 'encerrado' }), d, AGORA)).toBe(`Publicado em [${desde}] por Marina Costa. Encerrado pela equipe.`);
    expect(quandoDoAviso(aviso({ desde, fim: '2026-12-20T02:00:00.000Z', situacao: 'encerrado' }), d, AGORA)).toBe(`Publicado em [${desde}] por Marina Costa. Encerrado pela equipe.`);
  });
  it('sem o nome de quem publicou (a pessoa saiu da equipe), a frase não fica pela metade', () => {
    expect(quandoDoAviso(aviso({ desde, criadoPor: null }), d)).toBe(`No ar desde [${desde}], até alguém encerrar.`);
    expect(quandoDoAviso(aviso({ desde, criadoPor: null, situacao: 'encerrado' }), d, AGORA)).toBe(`Publicado em [${desde}]. Encerrado pela equipe.`);
  });
});

describe('os painéis dos Meus chamados sem ninguém para avisar', () => {
  const painel = (id: string, nome: string, supervisores: string[]) => ({ id, nome, ajustes: { supervisores } });
  const paineis = [painel('sup', 'Suporte', ['u1']), painel('dev', 'Desenvolvimento', []), painel('adm', 'Administrativo', [])];
  it('o painel escolhido sem supervisores entra (o aviso do portal, no chamado sem responsável, vai para os supervisores)', () => {
    expect(paineisSemQuemAvisar(['sup', 'dev'], paineis)).toEqual([{ id: 'dev', nome: 'Desenvolvimento' }]);
  });
  it('com supervisores em todos os escolhidos, nenhum; o que não foi escolhido (ou não existe mais) não conta', () => {
    expect(paineisSemQuemAvisar(['sup'], paineis)).toEqual([]);
    expect(paineisSemQuemAvisar(['sup', 'sumiu'], paineis)).toEqual([]);
    expect(paineisSemQuemAvisar([], paineis)).toEqual([]);
  });
});

describe('a ordem dos tópicos nos Ajustes (2.6)', () => {
  it('subir e descer trocam com o vizinho; o primeiro não sobe e o último não desce', () => {
    expect(trocarDeLugar(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(trocarDeLugar(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(trocarDeLugar(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(trocarDeLugar(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(trocarDeLugar(['a', 'b'], 'x', 1)).toEqual(['a', 'b']);
  });
});
