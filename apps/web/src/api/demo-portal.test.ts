/**
 * O portal do cliente novo na prévia (Patch 2.5) tem de valer igual ao servidor (`apps/api/test/portal-chamados.test.ts`,
 * `portal-avisos.test.ts` e `portal-uso.test.ts`): estes testes passam pela mesma `demoApi` da página publicada, entrando
 * como a equipe (no Gestor) e como as pessoas dos clientes (no portal) — as duas sessões são separadas, como os dois cookies.
 *
 * Os testes rodam em ordem e dividem o mesmo estado (a prévia é uma só na memória).
 */
import { describe, expect, it } from 'vitest';
import { chamadoEmAbertoNoPortal, chamadosDoFiltro, diaLocal, didFormatado, numeroWhatsApp, periodoDoRelatorioDoPortal, senhaSugerida, type RamoDoAssuntoNoPortal } from '@gestor/shared';
import { demoApi } from './demo.js';
import { diagnosticoDosChamadosDemo } from './demo-atendimento.js';
import { ApiError, type AvisoDoPortalGravarEntrada, type ChamadoCriarEntrada, type OpcoesAtendimento, type TutorialGravar } from './types.js';

const api = demoApi.atendimento;
const portal = demoApi.portal;
const admin = demoApi.portalAdmin;
// a senha pública da prévia (a tela de entrar da prévia mostra), não um segredo
const SENHA_DA_PREVIA = 'demo';
const DEMORA = 60_000;
const MARIA = 'maria@clinicaaurora.com.br';
const CARLOS = 'carlos@hvaleverde.org.br';
const JOANA = 'joana@distnorte.com.br';
// uma imagem de verdade (1 ponto) e um SVG com o nome de imagem
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const SVG = `data:image/png;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')}`;

type Quem = 'admin' | 'tecnico' | 'operador' | 'leitor';
/** Entra no Gestor (a sessão da equipe). */
async function equipe(quem: Quem) {
  await demoApi.auth.logout();
  return (await demoApi.auth.login(`${quem}@gestor.local`, SENHA_DA_PREVIA)).user!;
}
/** Entra no portal (a sessão do portal: a pessoa do cliente, ou a equipe com o login do Gestor). */
async function noPortal(login: string) {
  await portal.sair();
  const r = await portal.entrar(login, SENHA_DA_PREVIA);
  if ('precisaCodigo' in r) throw new Error('não era para pedir o código');
  return r;
}
/** O erro da chamada (e falha o teste se ela passar). */
async function erroDe(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('Era para dar erro, e passou.');
}
const status = async (p: Promise<unknown>) => (await erroDe(p)).status;

const painel = (op: OpcoesAtendimento, sigla: string) => op.paineis.find((p) => p.sigla === sigla)!;
const etapa = (op: OpcoesAtendimento, sigla: string, nome: string) => painel(op, sigla).etapas.find((e) => e.nome === nome)!;
const clientePeloNome = async (nome: string) => (await demoApi.clients.options()).find((c) => c.name === nome)!;
const produtoPeloNome = (op: OpcoesAtendimento, nome: string) => op.produtos.find((p) => p.nome === nome)!;
const avisosDoPortalDe = async (codigo: string) => (await api.avisos()).itens.filter((a) => a.tipo === 'portal' && a.chamado?.codigo === codigo);
const resumosDaAuditoria = async () => (await demoApi.admin.audit({ pageSize: 200 })).items.map((a) => a.summary);
/** Um assunto do Suporte sem checklist (o Resolvido pede o assunto). */
const assuntoSimples = (op: OpcoesAtendimento) => op.assuntos.find((a) => a.painelId === painel(op, 'SUP').id && a.ativo && !a.checklist.length && a.paiId)!;

/** Liga e desliga partes do portal (os Ajustes do portal, por quem administra). */
async function mudarAjustes(mostrar: Partial<Record<'chamados' | 'abrirChamado' | 'implantacao' | 'equipamentos' | 'empresa', boolean>>) {
  await equipe('admin');
  const a = await admin.ajustes();
  return admin.salvarAjustes({ ...a, mostrar: { ...a.mostrar, ...mostrar } });
}
const ligarTudo = () => mudarAjustes({ chamados: true, abrirChamado: true, implantacao: true, empresa: true });

// os códigos e os ids que os testes vão usando
const cod: { aurora: string; vale: string; dev: string; portal: string; imp: string; impDaAurora: string } = { aurora: '', vale: '', dev: '', portal: '', imp: '', impDaAurora: '' };
const campo: { ramais: string; ura: string; operadora: string; interno: string; doChat: string } = { ramais: '', ura: '', operadora: '', interno: '', doChat: '' };
let vivo = '';

describe('os exemplos do portal na prévia', () => {
  it('nascem pelas mesmas regras, sem nenhum passo recusado: o chamado aberto pelo portal e a implantação da Clínica Aurora', async () => {
    const luan = await equipe('admin');
    const op = await api.opcoes();
    expect(diagnosticoDosChamadosDemo()?.erros).toEqual([]);

    await noPortal(MARIA);
    const lista = (await portal.chamados()).items;
    const meu = lista.find((c) => c.abertoPeloPortal)!;
    expect(meu).toMatchObject({ titulo: 'Ramal novo para a sala de vacinas', situacao: 'aguardando_voce', abertoPor: 'Maria Souza', mensagens: 1, ultimaDe: 'equipe', encerradoEm: null });
    expect(meu.produtos.map((p) => p.nome)).toEqual(['LinePBX']);
    // em aberto primeiro; depois os resolvidos e os encerrados
    const abertos = lista.map((c) => chamadoEmAbertoNoPortal(c.situacao));
    expect(abertos).toEqual([...abertos].sort((a, b) => Number(b) - Number(a)));
    expect(abertos.filter((x) => !x).length).toBeGreaterThan(0);
    const aberto = await portal.chamado(meu.codigo);
    expect(aberto.relato).toMatch(/sala de vacinas/);
    expect(aberto.comentarios).toHaveLength(1);
    expect(aberto.comentarios[0]).toMatchObject({ de: 'equipe', autor: 'Marina' });
    expect(aberto.podeComentar).toBe(true);
    // a ficha da equipe: a origem, a pessoa do cliente no histórico e a espera
    const f = await api.chamado(meu.codigo);
    expect(f).toMatchObject({ origem: 'portal', espera: { tipo: 'cliente' }, portal: { visivel: true, onde: 'chamados' } });
    expect(f.painelId).toBe(painel(op, 'SUP').id);
    expect(f.historico[0]).toMatchObject({ tipo: 'criado', porNome: 'Maria Souza (portal)', por: null });
    // quem supervisiona o Suporte ficou sabendo (o sininho, na aba Citações): o aviso ainda não foi lido
    const aviso = (await avisosDoPortalDe(meu.codigo))[0]!;
    expect(aviso).toMatchObject({ lido: false, texto: `Maria Souza (Clínica Aurora) abriu o ${meu.codigo} pelo portal: "Ramal novo para a sala de vacinas"` });
    expect(painel(op, 'SUP').ajustes.supervisores).toContain(luan.id);

    // a implantação da unidade nova: as fases e o formulário (os campos marcados para o portal)
    const cards = (await portal.implantacao()).items;
    expect(cards).toHaveLength(1);
    const card = cards[0]!;
    cod.impDaAurora = card.codigo;
    expect(card).toMatchObject({ titulo: 'Implantação — Clínica Aurora (unidade Pituba)', etapa: 'Curadoria', encerrada: false, podePreencher: true });
    expect(card.produtos.map((p) => p.nome).sort()).toEqual(['LineChat', 'LinePBX']);
    // o Stand By, que fica antes da entrada do painel, não é um passo do caminho
    expect(card.fases.map((x) => [x.nome, x.momento])).toEqual([
      ['Curadoria', 'atual'], ['Configuração', 'adiante'], ['Testes', 'adiante'], ['Implantado - Em acompanhamento', 'adiante'], ['Implantado - Concluído', 'adiante'],
    ]);
    // 2.6.3: o IP do cliente ela só vê; os outros ela preenche. Os pontos são os do painel do Luan, na ordem dele (31/12, na lista do
    // LinePBX: "ta faltando pontos aqui"); a Liberação SBC e o Acesso à BM são só da equipe
    expect(card.campos.map((c) => `${c.produto?.nome}: ${c.nome} (${c.modo})`)).toEqual([
      'LineChat: Lista de usuários (preenche)', 'LineChat: Números (preenche)', 'LineChat: Estrutura do chatbot (preenche)', 'LineChat: Horário de atendimento (preenche)',
      'LineChat: Documentação API CRM (preenche)',
      'LinePBX: Email Supervisor Callcenter (preenche)', 'LinePBX: Lista de ramais (preenche)', 'LinePBX: Usuários do callcenter (preenche)', 'LinePBX: Horário de atendimento (preenche)',
      'LinePBX: Modalidade IP Interno (preenche)', 'LinePBX: IP do cliente (ve)', 'LinePBX: Contato TI (preenche)', 'LinePBX: Faixa numérica/rotas de entrada (preenche)',
      'LinePBX: Estrutura da URA (preenche)',
    ]);
    expect(card.campos.every((c) => c.grupo === 'Curadoria')).toBe(true);
    // a Maria mandou cinco (a equipe aprovou) e a equipe preencheu um por ela; a URA dela espera a equipe
    expect(card.preenchidos).toBe(6);
    expect(card.campos.filter((c) => c.valor).map((c) => c.nome)).toEqual([
      'Email Supervisor Callcenter', 'Lista de ramais', 'Usuários do callcenter', 'Horário de atendimento', 'Modalidade IP Interno', 'IP do cliente', 'Contato TI',
    ]);
    // a lista guarda a opção, e a tela mostra o nome dela
    const modalidade = card.campos.find((c) => c.nome === 'Modalidade IP Interno')!;
    expect(modalidade.opcoes.map((o) => o.nome)).toEqual(['Fixo', 'Dinâmico']);
    expect(modalidade.valor).toBe(modalidade.opcoes[1]!.id);
    const ura = card.campos.find((c) => c.nome === 'Estrutura da URA')!;
    expect(ura).toMatchObject({ valor: null, resposta: { situacao: 'esperando', por: 'Maria Souza' } });
    expect(ura.resposta!.valor).toMatch(/unidade Pituba/);
    // cada item com a data em que ficou feito; o que espera ainda não está feito
    const itens = card.fases.find((x) => x.nome === 'Curadoria')!.itens;
    expect(itens.find((i) => i.nome === 'Lista de ramais')).toMatchObject({ feitos: 1, em: expect.any(String) });
    expect(itens.find((i) => i.nome === 'Estrutura da URA')).toMatchObject({ feitos: 0, em: null });
    // na ficha: o que a Maria mandou e a equipe aprovou é o valor do campo; a URA espera no quadro da resposta
    const fi = await api.chamado(card.codigo);
    // sem conversa pelo portal na implantação (2.6.4), a ficha não tem a seção
    expect(fi.portal).toBeNull();
    const ramais = card.campos.find((c) => c.nome === 'Lista de ramais')!;
    expect(fi.campos[ramais.id]).toBe(ramais.valor);
    expect(fi.historico.filter((e) => e.tipo === 'portal' && e.dados.acao === 'mandou' && e.porNome === 'Maria Souza (portal)')).toHaveLength(2);
    // uma aprovação por resposta: as cinco que ela mandou de uma vez
    expect(fi.historico.filter((e) => e.tipo === 'portal' && e.dados.acao === 'aprovou')).toHaveLength(5);
    expect(fi.respostasDoPortal!.map((x) => x.campoId)).toEqual([ura.id]);
    expect(fi.respostasParaConferir).toBe(1);

    // o Início: o que está acontecendo
    const r = await portal.resumo();
    expect(r.chamados!.abertos).toBe(abertos.filter(Boolean).length);
    expect(r.chamados!.aguardandoVoce).toBeGreaterThanOrEqual(1);
    expect(r.chamados!.ultimo).toMatchObject({ codigo: lista[0]!.codigo });
    // faltam os cinco do LineChat e a faixa numérica (a URA espera a equipe)
    expect(r.implantacao).toMatchObject({ codigo: card.codigo, titulo: card.titulo, etapa: 'Curadoria', pendentes: 6, encerrada: false });
    expect(r.empresa!.produtos).toBeGreaterThan(0);
  }, DEMORA);
});

describe('o que o portal mostra na prévia', () => {
  it('o cliente vê o que os ajustes ligam; a equipe, só os tutoriais', async () => {
    // de fábrica, o formulário do Abrir chamado fica desligado (08/12: o botão leva para o WhatsApp do suporte)
    expect((await noPortal(MARIA)).mostra).toEqual({ chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: true });
    expect(await status(portal.abrirChamado({ titulo: 'Chamado com o formulário desligado', relato: 'Era para ir pelo WhatsApp do suporte.' }))).toBe(403);
    // a equipe, com o login do Gestor, não é cliente
    const daEquipe = await noPortal('operador@gestor.local');
    expect(daEquipe).toMatchObject({ equipe: true, mostra: { chamados: false, abrirChamado: false, implantacao: false, equipamentos: false, empresa: false } });
    expect(await status(portal.chamados())).toBe(403);
    expect(await status(portal.chamado('SUP-1'))).toBe(403);
    expect(await status(portal.implantacao())).toBe(403);
    expect(await status(portal.empresa())).toBe(403);
    expect(await status(portal.abrirChamado({ titulo: 'Chamado da equipe pelo portal', relato: 'A equipe não abre chamado por aqui.' }))).toBe(403);
    expect(await portal.resumo()).toEqual({ chamados: null, implantacao: null, empresa: null, equipamentos: null });

    // desligado nos ajustes, some do menu e o pedido é recusado; sem os Meus chamados, não há Abrir chamado
    await mudarAjustes({ chamados: false, empresa: false });
    await noPortal(MARIA);
    expect((await portal.eu()).mostra).toEqual({ chamados: false, abrirChamado: false, implantacao: true, equipamentos: true, empresa: false });
    expect(await status(portal.chamados())).toBe(403);
    expect(await status(portal.empresa())).toBe(403);
    expect(await status(portal.abrirChamado({ titulo: 'Chamado com o portal desligado', relato: 'Não era para abrir este chamado.' }))).toBe(403);
    const r = await portal.resumo();
    expect([r.chamados, r.empresa]).toEqual([null, null]);
    expect(r.implantacao).not.toBeNull();
    await ligarTudo();
    expect((await portal.eu()).mostra.chamados).toBe(true);
  }, DEMORA);

  it('a tela de entrar mostra o WhatsApp e o e-mail do suporte, nunca o horário de atendimento (08/12)', async () => {
    await portal.sair();
    const sobre = await portal.sobre();
    expect(sobre.whatsapp).toBeTruthy();
    expect(sobre.email).toBeTruthy();
    expect(sobre).not.toHaveProperty('horario');
  });

  it('os painéis que podem entrar nos Meus chamados: os de Gestão da equipe', async () => {
    await equipe('leitor');
    const paineis = await admin.paineis();
    expect(paineis.find((p) => p.sigla === 'SUP')).toEqual({ id: 'painel-suporte', nome: 'Suporte', sigla: 'SUP', implantacao: false });
    expect(paineis.find((p) => p.sigla === 'IMP')).toMatchObject({ nome: 'Implantação', implantacao: true });
    expect(paineis.map((p) => p.sigla)).toEqual(expect.arrayContaining(['DEV', 'ADM']));
    // o painel de Vendas não é de chamados do cliente
    expect(paineis.map((p) => p.sigla)).not.toContain('COM');
    const ajustes = await admin.ajustes();
    expect(ajustes.paineisDosChamados).toEqual(['painel-suporte']);
    // só quem administra muda; o painel escolhido tem de existir e ser de chamados da equipe
    expect(await status(admin.salvarAjustes(ajustes))).toBe(403);
    await equipe('admin');
    // nem o painel pessoal de cada um (quem administra vê os de todos)
    const pessoais = (await api.opcoes()).paineis.filter((p) => p.donoId).map((p) => p.id);
    expect(pessoais.length).toBeGreaterThan(0);
    expect((await admin.paineis()).some((p) => pessoais.includes(p.id))).toBe(false);
    expect(await status(admin.salvarAjustes({ ...ajustes, paineisDosChamados: [pessoais[0]!] }))).toBe(400);
    expect((await erroDe(admin.salvarAjustes({ ...ajustes, paineisDosChamados: ['painel-comercial'] }))).message).toMatch(/não existe mais \(ou não é um painel de chamados da equipe\)/);
    expect(await status(admin.salvarAjustes({ ...ajustes, paineisDosChamados: ['nao-existe'] }))).toBe(400);
    expect((await erroDe(admin.salvarAjustes({ ...ajustes, paineisDosChamados: [] }))).message).toMatch(/Escolha pelo menos um painel/);
    expect((await admin.ajustes()).paineisDosChamados).toEqual(['painel-suporte']);
  }, DEMORA);

  it('o campo que o cliente preenche no portal: a marca grava e volta; nos tipos que o portal não mostra, não fica', async () => {
    await equipe('admin');
    const op = await api.opcoes();
    const imp = painel(op, 'IMP');
    const doProduto = (nome: string, produto: string) => op.campos.find((c) => c.painelId === imp.id && c.nome === nome && c.produtoId === produtoPeloNome(op, produto).id)!;
    campo.ramais = doProduto('Lista de ramais', 'LinePBX').id;
    campo.ura = doProduto('Estrutura da URA', 'LinePBX').id;
    campo.doChat = doProduto('Lista de usuários', 'LineChat').id;
    // os exemplos já vêm com a curadoria marcada (o que o cliente sabe dizer); o IP e o acesso à BM ficam com a equipe
    expect(doProduto('Lista de ramais', 'LinePBX').noPortal).toBe(true);
    expect(doProduto('IP do cliente', 'LinePBX').noPortal).toBe(false);
    expect(doProduto('Acesso à BM', 'LineChat').noPortal).toBe(false);
    expect(op.campos.filter((c) => c.painelId === painel(op, 'SUP').id).every((c) => !c.noPortal)).toBe(true);

    const lista = await api.salvarCampo(imp.id, null, { nome: 'Operadora atual (teste)', tipo: 'lista', opcoes: [{ nome: 'Vivo' }, { nome: 'Claro' }], parte: 'Curadoria', noPortal: true });
    expect(lista.noPortal).toBe(true);
    campo.operadora = lista.id;
    vivo = lista.opcoes.find((o) => o.nome === 'Vivo')!.id;
    const interno = await api.salvarCampo(imp.id, null, { nome: 'Senha do tronco (teste)', tipo: 'texto', parte: 'Curadoria' });
    expect(interno.noPortal).toBe(false);
    campo.interno = interno.id;
    // as caixinhas são trabalho da equipe, na ficha: a marca não fica
    const caixinhas = await api.salvarCampo(imp.id, null, { nome: 'Conferido com o cliente (teste)', tipo: 'caixinhas', opcoes: [{ nome: 'Ramais' }], noPortal: true });
    expect(caixinhas.noPortal).toBe(false);
    // desmarcar e marcar de novo
    expect((await api.salvarCampo(imp.id, lista.id, { nome: 'Operadora atual (teste)', tipo: 'lista', opcoes: lista.opcoes, parte: 'Curadoria', noPortal: false })).noPortal).toBe(false);
    expect((await api.salvarCampo(imp.id, lista.id, { nome: 'Operadora atual (teste)', tipo: 'lista', opcoes: lista.opcoes, parte: 'Curadoria', noPortal: true })).noPortal).toBe(true);
    expect((await api.opcoes()).campos.find((c) => c.id === lista.id)!.noPortal).toBe(true);
  }, DEMORA);
});

describe('os Meus chamados na prévia', () => {
  /** O chamado que a equipe abriu para o cliente (pelo telefone, pelo WhatsApp). */
  const abrirPelaEquipe = async (d: Partial<ChamadoCriarEntrada> & { titulo: string; clienteId: string }) => {
    const op = await api.opcoes();
    return api.criar({ painelId: painel(op, 'SUP').id, relato: 'O cliente ligou relatando o problema (o relato é da equipe).', ...d });
  };

  it('lista só os chamados do cliente no Suporte; o de outro cliente não existe para ele', async () => {
    await equipe('admin');
    const op = await api.opcoes();
    const [aurora, vale] = [await clientePeloNome('Clínica Aurora'), await clientePeloNome('Hospital Vale Verde')];
    cod.aurora = (await abrirPelaEquipe({ clienteId: aurora.id, titulo: 'Ramal 204 mudo (teste do portal)' })).codigo;
    cod.vale = (await abrirPelaEquipe({ clienteId: vale.id, titulo: 'Fila do pronto atendimento (teste do portal)' })).codigo;
    // um problema (o registro interno que junta incidentes) não é um chamado do cliente
    const problema = await abrirPelaEquipe({ clienteId: aurora.id, tipoChamado: 'problema', titulo: 'Causa raiz dos ramais mudos (teste do portal)' });
    // o do Desenvolvimento é dela, mas o painel não está nos Meus chamados
    cod.dev = (await api.criar({ painelId: painel(op, 'DEV').id, titulo: 'Relatório por ramal (teste do portal)', relato: 'Pedido da Clínica Aurora.', clienteId: aurora.id, campos: { Sistema: 'LineReports' } })).codigo;

    const daEquipe = (await api.lista({ situacao: 'todos', painel: 'painel-suporte', cliente: aurora.id, tipoChamado: 'chamado', pageSize: 100_000 })).items;
    await noPortal(MARIA);
    const lista = (await portal.chamados()).items;
    expect(lista.map((c) => c.codigo).sort()).toEqual(daEquipe.map((c) => c.codigo).sort());
    expect(lista.map((c) => c.codigo)).not.toContain(problema.codigo);
    expect(lista.find((c) => c.codigo === cod.aurora)).toMatchObject({
      titulo: 'Ramal 204 mudo (teste do portal)', situacao: 'recebido', abertoPeloPortal: false, abertoPor: null, mensagens: 0, ultimaDe: null, encerradoEm: null,
    });
    expect(await status(portal.chamado(cod.vale))).toBe(404);
    expect(await status(portal.chamado(cod.dev))).toBe(404);
    expect(await status(portal.chamado(problema.codigo))).toBe(404);
    // o card da implantação tem a página dele
    expect(await status(portal.chamado(cod.impDaAurora))).toBe(404);
    expect(await status(portal.chamado('SUP-999999'))).toBe(404);
    expect(await status(portal.chamado('não é um código'))).toBe(404);
    // o relato do chamado que a equipe abriu é da equipe: o cliente não lê
    const aberto = await portal.chamado(cod.aurora);
    expect(aberto).toMatchObject({ codigo: cod.aurora, relato: null, imagens: 0, comentarios: [], podeComentar: true });
    expect(JSON.stringify(aberto)).not.toContain('O cliente ligou');
    // cada cliente, os dele
    await noPortal(CARLOS);
    const doVale = (await portal.chamados()).items.map((c) => c.codigo);
    expect(doVale).toContain(cod.vale);
    expect(doVale).not.toContain(cod.aurora);
    expect(await status(portal.chamado(cod.aurora))).toBe(404);
  }, DEMORA);

  it('a situação segue o responsável, a espera e a etapa — nunca o nome da etapa', async () => {
    const eu = await equipe('admin');
    await noPortal(MARIA);
    const situacao = async () => (await portal.chamado(cod.aurora)).situacao;
    const antes = (await portal.resumo()).chamados!;
    await api.alterar(cod.aurora, { responsavelId: eu.id });
    expect(await situacao()).toBe('em_atendimento');
    await api.esperar(cod.aurora, { tipo: 'cliente', motivo: 'Aguardando o print da tela' });
    expect(await situacao()).toBe('aguardando_voce');
    const depois = (await portal.resumo()).chamados!;
    expect([depois.abertos, depois.aguardandoVoce]).toEqual([antes.abertos, antes.aguardandoVoce + 1]);
    expect(depois.ultimo).toMatchObject({ codigo: cod.aurora });
    const detalhe = JSON.stringify(await portal.chamado(cod.aurora));
    expect(detalhe).not.toMatch(/N1|Novo|etapa/i);
    expect(detalhe).not.toContain('Aguardando o print');
  }, DEMORA);
});

describe('abrir um chamado pelo portal na prévia', () => {
  const pedido = { titulo: 'Ramal 210 não recebe ligação', relato: 'Desde ontem à tarde o ramal 210 só faz ligação, não recebe.' };

  it('nasce na entrada do Suporte, com o cliente, o relato, o print e a origem do portal', async () => {
    const luan = await equipe('admin');
    const op = await api.opcoes();
    const aurora = await clientePeloNome('Clínica Aurora');
    const pbx = produtoPeloNome(op, 'LinePBX');
    const usoAntes = (await admin.uso(30)).chamadosPeloPortal;
    await noPortal(MARIA);
    const r = await portal.abrirChamado({ ...pedido, produtoId: pbx.id, telefone: '(71) 99999-0000', imagens: [{ fileName: 'tela.png', conteudo: PNG }] });
    cod.portal = r.codigo;
    expect(Object.keys(r)).toEqual(['codigo']);
    expect(cod.portal).toMatch(/^SUP-\d+$/);
    const f = await api.chamado(cod.portal);
    expect(f).toMatchObject({
      origem: 'portal', etapaId: etapa(op, 'SUP', 'Novo').id, titulo: pedido.titulo, relato: pedido.relato, responsavel: null,
      cliente: { id: aurora.id }, contato: { nome: 'Maria Souza', telefone: '5571999990000', email: MARIA },
    });
    expect(f.produtos.map((p) => p.id)).toEqual([pbx.id]);
    expect(f.imagensDosTextos.map((i) => [i.nome, i.campo])).toEqual([['tela.png', 'relato']]);
    expect(f.historico[0]).toMatchObject({ tipo: 'criado', porNome: 'Maria Souza (portal)', texto: 'abriu o chamado (Aberto pelo portal do cliente) em Novo' });
    // no portal: é dela, com as palavras dela
    const meu = await portal.chamado(cod.portal);
    expect(meu).toMatchObject({ situacao: 'recebido', abertoPeloPortal: true, abertoPor: 'Maria Souza', relato: pedido.relato, imagens: 1 });
    await noPortal(CARLOS);
    expect(await status(portal.chamado(cod.portal))).toBe(404);
    // quem supervisiona o painel fica sabendo na hora (no sininho, na aba Citações)
    expect(painel(op, 'SUP').ajustes.supervisores).toEqual([luan.id]);
    expect((await avisosDoPortalDe(cod.portal)).map((a) => a.texto)).toEqual([`Maria Souza (Clínica Aurora) abriu o ${cod.portal} pelo portal: "${pedido.titulo}"`]);
    expect(await resumosDaAuditoria()).toContain(`Maria Souza (Clínica Aurora) abriu o chamado ${cod.portal} pelo portal`);
    expect((await admin.uso(30)).chamadosPeloPortal).toBe(usoAntes + 1);
  }, DEMORA);

  it('confere o que chega: o produto é do cliente, o print é imagem de verdade', async () => {
    await equipe('admin');
    const chat = produtoPeloNome(await api.opcoes(), 'LineChat');
    await noPortal(MARIA);
    const antes = (await portal.chamados()).items.length;
    expect((await erroDe(portal.abrirChamado({ ...pedido, produtoId: chat.id }))).message).toBe('Este produto não é da sua empresa.');
    const svg = await erroDe(portal.abrirChamado({ ...pedido, imagens: [{ fileName: 'tela.png', conteudo: SVG }] }));
    expect(svg.status).toBe(400);
    expect(svg.message).toMatch(/PNG, JPG/);
    expect(await status(portal.abrirChamado({ ...pedido, titulo: 'oi' }))).toBe(400);
    expect(await status(portal.abrirChamado({ ...pedido, relato: 'curto' }))).toBe(400);
    expect(await status(portal.abrirChamado({ ...pedido, telefone: '123' }))).toBe(400);
    expect(await status(portal.abrirChamado({ ...pedido, imagens: [1, 2, 3, 4].map((n) => ({ fileName: `tela-${n}.png`, conteudo: PNG })) }))).toBe(400);
    // nada disso abriu chamado
    expect((await portal.chamados()).items).toHaveLength(antes);
  }, DEMORA);

  it('desligado nos ajustes, o portal não abre chamado (e a lista continua)', async () => {
    await mudarAjustes({ abrirChamado: false });
    await noPortal(MARIA);
    expect(await status(portal.abrirChamado(pedido))).toBe(403);
    expect((await portal.chamados()).items.length).toBeGreaterThan(0);
    await ligarTudo();
  }, DEMORA);
});

describe('a conversa com a equipe na prévia', () => {
  it('a mensagem do cliente fica no portal (não vira anotação), avisa o responsável e tira o "aguardando você"', async () => {
    await equipe('admin');
    const usoAntes = (await admin.uso(30)).mensagensDoCliente;
    const anotacoesAntes = (await api.chamado(cod.aurora)).anotacoesLista.length;
    await noPortal(MARIA);
    const r = await portal.comentar(cod.aurora, '  Segue: o ramal voltou a tocar depois que reiniciei.  ');
    expect(r.id).toBeTruthy();
    expect(Object.keys(r)).toEqual(['id']);
    const f = await api.chamado(cod.aurora);
    expect(f.portal).toMatchObject({ visivel: true, onde: 'chamados' });
    expect(f.portal!.comentarios).toEqual([expect.objectContaining({ id: r.id, de: 'cliente', autor: 'Maria Souza', texto: 'Segue: o ramal voltou a tocar depois que reiniciei.' })]);
    expect(f.anotacoesLista).toHaveLength(anotacoesAntes);
    // a espera era do cliente, e o cliente respondeu
    expect(f.espera).toBeNull();
    expect((await portal.chamado(cod.aurora)).situacao).toBe('em_atendimento');
    expect(f.historico.some((e) => e.tipo === 'portal' && e.porNome === 'Maria Souza (portal)' && e.texto === 'escreveu pelo portal do cliente')).toBe(true);
    // o responsável (o administrador) recebe; a Marina, que não é do chamado, não
    expect((await avisosDoPortalDe(cod.aurora)).map((a) => a.texto)).toEqual([`Maria Souza (Clínica Aurora) escreveu pelo portal no ${cod.aurora}: "Segue: o ramal voltou a tocar depois que reiniciei."`]);
    await equipe('operador');
    expect((await api.avisos()).itens.some((a) => a.chamado?.codigo === cod.aurora)).toBe(false);
    expect(await status(portal.comentar(cod.aurora, '   '))).toBe(400);
    await noPortal(CARLOS);
    expect(await status(portal.comentar(cod.aurora, 'Oi'))).toBe(404);
    await equipe('admin');
    expect((await admin.uso(30)).mensagensDoCliente).toBe(usoAntes + 1);
    expect(await resumosDaAuditoria()).toContain(`Maria Souza (Clínica Aurora) escreveu pelo portal em ${cod.aurora}`);
  }, DEMORA);

  it('a anotação da equipe nunca aparece no portal', async () => {
    await equipe('admin');
    await api.anotar(cod.aurora, { texto: 'Nota interna: reiniciei o tronco no servidor 10.0.0.5', anexos: [] });
    await noPortal(MARIA);
    const visto = JSON.stringify([await portal.chamado(cod.aurora), await portal.chamados()]);
    expect(visto).not.toContain('Nota interna');
    expect(visto).not.toContain('10.0.0.5');
    expect((await portal.chamado(cod.aurora)).comentarios).toHaveLength(1);
  }, DEMORA);

  it('a equipe responde pela ficha, e o cliente lê (só o primeiro nome de quem respondeu)', async () => {
    await equipe('leitor');
    expect(await status(api.responderNoPortal(cod.aurora, 'Oi'))).toBe(403);
    await equipe('operador');
    expect(await status(api.responderNoPortal(cod.aurora, '   '))).toBe(400);
    const f = await api.responderNoPortal(cod.aurora, 'Olá, Maria! Que bom. Vou deixar em observação até amanhã.');
    expect(f.portal!.comentarios.map((m) => [m.de, m.autor])).toEqual([['cliente', 'Maria Souza'], ['equipe', 'Marina Costa']]);
    expect(f.historico.some((e) => e.tipo === 'portal' && e.texto === 'respondeu ao cliente pelo portal' && e.por?.nome === 'Marina Costa')).toBe(true);
    await noPortal(MARIA);
    const meu = await portal.chamado(cod.aurora);
    expect(meu.comentarios[1]).toMatchObject({ de: 'equipe', autor: 'Marina', texto: 'Olá, Maria! Que bom. Vou deixar em observação até amanhã.' });
    expect(meu.comentarios[1]!.podeApagar).toBeUndefined();
    expect((await portal.chamados()).items.find((x) => x.codigo === cod.aurora)).toMatchObject({ mensagens: 2, ultimaDe: 'equipe' });
    // responder num chamado que o cliente não acompanha pelo portal não faz sentido
    const fora = await erroDe(api.responderNoPortal(cod.dev, 'Oi'));
    expect(fora.status).toBe(400);
    expect(fora.message).toMatch(/não acompanha este chamado pelo portal/);
    await equipe('admin');
    expect((await api.chamado(cod.dev)).portal).toBeNull();
    expect(await resumosDaAuditoria()).toContain(`Respondeu ao cliente pelo portal em ${cod.aurora}`);
  }, DEMORA);

  it('apagar: quem escreveu apaga a sua; a do cliente, só quem cuida dos chamados', async () => {
    await equipe('operador');
    const f = await api.chamado(cod.aurora);
    const [doCliente, daMarina] = f.portal!.comentarios;
    expect([doCliente!.podeApagar, daMarina!.podeApagar]).toEqual([false, true]);
    expect(await status(api.apagarDoPortal(cod.aurora, doCliente!.id))).toBe(403);
    expect((await api.apagarDoPortal(cod.aurora, daMarina!.id)).portal!.comentarios).toHaveLength(1);
    await noPortal(MARIA);
    expect((await portal.chamado(cod.aurora)).comentarios).toHaveLength(1);
    expect(await status(api.apagarDoPortal(cod.aurora, 'nao-existe'))).toBe(404);
    // a mesma mensagem não se apaga duas vezes
    expect(await status(api.apagarDoPortal(cod.aurora, daMarina!.id))).toBe(404);
    await equipe('admin');
    const depois = await api.chamado(cod.aurora);
    expect(depois.portal!.comentarios[0]!.podeApagar).toBe(true);
    expect(depois.historico.some((e) => e.tipo === 'portal' && e.texto === 'apagou uma mensagem do portal')).toBe(true);
    // nada se apaga de verdade: a auditoria guarda o que foi apagado
    expect(await resumosDaAuditoria()).toContain(`Apagou uma mensagem do portal em ${cod.aurora}`);
  }, DEMORA);

  it('no resolvido ainda dá para responder; no encerrado, não', async () => {
    await equipe('admin');
    const op = await api.opcoes();
    await api.alterar(cod.aurora, { assuntoId: assuntoSimples(op).id, tipo: 'Incidente', gravidade: 'intermitencia', alcance: 'pessoa', causa: 'Cabo solto.', solucao: 'Cabo trocado.' });
    await api.mover(cod.aurora, { etapaId: etapa(op, 'SUP', 'N1').id });
    expect((await api.mover(cod.aurora, { etapaId: etapa(op, 'SUP', 'Resolvido').id })).situacao).toBe('resolvido');
    await noPortal(MARIA);
    expect(await portal.chamado(cod.aurora)).toMatchObject({ situacao: 'resolvido', podeComentar: true });
    expect((await portal.chamado(cod.aurora)).encerradoEm).toBeTruthy();
    expect((await portal.comentar(cod.aurora, 'Hoje voltou a falhar.')).id).toBeTruthy();
    await api.mover(cod.aurora, { etapaId: etapa(op, 'SUP', 'Fechado').id });
    const fechado = await portal.chamado(cod.aurora);
    expect(fechado).toMatchObject({ situacao: 'fechado', podeComentar: false });
    expect(fechado.encerradoEm).toBeTruthy();
    const r = await erroDe(portal.comentar(cod.aurora, 'Ainda aí?'));
    expect(r.status).toBe(400);
    expect(r.message).toMatch(/encerrado/);
    // o encerrado vai para o fim da lista (depois dos abertos)
    const lista = (await portal.chamados()).items;
    const [doEncerrado, doAberto] = [lista.findIndex((c) => c.codigo === cod.aurora), lista.findIndex((c) => c.codigo === cod.portal)];
    expect(doAberto).toBeLessThan(doEncerrado);
    expect(lista.slice(0, doEncerrado).filter((c) => !chamadoEmAbertoNoPortal(c.situacao)).every((c) => c.atualizadoEm >= lista[doEncerrado]!.atualizadoEm)).toBe(true);
  }, DEMORA);

  it('desligados nos ajustes, a conversa que já houve continua na ficha, e a equipe não responde por ela', async () => {
    await mudarAjustes({ chamados: false });
    const f = await api.chamado(cod.aurora);
    expect(f.portal).toMatchObject({ visivel: false, onde: null });
    expect(f.portal!.comentarios.length).toBeGreaterThan(0);
    expect((await erroDe(api.responderNoPortal(cod.aurora, 'Oi'))).message).toMatch(/não acompanha/);
    await ligarTudo();
    expect((await api.chamado(cod.aurora)).portal).toMatchObject({ visivel: true, onde: 'chamados' });
  }, DEMORA);
});

describe('a implantação no portal na prévia', () => {
  const minha = async () => (await portal.implantacao()).items;

  it('o cliente vê o card dele: as fases e só os campos que o portal preenche', async () => {
    await noPortal(CARLOS);
    expect(await minha()).toEqual([]);
    expect((await portal.resumo()).implantacao).toBeNull();
    await equipe('admin');
    const op = await api.opcoes();
    const vale = await clientePeloNome('Hospital Vale Verde');
    cod.imp = (await api.criar({ painelId: painel(op, 'IMP').id, titulo: 'Hospital Vale Verde — LinePBX', clienteId: vale.id, produtos: [produtoPeloNome(op, 'LinePBX').id] })).codigo;
    const [card, ...resto] = await minha();
    expect(resto).toHaveLength(0);
    expect(card).toMatchObject({ codigo: cod.imp, titulo: 'Hospital Vale Verde — LinePBX', etapa: 'Curadoria', encerrada: false, podePreencher: true, preenchidos: 0 });
    expect(card!.fases.map((x) => x.momento)).toEqual(['atual', 'adiante', 'adiante', 'adiante', 'adiante']);
    // do LinePBX e os sem produto; os do LineChat não são deste card, e o interno não é do portal
    const ids = card!.campos.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining([campo.ramais, campo.ura, campo.operadora]));
    expect(ids).not.toContain(campo.doChat);
    expect(ids).not.toContain(campo.interno);
    expect(card!.campos.every((x) => x.produto === null || x.produto.nome === 'LinePBX')).toBe(true);
    expect(card!.campos.find((x) => x.id === campo.ramais)).toMatchObject({ nome: 'Lista de ramais', tipo: 'texto_longo', valor: null, grupo: 'Curadoria', dica: 'O ramal, o nome e o setor de cada um.', produto: { nome: 'LinePBX' } });
    const operadora = card!.campos.find((x) => x.id === campo.operadora)!;
    expect(operadora).toMatchObject({ tipo: 'lista', produto: null });
    expect(operadora.opcoes.map((o) => o.nome)).toEqual(['Vivo', 'Claro']);
    expect((await portal.resumo()).implantacao).toMatchObject({ codigo: cod.imp, etapa: 'Curadoria', pendentes: card!.campos.filter((x) => x.modo === 'preenche').length, encerrada: false });
    // o card de um cliente não aparece para o outro
    await noPortal(MARIA);
    expect((await minha()).map((x) => x.codigo)).toEqual([cod.impDaAurora]);
    expect(await status(portal.preencher(cod.imp, { [campo.ramais]: 'x' }))).toBe(404);
    expect(await status(portal.comentar(cod.imp, 'Oi'))).toBe(404);
  }, DEMORA);

  it('o que o cliente manda espera a equipe (2.6.3); aprovado, é o valor do campo no card', async () => {
    const eu = await equipe('admin');
    const marina = (await api.opcoes()).pessoas.find((p) => p.nome === 'Marina Costa')!;
    await api.alterar(cod.imp, { responsavelId: eu.id, observadores: [marina.id] });
    await noPortal(CARLOS);
    const r = await portal.preencher(cod.imp, { [campo.ramais]: '201 Recepção\r\n202 Financeiro', [campo.operadora]: vivo });
    // o campo do card não muda: ele vê o que mandou, esperando
    expect(r).toMatchObject({ codigo: cod.imp, preenchidos: 0 });
    expect(r.campos.find((x) => x.id === campo.ramais)).toMatchObject({ valor: null, resposta: { situacao: 'esperando', valor: '201 Recepção\n202 Financeiro', por: 'Carlos Lima' } });
    expect(r.campos.find((x) => x.id === campo.operadora)!.resposta!.valor).toBe(vivo);
    await equipe('admin');
    let f = await api.chamado(cod.imp);
    expect(f.campos[campo.ramais]).toBeUndefined();
    expect(f.respostasDoPortal!.map((x) => x.campoId).sort()).toEqual([campo.ramais, campo.operadora].sort());
    expect(f.respostasDoPortal![0]!.por).toBe('Carlos Lima (Hospital Vale Verde)');
    expect(f.respostasParaConferir).toBe(2);
    const mandou = f.historico.filter((e) => e.tipo === 'portal' && e.dados.acao === 'mandou');
    expect(mandou).toHaveLength(1);
    expect(mandou[0]).toMatchObject({ porNome: 'Carlos Lima (portal)', por: null, texto: 'mandou pelo portal para conferir: Lista de ramais (LinePBX), Operadora atual (teste)' });
    expect(f.portal).toBeNull();
    // o responsável e o observador recebem um aviso só, o do portal (e não também o "mudou no card")
    expect((await avisosDoPortalDe(cod.imp)).map((a) => a.texto)).toEqual([`Carlos Lima (Hospital Vale Verde) mandou pelo portal para conferir no ${cod.imp}: Lista de ramais (LinePBX) · Operadora atual (teste)`]);
    await equipe('operador');
    const daMarina = (await api.avisos()).itens.filter((a) => a.chamado?.codigo === cod.imp);
    expect(daMarina.map((a) => a.tipo)).toContain('portal');
    expect(daMarina.some((a) => a.tipo === 'observador' && /mudou no/.test(a.texto))).toBe(false);
    // a equipe aprova: aí é o valor do campo
    await equipe('admin');
    for (const resp of f.respostasDoPortal!) f = await api.aprovarResposta(cod.imp, resp.id);
    expect(f.campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    expect(f.campos[campo.operadora]).toBe(vivo);
    expect(f.respostasDoPortal).toEqual([]);
    expect(f.historico.filter((e) => e.tipo === 'portal' && e.dados.acao === 'aprovou')).toHaveLength(2);
    // mandar de novo o que já está no campo não cria resposta (nem avisa de novo)
    await noPortal(CARLOS);
    expect((await portal.preencher(cod.imp, { [campo.operadora]: vivo })).preenchidos).toBe(2);
    await equipe('admin');
    expect((await api.chamado(cod.imp)).respostasDoPortal).toEqual([]);
    expect(await avisosDoPortalDe(cod.imp)).toHaveLength(1);
    expect((await resumosDaAuditoria()).some((x) => x.startsWith(`Carlos Lima (Hospital Vale Verde) mandou pelo portal para conferir em ${cod.imp}: `))).toBe(true);
  }, DEMORA);

  it('a equipe também preenche pelo cliente, e ele vê; editar e aprovar grava o editado; descartar deixa como estava', async () => {
    await equipe('admin');
    await api.alterar(cod.imp, { campos: { [campo.ura]: '1 Agendamento · 2 Financeiro' } });
    await noPortal(CARLOS);
    const [card] = await minha();
    expect(card!.campos.find((x) => x.id === campo.ura)).toMatchObject({ valor: '1 Agendamento · 2 Financeiro', em: expect.any(String) });
    expect(card!.preenchidos).toBe(3);
    const r = await portal.preencher(cod.imp, { [campo.operadora]: null });
    expect(r.campos.find((x) => x.id === campo.operadora)).toMatchObject({ valor: vivo, resposta: { situacao: 'esperando', valor: null } });
    expect(r.preenchidos).toBe(3);
    await equipe('admin');
    const resp = (await api.chamado(cod.imp)).respostasDoPortal![0]!;
    const claro = (await api.opcoes()).campos.find((x) => x.id === campo.operadora)!.opcoes.find((o) => o.nome === 'Claro')!.id;
    const f = await api.aprovarResposta(cod.imp, resp.id, claro);
    expect(f.campos[campo.operadora]).toBe(claro);
    expect(f.historico.some((e) => e.texto === 'aprovou a resposta do portal em Operadora atual (teste) (editada antes de aprovar)')).toBe(true);
    expect((await erroDe(api.aprovarResposta(cod.imp, resp.id))).message).toBe('Esta resposta já foi decidida.');
    // descartar: o campo fica como estava, e o cliente vê que não foi usada
    await noPortal(CARLOS);
    await portal.preencher(cod.imp, { [campo.ura]: 'outra URA' });
    await equipe('leitor');
    expect(await status(api.descartarResposta(cod.imp, 'x'))).toBe(403);
    await equipe('admin');
    const outra = (await api.chamado(cod.imp)).respostasDoPortal![0]!;
    await api.descartarResposta(cod.imp, outra.id);
    await noPortal(CARLOS);
    expect((await minha())[0]!.campos.find((x) => x.id === campo.ura)).toMatchObject({ valor: '1 Agendamento · 2 Financeiro', resposta: { situacao: 'descartada', valor: 'outra URA' } });
  }, DEMORA);

  it('a equipe decide o que viu (2.6.3): se o cliente mudou a resposta depois, aprovar e descartar recusam e nada muda', async () => {
    await noPortal(CARLOS);
    await portal.preencher(cod.imp, { [campo.ura]: 'URA de antes' });
    await equipe('admin');
    const vista = (await api.chamado(cod.imp)).respostasDoPortal!.find((x) => x.campoId === campo.ura)!;
    await noPortal(CARLOS);
    await portal.preencher(cod.imp, { [campo.ura]: 'URA de agora' });
    await equipe('admin');
    const mudou = 'O cliente mudou esta resposta depois que você abriu o card. Confira a nova antes de decidir.';
    expect((await erroDe(api.aprovarResposta(cod.imp, vista.id, undefined, vista.em))).message).toBe(mudou);
    expect((await erroDe(api.descartarResposta(cod.imp, vista.id, vista.em))).message).toBe(mudou);
    const f = await api.chamado(cod.imp);
    expect(f.campos[campo.ura]).toBe('1 Agendamento · 2 Financeiro');
    const agora = f.respostasDoPortal!.find((x) => x.campoId === campo.ura)!;
    expect(agora).toMatchObject({ id: vista.id, valor: 'URA de agora' });
    // a que está na tela vale
    expect((await api.descartarResposta(cod.imp, agora.id, agora.em)).respostasDoPortal).toEqual([]);
  }, DEMORA);

  it('"Não aparece" (2.6.4): nem o nome do campo vai para o portal, e o cliente não manda resposta; no card da equipe, tudo igual', async () => {
    await equipe('admin');
    const ura = (await api.opcoes()).campos.find((x) => x.id === campo.ura)!;
    const antes = await api.chamado(cod.imp);
    expect(await api.salvarCampo(ura.painelId, ura.id, { ...ura, modoNoPortal: 'oculto' })).toMatchObject({ modoNoPortal: 'oculto', noPortal: false });
    await noPortal(CARLOS);
    const card = (await minha())[0]!;
    expect(JSON.stringify([card.fases, card.campos])).not.toMatch(/Estrutura da URA|1 Agendamento/);
    expect(card.fases.flatMap((f) => f.itens.map((i) => i.nome))).toEqual(expect.arrayContaining(['Lista de ramais', 'Ramais no telefone']));
    expect(await status(portal.preencher(cod.imp, { [campo.ura]: 'outra' }))).toBe(400);
    await equipe('admin');
    // o checklist que só tira os itens da Lista de ramais some junto com ela
    const ramais = (await api.opcoes()).campos.find((x) => x.id === campo.ramais)!;
    await api.salvarCampo(ramais.painelId, ramais.id, { ...ramais, modoNoPortal: 'oculto' });
    await noPortal(CARLOS);
    expect(JSON.stringify((await minha())[0]!.fases)).not.toMatch(/Lista de ramais|Ramais no telefone/);
    await equipe('admin');
    await api.salvarCampo(ramais.painelId, ramais.id, ramais);
    const agora = await api.chamado(cod.imp);
    expect(agora.partes).toEqual(antes.partes);
    expect(agora.campos[campo.ura]).toBe('1 Agendamento · 2 Financeiro');
    // a escolha fica guardada, ao mudar e ao criar: "O cliente vê" mostra o valor, sem ele responder
    expect(await api.salvarCampo(ura.painelId, ura.id, { ...ura, modoNoPortal: 've' })).toMatchObject({ modoNoPortal: 've', noPortal: false });
    const novo = await api.salvarCampo(ura.painelId, null, { nome: 'Só da equipe', tipo: 'texto', parte: 'Curadoria', modoNoPortal: 'oculto' });
    expect(novo).toMatchObject({ modoNoPortal: 'oculto', noPortal: false });
    await noPortal(CARLOS);
    const depois = (await minha())[0]!;
    expect(depois.campos.find((x) => x.id === campo.ura)).toMatchObject({ modo: 've', valor: '1 Agendamento · 2 Financeiro' });
    expect(JSON.stringify(depois.fases)).not.toContain('Só da equipe');
    await equipe('admin');
    await api.excluirCampo(novo.id);
    await api.salvarCampo(ura.painelId, ura.id, ura);
    await noPortal(CARLOS);
    expect((await minha())[0]!.campos.find((x) => x.id === campo.ura)).toMatchObject({ modo: 'preenche' });
  }, DEMORA);

  it('o arquivo do cliente só vira anexo do campo quando a equipe aprova', async () => {
    await noPortal(CARLOS);
    const CSV = `data:text/csv;base64,${btoa('201;Recepção')}`;
    const r = await portal.preencher(cod.imp, {}, [{ campoId: campo.ramais, fileName: 'ramais.csv', conteudo: CSV }]);
    expect(r.campos.find((x) => x.id === campo.ramais)!.resposta!.arquivos.map((a) => a.nome)).toEqual(['ramais.csv']);
    // a lista não recebe arquivo
    expect((await erroDe(portal.preencher(cod.imp, {}, [{ campoId: campo.operadora, fileName: 'x.csv', conteudo: CSV }]))).message).toMatch(/não recebe arquivo/);
    await equipe('admin');
    let f = await api.chamado(cod.imp);
    expect(f.anexosDosCampos.some((a) => a.nome === 'ramais.csv')).toBe(false);
    const resp = f.respostasDoPortal!.find((x) => x.campoId === campo.ramais)!;
    expect(resp).toMatchObject({ valor: null, mandouValor: false, arquivos: [{ nome: 'ramais.csv' }] });
    f = await api.aprovarResposta(cod.imp, resp.id);
    expect(f.anexosDosCampos.find((a) => a.nome === 'ramais.csv')).toMatchObject({ campoId: campo.ramais, opcaoId: null });
    // a resposta só com arquivo não mexe no valor do campo
    expect(f.campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    await noPortal(CARLOS);
    expect((await minha())[0]!.campos.find((x) => x.id === campo.ramais)).toMatchObject({ resposta: null, arquivos: [{ nome: 'ramais.csv' }] });
  }, DEMORA);

  it('o cliente não grava o que não é do portal, nem inventa opção', async () => {
    await noPortal(CARLOS);
    const tentar = (campos: Record<string, unknown>) => portal.preencher(cod.imp, campos);
    const interno = await erroDe(tentar({ [campo.interno]: 'quero escrever aqui', [campo.ramais]: 'trocado' }));
    expect(interno.status).toBe(400);
    // o campo que ninguém escolheu mostrar: a recusa não diz o nome dele (2.6.4)
    expect(interno.message).toBe('Um dos campos não é preenchido pelo portal.');
    expect(await status(tentar({ [campo.doChat]: 'do outro produto' }))).toBe(400);
    expect((await erroDe(tentar({ 'nao-existe': 'x' }))).message).toBe('Um dos campos não é preenchido pelo portal.');
    expect((await erroDe(tentar({ [campo.operadora]: 'Oi' }))).message).toBe('Escolha uma das opções de Operadora atual (teste).');
    expect(await status(tentar({ [campo.operadora]: 'TIM' }))).toBe(400);
    // nada do pedido recusado ficou gravado, e a lista de opções continua a mesma
    await equipe('admin');
    const f = await api.chamado(cod.imp);
    expect(f.campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    expect(f.campos[campo.interno]).toBeUndefined();
    expect((await api.opcoes()).campos.find((x) => x.id === campo.operadora)!.opcoes.map((o) => o.nome)).toEqual(['Vivo', 'Claro']);
    expect((await tentar({})).codigo).toBe(cod.imp);
  }, DEMORA);

  it('a implantação não tem conversa pelo portal: é o grupo do WhatsApp (2.6.4)', async () => {
    await noPortal(CARLOS);
    const doCliente = await erroDe(portal.comentar(cod.imp, 'A lista dos ramais está completa?'));
    expect(doCliente.status).toBe(400);
    expect(doCliente.message).toMatch(/grupo do WhatsApp/);
    const [card] = await minha();
    expect(card).not.toHaveProperty('comentarios');
    expect(card).not.toHaveProperty('podeComentar');
    // o card da implantação não aparece nos Meus chamados
    expect((await portal.chamados()).items.map((c) => c.codigo)).not.toContain(cod.imp);
    await equipe('admin');
    const daEquipe = await erroDe(api.responderNoPortal(cod.imp, 'Está sim. Falta só a URA.'));
    expect(daEquipe.status).toBe(400);
    expect(daEquipe.message).toMatch(/grupo do WhatsApp/);
    expect((await api.chamado(cod.imp)).portal).toBeNull();
  }, DEMORA);

  it('a etapa anda; encerrada, o formulário fecha', async () => {
    const eu = await equipe('admin');
    const op = await api.opcoes();
    await api.mover(cod.imp, { etapaId: etapa(op, 'IMP', 'Configuração').id, responsavelId: eu.id });
    await noPortal(CARLOS);
    const andando = (await minha())[0]!;
    expect(andando.fases.map((x) => x.momento)).toEqual(['feita', 'atual', 'adiante', 'adiante', 'adiante']);
    // cada fase abre com as datas (2.6.2): a Curadoria terminou quando a Configuração começou; o que vem não tem data
    const [cur, conf, testes] = andando.fases;
    expect(cur).toMatchObject({ inicio: expect.any(String), fim: expect.any(String) });
    expect(conf).toMatchObject({ inicio: cur!.fim, fim: null });
    expect(testes).toMatchObject({ inicio: null, fim: null });
    expect(testes!.itens.length).toBeGreaterThan(0);
    // parado no Stand By: é onde ele está, e o caminho inteiro ainda vem
    await api.mover(cod.imp, { etapaId: etapa(op, 'IMP', 'Stand By').id });
    expect((await minha())[0]!.fases.map((x) => [x.nome, x.momento]).slice(0, 2)).toEqual([['Stand By', 'atual'], ['Curadoria', 'adiante']]);
    // a implantação que já acabou (a Ótica Visão Clara, dos exemplos): alguém de lá entra e vê tudo fechado
    const otica = await clientePeloNome('Ótica Visão Clara');
    const acessos = await admin.acessosDoCliente(otica.id);
    expect(acessos.naBase).toBe(true);
    // o login de exemplo da Ótica (2.6.2), com a senha da prévia, já entra
    await portal.sair();
    await portal.entrar('fernanda@oticavisaoclara.com.br', 'demo');
    expect((await minha())[0]).toMatchObject({ encerrada: true });
    // (a senha é sorteada, como a que a tela do suporte sugere)
    const senha = senhaSugerida();
    await admin.darAcesso(otica.id, { nome: 'Fernanda Dias', login: 'fernanda.otica', senha });
    await portal.sair();
    await portal.entrar('fernanda.otica', senha);
    const [card] = await minha();
    expect(card).toMatchObject({ encerrada: true, podePreencher: false, etapa: 'Implantado - Concluído' });
    expect(card!.fases.at(-1)).toMatchObject({ nome: 'Implantado - Concluído', momento: 'atual', fim: null });
    expect(card!.fases.slice(0, -1).every((x) => x.momento === 'feita')).toBe(true);
    // a concluída abre as fases de antes (2.6.2): as datas e o que foi feito em cada uma, sem os valores
    const curadoria = card!.fases.find((x) => x.nome === 'Curadoria')!;
    expect(curadoria).toMatchObject({ inicio: expect.any(String), fim: expect.any(String) });
    expect(curadoria.itens.map((i) => i.nome)).toContain('Lista de ramais');
    const configuracao = card!.fases.find((x) => x.nome === 'Configuração')!;
    expect(configuracao.itens.length).toBeGreaterThan(0);
    expect(configuracao.itens.every((i) => i.feitos === i.total)).toBe(true);
    // sem o valor: o nome, a conta, a data (2.6.3) e o campo (para o que o cliente vê)
    expect(Object.keys(curadoria.itens[0]!).sort()).toEqual(['campoId', 'em', 'feitos', 'nome', 'produto', 'total']);
    const algum = card!.campos[0]!;
    const r = await erroDe(portal.preencher(card!.codigo, { [algum.id]: 'depois de pronto' }));
    expect(r.status).toBe(400);
    expect(r.message).toMatch(/já foi concluída/);
    expect((await erroDe(portal.comentar(card!.codigo, 'Ainda aí?'))).message).toMatch(/grupo do WhatsApp/);
    expect((await portal.resumo()).implantacao).toMatchObject({ encerrada: true });
  }, DEMORA);

  it('desligada nos ajustes, some do portal', async () => {
    await mudarAjustes({ implantacao: false });
    await noPortal(CARLOS);
    expect(await status(portal.implantacao())).toBe(403);
    expect(await status(portal.preencher(cod.imp, { [campo.ramais]: 'x' }))).toBe(403);
    expect((await portal.resumo()).implantacao).toBeNull();
    await ligarTudo();
  }, DEMORA);
});

describe('a Minha empresa na prévia', () => {
  it('o cadastro do próprio cliente, só para ler: produtos, módulos, números, aparelhos e contatos ativos', async () => {
    await equipe('admin');
    const aurora = await clientePeloNome('Clínica Aurora');
    const cadastro = await api.cadastroDoCliente(aurora.id);
    const contatos = await demoApi.clients.contatos(aurora.id);
    await noPortal(MARIA);
    const e = await portal.empresa();
    expect(e).toMatchObject({ nome: 'Clínica Aurora', razaoSocial: 'Clínica Aurora Serviços Médicos LTDA', cnpj: '11222333000181' });
    expect(e.produtos.map((p) => p.nome).sort()).toEqual(cadastro.produtos.map((p) => p.nome).sort());
    expect(e.produtos.find((p) => p.nome === 'LinePBX')).toMatchObject({ modulos: ['FOP2'] });
    expect(e.produtos.find((p) => p.nome === 'LinePBX')!.desde).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // os mesmos números que a equipe vê no cadastro (só os dígitos; a tela é que formata)
    expect(e.numeros.map(didFormatado)).toEqual(cadastro.dids.map((d) => d.numero));
    expect(e.numeros.every((n) => /^\d+$/.test(n))).toBe(true);
    expect(e.numeros.length).toBeGreaterThan(0);
    expect(e.aparelhos.reduce((n, a) => n + a.quantidade, 0)).toBe(cadastro.aparelhos.length);
    expect(e.aparelhos.map((a) => a.modelo)).toEqual([...e.aparelhos.map((a) => a.modelo)].sort((a, b) => a.localeCompare(b, 'pt-BR')));
    // só os contatos ativos, pelo nome
    const ativos = contatos.filter((c) => c.ativo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    expect(contatos.some((c) => !c.ativo)).toBe(true);
    expect(e.contatos).toEqual(ativos.map((c) => ({ nome: c.nome, cargo: c.cargo, email: c.email, whatsapp: c.whatsapp })));
    expect((await portal.resumo()).empresa).toEqual({ produtos: e.produtos.length, numeros: e.numeros.length });
    // cada cliente, o cadastro dele
    await noPortal(CARLOS);
    const doVale = await portal.empresa();
    expect(doVale.nome).toBe('Hospital Vale Verde');
    expect(doVale.numeros.some((n) => e.numeros.includes(n))).toBe(false);
  }, DEMORA);
});

describe('os Equipamentos na prévia (2.6)', () => {
  it('os aparelhos da empresa por modelo, com a foto, o "desde" e os recibos dela — e nada do que é só da equipe', async () => {
    await equipe('admin');
    const vale = await clientePeloNome('Hospital Vale Verde');
    const cadastro = await api.cadastroDoCliente(vale.id);
    await noPortal(CARLOS);
    const e = await portal.equipamentos();
    expect(e.total).toBe(cadastro.aparelhos.length);
    expect(e.total).toBeGreaterThan(20);
    expect(e.desativados).toBe(1);
    expect(e.modelos.map((m) => [m.nome, m.quantidade])).toEqual([
      ['Grandstream GXP1610', 20], ['Headset Genérico', 4], ['Base Grandstream DP752', 1], ['Grandstream DP722', 1],
    ]);
    const [gxp, hs, base, dect] = e.modelos;
    expect(gxp!.foto).toMatch(/^data:image\//);
    expect(dect!.foto).toBeNull();
    expect(gxp!.categoria).toBeTruthy();
    expect(gxp!.unidades).toEqual(['Ambulatório Centro', 'Matriz', 'Unidade Simões Filho']);
    expect(gxp!.aparelhos.every((a) => a.identificacao?.tipo === 'mac' && /^00:0B:82(:[0-9A-F]{2}){3}$/.test(a.identificacao.texto))).toBe(true);
    expect(gxp!.modalidades).toEqual([{ modalidade: 'locacao', n: 20 }]);
    expect(gxp!.desativados).toBe(1);
    expect(hs!.aparelhos.every((a) => a.identificacao === null)).toBe(true);
    expect(base!.aparelhos[0]!.identificacao).toEqual({ tipo: 'serie', texto: 'DP752SN0007' });
    // o "desde": a entrega dos GXP foi há 30 dias
    expect(gxp!.aparelhos.every((a) => Math.round((Date.now() - Date.parse(a.desde!)) / 86_400_000) === 30)).toBe(true);
    // os recibos: o do DP722 que foi para a Unidade Simões Filho (o da Distribuidora não é dele)
    expect(e.recibos).toEqual([expect.objectContaining({ nome: 'recibo-dp722-simoes-filho.jpg', imagem: true, unidade: 'Unidade Simões Filho', aparelhos: 1, modalidade: 'comodato' })]);
    expect(e.recibos[0]!.arquivo).toMatch(/^data:image\//);
    const texto = JSON.stringify({ ...e, modelos: e.modelos.map((m) => ({ ...m, foto: null })), recibos: e.recibos.map((r) => ({ ...r, arquivo: null })) });
    for (const nunca of ['10.0.', 'gxp#hvv2026', 'Sem uso desde', 'valueCents', '45000', '"ip"']) expect(texto).not.toContain(nunca);
    expect((await portal.resumo()).equipamentos).toEqual({ total: e.total });
    // cada empresa, os dela: a Clínica Aurora tem os dois headsets do comodato
    await noPortal(MARIA);
    const aurora = await portal.equipamentos();
    expect(aurora).toMatchObject({ total: 2, modalidades: [{ modalidade: 'comodato', n: 2 }], recibos: [] });
    expect(aurora.modelos.map((m) => m.nome)).toEqual(['Headset Genérico']);
  }, DEMORA);

  it('a equipe (o login do Gestor) não passa por cliente; desligada nos ajustes, nada responde', async () => {
    await noPortal('admin@gestor.local');
    expect(await status(portal.equipamentos())).toBe(403);
    expect((await portal.resumo()).equipamentos).toBeNull();
    await mudarAjustes({ equipamentos: false });
    await noPortal(CARLOS);
    expect((await portal.eu()).mostra.equipamentos).toBe(false);
    expect(await status(portal.equipamentos())).toBe(403);
    expect((await portal.resumo()).equipamentos).toBeNull();
    // a Minha empresa continua com a conta dos aparelhos
    expect((await portal.empresa()).aparelhos.length).toBeGreaterThan(0);
    await mudarAjustes({ equipamentos: true });
    await noPortal(CARLOS);
    expect((await portal.equipamentos()).total).toBeGreaterThan(0);
  }, DEMORA);
});

describe('os avisos do portal na prévia', () => {
  const aviso = (o: Record<string, unknown> = {}) => ({ titulo: 'Manutenção no sábado (teste)', texto: 'Das 22h às 23h, a central pode oscilar.', tom: 'manutencao' as const, publico: 'todos' as const, ...o });
  const DOS_TESTES = /\(teste\)$/;
  const vistos = async () => (await portal.avisos()).items.map((a) => a.titulo).filter((t) => DOS_TESTES.test(t)).sort();

  /** O número e o modelo do exemplo (2.6.6): o que a tela manda quando o WhatsApp está marcado. */
  const peloWhatsApp = async () => {
    const { numeros } = await admin.whatsappDoAviso();
    const m = numeros[0]!.modelos.find((x) => x.nome === 'Aviso do portal')!;
    return { mandarWhatsapp: true, whatsapp: { numero: numeros[0]!.numero, modeloId: m.id, variaveis: { NOME: '{nome}', TITULO: '{titulo}', LINK: '{link}' } } };
  };

  it('os exemplos: a manutenção no ar para quem tem LinePBX, o treinamento dos supervisores, o fim de ano com a notícia ligada, e um que já foi encerrado', async () => {
    await equipe('leitor');
    const { items, canais } = await admin.avisos();
    expect(items.map((a) => [a.titulo, a.situacao, a.tom, a.artigo?.titulo ?? null])).toEqual([
      ['Manutenção programada no sábado, das 22h às 23h', 'no_ar', 'manutencao', null],
      ['Treinamento dos supervisores: os relatórios', 'no_ar', 'info', null],
      ['Como atendemos no fim de ano', 'no_ar', 'info', 'Atendimento no fim de ano'],
      ['Operadora com instabilidade nas ligações para celular', 'encerrado', 'atencao', null],
    ]);
    // por onde saiu, e o link de cada um
    expect(items[0]!.whatsapp).toEqual({ numero: '557130348350', modelo: 'Aviso do portal' });
    expect(items[0]!.link).toMatch(/^https:\/\/gestao\.inglinesystems\.com\.br\/portal\/aviso\/[a-z2-9]{12}$/);
    expect(new Set(items.map((a) => a.link)).size).toBe(4);
    expect(items[0]).toMatchObject({ publico: 'produtos', produtos: [{ nome: 'LinePBX' }], mandarEmail: true, mandarWhatsapp: true, criadoPor: 'Marina Costa' });
    expect(items[0]!.envio!.email!.enviados).toBe(items[0]!.envio!.email!.total);
    expect(items[0]!.envio!.whatsapp!.total).toBeGreaterThan(0);
    // na prévia os dois canais já vêm prontos (nada sai de verdade)
    expect(canais).toEqual({ email: null, whatsapp: null });
    await noPortal(MARIA);
    expect((await portal.avisos()).items.map((a) => [a.titulo, a.artigo?.caminho ?? null])).toEqual([
      ['Manutenção programada no sábado, das 22h às 23h', null], ['Treinamento dos supervisores: os relatórios', null], ['Como atendemos no fim de ano', items[2]!.artigo!.caminho],
    ]);
  }, DEMORA);

  it('quem escreve no portal publica; cada cliente vê os que valem para ele', async () => {
    await equipe('leitor');
    expect(await status(admin.criarAviso(aviso()))).toBe(403);
    await equipe('operador');
    const op = await api.opcoes();
    const aurora = await clientePeloNome('Clínica Aurora');
    const chat = produtoPeloNome(op, 'LineChat');
    expect(await status(admin.criarAviso(aviso({ titulo: 'a' })))).toBe(400);
    expect((await erroDe(admin.criarAviso(aviso({ publico: 'produtos', produtos: ['nao-existe'] })))).message).toMatch(/Um dos produtos escolhidos não existe/);
    expect((await erroDe(admin.criarAviso(aviso({ publico: 'clientes', clientes: ['nao-existe'] })))).message).toMatch(/Um dos clientes escolhidos não existe/);
    expect(await status(admin.criarAviso(aviso({ publico: 'produtos', produtos: [] })))).toBe(400);
    const todos = await admin.criarAviso(aviso());
    expect(todos).toMatchObject({ titulo: 'Manutenção no sábado (teste)', tom: 'manutencao', publico: 'todos', situacao: 'no_ar', envio: null, criadoPor: 'Marina Costa', fim: null, mandarEmail: false, mandarWhatsapp: false });
    await admin.criarAviso(aviso({ titulo: 'LineChat instável (teste)', tom: 'atencao', publico: 'produtos', produtos: [chat.id] }));
    await admin.criarAviso(aviso({ titulo: 'Sua visita técnica é amanhã (teste)', tom: 'info', publico: 'clientes', clientes: [aurora.id] }));
    await admin.criarAviso(aviso({ titulo: 'Já passou (teste)', fim: new Date(Date.now() - 60_000).toISOString() }));
    await noPortal(MARIA);
    expect(await vistos()).toEqual(['Manutenção no sábado (teste)', 'Sua visita técnica é amanhã (teste)']);
    // a Distribuidora Norte tem o LineChat (o acesso da Joana estava bloqueado: a equipe desbloqueia)
    await equipe('admin');
    const joana = (await admin.acessos({ q: 'Joana' })).find((a) => a.login === JOANA)!;
    await admin.bloquear(joana.id, false);
    await noPortal(JOANA);
    expect(await vistos()).toEqual(['LineChat instável (teste)', 'Manutenção no sábado (teste)']);
    const visto = (await portal.avisos()).items[0]!;
    expect(Object.keys(visto).sort()).toEqual(['artigo', 'caminho', 'desde', 'fim', 'id', 'soSupervisores', 'texto', 'titulo', 'tom']);
    // a equipe, olhando o portal, vê todos os que estão no ar
    await noPortal('operador@gestor.local');
    expect(await vistos()).toHaveLength(3);
    // a lista da equipe: os no ar primeiro (do mais novo para o mais antigo), com para quem é
    const lista = (await admin.avisos()).items.filter((a) => DOS_TESTES.test(a.titulo));
    expect(lista.map((a) => [a.titulo, a.situacao])).toEqual([
      ['Sua visita técnica é amanhã (teste)', 'no_ar'], ['LineChat instável (teste)', 'no_ar'], ['Manutenção no sábado (teste)', 'no_ar'], ['Já passou (teste)', 'encerrado'],
    ]);
    expect(lista[0]!.clientes).toEqual([{ id: aurora.id, nome: 'Clínica Aurora' }]);
    expect(lista[1]!.produtos).toEqual([{ id: chat.id, nome: 'LineChat' }]);
    const todosDaLista = (await admin.avisos()).items.map((a) => a.situacao);
    expect(todosDaLista.lastIndexOf('no_ar')).toBeLessThan(todosDaLista.indexOf('encerrado'));
  }, DEMORA);

  it('corrigir, encerrar e mandar para a lixeira (nada se apaga de verdade)', async () => {
    await equipe('operador');
    const aurora = await clientePeloNome('Clínica Aurora');
    const lista = (await admin.avisos()).items;
    const visita = lista.find((a) => a.titulo === 'Sua visita técnica é amanhã (teste)')!;
    const instavel = lista.find((a) => a.titulo === 'LineChat instável (teste)')!;
    await equipe('leitor');
    expect(await status(admin.atualizarAviso(visita.id, aviso()))).toBe(403);
    expect(await status(admin.encerrarAviso(visita.id))).toBe(403);
    expect(await status(admin.removerAviso(visita.id))).toBe(403);
    await equipe('operador');
    const corrigido = await admin.atualizarAviso(visita.id, aviso({ titulo: 'Sua visita técnica é na quinta (teste)', tom: 'info', publico: 'clientes', clientes: [aurora.id] }));
    expect(corrigido).toMatchObject({ id: visita.id, titulo: 'Sua visita técnica é na quinta (teste)', situacao: 'no_ar' });
    await noPortal(MARIA);
    expect(await vistos()).toContain('Sua visita técnica é na quinta (teste)');
    expect(await admin.encerrarAviso(instavel.id)).toMatchObject({ situacao: 'encerrado' });
    await noPortal(JOANA);
    expect(await vistos()).toEqual(['Manutenção no sábado (teste)']);
    expect(await admin.removerAviso(visita.id)).toEqual({ ok: true });
    await noPortal(MARIA);
    expect(await vistos()).toEqual(['Manutenção no sábado (teste)']);
    expect((await admin.avisos()).items.map((a) => a.titulo)).not.toContain('Sua visita técnica é na quinta (teste)');
    expect(await status(admin.atualizarAviso('nao-existe', aviso()))).toBe(404);
    expect(await status(admin.atualizarAviso(visita.id, aviso()))).toBe(404);
    await equipe('admin');
    expect(await resumosDaAuditoria()).toEqual(expect.arrayContaining([
      'Publicou o aviso "Manutenção no sábado (teste)" no portal (todos os clientes)',
      'Publicou o aviso "LineChat instável (teste)" no portal (quem tem LineChat)',
      'Publicou o aviso "Sua visita técnica é amanhã (teste)" no portal (Clínica Aurora)',
      'Corrigiu o aviso "Sua visita técnica é na quinta (teste)" do portal', 'Encerrou o aviso "LineChat instável (teste)" do portal',
      'Mandou o aviso "Sua visita técnica é na quinta (teste)" do portal para a lixeira',
    ]));
    // a Joana volta a ficar bloqueada, como nos exemplos
    const joana = (await admin.acessos({ q: 'Joana' })).find((a) => a.login === JOANA)!;
    await admin.bloquear(joana.id, true);
  }, DEMORA);

  it('antes de publicar, a conta de a quem vai: as pessoas dos clientes da base com acesso ao portal, sem repetir', async () => {
    await equipe('operador');
    const aurora = await clientePeloNome('Clínica Aurora');
    // a Farmácia Central está arquivada (o Pedro, de lá, tem um acesso que não entra mais)
    const arquivada = { id: (await admin.acessos({ q: 'Pedro' })).find((a) => a.situacao === 'fora_da_base')!.clienteId };
    const acessos = (await admin.acessosDoCliente(aurora.id)).acessos.filter((a) => a.situacao === 'ativo');
    const quantos = (l: Array<string | null>) => new Set(l.filter(Boolean)).size;
    expect(await admin.destinatariosDoAviso({ publico: 'clientes', clientes: [aurora.id] })).toEqual({
      clientes: 1, emails: quantos(acessos.map((a) => a.email)), whatsapps: quantos(acessos.map((a) => a.whatsapp)), semAcesso: [], jaViram: 0, naoViram: null,
      pessoas: acessos.map((a) => ({ nome: a.nome, login: a.login, cliente: 'Clínica Aurora', email: !!a.email, whatsapp: !!a.whatsapp })),
    });
    // o arquivado não recebe
    expect(await admin.destinatariosDoAviso({ publico: 'clientes', clientes: [arquivada.id] })).toEqual({ clientes: 0, emails: 0, whatsapps: 0, pessoas: [], semAcesso: [], jaViram: 0, naoViram: null });
    // todos: os da base (o interno e o arquivado não entram); o cliente que não tem ninguém com acesso ao portal aparece pelo nome (a Joana, da
    // Distribuidora Norte, está bloqueada), e o contato que não tem acesso não recebe (o Dr. Fábio)
    const todos = await admin.destinatariosDoAviso({ publico: 'todos' });
    expect(todos.clientes).toBeGreaterThan(1);
    expect(todos.clientes).toBeLessThanOrEqual((await demoApi.clients.options()).length);
    expect(todos.semAcesso).toContain('Distribuidora Norte');
    expect(todos.semAcesso).not.toContain('Clínica Aurora');
    const nomes = todos.pessoas.map((x) => x.nome);
    expect(nomes).toEqual(expect.arrayContaining(['Carlos Lima', 'Maria Souza', 'Patrícia Gomes']));
    expect(nomes.filter((x) => /Fábio|Joana|Pedro/.test(x))).toEqual([]);
    // sem ninguém para receber, não publica
    const semNinguem = await erroDe(admin.criarAviso(aviso({ titulo: 'Não sai (teste)', publico: 'clientes', clientes: [(await clientePeloNome('Distribuidora Norte')).id], mandarEmail: true })));
    expect([semNinguem.status, semNinguem.message]).toEqual([400, 'Ninguém deste público tem acesso ao portal ainda: não há para quem mandar.']);
    // ver a conta é de todo mundo da equipe
    await equipe('leitor');
    expect((await admin.destinatariosDoAviso({ publico: 'todos' })).clientes).toBe(todos.clientes);
  }, DEMORA);

  it('sem o canal pronto, o aviso não é publicado pela metade', async () => {
    await equipe('admin');
    const email = await admin.email();
    await admin.salvarEmail({ ...email, ativo: false });
    await equipe('operador');
    const semEmail = await erroDe(admin.criarAviso(aviso({ titulo: 'Não sai (teste)', mandarEmail: true })));
    expect(semEmail.status).toBe(400);
    expect(semEmail.message).toMatch(/e-mail de envio está desligado/);
    expect((await admin.avisos()).items.some((a) => a.titulo === 'Não sai (teste)')).toBe(false);
    expect((await admin.avisos()).canais.email).toMatch(/desligado/);
    await equipe('admin');
    await admin.salvarEmail({ ...email, ativo: true });
    // o WhatsApp dos chamados desligado: o aviso não vai pelo WhatsApp
    const whats = await api.ajustesAvisos();
    await api.salvarAvisos({ ...whats, ativo: false });
    const semWhats = await erroDe(admin.criarAviso(aviso({ titulo: 'Não sai (teste)', mandarWhatsapp: true })));
    expect(semWhats.status).toBe(400);
    expect(semWhats.message).toMatch(/O WhatsApp está desligado/);
    expect(await admin.whatsappDoAviso()).toMatchObject({ falta: semWhats.message, numeros: [] });
    // ligado, sem o modelo dos chamados: o aviso escolhe o dele, e continua pronto
    await api.salvarAvisos({ ...whats, ativo: true, template: null });
    expect((await admin.avisos()).canais.whatsapp).toBeNull();
    const semEscolha = await erroDe(admin.criarAviso(aviso({ titulo: 'Não sai (teste)', mandarWhatsapp: true })));
    expect(semEscolha.message).toBe('Escolha o número e o modelo da mensagem do WhatsApp.');
    await api.salvarAvisos({ ...whats, ativo: true });
    expect((await admin.avisos()).canais).toEqual({ email: null, whatsapp: null });
    expect((await admin.avisos()).items.some((a) => a.titulo === 'Não sai (teste)')).toBe(false);
  }, DEMORA);

  it('publicar com e-mail e WhatsApp guarda como foi o envio; corrigir não manda de novo', async () => {
    await equipe('operador');
    const aurora = await clientePeloNome('Clínica Aurora');
    const conta = await admin.destinatariosDoAviso({ publico: 'clientes', clientes: [aurora.id] });
    const r = await admin.criarAviso(aviso({ titulo: 'Operadora X instável (teste)', texto: 'As ligações de fora podem falhar.\nJá estamos em contato.', tom: 'atencao', publico: 'clientes', clientes: [aurora.id], mandarEmail: true, ...(await peloWhatsApp()) }));
    expect(r).toMatchObject({ mandarEmail: true, mandarWhatsapp: true, whatsapp: { numero: '557130348350', modelo: 'Aviso do portal' } });
    const guardado = (await admin.avisos()).items.find((a) => a.id === r.id)!;
    expect(guardado.envio!.email).toEqual({ total: conta.emails, enviados: conta.emails, falhas: [] });
    expect(guardado.envio!.whatsapp).toEqual({ total: conta.whatsapps, enviados: conta.whatsapps, falhas: [] });
    expect(guardado.envio!.terminouEm).toBeTruthy();
    // corrigir o aviso não manda de novo (o resultado do envio é o de quando foi publicado)
    const depois = await admin.atualizarAviso(r.id, aviso({ titulo: 'Operadora X normalizada (teste)', tom: 'resolvido', publico: 'todos', mandarEmail: false, mandarWhatsapp: false }));
    expect(depois).toMatchObject({ titulo: 'Operadora X normalizada (teste)', tom: 'resolvido', publico: 'todos', mandarEmail: true, mandarWhatsapp: true });
    expect(depois.envio).toEqual(guardado.envio);
    // só o WhatsApp manda só o WhatsApp
    const so = await admin.criarAviso(aviso({ titulo: 'Só pelo WhatsApp (teste)', publico: 'clientes', clientes: [aurora.id], ...(await peloWhatsApp()) }));
    expect((await admin.avisos()).items.find((a) => a.id === so.id)!.envio).toMatchObject({ email: null, whatsapp: { total: conta.whatsapps, enviados: conta.whatsapps } });
    await equipe('admin');
    expect(await resumosDaAuditoria()).toEqual(expect.arrayContaining([
      'Publicou o aviso "Operadora X instável (teste)" no portal (Clínica Aurora), com envio por e-mail e pelo WhatsApp',
      'Publicou o aviso "Só pelo WhatsApp (teste)" no portal (Clínica Aurora), com envio pelo WhatsApp',
    ]));
  }, DEMORA);

  // 2.6.6: o número e o modelo do LineChat, o teste e a página do aviso no portal (como `portal-avisos-link.test.ts` do servidor)
  const codigoDe = (link: string) => link.split('/').pop()!;

  it('o número oficial e os modelos dele, para escolher; o que está em análise é dito; a última escolha volta', async () => {
    await equipe('leitor');
    expect(await status(admin.whatsappDoAviso())).toBe(403);
    await equipe('operador');
    const o = await admin.whatsappDoAviso();
    expect(o.falta).toBeNull();
    expect(o.numeros.map((n) => n.numero)).toEqual(['557130348350']);
    expect(o.numeros[0]!.modelos.map((m) => m.nome)).toEqual(expect.arrayContaining(['Aviso com botão', 'Aviso do portal']));
    expect(o.numeros[0]!.naoAprovados).toEqual([{ nome: 'Aviso de fim de ano', situacao: 'em análise no WhatsApp' }]);
    expect(o.escolha).toEqual((await peloWhatsApp()).whatsapp);
  }, DEMORA);

  it('o que o servidor recusa, a prévia recusa: o número de fora, o modelo que não está aprovado e a variável sem nada', async () => {
    await equipe('operador');
    const { whatsapp } = await peloWhatsApp();
    const erro = async (w: Record<string, unknown>) => (await erroDe(admin.criarAviso(aviso({ titulo: 'Não sai (teste)', mandarWhatsapp: true, whatsapp: { ...whatsapp, ...w } })))).message;
    expect(await erro({ numero: '(71) 99999-0000' })).toBe('O número (71) 99999-0000 não está entre os oficiais ligados no LineChat.');
    expect(await erro({ modeloId: 'nao-existe' })).toBe('O modelo escolhido não está entre os aprovados do número (71) 3034-8350.');
    expect(await erro({ variaveis: {} })).toBe('Diga o que vai em [NOME].');
    expect((await erroDe(admin.criarAviso(aviso({ titulo: 'Não sai (teste)', artigoId: 'nao-existe' })))).message).toBe('A novidade escolhida não está publicada no portal.');
  }, DEMORA);

  it('a página do aviso pede login, mostra o da empresa e leva à novidade ligada; na lixeira, saiu do ar', async () => {
    await equipe('operador');
    const aurora = await clientePeloNome('Clínica Aurora');
    const noticia = (await admin.tutoriais({ tipo: 'noticia', situacao: 'publicados' })).items.find((x) => x.titulo === 'LinePBX: a URA ficou mais rápida')!;
    const a = await admin.criarAviso(aviso({ titulo: 'Sua URA ficou mais rápida (teste)', texto: null, tom: 'info', artigoId: noticia.id }));
    expect(a.artigo).toEqual({ id: noticia.id, tipo: 'noticia', titulo: noticia.titulo, caminho: noticia.caminho, noAr: true, soSupervisores: false });
    const simples = await admin.criarAviso(aviso({ titulo: 'Só o aviso (teste)', publico: 'clientes', clientes: [aurora.id] }));
    await portal.sair();
    expect(await status(portal.aviso(codigoDe(simples.link)))).toBe(401);
    expect(await status(portal.todosOsAvisos())).toBe(401);
    await noPortal(MARIA);
    expect((await portal.aviso(codigoDe(a.link))).artigo).toEqual({ tipo: 'noticia', titulo: noticia.titulo, caminho: noticia.caminho });
    expect(await portal.aviso(codigoDe(simples.link))).toEqual({
      id: simples.id, titulo: 'Só o aviso (teste)', texto: 'Das 22h às 23h, a central pode oscilar.', tom: 'manutencao', desde: simples.desde, fim: null, artigo: null, soSupervisores: false,
      caminho: `/portal/aviso/${codigoDe(simples.link)}`, situacao: 'no_ar', teste: false,
    });
    // o de outra empresa não existe para o Carlos; a equipe vê todos
    await noPortal(CARLOS);
    const deOutra = await erroDe(portal.aviso(codigoDe(simples.link)));
    expect([deOutra.status, deOutra.message]).toEqual([404, 'Este aviso saiu do ar ou não é para o seu acesso.']);
    await noPortal('operador@gestor.local');
    expect((await portal.aviso(codigoDe(simples.link))).titulo).toBe('Só o aviso (teste)');
    await equipe('operador');
    await admin.encerrarAviso(simples.id);
    await noPortal(MARIA);
    expect((await portal.aviso(codigoDe(simples.link))).situacao).toBe('encerrado');
    // a lista, como um blog: do mais novo ao mais antigo, com os encerrados
    const lista = (await portal.todosOsAvisos()).items;
    expect(lista.slice(0, 2).map((x) => [x.titulo, x.situacao])).toEqual([['Só o aviso (teste)', 'encerrado'], ['Sua URA ficou mais rápida (teste)', 'no_ar']]);
    expect(lista.at(-1)).toMatchObject({ titulo: 'Operadora com instabilidade nas ligações para celular', situacao: 'encerrado' });
    await admin.removerAviso(simples.id);
    expect(await status(portal.aviso(codigoDe(simples.link)))).toBe(404);
    expect((await portal.todosOsAvisos()).items.map((x) => x.titulo)).not.toContain('Só o aviso (teste)');
  }, DEMORA);

  it('o teste vai para um número só: o link abre para a equipe, e ele não aparece no portal nem na lista', async () => {
    await equipe('operador');
    const { whatsapp } = await peloWhatsApp();
    const antes = (await admin.avisos()).items.length;
    expect(await status(admin.testarAviso({ ...aviso(), whatsapp, para: '123' }))).toBe(400);
    const r = await admin.testarAviso({ ...aviso({ titulo: 'Ainda escrevendo (teste)' }), whatsapp, para: '(71) 97777-6666' });
    expect(r).toMatchObject({ ok: true, mensagem: 'Prévia: nada foi enviado de verdade' });
    expect((await admin.avisos()).items).toHaveLength(antes);
    // o link do teste abre só para a equipe
    await noPortal('operador@gestor.local');
    expect(await portal.aviso(codigoDe(r.link))).toMatchObject({ titulo: 'Ainda escrevendo (teste)', teste: true, situacao: 'no_ar' });
    await noPortal(MARIA);
    expect(await status(portal.aviso(codigoDe(r.link)))).toBe(404);
    expect(await vistos()).not.toContain('Ainda escrevendo (teste)');
    expect((await portal.todosOsAvisos()).items.map((x) => x.titulo)).not.toContain('Ainda escrevendo (teste)');
    await equipe('admin');
    expect(await resumosDaAuditoria()).toContain('Mandou um teste do aviso "Ainda escrevendo (teste)" para (71) 97777-6666');
  }, DEMORA);
});


// 2.6.6 (decisão 0082): quem viu, quem falta e mandar só para quem falta, como `portal-quem-viu.test.ts` do servidor
describe('quem viu as notícias e os avisos, na prévia', () => {
  const DA_NOTICIA = 'O relatório chegou aos Meus chamados';
  const numeroDa = async (titulo: string) => (await admin.tutoriais({ tipo: 'noticia', situacao: 'publicados' })).items.find((x) => x.titulo === titulo)!;
  const doAviso = async (id: string) => (await admin.avisos()).items.find((a) => a.id === id)!;
  const codigoDe = (link: string) => link.split('/').pop()!;
  const peloWhatsApp = async () => ({ mandarWhatsapp: true, whatsapp: (await admin.whatsappDoAviso()).escolha! });
  const publicar = async (o: Record<string, unknown>) => { await equipe('operador'); return admin.criarAviso({ titulo: 'Troca de servidor (teste)', texto: 'Na madrugada de domingo.', tom: 'manutencao', publico: 'todos', ...o }); };

  it('os exemplos já trazem quem abriu e quem falta: por usuário, e só quem tem acesso ao portal', async () => {
    await equipe('leitor');
    const r = await admin.quemViuOArtigo((await numeroDa('Atendimento no fim de ano')).numero);
    expect(r.viram.map((v) => v.nome).sort()).toEqual(['Carlos Lima', 'Maria Souza', 'Patrícia Gomes']);
    // a Recepção não está nos Contatos: a mensagem não chega nela. O Dr. Fábio está, e não tem acesso: não entra. (A Fernanda, da Ótica,
    // só existe depois que os exemplos dos chamados abrem)
    const faltam = r.naoViram.filter((x) => x.nome !== 'Fernanda Dias');
    expect(faltam.map((x) => [x.nome, x.cliente, x.whatsapp])).toEqual([['Juliana Prates', 'Clínica Aurora', true], ['Recepção Aurora', 'Clínica Aurora', false], ['Renata Lopes', 'Hospital Vale Verde', true]]);
    expect(r.envio.naoViram.whatsapps).toBe(r.naoViram.filter((x) => x.whatsapp).length);
    expect(r.envio.todos.whatsapps).toBeGreaterThan(r.envio.naoViram.whatsapps);
    expect(r.semAcesso).toContain('Construtora Horizonte');
    // o aviso do fim de ano leva a ela, e está no ar
    expect((await doAviso(r.avisoId!)).titulo).toBe('Como atendemos no fim de ano');
    const manutencao = (await admin.avisos()).items.find((a) => a.titulo.startsWith('Manutenção programada'))!;
    expect(manutencao.viram.pessoas).toBeGreaterThan(0);
    expect(manutencao.viram.de).toBeGreaterThan(manutencao.viram.pessoas);
    expect(await status(admin.quemViuOArtigo(99999))).toBe(404);
    expect(await status(admin.quemViuOAviso('nao-existe'))).toBe(404);
  }, DEMORA);

  it('conta quem abre a página, quem fecha a faixa e, no aviso com notícia, quem abre a notícia; a equipe não conta', async () => {
    const a = await publicar({});
    expect(a.viram.pessoas).toBe(0);
    await noPortal('operador@gestor.local');
    await portal.aviso(codigoDe(a.link)); await portal.vistoNoAviso(codigoDe(a.link));
    expect((await admin.quemViuOAviso(a.id)).viram).toEqual([]);
    await noPortal(MARIA); await portal.aviso(codigoDe(a.link)); await portal.aviso(codigoDe(a.link));
    await noPortal(CARLOS); await portal.vistoNoAviso(codigoDe(a.link));
    const r = await admin.quemViuOAviso(a.id);
    expect(r.viram.map((v) => [v.nome, v.cliente, v.vezes]).sort()).toEqual([['Carlos Lima', 'Hospital Vale Verde', 1], ['Maria Souza', 'Clínica Aurora', 2]]);
    expect((await doAviso(a.id)).viram.pessoas).toBe(2);

    const n = await numeroDa(DA_NOTICIA);
    const comNoticia = await publicar({ titulo: 'Relatório novo (teste)', artigoId: n.id });
    const antes = (await admin.quemViuOAviso(comNoticia.id)).viram.map((v) => v.nome);
    expect(antes).not.toContain('Carlos Lima');
    await portal.vistoNoAviso(codigoDe(comNoticia.link));
    expect((await admin.quemViuOAviso(comNoticia.id)).viram.map((v) => v.nome)).toEqual(antes);
    await portal.noticia(String(n.numero));
    expect((await admin.quemViuOAviso(comNoticia.id)).viram.map((v) => v.nome)).toContain('Carlos Lima');
    // o de outra empresa não existe para ele
    const soAurora = await publicar({ titulo: 'Só da Aurora (teste)', publico: 'clientes', clientes: [(await clientePeloNome('Clínica Aurora')).id] });
    expect(await status(portal.vistoNoAviso(codigoDe(soAurora.link)))).toBe(404);
  }, DEMORA);

  it('mandar de novo vai só para quem ainda não viu, com os dois envios guardados; sem ninguém faltando, não manda', async () => {
    await equipe('operador');
    const aurora = await clientePeloNome('Clínica Aurora');
    const a = await publicar({ titulo: 'Mandar de novo (teste)', publico: 'clientes', clientes: [aurora.id], ...(await peloWhatsApp()) });
    const total = a.envio!.whatsapp!.total;
    await noPortal(MARIA); await portal.aviso(codigoDe(a.link));
    await equipe('operador');
    // na Aurora faltam a Juliana e a Recepção, que não tem WhatsApp nos Contatos
    const falta = (await admin.quemViuOAviso(a.id)).envio.naoViram.whatsapps;
    expect([falta, total]).toEqual([1, 2]);
    const r = await admin.mandarAviso(a.id, await peloWhatsApp());
    expect(r.envio).toMatchObject({ soQuemNaoViu: true, por: 'Marina Costa', whatsapp: { total: falta, enviados: falta } });
    expect(r.enviosAnteriores.map((x) => x.whatsapp!.total)).toEqual([total]);
    expect((await erroDe(admin.mandarAviso(a.id, {}))).details).toEqual([{ field: 'mandarWhatsapp', message: 'Marque por onde mandar: o WhatsApp, o e-mail ou os dois.' }]);
    await admin.encerrarAviso(a.id);
    expect((await erroDe(admin.mandarAviso(a.id, { soQuemNaoViu: false, ...(await peloWhatsApp()) }))).message).toBe('Este aviso já saiu do ar: publique outro para mandar.');
    await equipe('leitor');
    expect(await status(admin.mandarAviso(a.id, { mandarEmail: true }))).toBe(403);
    await equipe('admin');
    expect(await resumosDaAuditoria()).toContain(`Mandou de novo o aviso "Mandar de novo (teste)" pelo WhatsApp, só para quem ainda não viu (${falta} ${falta === 1 ? 'mensagem' : 'mensagens'})`);
  }, DEMORA);

  it('com uma notícia, o aviso pode ir só para quem ainda não a viu; no portal, aparece para todos', async () => {
    await equipe('operador');
    const n = await numeroDa(DA_NOTICIA);
    const conta = await admin.destinatariosDoAviso({ publico: 'todos', artigoId: n.id });
    expect(conta.naoViram!.whatsapps).toBeLessThan(conta.whatsapps);
    expect((await admin.destinatariosDoAviso({ publico: 'todos' })).naoViram).toBeNull();
    const a = await publicar({ titulo: 'Só quem falta (teste)', artigoId: n.id, soQuemNaoViu: true, ...(await peloWhatsApp()) });
    expect(a.envio).toMatchObject({ soQuemNaoViu: true, whatsapp: { total: conta.naoViram!.whatsapps } });
    await noPortal(MARIA);
    expect((await portal.avisos()).items.map((x) => x.titulo)).toContain('Só quem falta (teste)');
    // a prévia volta ao que era: os avisos do teste vão para a lixeira
    for (const x of (await admin.avisos()).items.filter((y) => /\(teste\)$/.test(y.titulo))) await admin.removerAviso(x.id);
  }, DEMORA);
});

// 2.6.6 (decisão 0084): o supervisor, como `portal-supervisor.test.ts` do servidor
describe('o supervisor no portal, na prévia', () => {
  const RECEPCAO = 'recepcao.aurora';
  const codigoDe = (link: string) => link.split('/').pop()!;
  const acesso = async (login: string) => (await admin.acessos()).find((a) => a.login === login)!;
  const corrigir = async (login: string, supervisor?: boolean) => { const a = await acesso(login); await admin.corrigirAcesso(a.id, { nome: a.nome, login: a.login, supervisor }); };
  const publicar = async (o: Partial<AvisoDoPortalGravarEntrada> = {}) => { await equipe('operador'); return admin.criarAviso({ titulo: 'Reunião dos supervisores (teste)', texto: 'Na terça, às 10h.', tom: 'info', publico: 'todos', soSupervisores: true, ...o }); };
  const pelo = async () => ({ mandarWhatsapp: true, whatsapp: (await admin.whatsappDoAviso()).escolha! });
  const naFaixa = async () => (await portal.avisos()).items.map((a) => a.titulo).filter((t) => /\(teste\)$/.test(t));
  const ultima = async () => { const eu = await demoApi.auth.me(); await equipe('admin'); const r = (await resumosDaAuditoria()).find((x) => /portal/.test(x) || /notícia/.test(x)); await demoApi.auth.login(eu.email, SENHA_DA_PREVIA); return r; };

  it('é marcado ao dar o acesso ou no Corrigir; quem não diz nada não muda nada', async () => {
    await equipe('operador');
    const norte = await clientePeloNome('Distribuidora Norte');
    await admin.darAcesso(norte.id, { nome: 'Carla Menezes', login: 'carla.teste', senha: 'mabeto38', supervisor: true });
    expect(await ultima()).toBe('Deu acesso ao portal a Carla Menezes (login carla.teste), de Distribuidora Norte, como supervisor');
    expect((await acesso('carla.teste')).supervisor).toBe(true);
    await corrigir('carla.teste');
    expect([(await acesso('carla.teste')).supervisor, await ultima()]).toEqual([true, 'Corrigiu o acesso de Carla Menezes ao portal']);
    await corrigir('carla.teste', false);
    expect([(await acesso('carla.teste')).supervisor, await ultima()]).toEqual([false, 'Corrigiu o acesso de Carla Menezes ao portal: não é mais supervisor']);
    await corrigir('carla.teste', true);
    expect(await ultima()).toBe('Corrigiu o acesso de Carla Menezes ao portal: agora é supervisor');
    await corrigir('carla.teste', false);
  }, DEMORA);

  it('o aviso só para supervisores vai só para eles, e para os outros não existe', async () => {
    await equipe('operador');
    const conta = await admin.destinatariosDoAviso({ publico: 'todos', soSupervisores: true });
    const supervisores = (await admin.acessos()).filter((a) => a.supervisor && a.situacao === 'ativo').map((a) => a.nome);
    expect(supervisores).toContain('Maria Souza');
    expect(conta.pessoas.map((x) => x.nome)).toEqual(supervisores);
    expect(conta.semAcesso).toContain('Distribuidora Norte');
    const a = await publicar(await pelo());
    expect(a).toMatchObject({ soSupervisores: true, viram: { pessoas: 0, de: supervisores.length }, envio: { whatsapp: { total: conta.whatsapps } } });
    expect(await ultima()).toBe('Publicou o aviso "Reunião dos supervisores (teste)" no portal (todos os clientes, só supervisores), com envio pelo WhatsApp');
    await noPortal(RECEPCAO);
    expect(await naFaixa()).toEqual([]);
    expect((await portal.todosOsAvisos()).items.some((x) => x.id === a.id)).toBe(false);
    expect((await erroDe(portal.aviso(codigoDe(a.link)))).message).toBe('Este aviso saiu do ar ou não é para o seu acesso.');
    await noPortal(MARIA);
    expect(await naFaixa()).toEqual(['Reunião dos supervisores (teste)']);
    expect(await portal.aviso(codigoDe(a.link))).toMatchObject({ soSupervisores: true });
    await noPortal('operador@gestor.local');
    expect(await naFaixa()).toEqual(['Reunião dos supervisores (teste)']);
    const r = await admin.quemViuOAviso(a.id);
    expect(r).toMatchObject({ soSupervisores: true, viram: [{ nome: 'Maria Souza' }] });
    expect(r.naoViram.map((x) => x.nome)).toEqual(supervisores.filter((x) => x !== 'Maria Souza'));
    // na Norte ninguém é supervisor: não publica
    const semNinguem = await erroDe(publicar({ publico: 'clientes', clientes: [(await clientePeloNome('Distribuidora Norte')).id], ...(await pelo()) }));
    expect(semNinguem.message).toBe('Nenhum cliente deste público tem um supervisor ainda: não há para quem mandar.');
    // corrigido para todo mundo, aparece para a Recepção
    await admin.atualizarAviso(a.id, { titulo: 'Reunião dos supervisores (teste)', texto: null, soSupervisores: false });
    await noPortal(RECEPCAO);
    expect(await naFaixa()).toEqual(['Reunião dos supervisores (teste)']);
    await admin.removerAviso(a.id);
  }, DEMORA);

  it('a notícia só para supervisores também não existe para os outros, e o aviso dela é só deles', async () => {
    await equipe('operador');
    const gravar = { tipo: 'noticia' as const, titulo: 'O painel dos supervisores (teste)', resumo: null, texto: 'Abra **Supervisão**.', publicar: true, destaque: false, soSupervisores: true };
    const { numero, versao } = await admin.criar(gravar);
    const n = await admin.tutorial(numero);
    expect(n.soSupervisores).toBe(true);
    expect(await ultima()).toBe(`Publicou a notícia ${numero} "O painel dos supervisores (teste)", só para supervisores`);
    const noFeed = async () => (await portal.noticias()).items.some((x) => x.numero === numero);
    await noPortal(RECEPCAO);
    expect([await noFeed(), (await portal.inicio()).noticias.some((x) => x.numero === numero), await status(portal.noticia(String(numero)))]).toEqual([false, false, 404]);
    await noPortal(MARIA);
    expect([await noFeed(), (await portal.noticia(String(numero))).soSupervisores]).toEqual([true, true]);
    expect(await admin.quemViuOArtigo(numero)).toMatchObject({ soSupervisores: true, viram: [{ nome: 'Maria Souza' }] });
    expect((await erroDe(publicar({ artigoId: n.id, soSupervisores: false }))).message).toBe('Esta notícia é só para supervisores: o aviso também tem de ser só para eles.');
    const a = await publicar({ artigoId: n.id });
    expect(a.artigo).toMatchObject({ soSupervisores: true });
    // salvar sem dizer nada deixa como estava
    const { soSupervisores: _s, ...semDizer } = gravar;
    await admin.atualizar(numero, { ...semDizer, versao });
    expect((await admin.tutorial(numero)).soSupervisores).toBe(true);
    await admin.atualizar(numero, { ...gravar, soSupervisores: false, versao: versao + 1 });
    expect(await ultima()).toBe(`Editou a notícia ${numero} "O painel dos supervisores (teste)": agora é para todo mundo`);
    await noPortal(RECEPCAO);
    expect(await noFeed()).toBe(true);
    await admin.removerAviso(a.id);
    await admin.remover(numero);
  }, DEMORA);

  it('os exemplos já trazem supervisores e um aviso só para eles', async () => {
    await equipe('leitor');
    const treino = (await admin.avisos()).items.find((a) => a.soSupervisores)!;
    expect(treino).toMatchObject({ situacao: 'no_ar', publico: 'todos' });
    expect(treino.viram.pessoas).toBeGreaterThan(0);
    expect(treino.viram.de).toBeGreaterThan(treino.viram.pessoas);
    await noPortal(MARIA);
    expect((await portal.avisos()).items.map((a) => a.titulo)).toContain(treino.titulo);
    await noPortal(RECEPCAO);
    expect((await portal.avisos()).items.map((a) => a.titulo)).not.toContain(treino.titulo);
  }, DEMORA);
});

describe('o e-mail de envio na prévia', () => {
  // uma senha de mentira, só para conferir que ela não volta em lugar nenhum
  const SENHA_DE_MENTIRA = 'senha-falsa-do-teste-da-previa';

  it('só quem administra configura; a senha nunca volta', async () => {
    await equipe('leitor');
    const antes = await admin.email();
    // na prévia a conta já vem configurada (um exemplo: nada sai de verdade)
    expect(antes).toMatchObject({ ativo: true, servidor: 'smtp.exemplo.com.br', porta: 587, seguranca: 'starttls', temSenha: true, falta: null });
    expect(antes).not.toHaveProperty('senha');
    await equipe('operador');
    expect(await status(admin.salvarEmail({ ...antes, senha: SENHA_DE_MENTIRA }))).toBe(403);
    await equipe('admin');
    expect(await status(admin.salvarEmail({ ...antes, servidor: '' }))).toBe(400);
    expect(await status(admin.salvarEmail({ ...antes, remetenteEmail: 'não é e-mail' }))).toBe(400);
    const r = await admin.salvarEmail({ ...antes, remetenteNome: 'Suporte Ingline', senha: SENHA_DE_MENTIRA });
    expect(r).toMatchObject({ ativo: true, remetenteNome: 'Suporte Ingline', temSenha: true, falta: null });
    expect(JSON.stringify(r)).not.toContain(SENHA_DE_MENTIRA);
    expect(r).not.toHaveProperty('senha');
    // salvar de novo sem a senha mantém a guardada
    expect(await admin.salvarEmail({ ...antes, remetenteNome: 'Suporte Ingline' })).toMatchObject({ temSenha: true, falta: null });
    const auditoria = JSON.stringify((await demoApi.admin.audit({ pageSize: 50 })).items);
    expect(auditoria).not.toContain(SENHA_DE_MENTIRA);
    expect(auditoria).toContain('Mudou o e-mail de envio dos avisos do portal (e trocou a senha)');
    // desligado, diz o que falta
    expect((await admin.salvarEmail({ ...antes, ativo: false })).falta).toMatch(/desligado/);
    await admin.salvarEmail({ ...antes, remetenteNome: 'Suporte Ingline' });
  }, DEMORA);

  it('o teste guarda o resultado (na prévia, nada sai de verdade)', async () => {
    await equipe('operador');
    expect(await status(admin.testarEmail('luan@exemplo.com.br'))).toBe(403);
    await equipe('admin');
    expect(await status(admin.testarEmail('nao-e-email'))).toBe(400);
    const r = await admin.testarEmail('luan@exemplo.com.br');
    expect(r).toEqual({ ok: true, mensagem: 'Prévia: nada foi enviado de verdade' });
    expect((await admin.email()).ultimoTeste).toMatchObject({ ok: true, mensagem: 'Prévia: nada foi enviado de verdade' });
    // sem a conta ligada, o teste diz o que falta (e guarda)
    const email = await admin.email();
    await admin.salvarEmail({ ...email, ativo: false });
    expect(await admin.testarEmail('luan@exemplo.com.br')).toEqual({ ok: false, mensagem: 'O e-mail de envio está desligado (Base dos clientes › Ajustes).' });
    expect((await admin.email()).ultimoTeste).toMatchObject({ ok: false });
    await admin.salvarEmail({ ...email, ativo: true });
    expect(await resumosDaAuditoria()).toEqual(expect.arrayContaining(['Testou o e-mail de envio dos avisos do portal: deu certo', 'Testou o e-mail de envio dos avisos do portal: não foi']));
  }, DEMORA);
});

describe('o "Isso resolveu?", as buscas e o Uso na prévia', () => {
  const doTutorial = async (numero: number, dias = 30) => (await admin.uso(dias)).tutoriais.find((t) => t.numero === numero) ?? { sim: 0, nao: 0 };

  it('guarda a última resposta de cada pessoa; a da equipe não conta', async () => {
    await equipe('leitor');
    const antes = await doTutorial(3);
    await noPortal(MARIA);
    expect((await portal.tutorial('3')).minhaAvaliacao).toBeNull();
    expect(await portal.avaliar('3', true)).toEqual({ ok: true });
    expect((await portal.tutorial('3')).minhaAvaliacao).toBe(true);
    expect(await doTutorial(3)).toMatchObject({ sim: antes.sim + 1, nao: antes.nao });
    // mudou de ideia: vale a última
    await portal.avaliar('3-como-puxar-uma-ligacao', false);
    expect((await portal.tutorial('3')).minhaAvaliacao).toBe(false);
    expect(await doTutorial(3)).toMatchObject({ sim: antes.sim, nao: antes.nao + 1, titulo: 'Como puxar uma ligação que está tocando em outro ramal', produto: 'LinePBX' });
    // o tutorial que não existe não recebe resposta (2.6.1: o do LineChat ela vê, e pode responder)
    expect(await status(portal.avaliar('99999', true))).toBe(404);
    expect(await status(portal.avaliar('nao-e-numero', true))).toBe(404);
    // a equipe só está olhando: a resposta dela não entra na conta
    await noPortal('operador@gestor.local');
    expect(await portal.avaliar('3', true)).toEqual({ ok: true });
    expect((await portal.tutorial('3')).minhaAvaliacao).toBeNull();
    expect(await doTutorial(3)).toMatchObject({ sim: antes.sim, nao: antes.nao + 1 });
  }, DEMORA);

  it('a busca enviada fica guardada uma vez; a digitada, a curta e a da equipe, não', async () => {
    await equipe('leitor');
    const daBusca = async (termo: string) => (await admin.uso(30)).buscas.find((b) => b.termo === termo);
    await noPortal(MARIA);
    // enquanto ela digita, a lista filtra sem guardar
    await portal.tutoriais({ q: 'Conferência a três!' });
    expect(await daBusca('conferencia a tres')).toBeUndefined();
    const r = await portal.tutoriais({ q: 'Conferência a três!', registrar: true });
    expect(r.total).toBe(0);
    expect(await daBusca('conferencia a tres')).toMatchObject({ exemplo: 'Conferência a três!', vezes: 1, semResultado: 1, clientes: 1 });
    // a página que voltou (a mesma busca, logo em seguida) não conta de novo; a de uma letra só, nem entra
    await portal.tutoriais({ q: 'conferencia a tres', registrar: true });
    await portal.tutoriais({ q: 'a', registrar: true });
    expect((await daBusca('conferencia a tres'))!.vezes).toBe(1);
    expect(await daBusca('a')).toBeUndefined();
    // a que acha entra com os resultados
    expect((await portal.tutoriais({ q: 'transferir', registrar: true })).total).toBeGreaterThan(0);
    expect(await daBusca('transferir')).toMatchObject({ semResultado: 0 });
    // outra pessoa, de outro cliente, com a mesma busca: junta pelo termo
    await noPortal(CARLOS);
    await portal.tutoriais({ q: 'conferência a três', registrar: true });
    expect(await daBusca('conferencia a tres')).toMatchObject({ vezes: 2, semResultado: 2, clientes: 2, exemplo: 'conferência a três' });
    // a equipe olhando o portal não entra
    await noPortal('operador@gestor.local');
    await portal.tutoriais({ q: 'busca da equipe no portal', registrar: true });
    expect(await daBusca('busca da equipe no portal')).toBeUndefined();
  }, DEMORA);

  it('o relatório de Uso: quem lê os cadastros vê os tutoriais que não resolvem e o que os clientes procuram e não acham', async () => {
    await demoApi.auth.logout();
    expect(await status(admin.uso(30))).toBe(401);
    await equipe('leitor');
    const uso = await admin.uso();
    expect(uso.dias).toBe(30);
    // quem entrou no período (a Maria e o Carlos entraram agora há pouco, nestes testes)
    expect(uso.pessoasQueEntraram).toBeGreaterThanOrEqual(2);
    expect(uso.clientesQueEntraram).toBeGreaterThanOrEqual(2);
    expect(uso.clientesQueEntraram).toBeLessThanOrEqual(uso.pessoasQueEntraram);
    // os que mais disseram "não" primeiro; as buscas sem resultado primeiro
    expect(uso.tutoriais.length).toBeGreaterThan(1);
    expect(uso.tutoriais.map((t) => t.nao)).toEqual([...uso.tutoriais.map((t) => t.nao)].sort((a, b) => b - a));
    expect(uso.tutoriais.every((t) => t.sim + t.nao + t.pessoas > 0 && t.visualizacoes >= 0)).toBe(true);
    expect(uso.buscas.map((b) => b.semResultado)).toEqual([...uso.buscas.map((b) => b.semResultado)].sort((a, b) => b - a));
    expect(uso.buscas[0]!.semResultado).toBeGreaterThan(0);
    expect(uso.chamadosPeloPortal).toBeGreaterThanOrEqual(2);
    expect(uso.mensagensDoCliente).toBeGreaterThanOrEqual(2);
    // os exemplos têm coisa mais antiga: o ano mostra mais do que o mês
    const ano = await admin.uso(365);
    expect(ano.dias).toBe(365);
    expect(ano.buscas.reduce((n, b) => n + b.vezes, 0)).toBeGreaterThan(uso.buscas.reduce((n, b) => n + b.vezes, 0));
    expect(await status(admin.uso(7))).toBe(400);
  }, DEMORA);
});

describe('o relatório dos Meus chamados na prévia (08/12)', () => {
  it('os chamados da empresa no período: no tempo, por assunto (o de cima) e por tipo — os mesmos da lista', async () => {
    await ligarTudo();
    for (const login of [MARIA, CARLOS]) {
      await noPortal(login);
      const lista = (await portal.chamados()).items;
      for (const dias of [30, 90, 365] as const) {
        const r = await portal.relatorioDosChamados(dias);
        const { de, ate } = periodoDoRelatorioDoPortal(dias);
        const doPeriodo = lista.filter((c) => diaLocal(c.abertoEm) >= de && diaLocal(c.abertoEm) <= ate).length;
        expect(r).toMatchObject({ dias, de, ate, total: doPeriodo });
        expect(r.serie.pontos.reduce((n, p) => n + p.n, 0)).toBe(doPeriodo);
        expect(r.serie.pontos).toHaveLength(dias === 30 ? 30 : dias === 90 ? 13 : 12);
        // o assunto em árvore, até o 3º nível (2.6): os filhos somam o ramo; o assunto e o tipo somam o total
        expect(r.assuntos!.reduce((n, a) => n + a.n, 0)).toBe(doPeriodo);
        expect(r.tipos!.reduce((n, a) => n + a.n, 0)).toBe(doPeriodo);
        const conferir = (ramos: RamoDoAssuntoNoPortal[], nivel: number) => {
          if (ramos.length) expect(nivel).toBeLessThanOrEqual(3);
          for (const ramo of ramos) {
            if (ramo.filhos.length) expect(ramo.filhos.reduce((n, f) => n + f.n, 0)).toBe(ramo.n);
            conferir(ramo.filhos, nivel + 1);
          }
        };
        conferir(r.assuntos!, 1);
        // a lista (a janela de cada número): os mesmos chamados da lista, do mais novo para o mais velho
        expect(r.chamados).toHaveLength(doPeriodo);
        expect(r.chamados.every((c) => lista.some((l) => l.codigo === c.codigo))).toBe(true);
        expect(r.chamados.map((c) => c.abertoEm)).toEqual([...r.chamados.map((c) => c.abertoEm)].sort().reverse());
        for (const p of r.serie.pontos) expect(chamadosDoFiltro(r, { coluna: p.id })).toHaveLength(p.n);
        for (const a of r.assuntos!) expect(chamadosDoFiltro(r, a.filtro)).toHaveLength(a.n);
      }
    }
    // a Clínica Aurora tem chamados classificados nos últimos 12 meses (o gráfico não sai vazio)
    await noPortal(MARIA);
    const ano = await portal.relatorioDosChamados(365);
    expect(ano.total).toBeGreaterThan(0);
    expect(ano.assuntos!.some((a) => a.nome !== 'Não classificado')).toBe(true);
    // e chamados com assunto de 2º e 3º nível (o exemplo da árvore, 2.6)
    expect(ano.assuntos!.some((a) => a.filhos.some((f) => f.filhos.length > 0))).toBe(true);
  }, DEMORA);

  it('só para o cliente, com os Meus chamados ligados, e só nos períodos da tela', async () => {
    await noPortal('operador@gestor.local');
    expect(await status(portal.relatorioDosChamados(90))).toBe(403);
    await noPortal(MARIA);
    expect(await status(portal.relatorioDosChamados(45 as 90))).toBe(400);
    await mudarAjustes({ chamados: false });
    await noPortal(MARIA);
    expect(await status(portal.relatorioDosChamados(90))).toBe(403);
    await ligarTudo();
  }, DEMORA);
});

describe('todo cliente vê tudo na prévia (2.6.1: "é como uma forma de divulgar")', () => {
  it('a Maria só tem o LinePBX e vê os tutoriais do LineChat; o LineChat entra nos produtos do Início', async () => {
    await noPortal(MARIA);
    const inicio = await portal.inicio();
    expect(inicio.produtos.map((p) => p.nome)).toEqual(expect.arrayContaining(['LinePBX', 'LineChat']));
    const doChat = (await portal.tutoriais({})).items.filter((t) => t.produto?.nome === 'LineChat');
    expect(doChat.length).toBeGreaterThan(0);
    expect((await portal.tutorial(String(doChat[0]!.numero))).titulo).toBe(doChat[0]!.titulo);
  }, DEMORA);
});

describe('as notícias na prévia (08/12: o feed no lugar do "Em destaque")', () => {
  it('os exemplos: o Início mostra as três mais recentes que a pessoa vê, com a capa da primeira imagem do texto', async () => {
    await noPortal(MARIA);
    const inicio = await portal.inicio();
    expect(inicio).not.toHaveProperty('destaques');
    expect(inicio.noticias.map((x) => x.titulo)).toEqual(['O relatório chegou aos Meus chamados', 'Atendimento no fim de ano', 'LinePBX: a URA ficou mais rápida']);
    expect(inicio.noticias[0]!.capa?.url).toMatch(/^data:image\/svg\+xml/);
    expect(inicio.noticias[1]!.capa).toBeNull();
    expect(inicio.noticias[0]!.caminho).toMatch(/^\/portal\/noticias\/\d+-o-relatorio-chegou-aos-meus-chamados$/);
    // a notícia não é tutorial: fora dos novos e da lista
    const titulos = new Set(inicio.noticias.map((x) => x.titulo));
    expect(inicio.recentes.some((x) => titulos.has(x.titulo))).toBe(false);
    expect((await portal.tutoriais({})).items.some((x) => titulos.has(x.titulo))).toBe(false);
    // a lista inteira: da mais recente para a mais antiga
    const todas = (await portal.noticias()).items;
    expect(todas.slice(0, 3).map((x) => x.numero)).toEqual(inicio.noticias.map((x) => x.numero));
    // a matéria inteira; o tutorial não abre como notícia, nem o contrário
    const materia = await portal.noticia(inicio.noticias[0]!.caminho.split('/').pop()!);
    expect(materia.texto).toMatch(/\[print:/);
    expect(materia.arquivos.map((a) => a.id)).toEqual([materia.capa!.id]);
    expect(await status(portal.tutorial(String(materia.numero)))).toBe(404);
    expect(await status(portal.noticia(String(inicio.recentes[0]!.numero)))).toBe(404);
  }, DEMORA);

  it('a equipe escreve a notícia como o tutorial: o rascunho não aparece; publicada, sobe para o alto do feed; na lixeira, sai', async () => {
    await equipe('operador');
    const antes = (await admin.tutoriais({ tipo: 'noticia' })).items.length;
    expect(antes).toBe(4);
    expect((await admin.tutoriais({})).items.every((x) => x.tipo === 'tutorial')).toBe(true);
    const r = await admin.criar({ tipo: 'noticia', titulo: 'Nova central em São Paulo', texto: 'Inauguramos a central de São Paulo.', publicar: false } as TutorialGravar);
    expect(r.caminho).toBe(`/portal/noticias/${r.numero}-nova-central-em-sao-paulo`);
    expect((await erroDe(admin.criar({ tipo: 'noticia', titulo: 'Sem texto', publicar: true } as TutorialGravar))).message).toBe('Para publicar, escreva o texto da notícia (ou ponha um vídeo).');
    await noPortal(MARIA);
    expect((await portal.noticias()).items.map((x) => x.numero)).not.toContain(r.numero);
    await equipe('operador');
    await admin.atualizar(r.numero, { tipo: 'noticia', titulo: 'Nova central em São Paulo', texto: 'Inauguramos a central de São Paulo.', publicar: true, versao: r.versao } as TutorialGravar);
    await noPortal(MARIA);
    expect((await portal.inicio()).noticias[0]!.numero).toBe(r.numero);
    await equipe('operador');
    await admin.remover(r.numero);
    await noPortal(MARIA);
    expect((await portal.noticias()).items.map((x) => x.numero)).not.toContain(r.numero);
    await equipe('admin');
    expect(await resumosDaAuditoria()).toContain(`Publicou a notícia ${r.numero} "Nova central em São Paulo"`);
    expect((await demoApi.admin.trash()).find((x) => x.id && x.label.includes('Nova central'))?.label).toBe(`Notícia ${r.numero} · Nova central em São Paulo`);
  }, DEMORA);
});

describe('o Uso na prévia: quem respondeu e quem viu cada tutorial (08/12)', () => {
  it('os exemplos: quem disse "não" primeiro, com a empresa; quem viu, com quantas vezes', async () => {
    await equipe('leitor');
    const uso = await admin.uso(30);
    const celular = uso.tutoriais.find((t) => t.titulo === 'Usar o seu ramal no celular')!;
    expect(celular.nao).toBeGreaterThanOrEqual(2);
    expect(celular.pessoas).toBeGreaterThanOrEqual(2);
    const quem = await admin.quemNoTutorial(celular.numero, 30);
    expect(quem).toMatchObject({ numero: celular.numero, titulo: 'Usar o seu ramal no celular', produto: 'LinePBX', dias: 30 });
    expect(quem.respostas.slice(0, 2).every((r) => !r.resolveu)).toBe(true);
    expect(quem.respostas.map((r) => r.cliente)).toEqual(expect.arrayContaining(['Clínica Aurora', 'Hospital Vale Verde']));
    expect(quem.visitas.length).toBeGreaterThanOrEqual(2);
    expect(quem.visitas.every((v) => v.vezes >= 1 && v.ultima >= v.primeira)).toBe(true);
    expect(await status(admin.quemNoTutorial(9999, 30))).toBe(404);
    expect(await status(admin.quemNoTutorial(celular.numero, 7))).toBe(400);
  }, DEMORA);

  it('a pessoa do cliente que abre o tutorial entra em "quem viu" (e soma as vezes); a equipe, não', async () => {
    await equipe('leitor');
    const numero = (await admin.uso(30)).tutoriais.find((t) => t.titulo === 'Como transferir uma ligação')!.numero;
    const antes = (await admin.quemNoTutorial(numero, 30)).visitas.find((v) => v.login === CARLOS)?.vezes ?? 0;
    await noPortal(CARLOS);
    await portal.tutorial(String(numero));
    await portal.tutorial(String(numero));
    await noPortal('operador@gestor.local');
    await portal.tutorial(String(numero));
    await equipe('leitor');
    const quem = await admin.quemNoTutorial(numero, 30);
    expect(quem.visitas.find((v) => v.login === CARLOS)).toMatchObject({ nome: 'Carlos Lima', cliente: 'Hospital Vale Verde', vezes: antes + 2 });
    expect(quem.visitas.some((v) => v.login.endsWith('@gestor.local'))).toBe(false);
    expect(quem.visitas[0]!.login).toBe(CARLOS);
  }, DEMORA);
});

describe('os tópicos dos tutoriais na prévia (2.6)', () => {
  const doLinePBX = 'plinepbx';
  it('os exemplos: o LinePBX e o LineChat com os seus tópicos, na ordem; o tutorial aparece com o tópico no portal', async () => {
    await equipe('leitor');
    const topicos = await admin.topicos();
    expect(topicos.filter((t) => t.produtoId === doLinePBX).map((t) => t.nome)).toEqual(['Ligações', 'Equipamento', 'FOP2', 'Omniboard']);
    expect(topicos.filter((t) => t.produtoId === 'plinechat').map((t) => t.nome)).toEqual(['Atendimento', 'Campanhas', 'Supervisão']);
    expect(topicos.every((t) => t.tutoriais > 0)).toBe(true);
    await noPortal(MARIA);
    const lista = (await portal.tutoriais({ produto: doLinePBX })).items;
    expect(lista.find((t) => t.titulo === 'Como transferir uma ligação')?.topico?.nome).toBe('Ligações');
  }, DEMORA);

  it('criar, renomear, ordenar, tirar e restaurar — como o servidor', async () => {
    await equipe('operador');
    const novo = await admin.criarTopico({ produtoId: doLinePBX, nome: '  Gravações ' });
    expect(novo).toMatchObject({ nome: 'Gravações', produtoId: doLinePBX, ordem: 4, tutoriais: 0 });
    expect((await erroDe(admin.criarTopico({ produtoId: doLinePBX, nome: 'equipamento' }))).message).toBe('Já existe o tópico “Equipamento” no LinePBX.');
    expect((await erroDe(admin.renomearTopico(novo.id, 'LIGAÇÕES'))).status).toBe(409);
    expect((await admin.renomearTopico(novo.id, 'Gravações e relatórios')).nome).toBe('Gravações e relatórios');
    const ids = (await admin.topicos()).filter((t) => t.produtoId === doLinePBX).map((t) => t.id);
    const invertida = await admin.ordenarTopicos({ produtoId: doLinePBX, ids: [...ids].reverse() });
    expect(invertida[0]!.id).toBe(novo.id);
    expect((await erroDe(admin.ordenarTopicos({ produtoId: doLinePBX, ids: [novo.id] }))).message).toBe('A lista de tópicos mudou enquanto você arrumava. Abra de novo.');
    await admin.ordenarTopicos({ produtoId: doLinePBX, ids });
    await admin.removerTopico(novo.id);
    expect((await admin.topicos()).some((t) => t.id === novo.id)).toBe(false);
    await equipe('admin');
    expect((await demoApi.admin.trash()).find((x) => x.id === novo.id)?.label).toBe('Tópico "Gravações e relatórios" (LinePBX)');
    await demoApi.admin.restore('portalTopic', novo.id);
    expect((await admin.topicos()).some((t) => t.id === novo.id)).toBe(true);
    await admin.removerTopico(novo.id);
  }, DEMORA);

  it('o tutorial com o tópico: o de outro produto é recusado; nulo tira; sem o campo, fica; na lixeira, vai para Outros', async () => {
    await equipe('operador');
    const topicos = await admin.topicos();
    const equipamento = topicos.find((t) => t.nome === 'Equipamento')!;
    const campanhas = topicos.find((t) => t.nome === 'Campanhas')!;
    const d: TutorialGravar = { titulo: 'Gravar uma mensagem na URA', texto: '1. Ligue para o ramal 9000.', produtoId: doLinePBX, publicar: true, destaque: false, tipo: 'tutorial', topicoId: equipamento.id };
    const g = await admin.criar(d);
    expect((await admin.tutorial(g.numero)).topico?.id).toBe(equipamento.id);
    expect((await erroDe(admin.atualizar(g.numero, { ...d, topicoId: campanhas.id }))).message).toBe('O tópico escolhido não é deste produto.');
    const { topicoId: _, ...semOCampo } = d;
    await admin.atualizar(g.numero, semOCampo);
    expect((await admin.tutorial(g.numero)).topico?.id).toBe(equipamento.id);
    await admin.atualizar(g.numero, { ...d, topicoId: null });
    expect((await admin.tutorial(g.numero)).topico).toBeNull();
    await admin.atualizar(g.numero, d);
    const outro = await admin.criarTopico({ produtoId: doLinePBX, nome: 'Temporário' });
    await admin.atualizar(g.numero, { ...d, topicoId: outro.id });
    await admin.removerTopico(outro.id);
    expect((await admin.tutorial(g.numero)).topico).toBeNull();
    await admin.remover(g.numero);
  }, DEMORA);
});

describe('o ícone dos produtos no portal na prévia (2.6.4)', () => {
  const doLinePBX = async () => (await admin.icones()).find((p) => p.nome === 'LinePBX')!;
  it('sem ícone, a tela usa a letra; quem administra põe a imagem, e o cliente e a equipe no portal veem', async () => {
    await equipe('admin');
    const p = await doLinePBX();
    expect(p.icone).toBeNull();
    expect((await noPortal(MARIA)).icones).toEqual({});
    expect(await admin.guardarIcone(p.id, PNG)).toMatchObject({ id: p.id, nome: 'LinePBX', icone: PNG });
    expect((await portal.eu()).icones).toEqual({ [p.id]: PNG });
    // é do produto, e não do cliente: a outra empresa e a equipe que entra no portal veem o mesmo
    expect((await noPortal(CARLOS)).icones[p.id]).toBe(PNG);
    expect((await noPortal('tecnico@gestor.local')).icones[p.id]).toBe(PNG);
    expect(await resumosDaAuditoria()).toContain('Pôs um ícone no produto LinePBX do portal do cliente');
  }, DEMORA);

  it('como no servidor: só quem administra, só imagem de verdade, e pequena', async () => {
    const { id } = await doLinePBX();
    expect(await status(admin.guardarIcone(id, SVG))).toBe(400);
    expect(await status(admin.guardarIcone(id, SVG.replace('image/png', 'image/svg+xml')))).toBe(400);
    expect(await status(admin.guardarIcone(id, `${PNG.replace(/=+$/, '')}${'A'.repeat(420_000)}`))).toBe(400);
    expect(await status(admin.guardarIcone('nao-existe', PNG))).toBe(404);
    await equipe('operador');
    expect(await status(admin.guardarIcone(id, PNG))).toBe(403);
    expect(await status(admin.tirarIcone(id))).toBe(403);
    expect((await doLinePBX()).icone).toBe(PNG);
  }, DEMORA);

  it('tirar volta para a letra', async () => {
    await equipe('admin');
    const { id } = await doLinePBX();
    expect(await admin.tirarIcone(id)).toMatchObject({ id, icone: null });
    expect(await status(admin.tirarIcone(id))).toBe(404);
    expect((await noPortal(MARIA)).icones).toEqual({});
    expect(await resumosDaAuditoria()).toContain('Tirou o ícone do produto LinePBX do portal do cliente');
  }, DEMORA);
});

// 2.6.6 (decisão 0083): o acesso leva o WhatsApp e o e-mail da pessoa, como `portal-acesso-contato.test.ts` do servidor
describe('dar acesso com o WhatsApp e o e-mail, na prévia', () => {
  const acessoDe = async (clienteId: string, login: string) => (await admin.acessosDoCliente(clienteId)).acessos.find((a) => a.login === login);
  const FONES = ['(71) 97000-0101', '(71) 97000-0102', '(71) 97000-0103'];
  const contatosDe = (clienteId: string) => demoApi.clients.contatos(clienteId);

  it('a lista dos exemplos diz por onde os avisos chegam: o contato achado pelo nome, ou ninguém', async () => {
    await equipe('leitor');
    const de = async (login: string) => (await admin.acessos()).find((a) => a.login === login)!;
    expect(await de('juliana.prates')).toMatchObject({ contato: { nome: 'Juliana Prates' }, whatsapp: '5571999992030', email: null });
    expect(await de('recepcao.aurora')).toMatchObject({ contato: null, whatsapp: null, email: null });
    // sem contato, o login que é um e-mail ainda recebe por e-mail
    expect(await de(CARLOS)).toMatchObject({ contato: null, whatsapp: null, email: CARLOS });
  }, DEMORA);

  it('a pessoa nova entra nos Contatos; a que já está lá só é ligada; o que não confere não cria nada', async () => {
    await equipe('operador');
    const aurora = await clientePeloNome('Clínica Aurora');
    const antes = (await contatosDe(aurora.id)).length;
    await admin.darAcesso(aurora.id, { nome: 'Bia Torres (teste)', login: 'bia.torres', senha: senhaSugerida(), contato: { id: null, whatsapp: FONES[0]!, email: 'Bia@Exemplo.com.br' } });
    const bia = (await contatosDe(aurora.id)).find((x) => x.nome === 'Bia Torres (teste)')!;
    expect(bia).toMatchObject({ whatsapp: numeroWhatsApp(FONES[0]!), email: 'bia@exemplo.com.br', cargo: null, ativo: true });
    expect(await acessoDe(aurora.id, 'bia.torres')).toMatchObject({ contato: { id: bia.id, nome: bia.nome }, whatsapp: bia.whatsapp, email: bia.email });

    await admin.darAcesso(aurora.id, { nome: 'Beatriz', login: 'beatriz', senha: senhaSugerida(), contato: { whatsapp: FONES[0]! } });
    expect(await acessoDe(aurora.id, 'beatriz')).toMatchObject({ nome: 'Beatriz', contato: { id: bia.id } });
    const recusado = await erroDe(admin.darAcesso(aurora.id, { nome: 'Outra', login: 'outra.pessoa', senha: senhaSugerida(), contato: { whatsapp: FONES[0]!, email: 'outra@exemplo.com.br' } }));
    expect([recusado.status, recusado.message]).toEqual([409, 'O contato Bia Torres (teste) já tem esse WhatsApp, com outro e-mail (bia@exemplo.com.br). Escolha esse contato na lista ou confira o número.']);
    expect(await status(admin.darAcesso(aurora.id, { nome: 'Outra', login: 'outra.pessoa', senha: senhaSugerida(), contato: { whatsapp: '123' } }))).toBe(400);
    // o login de outra pessoa: o contato novo também não entra
    expect(await status(admin.darAcesso(aurora.id, { nome: 'Outra', login: 'beatriz', senha: senhaSugerida(), contato: { whatsapp: FONES[1]! } }))).toBe(409);
    expect(await acessoDe(aurora.id, 'outra.pessoa')).toBeUndefined();
    expect(await contatosDe(aurora.id)).toHaveLength(antes + 1);
    await equipe('admin');
    expect(await resumosDaAuditoria()).toEqual(expect.arrayContaining(['Incluiu o contato Bia Torres (teste) em Clínica Aurora', 'Deu acesso ao portal a Bia Torres (teste) (login bia.torres), de Clínica Aurora']));
  }, DEMORA);

  it('corrigir completa um acesso de antes, e o número é um só: o dos Contatos', async () => {
    await equipe('operador');
    const hospital = await clientePeloNome('Hospital Vale Verde');
    const carlos = (await acessoDe(hospital.id, CARLOS))!;
    const corrigir = (contato?: { id?: string | null; whatsapp?: string | null; email?: string | null }) => admin.corrigirAcesso(carlos.id, { nome: carlos.nome, login: carlos.login, contato });
    await corrigir({ whatsapp: FONES[1]!, email: null });
    const contato = (await contatosDe(hospital.id)).find((x) => x.nome === carlos.nome)!;
    expect(await acessoDe(hospital.id, CARLOS)).toMatchObject({ contato: { id: contato.id }, whatsapp: contato.whatsapp, email: CARLOS });
    // trocou nos Contatos, até o nome: vale no acesso
    await demoApi.clients.salvarContato(hospital.id, contato.id, { nome: 'Carlão (teste)', whatsapp: FONES[2]!, email: null, cargo: null, ativo: true });
    expect(await acessoDe(hospital.id, CARLOS)).toMatchObject({ contato: { id: contato.id, nome: 'Carlão (teste)' }, whatsapp: numeroWhatsApp(FONES[2]!) });
    // sem falar do contato, ele fica como está; e o WhatsApp trocado no acesso vale nos Contatos
    await corrigir();
    await corrigir({ id: contato.id, whatsapp: FONES[1]!, email: 'carlao@exemplo.com.br' });
    expect((await contatosDe(hospital.id)).find((x) => x.id === contato.id)).toMatchObject({ nome: 'Carlão (teste)', whatsapp: numeroWhatsApp(FONES[1]!), email: 'carlao@exemplo.com.br' });
    // tirar a pessoa desliga, e o contato continua lá
    await corrigir({ id: null, whatsapp: null, email: null });
    expect(await acessoDe(hospital.id, CARLOS)).toMatchObject({ contato: null, whatsapp: null });
    expect((await contatosDe(hospital.id)).some((x) => x.id === contato.id)).toBe(true);
    await equipe('admin');
    expect(await resumosDaAuditoria()).toContain('Alterou o contato Carlão (teste) de Hospital Vale Verde: WhatsApp, E-mail');
  }, DEMORA);
});
