/**
 * O aviso do portal pelo WhatsApp oficial (Patch 2.6.6, decisão 0081): o pedido do Luan, em 30/12 — "eu vou criar um template só
 * para aviso (…) acesse o link abaixo e você será direcionado para a novidade". As contas que a tela, o servidor e a prévia fazem
 * igual: o que vai em cada variável do modelo, o link do aviso (no texto ou no botão) e a mensagem como ela chega.
 */
import { describe, expect, it } from 'vitest';
import {
  caminhoDoAviso, levaOLink, mensagemDoAvisoPeloModelo, MODELO_SUGERIDO, parametrosDoAviso, primeiroNome, problemaDoAvisoPeloModelo, valoresSugeridosNoAviso, variavelNoBotao,
} from './avisos-whatsapp.js';
import { textoDoModelo, type ModeloDoLineChat } from './atendimento.js';
import { AvisoDoPortalGravarSchema, TestarAvisoSchema } from './portal.js';

const LINK = 'https://gestao.exemplo.com.br/portal/aviso/k3mf8wq2tzan';
const base: ModeloDoLineChat = { id: 'm1', nome: 'Aviso Ingline', texto: '', cabecalho: null, rodape: null, variaveis: [], botoes: [], tipoArquivo: 'UNDEFINED', categoria: 'Utilidade' };
/** O modelo do pedido: o link no meio do texto (a Meta não aceita terminar com variável). */
const noTexto: ModeloDoLineChat = { ...base, texto: 'Prezado cliente, temos um aviso para você.\n\nAcesse o link abaixo:\n[LINK]\n\nEquipe Ingline', variaveis: ['LINK'] };
/** O outro jeito: um botão com o link, e só o fim do endereço muda. */
const noBotao: ModeloDoLineChat = {
  ...base, texto: 'Olá, [Nome]! Temos um aviso para você.', rodape: 'Ingline Systems', cabecalho: 'Aviso', variaveis: ['Nome', 'codigo'],
  botoes: [{ texto: 'Ver o aviso', url: 'https://gestao.exemplo.com.br/portal/aviso/[codigo]' }, { texto: 'Falar com o suporte', url: null }],
};
const valores = { link: LINK, contato: 'Maria Souza', cliente: 'Clínica Aurora', titulo: 'Manutenção no sábado', texto: 'Das 22h às 23h.\nNão é preciso fazer nada.' };

describe('o texto do modelo do LineChat', () => {
  it('as variáveis vêm entre colchetes (e as de antes, entre chaves); a que não tem valor fica como está', () => {
    expect(textoDoModelo('Olá, [Nome]! Veja: [LINK]', { nome: 'Maria', link: LINK })).toBe(`Olá, Maria! Veja: ${LINK}`);
    expect(textoDoModelo('Olá, {{nome}}! [outra]', { nome: 'Maria' })).toBe('Olá, Maria! [outra]');
  });
});

describe('o que vai em cada variável', () => {
  it('o nome da variável diz o que vai nela; a do botão leva o link', () => {
    expect(valoresSugeridosNoAviso(noTexto)).toEqual({ LINK: '{link}' });
    expect(valoresSugeridosNoAviso(noBotao)).toEqual({ Nome: '{nome}', codigo: '{link}' });
    const muitas = { ...base, texto: '[contato] [empresa] [título] [aviso] [endereço] [p9]', variaveis: ['contato', 'empresa', 'título', 'aviso', 'endereço', 'p9'] };
    expect(valoresSugeridosNoAviso(muitas)).toEqual({ contato: '{nome}', empresa: '{cliente}', 'título': '{titulo}', aviso: '{texto}', 'endereço': '{link}', p9: '' });
    // uma variável só, com um nome que não diz nada: é o link (o modelo do Luan só tem ela)
    expect(valoresSugeridosNoAviso({ ...base, texto: 'Veja: [p1].', variaveis: ['p1'] })).toEqual({ p1: '{link}' });
  });

  it('o que a pessoa já tinha escolhido continua, pelo nome da variável', () => {
    expect(valoresSugeridosNoAviso(noBotao, { nome: 'Cliente', outra: 'x' })).toEqual({ Nome: 'Cliente', codigo: '{link}' });
  });
});

describe('o primeiro nome do contato', () => {
  it('é como se chama a pessoa: sem o sobrenome, com o "Dr." e sem as letras todas maiúsculas', () => {
    expect(['Maria Souza', 'MARIA SOUZA', 'maria souza', 'Dr. João Prado', 'DRA ANA LIMA', 'José (Compras)', 'Financeiro - Matriz', ' ', 'TI', "D'Ávila Costa"].map(primeiroNome))
      .toEqual(['Maria', 'Maria', 'Maria', 'Dr. João', 'Dra Ana', 'José', 'Financeiro', '', 'TI', "D'Ávila"]);
  });
});

describe('o modelo pronto para cadastrar no LineChat', () => {
  it('chama a pessoa pelo nome, diz o assunto e leva o link; o sistema preenche os três, e ele não termina em variável', () => {
    const m = { ...base, texto: MODELO_SUGERIDO, variaveis: ['NOME', 'TITULO', 'LINK'] };
    const v = valoresSugeridosNoAviso(m);
    expect(v).toEqual({ NOME: '{nome}', TITULO: '{titulo}', LINK: '{link}' });
    expect(problemaDoAvisoPeloModelo(m, v, LINK)).toBeNull();
    expect(mensagemDoAvisoPeloModelo(m, v, valores).texto).toBe(`Olá, Maria! Tudo bem? 😊

Aqui é a equipe da Ingline. Passando para te deixar por dentro de algo importante:

📢 *Manutenção no sábado*

Preparamos uma página no portal do cliente contando tudo direitinho. É só tocar no link:
${LINK}

Se ainda não tem acesso ao portal, ou se ficou alguma dúvida, responda por aqui mesmo. Vai ser um prazer te ajudar!

Um abraço,
Equipe Ingline 💙`);
    expect(MODELO_SUGERIDO).not.toMatch(/^\s*\*?\[|\]\*?\s*$/);
  });
});

describe('a mensagem de cada pessoa', () => {
  it('o link no texto, com o nome, a empresa, o título e o texto do aviso onde a pessoa pôs', () => {
    expect(parametrosDoAviso(noTexto, { LINK: '{link}' }, valores)).toEqual({ LINK: LINK });
    const m = { ...base, texto: '[a] [b] [c] [d]', variaveis: ['a', 'b', 'c', 'd'] };
    expect(parametrosDoAviso(m, { a: '{nome}', b: '{contato}', c: '{cliente}', d: '{titulo}' }, valores)).toEqual({ a: 'Maria', b: 'Maria Souza', c: 'Clínica Aurora', d: 'Manutenção no sábado' });
    expect(parametrosDoAviso(m, { a: '{contato}, da {cliente}', b: '{titulo}', c: '{texto}', d: 'Equipe Ingline' }, valores)).toEqual({
      a: 'Maria Souza, da Clínica Aurora', b: 'Manutenção no sábado',
      // o WhatsApp não aceita quebra de linha dentro de uma variável
      c: 'Das 22h às 23h. · Não é preciso fazer nada.', d: 'Equipe Ingline',
    });
    // sem o texto do aviso, vai o título; sem o contato, nunca vai vazio (o WhatsApp recusa a mensagem inteira)
    expect(parametrosDoAviso(m, { a: '{contato}', b: '{texto}', c: '{titulo}', d: '{cliente}' }, { link: LINK, titulo: 'Só o título', texto: null })).toEqual({ a: '-', b: 'Só o título', c: 'Só o título', d: '-' });
  });

  it('no botão vai só o fim do link, o que vem depois da parte fixa do modelo', () => {
    expect(variavelNoBotao(noBotao, 'codigo')).toMatchObject({ texto: 'Ver o aviso' });
    expect(variavelNoBotao(noBotao, 'Nome')).toBeNull();
    expect(parametrosDoAviso(noBotao, { Nome: '{contato}', codigo: '{link}' }, valores)).toEqual({ Nome: 'Maria Souza', codigo: 'k3mf8wq2tzan' });
    // o modelo com só o endereço do sistema no botão também serve
    const curto = { ...noBotao, botoes: [{ texto: 'Ver', url: 'https://gestao.exemplo.com.br/[codigo]' }] };
    expect(parametrosDoAviso(curto, { Nome: '{contato}', codigo: '{link}' }, valores).codigo).toBe('portal/aviso/k3mf8wq2tzan');
  });

  it('a mensagem como ela chega: o cabeçalho, o texto, o rodapé e os botões com o link inteiro', () => {
    expect(mensagemDoAvisoPeloModelo(noTexto, { LINK: '{link}' }, valores)).toEqual({
      cabecalho: null, texto: `Prezado cliente, temos um aviso para você.\n\nAcesse o link abaixo:\n${LINK}\n\nEquipe Ingline`, rodape: null, botoes: [],
    });
    expect(mensagemDoAvisoPeloModelo(noBotao, { Nome: '{contato}', codigo: '{link}' }, valores)).toEqual({
      cabecalho: 'Aviso', texto: 'Olá, Maria Souza! Temos um aviso para você.', rodape: 'Ingline Systems',
      botoes: [{ texto: 'Ver o aviso', url: LINK }, { texto: 'Falar com o suporte', url: null }],
    });
  });
});

describe('o que impede o envio', () => {
  it('a variável sem nada, e o botão que abre outro endereço', () => {
    expect(problemaDoAvisoPeloModelo(noTexto, { LINK: '{link}' }, LINK)).toBeNull();
    expect(problemaDoAvisoPeloModelo(noTexto, {}, LINK)).toBe('Diga o que vai em [LINK].');
    expect(problemaDoAvisoPeloModelo(noTexto, { LINK: '  ' }, LINK)).toBe('Diga o que vai em [LINK].');
    // o nome da variável não liga para maiúscula
    expect(problemaDoAvisoPeloModelo(noTexto, { link: '{link}' }, LINK)).toBeNull();
    const deFora = { ...noBotao, botoes: [{ texto: 'Ver', url: 'https://outro.exemplo.com/a/[codigo]' }] };
    expect(problemaDoAvisoPeloModelo(deFora, { Nome: 'x', codigo: '{link}' }, LINK)).toBe(
      'O botão "Ver" do modelo abre outro endereço (https://outro.exemplo.com/a/). No LineChat, o link dele tem de ser https://gestao.exemplo.com.br/portal/aviso/[codigo].');
  });

  it('o modelo que não leva o link é avisado (a pessoa recebe e não tem onde clicar)', () => {
    expect(levaOLink(noTexto, { LINK: '{link}' })).toBe(true);
    expect(levaOLink(noTexto, { LINK: 'outra coisa' })).toBe(false);
    expect(levaOLink(noBotao, { Nome: '{contato}', codigo: '{link}' })).toBe(true);
    expect(levaOLink({ ...base, texto: 'Sem variável' }, {})).toBe(false);
  });
});

describe('o pedido de publicar e o de testar', () => {
  it('o link do aviso é um endereço curto do portal', () => {
    expect(caminhoDoAviso('k3mf8wq2tzan')).toBe('/portal/aviso/k3mf8wq2tzan');
  });

  it('o aviso leva a notícia (ou o tutorial) do link e o que foi escolhido para o WhatsApp', () => {
    const simples = AvisoDoPortalGravarSchema.parse({ titulo: 'Manutenção no sábado' });
    expect(simples).toMatchObject({ artigoId: null, whatsapp: null });
    const cheio = AvisoDoPortalGravarSchema.parse({ titulo: 'Manutenção no sábado', artigoId: 'a1', mandarWhatsapp: true, whatsapp: { numero: '(71) 3034-8350', modeloId: 'm1', variaveis: { LINK: ' {link} ' } } });
    expect(cheio).toMatchObject({ artigoId: 'a1', whatsapp: { numero: '557130348350', modeloId: 'm1', variaveis: { LINK: '{link}' } } });
    const semNumero = AvisoDoPortalGravarSchema.safeParse({ titulo: 'Manutenção no sábado', whatsapp: { numero: '', modeloId: 'm1' } });
    expect(semNumero.success ? '' : semNumero.error.issues[0]!.message).toBe('Escolha o número que manda o aviso.');
    const semModelo = AvisoDoPortalGravarSchema.safeParse({ titulo: 'Manutenção no sábado', whatsapp: { numero: '(71) 3034-8350', modeloId: '' } });
    expect(semModelo.success ? '' : semModelo.error.issues[0]!.message).toBe('Escolha o modelo da mensagem.');
  });

  it('o teste pede o aviso, o modelo e um WhatsApp de verdade', () => {
    const pedido = { titulo: 'Manutenção no sábado', whatsapp: { numero: '(71) 3034-8350', modeloId: 'm1', variaveis: { LINK: '{link}' } }, para: '(71) 99999-0000' };
    expect(TestarAvisoSchema.parse(pedido)).toMatchObject({ para: '5571999990000', tom: 'info', texto: null, artigoId: null });
    const ruim = TestarAvisoSchema.safeParse({ ...pedido, para: '123' });
    expect(ruim.success ? '' : ruim.error.issues[0]!.message).toBe('Digite um WhatsApp válido: DDD + número, como (71) 99999-0000.');
  });
});
