/**
 * Patch 2.6.3 — os campos da implantação no portal, com a aprovação da equipe. O pedido do Luan (21/12): "quero que ele possa
 * visualizar … além da data e hora que foi marcado cada etapa"; "quando eu preencher alguma coisa, vai refletir para ele … E quando
 * ele fizer alguma alteração, vai aparecer para mim lá no card da implantação o que ele fez, e eu vou ter a opção de aprovar ou
 * então de editar antes de aprovar e de fato ela ser incluída no campo personalizado". Escolheu também arquivos ("Ver e mandar") e
 * o Descartar.
 *
 * O que não pode acontecer nunca, e está testado aqui: um campo que ninguém escolheu mostrar chegar ao cliente; a resposta do
 * cliente valer no card antes da aprovação; o arquivo dele aparecer na ficha antes da aprovação; o cliente abrir arquivo de campo
 * que não é para ele ver, ou de outro cliente.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { ticketAttachments, ticketPortalAnswers, tickets } from '@gestor/db';
import type { FichaChamado } from '@gestor/shared';
import { makeApp, type App, type Session } from './helpers.js';
import { Cliente, montarCenario, type Cenario } from './portal-apoio.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';

let app: App;
let c: Cenario;
let imp: { id: string; etapas: Array<{ id: string; nome: string }> };
const campo = { ramais: '', operadora: '', ip: '', senha: '', planilha: '', tarefas: '' };
let vivo = '';
let ura = '';
let cod = '';
let codNorte = '';

const CSV = `data:text/csv;base64,${Buffer.from('201;Recepção\n202;Financeiro').toString('base64')}`;
const ficha = async (quem: Session, ref = cod): Promise<FichaChamado> => {
  const r = await quem.get(`/atendimento/chamados/${ref}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
};
const minha = async (quem: Cliente = c.maria) => (await quem.get('/portal/implantacao')).json().items as any[];
const doPortal = async (id: string, quem: Cliente = c.maria) => (await minha(quem))[0].campos.find((x: any) => x.id === id);
const mandar = (d: { campos?: Record<string, unknown>; arquivos?: unknown[] }, quem: Cliente = c.maria, codigo = cod) =>
  quem.put(`/portal/implantacao/${codigo}/campos`, { campos: d.campos ?? {}, ...(d.arquivos ? { arquivos: d.arquivos } : {}) });
const aprovar = (id: string, valor?: unknown, quem: Session = c.s) => quem.post(`/atendimento/chamados/${cod}/respostas-do-portal/${id}/aprovar`, valor === undefined ? {} : { valor });
const descartar = (id: string, quem: Session = c.s) => quem.post(`/atendimento/chamados/${cod}/respostas-do-portal/${id}/descartar`, {});
const respostaDe = async (campoId: string) => (await ficha(c.s)).respostasDoPortal!.find((r) => r.campoId === campoId);

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
  const painel = await c.s.post('/atendimento/paineis', { nome: 'Implantação', sigla: 'imp', descricao: '', cor: 'turquesa', tipo: 'gestao', ajustes: {}, modelo: 'implantacao' });
  expect(painel.statusCode, painel.body).toBe(201);
  imp = painel.json();
  const criar = async (chave: keyof typeof campo, d: Record<string, unknown>) => {
    const r = await c.s.post(`/atendimento/paineis/${imp.id}/campos`, { tipo: 'texto_longo', parte: 'Curadoria', produtoId: c.ids.linepbx, ...d });
    expect(r.statusCode, r.body).toBe(201);
    campo[chave] = r.json().id;
    return r.json();
  };
  await criar('ramais', { nome: 'Ramais e nomes', modoNoPortal: 'preenche', anexos: true });
  const operadora = await criar('operadora', { nome: 'Operadora atual', tipo: 'lista', opcoes: [{ nome: 'Vivo' }, { nome: 'Claro' }], modoNoPortal: 'preenche', produtoId: null });
  vivo = operadora.opcoes.find((o: any) => o.nome === 'Vivo').id;
  await criar('ip', { nome: 'IP do ambiente', tipo: 'texto', parte: 'Configuração', modoNoPortal: 've', anexos: true });
  await criar('senha', { nome: 'Senha do PABX', tipo: 'texto', parte: 'Configuração', anexos: true });
  await criar('planilha', { nome: 'Planilha de usuários', tipo: 'documento', modoNoPortal: 'preenche' });
  const tarefas = await criar('tarefas', { nome: 'Tarefas da configuração', tipo: 'caixinhas', parte: 'Configuração', opcoes: [{ nome: 'URA configurada' }, { nome: 'Fila da recepção' }] });
  ura = tarefas.opcoes.find((o: any) => o.nome === 'URA configurada').id;
  const card = await c.s.post('/atendimento/chamados', { painelId: imp.id, titulo: 'Clínica Aurora — LinePBX', clienteId: c.aurora, produtos: [c.ids.linepbx] });
  expect(card.statusCode, card.body).toBe(201);
  cod = card.json().codigo;
  await c.s.patch(`/atendimento/chamados/${cod}`, { responsavelId: c.adminId });
  const outro = await c.s.post('/atendimento/chamados', { painelId: imp.id, titulo: 'Distribuidora Norte — LinePBX', clienteId: c.norte, produtos: [c.ids.linepbx] });
  codNorte = outro.json().codigo;
});
afterAll(async () => { await esperarSegundoPlano(); await app.close(); });

describe('a resposta do cliente espera a equipe', () => {
  it('o campo do card não muda; a ficha mostra a resposta; o portal mostra "esperando"; o cartão ganha o selo e a equipe é avisada', async () => {
    const r = await mandar({ campos: { [campo.ramais]: '201 Recepção' } });
    expect(r.statusCode, r.body).toBe(200);
    const f = await ficha(c.s);
    expect(f.campos[campo.ramais]).toBeUndefined();
    expect(f.respostasDoPortal).toHaveLength(1);
    expect(f.respostasDoPortal![0]).toMatchObject({ campoId: campo.ramais, valor: '201 Recepção', mandouValor: true, por: 'Maria Souza (Clínica Aurora)', arquivos: [] });
    expect(await doPortal(campo.ramais)).toMatchObject({ modo: 'preenche', valor: null, resposta: { situacao: 'esperando', valor: '201 Recepção', por: 'Maria Souza' } });
    const cartao = (await c.s.get(`/atendimento/chamados?painel=${imp.id}&situacao=todos`)).json().items.find((x: any) => x.codigo === cod);
    expect(cartao.respostasParaConferir).toBe(1);
    expect(f.historico.some((e) => e.tipo === 'portal' && e.texto === 'mandou pelo portal para conferir: Ramais e nomes (LinePBX)')).toBe(true);
    await esperarSegundoPlano();
    const aviso = ((await c.s.get('/atendimento/avisos')).json().itens as any[]).find((a) => a.tipo === 'portal' && a.chamado?.codigo === cod);
    expect(aviso.texto).toBe(`Maria Souza (Clínica Aurora) mandou pelo portal para conferir no ${cod}: Ramais e nomes (LinePBX)`);
  });

  it('mandar de novo troca a resposta que espera (uma por campo); mandar o que já está no campo, sem arquivo, não cria resposta', async () => {
    await mandar({ campos: { [campo.ramais]: '201 Recepção\r\n202 Financeiro' } });
    const f = await ficha(c.s);
    expect(f.respostasDoPortal!.filter((x) => x.campoId === campo.ramais).map((x) => x.valor)).toEqual(['201 Recepção\n202 Financeiro']);
    // o que já está no campo: nada a conferir
    await c.s.patch(`/atendimento/chamados/${cod}`, { campos: { [campo.operadora]: vivo } });
    expect((await mandar({ campos: { [campo.operadora]: vivo } })).statusCode).toBe(200);
    expect(await respostaDe(campo.operadora)).toBeUndefined();
  });

  it('aprovar grava no campo (passa a valer e o cliente vê); editar e aprovar grava o editado', async () => {
    const resp = (await respostaDe(campo.ramais))!;
    const r = await aprovar(resp.id);
    expect(r.statusCode, r.body).toBe(200);
    const f: FichaChamado = r.json();
    expect(f.campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    expect(f.respostasDoPortal).toEqual([]);
    expect(f.historico.some((e) => e.texto === 'aprovou a resposta do portal em Ramais e nomes (LinePBX)')).toBe(true);
    expect(await doPortal(campo.ramais)).toMatchObject({ valor: '201 Recepção\n202 Financeiro', resposta: null, em: expect.any(String) });
    // a mesma resposta não se decide duas vezes
    const deNovo = await aprovar(resp.id);
    expect(deNovo.statusCode).toBe(400);
    expect(deNovo.json().error).toBe('Esta resposta já foi decidida.');

    await mandar({ campos: { [campo.operadora]: null } });
    const limpar = (await respostaDe(campo.operadora))!;
    expect(limpar.valor).toBeNull();
    const editada = await aprovar(limpar.id, vivo);
    expect(editada.statusCode, editada.body).toBe(200);
    expect(editada.json().campos[campo.operadora]).toBe(vivo);
    expect(editada.json().historico.some((e: any) => e.texto === 'aprovou a resposta do portal em Operadora atual (editada antes de aprovar)')).toBe(true);
    const [linha] = await app.db.select().from(ticketPortalAnswers).where(eq(ticketPortalAnswers.id, limpar.id));
    expect(linha).toMatchObject({ status: 'aprovada', value: { valor: null }, finalValue: { valor: vivo }, decidedById: c.adminId });
  });

  it('aprovar com opção que não existe recusa, e a resposta continua esperando', async () => {
    await mandar({ campos: { [campo.operadora]: null } });
    const resp = (await respostaDe(campo.operadora))!;
    const r = await aprovar(resp.id, 'TIM');
    expect(r.statusCode).toBe(400);
    expect((await respostaDe(campo.operadora))!.id).toBe(resp.id);
    // quem só lê não decide
    expect((await aprovar(resp.id, undefined, c.leitor)).statusCode).toBe(403);
  });

  it('descartar: o campo fica como estava, o cliente vê que não foi usada, e mandar de novo cria outra', async () => {
    const resp = (await respostaDe(campo.operadora))!;
    const r = await descartar(resp.id);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().campos[campo.operadora]).toBe(vivo);
    expect(r.json().historico.some((e: any) => e.texto === 'descartou a resposta do portal em Operadora atual')).toBe(true);
    expect(await doPortal(campo.operadora)).toMatchObject({ valor: vivo, resposta: { situacao: 'descartada', valor: null } });
    await mandar({ campos: { [campo.operadora]: null } });
    expect(await doPortal(campo.operadora)).toMatchObject({ resposta: { situacao: 'esperando' } });
    await descartar((await respostaDe(campo.operadora))!.id);
  });

  it('a equipe decide o que viu: se o cliente mudou a resposta depois, aprovar e descartar recusam e nada muda', async () => {
    const decidir = (acao: 'aprovar' | 'descartar', id: string, em: string) => c.s.post(`/atendimento/chamados/${cod}/respostas-do-portal/${id}/${acao}`, { em });
    await mandar({ campos: { [campo.ramais]: 'Ramal 300' } });
    const vista = (await respostaDe(campo.ramais))!;
    await mandar({ campos: { [campo.ramais]: 'Ramal 301' } });
    for (const acao of ['aprovar', 'descartar'] as const) {
      const r = await decidir(acao, vista.id, vista.em);
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json().error).toBe('O cliente mudou esta resposta depois que você abriu o card. Confira a nova antes de decidir.');
    }
    const agora = (await respostaDe(campo.ramais))!;
    expect(agora).toMatchObject({ id: vista.id, valor: 'Ramal 301' });
    expect((await ficha(c.s)).campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
    // a que está na tela vale
    const ok = await decidir('descartar', agora.id, agora.em);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().respostasDoPortal).toEqual([]);
  });
});

describe('os arquivos do cliente', () => {
  it('o arquivo mandado só vira anexo do campo na aprovação; o descartado vai para a lixeira', async () => {
    const r = await mandar({ arquivos: [{ campoId: campo.planilha, fileName: 'usuarios.csv', conteudo: CSV }] });
    expect(r.statusCode, r.body).toBe(200);
    let f = await ficha(c.s);
    expect(f.anexosDosCampos.some((a) => a.nome === 'usuarios.csv')).toBe(false);
    const resp = f.respostasDoPortal!.find((x) => x.campoId === campo.planilha)!;
    expect(resp.arquivos.map((a) => a.nome)).toEqual(['usuarios.csv']);
    // a equipe abre o arquivo antes de aprovar
    expect((await c.s.get(`/atendimento/anexos/${resp.arquivos[0]!.id}`)).statusCode).toBe(200);
    // o cliente vê o que mandou
    expect((await doPortal(campo.planilha)).resposta.arquivos.map((a: any) => a.nome)).toEqual(['usuarios.csv']);
    // não conta como feito antes da aprovação
    expect((await minha())[0].fases.flatMap((x: any) => x.itens).find((i: any) => i.campoId === campo.planilha).feitos).toBe(0);
    f = (await aprovar(resp.id)).json();
    expect(f.anexosDosCampos.find((a) => a.nome === 'usuarios.csv')).toMatchObject({ campoId: campo.planilha, opcaoId: null });
    expect((await doPortal(campo.planilha)).arquivos.map((a: any) => a.nome)).toEqual(['usuarios.csv']);

    await mandar({ campos: { [campo.ramais]: 'com arquivo' }, arquivos: [{ campoId: campo.ramais, fileName: 'ramais.csv', conteudo: CSV }] });
    const outra = (await respostaDe(campo.ramais))!;
    await descartar(outra.id);
    const [arq] = await app.db.select().from(ticketAttachments).where(and(eq(ticketAttachments.portalAnswerId, outra.id)));
    expect(arq!.deletedAt).not.toBeNull();
    expect((await ficha(c.s)).campos[campo.ramais]).toBe('201 Recepção\n202 Financeiro');
  });

  it('o arquivo vai só para o campo que o cliente preenche, e com o limite do portal', async () => {
    const r = await mandar({ arquivos: [{ campoId: campo.ip, fileName: 'x.csv', conteudo: CSV }] });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/não é preenchido pelo portal/);
    // o campo que não recebe anexo (a lista) não recebe arquivo do cliente
    const semAnexo = await mandar({ arquivos: [{ campoId: campo.operadora, fileName: 'x.csv', conteudo: CSV }] });
    expect(semAnexo.statusCode).toBe(400);
    expect(semAnexo.json().error).toMatch(/não recebe arquivo/);
    expect((await doPortal(campo.operadora)).recebeArquivo).toBe(false);
    expect((await doPortal(campo.ramais)).recebeArquivo).toBe(true);
    const grande = `data:text/csv;base64,${Buffer.alloc(21 * 1024 * 1024, 65).toString('base64')}`;
    expect((await mandar({ arquivos: [{ campoId: campo.planilha, fileName: 'grande.csv', conteudo: grande }] })).statusCode).toBe(400);
  });
});

describe('o que o cliente vê', () => {
  it('o valor do "vê" e do "preenche", com a data; o que ninguém escolheu, nem o nome; cada item com a data em que ficou feito', async () => {
    await c.s.patch(`/atendimento/chamados/${cod}`, { campos: { [campo.ip]: '10.0.0.5', [campo.senha]: 'S3nh@-do-PABX', [campo.tarefas]: [ura] } });
    const [card] = await minha();
    expect(card.campos.map((x: any) => x.id)).toEqual(expect.arrayContaining([campo.ramais, campo.operadora, campo.ip, campo.planilha]));
    expect(card.campos.map((x: any) => x.id)).not.toContain(campo.senha);
    expect(card.campos.find((x: any) => x.id === campo.ip)).toMatchObject({ modo: 've', valor: '10.0.0.5', em: expect.any(String), resposta: null });
    expect(JSON.stringify(card)).not.toMatch(/Senha do PABX|S3nh@/);
    const itens = card.fases.flatMap((f: any) => f.itens);
    const item = (nome: string) => itens.find((i: any) => i.nome === nome);
    expect(item('URA configurada')).toMatchObject({ feitos: 1, em: expect.any(String), campoId: null });
    expect(item('Fila da recepção')).toMatchObject({ feitos: 0, em: null });
    expect(item('IP do ambiente')).toMatchObject({ feitos: 1, campoId: campo.ip });
  });

  it('o arquivo do campo que ele vê abre; o de campo que não aparece, o de campo de marcar, o de outro card e o de outro cliente não', async () => {
    const anexar = (campoId: string) => c.s.post(`/atendimento/chamados/${cod}/campos/${campoId}/anexos`, { opcaoId: null, anexos: [{ fileName: 'print.csv', conteudo: CSV }] });
    expect((await anexar(campo.ip)).statusCode).toBe(200);
    const [card] = await minha();
    const doIp = card.campos.find((x: any) => x.id === campo.ip).arquivos;
    expect(doIp.map((a: any) => a.nome)).toEqual(['print.csv']);
    const abrir = (id: string, quem: Cliente = c.maria, codigo = cod) => quem.get(`/portal/implantacao/${codigo}/arquivos/${id}`);
    const ok = await abrir(doIp[0].id);
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toContain('201;Recepção');
    // o anexo de um campo que ele não vê
    const tarefas = await c.s.post(`/atendimento/chamados/${cod}/campos/${campo.senha}/anexos`, { opcaoId: null, anexos: [{ fileName: 'senha.csv', conteudo: CSV }] });
    const daSenha = (await ficha(c.s)).anexosDosCampos.find((a) => a.campoId === campo.senha)!.id;
    expect(tarefas.statusCode).toBe(200);
    expect((await abrir(daSenha)).statusCode).toBe(404);
    // a caixinha aparece com ✓ e a data, mas o arquivo dela é da equipe
    const caixinhas = (await c.s.get('/atendimento/opcoes')).json().campos.find((x: any) => x.id === campo.tarefas);
    expect((await c.s.put(`/atendimento/campos/${campo.tarefas}`, { ...caixinhas, anexos: true, modoNoPortal: 've' })).statusCode).toBe(200);
    const naCaixinha = await c.s.post(`/atendimento/chamados/${cod}/campos/${campo.tarefas}/anexos`, { opcaoId: ura, anexos: [{ fileName: 'teste.csv', conteudo: CSV }] });
    expect(naCaixinha.statusCode, naCaixinha.body).toBe(200);
    const daCaixinha = (await ficha(c.s)).anexosDosCampos.find((a) => a.campoId === campo.tarefas)!;
    expect((await abrir(daCaixinha.id)).statusCode).toBe(404);
    expect(JSON.stringify((await minha())[0])).not.toContain(daCaixinha.id);
    await c.s.put(`/atendimento/campos/${campo.tarefas}`, caixinhas);
    // pelo card de outro cliente, ou outra pessoa
    expect((await abrir(doIp[0].id, c.joana)).statusCode).toBe(404);
    expect((await abrir(doIp[0].id, c.joana, codNorte)).statusCode).toBe(404);
  });

  it('o campo que passa para "Não aparece" sai do portal; a resposta que esperava continua na ficha', async () => {
    await mandar({ campos: { [campo.ramais]: 'trocar a recepção' } });
    const antes = (await c.s.get('/atendimento/opcoes')).json().campos.find((x: any) => x.id === campo.ramais);
    const r = await c.s.put(`/atendimento/campos/${campo.ramais}`, { ...antes, modoNoPortal: 'oculto', noPortal: false });
    expect(r.statusCode, r.body).toBe(200);
    // a aba aberta desde o 2.6.3 ainda manda o "só se está feito", que saiu: grava, e o campo fica sem escolha (não aparece)
    const velha = await c.s.put(`/atendimento/campos/${campo.ramais}`, { ...antes, modoNoPortal: 'feito', noPortal: false });
    expect(velha.statusCode, velha.body).toBe(200);
    expect(velha.json()).toMatchObject({ modoNoPortal: null, noPortal: false });
    expect((await minha())[0].campos.map((x: any) => x.id)).not.toContain(campo.ramais);
    expect(await respostaDe(campo.ramais)).toMatchObject({ valor: 'trocar a recepção' });
    // e o portal não aceita resposta nova para ele
    expect((await mandar({ campos: { [campo.ramais]: 'outra' } })).statusCode).toBe(400);
    await descartar((await respostaDe(campo.ramais))!.id);
    await c.s.put(`/atendimento/campos/${campo.ramais}`, { ...antes, modoNoPortal: 'preenche' });
  });

  it('"Não aparece" (2.6.4): nem o nome do campo vai para o portal, e o cliente não manda resposta nem abre o arquivo; no card da equipe, tudo igual', async () => {
    const opcoes = (await c.s.get('/atendimento/opcoes')).json().campos as any[];
    const escondidos = [campo.senha, campo.ip, campo.tarefas].map((id) => opcoes.find((x) => x.id === id));
    const antes = await ficha(c.s);
    for (const f of escondidos) {
      const r = await c.s.put(`/atendimento/campos/${f.id}`, { ...f, modoNoPortal: 'oculto' });
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json()).toMatchObject({ modoNoPortal: 'oculto', noPortal: false });
    }
    const doCliente = await c.maria.get('/portal/implantacao');
    expect(doCliente.body).not.toMatch(/"Senha do PABX"|"IP do ambiente"|10\.0\.0\.5|"URA configurada"|"Fila da recepção"/);
    // o resto da implantação continua
    expect(doCliente.json().items[0].fases.flatMap((f: any) => f.itens.map((i: any) => i.nome))).toEqual(expect.arrayContaining(['Ramais e nomes', 'Operadora atual']));
    const recusa = await mandar({ campos: { [campo.ip]: '10.0.0.9' } });
    expect(recusa.statusCode).toBe(400);
    expect(recusa.body).not.toContain('IP do ambiente');
    const arquivo = antes.anexosDosCampos.find((a) => a.campoId === campo.ip)!.id;
    expect((await c.maria.get(`/portal/implantacao/${cod}/arquivos/${arquivo}`)).statusCode).toBe(404);
    // para a equipe, o campo, o arquivo e a conta das partes continuam
    const agora = await ficha(c.s);
    expect(agora.partes).toEqual(antes.partes);
    expect(agora.campos).toEqual(antes.campos);
    expect(agora.anexosDosCampos.some((a) => a.id === arquivo)).toBe(true);
    for (const f of escondidos) await c.s.put(`/atendimento/campos/${f.id}`, f);
    expect((await c.maria.get('/portal/implantacao')).body).toMatch(/"IP do ambiente"/);
  });

  it('o "Checklist na Implantação" de um campo que não aparece também não aparece: o nome dele é o do campo (2.6.4)', async () => {
    const ramais = (await c.s.get('/atendimento/opcoes')).json().campos.find((x: any) => x.id === campo.ramais);
    const ligar = (sim: boolean) => c.s.post(`/atendimento/campos/${campo.ramais}/checklist-na-implantacao`, { ligar: sim });
    expect((await ligar(true)).statusCode).toBe(200);
    expect((await c.maria.get('/portal/implantacao')).body).toContain('Ramais e nomes (implantação)');
    expect((await c.s.put(`/atendimento/campos/${campo.ramais}`, { ...ramais, modoNoPortal: 'oculto' })).statusCode).toBe(200);
    expect((await c.maria.get('/portal/implantacao')).body).not.toContain('Ramais e nomes');
    // no card da equipe, o checklist continua com os itens
    expect(JSON.stringify((await ficha(c.s)).partes)).toContain('Implantação');
    await c.s.put(`/atendimento/campos/${campo.ramais}`, ramais);
    expect((await ligar(false)).statusCode).toBe(200);
    expect((await c.maria.get('/portal/implantacao')).body).toContain('Ramais e nomes');
  });

  it('duas pessoas do cliente no mesmo campo: uma resposta só, com os arquivos das duas', async () => {
    await c.operador.post(`/portal-admin/clientes/${c.aurora}/acessos`, { nome: 'Paulo Lima', login: 'paulo@aurora.com.br', senha: 'Aurora2026!' });
    const paulo = new Cliente(app);
    await paulo.entrar('paulo@aurora.com.br', 'Aurora2026!');
    await mandar({ arquivos: [{ campoId: campo.planilha, fileName: 'da-maria.csv', conteudo: CSV }] });
    await mandar({ arquivos: [{ campoId: campo.planilha, fileName: 'do-paulo.csv', conteudo: CSV }] }, paulo);
    const resp = (await respostaDe(campo.planilha))!;
    expect(resp.arquivos.map((a) => a.nome)).toEqual(['da-maria.csv', 'do-paulo.csv']);
    expect(resp.por).toBe('Paulo Lima (Clínica Aurora)');
    await descartar(resp.id);
  });

  it('encerrado: o portal recusa; a equipe ainda decide o que esperava', async () => {
    await mandar({ campos: { [campo.ramais]: 'antes de encerrar' } });
    const fechado = imp.etapas.find((e) => e.nome === 'Implantado')!.id;
    await app.db.update(tickets).set({ stageId: fechado, closedAt: new Date() }).where(eq(tickets.code, cod));
    const r = await mandar({ campos: { [campo.ramais]: 'depois' } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/já foi concluída/);
    const resp = (await respostaDe(campo.ramais))!;
    expect((await aprovar(resp.id)).statusCode).toBe(200);
  });
});

describe('as sugestões do Chamado ligado (2.6.3)', () => {
  it('pelo começo do código ou pelo nome, do mais novo, 10 por vez; só dos painéis que a pessoa vê', async () => {
    const r = await c.s.get(`/atendimento/sugestoes-de-chamado?q=${encodeURIComponent('imp')}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().itens.map((x: any) => x.codigo)).toEqual([codNorte, cod]);
    expect(r.json().itens[0]).toMatchObject({ titulo: 'Distribuidora Norte — LinePBX', cliente: { nome: 'Distribuidora Norte' } });
    expect(r.json().temMais).toBe(false);
    const porNome = (await c.s.get(`/atendimento/sugestoes-de-chamado?q=${encodeURIComponent('aurora')}`)).json();
    expect(porNome.itens.map((x: any) => x.codigo)).toEqual([cod]);
    // quem não vê os chamados não recebe sugestão
    const papeis = (await c.s.get('/admin/roles')).json() as Array<{ id: string; name: string }>;
    const papel = papeis.find((p) => p.name === 'Só cadastro') ?? (await c.s.post('/admin/roles', { name: 'Só cadastro', permissions: ['records.read'] })).json() as { id: string };
    await c.s.post('/admin/users', { name: 'Só Cadastro', email: 'cadastro@gestor.local', password: 'SenhaDeTeste!123', roleId: papel.id });
    const so = new (c.s.constructor as any)(app);
    await so.login('cadastro@gestor.local', 'SenhaDeTeste!123');
    expect((await so.get('/atendimento/sugestoes-de-chamado?q=imp')).statusCode).toBe(403);
  });
});
