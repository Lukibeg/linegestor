/**
 * Patch 2.6 — os tópicos dos tutoriais do portal (o Luan, 10/12: "dentro dos produtos tem os tópicos […] no LinePBX tem a parte
 * de equipamento, que é um tópico, uma parte sobre o Omniboard, que é um tópico"). Um nível só, uma lista por produto (o Geral
 * também), na ordem que a equipe escolher. O nome não repete no mesmo produto, nem mudando só a maiúscula ou o acento.
 */
import { describe, expect, it } from 'vitest';
import { chaveDoNomeDoTopico, NOME_SEM_TOPICO, TopicoCriarSchema, TopicoRenomearSchema, TopicosOrdemSchema } from './portal-topicos.js';
import { TutorialGravarSchema } from './portal.js';

describe('o nome do tópico', () => {
  it('a chave ignora a maiúscula, o acento e os espaços a mais', () => {
    expect(chaveDoNomeDoTopico('  Equipamento ')).toBe(chaveDoNomeDoTopico('EQUIPAMENTO'));
    expect(chaveDoNomeDoTopico('équipamento')).toBe(chaveDoNomeDoTopico('Equipamento'));
    expect(chaveDoNomeDoTopico('Linha  de  frente')).toBe('linha de frente');
  });

  it('criar: o nome sem as pontas e com os espaços do meio juntados; curto ou comprido demais, a frase', () => {
    expect(TopicoCriarSchema.parse({ produtoId: null, nome: '  Campanhas  ' })).toEqual({ produtoId: null, nome: 'Campanhas' });
    expect(TopicoCriarSchema.parse({ produtoId: 'p1', nome: 'Linha   de frente' }).nome).toBe('Linha de frente');
    const curto = TopicoCriarSchema.safeParse({ produtoId: null, nome: 'A' });
    expect(curto.success).toBe(false);
    expect(curto.error?.issues[0]?.message).toBe('Escreva o nome do tópico');
    const longo = TopicoCriarSchema.safeParse({ produtoId: null, nome: 'x'.repeat(61) });
    expect(longo.error?.issues[0]?.message).toBe('O nome do tópico vai até 60 letras');
    expect(TopicoRenomearSchema.parse({ nome: ' Supervisão ' }).nome).toBe('Supervisão');
  });

  it('a ordem: a lista dos ids do produto; vazia, não', () => {
    expect(TopicosOrdemSchema.parse({ produtoId: 'p1', ids: ['a', 'b'] }).ids).toEqual(['a', 'b']);
    expect(TopicosOrdemSchema.safeParse({ produtoId: 'p1', ids: [] }).success).toBe(false);
  });

  it('o grupo dos tutoriais sem tópico se chama Outros', () => {
    expect(NOME_SEM_TOPICO).toBe('Outros');
  });
});

describe('o tutorial com o tópico', () => {
  it('o topicoId vai junto; sem o campo, fica como estava (undefined); nulo tira', () => {
    expect(TutorialGravarSchema.parse({ titulo: 'Como transferir', topicoId: 't1' }).topicoId).toBe('t1');
    expect(TutorialGravarSchema.parse({ titulo: 'Como transferir' }).topicoId).toBeUndefined();
    expect(TutorialGravarSchema.parse({ titulo: 'Como transferir', topicoId: null }).topicoId).toBeNull();
  });
});
