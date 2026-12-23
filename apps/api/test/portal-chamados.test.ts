/**
 * Patch 2.5 — o portal do cliente novo: os Meus chamados, o Abrir chamado, a conversa com a equipe, a Implantação (as fases
 * e o formulário da Curadoria) e a Minha empresa.
 *
 * O que não pode acontecer nunca, e está testado aqui: o cliente ver o chamado de outro cliente; a anotação interna aparecer
 * no portal; o cliente gravar um campo que não é do portal; a equipe (o login do Gestor) passar por cliente.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { circuits, clientContacts, deviceModels, devices, dids, newId, ticketNotes, ticketPanels, ticketPortalComments, tickets, ticketSubjects } from '@gestor/db';
import type { FichaChamado } from '@gestor/shared';
import { makeApp, type App, type Session } from './helpers.js';
import { ETAPA, montarCenario, SUP, type Cenario, type Cliente } from './portal-apoio.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';

let app: App;
let c: Cenario;
/** o painel da Implantação (pelo modelo) e os campos de teste dele */
let imp: { id: string; etapas: Array<{ id: string; nome: string }> };
const campo = { ramais: '', ura: '', operadora: '', doChat: '', interno: '' };
let vivo = '';
/** os chamados de sempre: o da Aurora no Suporte, o da Norte, o da Aurora no Desenvolvimento e o card da implantação */
const cod = { aurora: '', norte: '', dev: '', imp: '', portal: '' };

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SVG = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';

const ficha = async (quem: Session, ref: string): Promise<FichaChamado> => {
  const r = await quem.get(`/atendimento/chamados/${ref}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
};
const abrirPelaEquipe = async (d: Record<string, unknown>) => {
  const r = await c.s.post('/atendimento/chamados', { painelId: SUP, titulo: 'Ramal 204 mudo', relato: 'O cliente ligou: o ramal 204 não toca.', ...d });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().codigo as string;
};
const noPortal = async (quem: Cliente, codigo: string) => (await quem.get(`/portal/chamados/${codigo}`)).json();
const avisosDe = async (quem: Session) => ((await quem.get('/atendimento/avisos')).json().itens as Array<{ tipo: string; texto: string; chamado: { codigo: string } | null }>);
const mudarAjustes = async (o: Record<string, unknown>) => {
  const a = (await c.s.get('/portal-admin/ajustes')).json();
  const r = await c.s.put('/portal-admin/ajustes', { ...a, ...o, mostrar: { ...a.mostrar, ...((o.mostrar as object) ?? {}) } });
  expect(r.statusCode, r.body).toBe(200);
};
const ligarTudo = () => mudarAjustes({ mostrar: { chamados: true, abrirChamado: true, implantacao: true, empresa: true } });

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
  // a Marina supervisiona o Suporte: o chamado novo do portal avisa a ela
  const [sup] = await app.db.select().from(ticketPanels).where(eq(ticketPanels.id, SUP));
  await app.db.update(ticketPanels).set({ settings: { ...(sup!.settings as object), supervisores: [c.marinaId] } }).where(eq(ticketPanels.id, SUP));

  const painel = await c.s.post('/atendimento/paineis', { nome: 'Implantação', sigla: 'imp', descricao: '', cor: 'turquesa', tipo: 'gestao', ajustes: {}, modelo: 'implantacao' });
  expect(painel.statusCode, painel.body).toBe(201);
  imp = painel.json();
  const criar = async (chave: keyof typeof campo, d: Record<string, unknown>) => {
    const r = await c.s.post(`/atendimento/paineis/${imp.id}/campos`, { tipo: 'texto_longo', parte: 'Curadoria', ...d });
    expect(r.statusCode, r.body).toBe(201);
    campo[chave] = r.json().id;
    return r.json();
  };
  await criar('ramais', { nome: 'Ramais e nomes', produtoId: c.ids.linepbx, noPortal: true });
  await criar('ura', { nome: 'Desenho da URA do cliente', produtoId: c.ids.linepbx, noPortal: true });
  const operadora = await criar('operadora', { nome: 'Operadora atual', tipo: 'lista', opcoes: [{ nome: 'Vivo' }, { nome: 'Claro' }], noPortal: true });
  vivo = operadora.opcoes.find((o: any) => o.nome === 'Vivo').id;
  await criar('doChat', { nome: 'Usuários do atendimento', produtoId: c.ids.linechat, noPortal: true });
  await criar('interno', { nome: 'Observação da curadoria' });

  cod.aurora = await abrirPelaEquipe({ clienteId: c.aurora });
  cod.norte = await abrirPelaEquipe({ clienteId: c.norte, titulo: 'Robô não responde' });
  cod.dev = (await c.s.post('/atendimento/chamados', { painelId: 'painel-desenvolvimento', titulo: 'Correção interna da Aurora', clienteId: c.aurora })).json().codigo;
  const card = await c.s.post('/atendimento/chamados', { painelId: imp.id, titulo: 'Clínica Aurora — LinePBX', clienteId: c.aurora, produtos: [c.ids.linepbx] });
  expect(card.statusCode, card.body).toBe(201);
  cod.imp = card.json().codigo;
});
afterAll(async () => { await esperarSegundoPlano(); await app.close(); });

describe('os Meus chamados', () => {
  it('lista só os chamados do cliente nos painéis dos ajustes; o de outro cliente não existe para ele', async () => {
    // um problema (o registro interno que junta incidentes) não é um chamado do cliente
    await abrirPelaEquipe({ clienteId: c.aurora, tipoChamado: 'problema', titulo: 'Causa raiz dos ramais mudos' });
    const lista = (await c.maria.get('/portal/chamados')).json();
    expect(lista.items.map((x: any) => x.codigo)).toEqual([cod.aurora]);
    expect(lista.items[0]).toMatchObject({
      codigo: cod.aurora, titulo: 'Ramal 204 mudo', situacao: 'recebido', abertoPeloPortal: false, abertoPor: null, mensagens: 0, ultimaDe: null, encerradoEm: null,
    });
    expect((await c.joana.get('/portal/chamados')).json().items.map((x: any) => x.codigo)).toEqual([cod.norte]);
    expect((await c.maria.get(`/portal/chamados/${cod.norte}`)).statusCode).toBe(404);
    // o do Desenvolvimento é dela, mas o painel não está nos Meus chamados; o card da implantação tem a página dele
    expect((await c.maria.get(`/portal/chamados/${cod.dev}`)).statusCode).toBe(404);
    expect((await c.maria.get(`/portal/chamados/${cod.imp}`)).statusCode).toBe(404);
    expect((await c.maria.get('/portal/chamados/SUP-9999')).statusCode).toBe(404);
    // o relato do chamado que a equipe abriu é da equipe: o cliente não lê
    const aberto = await noPortal(c.maria, cod.aurora);
    expect(aberto).toMatchObject({ codigo: cod.aurora, relato: null, comentarios: [], podeComentar: true });
    expect(JSON.stringify(aberto)).not.toContain('O cliente ligou');
  });

  it('a equipe, com o login do Gestor, não tem chamados no portal', async () => {
    expect((await c.equipe.get('/portal/chamados')).statusCode).toBe(403);
    expect((await c.equipe.get(`/portal/chamados/${cod.aurora}`)).statusCode).toBe(403);
    expect((await c.equipe.get('/portal/implantacao')).statusCode).toBe(403);
    expect((await c.equipe.get('/portal/empresa')).statusCode).toBe(403);
    expect((await c.equipe.get('/portal/resumo')).json()).toEqual({ chamados: null, implantacao: null, empresa: null, equipamentos: null });
  });

  it('a situação segue o responsável, a espera e a etapa — nunca o nome da etapa', async () => {
    const situacao = async () => (await noPortal(c.maria, cod.aurora)).situacao;
    expect((await c.s.patch(`/atendimento/chamados/${cod.aurora}`, { responsavelId: c.adminId })).statusCode).toBe(200);
    expect(await situacao()).toBe('em_atendimento');
    expect((await c.s.post(`/atendimento/chamados/${cod.aurora}/esperar`, { tipo: 'cliente', motivo: 'Aguardando o print da tela' })).statusCode).toBe(200);
    expect(await situacao()).toBe('aguardando_voce');
    const resumo = (await c.maria.get('/portal/resumo')).json();
    expect(resumo.chamados).toMatchObject({ abertos: 1, aguardandoVoce: 1, ultimo: { codigo: cod.aurora } });
    const detalhe = JSON.stringify(await noPortal(c.maria, cod.aurora));
    expect(detalhe).not.toMatch(/N1|Novo|etapa/i);
    expect(detalhe).not.toContain('Aguardando o print');
  });
});

describe('abrir um chamado pelo portal', () => {
  const pedido = { titulo: 'Ramal 210 não recebe ligação', relato: 'Desde ontem à tarde o ramal 210 só faz ligação, não recebe.' };
  it('de fábrica, o formulário fica desligado (08/12: o botão Abrir chamado leva para o WhatsApp do suporte)', async () => {
    expect((await c.maria.get('/portal/eu')).json().mostra).toMatchObject({ chamados: true, abrirChamado: false });
    expect((await c.maria.post('/portal/chamados', pedido)).statusCode).toBe(403);
    expect((await c.maria.get('/portal/chamados')).json().items.map((x: any) => x.codigo)).toEqual([cod.aurora]);
    // quem liga o formulário nos ajustes volta a abrir chamado pelo portal
    await ligarTudo();
    expect((await c.maria.get('/portal/eu')).json().mostra.abrirChamado).toBe(true);
  });

  it('nasce na entrada do Suporte, com o cliente, o relato, o print e a origem do portal', async () => {
    const r = await c.maria.post('/portal/chamados', { ...pedido, produtoId: c.ids.linepbx, telefone: '(71) 99999-0000', imagens: [{ fileName: 'tela.png', conteudo: PNG }] });
    expect(r.statusCode, r.body).toBe(201);
    cod.portal = r.json().codigo;
    expect(cod.portal).toMatch(/^SUP-\d+$/);
    const f = await ficha(c.s, cod.portal);
    expect(f).toMatchObject({
      origem: 'portal', etapaId: ETAPA.novo, titulo: pedido.titulo, relato: pedido.relato, responsavel: null,
      cliente: { id: c.aurora }, contato: { nome: 'Maria Souza', telefone: '5571999990000', email: 'maria@aurora.com.br' },
    });
    expect(f.produtos.map((p) => p.id)).toEqual([c.ids.linepbx]);
    expect(f.imagensDosTextos.map((i) => [i.nome, i.campo])).toEqual([['tela.png', 'relato']]);
    expect(f.historico[0]).toMatchObject({ tipo: 'criado', porNome: 'Maria Souza (portal)', texto: 'abriu o chamado (Aberto pelo portal do cliente) em Novo' });
    // no portal: é dela, com as palavras dela
    const meu = await noPortal(c.maria, cod.portal);
    expect(meu).toMatchObject({ situacao: 'recebido', abertoPeloPortal: true, abertoPor: 'Maria Souza', relato: pedido.relato, imagens: 1 });
    expect((await c.maria.get('/portal/chamados')).json().items[0].codigo).toBe(cod.portal);
    expect((await c.joana.get(`/portal/chamados/${cod.portal}`)).statusCode).toBe(404);
    // quem supervisiona o painel fica sabendo na hora (no sininho, na aba Citações)
    const aviso = (await avisosDe(c.operador)).find((a) => a.chamado?.codigo === cod.portal);
    expect(aviso).toMatchObject({ tipo: 'portal' });
    expect(aviso!.texto).toBe(`Maria Souza (Clínica Aurora) abriu o ${cod.portal} pelo portal: "${pedido.titulo}"`);
    const auditoria = (await c.s.get('/admin/audit?pageSize=50')).json().items as Array<{ summary: string }>;
    expect(auditoria.some((a) => a.summary === `Maria Souza (Clínica Aurora) abriu o chamado ${cod.portal} pelo portal`)).toBe(true);
    expect((await c.leitor.get('/portal-admin/uso')).json().chamadosPeloPortal).toBe(1);
  });

  it('confere o que chega: o produto é do cliente, o print é imagem de verdade', async () => {
    expect((await c.maria.post('/portal/chamados', { ...pedido, produtoId: c.ids.linechat })).statusCode).toBe(400);
    const svg = await c.maria.post('/portal/chamados', { ...pedido, imagens: [{ fileName: 'tela.svg', conteudo: SVG }] });
    expect(svg.statusCode).toBe(400);
    expect(svg.json().error).toMatch(/PNG, JPG/);
    expect((await c.maria.post('/portal/chamados', { ...pedido, titulo: 'oi' })).statusCode).toBe(400);
    expect((await c.equipe.post('/portal/chamados', pedido)).statusCode).toBe(403);
    // nada disso abriu chamado
    expect((await c.maria.get('/portal/chamados')).json().items).toHaveLength(2);
  });

  it('desligado nos ajustes, o portal não abre chamado (e sem os Meus chamados, nem lista)', async () => {
    await mudarAjustes({ mostrar: { abrirChamado: false } });
    expect((await c.maria.post('/portal/chamados', pedido)).statusCode).toBe(403);
    expect((await c.maria.get('/portal/chamados')).statusCode).toBe(200);
    await mudarAjustes({ mostrar: { chamados: false } });
    expect((await c.maria.get('/portal/chamados')).statusCode).toBe(403);
    expect((await c.maria.get(`/portal/chamados/${cod.aurora}`)).statusCode).toBe(403);
    expect((await c.maria.get('/portal/resumo')).json().chamados).toBeNull();
    await ligarTudo();
  });
});

describe('a conversa com a equipe', () => {
  it('a mensagem do cliente fica no portal (não vira anotação), avisa o responsável e tira o "aguardando você"', async () => {
    const r = await c.maria.post(`/portal/chamados/${cod.aurora}/comentarios`, { texto: '  Segue: o ramal voltou a tocar depois que reiniciei.  ' });
    expect(r.statusCode, r.body).toBe(201);
    const [linha] = await app.db.select().from(ticketPortalComments);
    expect(linha).toMatchObject({ body: 'Segue: o ramal voltou a tocar depois que reiniciei.', portalUserId: c.mariaId, userId: null, authorName: 'Maria Souza' });
    expect(await app.db.select().from(ticketNotes)).toHaveLength(0);
    const f = await ficha(c.s, cod.aurora);
    expect(f.portal).toMatchObject({ visivel: true, onde: 'chamados' });
    expect(f.portal!.comentarios).toEqual([expect.objectContaining({ de: 'cliente', autor: 'Maria Souza', texto: 'Segue: o ramal voltou a tocar depois que reiniciei.' })]);
    expect(f.anotacoesLista).toHaveLength(0);
    // a espera era do cliente, e o cliente respondeu
    expect(f.espera).toBeNull();
    expect((await noPortal(c.maria, cod.aurora)).situacao).toBe('em_atendimento');
    expect(f.historico.some((e) => e.tipo === 'portal' && e.porNome === 'Maria Souza (portal)' && e.texto === 'escreveu pelo portal do cliente')).toBe(true);
    // o responsável (o administrador) recebe; a Marina, que não é do chamado, não
    const meu = (await avisosDe(c.s)).find((a) => a.tipo === 'portal' && a.chamado?.codigo === cod.aurora);
    expect(meu!.texto).toBe(`Maria Souza (Clínica Aurora) escreveu pelo portal no ${cod.aurora}: "Segue: o ramal voltou a tocar depois que reiniciei."`);
    expect((await avisosDe(c.operador)).some((a) => a.chamado?.codigo === cod.aurora)).toBe(false);
    expect((await c.maria.post(`/portal/chamados/${cod.aurora}/comentarios`, { texto: '   ' })).statusCode).toBe(400);
    expect((await c.joana.post(`/portal/chamados/${cod.aurora}/comentarios`, { texto: 'Oi' })).statusCode).toBe(404);
    expect((await c.leitor.get('/portal-admin/uso')).json().mensagensDoCliente).toBe(1);
  });

  it('a anotação da equipe nunca aparece no portal', async () => {
    expect((await c.s.post(`/atendimento/chamados/${cod.aurora}/anotacoes`, { texto: 'Nota interna: reiniciei o tronco no servidor 10.0.0.5' })).statusCode).toBe(200);
    const visto = JSON.stringify([await noPortal(c.maria, cod.aurora), (await c.maria.get('/portal/chamados')).json()]);
    expect(visto).not.toContain('Nota interna');
    expect(visto).not.toContain('10.0.0.5');
    expect((await noPortal(c.maria, cod.aurora)).comentarios).toHaveLength(1);
  });

  it('a equipe responde pela ficha, e o cliente lê (só o primeiro nome de quem respondeu)', async () => {
    expect((await c.leitor.post(`/atendimento/chamados/${cod.aurora}/portal/comentarios`, { texto: 'Oi' })).statusCode).toBe(403);
    const r = await c.operador.post(`/atendimento/chamados/${cod.aurora}/portal/comentarios`, { texto: 'Olá, Maria! Que bom. Vou deixar em observação até amanhã.' });
    expect(r.statusCode, r.body).toBe(200);
    const f: FichaChamado = r.json();
    expect(f.portal!.comentarios.map((m) => [m.de, m.autor])).toEqual([['cliente', 'Maria Souza'], ['equipe', 'Marina Costa']]);
    expect(f.historico.some((e) => e.tipo === 'portal' && e.texto === 'respondeu ao cliente pelo portal')).toBe(true);
    const meu = await noPortal(c.maria, cod.aurora);
    expect(meu.comentarios[1]).toMatchObject({ de: 'equipe', autor: 'Marina', texto: 'Olá, Maria! Que bom. Vou deixar em observação até amanhã.' });
    expect(meu.comentarios[1].podeApagar).toBeUndefined();
    expect((await c.maria.get('/portal/chamados')).json().items.find((x: any) => x.codigo === cod.aurora)).toMatchObject({ mensagens: 2, ultimaDe: 'equipe' });
    // responder num chamado que o cliente não acompanha pelo portal não faz sentido
    const fora = await c.operador.post(`/atendimento/chamados/${cod.dev}/portal/comentarios`, { texto: 'Oi' });
    expect(fora.statusCode).toBe(400);
    expect(fora.json().error).toMatch(/não acompanha este chamado pelo portal/);
    expect((await ficha(c.s, cod.dev)).portal).toBeNull();
    const auditoria = (await c.s.get('/admin/audit?pageSize=50')).json().items as Array<{ summary: string }>;
    expect(auditoria.some((a) => a.summary === `Respondeu ao cliente pelo portal em ${cod.aurora}`)).toBe(true);
  });

  it('apagar: quem escreveu apaga a sua; a do cliente, só quem cuida dos chamados', async () => {
    const f = await ficha(c.operador, cod.aurora);
    const [doCliente, daMarina] = f.portal!.comentarios;
    expect([doCliente!.podeApagar, daMarina!.podeApagar]).toEqual([false, true]);
    expect((await c.operador.del(`/atendimento/chamados/${cod.aurora}/portal/comentarios/${doCliente!.id}`)).statusCode).toBe(403);
    const r = await c.operador.del(`/atendimento/chamados/${cod.aurora}/portal/comentarios/${daMarina!.id}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().portal.comentarios).toHaveLength(1);
    expect((await noPortal(c.maria, cod.aurora)).comentarios).toHaveLength(1);
    // nada se apaga de verdade: a linha fica, marcada
    expect((await app.db.select().from(ticketPortalComments)).filter((x) => x.deletedAt)).toHaveLength(1);
    expect((await ficha(c.s, cod.aurora)).portal!.comentarios[0]!.podeApagar).toBe(true);
    expect((await c.operador.del(`/atendimento/chamados/${cod.aurora}/portal/comentarios/nao-existe`)).statusCode).toBe(404);
  });

  it('no resolvido ainda dá para responder; no encerrado, não', async () => {
    await app.db.update(tickets).set({ stageId: ETAPA.resolvido, resolvedAt: new Date() }).where(eq(tickets.code, cod.aurora));
    expect(await noPortal(c.maria, cod.aurora)).toMatchObject({ situacao: 'resolvido', podeComentar: true });
    expect((await c.maria.post(`/portal/chamados/${cod.aurora}/comentarios`, { texto: 'Hoje voltou a falhar.' })).statusCode).toBe(201);
    await app.db.update(tickets).set({ stageId: ETAPA.fechado, closedAt: new Date() }).where(eq(tickets.code, cod.aurora));
    const fechado = await noPortal(c.maria, cod.aurora);
    expect(fechado).toMatchObject({ situacao: 'fechado', podeComentar: false });
    expect(fechado.encerradoEm).toBeTruthy();
    const r = await c.maria.post(`/portal/chamados/${cod.aurora}/comentarios`, { texto: 'Ainda aí?' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/encerrado/);
    // o encerrado vai para o fim da lista; o resumo conta só os abertos
    expect((await c.maria.get('/portal/chamados')).json().items.map((x: any) => x.codigo)).toEqual([cod.portal, cod.aurora]);
    expect((await c.maria.get('/portal/resumo')).json().chamados).toMatchObject({ abertos: 1, aguardandoVoce: 0 });
  });

  it('desligados nos ajustes, a conversa que já houve continua na ficha, e a equipe não responde por ela', async () => {
    await mudarAjustes({ mostrar: { chamados: false } });
    const f = await ficha(c.s, cod.aurora);
    expect(f.portal).toMatchObject({ visivel: false, onde: null });
    expect(f.portal!.comentarios.length).toBeGreaterThan(0);
    expect((await c.operador.post(`/atendimento/chamados/${cod.aurora}/portal/comentarios`, { texto: 'Oi' })).json().error).toMatch(/não acompanha/);
    await ligarTudo();
    expect((await ficha(c.s, cod.aurora)).portal).toMatchObject({ visivel: true, onde: 'chamados' });
  });
});

describe('a implantação no portal', () => {
  const minha = async (quem: Cliente = c.maria) => (await quem.get('/portal/implantacao')).json().items as any[];
  it('o cliente vê o card dele: as fases e só os campos que o portal preenche', async () => {
    const [card, ...resto] = await minha();
    expect(resto).toHaveLength(0);
    expect(card).toMatchObject({ codigo: cod.imp, titulo: 'Clínica Aurora — LinePBX', etapa: 'Curadoria', encerrada: false, podePreencher: true, preenchidos: 0 });
    // o card nasce na Curadoria (a entrada do painel); o "Stand By", que fica antes dela, não é um passo do caminho
    expect(card.fases.map((f: any) => [f.nome, f.momento])).toEqual([
      ['Curadoria', 'atual'], ['Configuração', 'adiante'], ['Testes', 'adiante'], ['Concluído', 'adiante'], ['Implantado', 'adiante'],
    ]);
    // do LinePBX e os sem produto; o do LineChat não é deste card, e o interno não é do portal
    expect(card.campos.map((x: any) => x.id)).toEqual([campo.ramais, campo.ura, campo.operadora]);
    expect(card.campos[0]).toMatchObject({ nome: 'Ramais e nomes', tipo: 'texto_longo', valor: null, grupo: 'Curadoria', produto: { id: c.ids.linepbx, nome: 'LinePBX' } });
    expect(card.campos[2]).toMatchObject({ tipo: 'lista', produto: null });
    expect(card.campos[2].opcoes.map((o: any) => o.nome)).toEqual(['Vivo', 'Claro']);
    expect(await minha(c.joana)).toEqual([]);
    const resumo = (await c.maria.get('/portal/resumo')).json();
    expect(resumo.implantacao).toMatchObject({ codigo: cod.imp, etapa: 'Curadoria', pendentes: 3, encerrada: false });
  });

  it('o que o cliente manda espera a equipe (2.6.3); aprovado, é o valor do campo no card', async () => {
    await c.s.patch(`/atendimento/chamados/${cod.imp}`, { responsavelId: c.adminId, observadores: [c.marinaId] });
    const r = await c.maria.put(`/portal/implantacao/${cod.imp}/campos`, { campos: { [campo.ramais]: '201 Recepção\r\n202 Financeiro', [campo.operadora]: vivo } });
    expect(r.statusCode, r.body).toBe(200);
    // o campo do card não muda: o portal mostra o que ele mandou, esperando
    expect(r.json()).toMatchObject({ codigo: cod.imp, preenchidos: 0 });
    expect(r.json().campos.map((x: any) => [x.valor, x.resposta?.situacao ?? null, x.resposta?.valor ?? null])).toEqual([
      [null, 'esperando', '201 Recepção\n202 Financeiro'], [null, null, null], [null, 'esperando', vivo],
    ]);
    let f = await ficha(c.s, cod.imp);
    expect(f.campos[campo.ramais]).toBeUndefined();
    expect(f.respostasDoPortal!.map((x) => x.campoId).sort()).toEqual([campo.ramais, campo.operadora].sort());
    const mandou = f.historico.filter((e) => e.tipo === 'portal' && e.dados.acao === 'mandou');
    expect(mandou).toHaveLength(1);
    expect(mandou[0]).toMatchObject({ porNome: 'Maria Souza (portal)', por: null });
    // sem conversa pelo portal na implantação (2.6.4), a ficha não tem a seção
    expect(f.portal).toBeNull();
    // o responsável e o observador recebem um aviso só, o do portal (e não também o "mudou no card")
    const aviso = (await avisosDe(c.s)).find((a) => a.tipo === 'portal' && a.chamado?.codigo === cod.imp);
    expect(aviso!.texto).toBe(`Maria Souza (Clínica Aurora) mandou pelo portal para conferir no ${cod.imp}: Ramais e nomes (LinePBX) · Operadora atual`);
    const daMarina = (await avisosDe(c.operador)).filter((a) => a.chamado?.codigo === cod.imp);
    expect(daMarina.map((a) => a.tipo)).toContain('portal');
    expect(daMarina.some((a) => a.tipo === 'observador' && /mudou no/.test(a.texto))).toBe(false);
    // a equipe aprova: aí é o valor do campo, em nome de quem aprovou
    for (const resp of f.respostasDoPortal!) expect((await c.s.post(`/atendimento/chamados/${cod.imp}/respostas-do-portal/${resp.id}/aprovar`, {})).statusCode).toBe(200);
    f = await ficha(c.s, cod.imp);
    expect(f.campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    expect(f.campos[campo.operadora]).toBe(vivo);
    expect(f.historico.filter((e) => e.tipo === 'portal' && e.dados.acao === 'aprovou')).toHaveLength(2);
    expect((await minha())[0].preenchidos).toBe(2);
    // mandar de novo o que já está no campo não cria resposta (nem avisa de novo)
    const outraVez = await c.maria.put(`/portal/implantacao/${cod.imp}/campos`, { campos: { [campo.operadora]: vivo } });
    expect(outraVez.statusCode).toBe(200);
    expect((await ficha(c.s, cod.imp)).respostasDoPortal).toEqual([]);
    expect((await avisosDe(c.s)).filter((a) => a.tipo === 'portal' && a.chamado?.codigo === cod.imp)).toHaveLength(1);
  });

  it('a equipe também preenche pelo cliente, e ele vê; pedir para limpar espera a equipe também', async () => {
    expect((await c.s.patch(`/atendimento/chamados/${cod.imp}`, { campos: { [campo.ura]: '1 Agendamento · 2 Financeiro' } })).statusCode).toBe(200);
    const [card] = await minha();
    expect(card.campos[1].valor).toBe('1 Agendamento · 2 Financeiro');
    expect(card.preenchidos).toBe(3);
    const r = await c.maria.put(`/portal/implantacao/${cod.imp}/campos`, { campos: { [campo.operadora]: null } });
    expect(r.json().campos[2]).toMatchObject({ valor: vivo, resposta: { situacao: 'esperando', valor: null } });
    expect(r.json().preenchidos).toBe(3);
    const resp = (await ficha(c.s, cod.imp)).respostasDoPortal![0]!;
    // a equipe não usa: o campo fica como estava
    expect((await c.s.post(`/atendimento/chamados/${cod.imp}/respostas-do-portal/${resp.id}/descartar`, {})).statusCode).toBe(200);
    expect((await minha())[0].campos[2]).toMatchObject({ valor: vivo, resposta: { situacao: 'descartada' } });
  });

  it('o cliente não grava o que não é do portal, nem inventa opção', async () => {
    const tentar = (campos: Record<string, unknown>) => c.maria.put(`/portal/implantacao/${cod.imp}/campos`, { campos });
    const interno = await tentar({ [campo.interno]: 'quero escrever aqui', [campo.ramais]: 'trocado' });
    expect(interno.statusCode).toBe(400);
    expect(interno.json().error).toMatch(/não é preenchido pelo portal/);
    expect((await tentar({ [campo.doChat]: 'do outro produto' })).statusCode).toBe(400);
    expect((await tentar({ 'nao-existe': 'x' })).statusCode).toBe(400);
    expect((await tentar({ [campo.operadora]: 'Oi' })).statusCode).toBe(400);
    expect((await tentar({ [campo.operadora]: 'TIM' })).statusCode).toBe(400);
    // nada do pedido recusado ficou gravado, e a lista de opções continua a mesma
    const f = await ficha(c.s, cod.imp);
    expect(f.campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    expect(f.campos[campo.interno]).toBeUndefined();
    const opcoes = (await c.s.get('/atendimento/opcoes')).json().campos.find((x: any) => x.id === campo.operadora).opcoes;
    expect(opcoes.map((o: any) => o.nome)).toEqual(['Vivo', 'Claro']);
    // o card de outro cliente não existe para ela
    expect((await c.joana.put(`/portal/implantacao/${cod.imp}/campos`, { campos: { [campo.ramais]: 'x' } })).statusCode).toBe(404);
    expect((await tentar({})).statusCode).toBe(200);
  });

  it('a implantação não tem conversa pelo portal: é o grupo do WhatsApp (2.6.4); a que já houve fica guardada na ficha, só para ler', async () => {
    const doCliente = await c.maria.post(`/portal/chamados/${cod.imp}/comentarios`, { texto: 'A lista dos ramais está completa?' });
    expect(doCliente.statusCode).toBe(400);
    expect(doCliente.json().error).toMatch(/grupo do WhatsApp/);
    const daEquipe = async () => c.s.post(`/atendimento/chamados/${cod.imp}/portal/comentarios`, { texto: 'Está sim. Falta só a URA.' });
    expect((await daEquipe()).statusCode).toBe(400);
    expect((await daEquipe()).json().error).toMatch(/grupo do WhatsApp/);
    // o de outro cliente continua não existindo para ela
    expect((await c.joana.post(`/portal/chamados/${cod.imp}/comentarios`, { texto: 'Oi' })).statusCode).toBe(404);
    // uma mensagem de antes do 2.6.4: a equipe lê (e apaga), sem o Responder; o cliente não recebe mais
    const [t] = await app.db.select({ id: tickets.id }).from(tickets).where(eq(tickets.code, cod.imp));
    const antiga = newId();
    await app.db.insert(ticketPortalComments).values({ id: antiga, ticketId: t!.id, authorName: 'Maria Souza', body: 'Mandei os ramais no formulário.', createdAt: new Date() });
    expect((await ficha(c.s, cod.imp)).portal).toMatchObject({ visivel: false, onde: 'implantacao', comentarios: [{ de: 'cliente', texto: 'Mandei os ramais no formulário.', podeApagar: true }] });
    const [card] = await minha();
    expect(card).not.toHaveProperty('comentarios');
    expect(card).not.toHaveProperty('podeComentar');
    expect(JSON.stringify(card)).not.toMatch(/Mandei os ramais/);
    expect((await daEquipe()).statusCode).toBe(400);
    expect((await c.s.del(`/atendimento/chamados/${cod.imp}/portal/comentarios/${antiga}`)).statusCode).toBe(200);
    expect((await ficha(c.s, cod.imp)).portal).toBeNull();
  });

  it('cada fase abre com as datas e o que a equipe fez nela (2.6.2); o campo com texto que ninguém escolheu mostrar não aparece, nem o nome (2.6.4)', async () => {
    const etapa = (nome: string) => imp.etapas.find((e) => e.nome === nome)!.id;
    const novo = async (d: Record<string, unknown>) => {
      const r = await c.s.post(`/atendimento/paineis/${imp.id}/campos`, { parte: 'Configuração', ...d });
      expect(r.statusCode, r.body).toBe(201);
      return r.json();
    };
    const tarefas = await novo({ nome: 'Tarefas da configuração', tipo: 'caixinhas', produtoId: c.ids.linepbx, opcoes: [{ nome: 'URA configurada' }, { nome: 'Fila da recepção' }] });
    const senha = await novo({ nome: 'Senha do PABX', tipo: 'texto', produtoId: c.ids.linepbx });
    const ura = tarefas.opcoes.find((o: any) => o.nome === 'URA configurada').id;
    const r = await c.s.patch(`/atendimento/chamados/${cod.imp}`, { campos: { [tarefas.id]: [ura], [senha.id]: 'S3nh@-do-PABX', [campo.interno]: 'cliente pediu 2 filas' } });
    expect(r.statusCode, r.body).toBe(200);
    const mover = await c.s.post(`/atendimento/chamados/${cod.imp}/mover`, { etapaId: etapa('Configuração') });
    expect(mover.statusCode, mover.body).toBe(200);
    const [card] = await minha();
    const fase = (nome: string) => card.fases.find((f: any) => f.nome === nome);
    // a Curadoria: do nascimento do card até ir para a Configuração; a Configuração começou, não terminou; os Testes ainda vêm
    expect(fase('Curadoria')).toMatchObject({ momento: 'feita', inicio: expect.any(String), fim: expect.any(String) });
    expect(fase('Configuração')).toMatchObject({ momento: 'atual', inicio: fase('Curadoria').fim, fim: null });
    // os Testes ainda vêm: sem data, com o que vai ser feito (os do modelo da implantação), nada feito
    expect(fase('Testes')).toMatchObject({ momento: 'adiante', inicio: null, fim: null });
    expect(fase('Testes').itens.map((i: any) => [i.nome, i.feitos])).toEqual([
      ['Registro do ramal no ambiente do cliente', 0], ['Login nos acessos do LinePBX Web', 0], ['Ligações ativas e receptivas', 0], ['IP do ambiente estável', 0],
    ]);
    // os itens: o nome dos campos que o cliente preenche e as opções das caixinhas, feito ou não; os do LineChat (o card não tem) ficam de fora
    const itens = (nome: string) => fase(nome).itens.map((i: any) => [i.nome, i.produto, i.feitos, i.total]);
    // (a "Estrutura da URA" do modelo ninguém escolheu mostrar)
    expect(itens('Curadoria')).toEqual([['Operadora atual', null, 1, 1], ['Ramais e nomes', 'LinePBX', 1, 1], ['Desenho da URA do cliente', 'LinePBX', 1, 1]]);
    expect(itens('Configuração').slice(-2)).toEqual([['URA configurada', 'LinePBX', 1, 1], ['Fila da recepção', 'LinePBX', 0, 1]]);
    // o que ninguém escolheu não vai, nem o nome; e o valor nunca vai nos itens das fases
    expect(JSON.stringify(card)).not.toMatch(/Senha do PABX|S3nh@|Observação da curadoria|2 filas/);
    expect(JSON.stringify(card.fases)).not.toMatch(/201 Recepção/);
  });

  it('a etapa anda; encerrada, o formulário fecha', async () => {
    const etapa = (nome: string) => imp.etapas.find((e) => e.nome === nome)!.id;
    await app.db.update(tickets).set({ stageId: etapa('Configuração') }).where(eq(tickets.code, cod.imp));
    expect((await minha())[0].fases.map((f: any) => f.momento)).toEqual(['feita', 'atual', 'adiante', 'adiante', 'adiante']);
    // parado no Stand By: é onde ele está, e o caminho inteiro ainda vem
    await app.db.update(tickets).set({ stageId: etapa('Stand By') }).where(eq(tickets.code, cod.imp));
    expect((await minha())[0].fases.map((f: any) => [f.nome, f.momento]).slice(0, 2)).toEqual([['Stand By', 'atual'], ['Curadoria', 'adiante']]);
    await app.db.update(tickets).set({ stageId: etapa('Implantado'), closedAt: new Date() }).where(eq(tickets.code, cod.imp));
    const [card] = await minha();
    expect(card).toMatchObject({ encerrada: true, podePreencher: false, etapa: 'Implantado' });
    expect(card.fases.at(-1)).toMatchObject({ nome: 'Implantado', momento: 'atual' });
    const r = await c.maria.put(`/portal/implantacao/${cod.imp}/campos`, { campos: { [campo.ramais]: 'depois de pronto' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/já foi concluída/);
    expect((await c.maria.get('/portal/resumo')).json().implantacao).toMatchObject({ encerrada: true });
  });

  it('desligada nos ajustes, some do portal', async () => {
    await mudarAjustes({ mostrar: { implantacao: false } });
    expect((await c.maria.get('/portal/implantacao')).statusCode).toBe(403);
    expect((await c.maria.get('/portal/resumo')).json().implantacao).toBeNull();
    await ligarTudo();
  });
});

describe('a Minha empresa', () => {
  it('o cadastro do próprio cliente, só para ler: produtos, módulos, números, aparelhos e contatos ativos', async () => {
    const modelo = newId();
    await app.db.insert(deviceModels).values({ id: modelo, code: 'gxp1625-teste', name: 'Grandstream GXP1625' });
    await app.db.insert(devices).values([
      { id: newId(), modelId: modelo, clientId: c.aurora }, { id: newId(), modelId: modelo, clientId: c.aurora }, { id: newId(), modelId: modelo, clientId: c.norte },
    ]);
    await app.db.insert(dids).values([{ id: newId(), number: '7130200000', clientId: c.aurora }, { id: newId(), number: '7130209999', clientId: c.norte }]);
    // o número de um link cancelado é história, não o que o cliente tem (2.4.6): não aparece para ele
    const cancelado = newId();
    await app.db.insert(circuits).values({ id: cancelado, name: 'Link antigo da Aurora', code: 'LK-CANC-PORTAL', cancelledOn: '2026-01-10' });
    await app.db.insert(dids).values({ id: newId(), number: '7130201111', clientId: c.aurora, circuitId: cancelado });
    await app.db.insert(clientContacts).values([
      { id: newId(), clientId: c.aurora, name: 'Maria Souza', phone: '5571999990000', email: 'maria@aurora.com.br', role: 'Recepção' },
      { id: newId(), clientId: c.aurora, name: 'Saiu da empresa', phone: '5571988880000', active: false },
      { id: newId(), clientId: c.norte, name: 'Joana Prado', email: 'joana@norte.com.br' },
    ]);
    const e = (await c.maria.get('/portal/empresa')).json();
    expect(e).toMatchObject({ nome: 'Clínica Aurora', razaoSocial: 'Clínica Aurora LTDA', cnpj: '11222333000181' });
    expect(e.produtos).toEqual([expect.objectContaining({ id: c.ids.linepbx, nome: 'LinePBX', modulos: ['FOP2'] })]);
    expect(e.produtos[0].desde).toMatch(/^2024-01-01/);
    expect(e.numeros).toEqual(['7130200000']);
    expect(e.aparelhos).toEqual([{ modelo: 'Grandstream GXP1625', quantidade: 2 }]);
    expect(e.contatos).toEqual([{ nome: 'Maria Souza', cargo: 'Recepção', email: 'maria@aurora.com.br', whatsapp: '5571999990000' }]);
    expect((await c.joana.get('/portal/empresa')).json()).toMatchObject({ nome: 'Distribuidora Norte', numeros: ['7130209999'], aparelhos: [{ quantidade: 1 }] });
    expect((await c.maria.get('/portal/resumo')).json().empresa).toEqual({ produtos: 1, numeros: 1 });
    await mudarAjustes({ mostrar: { empresa: false } });
    expect((await c.maria.get('/portal/empresa')).statusCode).toBe(403);
    expect((await c.maria.get('/portal/resumo')).json().empresa).toBeNull();
    await ligarTudo();
  });
});

describe('o relatório dos Meus chamados (08/12)', () => {
  it('conta só os chamados da empresa nos Meus chamados, no período: no tempo, por assunto (até o 3º nível, 2.6) e por tipo, com a lista', async () => {
    // a árvore do Suporte: Ramal › Configuração › Identidade › Tom (o 4º nível conta no 3º)
    const ramal = newId();
    const configuracao = newId();
    const identidade = newId();
    const tom = newId();
    await app.db.insert(ticketSubjects).values([
      { id: ramal, panelId: SUP, name: 'Ramal' }, { id: configuracao, panelId: SUP, parentId: ramal, name: 'Configuração' },
      { id: identidade, panelId: SUP, parentId: configuracao, name: 'Identidade' }, { id: tom, panelId: SUP, parentId: identidade, name: 'Tom' },
    ]);
    const novo = await abrirPelaEquipe({ clienteId: c.aurora, titulo: 'Ramal novo na recepção' });
    await app.db.update(tickets).set({ subjectId: tom, type: 'Requisição' }).where(eq(tickets.code, novo));
    // um de dois meses atrás: fica fora dos 30 dias e entra nos 3 meses
    const antigo = await abrirPelaEquipe({ clienteId: c.aurora, titulo: 'Ramal antigo sem tom' });
    await app.db.update(tickets).set({ subjectId: ramal, type: 'Incidente', createdAt: new Date(Date.now() - 60 * 86_400_000) }).where(eq(tickets.code, antigo));

    const meus = (await c.maria.get('/portal/chamados')).json().items as Array<{ codigo: string }>;
    const r30 = await c.maria.get('/portal/chamados/relatorio?dias=30');
    expect(r30.statusCode, r30.body).toBe(200);
    const trinta = r30.json();
    expect(trinta).toMatchObject({ dias: 30, total: meus.length - 1 });
    expect(trinta.serie.titulo).toBe('Chamados abertos, por dia');
    expect(trinta.serie.pontos).toHaveLength(30);
    expect(trinta.serie.pontos.at(-1)).toMatchObject({ destaque: true, n: meus.length - 1 });
    // o assunto em árvore, até o 3º nível; o que ninguém classificou vai junto, por último
    const arvore = (ramos: any[]): unknown => ramos.map((r) => [r.nome, r.n, ...(r.filhos.length ? [arvore(r.filhos)] : [])]);
    expect(arvore(trinta.assuntos)).toEqual([['Ramal', 1, [['Configuração', 1, [['Identidade', 1]]]]], ['Não classificado', meus.length - 2]]);
    expect(JSON.stringify(trinta.assuntos)).not.toContain('Tom');
    expect(trinta.tipos).toContainEqual({ nome: 'Requisição', n: 1, filtro: { tipo: 'Requisição' } });
    // a lista (a janela): só os da Aurora, do mais novo para o mais velho, com o que a janela mostra
    expect(trinta.chamados).toHaveLength(meus.length - 1);
    expect(trinta.chamados.every((x: any) => meus.some((m) => m.codigo === x.codigo))).toBe(true);
    expect(trinta.chamados.find((x: any) => x.codigo === novo)).toMatchObject({
      titulo: 'Ramal novo na recepção', assunto: ['Ramal', 'Configuração', 'Identidade'], tipo: 'Requisição', situacao: expect.any(String),
    });
    const abertos = trinta.chamados.map((x: any) => x.abertoEm);
    expect([...abertos].sort().reverse()).toEqual(abertos);

    const noventa = (await c.maria.get('/portal/chamados/relatorio')).json();
    expect(noventa).toMatchObject({ dias: 90, total: meus.length });
    expect(noventa.serie.pontos).toHaveLength(13);
    expect(arvore([noventa.assuntos[0]])).toEqual([['Ramal', 2, [['Configuração', 1, [['Identidade', 1]]], ['Sem detalhe', 1]]]]);
    expect(noventa.tipos).toContainEqual({ nome: 'Incidente', n: 1, filtro: { tipo: 'Incidente' } });
    // o da outra empresa não entra; o da Aurora em outro painel (o Desenvolvimento, a Implantação), também não
    const daNorte = (await c.joana.get('/portal/chamados/relatorio?dias=365')).json();
    const daJoana = (await c.joana.get('/portal/chamados')).json().items as Array<{ codigo: string }>;
    expect(daNorte.total).toBe(daJoana.length);
    expect(daNorte.chamados.map((x: any) => x.codigo).sort()).toEqual(daJoana.map((x) => x.codigo).sort());
    expect(JSON.stringify(daNorte)).not.toContain('Ramal');
  });

  it('só para o cliente, com os Meus chamados ligados, e só nos períodos da tela', async () => {
    expect((await c.equipe.get('/portal/chamados/relatorio')).statusCode).toBe(403);
    expect((await c.maria.get('/portal/chamados/relatorio?dias=45')).statusCode).toBe(400);
    await mudarAjustes({ mostrar: { chamados: false } });
    expect((await c.maria.get('/portal/chamados/relatorio')).statusCode).toBe(403);
    await ligarTudo();
  });
});
