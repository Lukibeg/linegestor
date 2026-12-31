/**
 * As contas das páginas do portal do cliente (2.5), sem tela: o menu, os avisos dispensados, a lista de chamados, as frases do
 * Início, o formulário da implantação e a conferência do print antes de mandar.
 */
import { describe, expect, it } from 'vitest';
import type { AvisoDoPortal, CampoNoPortal, ChamadoDoPortal, FaseDaImplantacao, FaseNoPortal, MostraDoPortal, ResumoDoPortal } from '@gestor/shared';
import {
  andamentoDasFases, avisosAVista, avisosNoInicio, comoAbrirChamado, destaquesDosTutoriais, diaDaNoticia, destinoAtual, destinosDoMenu, dispensar, erroDaImagem, fraseDosChamados, gravarDispensados,
  lerDispensados, fraseDoErro, mensagemParaAbrirChamado, oQueMudou, quando, separarChamados, temRespostaNova, valoresIniciais,
  gruposDosTutoriais, destinosDaBarra, assuntoDoAparelho, datasDaFase, faseAberta, gruposDosItensDaFase,
  camposSemFase, podeVerNaTela,
  dataEHora, faltaResponder, nomeDaImplantacao, prontosNaFase, proximaPergunta, resumoDaResposta, respondidasNaFase, situacaoDaPergunta,
} from './logica.js';

const TUDO: MostraDoPortal = { chamados: true, abrirChamado: true, implantacao: true, equipamentos: true, empresa: true };
const NADA: MostraDoPortal = { chamados: false, abrirChamado: false, implantacao: false, equipamentos: false, empresa: false };
const fases = (...m: Array<FaseNoPortal['momento']>): FaseNoPortal[] => m.map((momento, i) => ({ nome: `Fase ${i + 1}`, momento }));
const resumo = (o: Partial<ResumoDoPortal> = {}): ResumoDoPortal => ({ chamados: null, implantacao: null, empresa: null, equipamentos: null, ...o });
const andando = { codigo: 'IMP-2', titulo: 'Implantação', etapa: 'Curadoria', fases: fases('feita', 'atual', 'adiante'), pendentes: 6, encerrada: false };

describe('o menu do portal', () => {
  const ids = (m: MostraDoPortal, r?: ResumoDoPortal) => destinosDoMenu(m, r).map((d) => d.id);
  it('o Início, as Notícias (2.6.6) e os Tutoriais existem sempre; o resto, o que os ajustes ligam', () => {
    expect(ids(NADA)).toEqual(['inicio', 'noticias', 'tutoriais']);
    expect(ids({ ...NADA, chamados: true })).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados']);
    expect(ids({ ...NADA, empresa: true })).toEqual(['inicio', 'noticias', 'tutoriais', 'empresa']);
  });
  it('a Implantação entra quando a empresa tem uma (andando ou, desde o 2.6.1, concluída); sem nenhuma, não é uma aba vazia', () => {
    expect(ids(TUDO)).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'empresa']);
    expect(ids(TUDO, resumo())).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'empresa']);
    expect(ids(TUDO, resumo({ implantacao: andando }))).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'implantacao', 'empresa']);
    // 2.6.1 (o Luan, 14/12): concluída, continua no menu — o cliente revê as fases
    expect(ids(TUDO, resumo({ implantacao: { ...andando, encerrada: true } }))).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'implantacao', 'empresa']);
    // desligada nos ajustes, não aparece nem com o card
    expect(ids({ ...TUDO, implantacao: false }, resumo({ implantacao: andando }))).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'empresa']);
  });
  it('os Equipamentos (2.6) entram entre a Implantação e a Empresa, só quando a empresa tem aparelho (e os ajustes ligam)', () => {
    const comAparelho = resumo({ equipamentos: { total: 3 } });
    expect(ids(TUDO, comAparelho)).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'equipamentos', 'empresa']);
    expect(ids(TUDO, resumo({ implantacao: andando, equipamentos: { total: 3 } }))).toEqual(['inicio', 'noticias', 'tutoriais', 'chamados', 'implantacao', 'equipamentos', 'empresa']);
    expect(ids(TUDO, resumo())).not.toContain('equipamentos');
    expect(ids(TUDO)).not.toContain('equipamentos');
    expect(ids({ ...TUDO, equipamentos: false }, comAparelho)).not.toContain('equipamentos');
    expect(destinosDoMenu(TUDO, comAparelho).find((d) => d.id === 'equipamentos')).toEqual({ id: 'equipamentos', nome: 'Equipamentos', para: '/portal/equipamentos' });
  });
  it('a barra do celular leva até cinco; passou disso, saem para o menu da logo as Notícias (que já estão no Início) e, se ainda sobrar, a Empresa', () => {
    const barra = (r: ResumoDoPortal) => { const { naBarra, noMenuDaConta } = destinosDaBarra(destinosDoMenu(TUDO, r)); return [naBarra.map((d) => d.id), noMenuDaConta.map((d) => d.id)]; };
    expect(barra(resumo())).toEqual([['inicio', 'noticias', 'tutoriais', 'chamados', 'empresa'], []]);
    expect(barra(resumo({ equipamentos: { total: 3 } }))).toEqual([['inicio', 'tutoriais', 'chamados', 'equipamentos', 'empresa'], ['noticias']]);
    expect(barra(resumo({ implantacao: andando, equipamentos: { total: 3 } }))).toEqual([['inicio', 'tutoriais', 'chamados', 'implantacao', 'equipamentos'], ['noticias', 'empresa']]);
  });
  it('cada página marca o destino dela', () => {
    expect(destinoAtual('/portal')).toBe('inicio');
    expect(destinoAtual('/portal/')).toBe('inicio');
    expect(destinoAtual('/portal/tutoriais')).toBe('tutoriais');
    expect(destinoAtual('/portal/produto/p1')).toBe('tutoriais');
    expect(destinoAtual('/portal/busca')).toBe('tutoriais');
    expect(destinoAtual('/portal/a/12-como-transferir')).toBe('tutoriais');
    expect(destinoAtual('/portal/chamados')).toBe('chamados');
    expect(destinoAtual('/portal/chamados/novo')).toBe('chamados');
    expect(destinoAtual('/portal/chamados/SUP-440')).toBe('chamados');
    expect(destinoAtual('/portal/chamados/relatorio')).toBe('chamados');
    // as notícias (no menu desde o 2.6.6) e os avisos, ao lado delas
    expect(destinoAtual('/portal/noticias')).toBe('noticias');
    expect(destinoAtual('/portal/noticias/14-o-relatorio-chegou')).toBe('noticias');
    expect(destinoAtual('/portal/avisos')).toBe('noticias');
    expect(destinoAtual('/portal/aviso/k3mf8wq2tzan')).toBe('noticias');
    expect(destinoAtual('/portal/implantacao')).toBe('implantacao');
    expect(destinoAtual('/portal/empresa')).toBe('empresa');
    expect(destinoAtual('/portal/equipamentos')).toBe('equipamentos');
    expect(destinoAtual('/portal/conta')).toBeNull();
  });
});

describe('os avisos que a pessoa dispensou', () => {
  const aviso = (id: string): AvisoDoPortal => ({ id, titulo: `Aviso ${id}`, texto: null, tom: 'info', desde: '2026-12-06T12:00:00.000Z', fim: null, caminho: `/portal/aviso/${id}`, artigo: null, soSupervisores: false });
  it('o dispensado não aparece de novo; os outros, sim', () => {
    expect(avisosAVista([aviso('a'), aviso('b')], ['a']).map((a) => a.id)).toEqual(['b']);
    expect(avisosAVista([aviso('a')], []).map((a) => a.id)).toEqual(['a']);
  });
  it('na página do aviso (ou na da notícia que ele leva), a faixa não repete o mesmo aviso em cima; na lista, não aparece', () => {
    const comNoticia: AvisoDoPortal = { ...aviso('c'), artigo: { tipo: 'noticia', titulo: 'Fim de ano', caminho: '/portal/noticias/10-fim-de-ano' } };
    const aVista = (aqui: string) => avisosAVista([aviso('a'), aviso('b'), comNoticia], [], aqui).map((a) => a.id);
    expect(aVista('/portal')).toEqual(['a', 'b', 'c']);
    expect(aVista('/portal/aviso/a')).toEqual(['b', 'c']);
    expect(aVista('/portal/noticias/10-fim-de-ano')).toEqual(['a', 'b']);
    expect(aVista('/portal/avisos')).toEqual([]);
  });
  it('no Início, os últimos que a faixa não mostra: os encerrados e os que a pessoa fechou, até três', () => {
    const p = (id: string, situacao: 'no_ar' | 'encerrado') => ({ ...aviso(id), situacao, teste: false });
    const todos = [p('a', 'no_ar'), p('b', 'no_ar'), p('c', 'encerrado'), p('d', 'encerrado'), p('e', 'encerrado')];
    expect(avisosNoInicio(todos, ['b']).map((a) => a.id)).toEqual(['b', 'c', 'd']);
    expect(avisosNoInicio([p('a', 'no_ar')], [])).toEqual([]);
  });
  it('dispensar guarda o id sem repetir e esquece os avisos que já saíram do ar (a lista não cresce para sempre)', () => {
    expect(dispensar(['velho'], 'a', ['a', 'b'])).toEqual(['a']);
    expect(dispensar(['a'], 'a', ['a', 'b'])).toEqual(['a']);
    expect(dispensar(['a'], 'b', ['a', 'b'])).toEqual(['a', 'b']);
  });
  it('lê e grava no navegador; sem armazenamento (ou com ele quebrado), só não lembra', () => {
    const guardado = new Map<string, string>();
    const storage = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => { guardado.set(k, v); } };
    expect(lerDispensados(storage)).toEqual([]);
    gravarDispensados(storage, ['a', 'b']);
    expect(lerDispensados(storage)).toEqual(['a', 'b']);
    guardado.set('portal.avisos.dispensados', '{não é uma lista');
    expect(lerDispensados(storage)).toEqual([]);
    guardado.set('portal.avisos.dispensados', JSON.stringify(['a', 7, null]));
    expect(lerDispensados(storage)).toEqual(['a']);
    const quebrado = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } };
    expect(lerDispensados(quebrado)).toEqual([]);
    expect(() => gravarDispensados(quebrado, ['a'])).not.toThrow();
    expect(lerDispensados(null)).toEqual([]);
    expect(() => gravarDispensados(null, ['a'])).not.toThrow();
  });
});

describe('a lista de chamados', () => {
  const chamado = (codigo: string, situacao: ChamadoDoPortal['situacao'], o: Partial<ChamadoDoPortal> = {}): ChamadoDoPortal => ({
    codigo, titulo: `Chamado ${codigo}`, situacao, abertoEm: '2026-12-01T12:00:00.000Z', atualizadoEm: '2026-12-02T12:00:00.000Z', encerradoEm: null, produtos: [],
    abertoPeloPortal: false, abertoPor: null, mensagens: 0, ultimaDe: null, ...o,
  });
  it('em aberto de um lado, resolvidos e encerrados do outro (os abertos, na ordem em que vieram)', () => {
    const r = separarChamados([chamado('S-1', 'em_atendimento'), chamado('S-2', 'resolvido'), chamado('S-3', 'recebido'), chamado('S-4', 'fechado')]);
    expect(r.abertos.map((c) => c.codigo)).toEqual(['S-1', 'S-3']);
    expect(r.encerrados.map((c) => c.codigo)).toEqual(['S-2', 'S-4']);
  });
  it('o que espera uma resposta da pessoa sobe para o alto dos abertos', () => {
    const r = separarChamados([chamado('S-1', 'em_atendimento'), chamado('S-2', 'aguardando_voce'), chamado('S-3', 'recebido')]);
    expect(r.abertos.map((c) => c.codigo)).toEqual(['S-2', 'S-1', 'S-3']);
  });
  it('os encerrados vêm do que acabou por último para o mais antigo (o servidor manda pela última mexida, que não é a mesma coisa)', () => {
    const r = separarChamados([
      chamado('S-1', 'fechado', { encerradoEm: '2026-11-13T12:00:00.000Z', atualizadoEm: '2026-12-06T12:00:00.000Z' }),
      chamado('S-2', 'resolvido', { encerradoEm: '2026-12-05T12:00:00.000Z', atualizadoEm: '2026-12-05T12:00:00.000Z' }),
      chamado('S-3', 'fechado', { encerradoEm: null, atualizadoEm: '2026-11-30T12:00:00.000Z' }),
    ]);
    expect(r.encerrados.map((c) => c.codigo)).toEqual(['S-2', 'S-3', 'S-1']);
  });
  it('"a equipe respondeu": a última mensagem é da equipe e o chamado ainda está em aberto', () => {
    expect(temRespostaNova(chamado('S-1', 'em_atendimento', { mensagens: 2, ultimaDe: 'equipe' }))).toBe(true);
    expect(temRespostaNova(chamado('S-1', 'em_atendimento', { mensagens: 2, ultimaDe: 'cliente' }))).toBe(false);
    expect(temRespostaNova(chamado('S-1', 'fechado', { mensagens: 2, ultimaDe: 'equipe' }))).toBe(false);
    expect(temRespostaNova(chamado('S-1', 'recebido'))).toBe(false);
  });
});

describe('o Início', () => {
  it('a frase dos chamados, com o singular certo, e o destaque de quem espera a pessoa', () => {
    expect(fraseDosChamados({ abertos: 0, aguardandoVoce: 0, ultimo: null })).toEqual({ titulo: 'Nenhum chamado em aberto', destaque: null });
    expect(fraseDosChamados({ abertos: 1, aguardandoVoce: 0, ultimo: null })).toEqual({ titulo: '1 chamado em aberto', destaque: null });
    expect(fraseDosChamados({ abertos: 3, aguardandoVoce: 1, ultimo: null })).toEqual({ titulo: '3 chamados em aberto', destaque: '1 espera a sua resposta' });
    expect(fraseDosChamados({ abertos: 3, aguardandoVoce: 2, ultimo: null })).toEqual({ titulo: '3 chamados em aberto', destaque: '2 esperam a sua resposta' });
  });
  it('o andamento da implantação: quantas fases já foram, de quantas, e a de agora', () => {
    expect(andamentoDasFases(fases('feita', 'feita', 'atual', 'adiante'))).toEqual({ feitas: 2, total: 4, atual: 'Fase 3' });
    expect(andamentoDasFases(fases('adiante', 'adiante'))).toEqual({ feitas: 0, total: 2, atual: null });
    expect(andamentoDasFases([])).toEqual({ feitas: 0, total: 0, atual: null });
  });
});

describe('o formulário da implantação', () => {
  const campo = (id: string, tipo: CampoNoPortal['tipo'], valor: CampoNoPortal['valor'], o: Partial<CampoNoPortal> = {}): CampoNoPortal =>
    ({ id, nome: `Campo ${id}`, tipo, dica: null, opcoes: [], valor, grupo: 'Curadoria', produto: null, modo: 'preenche', em: null, arquivos: [], resposta: null, recebeArquivo: false, ...o });
  const campos = [
    campo('t', 'texto', 'Recepção'), campo('l', 'texto_longo', null), campo('n', 'numero', 12.5), campo('d', 'data', '2026-12-10'),
    campo('s', 'sim_nao', null), campo('u', 'lista', 'o1', { opcoes: [{ id: 'o1', nome: 'Um' }, { id: 'o2', nome: 'Dois' }] }),
    campo('v', 'lista_varios', ['o1'], { opcoes: [{ id: 'o1', nome: 'Um' }, { id: 'o2', nome: 'Dois' }] }),
  ];
  it('os valores como a tela edita: o texto vazio no lugar do nulo, o número com vírgula, a lista de várias como lista', () => {
    expect(valoresIniciais(campos)).toEqual({ t: 'Recepção', l: '', n: '12,5', d: '2026-12-10', s: null, u: 'o1', v: ['o1'] });
  });
  it('sem mexer em nada, não há o que mandar', () => {
    expect(oQueMudou(campos, valoresIniciais(campos))).toEqual({});
  });
  it('só o que mudou vai para o servidor; o apagado vai como nulo', () => {
    const v = { ...valoresIniciais(campos), t: '', l: 'Ramal 201: Maria\nRamal 202: João', s: false, v: ['o1', 'o2'] };
    expect(oQueMudou(campos, v)).toEqual({ t: null, l: 'Ramal 201: Maria\nRamal 202: João', s: false, v: ['o1', 'o2'] });
  });
  it('o espaço em volta e a ordem das opções marcadas não contam como mudança', () => {
    expect(oQueMudou(campos, { ...valoresIniciais(campos), t: '  Recepção ' })).toEqual({});
    const dois = [campo('v', 'lista_varios', ['o1', 'o2'])];
    expect(oQueMudou(dois, { v: ['o2', 'o1'] })).toEqual({});
    expect(oQueMudou(dois, { v: [] })).toEqual({ v: null });
  });
});

describe('o print do chamado, antes de mandar', () => {
  const MB = 1024 * 1024;
  it('aceita imagem de até 5 MB', () => {
    expect(erroDaImagem({ name: 'tela.png', type: 'image/png', size: 2 * MB }, 0)).toBeNull();
    expect(erroDaImagem({ name: 'foto.jpg', type: 'image/jpeg', size: 5 * MB }, 2)).toBeNull();
  });
  it('recusa o que não é imagem, a imagem grande demais e a quarta', () => {
    expect(erroDaImagem({ name: 'contrato.pdf', type: 'application/pdf', size: MB }, 0)).toBe('contrato.pdf não é uma imagem. Mande um print (PNG ou JPG).');
    expect(erroDaImagem({ name: 'video.png', type: 'image/png', size: 5 * MB + 1 }, 0)).toBe('video.png é grande demais: cada imagem vai até 5 MB.');
    expect(erroDaImagem({ name: 'tela.png', type: 'image/png', size: MB }, 3)).toBe('São até 3 imagens por chamado.');
    // o desenho vetorial não é print: o servidor só aceita PNG, JPG, WEBP e GIF
    expect(erroDaImagem({ name: 'logo.svg', type: 'image/svg+xml', size: 1000 }, 0)).toBe('logo.svg não é uma imagem. Mande um print (PNG ou JPG).');
  });
});

describe('quando foi, em palavras (o cliente lê "ontem às 9:30", não "há 1 d")', () => {
  // no relógio de quem está olhando (o fuso do aparelho)
  const AGORA = new Date(2026, 11, 7, 15, 0, 0);
  const em = (ano: number, mes: number, dia: number, h = 12, min = 0) => new Date(ano, mes - 1, dia, h, min, 0).toISOString();
  it('o que acabou de acontecer', () => {
    expect(quando(new Date(AGORA.getTime() - 20_000).toISOString(), AGORA)).toBe('agora há pouco');
    expect(quando(new Date(AGORA.getTime() - 60_000).toISOString(), AGORA)).toBe('há 1 minuto');
    expect(quando(new Date(AGORA.getTime() - 25 * 60_000).toISOString(), AGORA)).toBe('há 25 minutos');
  });
  it('hoje e ontem, com a hora', () => {
    expect(quando(em(2026, 12, 7, 9, 5), AGORA)).toBe('hoje às 09:05');
    expect(quando(em(2026, 12, 6, 23, 40), AGORA)).toBe('ontem às 23:40');
  });
  it('nesta semana, em dias; depois, o dia e o mês; de outro ano, a data inteira', () => {
    expect(quando(em(2026, 12, 4), AGORA)).toBe('há 3 dias');
    expect(quando(em(2026, 12, 1), AGORA)).toBe('há 6 dias');
    expect(quando(em(2026, 11, 20), AGORA)).toBe('20 de novembro');
    expect(quando(em(2025, 12, 20), AGORA)).toBe('20/12/2025');
  });
  it('o que não é uma data não quebra a tela', () => {
    expect(quando('', AGORA)).toBe('');
    expect(quando('ontem', AGORA)).toBe('');
  });
});

describe('o erro como o cliente lê', () => {
  const outra = (e: unknown) => `servidor: ${(e as Error).message}`;
  it('o limite de pedidos (o servidor responde em inglês) vira uma frase em português', () => {
    const limite = Object.assign(new Error('Rate limit exceeded, retry in 10 minutes'), { status: 429 });
    expect(fraseDoErro(limite, outra)).toBe('Muitos pedidos em pouco tempo. Espere alguns minutos e tente de novo, ou chame o suporte.');
  });
  it('os outros erros ficam com a frase do servidor', () => {
    expect(fraseDoErro(Object.assign(new Error('Este chamado está encerrado.'), { status: 400 }), outra)).toBe('servidor: Este chamado está encerrado.');
    expect(fraseDoErro(new Error('Sem conexão'), outra)).toBe('servidor: Sem conexão');
  });
});

describe('o Abrir chamado (08/12: com o formulário desligado, o botão leva para o WhatsApp do suporte)', () => {
  it('o formulário, quando os ajustes ligam; senão, o WhatsApp do suporte; sem os dois, o botão não aparece', () => {
    expect(comoAbrirChamado({ abrirChamado: true }, '(71) 3034-8350')).toBe('portal');
    expect(comoAbrirChamado({ abrirChamado: true }, null)).toBe('portal');
    expect(comoAbrirChamado({ abrirChamado: false }, '(71) 3034-8350')).toBe('whatsapp');
    expect(comoAbrirChamado({ abrirChamado: false }, null)).toBeNull();
    expect(comoAbrirChamado({ abrirChamado: false }, '')).toBeNull();
    // um número que não dá para chamar não vira um WhatsApp sem destino
    expect(comoAbrirChamado({ abrirChamado: false }, '123')).toBeNull();
  });
  it('a mensagem pronta diz quem é, de que empresa e, quando a página sabe, sobre o quê', () => {
    expect(mensagemParaAbrirChamado({ nome: 'Maria Souza', empresa: 'Clínica Aurora' })).toBe('Olá! Sou Maria Souza, da empresa Clínica Aurora. Quero abrir um chamado.');
    expect(mensagemParaAbrirChamado({ nome: 'Carlos Lima', empresa: 'Hospital Vale Verde', sobre: 'sobre o tutorial “Como transferir uma ligação”', link: 'https://ajuda.exemplo/portal/a/2' }))
      .toBe('Olá! Sou Carlos Lima, da empresa Hospital Vale Verde. Quero abrir um chamado sobre o tutorial “Como transferir uma ligação”.\nhttps://ajuda.exemplo/portal/a/2');
    expect(mensagemParaAbrirChamado({ nome: 'Maria Souza', empresa: 'Clínica Aurora', sobre: '  ' })).toBe('Olá! Sou Maria Souza, da empresa Clínica Aurora. Quero abrir um chamado.');
  });
});

describe('o dia da notícia (08/12): o dia, sem a hora', () => {
  const AGORA = new Date(2026, 11, 8, 10, 0, 0);
  const em = (ano: number, mes: number, dia: number, h = 12) => new Date(ano, mes - 1, dia, h, 0, 0).toISOString();
  it('hoje, ontem, o dia e o mês; de outro ano, com o ano', () => {
    expect(diaDaNoticia(em(2026, 12, 8, 8), AGORA)).toBe('Hoje');
    expect(diaDaNoticia(em(2026, 12, 7, 23), AGORA)).toBe('Ontem');
    expect(diaDaNoticia(em(2026, 12, 2), AGORA)).toBe('2 de dezembro');
    expect(diaDaNoticia(em(2025, 12, 20), AGORA)).toBe('20 de dezembro de 2025');
    expect(diaDaNoticia('', AGORA)).toBe('');
  });
});

describe('o destaque da página Tutoriais (08/12: "o tutorial geral com todo o passeio pelo módulo")', () => {
  const t = (id: string, destaque: boolean) => ({ id, destaque });
  it('os marcados, na ordem da lista, até seis; sem marcado, nada', () => {
    expect(destaquesDosTutoriais([t('a', false), t('b', true), t('c', false), t('d', true)]).map((x) => x.id)).toEqual(['b', 'd']);
    expect(destaquesDosTutoriais([t('a', false)])).toEqual([]);
    expect(destaquesDosTutoriais(Array.from({ length: 9 }, (_, i) => t(`x${i}`, true)))).toHaveLength(6);
  });
});

describe('os tutoriais agrupados no portal (2.6: por produto e, dentro, pelos tópicos)', () => {
  const pbx = { id: 'p1', nome: 'LinePBX', cor: '#1d4ed8' };
  const chat = { id: 'p2', nome: 'LineChat', cor: '#16a34a' };
  const equipamento = { id: 't1', nome: 'Equipamento', ordem: 0 };
  const web = { id: 't2', nome: 'LinePBX Web', ordem: 1 };
  const t = (titulo: string, produto: typeof pbx | null, topico: typeof equipamento | null) => ({ titulo, produto, topico });
  const itens = [
    t('Como transferir', pbx, null), t('O telefone da mesa', pbx, equipamento), t('Entrar na fila', pbx, web), t('Ramal no celular', pbx, equipamento),
    t('Responder uma conversa', chat, null), t('Abrir um chamado', null, null),
  ];
  const resumo = (g: ReturnType<typeof gruposDosTutoriais<(typeof itens)[number]>>) =>
    g.map((x) => [x.nome, x.topicos.map((y) => [y.nome, y.itens.map((i) => i.titulo)])]);

  it('a página Todos: um grupo por produto, pelo nome, o Geral por último; dentro, os tópicos na ordem e "Outros" no fim', () => {
    expect(resumo(gruposDosTutoriais(itens, true))).toEqual([
      ['LineChat', [['', ['Responder uma conversa']]]],
      ['LinePBX', [['Equipamento', ['O telefone da mesa', 'Ramal no celular']], ['LinePBX Web', ['Entrar na fila']], ['Outros', ['Como transferir']]]],
      ['Geral', [['', ['Abrir um chamado']]]],
    ]);
  });

  it('a página do produto: um grupo só, com os tópicos; sem tópico nenhum, uma lista só, sem subtítulo', () => {
    const doPbx = itens.filter((i) => i.produto?.id === 'p1');
    expect(resumo(gruposDosTutoriais(doPbx, false))).toEqual([
      ['', [['Equipamento', ['O telefone da mesa', 'Ramal no celular']], ['LinePBX Web', ['Entrar na fila']], ['Outros', ['Como transferir']]]],
    ]);
    expect(resumo(gruposDosTutoriais(itens.filter((i) => i.produto?.id === 'p2'), false))).toEqual([['', [['', ['Responder uma conversa']]]]]);
  });
});

describe('pedir ajuda com um aparelho (os Equipamentos, 2.6)', () => {
  const aparelho = (o: Record<string, unknown> = {}) => ({ id: 'd1', identificacao: { tipo: 'mac' as const, texto: '00:0B:82:A1:B2:C3' }, macSecundario: null, unidade: 'Matriz', modalidade: 'comodato' as const, ativo: true, desde: null, ...o });
  it('o título do chamado e o complemento da mensagem dizem o modelo, o MAC ou a série, e a unidade', () => {
    expect(assuntoDoAparelho('Grandstream GXP1610', aparelho())).toEqual({
      titulo: 'Aparelho Grandstream GXP1610 (MAC 00:0B:82:A1:B2:C3)',
      sobre: 'sobre o aparelho Grandstream GXP1610 (MAC 00:0B:82:A1:B2:C3), da unidade Matriz',
    });
    expect(assuntoDoAparelho('Grandstream DP722', aparelho({ identificacao: { tipo: 'serie', texto: 'DP722SN0041' }, unidade: null }))).toEqual({
      titulo: 'Aparelho Grandstream DP722 (N/S DP722SN0041)',
      sobre: 'sobre o aparelho Grandstream DP722 (N/S DP722SN0041)',
    });
    expect(assuntoDoAparelho('Headset Genérico', aparelho({ identificacao: null }))).toEqual({
      titulo: 'Aparelho Headset Genérico', sobre: 'sobre o aparelho Headset Genérico, da unidade Matriz',
    });
  });
  it('o título cabe no formulário (até 140 letras), mesmo com o nome do modelo comprido', () => {
    expect(assuntoDoAparelho('M'.repeat(200), aparelho()).titulo.length).toBeLessThanOrEqual(140);
  });
});

describe('a fase da implantação aberta (2.6.2)', () => {
  const fase = (o: Partial<FaseDaImplantacao>): FaseDaImplantacao => ({ nome: 'Curadoria', momento: 'feita', inicio: null, fim: null, itens: [], ...o });
  const em = (dia: string) => `2026-11-${dia}T15:00:00.000Z`;
  it('as datas em palavras: de quando a quando, em andamento, concluída, ainda vem, sem data', () => {
    expect(datasDaFase(fase({ inicio: em('03'), fim: em('10') }), false)).toBe('De 03/11/2026 a 10/11/2026');
    expect(datasDaFase(fase({ inicio: em('03'), fim: em('03') }), false)).toBe('Em 03/11/2026');
    expect(datasDaFase(fase({ momento: 'atual', inicio: em('20') }), false)).toBe('Começou em 20/11/2026 e está em andamento');
    expect(datasDaFase(fase({ momento: 'atual', inicio: em('25') }), true)).toBe('Concluída em 25/11/2026');
    expect(datasDaFase(fase({ momento: 'adiante' }), false)).toBe('Ainda vem');
    expect(datasDaFase(fase({}), false)).toBe('Sem data registrada');
  });
  it('a fase que abre sozinha: a de agora; sem itens nela (o "Implantado - Concluído"), a última de antes que tem; sem nenhuma, a primeira', () => {
    const item = { nome: 'x', produto: null, feitos: 1, total: 1 };
    expect(faseAberta([fase({ itens: [item] }), fase({ nome: 'Configuração', momento: 'atual', itens: [item] }), fase({ nome: 'Testes', momento: 'adiante' })])).toBe(1);
    expect(faseAberta([fase({ itens: [item] }), fase({ nome: 'Testes', itens: [item] }), fase({ nome: 'Implantado', momento: 'atual' })])).toBe(1);
    expect(faseAberta([fase({}), fase({ nome: 'Implantado', momento: 'atual' })])).toBe(1);
    expect(faseAberta([fase({ momento: 'adiante' })])).toBe(0);
  });
  it('os itens: separados pelo produto quando a fase tem mais de um; o feito e a conta', () => {
    const itens = [
      { nome: 'Observação', produto: null, feitos: 1, total: 1 },
      { nome: 'URA configurada', produto: 'LinePBX', feitos: 1, total: 1 },
      { nome: 'Usuários', produto: 'LineChat', feitos: 2, total: 5 },
    ];
    expect(gruposDosItensDaFase(itens)).toEqual([
      { produto: null, itens: [{ nome: 'Observação', feito: true, conta: null, em: null, campoId: null }] },
      { produto: 'LinePBX', itens: [{ nome: 'URA configurada', feito: true, conta: null, em: null, campoId: null }] },
      { produto: 'LineChat', itens: [{ nome: 'Usuários', feito: false, conta: '2 de 5', em: null, campoId: null }] },
    ]);
    // um produto só: um grupo, sem o nome
    expect(gruposDosItensDaFase([itens[1]!])).toEqual([{ produto: null, itens: [{ nome: 'URA configurada', feito: true, conta: null, em: null, campoId: null }] }]);
  });
});

describe('os campos dentro das fases (2.6.3)', () => {
  const campo = (id: string, o: Partial<CampoNoPortal> = {}): CampoNoPortal => ({
    id, nome: `Campo ${id}`, tipo: 'texto_longo', dica: null, opcoes: [], valor: null, grupo: 'Curadoria', produto: null,
    modo: 'preenche', em: null, arquivos: [], resposta: null, recebeArquivo: true, ...o,
  });
  const resposta = (valor: string | null, situacao: 'esperando' | 'descartada' = 'esperando', mandouValor = true) => ({ situacao, valor, mandouValor, arquivos: [], por: 'Maria', em: '2026-12-21T17:40:00.000Z' });
  const fase = (campoIds: string[]) => ({ nome: 'Curadoria', momento: 'atual' as const, inicio: null, fim: null, itens: campoIds.map((id) => ({ nome: id, produto: null, feitos: 0, total: 1, em: null, campoId: id })) });
  it('a resposta que espera a equipe é o que aparece para editar (e o que se compara para saber o que mudou)', () => {
    const campos = [campo('ura', { valor: 'antiga', resposta: resposta('nova') }), campo('ramais', { valor: 'card', resposta: resposta('descartada', 'descartada') }), campo('arquivo', { valor: 'card', resposta: resposta(null, 'esperando', false) })];
    expect(valoresIniciais(campos)).toEqual({ ura: 'nova', ramais: 'card', arquivo: 'card' });
    expect(oQueMudou(campos, { ura: 'nova' })).toEqual({});
    expect(oQueMudou(campos, { ura: 'antiga' })).toEqual({ ura: 'antiga' });
    // o que ele só vê não entra no formulário
    expect(valoresIniciais([campo('ip', { modo: 've', valor: '10.0.0.5' })])).toEqual({});
  });
  it('os campos sem fase (o grupo que não virou fase) vão para Outras informações', () => {
    const campos = [campo('a'), campo('b', { valor: 'ok' }), campo('c', { resposta: resposta('x') }), campo('d', { modo: 've' }), campo('solto')];
    const fases = [fase(['a', 'b', 'c', 'd'])];
    expect(camposSemFase(fases, campos).map((c) => c.id)).toEqual(['solto']);
  });
  it('a imagem e o PDF abrem na tela; o resto só baixa', () => {
    expect(podeVerNaTela({ tipo: 'image/png', nome: 'print.png' })).toBe('imagem');
    expect(podeVerNaTela({ tipo: 'application/pdf', nome: 'contrato.pdf' })).toBe('pdf');
    expect(podeVerNaTela({ tipo: 'application/octet-stream', nome: 'contrato.PDF' })).toBe('pdf');
    expect(podeVerNaTela({ tipo: 'image/svg+xml', nome: 'logo.svg' })).toBeNull();
    expect(podeVerNaTela({ tipo: 'text/csv', nome: 'ramais.csv' })).toBeNull();
  });
});

describe('a tela da implantação: uma pergunta aberta por vez (2.6.4)', () => {
  const campo = (id: string, o: Partial<CampoNoPortal> = {}): CampoNoPortal => ({
    id, nome: `Campo ${id}`, tipo: 'texto_longo', dica: null, opcoes: [], valor: null, grupo: 'Curadoria', produto: null,
    modo: 'preenche', em: null, arquivos: [], resposta: null, recebeArquivo: true, ...o,
  });
  const arquivo = (id: string) => ({ id, nome: `${id}.pdf`, tipo: 'application/pdf', tamanho: 10, em: '2026-12-21T17:40:00.000Z', url: id });
  const resposta = (situacao: 'esperando' | 'descartada', o: Partial<NonNullable<CampoNoPortal['resposta']>> = {}): CampoNoPortal['resposta'] =>
    ({ situacao, valor: 'nova', mandouValor: true, arquivos: [], por: 'Maria', em: '2026-12-21T17:40:00.000Z', ...o });
  it('o nome da implantação sem repetir o que a página já diz: o "Implantação" da frente e o nome da empresa', () => {
    expect(nomeDaImplantacao('Implantação — Clínica Irba', 'Clínica Irba')).toBeNull();
    expect(nomeDaImplantacao('Implantação — Clínica Aurora (unidade Pituba)', 'Clínica Aurora')).toBe('Clínica Aurora (unidade Pituba)');
    expect(nomeDaImplantacao('implantacao - LineChat da matriz', 'Clínica Irba')).toBe('LineChat da matriz');
    expect(nomeDaImplantacao('Virada para a nuvem', 'Clínica Irba')).toBe('Virada para a nuvem');
    expect(nomeDaImplantacao('Implantação', 'Clínica Irba')).toBeNull();
    expect(nomeDaImplantacao('CLINICA IRBA', 'Clínica Irba')).toBeNull();
  });
  it('a situação de cada pergunta: falta, por salvar, esperando a equipe, devolvida e respondida', () => {
    expect(situacaoDaPergunta(campo('a'), false)).toBe('falta');
    expect(situacaoDaPergunta(campo('a', { valor: 'ok' }), false)).toBe('respondida');
    expect(situacaoDaPergunta(campo('a', { tipo: 'sim_nao', valor: false }), false)).toBe('respondida');
    expect(situacaoDaPergunta(campo('a', { valor: 'antiga', resposta: resposta('esperando') }), false)).toBe('esperando');
    // a que a equipe não usou aparece assim mesmo com um valor no campo: a pessoa precisa saber
    expect(situacaoDaPergunta(campo('a', { valor: 'antiga', resposta: resposta('descartada') }), false)).toBe('devolvida');
    // o que ela mexeu e não salvou vem na frente de tudo
    expect(situacaoDaPergunta(campo('a', { resposta: resposta('esperando') }), true)).toBe('por_salvar');
  });
  it('falta responder: a vazia e a que a equipe não usou e ficou vazia; a que espera a equipe, a com valor e a que ele só vê, não', () => {
    expect(faltaResponder(campo('a'))).toBe(true);
    expect(faltaResponder(campo('a', { resposta: resposta('descartada') }))).toBe(true);
    expect(faltaResponder(campo('a', { valor: 'antiga', resposta: resposta('descartada') }))).toBe(false);
    expect(faltaResponder(campo('a', { resposta: resposta('esperando') }))).toBe(false);
    expect(faltaResponder(campo('a', { modo: 've' }))).toBe(false);
  });
  it('salvou, abre a próxima sem resposta: as de baixo e, no fim, as de cima que ficaram; sem nenhuma, nada', () => {
    const campos = [campo('a'), campo('b', { valor: 'ok' }), campo('c', { resposta: resposta('esperando') }), campo('d'), campo('ip', { modo: 've' }), campo('e')];
    expect(proximaPergunta(campos, null)).toBe('a');
    expect(proximaPergunta(campos, 'a')).toBe('d');
    expect(proximaPergunta(campos, 'd')).toBe('e');
    expect(proximaPergunta(campos, 'e')).toBe('a');
    // a que acabou de salvar já não falta: não volta para ela
    expect(proximaPergunta([campo('a', { valor: 'ok' }), campo('b', { valor: 'ok' })], 'a')).toBeNull();
    // só ela falta (salvou vazia): não reabre a mesma
    expect(proximaPergunta([campo('a'), campo('b', { valor: 'ok' })], 'a')).toBeNull();
  });
  it('a linha fechada mostra a resposta numa linha só (a que espera a equipe, se houver) e quantos arquivos tem', () => {
    expect(resumoDaResposta(campo('a', { valor: '300 Recepção\n301 Consultório 1\n\n302 Consultório 2' }))).toEqual({ texto: '300 Recepção, 301 Consultório 1, 302 Consultório 2', arquivos: 0 });
    expect(resumoDaResposta(campo('a', { valor: 'antiga', arquivos: [arquivo('x')], resposta: resposta('esperando', { arquivos: [arquivo('y')] }) }))).toEqual({ texto: 'nova', arquivos: 2 });
    // só mandou o arquivo: o texto continua o do campo
    expect(resumoDaResposta(campo('a', { valor: 'antiga', resposta: resposta('esperando', { valor: null, mandouValor: false, arquivos: [arquivo('y')] }) }))).toEqual({ texto: 'antiga', arquivos: 1 });
    expect(resumoDaResposta(campo('a', { valor: 'antiga', resposta: resposta('descartada', { arquivos: [arquivo('y')] }) }))).toEqual({ texto: 'antiga', arquivos: 0 });
    expect(resumoDaResposta(campo('a', { tipo: 'lista', valor: 'v', opcoes: [{ id: 'v', nome: 'Vivo' }] }))).toEqual({ texto: 'Vivo', arquivos: 0 });
    // o documento é só arquivo: a conta dele não vira texto
    expect(resumoDaResposta(campo('a', { tipo: 'documento', valor: 1, arquivos: [arquivo('x')] }))).toEqual({ texto: '', arquivos: 1 });
    expect(resumoDaResposta(campo('a'))).toEqual({ texto: '', arquivos: 0 });
  });
  it('quanto já foi: as respostas dele (a que espera a equipe conta) e os itens prontos da equipe', () => {
    const item = (campoId: string | null, feitos: number, total = 1) => ({ nome: 'x', produto: null, feitos, total, em: null, campoId });
    const fase: FaseDaImplantacao = { nome: 'Curadoria', momento: 'atual', inicio: null, fim: null, itens: [item('a', 0), item('b', 1), item('c', 0), item('ip', 1), item(null, 3, 5), item(null, 1)] };
    const campos = [campo('a'), campo('b', { valor: 'ok' }), campo('c', { resposta: resposta('esperando') }), campo('ip', { modo: 've', valor: '1' }), campo('solto')];
    expect(respondidasNaFase(fase, campos)).toEqual({ respondidas: 2, total: 3 });
    expect(prontosNaFase(fase)).toEqual({ prontos: 6, total: 10 });
    expect(respondidasNaFase({ ...fase, itens: [] }, campos)).toEqual({ respondidas: 0, total: 0 });
  });
  it('a data e a hora de um item, no relógio de quem olha, sem o "Feito em" (o ✓ já diz)', () => {
    expect(dataEHora(new Date(2026, 11, 18, 16, 2).toISOString())).toBe('18/12/2026 às 16:02');
    expect(dataEHora(null)).toBe('');
  });
});
