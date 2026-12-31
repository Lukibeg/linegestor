/**
 * Patch 2.5 — o portal do cliente novo: as contas que o servidor e a prévia usam iguais.
 *
 * O que o cliente vê de um chamado (a situação, nunca a etapa do Suporte), o que o portal mostra (os ajustes), o chamado que
 * ele abre, o formulário da implantação (os campos marcados "o cliente preenche no portal"), os avisos (para quem valem, a
 * quem vão por e-mail e WhatsApp), o Uso (as buscas e o "Isso resolveu?") e o e-mail de envio.
 */
import { describe, expect, it } from 'vitest';
import { AprovarRespostaSchema, CampoGravarSchema, modoDoCampo, MODOS_NO_PORTAL, TIPOS_QUE_O_CLIENTE_PREENCHE, EVENTOS_AVISO, EVENTOS_AVISO_PADRAO, MODELOS_DOS_AVISOS_PADRAO, NOME_ORIGEM, TIPOS_AVISO, TIPOS_DE_CAMPO_NO_PORTAL, textoDoEvento, variaveisDoAviso, variaveisDesconhecidas, type CampoPersonalizado } from './atendimento.js';
import {
  AJUSTES_PORTAL_PADRAO, ajustesDoPortalCompletos, AvisoDoPortalGravarSchema, avisoValePara, avisoValeParaAPessoa, camposDoPortal, chamadoEmAbertoNoPortal, destinatariosDoAviso,
  EmailAjustesSchema, faltaNoEmail, fasesDaImplantacao, fasesNoPortal, itensDasPartesNoPortal, emailDoAviso, mostraDoPortal, NOME_SITUACAO_NO_PORTAL, PAINEL_DOS_CHAMADOS_DO_PORTAL,
  PortalAbrirChamadoSchema, PortalAjustesSchema, PortalComentarioSchema, PortalRelatorioSchema, caminhoDoAssuntoNoPortal, chamadosDoFiltro, periodoDoRelatorioDoPortal,
  relatorioDosChamadosNoPortal, resumoDasBuscas, situacaoDoAviso, situacaoNoPortal, termoDaBusca, tituloDoFiltro,
  caminhoDaNoticia, caminhoDoArtigo, capaDoTexto, faltaParaPublicarTutorial, TutoriaisListarSchema, TutorialGravarSchema,
  arrumarQuemNoTutorial, tutoriaisNoUso, quandoDosCampos, campoPodeReceber, campoRecebeArquivoDoCliente, PortalCamposSchema, pendentesDoCliente, enderecoDoArquivoNoPortal,
} from './portal.js';
import { partesDoChamado } from './implantacao.js';

describe('a situação que o cliente vê', () => {
  it('nunca a etapa do Suporte: recebido, em atendimento, aguardando você, resolvido ou encerrado', () => {
    expect(situacaoNoPortal({ tipoDaEtapa: 'entrada', temResponsavel: false, esperaDoCliente: false })).toBe('recebido');
    // alguém assumiu ainda na entrada: já está em atendimento
    expect(situacaoNoPortal({ tipoDaEtapa: 'entrada', temResponsavel: true, esperaDoCliente: false })).toBe('em_atendimento');
    expect(situacaoNoPortal({ tipoDaEtapa: 'andamento', temResponsavel: false, esperaDoCliente: false })).toBe('em_atendimento');
    expect(situacaoNoPortal({ tipoDaEtapa: 'andamento', temResponsavel: true, esperaDoCliente: true })).toBe('aguardando_voce');
    // resolvido e fechado ganham da espera que ficou marcada
    expect(situacaoNoPortal({ tipoDaEtapa: 'resolvido', temResponsavel: true, esperaDoCliente: true })).toBe('resolvido');
    expect(situacaoNoPortal({ tipoDaEtapa: 'fechado', temResponsavel: true, esperaDoCliente: false })).toBe('fechado');
    expect(NOME_SITUACAO_NO_PORTAL.fechado).toBe('Encerrado');
  });
  it('em aberto é o que ainda está com a equipe (ou com o cliente)', () => {
    expect(['recebido', 'em_atendimento', 'aguardando_voce'].every((s) => chamadoEmAbertoNoPortal(s as 'recebido'))).toBe(true);
    expect(chamadoEmAbertoNoPortal('resolvido')).toBe(false);
    expect(chamadoEmAbertoNoPortal('fechado')).toBe(false);
  });
});

describe('o que o portal mostra (os ajustes)', () => {
  it('de fábrica, tudo ligado menos o formulário do Abrir chamado (08/12: o botão leva para o WhatsApp), e os Meus chamados no Suporte', () => {
    expect(AJUSTES_PORTAL_PADRAO.mostrar).toEqual({ chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: true });
    expect(AJUSTES_PORTAL_PADRAO.paineisDosChamados).toEqual([PAINEL_DOS_CHAMADOS_DO_PORTAL]);
    expect(PAINEL_DOS_CHAMADOS_DO_PORTAL).toBe('painel-suporte');
  });
  it('o que foi guardado antes do 2.5 (sem o "mostrar") lê como o de fábrica; o guardado pela metade completa', () => {
    const antigo = ajustesDoPortalCompletos({ titulo: 'Ajuda da Ingline', whatsapp: '(71) 3034-8350' });
    expect(antigo.titulo).toBe('Ajuda da Ingline');
    expect(antigo.mostrar).toEqual(AJUSTES_PORTAL_PADRAO.mostrar);
    expect(antigo.paineisDosChamados).toEqual(['painel-suporte']);
    const metade = ajustesDoPortalCompletos({ mostrar: { empresa: false }, paineisDosChamados: ['p1', 7, 'p2'] });
    expect(metade.mostrar).toEqual({ chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: false });
    // quem já ligou o formulário continua com ele
    expect(ajustesDoPortalCompletos({ mostrar: { abrirChamado: true } }).mostrar.abrirChamado).toBe(true);
    expect(metade.paineisDosChamados).toEqual(['p1', 'p2']);
    expect(ajustesDoPortalCompletos(null)).toEqual(AJUSTES_PORTAL_PADRAO);
    expect(ajustesDoPortalCompletos('lixo')).toEqual(AJUSTES_PORTAL_PADRAO);
  });
  it('a tela antiga (sem os campos novos) continua salvando; sem painel, os Meus chamados não ligam', () => {
    const r = PortalAjustesSchema.parse({ titulo: 'Central de ajuda' });
    expect(r.mostrar.chamados).toBe(true);
    expect(r.mostrar.abrirChamado).toBe(false);
    expect(r.paineisDosChamados).toEqual(['painel-suporte']);
    expect(PortalAjustesSchema.safeParse({ titulo: 'Central de ajuda', paineisDosChamados: [] }).success).toBe(false);
    expect(PortalAjustesSchema.safeParse({ titulo: 'Central de ajuda', paineisDosChamados: [], mostrar: { chamados: false } }).success).toBe(true);
    // o mesmo painel duas vezes fica uma
    expect(PortalAjustesSchema.parse({ titulo: 'Central de ajuda', paineisDosChamados: ['a', 'a', 'b'] }).paineisDosChamados).toEqual(['a', 'b']);
  });
  it('a equipe (o login do Gestor) só vê os tutoriais; sem os Meus chamados, não há Abrir chamado', () => {
    expect(mostraDoPortal(AJUSTES_PORTAL_PADRAO, false)).toEqual({ chamados: true, abrirChamado: false, implantacao: true, equipamentos: true, empresa: true });
    const comFormulario = { ...AJUSTES_PORTAL_PADRAO, mostrar: { ...AJUSTES_PORTAL_PADRAO.mostrar, abrirChamado: true } };
    expect(mostraDoPortal(comFormulario, false).abrirChamado).toBe(true);
    expect(mostraDoPortal(AJUSTES_PORTAL_PADRAO, true)).toEqual({ chamados: false, abrirChamado: false, implantacao: false, equipamentos: false, empresa: false });
    const semChamados = { ...AJUSTES_PORTAL_PADRAO, mostrar: { ...AJUSTES_PORTAL_PADRAO.mostrar, chamados: false, abrirChamado: true } };
    expect(mostraDoPortal(semChamados, false)).toMatchObject({ chamados: false, abrirChamado: false, implantacao: true });
  });
});

describe('o chamado que o cliente abre e as mensagens', () => {
  const pedido = { titulo: 'Ramal 204 não recebe ligação', relato: 'Desde ontem à tarde o ramal 204 só faz ligação, não recebe.' };
  it('pede o título e o relato; o produto, o telefone e os prints são opcionais', () => {
    const r = PortalAbrirChamadoSchema.parse(pedido);
    expect(r).toMatchObject({ produtoId: null, telefone: null, imagens: [] });
    expect(PortalAbrirChamadoSchema.parse({ ...pedido, relato: '  linha 1\r\nlinha 2 do relato  ' }).relato).toBe('linha 1\nlinha 2 do relato');
    expect(PortalAbrirChamadoSchema.safeParse({ ...pedido, titulo: 'oi' }).success).toBe(false);
    expect(PortalAbrirChamadoSchema.safeParse({ ...pedido, relato: 'curto' }).success).toBe(false);
  });
  it('o telefone tem de ser um WhatsApp de verdade; até 3 imagens', () => {
    expect(PortalAbrirChamadoSchema.parse({ ...pedido, telefone: '(71) 99999-0000' }).telefone).toBe('(71) 99999-0000');
    expect(PortalAbrirChamadoSchema.parse({ ...pedido, telefone: '' }).telefone).toBeNull();
    expect(PortalAbrirChamadoSchema.safeParse({ ...pedido, telefone: '123' }).success).toBe(false);
    const img = { fileName: 'tela.png', conteudo: 'data:image/png;base64,AAAA' };
    expect(PortalAbrirChamadoSchema.parse({ ...pedido, imagens: [img, img, img] }).imagens).toHaveLength(3);
    expect(PortalAbrirChamadoSchema.safeParse({ ...pedido, imagens: [img, img, img, img] }).success).toBe(false);
  });
  it('a mensagem não pode ser vazia', () => {
    expect(PortalComentarioSchema.parse({ texto: '  Pode ligar depois das 14h.\r\n ' }).texto).toBe('Pode ligar depois das 14h.');
    expect(PortalComentarioSchema.safeParse({ texto: '   ' }).success).toBe(false);
    expect(PortalComentarioSchema.safeParse({ texto: 'a'.repeat(3001) }).success).toBe(false);
  });
});

describe('a implantação no portal', () => {
  const etapas = [
    { id: 'e1', nome: 'Curadoria', tipo: 'entrada' as const }, { id: 'e2', nome: 'Configuração', tipo: 'andamento' as const },
    { id: 'e3', nome: 'Testes', tipo: 'andamento' as const }, { id: 'e4', nome: 'Implantado', tipo: 'fechado' as const }, { id: 'e5', nome: 'Cancelado', tipo: 'fechado' as const },
  ];
  it('as fases: o que já passou, onde está e o que vem', () => {
    expect(fasesNoPortal(etapas, 'e2')).toEqual([
      { nome: 'Curadoria', momento: 'feita' }, { nome: 'Configuração', momento: 'atual' }, { nome: 'Testes', momento: 'adiante' },
      { nome: 'Implantado', momento: 'adiante' }, { nome: 'Cancelado', momento: 'adiante' },
    ]);
    // encerrou: o que vem depois da etapa final não aparece como "adiante"
    expect(fasesNoPortal(etapas, 'e4').map((f) => f.nome)).toEqual(['Curadoria', 'Configuração', 'Testes', 'Implantado']);
    expect(fasesNoPortal(etapas, 'e4').at(-1)).toEqual({ nome: 'Implantado', momento: 'atual' });
    // a etapa que saiu do painel: nada marcado
    expect(fasesNoPortal(etapas, 'nao-existe').every((f) => f.momento === 'adiante')).toBe(true);
  });
  it('a etapa antes da entrada (o "Stand By" do painel da implantação) não é um passo: só aparece com o card nela', () => {
    const comEspera = [{ id: 'e0', nome: 'Stand By', tipo: 'andamento' as const }, ...etapas];
    expect(fasesNoPortal(comEspera, 'e2').map((f) => [f.nome, f.momento])).toEqual([
      ['Curadoria', 'feita'], ['Configuração', 'atual'], ['Testes', 'adiante'], ['Implantado', 'adiante'], ['Cancelado', 'adiante'],
    ]);
    expect(fasesNoPortal(comEspera, 'e0').slice(0, 2)).toEqual([{ nome: 'Stand By', momento: 'atual' }, { nome: 'Curadoria', momento: 'adiante' }]);
    // o painel sem etapa de entrada começa da primeira
    const semEntrada = comEspera.filter((e) => e.tipo !== 'entrada');
    expect(fasesNoPortal(semEntrada, 'e2')[0]).toEqual({ nome: 'Stand By', momento: 'feita' });
  });
  const campo = (o: Partial<CampoPersonalizado>): CampoPersonalizado => ({
    id: 'c', painelId: 'p', nome: 'Campo', tipo: 'texto', dica: null, opcoes: [], ativo: true, ordem: 0, incluirNaHora: false, parte: 'Curadoria', produtoId: null, noPortal: true, ...o,
  });
  it('o formulário: só os campos marcados, ativos, do produto do card e de um tipo que o portal sabe mostrar', () => {
    const campos = [
      campo({ id: 'ramais', tipo: 'texto_longo' }), campo({ id: 'interno', noPortal: false }), campo({ id: 'antigo', ativo: false }),
      campo({ id: 'do-chat', produtoId: 'plinechat' }), campo({ id: 'do-pbx', produtoId: 'plinepbx' }),
      campo({ id: 'caixinhas', tipo: 'caixinhas' }), campo({ id: 'sem-marca', noPortal: undefined }),
    ];
    // o de marcar nunca entra: o que se vê dele são os itens da fase
    expect(camposDoPortal(campos, ['plinepbx']).map((c) => c.id)).toEqual(['ramais', 'do-pbx']);
    expect(camposDoPortal(campos, []).map((c) => c.id)).toEqual(['ramais']);
    expect(TIPOS_DE_CAMPO_NO_PORTAL).toEqual(['texto', 'texto_longo', 'numero', 'data', 'sim_nao', 'lista', 'lista_varios']);
  });
  it('a caixinha "O cliente preenche no portal" só fica nos tipos que o portal mostra', () => {
    expect(CampoGravarSchema.parse({ nome: 'Ramais', tipo: 'texto_longo', noPortal: true }).noPortal).toBe(true);
    expect(CampoGravarSchema.parse({ nome: 'Ramais', tipo: 'texto_longo' }).noPortal).toBe(false);
    expect(CampoGravarSchema.parse({ nome: 'Testes', tipo: 'caixinhas', noPortal: true }).noPortal).toBe(false);
    // 2.6.3: o documento também se preenche (o cliente manda o arquivo)
    expect(CampoGravarSchema.parse({ nome: 'Planilha', tipo: 'documento', noPortal: true }).noPortal).toBe(true);
    expect(CampoGravarSchema.parse({ nome: 'Operadora', tipo: 'lista', opcoes: [{ nome: 'Vivo' }], noPortal: true }).noPortal).toBe(true);
  });
});

describe('os avisos do portal', () => {
  const aviso = { titulo: 'Manutenção no sábado', texto: 'Das 22h às 23h o LinePBX fica fora do ar.' };
  it('o aviso pede o título; o de produtos pede o produto, e o de clientes, o cliente', () => {
    const r = AvisoDoPortalGravarSchema.parse(aviso);
    expect(r).toMatchObject({ tom: 'info', publico: 'todos', produtos: [], clientes: [], fim: null, mandarEmail: false, mandarWhatsapp: false });
    expect(AvisoDoPortalGravarSchema.safeParse({ ...aviso, titulo: 'a' }).success).toBe(false);
    expect(AvisoDoPortalGravarSchema.safeParse({ ...aviso, publico: 'produtos' }).success).toBe(false);
    expect(AvisoDoPortalGravarSchema.safeParse({ ...aviso, publico: 'clientes' }).success).toBe(false);
    expect(AvisoDoPortalGravarSchema.parse({ ...aviso, publico: 'produtos', produtos: ['plinepbx', 'plinepbx'] }).produtos).toEqual(['plinepbx']);
    expect(AvisoDoPortalGravarSchema.parse({ ...aviso, texto: '   ' }).texto).toBeNull();
    expect(AvisoDoPortalGravarSchema.safeParse({ ...aviso, fim: 'amanhã' }).success).toBe(false);
  });
  it('para quem vale: todos, quem tem o produto, ou os clientes escolhidos', () => {
    const aurora = { clienteId: 'aurora', produtos: ['plinepbx'] };
    expect(avisoValePara({ publico: 'todos', produtos: [], clientes: [] }, aurora)).toBe(true);
    expect(avisoValePara({ publico: 'produtos', produtos: ['plinechat', 'plinepbx'], clientes: [] }, aurora)).toBe(true);
    expect(avisoValePara({ publico: 'produtos', produtos: ['plinechat'], clientes: [] }, aurora)).toBe(false);
    expect(avisoValePara({ publico: 'clientes', produtos: [], clientes: ['norte', 'aurora'] }, aurora)).toBe(true);
    expect(avisoValePara({ publico: 'clientes', produtos: ['plinepbx'], clientes: ['norte'] }, aurora)).toBe(false);
  });
  it('só para supervisores (2.6.6, decisão 0084): dos clientes do público, só a pessoa marcada como supervisor', () => {
    const maria = { clienteId: 'aurora', produtos: ['plinepbx'], supervisor: true };
    const recepcao = { ...maria, supervisor: false };
    const todos = { publico: 'todos' as const, produtos: [], clientes: [], soSupervisores: true };
    expect([avisoValeParaAPessoa(todos, maria), avisoValeParaAPessoa(todos, recepcao)]).toEqual([true, false]);
    expect([avisoValeParaAPessoa({ ...todos, soSupervisores: false }, maria), avisoValeParaAPessoa({ ...todos, soSupervisores: false }, recepcao)]).toEqual([true, true]);
    // o supervisor de outra empresa também não vê
    expect(avisoValeParaAPessoa({ ...todos, publico: 'clientes', clientes: ['norte'] }, maria)).toBe(false);
    // sem dizer nada: ao publicar, é para todo mundo; ao corrigir, fica como estava
    expect(AvisoDoPortalGravarSchema.parse(aviso).soSupervisores).toBeUndefined();
    expect(AvisoDoPortalGravarSchema.parse({ ...aviso, soSupervisores: true }).soSupervisores).toBe(true);
  });
  it('no ar até alguém encerrar ou o fim chegar', () => {
    const agora = new Date('2026-12-07T15:00:00Z');
    expect(situacaoDoAviso({ ativo: true, fim: null }, agora)).toBe('no_ar');
    expect(situacaoDoAviso({ ativo: true, fim: '2026-12-07T16:00:00Z' }, agora)).toBe('no_ar');
    expect(situacaoDoAviso({ ativo: true, fim: '2026-12-07T15:00:00Z' }, agora)).toBe('encerrado');
    expect(situacaoDoAviso({ ativo: false, fim: null }, agora)).toBe('encerrado');
    expect(situacaoDoAviso({ ativo: true, fim: new Date('2026-12-07T14:00:00Z') }, agora)).toBe('encerrado');
  });
  it('o e-mail do aviso leva o título, o texto e o link da página dele no portal (2.6.6: antes era o do Início)', () => {
    const link = 'https://gestao.exemplo.com.br/portal/aviso/k3mf8wq2tzan';
    expect(emailDoAviso({ ...aviso, tom: 'manutencao' }, { portal: 'Central de ajuda Ingline', link })).toEqual({
      assunto: 'Manutenção programada: Manutenção no sábado',
      texto: `Manutenção no sábado\n\nDas 22h às 23h o LinePBX fica fora do ar.\n\nVeja no portal: ${link}\n\nCentral de ajuda Ingline`,
    });
    expect(emailDoAviso({ titulo: 'Novo tutorial no ar', texto: null, tom: 'info' }, { portal: 'Central', link }))
      .toEqual({ assunto: 'Novo tutorial no ar', texto: `Novo tutorial no ar\n\nVeja no portal: ${link}\n\nCentral` });
  });
  it('a quem vai: os contatos com e-mail e com WhatsApp, sem repetir endereço nem número', () => {
    const r = destinatariosDoAviso([
      { clienteId: 'aurora', nome: 'Maria', email: 'Maria@Aurora.com.br', whatsapp: '(71) 99999-0000' },
      { clienteId: 'aurora', nome: 'Recepção', email: 'maria@aurora.com.br', whatsapp: '71999990000' },
      { clienteId: 'aurora', nome: 'Financeiro', email: null, whatsapp: '(71) 98888-1111' },
      { clienteId: 'norte', nome: 'Joana', email: 'joana@norte.com.br', whatsapp: 'ramal 12' },
      { clienteId: 'vale', nome: 'Sem contato', email: '  ', whatsapp: null },
    ]);
    expect(r.emails.map((e) => e.para)).toEqual(['maria@aurora.com.br', 'joana@norte.com.br']);
    expect(r.whatsapps.map((w) => w.para)).toEqual(['5571999990000', '5571988881111']);
    expect(r.emails[0]).toMatchObject({ nome: 'Maria', clienteId: 'aurora' });
  });
  it('o aviso da equipe quando o cliente escreve pelo portal tem canal, mensagem e exemplo', () => {
    expect(EVENTOS_AVISO).toContain('portal');
    expect(TIPOS_AVISO).toContain('portal');
    expect(EVENTOS_AVISO_PADRAO.portal).toEqual({ tela: true, whatsapp: true });
    expect(variaveisDoAviso('portal').map((v) => v.chave)).toEqual(expect.arrayContaining(['aviso', 'quem', 'nota', 'codigo', 'cliente', 'link']));
    expect(variaveisDesconhecidas('portal', MODELOS_DOS_AVISOS_PADRAO.portal)).toEqual([]);
  });
});

describe('o histórico e a origem', () => {
  it('o chamado aberto pelo portal e as mensagens têm a sua frase', () => {
    expect(NOME_ORIGEM.portal).toBe('Aberto pelo portal do cliente');
    expect(textoDoEvento('criado', { origem: 'portal', etapa: 'Novo' })).toBe('abriu o chamado (Aberto pelo portal do cliente) em Novo');
    expect(textoDoEvento('portal', { acao: 'comentou', de: 'cliente' })).toBe('escreveu pelo portal do cliente');
    expect(textoDoEvento('portal', { acao: 'comentou', de: 'equipe' })).toBe('respondeu ao cliente pelo portal');
    expect(textoDoEvento('portal', { acao: 'apagou' })).toBe('apagou uma mensagem do portal');
  });
});

describe('o Uso: as buscas', () => {
  it('o termo junta maiúscula, acento e pontuação', () => {
    expect(termoDaBusca('  Transferência de LIGAÇÃO?! ')).toBe('transferencia de ligacao');
    expect(termoDaBusca('URA')).toBe('ura');
  });
  it('junta as buscas iguais; as que não acharam nada vêm primeiro', () => {
    const r = resumoDasBuscas([
      { q: 'gravação', termo: 'gravacao', resultados: 2, clienteId: 'aurora', em: '2026-12-01T10:00:00Z' },
      { q: 'Gravacao', termo: 'gravacao', resultados: 2, clienteId: 'norte', em: '2026-12-03T10:00:00Z' },
      { q: 'siga-me', termo: 'siga me', resultados: 0, clienteId: 'aurora', em: '2026-12-02T10:00:00Z' },
      { q: 'Siga me', termo: 'siga me', resultados: 0, clienteId: 'aurora', em: '2026-12-04T10:00:00Z' },
      { q: 'fax', termo: 'fax', resultados: 0, clienteId: null, em: '2026-12-05T10:00:00Z' },
    ]);
    expect(r.map((b) => b.termo)).toEqual(['siga me', 'fax', 'gravacao']);
    expect(r[0]).toEqual({ termo: 'siga me', exemplo: 'Siga me', vezes: 2, semResultado: 2, clientes: 1, ultima: '2026-12-04T10:00:00Z' });
    expect(r[2]).toMatchObject({ vezes: 2, semResultado: 0, clientes: 2, exemplo: 'Gravacao' });
    expect(resumoDasBuscas([])).toEqual([]);
  });
});

describe('o e-mail de envio', () => {
  it('desligado, salva vazio; ligado, pede o servidor e o remetente', () => {
    expect(EmailAjustesSchema.parse({})).toMatchObject({ ativo: false, servidor: '', porta: 587, seguranca: 'starttls', usuario: '', remetenteEmail: '' });
    expect(EmailAjustesSchema.safeParse({ ativo: true }).success).toBe(false);
    expect(EmailAjustesSchema.safeParse({ ativo: true, servidor: 'smtp.exemplo.com.br' }).success).toBe(false);
    expect(EmailAjustesSchema.parse({ ativo: true, servidor: 'smtp.exemplo.com.br', remetenteEmail: 'avisos@exemplo.com.br', porta: '465', seguranca: 'ssl' }).porta).toBe(465);
    expect(EmailAjustesSchema.safeParse({ servidor: 'smtp.exemplo.com.br', remetenteEmail: 'nao-e-email' }).success).toBe(false);
  });
  it('o que falta para mandar (a tela e o envio dizem a mesma frase)', () => {
    const pronto = { ativo: true, servidor: 'smtp.exemplo.com.br', remetenteEmail: 'avisos@exemplo.com.br', usuario: 'avisos', temSenha: true };
    expect(faltaNoEmail(pronto)).toBeNull();
    expect(faltaNoEmail({ ...pronto, ativo: false })).toMatch(/desligado/);
    expect(faltaNoEmail({ ...pronto, servidor: '' })).toMatch(/servidor/);
    expect(faltaNoEmail({ ...pronto, remetenteEmail: '' })).toMatch(/remetente/);
    expect(faltaNoEmail({ ...pronto, temSenha: false })).toMatch(/senha/);
    // o servidor que não pede usuário (um relay interno) não pede senha
    expect(faltaNoEmail({ ...pronto, usuario: '', temSenha: false })).toBeNull();
  });
});

describe('o relatório dos Meus chamados (08/12)', () => {
  // terça, 08/12/2026, 10h em Salvador (13h no relógio do mundo)
  const agora = new Date('2026-12-08T13:00:00Z');
  // 2.6: o chamado inteiro (o código, o título e a situação vão para a janela), com o assunto como caminho ("Ramal" = ['Ramal'])
  let seq = 0;
  const ch = (abertoEm: string, assunto: string | string[] | null = null, tipo: string | null = null) => ({
    codigo: `SUP-${++seq}`, titulo: `Chamado ${seq}`, situacao: 'recebido' as const, abertoEm,
    assunto: assunto === null ? null : Array.isArray(assunto) ? assunto : [assunto], tipo,
  });
  const contas = (l: Array<{ nome: string; n: number }> | null) => l?.map(({ nome, n }) => ({ nome, n })) ?? null;
  const usa = { usaAssunto: true, usaTipo: true };

  it('o período: só 30 dias, 3 meses ou 12 meses; sem nada, 3 meses', () => {
    expect(PortalRelatorioSchema.parse({}).dias).toBe(90);
    expect(PortalRelatorioSchema.parse({ dias: '30' }).dias).toBe(30);
    expect(PortalRelatorioSchema.parse({ dias: '365' }).dias).toBe(365);
    expect(PortalRelatorioSchema.safeParse({ dias: '45' }).success).toBe(false);
  });

  it('30 dias: uma coluna por dia, de 09/11 até hoje, pelo dia em que o chamado foi aberto no horário daqui', () => {
    expect(periodoDoRelatorioDoPortal(30, agora)).toEqual({ de: '2026-11-09', ate: '2026-12-08' });
    const r = relatorioDosChamadosNoPortal([
      ch('2026-11-09T02:00:00Z'), // 08/11, 23h aqui: fica de fora
      ch('2026-11-09T03:00:00Z'), // 09/11, meia-noite aqui: entra
      ch('2026-12-08T12:00:00Z'), ch('2026-12-08T12:30:00Z'),
    ], { dias: 30, agora, ...usa });
    expect(r.total).toBe(3);
    expect(r.serie.titulo).toBe('Chamados abertos, por dia');
    expect(r.serie.pontos).toHaveLength(30);
    expect(r.serie.pontos[0]).toEqual({ id: '2026-11-09', rotulo: '09/11', n: 1, destaque: false });
    expect(r.serie.pontos.at(-1)).toEqual({ id: '2026-12-08', rotulo: '08/12', n: 2, destaque: true });
  });

  it('3 meses: uma coluna por semana, de segunda a domingo; 13 semanas, a última é a de hoje', () => {
    expect(periodoDoRelatorioDoPortal(90, agora)).toEqual({ de: '2026-09-14', ate: '2026-12-08' });
    const r = relatorioDosChamadosNoPortal([
      ch('2026-09-14T15:00:00Z'), ch('2026-09-20T15:00:00Z'), // a primeira semana: segunda e domingo
      ch('2026-09-21T15:00:00Z'), // a segunda
      ch('2026-12-07T15:00:00Z'), // a de hoje (segunda, 07/12)
      ch('2026-09-13T15:00:00Z'), // o domingo antes: fora
    ], { dias: 90, agora, ...usa });
    expect(r.total).toBe(4);
    expect(r.serie.titulo).toBe('Chamados abertos, por semana');
    expect(r.serie.pontos).toHaveLength(13);
    expect(r.serie.pontos[0]).toMatchObject({ id: '2026-09-14', rotulo: '14/09', n: 2, destaque: false });
    expect(r.serie.pontos[1]).toMatchObject({ id: '2026-09-21', n: 1 });
    expect(r.serie.pontos.at(-1)).toMatchObject({ id: '2026-12-07', rotulo: '07/12', n: 1, destaque: true });
  });

  it('12 meses: uma coluna por mês, de janeiro até o mês de hoje', () => {
    expect(periodoDoRelatorioDoPortal(365, agora)).toEqual({ de: '2026-01-01', ate: '2026-12-08' });
    const r = relatorioDosChamadosNoPortal([
      ch('2026-01-01T03:00:00Z'), ch('2026-03-15T15:00:00Z'), ch('2026-03-20T15:00:00Z'), ch('2026-12-01T15:00:00Z'),
      ch('2025-12-31T15:00:00Z'), // o ano passado: fora
    ], { dias: 365, agora, ...usa });
    expect(r.total).toBe(4);
    expect(r.serie.titulo).toBe('Chamados abertos, por mês');
    expect(r.serie.pontos.map((p) => p.rotulo)).toEqual(['jan/26', 'fev/26', 'mar/26', 'abr/26', 'mai/26', 'jun/26', 'jul/26', 'ago/26', 'set/26', 'out/26', 'nov/26', 'dez/26']);
    expect(r.serie.pontos.map((p) => p.n)).toEqual([1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(r.serie.pontos.at(-1)?.destaque).toBe(true);
  });

  it('por assunto e por tipo: do maior para o menor (empate, pelo nome); o não classificado vai por último', () => {
    const r = relatorioDosChamadosNoPortal([
      ch('2026-12-01T15:00:00Z', 'Ramal', 'Incidente'), ch('2026-12-02T15:00:00Z', 'Ramal', 'Dúvida'),
      ch('2026-12-03T15:00:00Z', 'Filas', 'Incidente'), ch('2026-12-04T15:00:00Z', 'Equipamentos', 'Incidente'),
      ch('2026-12-05T15:00:00Z', null, null), ch('2026-12-05T16:00:00Z', null, null), ch('2026-12-05T17:00:00Z', null, 'Requisição'),
      ch('2026-01-05T15:00:00Z', 'URA', 'Mudança'), // fora dos 30 dias: não conta em nada
    ], { dias: 30, agora, ...usa });
    expect(r.total).toBe(7);
    expect(contas(r.assuntos)).toEqual([{ nome: 'Ramal', n: 2 }, { nome: 'Equipamentos', n: 1 }, { nome: 'Filas', n: 1 }, { nome: 'Não classificado', n: 3 }]);
    expect(contas(r.tipos)).toEqual([{ nome: 'Incidente', n: 3 }, { nome: 'Dúvida', n: 1 }, { nome: 'Requisição', n: 1 }, { nome: 'Não classificado', n: 2 }]);
  });

  it('o painel que não usa o assunto (ou o tipo) não tem esse gráfico; sem chamado no período, tudo zerado', () => {
    const r = relatorioDosChamadosNoPortal([ch('2026-12-01T15:00:00Z', 'Ramal', 'Incidente')], { dias: 30, agora, usaAssunto: false, usaTipo: true });
    expect(r.assuntos).toBeNull();
    expect(contas(r.tipos)).toEqual([{ nome: 'Incidente', n: 1 }]);
    const vazio = relatorioDosChamadosNoPortal([], { dias: 365, agora, ...usa });
    expect(vazio.total).toBe(0);
    expect(vazio.assuntos).toEqual([]);
    expect(vazio.serie.pontos.every((p) => p.n === 0)).toBe(true);
  });

  it('o caminho do assunto vai até o 3º nível (o mais fundo conta no 3º); sem assunto, ou o que saiu da árvore, nulo (2.6)', () => {
    const assuntos = [
      { id: 'l', paiId: null, nome: 'Linechat' }, { id: 'la', paiId: 'l', nome: 'Atendimento' },
      { id: 'lat', paiId: 'la', nome: 'Transferência' }, { id: 'latf', paiId: 'lat', nome: 'Fila' },
    ];
    expect(caminhoDoAssuntoNoPortal('latf', assuntos)).toEqual(['Linechat', 'Atendimento', 'Transferência']);
    expect(caminhoDoAssuntoNoPortal('la', assuntos)).toEqual(['Linechat', 'Atendimento']);
    expect(caminhoDoAssuntoNoPortal('l', assuntos)).toEqual(['Linechat']);
    expect(caminhoDoAssuntoNoPortal('sumiu', assuntos)).toBeNull();
    expect(caminhoDoAssuntoNoPortal(null, assuntos)).toBeNull();
  });

  // o pedido do Luan (10/12): "até o terceiro nível dos assuntos […] quando ela clica no por assunto, liste os chamados que
  // geraram esses números" — e também nas colunas do gráfico
  const LAT = ['Linechat', 'Atendimento', 'Transferência'];
  const doisNiveis = () => relatorioDosChamadosNoPortal([
    ch('2026-12-01T15:00:00Z', LAT, 'Incidente'), ch('2026-12-02T15:00:00Z', LAT, 'Incidente'),
    ch('2026-12-03T15:00:00Z', ['Linechat', 'Atendimento'], 'Dúvida'), ch('2026-12-04T15:00:00Z', ['Linechat'], null),
    ch('2026-12-07T15:00:00Z', ['Omniboard'], 'Incidente'), ch('2026-12-08T12:00:00Z', null, 'Requisição'),
    ch('2026-10-01T15:00:00Z', LAT, 'Incidente'), // fora dos 30 dias
  ], { dias: 30, agora, ...usa });
  const arvore = (ramos: any[] | null): unknown => ramos?.map((r) => [r.nome, r.n, ...(r.filhos.length ? [arvore(r.filhos)] : [])]);

  it('o assunto em árvore: os filhos de cada ramo, do maior para o menor, e o "Sem detalhe" no fim de quem tem filhos', () => {
    const r = doisNiveis();
    expect(arvore(r.assuntos)).toEqual([
      ['Linechat', 4, [['Atendimento', 3, [['Transferência', 2], ['Sem detalhe', 1]]], ['Sem detalhe', 1]]],
      ['Omniboard', 1],
      ['Não classificado', 1],
    ]);
    expect(r.assuntos![0]!.filtro).toEqual({ assunto: ['Linechat'] });
    expect(r.assuntos![0]!.filhos[1]!.filtro).toEqual({ assunto: ['Linechat'], exato: true });
    expect(r.assuntos![2]!.filtro).toEqual({ assunto: null });
    expect(r.tipos!.map((t) => [t.nome, t.n, t.filtro])).toEqual([
      ['Incidente', 3, { tipo: 'Incidente' }], ['Dúvida', 1, { tipo: 'Dúvida' }], ['Requisição', 1, { tipo: 'Requisição' }], ['Não classificado', 1, { tipo: null }],
    ]);
  });

  it('a lista dos chamados do período, do mais novo para o mais velho, cada um com a coluna dele; o filtro de cada número', () => {
    const r = doisNiveis();
    expect(r.chamados.map((c) => [c.titulo, c.coluna])).toEqual([
      ['Chamado ' + (seq - 1), '2026-12-08'], ['Chamado ' + (seq - 2), '2026-12-07'], ['Chamado ' + (seq - 3), '2026-12-04'],
      ['Chamado ' + (seq - 4), '2026-12-03'], ['Chamado ' + (seq - 5), '2026-12-02'], ['Chamado ' + (seq - 6), '2026-12-01'],
    ]);
    expect(r.chamados[0]).toMatchObject({ codigo: `SUP-${seq - 1}`, situacao: 'recebido', assunto: null, tipo: 'Requisição' });
    const n = (f: Parameters<typeof chamadosDoFiltro>[1]) => chamadosDoFiltro(r, f).length;
    expect(n({ assunto: ['Linechat', 'Atendimento'] })).toBe(3);
    expect(n({ assunto: LAT })).toBe(2);
    expect(n({ assunto: ['Linechat'], exato: true })).toBe(1);
    expect(n({ assunto: null })).toBe(1);
    expect(n({ tipo: 'Incidente' })).toBe(3);
    expect(n({ tipo: null })).toBe(1);
    expect(n({ coluna: '2026-12-07' })).toBe(1);
    expect(chamadosDoFiltro(r, { assunto: ['Linechat', 'Atendimento'] }).map((c) => c.abertoEm)).toEqual(['2026-12-03T15:00:00Z', '2026-12-02T15:00:00Z', '2026-12-01T15:00:00Z']);
  });

  it('a lista por semana e por mês: a coluna é a segunda-feira (3 meses) ou o mês (12 meses)', () => {
    const tres = relatorioDosChamadosNoPortal([ch('2026-12-08T12:00:00Z', 'Ramal'), ch('2026-11-25T15:00:00Z', 'Ramal')], { dias: 90, agora, ...usa });
    expect(tres.chamados.map((c) => c.coluna)).toEqual(['2026-12-07', '2026-11-23']);
    const doze = relatorioDosChamadosNoPortal([ch('2026-03-20T15:00:00Z', 'Ramal')], { dias: 365, agora, ...usa });
    expect(doze.chamados[0]!.coluna).toBe('2026-03');
  });

  it('o título da janela', () => {
    const r30 = doisNiveis();
    expect(tituloDoFiltro(r30, { coluna: '2026-12-05' })).toBe('Dia 05/12');
    expect(tituloDoFiltro(r30, { assunto: ['Linechat', 'Atendimento'] })).toBe('Linechat › Atendimento');
    expect(tituloDoFiltro(r30, { assunto: ['Linechat'], exato: true })).toBe('Linechat (sem detalhe)');
    expect(tituloDoFiltro(r30, { assunto: null })).toBe('Assunto não classificado');
    expect(tituloDoFiltro(r30, { tipo: 'Incidente' })).toBe('Tipo: Incidente');
    expect(tituloDoFiltro(r30, { tipo: null })).toBe('Tipo não classificado');
    const r90 = relatorioDosChamadosNoPortal([], { dias: 90, agora, ...usa });
    expect(tituloDoFiltro(r90, { coluna: '2026-11-23' })).toBe('Semana de 23/11');
    const r365 = relatorioDosChamadosNoPortal([], { dias: 365, agora, ...usa });
    expect(tituloDoFiltro(r365, { coluna: '2026-03' })).toBe('Mês: mar/26');
  });
});

describe('as notícias do portal (08/12: o feed no lugar do "Em destaque")', () => {
  it('o tutorial e a notícia são o mesmo texto; o tipo vem ao criar (sem nada, tutorial) e a lista da equipe separa os dois', () => {
    expect(TutorialGravarSchema.parse({ titulo: 'Como transferir uma ligação' }).tipo).toBe('tutorial');
    expect(TutorialGravarSchema.parse({ titulo: 'O relatório chegou aos Meus chamados', tipo: 'noticia' }).tipo).toBe('noticia');
    expect(TutorialGravarSchema.safeParse({ titulo: 'Um texto qualquer', tipo: 'aviso' }).success).toBe(false);
    expect(TutoriaisListarSchema.parse({}).tipo).toBe('tutorial');
    expect(TutoriaisListarSchema.parse({ tipo: 'noticia' }).tipo).toBe('noticia');
  });
  it('o endereço da notícia é /portal/noticias/<número>-<título>', () => {
    expect(caminhoDaNoticia(14, 'O relatório chegou aos Meus chamados!')).toBe('/portal/noticias/14-o-relatorio-chegou-aos-meus-chamados');
    expect(caminhoDoArtigo('noticia', 14, 'Novidade')).toBe('/portal/noticias/14-novidade');
    expect(caminhoDoArtigo('tutorial', 3, 'Como transferir')).toBe('/portal/a/3-como-transferir');
  });
  it('a capa é a primeira imagem do texto (o vídeo e o arquivo não contam)', () => {
    expect(capaDoTexto('Intro\n[video:v1]\n[arquivo:a1]\n[print:img1]\nmais\n[print:img2]')).toBe('img1');
    expect(capaDoTexto('Sem imagem nenhuma.')).toBeNull();
    expect(capaDoTexto(null)).toBeNull();
  });
  it('para publicar a notícia, o texto (ou um vídeo)', () => {
    expect(faltaParaPublicarTutorial({ titulo: 'Novidade', texto: '' }, 'noticia')).toBe('Para publicar, escreva o texto da notícia (ou ponha um vídeo).');
    expect(faltaParaPublicarTutorial({ titulo: 'Novidade', texto: 'O texto.' }, 'noticia')).toBeNull();
    expect(faltaParaPublicarTutorial({ titulo: 'Como fazer', texto: '' })).toBe('Para publicar, escreva o passo a passo (ou ponha um vídeo).');
  });
});

describe('o Uso: quem respondeu e quem viu cada tutorial (08/12)', () => {
  const artigos = [
    { id: 'a', numero: 1, titulo: 'Abrir chamado', produto: null, visualizacoes: 40 },
    { id: 'b', numero: 2, titulo: 'Transferir', produto: 'LinePBX', visualizacoes: 12 },
    { id: 'c', numero: 3, titulo: 'Ramal no celular', produto: 'LinePBX', visualizacoes: 7 },
    { id: 'd', numero: 4, titulo: 'Ninguém viu', produto: null, visualizacoes: 3 },
  ];
  it('entram os tutoriais com resposta ou com alguém que viu no período; primeiro os que mais ouviram "não"', () => {
    const r = tutoriaisNoUso(artigos,
      [{ tutorialId: 'a', resolveu: true }, { tutorialId: 'b', resolveu: false }, { tutorialId: 'b', resolveu: true }, { tutorialId: 'c', resolveu: false }],
      [{ tutorialId: 'b', portalUserId: 'p1' }, { tutorialId: 'b', portalUserId: 'p2' }, { tutorialId: 'c', portalUserId: 'p1' }, { tutorialId: 'a', portalUserId: 'p1' },
        { tutorialId: 'e', portalUserId: 'p1' }]);
    expect(r.map((t) => [t.numero, t.nao, t.sim, t.pessoas])).toEqual([[2, 1, 1, 2], [3, 1, 0, 1], [1, 0, 1, 1]]);
    expect(r[0]).toMatchObject({ titulo: 'Transferir', produto: 'LinePBX', visualizacoes: 12 });
    // só quem viu, sem resposta, também entra (depois dos que têm resposta)
    const soViram = tutoriaisNoUso(artigos, [{ tutorialId: 'a', resolveu: true }], [{ tutorialId: 'c', portalUserId: 'p1' }, { tutorialId: 'c', portalUserId: 'p2' }]);
    expect(soViram.map((t) => [t.numero, t.sim, t.nao, t.pessoas])).toEqual([[1, 1, 0, 0], [3, 0, 0, 2]]);
  });
  it('o detalhe: primeiro quem disse "não", depois o mais recente; quem viu, do mais recente para o mais antigo', () => {
    const r = arrumarQuemNoTutorial(
      [
        { nome: 'Carlos', login: 'carlos', cliente: 'Hospital', resolveu: true, em: '2026-12-07T10:00:00Z' },
        { nome: 'Maria', login: 'maria', cliente: 'Aurora', resolveu: false, em: '2026-12-01T10:00:00Z' },
        { nome: 'Joana', login: 'joana', cliente: 'Norte', resolveu: false, em: '2026-12-05T10:00:00Z' },
      ],
      [
        { nome: 'Maria', login: 'maria', cliente: 'Aurora', vezes: 3, primeira: '2026-11-20T10:00:00Z', ultima: '2026-12-01T10:00:00Z' },
        { nome: 'Carlos', login: 'carlos', cliente: 'Hospital', vezes: 1, primeira: '2026-12-07T09:00:00Z', ultima: '2026-12-07T09:00:00Z' },
      ]);
    expect(r.respostas.map((x) => x.nome)).toEqual(['Joana', 'Maria', 'Carlos']);
    expect(r.visitas.map((x) => x.nome)).toEqual(['Carlos', 'Maria']);
  });
});

describe('as fases da implantação, abertas no portal (2.6.2)', () => {
  const etapas = [
    { id: 'e0', nome: 'Stand By', tipo: 'andamento' as const }, { id: 'e1', nome: 'Curadoria', tipo: 'entrada' as const },
    { id: 'e2', nome: 'Configuração', tipo: 'andamento' as const }, { id: 'e3', nome: 'Em testes', tipo: 'andamento' as const },
    { id: 'e4', nome: 'Aguardando Virada', tipo: 'andamento' as const }, { id: 'e5', nome: 'Implantado - Concluído', tipo: 'fechado' as const },
  ];
  const d = (dia: string) => `2026-11-${dia}T13:00:00.000Z`;
  // nasceu na Curadoria, voltou da Configuração para a Curadoria, pulou o Aguardando Virada e concluiu
  const passagens = [
    { etapaId: 'e1', em: d('03') }, { etapaId: 'e2', em: d('10') }, { etapaId: 'e1', em: d('12') }, { etapaId: 'e2', em: d('13') },
    { etapaId: 'e3', em: d('20') }, { etapaId: 'e5', em: d('25') },
  ];
  const partes = [
    { parte: 'Curadoria', itens: [{ nome: 'Lista de ramais', produto: 'LinePBX', feitos: 1, total: 1 }] },
    { parte: 'Testes', itens: [{ nome: 'Ligação de teste', produto: null, feitos: 0, total: 1 }] },
  ];
  it('cada fase com quando começou (a primeira vez que entrou) e quando terminou (a última vez que saiu)', () => {
    const f = fasesDaImplantacao(etapas, 'e5', passagens, partes);
    expect(f.map((x) => [x.nome, x.momento, x.inicio, x.fim])).toEqual([
      ['Curadoria', 'feita', d('03'), d('13')],
      ['Configuração', 'feita', d('10'), d('20')],
      ['Em testes', 'feita', d('20'), d('25')],
      // a fase pulada: sem datas
      ['Aguardando Virada', 'feita', null, null],
      // a de agora: começou, não terminou
      ['Implantado - Concluído', 'atual', d('25'), null],
    ]);
  });
  it('os itens de cada fase: os da parte da ficha com o nome da fase ("Em testes" é a parte Testes); sem parte, nenhum', () => {
    const f = fasesDaImplantacao(etapas, 'e3', passagens.slice(0, 5), partes);
    expect(f.find((x) => x.nome === 'Curadoria')!.itens).toEqual([{ nome: 'Lista de ramais', produto: 'LinePBX', feitos: 1, total: 1 }]);
    expect(f.find((x) => x.nome === 'Em testes')!).toMatchObject({ momento: 'atual', inicio: d('20'), fim: null, itens: [{ nome: 'Ligação de teste', produto: null, feitos: 0, total: 1 }] });
    expect(f.find((x) => x.nome === 'Configuração')!.itens).toEqual([]);
    // as mesmas fases do fasesNoPortal
    expect(f.map(({ nome, momento }) => ({ nome, momento }))).toEqual(fasesNoPortal(etapas, 'e3'));
  });
  it('a parte com duas fases (os dois "Implantado - …") fica na primeira; a parte sem fase, logo depois da fase da parte de antes', () => {
    const imp = [
      { id: 'c', nome: 'Curadoria', tipo: 'entrada' as const }, { id: 'v', nome: 'Validação', tipo: 'andamento' as const },
      { id: 'a', nome: 'Implantado - Em acompanhamento', tipo: 'andamento' as const }, { id: 'z', nome: 'Implantado - Concluído', tipo: 'fechado' as const },
    ];
    const item = (nome: string) => ({ nome, produto: null, feitos: 1, total: 1 });
    const f = fasesDaImplantacao(imp, 'z', [], [
      { parte: 'Curadoria', itens: [item('a')] }, { parte: 'Testes', itens: [item('b')] }, { parte: 'Implantação', itens: [item('c')] },
    ]);
    expect(f.map((x) => [x.nome, x.itens.map((i) => i.nome)])).toEqual([
      ['Curadoria', ['a']], ['Validação', ['b']], ['Implantado - Em acompanhamento', ['c']], ['Implantado - Concluído', []],
    ]);
  });

  const campo = (id: string, o: Partial<CampoPersonalizado> = {}): CampoPersonalizado => ({
    id, painelId: 'imp', nome: id, tipo: 'texto', dica: null, opcoes: [], ativo: true, ordem: 0, incluirNaHora: false, parte: 'Curadoria', produtoId: null, ...o,
  });
  const op = (id: string, nome: string, ativa = true) => ({ id, nome, ativa });
  it('os itens: o nome do campo escolhido (o valor nunca vai aqui), as caixinhas e os módulos um a um, o checklist pela conta; o campo com texto que ninguém escolheu não vem', () => {
    const campos = [
      campo('senha', { nome: 'Senha do PABX', parte: 'Configuração', produtoId: 'pbx' }),
      campo('ip', { nome: 'IP do cliente', parte: 'Configuração', produtoId: 'pbx', modoNoPortal: 've' }),
      campo('tarefas', { nome: 'Tarefas', parte: 'Configuração', produtoId: 'pbx', tipo: 'caixinhas', opcoes: [op('ura', 'URA configurada'), op('fila', 'Fila da recepção'), op('velha', 'Desativada', false)] }),
      campo('chat', { nome: 'Canais do LineChat', parte: 'Configuração', produtoId: 'chat', modoNoPortal: 'preenche' }),
      campo('lista', { nome: 'Ramais criados', parte: 'Configuração', tipo: 'checklist' }),
      campo('voz', { nome: 'Do produto que o card não tem', parte: 'Configuração', produtoId: 'voz', modoNoPortal: 've' }),
      campo('desligado', { nome: 'Desligado', parte: 'Configuração', ativo: false, modoNoPortal: 've' }),
      campo('geral', { nome: 'Responsável do cliente', parte: 'Curadoria', modoNoPortal: 've' }),
    ];
    const valores = { senha: 'S3nh@!', ip: '10.0.0.5', tarefas: ['ura'], geral: 'Maria' };
    const listas = { lista: [
      { id: 'i1', texto: 'Ramal 2010 recepção', feito: true, porId: null, em: null, doAssunto: false },
      { id: 'i2', texto: 'Ramal 2011', feito: false, porId: null, em: null, doAssunto: false },
    ] };
    const r = itensDasPartesNoPortal(campos, ['pbx', 'chat'], valores, [], [], listas, new Map([['pbx', 'LinePBX'], ['chat', 'LineChat']]));
    expect(r).toEqual([
      { parte: 'Configuração', itens: [
        // 2.6.3: a data (sem o histórico, nenhuma) e o campo de cada item (nas caixinhas e no checklist, nenhum)
        { nome: 'Ramais criados', produto: null, feitos: 1, total: 2, em: null, campoId: null },
        { nome: 'IP do cliente', produto: 'LinePBX', feitos: 1, total: 1, em: null, campoId: 'ip' },
        { nome: 'URA configurada', produto: 'LinePBX', feitos: 1, total: 1, em: null, campoId: null },
        { nome: 'Fila da recepção', produto: 'LinePBX', feitos: 0, total: 1, em: null, campoId: null },
        { nome: 'Canais do LineChat', produto: 'LineChat', feitos: 0, total: 1, em: null, campoId: 'chat' },
      ] },
      { parte: 'Curadoria', itens: [{ nome: 'Responsável do cliente', produto: null, feitos: 1, total: 1, em: null, campoId: 'geral' }] },
    ]);
    // o valor não vai (nem os textos do checklist), e do campo sem escolha nem o nome
    expect(JSON.stringify(r)).not.toMatch(/Senha|S3nh@|10\.0\.0\.5|Maria|Ramal 2010/);
  });
});

describe('os campos no portal (2.6.3): o cliente vê, preenche e a data de cada item', () => {
  const campo = (id: string, o: Partial<CampoPersonalizado> = {}): CampoPersonalizado => ({
    id, painelId: 'imp', nome: id, tipo: 'texto', dica: null, opcoes: [], ativo: true, ordem: 0, incluirNaHora: false, parte: 'Curadoria', produtoId: null, ...o,
  });
  it('o modo do campo: o "preenche" antigo continua; o que não se preenche só vê; sem escolha, o de marcar aparece e o que tem texto não (2.6.4)', () => {
    expect(MODOS_NO_PORTAL).toEqual(['oculto', 've', 'preenche']);
    expect(modoDoCampo({ tipo: 'texto_longo', noPortal: true })).toBe('preenche');
    expect(modoDoCampo({ tipo: 'texto_longo', modoNoPortal: 've' })).toBe('ve');
    expect(modoDoCampo({ tipo: 'caixinhas', modoNoPortal: 'preenche' })).toBe('ve');
    expect(modoDoCampo({ tipo: 'documento', modoNoPortal: 'preenche' })).toBe('preenche');
    for (const tipo of ['texto', 'texto_longo', 'numero', 'data', 'sim_nao', 'lista', 'lista_varios', 'documento'] as const) expect(modoDoCampo({ tipo }), tipo).toBe('oculto');
    for (const tipo of ['caixinhas', 'feito', 'checklist', 'modulos'] as const) expect(modoDoCampo({ tipo }), tipo).toBe('ve');
    expect(TIPOS_QUE_O_CLIENTE_PREENCHE).toEqual([...TIPOS_DE_CAMPO_NO_PORTAL, 'documento']);
  });
  it('gravar o campo: a escolha nova e a chave antiga', () => {
    expect(CampoGravarSchema.parse({ nome: 'Planilha', tipo: 'documento', modoNoPortal: 'preenche' })).toMatchObject({ modoNoPortal: 'preenche', noPortal: true });
    expect(CampoGravarSchema.parse({ nome: 'Testes', tipo: 'caixinhas', opcoes: [{ nome: 'A' }], noPortal: true })).toMatchObject({ modoNoPortal: 've', noPortal: false });
    expect(CampoGravarSchema.parse({ nome: 'IP', tipo: 'texto', modoNoPortal: 've' })).toMatchObject({ modoNoPortal: 've', noPortal: false });
    expect(CampoGravarSchema.parse({ nome: 'Ramais', tipo: 'texto_longo', noPortal: true })).toMatchObject({ modoNoPortal: 'preenche', noPortal: true });
    // sem escolher (ou a aba aberta desde o 2.6.3, que ainda manda o "só se está feito"): fica sem escolha, e vale o do tipo
    expect(CampoGravarSchema.parse({ nome: 'Ramais', tipo: 'texto_longo' })).toMatchObject({ modoNoPortal: null, noPortal: false });
    expect(CampoGravarSchema.parse({ nome: 'Ramais', tipo: 'texto_longo', modoNoPortal: 'feito' })).toMatchObject({ modoNoPortal: null, noPortal: false });
  });
  it('a última mudança de cada campo: pelo id do evento; o antigo, pelo nome quando só um campo tem esse nome', () => {
    const campos = [
      campo('h-pbx', { nome: 'Horário', produtoId: 'pbx' }), campo('h-chat', { nome: 'Horário', produtoId: 'chat' }),
      campo('obs1', { nome: 'Observação' }), campo('obs2', { nome: 'Observação', parte: 'Testes' }), campo('ramais', { nome: 'Ramais' }),
    ];
    const produtos = new Map([['pbx', { nome: 'LinePBX' }], ['chat', { nome: 'LineChat' }]]);
    const q = quandoDosCampos([
      { data: { campo: 'Ramais', campoId: 'ramais' }, em: '2026-12-01T10:00:00.000Z' },
      { data: { campo: 'Ramais', campoId: 'ramais' }, em: '2026-12-03T10:00:00.000Z' },
      { data: { campo: 'Horário (LinePBX)', de: null, para: '8h' }, em: '2026-12-02T10:00:00.000Z' },
      { data: { campo: 'Observação', para: 'x' }, em: '2026-12-02T11:00:00.000Z' },
      { data: { campo: 'Título', para: 'x' }, em: '2026-12-02T12:00:00.000Z' },
    ], campos, produtos);
    expect(Object.fromEntries(q)).toEqual({ ramais: '2026-12-03T10:00:00.000Z', 'h-pbx': '2026-12-02T10:00:00.000Z' });
  });
  it('cada item com a data e hora em que ficou feito (a marca da caixinha, a mudança do campo, o anexo); o não feito, sem data', () => {
    const campos = [
      campo('tarefas', { parte: 'Configuração', tipo: 'caixinhas', opcoes: [{ id: 'ura', nome: 'URA', ativa: true }, { id: 'fila', nome: 'Fila', ativa: true }] }),
      campo('ramais', { nome: 'Ramais', modoNoPortal: 've' }), campo('vazio', { nome: 'Vazio', modoNoPortal: 've' }), campo('doc', { nome: 'Contrato', tipo: 'documento', modoNoPortal: 've' }),
    ];
    const marcas = { tarefas: { ura: { porId: 'u1', porNome: null, em: '2026-12-05T09:00:00.000Z' } } };
    const r = itensDasPartesNoPortal(campos, [], { tarefas: ['ura'], ramais: '201' }, [], ['doc'], {}, new Map(), {
      campos: new Map([['ramais', '2026-12-04T08:00:00.000Z']]), marcas, anexos: new Map([['doc', '2026-12-06T07:00:00.000Z']]),
    });
    const itens = r.flatMap((p) => p.itens).map((i) => [i.nome, i.feitos, i.em, i.campoId]);
    expect(itens).toEqual(expect.arrayContaining([
      ['URA', 1, '2026-12-05T09:00:00.000Z', null], ['Fila', 0, null, null],
      ['Ramais', 1, '2026-12-04T08:00:00.000Z', 'ramais'], ['Vazio', 0, null, 'vazio'], ['Contrato', 1, '2026-12-06T07:00:00.000Z', 'doc'],
    ]));
  });
  it('os campos do portal: os que ele vê e os que ele preenche (os ativos do card); o que ninguém escolheu, e o de marcar, nunca (o que se vê deste são os itens)', () => {
    const campos = [
      campo('ve', { modoNoPortal: 've' }), campo('preenche', { modoNoPortal: 'preenche' }), campo('antigo', { noPortal: true }),
      campo('sem-escolha'), campo('desligado', { modoNoPortal: 've', ativo: false }), campo('outro', { modoNoPortal: 've', produtoId: 'chat' }),
      campo('caixinhas', { tipo: 'caixinhas', modoNoPortal: 've' }), campo('unica', { tipo: 'feito' }), campo('checklist', { tipo: 'checklist', modoNoPortal: 've' }),
    ];
    expect(camposDoPortal(campos, []).map((c) => c.id)).toEqual(['ve', 'preenche', 'antigo']);
    expect(campoPodeReceber({ tipo: 'texto', modoNoPortal: 've' })).toBe(false);
    expect(campoPodeReceber({ tipo: 'documento', modoNoPortal: 'preenche' })).toBe(true);
    // o arquivo: no campo que ele preenche e que recebe anexos (o documento sempre)
    expect(campoRecebeArquivoDoCliente({ tipo: 'texto_longo', modoNoPortal: 'preenche', anexos: true })).toBe(true);
    expect(campoRecebeArquivoDoCliente({ tipo: 'texto_longo', modoNoPortal: 'preenche', anexos: false })).toBe(false);
    expect(campoRecebeArquivoDoCliente({ tipo: 'texto_longo', modoNoPortal: 've', anexos: true })).toBe(false);
    expect(campoRecebeArquivoDoCliente({ tipo: 'documento', modoNoPortal: 'preenche' })).toBe(true);
  });
  it('"Não aparece" (2.6.4): o campo some da fase e dos campos do portal, em qualquer tipo; o resto da parte fica, e a equipe conta tudo', () => {
    expect(modoDoCampo({ tipo: 'sim_nao', modoNoPortal: 'oculto' })).toBe('oculto');
    expect(modoDoCampo({ tipo: 'caixinhas', modoNoPortal: 'oculto', noPortal: true })).toBe('oculto');
    expect(CampoGravarSchema.parse({ nome: 'Liberação SBC', tipo: 'sim_nao', modoNoPortal: 'oculto', noPortal: true })).toMatchObject({ modoNoPortal: 'oculto', noPortal: false });
    const campos = [
      campo('sbc', { nome: 'Liberação SBC', tipo: 'sim_nao', modoNoPortal: 'oculto' }), campo('ramais', { nome: 'Ramais', modoNoPortal: 've' }),
      campo('tarefas', { parte: 'Configuração', tipo: 'caixinhas', modoNoPortal: 'oculto', opcoes: [{ id: 'ura', nome: 'URA', ativa: true }] }),
    ];
    const valores = { sbc: true, ramais: '201', tarefas: ['ura'] };
    expect(itensDasPartesNoPortal(campos, [], valores).map((p) => [p.parte, p.itens.map((i) => i.nome)])).toEqual([['Curadoria', ['Ramais']]]);
    expect(camposDoPortal(campos, []).map((c) => c.id)).toEqual(['ramais']);
    expect(campoPodeReceber({ tipo: 'texto', modoNoPortal: 'oculto' })).toBe(false);
    expect(partesDoChamado(campos, [], valores).map((x) => [x.nome, x.feitos, x.total])).toEqual([['Curadoria', 2, 2], ['Configuração', 1, 1]]);
  });
  it('o checklist acompanha o campo de onde vêm os itens: se o campo não aparece, ele também não (o nome dele é o do campo); em "O cliente vê", aparece (2.6.4)', () => {
    const ura = campo('ura', { nome: 'Estrutura da URA', tipo: 'texto_longo', modoNoPortal: 'oculto' });
    const ramais = campo('ramais', { nome: 'Ramais', tipo: 'texto_longo', modoNoPortal: 've' });
    const checklist = (o: Partial<CampoPersonalizado> = {}) => campo('chk', { nome: 'Estrutura da URA (implantação)', parte: 'Implantação', tipo: 'checklist', origens: ['ura'], ...o });
    const nomes = (...cs: CampoPersonalizado[]) => itensDasPartesNoPortal(cs, [], { ura: 'Menu 1\nMenu 2', ramais: '201 Recepção' }).flatMap((p) => p.itens.map((i) => i.nome)).sort();
    expect(nomes(ura, ramais, checklist())).toEqual(['Ramais']);
    // o que foi excluído não conta; o que também tira de um campo que aparece continua
    expect(nomes(ura, ramais, checklist({ origens: ['ura', 'excluido'] }))).toEqual(['Ramais']);
    expect(nomes(ura, ramais, checklist({ origens: ['ura', 'ramais'] }))).toEqual(['Estrutura da URA (implantação)', 'Ramais']);
    expect(nomes(ura, ramais, checklist({ modoNoPortal: 've' }))).toEqual(['Estrutura da URA (implantação)', 'Ramais']);
    // o campo volta a aparecer: o checklist volta junto
    expect(nomes({ ...ura, modoNoPortal: 've' }, ramais, checklist())).toEqual(['Estrutura da URA', 'Estrutura da URA (implantação)', 'Ramais']);
    // o campo que ninguém escolheu também não aparece, e o checklist dele acompanha
    expect(nomes({ ...ura, modoNoPortal: null }, ramais, checklist())).toEqual(['Ramais']);
  });
  it('o portal manda as respostas e os arquivos (até 10 de uma vez)', () => {
    const a = { campoId: 'ramais', fileName: 'ramais.csv', conteudo: 'data:text/csv;base64,MjAx' };
    expect(PortalCamposSchema.parse({ campos: {} }).arquivos).toEqual([]);
    expect(PortalCamposSchema.parse({ campos: {}, arquivos: [a] }).arquivos).toHaveLength(1);
    expect(PortalCamposSchema.safeParse({ campos: {}, arquivos: Array(11).fill(a) }).success).toBe(false);
  });
});

describe('o histórico da resposta do portal (2.6.3)', () => {
  it('mandou, aprovou (editada) e descartou', () => {
    expect(textoDoEvento('portal', { acao: 'mandou', campos: ['Ramais e nomes (LinePBX)', 'Operadora atual'] })).toBe('mandou pelo portal para conferir: Ramais e nomes (LinePBX), Operadora atual');
    expect(textoDoEvento('portal', { acao: 'aprovou', campo: 'Ramais e nomes (LinePBX)' })).toBe('aprovou a resposta do portal em Ramais e nomes (LinePBX)');
    expect(textoDoEvento('portal', { acao: 'aprovou', campo: 'Ramais', editada: true })).toBe('aprovou a resposta do portal em Ramais (editada antes de aprovar)');
    expect(textoDoEvento('portal', { acao: 'descartou', campo: 'Ramais' })).toBe('descartou a resposta do portal em Ramais');
    expect(AprovarRespostaSchema.parse({})).toEqual({});
  });
});

describe('o que falta o cliente responder (2.6.3)', () => {
  it('só o que ele preenche, vazio e sem resposta esperando', () => {
    const r = (situacao: 'esperando' | 'descartada') => ({ situacao, valor: 'x', mandouValor: true, arquivos: [], por: 'Maria', em: '' });
    expect(pendentesDoCliente([
      { modo: 'preenche', valor: null, resposta: null }, { modo: 'preenche', valor: 'ok', resposta: null },
      { modo: 'preenche', valor: null, resposta: r('esperando') }, { modo: 'preenche', valor: null, resposta: r('descartada') },
      { modo: 've', valor: null, resposta: null },
    ])).toBe(2);
    expect(enderecoDoArquivoNoPortal('IMP-3', 'a1')).toBe('portal/implantacao/IMP-3/arquivos/a1');
  });
});
