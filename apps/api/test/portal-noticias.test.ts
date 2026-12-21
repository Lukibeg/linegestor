/**
 * 08/12 — as notícias do portal: o feed do Início, no lugar do "Em destaque" dos tutoriais (o Luan: "uma espécie de feed de
 * notícias que a gente vai publicando como atualizações, alguma notícia ou matéria").
 *
 * A notícia é o mesmo texto do tutorial (o editor, os prints, o vídeo, quem vê, o rascunho, a lixeira), com o tipo `noticia`:
 * não entra na lista nem na busca dos tutoriais, nem no "Isso resolveu?". A capa no feed é a primeira imagem do texto.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, type App, type Session } from './helpers.js';
import { montarCenario, type Cenario } from './portal-apoio.js';

let app: App;
let c: Cenario;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function subirImagem(quem: Session, nome: string) {
  const limite = `----gestor${Math.random().toString(16).slice(2)}`;
  const corpo = Buffer.concat([
    Buffer.from(`--${limite}\r\nContent-Disposition: form-data; name="arquivo"; filename="${nome}"\r\nContent-Type: image/png\r\n\r\n`),
    PNG,
    Buffer.from(`\r\n--${limite}--\r\n`),
  ]);
  return app.inject({ method: 'POST', url: '/api/portal-admin/arquivos?tipo=imagem', payload: corpo, headers: { cookie: quem.cookie, 'content-type': `multipart/form-data; boundary=${limite}` } });
}

const noticia = (o: Record<string, unknown> = {}) => ({
  tipo: 'noticia', titulo: 'O relatório chegou aos Meus chamados', resumo: 'Agora você vê os chamados da sua empresa por mês, por assunto e por tipo.',
  texto: 'Em Meus chamados, a aba Relatório mostra os chamados no tempo.', publicar: true, ...o,
});
/** os números das notícias, na ordem em que foram criadas */
const n = { primeira: 0, geral: 0, pbx: 0, chat: 0, rascunho: 0 };
let capa = '';

beforeAll(async () => {
  app = await makeApp();
  c = await montarCenario(app);
});
afterAll(async () => { await app.close(); });

describe('a equipe escreve a notícia', () => {
  it('como escreve o tutorial: o rascunho o cliente não vê; publicada, entra no feed com a primeira imagem do texto como capa', async () => {
    const img = await subirImagem(c.operador, 'relatorio.png');
    expect(img.statusCode, img.body).toBe(201);
    capa = img.json().id;
    const r = await c.operador.post('/portal-admin/tutoriais', noticia({ publicar: false, texto: `Em Meus chamados, a aba Relatório mostra os chamados no tempo.\n[print:${capa}]` }));
    expect(r.statusCode, r.body).toBe(201);
    n.primeira = r.json().numero;
    expect(r.json().caminho).toBe(`/portal/noticias/${n.primeira}-o-relatorio-chegou-aos-meus-chamados`);
    // a lista da equipe separa: as notícias de um lado, os tutoriais do outro
    const noticias = (await c.leitor.get('/portal-admin/tutoriais?tipo=noticia')).json();
    expect(noticias.items.map((x: any) => [x.numero, x.tipo, x.situacao])).toEqual([[n.primeira, 'noticia', 'rascunho']]);
    const tutoriais = (await c.leitor.get('/portal-admin/tutoriais')).json();
    expect(tutoriais.items.map((x: any) => x.numero)).not.toContain(n.primeira);
    expect(tutoriais.items.every((x: any) => x.tipo === 'tutorial')).toBe(true);
    expect((await c.leitor.get(`/portal-admin/tutoriais/${n.primeira}`)).json()).toMatchObject({ tipo: 'noticia', situacao: 'rascunho' });
    // o rascunho o cliente não vê
    expect((await c.maria.get('/portal/noticias')).json().items).toEqual([]);
    expect((await c.maria.get('/portal/inicio')).json().noticias).toEqual([]);
    expect((await c.maria.get(`/portal/noticias/${n.primeira}`)).statusCode).toBe(404);

    const versao = (await c.leitor.get(`/portal-admin/tutoriais/${n.primeira}`)).json().versao;
    const publicada = await c.operador.put(`/portal-admin/tutoriais/${n.primeira}`, noticia({ versao, texto: `Em Meus chamados, a aba Relatório mostra os chamados no tempo.\n[print:${capa}]` }));
    expect(publicada.statusCode, publicada.body).toBe(200);
    const feed = (await c.maria.get('/portal/inicio')).json().noticias;
    expect(feed).toHaveLength(1);
    expect(feed[0]).toMatchObject({
      numero: n.primeira, titulo: 'O relatório chegou aos Meus chamados', resumo: expect.stringContaining('por assunto'),
      caminho: `/portal/noticias/${n.primeira}-o-relatorio-chegou-aos-meus-chamados`, capa: { id: capa, url: `portal/arquivos/${capa}` }, produto: null,
    });
    expect(feed[0].publicadaEm).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const auditoria = (await c.s.get('/admin/audit?pageSize=50')).json().items as Array<{ summary: string }>;
    expect(auditoria.some((a) => a.summary === `Publicou a notícia ${n.primeira} "O relatório chegou aos Meus chamados"`)).toBe(true);
  });

  it('para publicar, o texto (ou um vídeo); quem só lê não escreve', async () => {
    const vazia = await c.operador.post('/portal-admin/tutoriais', noticia({ texto: null, resumo: null }));
    expect(vazia.statusCode).toBe(400);
    expect(vazia.json().error).toBe('Para publicar, escreva o texto da notícia (ou ponha um vídeo).');
    expect((await c.leitor.post('/portal-admin/tutoriais', noticia())).statusCode).toBe(403);
    // o tutorial não vira notícia ao ser corrigido
    const t = (await c.leitor.get(`/portal-admin/tutoriais/${c.numeros.geral}`)).json();
    const corrigido = await c.operador.put(`/portal-admin/tutoriais/${c.numeros.geral}`, { titulo: t.titulo, texto: t.texto, publicar: true, versao: t.versao, tipo: 'noticia' });
    expect(corrigido.statusCode, corrigido.body).toBe(200);
    expect((await c.leitor.get(`/portal-admin/tutoriais/${c.numeros.geral}`)).json().tipo).toBe('tutorial');
  });
});

describe('o feed do cliente', () => {
  it('as mais recentes primeiro, três no Início; todo cliente vê todas, de todos os produtos (2.6.1)', async () => {
    const criar = async (o: Record<string, unknown>) => {
      const r = await c.operador.post('/portal-admin/tutoriais', noticia(o));
      expect(r.statusCode, r.body).toBe(201);
      await new Promise((ok) => setTimeout(ok, 5));
      return r.json().numero as number;
    };
    n.geral = await criar({ titulo: 'Novo horário do suporte no fim de ano', texto: 'Nos dias 24 e 31, o suporte atende até as 14h.' });
    n.pbx = await criar({ titulo: 'LinePBX: a URA ficou mais rápida', texto: 'A atualização de novembro deixou a URA mais rápida.', produtoId: c.ids.linepbx });
    n.chat = await criar({ titulo: 'LineChat: respostas prontas no celular', texto: 'Agora as respostas prontas aparecem no aplicativo.', produtoId: c.ids.linechat });
    n.rascunho = await criar({ titulo: 'Rascunho de uma matéria', publicar: false });

    // 2.6.1: todo cliente vê todas as notícias publicadas, de todos os produtos (é divulgação)
    const daMaria = (await c.maria.get('/portal/noticias')).json().items.map((x: any) => x.numero);
    expect(daMaria).toEqual([n.chat, n.pbx, n.geral, n.primeira]);
    const daJoana = (await c.joana.get('/portal/noticias')).json().items.map((x: any) => x.numero);
    expect(daJoana).toEqual([n.chat, n.pbx, n.geral, n.primeira]);
    expect((await c.joana.get(`/portal/noticias/${n.pbx}`)).statusCode).toBe(200);
    expect((await c.joana.get(`/portal/noticias/${n.rascunho}`)).statusCode).toBe(404);
    // a equipe, com o login do Gestor, vê todas as publicadas
    expect((await c.equipe.get('/portal/noticias')).json().items.map((x: any) => x.numero)).toEqual([n.chat, n.pbx, n.geral, n.primeira]);

    const inicio = (await c.maria.get('/portal/inicio')).json();
    expect(inicio.noticias.map((x: any) => x.numero)).toEqual([n.chat, n.pbx, n.geral]);
    expect(inicio.noticias[1]).toMatchObject({ produto: { id: c.ids.linepbx, nome: 'LinePBX' }, capa: null });
    // o Início não tem mais o "Em destaque"
    expect(inicio).not.toHaveProperty('destaques');
  });

  it('a notícia não é tutorial: fora da lista, da busca, dos novos e do "Isso resolveu?"; o tutorial não abre como notícia', async () => {
    const inicio = (await c.maria.get('/portal/inicio')).json();
    const doFeed = [n.primeira, n.geral, n.pbx, n.chat];
    expect(inicio.recentes.map((x: any) => x.numero).some((x: number) => doFeed.includes(x))).toBe(false);
    expect(inicio.total).toBe(3);
    const lista = (await c.maria.get('/portal/tutoriais')).json().items.map((x: any) => x.numero);
    expect(lista.some((x: number) => doFeed.includes(x))).toBe(false);
    const busca = (await c.maria.get(`/portal/tutoriais?q=${encodeURIComponent('URA rápida')}`)).json().items.map((x: any) => x.numero);
    expect(busca).not.toContain(n.pbx);
    expect((await c.maria.get(`/portal/tutoriais/${n.pbx}`)).statusCode).toBe(404);
    expect((await c.maria.post(`/portal/tutoriais/${n.pbx}/avaliacao`, { resolveu: false })).statusCode).toBe(404);
    expect((await c.maria.get(`/portal/noticias/${c.numeros.linepbx}`)).statusCode).toBe(404);
  });

  it('a matéria inteira: o texto, os arquivos (a capa abre para o cliente) e a visita do cliente conta', async () => {
    const r = await c.maria.get(`/portal/noticias/${n.primeira}-o-relatorio-chegou`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ numero: n.primeira, texto: expect.stringContaining(`[print:${capa}]`), capa: { id: capa }, videoPrincipal: null });
    expect(r.json().arquivos.map((a: any) => [a.id, a.url])).toEqual([[capa, `portal/arquivos/${capa}`]]);
    expect((await c.maria.get(`/portal/arquivos/${capa}`)).statusCode).toBe(200);
    await c.equipe.get(`/portal/noticias/${n.primeira}`);
    expect((await c.leitor.get(`/portal-admin/tutoriais/${n.primeira}`)).json().visualizacoes).toBe(1);
  });

  it('na lixeira, sai do feed na hora (e a lixeira diz que é notícia)', async () => {
    expect((await c.operador.req('DELETE', `/portal-admin/tutoriais/${n.geral}`)).statusCode).toBe(200);
    expect((await c.maria.get('/portal/noticias')).json().items.map((x: any) => x.numero)).toEqual([n.chat, n.pbx, n.primeira]);
    const lixeira = (await c.s.get('/admin/trash')).json() as Array<{ type: string; label: string }>;
    expect(lixeira.find((x) => x.type === 'portalArticle')?.label).toBe(`Notícia ${n.geral} · Novo horário do suporte no fim de ano`);
  });
});
