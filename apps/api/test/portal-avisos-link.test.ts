/**
 * Patch 2.6.6 (decisão 0081) — o aviso pelo WhatsApp oficial e a página do aviso no portal. O pedido do Luan (30/12): "eu vou criar
 * um template só para aviso (…) acesse o link abaixo e você será direcionado para a novidade" e "eu quero que abra o login, e a
 * pessoa logue se for necessário, porque o aviso vai estar dentro do portal como se fosse um blog".
 *
 * As contas (o que vai em cada variável, o link no texto ou no botão) estão em `packages/shared/src/avisos-whatsapp.test.ts`. Aqui:
 * o que a tela lê do LineChat para escolher, o que o servidor recusa, o teste para um número só, a página do aviso (com login) e a
 * lista. O LineChat é de mentira: nada sai do servidor.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { clientContacts, newId, portalNotices, portalUsers, subscriptions } from '@gestor/db';
import { AVISOS_CHAMADOS_PADRAO, EVENTOS_AVISO_PADRAO } from '@gestor/shared';
import { makeApp, type App } from './helpers.js';
import { Cliente, linechatDeMentira, MODELO_DO_AVISO, montarCenario, type Cenario } from './portal-apoio.js';
import { esperarSegundoPlano } from '../src/services/atendimento/avisos.js';
import { trocarFerramentasWhatsApp } from '../src/services/atendimento/whatsapp.js';

let app: App;
let c: Cenario;
let l: ReturnType<typeof linechatDeMentira>;
/** quem recebeu o link e ainda não entrou */
let semLogin: Cliente;
const recusar = (async () => { throw new Error('os testes não saem do servidor'); }) as unknown as typeof fetch;

const ORIGEM = 'http://localhost:5173';
const PELO_WHATSAPP = { numero: '(71) 3034-8350', modeloId: 'modelo-aviso', variaveis: { LINK: '{link}' } };
const aviso = (o: Record<string, unknown> = {}) => ({ titulo: 'Manutenção no sábado', texto: 'Das 22h às 23h o LinePBX fica fora do ar.', tom: 'manutencao', ...o });
const publicar = async (o: Record<string, unknown> = {}) => {
  const r = await c.operador.post('/portal-admin/avisos', aviso(o));
  expect(r.statusCode, r.body).toBe(201);
  await esperarSegundoPlano();
  return r.json();
};
const daEquipe = async () => (await c.leitor.get('/portal-admin/avisos')).json().items as any[];
const codigoDe = (link: string) => { expect(link).toMatch(/^http:\/\/localhost:5173\/portal\/aviso\/[a-z2-9]{12}$/); return link.split('/').pop()!; };
const ligarWhatsApp = (o: Record<string, unknown> = {}) => c.s.put('/atendimento/ajustes/avisos', {
  ativo: true, url: 'https://api.exemplo.com.br/chat/v1/message/send', usarChaveDoLineChat: false, chave: 'chave-falsa-do-teste',
  // como na produção: pelo modelo, e sem o modelo dos chamados escolhido — o aviso escolhe o dele
  numeroCliente: '(71) 3034-8350', numeroEquipe: '71 99999-0000', envioCliente: 'modelo', modeloCliente: AVISOS_CHAMADOS_PADRAO.modeloCliente, template: null, eventos: EVENTOS_AVISO_PADRAO, ...o,
});
const escrever = async (o: Record<string, unknown>) => {
  const r = await c.operador.post('/portal-admin/tutoriais', { tipo: 'noticia', titulo: 'O LinePBX ganhou o relatório de filas', resumo: 'Veja quem atende mais rápido.', texto: 'Abra **Relatórios › Filas**.', publicar: true, ...o });
  expect(r.statusCode, r.body).toBe(201);
  const { numero } = r.json();
  return (await c.leitor.get(`/portal-admin/tutoriais/${numero}`)).json() as { id: string; numero: number; caminho: string; versao: number };
};

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
  semLogin = new Cliente(app);
  await app.db.insert(clientContacts).values([
    { id: newId(), clientId: c.aurora, name: 'Maria Souza', phone: '5571999990000' },
    { id: newId(), clientId: c.norte, name: 'Joana Prado', phone: '(71) 98888-7777' },
  ]);
});
beforeEach(() => { l = linechatDeMentira(); trocarFerramentasWhatsApp({ fetchFn: l.fetchFn }); });
afterAll(async () => {
  await esperarSegundoPlano();
  trocarFerramentasWhatsApp({ fetchFn: recusar });
  await app.close();
});

describe('o que dá para escolher no Novo aviso', () => {
  it('com o WhatsApp desligado ou sem chave, a tela diz o que falta (e não lê nada)', async () => {
    const r = await c.operador.get('/portal-admin/avisos/whatsapp');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({
      falta: 'O WhatsApp está desligado (Painéis › Ajustes › Avisos e WhatsApp): sem ele, o aviso não vai pelo WhatsApp.', numeros: [], escolha: null, linkDeExemplo: `${ORIGEM}/portal/aviso/exemplo`,
    });
    await ligarWhatsApp({ usarChaveDoLineChat: true, chave: undefined });
    expect((await c.operador.get('/portal-admin/avisos/whatsapp')).json().falta).toBe('Falta a chave do LineChat (Administração › Ajustes › Chamados do LineChat): sem ela, o aviso não vai pelo WhatsApp.');
    expect((await c.leitor.get('/portal-admin/avisos')).json().canais.whatsapp).toMatch(/Falta a chave do LineChat/);
    expect(l.lidas).toEqual([]);
  });

  it('os números oficiais ligados no LineChat, com os modelos aprovados de cada um; o que está em análise é dito', async () => {
    const ligado = await ligarWhatsApp();
    expect(ligado.statusCode, ligado.body).toBe(200);
    // pronto, mesmo sem o modelo dos chamados escolhido nos Ajustes: o aviso usa o dele
    expect((await c.leitor.get('/portal-admin/avisos')).json().canais.whatsapp).toBeNull();
    l.canais.push({ id: 'canal-2', active: true, type: 'DIALOG360_WHATSAPP', number: '557133334444' });
    l.modelos['canal-2'] = [{ ...MODELO_DO_AVISO, id: 'outro', name: 'Outro' }];
    const r = (await c.operador.get('/portal-admin/avisos/whatsapp')).json();
    expect(r.falta).toBeNull();
    // o não oficial (o da equipe) e o desligado não entram
    expect(r.numeros.map((n: any) => [n.numero, n.modelos.map((m: any) => m.nome), n.naoAprovados])).toEqual([
      ['557130348350', ['Aviso Ingline'], [{ nome: 'Aviso novo', situacao: 'em análise no WhatsApp' }]],
      ['557133334444', ['Outro'], []],
    ]);
    expect(r.numeros[0].modelos[0]).toMatchObject({ id: 'modelo-aviso', variaveis: ['LINK'], categoria: 'Utilidade', texto: MODELO_DO_AVISO.text });
    expect((await c.leitor.get('/portal-admin/avisos/whatsapp')).statusCode).toBe(403);
  });

  it('o LineChat fora do ar: a tela diz o motivo, e não um erro qualquer', async () => {
    l.foraDoAr = true;
    const r = await c.operador.get('/portal-admin/avisos/whatsapp');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ falta: expect.stringMatching(/Não consegui ler os canais do LineChat: O LineChat respondeu 503/), numeros: [] });
  });
});

describe('publicar pelo WhatsApp oficial', () => {
  it('sem o número, o modelo ou o que vai na variável, nada é publicado', async () => {
    const erro = async (whatsapp: unknown) => {
      const r = await c.operador.post('/portal-admin/avisos', aviso({ titulo: 'Não sai', mandarWhatsapp: true, whatsapp }));
      expect(r.statusCode, r.body).toBe(400);
      return r.json().error as string;
    };
    expect(await erro(null)).toBe('Escolha o número e o modelo da mensagem do WhatsApp.');
    expect(await erro({ ...PELO_WHATSAPP, numero: '71 99999-0000' })).toBe('O número (71) 99999-0000 não está entre os oficiais ligados no LineChat.');
    expect(await erro({ ...PELO_WHATSAPP, modeloId: 'modelo-novo' })).toBe('O modelo escolhido não está entre os aprovados do número (71) 3034-8350.');
    expect(await erro({ ...PELO_WHATSAPP, variaveis: {} })).toBe('Diga o que vai em [LINK].');
    l.modelos['canal-oficial'] = [{ ...MODELO_DO_AVISO, text: 'Temos um aviso.', params: [{ name: '[codigo]', location: 'BUTTON' }], interactives: [{ order: 1, type: 'URL', text: 'Ver', url: 'https://outro.exemplo.com/[codigo]' }] }];
    expect(await erro({ ...PELO_WHATSAPP, variaveis: { codigo: '{link}' } })).toMatch(/O botão "Ver" do modelo abre outro endereço/);
    expect((await daEquipe()).some((a) => a.titulo === 'Não sai')).toBe(false);
    expect(l.enviadas).toEqual([]);
  });

  it('vai a cada pessoa com acesso ao portal pelo número e pelo modelo escolhidos, com o link do aviso; a conversa só aparece no LineChat se a pessoa responder', async () => {
    l.recusa = '5571988887777';
    const a = await publicar({ titulo: 'Relatório novo no LinePBX', mandarWhatsapp: true, whatsapp: PELO_WHATSAPP });
    codigoDe(a.link);
    expect(l.enviadas.map((e) => e.corpo.to).sort()).toEqual(['5571988887777', '5571999990000']);
    expect(l.enviadas[0]).toEqual({
      url: 'https://api.exemplo.com.br/chat/v1/message/send-sync',
      corpo: { from: '557130348350', to: expect.any(String), body: { templateId: 'modelo-aviso', parameters: { LINK: a.link } }, options: { hiddenSession: true } },
    });
    const guardado = (await daEquipe()).find((x) => x.id === a.id);
    expect(guardado).toMatchObject({ link: a.link, whatsapp: { numero: '557130348350', modelo: 'Aviso Ingline' }, artigo: null });
    expect(guardado.envio.whatsapp).toEqual({ total: 2, enviados: 1, falhas: [{ para: '5571988887777', erro: 'O WhatsApp não mandou: Message undeliverable.' }] });
    // o próximo aviso já vem com a mesma escolha
    expect((await c.operador.get('/portal-admin/avisos/whatsapp')).json().escolha).toEqual({ numero: '557130348350', modeloId: 'modelo-aviso', variaveis: { LINK: '{link}' } });
  });

  it('o nome de cada pessoa, a empresa, o título e o texto do aviso vão nas variáveis; no botão, só o fim do link', async () => {
    l.modelos['canal-oficial'] = [{
      ...MODELO_DO_AVISO, id: 'completo', name: 'Completo', text: 'Olá, [Nome], da [Empresa]! [Aviso]', params: [{ name: '[Nome]' }, { name: '[Empresa]' }, { name: '[Aviso]' }, { name: '[codigo]', location: 'BUTTON' }],
      interactives: [{ order: 1, type: 'URL', text: 'Ver o aviso', url: `${ORIGEM}/portal/aviso/[codigo]` }],
    }];
    const a = await publicar({
      titulo: 'Sua visita técnica', texto: 'Quinta, às 10h.\nO Bruno vai.', publico: 'clientes', clientes: [c.aurora], mandarWhatsapp: true,
      whatsapp: { numero: '557130348350', modeloId: 'completo', variaveis: { Nome: '{contato}', Empresa: '{cliente}', Aviso: '{titulo}: {texto}', codigo: '{link}' } },
    });
    expect(l.enviadas.map((e) => e.corpo.body)).toEqual([{
      templateId: 'completo', parameters: { Nome: 'Maria Souza', Empresa: 'Clínica Aurora', Aviso: 'Sua visita técnica: Quinta, às 10h. · O Bruno vai.', codigo: codigoDe(a.link) },
    }]);
  });
});

describe('o envio para muita gente', () => {
  it('enquanto manda, guarda até onde foi: a lista mostra "10 de 16", e um reinício no meio não perde a conta', async () => {
    const id = (await c.s.post('/clients', { tradeName: 'Rede Sol', legalName: 'Rede Sol LTDA', cnpj: '44.555.666/0001-81' })).json().id as string;
    await app.db.insert(subscriptions).values({ id: newId(), clientId: id, productId: c.ids.linechat, activatedAt: new Date('2025-01-01') });
    const gente = Array.from({ length: 16 }, (_, i) => ({ id: newId(), clientId: id, name: `Pessoa ${i}`, phone: `55719888800${String(i).padStart(2, '0')}` }));
    await app.db.insert(clientContacts).values(gente);
    await app.db.insert(portalUsers).values(gente.map((x, i) => ({ id: newId(), clientId: id, name: x.name, login: `pessoa.${i}`, contactId: x.id, passwordHash: 'de-mentira' })));
    const noBanco = async () => {
      const [a] = await app.db.select({ d: portalNotices.deliveries }).from(portalNotices).where(eq(portalNotices.title, 'Para a rede inteira'));
      return a?.d as { whatsapp: { enviados: number; total: number } | null; terminouEm: string | null } | null | undefined;
    };
    // a última mensagem espera o banco mostrar o que já foi (e, sem isso, desiste depois de um segundo)
    let noMeio: Awaited<ReturnType<typeof noBanco>> = null;
    let juntas = 0; let maisJuntas = 0;
    trocarFerramentasWhatsApp({
      fetchFn: (async (url: string, init?: RequestInit) => {
        if (init?.method !== 'POST') return l.fetchFn(url, init);
        maisJuntas = Math.max(maisJuntas, ++juntas);
        const r = await l.fetchFn(url, init);
        if (l.enviadas.length === 16) for (let i = 0; i < 40 && !noMeio?.whatsapp; i++) { noMeio = await noBanco(); await new Promise((ok) => setTimeout(ok, 25)); }
        else await new Promise((ok) => setTimeout(ok, 5));
        juntas--;
        return r;
      }) as unknown as typeof fetch,
    });
    await publicar({ titulo: 'Para a rede inteira', publico: 'clientes', clientes: [id], mandarWhatsapp: true, whatsapp: PELO_WHATSAPP });
    expect(noMeio).toMatchObject({ whatsapp: { total: 16, enviados: 10 }, terminouEm: null });
    expect(await noBanco()).toMatchObject({ whatsapp: { total: 16, enviados: 16, falhas: [] }, terminouEm: expect.any(String) });
    // saem de cinco em cinco: a base inteira vai em segundos, e não uma por uma
    expect(maisJuntas).toBe(5);
  });
});

describe('mandar um teste', () => {
  it('sai para um número só, com um link que abre; não aparece no portal nem na lista', async () => {
    const antes = (await daEquipe()).length;
    const pedido = { ...aviso({ titulo: 'Ainda escrevendo' }), whatsapp: PELO_WHATSAPP, para: '(71) 97777-6666' };
    expect((await c.leitor.post('/portal-admin/avisos/testar', pedido)).statusCode).toBe(403);
    expect((await c.operador.post('/portal-admin/avisos/testar', { ...pedido, para: '123' })).statusCode).toBe(400);
    const r = await c.operador.post('/portal-admin/avisos/testar', pedido);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ ok: true, mensagem: 'Mandado com o modelo aprovado (o WhatsApp confirmou o envio).', link: expect.any(String) });
    expect(l.enviadas.map((e) => [e.corpo.to, e.corpo.body.parameters.LINK])).toEqual([['5571977776666', r.json().link]]);

    expect(await daEquipe()).toHaveLength(antes);
    expect((await c.maria.get('/portal/avisos')).json().items.map((a: any) => a.titulo)).not.toContain('Ainda escrevendo');
    // o link do teste abre para a equipe (o login do Gestor); para o cliente, ele não existe
    const doTeste = codigoDe(r.json().link);
    expect((await c.equipe.get(`/portal/avisos/${doTeste}`)).json()).toMatchObject({ titulo: 'Ainda escrevendo', teste: true, situacao: 'no_ar' });
    expect((await c.maria.get(`/portal/avisos/${doTeste}`)).statusCode).toBe(404);
    expect((await c.equipe.get('/portal/avisos/todos')).json().items.map((a: any) => a.titulo)).not.toContain('Ainda escrevendo');
    expect((await c.s.get('/admin/audit?pageSize=10')).body).toContain('Mandou um teste do aviso \\"Ainda escrevendo\\" para (71) 97777-6666');

    // o WhatsApp não entregou: a tela diz por quê
    l.recusa = '5571977776666';
    expect((await c.operador.post('/portal-admin/avisos/testar', pedido)).json()).toMatchObject({ ok: false, mensagem: 'O WhatsApp não mandou: Message undeliverable.' });
  });
});

describe('a página do aviso no portal', () => {
  it('pede login; quem entra vê o aviso da empresa dele, e o de outra não existe para ele', async () => {
    const a = await publicar({ titulo: 'Só para a Aurora', publico: 'clientes', clientes: [c.aurora] });
    const codigo = codigoDe(a.link);
    expect((await semLogin.get(`/portal/avisos/${codigo}`)).statusCode).toBe(401);
    const r = await c.maria.get(`/portal/avisos/${codigo}`);
    expect(r.statusCode, r.body).toBe(200);
    // nada de para quem foi, de quem publicou nem do envio
    expect(r.json()).toEqual({
      id: a.id, titulo: 'Só para a Aurora', texto: 'Das 22h às 23h o LinePBX fica fora do ar.', tom: 'manutencao', desde: expect.any(String), fim: null, artigo: null, soSupervisores: false,
      caminho: `/portal/aviso/${codigo}`, situacao: 'no_ar', teste: false,
    });
    const outra = await c.joana.get(`/portal/avisos/${codigo}`);
    expect(outra.statusCode).toBe(404);
    expect(outra.json().error).toBe('Este aviso saiu do ar ou não é para o seu acesso.');
    // a equipe, com o login do Gestor, vê todos; e o código que não existe não diz nada
    expect((await c.equipe.get(`/portal/avisos/${codigo}`)).statusCode).toBe(200);
    expect((await c.maria.get('/portal/avisos/aaaaaaaaaaaa')).json().error).toBe('Este aviso saiu do ar ou não é para o seu acesso.');
    // cada aviso tem o seu link
    expect((await publicar({ titulo: 'Outro' })).link).not.toBe(a.link);
  });

  it('corrigido, o link é o mesmo e mostra o texto novo; encerrado, abre e diz; na lixeira, saiu do ar', async () => {
    const a = await publicar({ titulo: 'LineChat instável', tom: 'atencao' });
    const pagina = () => c.maria.get(`/portal/avisos/${codigoDe(a.link)}`);
    const corrigido = await c.operador.put(`/portal-admin/avisos/${a.id}`, aviso({ titulo: 'LineChat normalizado', tom: 'resolvido' }));
    expect(corrigido.json().link).toBe(a.link);
    expect((await pagina()).json()).toMatchObject({ titulo: 'LineChat normalizado', situacao: 'no_ar' });
    await c.operador.post(`/portal-admin/avisos/${a.id}/encerrar`);
    expect((await pagina()).json()).toMatchObject({ titulo: 'LineChat normalizado', situacao: 'encerrado' });
    await c.operador.del(`/portal-admin/avisos/${a.id}`);
    expect((await pagina()).statusCode).toBe(404);
  });

  it('com uma novidade ligada, a página do aviso e a faixa levam a ela', async () => {
    const n = await escrever({});
    const outra = await escrever({ titulo: 'Outra novidade' });
    const a = await publicar({ titulo: 'Relatório de filas', texto: null, tom: 'info', artigoId: n.id });
    expect(a.artigo).toEqual({ id: n.id, tipo: 'noticia', titulo: 'O LinePBX ganhou o relatório de filas', caminho: n.caminho, noAr: true, soSupervisores: false });
    const leva = { tipo: 'noticia', titulo: 'O LinePBX ganhou o relatório de filas', caminho: n.caminho };
    expect((await c.maria.get(`/portal/avisos/${codigoDe(a.link)}`)).json()).toMatchObject({ titulo: 'Relatório de filas', texto: null, artigo: leva });
    expect((await c.maria.get('/portal/avisos')).json().items.find((x: any) => x.id === a.id)).toMatchObject({ artigo: leva, caminho: `/portal/aviso/${codigoDe(a.link)}` });
    // corrigir troca o que o link abre
    const trocado = await c.operador.put(`/portal-admin/avisos/${a.id}`, aviso({ titulo: 'Relatório de filas', texto: null, artigoId: outra.id }));
    expect(trocado.json().artigo).toMatchObject({ id: outra.id });
    expect((await c.maria.get(`/portal/avisos/${codigoDe(a.link)}`)).json().artigo.titulo).toBe('Outra novidade');
  });

  it('a novidade que não está publicada não entra no aviso; a que saiu do ar depois deixa a página só com o aviso', async () => {
    const rascunho = await escrever({ titulo: 'Ainda não', publicar: false });
    const erro = await c.operador.post('/portal-admin/avisos', aviso({ artigoId: rascunho.id }));
    expect(erro.statusCode).toBe(400);
    expect(erro.json().error).toBe('A novidade escolhida não está publicada no portal.');
    expect((await c.operador.post('/portal-admin/avisos', aviso({ artigoId: 'nao-existe' }))).statusCode).toBe(400);

    const n = await escrever({ titulo: 'Vai sair do ar' });
    const a = await publicar({ titulo: 'Com novidade', artigoId: n.id });
    await c.operador.put(`/portal-admin/tutoriais/${n.numero}`, { tipo: 'noticia', titulo: 'Vai sair do ar', texto: 'x', publicar: false, versao: n.versao });
    expect((await c.maria.get(`/portal/avisos/${codigoDe(a.link)}`)).json()).toMatchObject({ titulo: 'Com novidade', artigo: null });
    expect((await c.maria.get('/portal/avisos')).json().items.find((x: any) => x.id === a.id).artigo).toBeNull();
    // a equipe vê que ela saiu do ar, e corrigir o aviso continua dando
    expect((await daEquipe()).find((x) => x.id === a.id).artigo).toMatchObject({ id: n.id, noAr: false });
    expect((await c.operador.put(`/portal-admin/avisos/${a.id}`, aviso({ titulo: 'Com novidade, corrigido', artigoId: n.id }))).statusCode).toBe(200);
  });

  it('a lista dos avisos, como um blog: os da empresa, do mais novo ao mais antigo, com os encerrados', async () => {
    await app.db.update(portalNotices).set({ deletedAt: new Date() });
    const dias = (n: number) => new Date(Date.now() - n * 86_400_000);
    const um = await publicar({ titulo: 'O mais antigo' });
    const dois = await publicar({ titulo: 'O do meio, encerrado' });
    await publicar({ titulo: 'O mais novo' });
    await publicar({ titulo: 'De outra empresa', publico: 'clientes', clientes: [c.norte] });
    const lixo = await publicar({ titulo: 'Na lixeira' });
    await app.db.update(portalNotices).set({ startsAt: dias(9) }).where(eq(portalNotices.id, um.id));
    await app.db.update(portalNotices).set({ startsAt: dias(3) }).where(eq(portalNotices.id, dois.id));
    await c.operador.post(`/portal-admin/avisos/${dois.id}/encerrar`);
    await c.operador.del(`/portal-admin/avisos/${lixo.id}`);
    expect((await semLogin.get('/portal/avisos/todos')).statusCode).toBe(401);
    const daMaria = (await c.maria.get('/portal/avisos/todos')).json().items as any[];
    expect(daMaria.map((a) => [a.titulo, a.situacao])).toEqual([['O mais novo', 'no_ar'], ['O do meio, encerrado', 'encerrado'], ['O mais antigo', 'no_ar']]);
    expect(daMaria[2].caminho).toBe(`/portal/aviso/${codigoDe(um.link)}`);
    // a equipe, olhando o portal, vê os de todo mundo
    expect((await c.equipe.get('/portal/avisos/todos')).json().items).toHaveLength(4);
  });

  it('cada linha tem um código só dela (o banco não aceita repetido)', async () => {
    const [um] = await app.db.select().from(portalNotices).limit(1);
    await expect(app.db.insert(portalNotices).values({ id: newId(), title: 'x', linkCode: um!.linkCode })).rejects.toThrow();
    const linhas = await app.db.select({ codigo: portalNotices.linkCode }).from(portalNotices);
    expect(new Set(linhas.map((x) => x.codigo)).size).toBe(linhas.length);
  });
});
