/**
 * As contas das telas da Base dos clientes › Avisos e Uso (2.5): o que a tela diz do envio de um aviso (enviando, terminou,
 * parou no meio), a frase de cada canal, a conta de a quem vai e para quem é o aviso.
 */
import { describe, expect, it } from 'vitest';
import type { AvisoDoPortalNaEquipe, EnvioDoAviso, QuemNoTutorial } from '@gestor/shared';
import { contaDosDestinatarios, estadoDoEnvio, listaDoUso, naoResolveuEmCem, paineisSemQuemAvisar, paraQuemE, quandoDoAviso, resumoDoCanal, trocarDeLugar } from './contas.js';

const AGORA = new Date('2026-12-07T15:00:00.000Z');
const haMinutos = (n: number) => new Date(AGORA.getTime() - n * 60_000).toISOString();
const aviso = (o: Partial<AvisoDoPortalNaEquipe> = {}): AvisoDoPortalNaEquipe => ({
  id: 'a1', titulo: 'Manutenção', texto: null, tom: 'manutencao', desde: haMinutos(5), fim: null, publico: 'todos', produtos: [], clientes: [], situacao: 'no_ar',
  mandarEmail: false, mandarWhatsapp: false, envio: null, criadoPor: 'Marina Costa', criadoEm: haMinutos(5), ...o,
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
  it('sem ninguém para receber, diz; canal não marcado, nada', () => {
    expect(resumoDoCanal('email', { total: 0, enviados: 0, falhas: [] })).toBe('nenhum e-mail cadastrado para mandar');
    expect(resumoDoCanal('whatsapp', { total: 0, enviados: 0, falhas: [] })).toBe('nenhum WhatsApp cadastrado para mandar');
    expect(resumoDoCanal('email', null)).toBeNull();
  });
});

describe('a conta de a quem o aviso vai', () => {
  it('a frase inteira, com o singular certo (a tela não emenda nada na frente: "Hoje são 1 cliente" não se diz)', () => {
    expect(contaDosDestinatarios({ clientes: 12, emails: 18, whatsapps: 15, semContato: [] })).toBe('Neste público hoje: 12 clientes, com 18 e-mails e 15 WhatsApps cadastrados.');
    expect(contaDosDestinatarios({ clientes: 1, emails: 1, whatsapps: 1, semContato: [] })).toBe('Neste público hoje: 1 cliente, com 1 e-mail e 1 WhatsApp cadastrados.');
    expect(contaDosDestinatarios({ clientes: 3, emails: 0, whatsapps: 2, semContato: ['Padaria'] })).toBe('Neste público hoje: 3 clientes, com nenhum e-mail e 2 WhatsApps cadastrados.');
  });
  it('sem cliente no público, diz', () => {
    expect(contaDosDestinatarios({ clientes: 0, emails: 0, whatsapps: 0, semContato: [] })).toBe('Nenhum cliente da base entra neste público.');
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
