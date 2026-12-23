/**
 * OS AJUSTES DO MÓDULO DE CHAMADOS (Patch 2.0, decisão 0047): os painéis, as etapas de cada painel,
 * a árvore de assuntos, os prazos e os avisos (o WhatsApp dos chamados). É de quem cuida dos chamados
 * (`tickets.manage`). Os agendados moram em outro arquivo (a rotina).
 *
 * As regras são as do `@gestor/shared` (as mesmas da prévia): o que um painel e uma etapa aceitam vem
 * dos schemas; a profundidade do assunto, de `nivelDoAssunto`; a lista colada, de `lerListaDeAssuntos`.
 * Aqui fica o que é do servidor: conferir o pedido contra o banco (a sigla que já existe, as pessoas,
 * o assunto irmão com o mesmo nome) e gravar junto o que precisa andar junto (a etapa que sai e os
 * chamados que estavam nela).
 *
 * Como no resto do módulo, quem grava a auditoria é a rota (é ela que sabe quem pediu e de onde):
 * cada função devolve o resultado e a frase da auditoria. A chave do WhatsApp nunca vai na frase nem
 * no "antes/depois".
 */
import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { newId, products, ticketFields, ticketPanels, ticketStages, ticketSubjects, tickets, users, type Db } from '@gestor/db';
import {
  escolhaDoPortal,
  AJUSTES_DO_PAINEL_DE_VENDAS, AJUSTES_PAINEL_PADRAO, CAMPOS_DO_PAINEL_DE_VENDAS, ajustesDoPainelCompletos, assuntoEDescendentes, caminhoDoAssunto, chaveDoCampo, CAMPOS_DO_SISTEMA, MODELO_DA_IMPLANTACAO, opcoesDaCaixinhaUnica, temOpcoesEscritas,
  ETAPAS_DO_PAINEL_DE_VENDAS, ETAPAS_DO_PAINEL_NOVO, etiquetasUnicas, MOTIVOS_DE_PERDA_PADRAO, NOME_TIPO_DE_PAINEL, problemaNasEtapasDoTipo,
  lerListaDeAssuntos, limparObrigatorios, MAX_CAMPOS_DO_PAINEL, MAX_NIVEL_ASSUNTO, MAX_OPCOES_DO_CAMPO, NOME_CAMPO_DO_SISTEMA, NOME_TIPO_CAMPO, TIPOS_QUE_GERAM_ITENS, nivelDoAssunto, nomeDoSistemaIgual,
  obrigatoriosDoPainel, paraBusca, situacaoDaEtapa,
  EVENTOS_AVISO, EXEMPLOS_DOS_AVISOS, NOME_EVENTO_AVISO, modeloDoAviso, modelosParaGuardar, preencherAviso, variaveisDesconhecidas,
  type EventoAviso, type ResultadoDaVenda, type TipoDePainel,
  type AjustesDoPainel, type AjustesPrazos, type Assunto, type AssuntoGravarSchema, type AvisosChamadosGravar, type AvisosChamadosTela, type CampoDoSistema,
  CampoGravarSchema, type CampoPersonalizado, type CamposDoSistemaSchema, type EtapasGravarSchema, type Nivel, type Obrigatorio, type OpcaoDoCampo,
  type Painel, type PainelGravarSchema, type TipoEtapa,
  mudancasDasCaixinhas, nomeCompletoDoCampo, opcaoDoModelo, type CaixinhasGravarSchema, type OpcaoDoModelo,
  gruposDoPainel, mesmoGrupo, tipoTroca, NOME_LUGAR_DO_GRUPO, type GrupoDeCampos, type GruposGravar,
  checklistLigadoNaImplantacao, GRUPO_DA_IMPLANTACAO, nomeDoChecklistDaImplantacao, podeLigarNaImplantacao,
  AJUSTES_DO_PAINEL_PESSOAL, ETAPAS_DO_PAINEL_PESSOAL, nomeDoPainelPessoal, siglasDoPainelPessoal,
} from '@gestor/shared';
import { BadRequest, Conflict, NotFound } from '../../plugins/errors.js';
import * as integ from '../integracoes.js';
import { assuntoDaLinha, campoDaLinha, carregarCampos, carregarPaineis, lerPrazos, painelDaLinha, podeTrabalhar, podeVerChamados, registrarEvento, type Ator } from './contexto.js';
import { gravarTeste, lerAvisos, mandarWhatsApp, type AvisosGuardados } from './whatsapp.js';

type PainelGravar = z.infer<typeof PainelGravarSchema>;
type EtapasGravar = z.infer<typeof EtapasGravarSchema>;
export type EtapaGravar = EtapasGravar['etapas'][number];
type AssuntoGravar = z.infer<typeof AssuntoGravarSchema>;
type CampoGravar = z.infer<typeof CampoGravarSchema>;
type CaixinhasGravar = z.infer<typeof CaixinhasGravarSchema>;
type CamposDoSistemaGravar = z.infer<typeof CamposDoSistemaSchema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type LinhaDaEtapa = typeof ticketStages.$inferSelect;

/** O resultado de uma mudança e o que vai para a auditoria. */
export type Gravado<T> = { valor: T; resumo: string; antes?: unknown; depois?: unknown };

/** A mensagem do teste do WhatsApp (a mesma da prévia). */
export const TEXTO_DO_TESTE = 'Teste do Ingline Gestão: os avisos dos chamados vão chegar por aqui.';
/** A primeira linha do exemplo de um aviso: quem recebe não confunde com um chamado de verdade. */
export const TESTE_DO_AVISO = '🧪 _Teste do Ingline Gestão: um exemplo da mensagem deste aviso (não é um chamado de verdade)._';

const unicos = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

// =====================================================================
//  O QUE TODOS USAM
// =====================================================================

/** O painel (fora da lixeira), ou 404. */
async function linhaDoPainel(db: Db, id: string) {
  const [p] = await db.select().from(ticketPanels).where(and(eq(ticketPanels.id, id), isNull(ticketPanels.deletedAt))).limit(1);
  if (!p) throw new NotFound('Painel');
  return p;
}

/** O painel pronto para a tela, com as etapas e quantos chamados abertos ele tem. */
async function painelPronto(db: Db, id: string): Promise<Painel> {
  const { paineis } = await carregarPaineis(db);
  const p = paineis.find((x) => x.id === id);
  if (!p) throw new NotFound('Painel');
  return p;
}

/** As pessoas citadas (supervisores, quem vê o painel, quem a etapa avisa) precisam existir. */
async function conferirPessoas(db: Db, ids: string[]) {
  const pedidas = unicos(ids);
  if (!pedidas.length) return;
  const achadas = await db.select({ id: users.id }).from(users).where(inArray(users.id, pedidas));
  if (achadas.length !== pedidas.length) throw new BadRequest('Uma das pessoas escolhidas não existe mais. Recarregue a tela e escolha de novo.');
}

/** O painel no "antes/depois" da auditoria (as etapas vão junto quando mudam na mesma janela). */
const painelParaAuditoria = (p: Painel) => ({
  nome: p.nome, sigla: p.sigla, descricao: p.descricao, cor: p.cor, tipo: p.tipo, acesso: p.acesso, pessoas: p.pessoas, ajustes: p.ajustes, ativo: p.ativo,
});
const etapaParaAuditoria = (e: { nome: string; tipo: string; nivel: number | null; obrigatorios: string[]; avisar: string[]; resultado?: string | null; abreImplantacao?: string | null; ligaNoCadastro?: boolean; recebeImplantacao?: boolean; abreFaturamento?: string | null }) =>
  ({
    nome: e.nome, tipo: e.tipo, nivel: e.nivel, obrigatorios: e.obrigatorios, avisar: e.avisar, ...(e.resultado ? { resultado: e.resultado } : {}),
    ...(e.abreImplantacao ? { abreImplantacao: e.abreImplantacao } : {}), ...(e.ligaNoCadastro ? { ligaNoCadastro: true } : {}),
    ...(e.recebeImplantacao ? { recebeImplantacao: true } : {}), ...(e.abreFaturamento ? { abreFaturamento: e.abreFaturamento } : {}),
  });
/** O tipo do painel guardado (Gestão, se for de antes do 2.0.1). */
const tipoDaLinha = (p: { kind: string }): TipoDePainel => (p.kind === 'vendas' ? 'vendas' : 'gestao');

/** O que pode ser pedido no painel agora: os campos do sistema que ele usa e os campos ativos dele. */
export async function obrigatoriosValidos(db: Db, p: typeof ticketPanels.$inferSelect): Promise<Obrigatorio[]> {
  return obrigatoriosDoPainel(ajustesDoPainelCompletos(p.settings as Partial<AjustesDoPainel>), await carregarCampos(db, p.id), tipoDaLinha(p));
}

/** As regras das etapas sem o que não vale mais no painel (o campo desligado ou desativado sai de todas). */
async function limparRegrasDasEtapas(tx: Tx, painelId: string, validos: Obrigatorio[]): Promise<string[]> {
  const etapas = await tx.select().from(ticketStages).where(and(eq(ticketStages.panelId, painelId), isNull(ticketStages.deletedAt))).orderBy(asc(ticketStages.sortOrder));
  const mudaram: string[] = [];
  for (const e of etapas) {
    const limpos = limparObrigatorios(e.requiredFields, validos);
    if (limpos.length === e.requiredFields.length) continue;
    await tx.update(ticketStages).set({ requiredFields: limpos }).where(eq(ticketStages.id, e.id));
    mudaram.push(e.name);
  }
  return mudaram;
}

// =====================================================================
//  OS PAINÉIS
// =====================================================================

/**
 * Cria (sem `id`) ou muda um painel. A sigla é única para sempre — um painel que saiu continua dono
 * dos códigos dos chamados dele (SUP-12 não pode passar a ser de outro) — e não muda depois do
 * primeiro chamado.
 *
 * As etapas podem vir junto (a janela do painel tem as etapas, ao criar e ao editar): ao criar, o
 * painel nasce com elas (sem a lista, com as quatro básicas); ao mudar, valem as regras de
 * `salvarEtapas`, e o painel e as etapas são gravados na mesma transação — se a etapa que sai tem
 * chamados sem destino, nada muda, nem o nome do painel.
 */
export async function gravarPainel(app: FastifyInstance, ator: Ator, id: string | null, d: PainelGravar, opts: { dono?: string } = {}): Promise<Gravado<Painel>> {
  const db = app.db;
  const atual = id ? await linhaDoPainel(db, id) : null;
  // o painel pessoal (2.4.7) é sempre só do dono: quem vê não muda pela janela (e ele continua de Gestão)
  const donoDoPainel = atual?.ownerId ?? opts.dono ?? null;
  if (donoDoPainel) d = { ...d, acesso: 'escolhidos', pessoas: [donoDoPainel], tipo: 'gestao', modelo: null };
  const sigla = d.sigla;
  if (atual && atual.key !== sigla && atual.nextNumber > 1) {
    throw new BadRequest(`A sigla ${atual.key} não muda mais: o painel já tem chamados (${atual.key}-1 em diante).`);
  }
  const [dono] = await db.select({ id: ticketPanels.id, nome: ticketPanels.name, saiu: ticketPanels.deletedAt }).from(ticketPanels)
    .where(eq(ticketPanels.key, sigla)).limit(1);
  if (dono && dono.id !== atual?.id) {
    throw new Conflict(dono.saiu
      ? `A sigla ${sigla} foi do painel ${dono.nome}, que saiu: os chamados dele ainda usam esses códigos. Escolha outra.`
      : `A sigla ${sigla} já é de outro painel.`);
  }
  const pessoas = unicos(d.pessoas);
  // o tipo (Gestão ou Vendas) é escolhido ao criar e não muda depois (o pedido de mudar fica de fora)
  const tipo: TipoDePainel = atual ? tipoDaLinha(atual) : d.tipo;
  // o modelo Implantação (2.3): só ao criar, num painel de Gestão — as etapas, os campos e os ajustes dele
  const modelo = !atual && tipo === 'gestao' && d.modelo === 'implantacao' ? MODELO_DA_IMPLANTACAO : null;
  const guardados = atual ? ajustesDoPainelCompletos(atual.settings as Partial<AjustesDoPainel>) : null;
  const deFabrica = tipo === 'vendas' ? AJUSTES_DO_PAINEL_DE_VENDAS : AJUSTES_PAINEL_PADRAO;
  // os campos do sistema que o painel usa: sem a lista no pedido, ficam como estão (quem muda é a aba
  // Campos); o painel novo nasce com o padrão (sem o alcance, "por enquanto"; o de Vendas, só com os produtos)
  const camposDesligados = d.ajustes.camposDesligados ?? guardados?.camposDesligados ?? (modelo ?? { ajustes: deFabrica }).ajustes.camposDesligados;
  // o que pode ser pedido neste painel (os campos do sistema ligados e os campos dele): o resto sai das regras
  const validos = obrigatoriosDoPainel({ camposDesligados }, atual ? await carregarCampos(db, atual.id) : [], tipo);
  const ajustes: AjustesDoPainel = {
    ...d.ajustes,
    // as opções do Tipo sem repetir (sem ligar para maiúscula e acento); sem a lista, ficam como estão
    tipos: etiquetasUnicas(d.ajustes.tipos ?? guardados?.tipos ?? deFabrica.tipos),
    paiEsperaFilhos: d.ajustes.paiEsperaFilhos ?? guardados?.paiEsperaFilhos ?? deFabrica.paiEsperaFilhos,
    supervisores: unicos(d.ajustes.supervisores),
    obrigatoriosAoAbrir: limparObrigatorios(d.ajustes.obrigatoriosAoAbrir, validos),
    camposDesligados: CAMPOS_DO_SISTEMA.filter((c) => camposDesligados.includes(c)),
    // os motivos de perda e a meta (do painel de Vendas): sem o campo no pedido, ficam como estão
    motivosDePerda: etiquetasUnicas(d.ajustes.motivosDePerda ?? guardados?.motivosDePerda ?? deFabrica.motivosDePerda),
    metaMensal: d.ajustes.metaMensal !== undefined ? d.ajustes.metaMensal : guardados?.metaMensal ?? null,
    // 2.4.11: o prazo escrito em cada chamado e a marca do chamado parado (sem o campo no pedido, ficam como estão)
    prazoManual: d.ajustes.prazoManual ?? guardados?.prazoManual ?? false,
    horasSemAtualizacao: d.ajustes.horasSemAtualizacao !== undefined ? d.ajustes.horasSemAtualizacao : guardados?.horasSemAtualizacao ?? null,
    // os grupos de campos (2.4) mudam na aba Campos: salvar o painel não mexe neles (o novo do modelo nasce com os do modelo)
    partes: guardados?.partes ?? modelo?.ajustes.partes ?? [],
    // a negociação não tem prazo nem fecha sozinha
    ...(tipo === 'vendas' ? { contaPrazo: false, fecharSozinhoDias: null, prazoManual: false } : {}),
    // a implantação também não (2.3: leva o tempo dela)
    ...(modelo ? { contaPrazo: modelo.ajustes.contaPrazo, fecharSozinhoDias: modelo.ajustes.fecharSozinhoDias } : {}),
  };
  if (tipo === 'vendas' && !ajustes.motivosDePerda.length) throw new BadRequest('O painel de Vendas precisa de pelo menos um motivo de perda.');
  await conferirPessoas(db, [...pessoas, ...ajustes.supervisores]);
  const campos = { name: d.nome, key: sigla, description: d.descricao, color: d.cor, access: d.acesso, memberIds: pessoas, settings: ajustes, active: d.ativo };
  const agora = new Date();

  if (!atual) {
    const novoId = newId();
    // as etapas da janela (todas novas: um painel novo não tem etapa nenhuma ainda) ou as de fábrica do tipo
    const etapas: EtapaGravar[] = d.etapas ?? (
      modelo ? modelo.etapas.map((e) => ({ ...e, resultado: null, abreImplantacao: null, ligaNoCadastro: !!e.ligaNoCadastro, recebeImplantacao: false, abreFaturamento: null }))
        : tipo === 'vendas' ? ETAPAS_DO_PAINEL_DE_VENDAS.map((e) => ({ ...e, abreImplantacao: null, ligaNoCadastro: false, recebeImplantacao: false, abreFaturamento: null }))
          : ETAPAS_DO_PAINEL_NOVO.map((e) => ({ ...e, resultado: null, abreImplantacao: null, ligaNoCadastro: false, recebeImplantacao: false, abreFaturamento: null }))
    ).map((e) => ({ ...e, avisar: [] }));
    const plano = await planejarEtapas(db, novoId, etapas, {}, validos, tipo);
    // o painel de Vendas nasce com os campos do Comercial do Helena (CNPJ, contatos, origem, indicação); o da
    // implantação (2.3), com os do Ingline - Ativações (a curadoria, a configuração e os testes de cada produto)
    const doCatalogo = modelo ? await db.select({ id: products.id, code: products.code }).from(products).where(isNull(products.deletedAt)) : [];
    const produtoDoCodigo = (code: string | null) => (code ? doCatalogo.find((x) => x.code === code)?.id ?? null : null);
    const camposDeFabrica: Array<{ nome: string; tipo: CampoPersonalizado['tipo']; dica: string; opcoes: readonly OpcaoDoModelo[]; incluirNaHora?: boolean; parte?: string; produtoId?: string | null; escolhidosEm?: string; anexos?: boolean }> = modelo
      // o campo de um produto que não está no catálogo fica de fora (os módulos não teriam de onde vir)
      ? modelo.campos.filter((c) => !c.produto || produtoDoCodigo(c.produto)).map((c) => ({ ...c, produtoId: produtoDoCodigo(c.produto) }))
      : tipo === 'vendas' ? [...CAMPOS_DO_PAINEL_DE_VENDAS] : [];
    await db.transaction(async (tx) => {
      const [ultimo] = await tx.select({ n: sql<number>`coalesce(max(${ticketPanels.sortOrder}), -1)::int` }).from(ticketPanels);
      await tx.insert(ticketPanels).values({ id: novoId, ...campos, kind: tipo, sortOrder: Number(ultimo?.n ?? -1) + 1, ownerId: opts.dono ?? null });
      await aplicarEtapas(tx, ator, plano, agora);
      if (camposDeFabrica.length) {
        const ids = camposDeFabrica.map(() => newId());
        await tx.insert(ticketFields).values(camposDeFabrica.map((c, ordem) => ({
          id: ids[ordem]!, panelId: novoId, name: c.nome, kind: c.tipo, help: c.dica, active: true, sortOrder: ordem,
          options: c.opcoes.map(opcaoDoModelo).map((o) => ({ id: newId(), nome: o.nome, ativa: true, ...(o.pasta ? { pasta: o.pasta } : {}) })), inlineOptions: !!c.incluirNaHora,
          section: c.parte ?? null, productId: c.produtoId ?? null, acceptsAttachments: !!c.anexos,
        })));
        // o checklist dos módulos (2.3) segue o campo de módulos do mesmo produto com o nome do modelo (o da Curadoria)
        for (const [i, c] of camposDeFabrica.entries()) {
          if (!c.escolhidosEm) continue;
          const j = camposDeFabrica.findIndex((x) => x.nome === c.escolhidosEm && (x.produtoId ?? null) === (c.produtoId ?? null));
          if (j >= 0) await tx.update(ticketFields).set({ followsFieldId: ids[j]! }).where(eq(ticketFields.id, ids[i]!));
        }
      }
    });
    const painel = await painelPronto(db, novoId);
    return {
      valor: painel,
      resumo: `Criou o painel ${painel.nome} (${painel.sigla}${tipo === 'vendas' ? `, de ${NOME_TIPO_DE_PAINEL.vendas}` : modelo ? ', pelo modelo Implantação' : ''}), com as etapas ${lista(painel.etapas.map((e) => e.nome))}`
        + (camposDeFabrica.length ? (modelo ? ` e ${camposDeFabrica.length} campos (a curadoria, a configuração e os testes)` : ` e os campos ${lista(camposDeFabrica.map((c) => c.nome))}`) : ''),
      depois: { ...painelParaAuditoria(painel), etapas: painel.etapas.map(etapaParaAuditoria), ...(camposDeFabrica.length ? { campos: camposDeFabrica.map((c) => c.nome) } : {}) },
    };
  }

  // as etapas que vieram junto: conferidas antes de gravar qualquer coisa (o destino dos chamados também)
  const plano = d.etapas ? await planejarEtapas(db, atual.id, d.etapas, d.destino, validos, tipo) : null;
  const antes = painelParaAuditoria(painelDaLinha(atual, []));
  let movidos: Movido[] = [];
  await db.transaction(async (tx) => {
    await tx.update(ticketPanels).set({ ...campos, updatedAt: agora }).where(eq(ticketPanels.id, atual.id));
    if (plano) movidos = await aplicarEtapas(tx, ator, plano, agora);
    // sem as etapas no pedido, as regras delas também deixam de pedir o que o painel não usa mais
    else await limparRegrasDasEtapas(tx, atual.id, validos);
  });
  const painel = await painelPronto(db, atual.id);
  const etapas = plano ? resumoDasEtapas(plano, movidos) : null;
  const mudancas = [
    antes.nome !== painel.nome ? `antes se chamava ${antes.nome}` : '',
    antes.sigla !== painel.sigla ? `a sigla era ${antes.sigla}` : '',
    antes.ativo !== painel.ativo ? (painel.ativo ? 'reativou' : 'desativou') : '',
  ].filter(Boolean);
  const partes = [mudancas.join(', '), etapas?.partes.length ? `nas etapas, ${etapas.partes.join('; ')}` : ''].filter(Boolean);
  return {
    valor: painel,
    resumo: `Alterou o painel ${painel.nome} (${painel.sigla})${partes.length ? `: ${partes.join('; ')}` : ''}`,
    antes: etapas ? { ...antes, etapas: etapas.antes } : antes,
    depois: etapas ? { ...painelParaAuditoria(painel), etapas: etapas.depois } : painelParaAuditoria(painel),
  };
}

/**
 * Tira o painel (vai para a lixeira, `deletedAt`). Só sem chamados por fechar: o resolvido também
 * conta, porque ainda espera o cliente (e o "fecha sozinho") — num painel que saiu, ele ficaria
 * esquecido. E o módulo não fica sem painel nenhum (o robô abre no primeiro painel ativo).
 */
export async function removerPainel(app: FastifyInstance, id: string): Promise<Gravado<{ ok: true }>> {
  const db = app.db;
  const p = await linhaDoPainel(db, id);
  // o pessoal (2.4.7) é de uma pessoa e volta sozinho: não sai (o administrador, que o vê, pode desativar)
  if (p.ownerId) throw new BadRequest('O painel pessoal não sai: ele é de uma pessoa (dá para desativar na janela dele).');
  const [abertos] = await db.select({ n: sql<number>`count(*)::int` }).from(tickets)
    .innerJoin(ticketStages, eq(ticketStages.id, tickets.stageId))
    .where(and(eq(tickets.panelId, id), isNull(tickets.deletedAt), inArray(ticketStages.kind, ['entrada', 'andamento', 'resolvido'])));
  const n = Number(abertos?.n ?? 0);
  if (n) {
    throw new BadRequest(
      `O painel ${p.name} ainda tem ${plural(n, 'chamado que não foi fechado', 'chamados que não foram fechados')}. Feche ou passe para outro painel antes de tirar o painel.`,
      { naoFechados: n },
    );
  }
  const [outros] = await db.select({ n: sql<number>`count(*)::int` }).from(ticketPanels).where(and(isNull(ticketPanels.deletedAt), ne(ticketPanels.id, id)));
  if (!Number(outros?.n ?? 0)) throw new BadRequest('O módulo precisa de pelo menos um painel: crie outro antes de tirar este.');
  const agora = new Date();
  await db.update(ticketPanels).set({ deletedAt: agora, updatedAt: agora }).where(eq(ticketPanels.id, id));
  return { valor: { ok: true }, resumo: `Tirou o painel ${p.name} (${p.key})` };
}

// =====================================================================
//  AS ETAPAS
// =====================================================================

/**
 * As datas que acompanham a situação nova do chamado (as mesmas contas do mover): resolvido ganha a
 * data de resolvido; fechado, a de fechado; voltar a ficar aberto limpa as duas. Sem isso, um chamado
 * "Em andamento" com data de resolvido teria o prazo de solução cumprido, e um "Resolvido" sem data
 * nunca fecharia sozinho.
 */
function datasDaSituacao(tipo: TipoEtapa, agora: Date) {
  const s = situacaoDaEtapa(tipo);
  if (s === 'resolvido') return { resolvedAt: sql`coalesce(${tickets.resolvedAt}, ${agora})`, closedAt: null };
  if (s === 'fechado') return { closedAt: agora, resolvedAt: sql`coalesce(${tickets.resolvedAt}, ${agora})` };
  return { resolvedAt: null, closedAt: null };
}

/**
 * Grava as etapas do painel, na ordem da lista: as que vêm com id ficam (nome, tipo, nível, ordem,
 * obrigatórios, quem avisar), as sem id entram e as que não vieram saem (`deletedAt`). A etapa que
 * sai com chamados precisa de um destino (uma das que ficam): os chamados vão para lá, com o
 * histórico dizendo por quê. Tudo numa transação: nenhum chamado fica numa etapa que não existe.
 *
 * O que NÃO acontece nesse movimento (é arrumação do painel, não trabalho no chamado): não confere os
 * obrigatórios do destino, não conta como primeira resposta nem como "reaberto", não avisa a equipe
 * e não dispara webhook — mudar 300 fechados de etapa não pode virar 300 mensagens.
 *
 * A janela do painel grava as etapas junto com o painel (`gravarPainel`); esta é a entrada só das
 * etapas (as mesmas regras: `planejarEtapas` confere, `aplicarEtapas` grava).
 */
export async function salvarEtapas(app: FastifyInstance, ator: Ator, painelId: string, d: EtapasGravar): Promise<Gravado<Painel>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  const plano = await planejarEtapas(db, painelId, d.etapas, d.destino, await obrigatoriosValidos(db, p), tipoDaLinha(p));
  const agora = new Date();
  let movidos: Movido[] = [];
  await db.transaction(async (tx) => {
    movidos = await aplicarEtapas(tx, ator, plano, agora);
    await tx.update(ticketPanels).set({ updatedAt: agora }).where(eq(ticketPanels.id, painelId));
  });
  const r = resumoDasEtapas(plano, movidos);
  return {
    valor: await painelPronto(db, painelId),
    resumo: `Mudou as etapas do painel ${p.name}${r.partes.length ? `: ${r.partes.join('; ')}` : ''}`,
    antes: r.antes, depois: r.depois,
  };
}

/** Os chamados que mudaram de etapa porque a etapa deles saiu (para a frase da auditoria). */
export type Movido = { de: string; para: string; n: number };
/** A lista de etapas já conferida contra o banco, pronta para gravar (nada foi gravado ainda). */
export type PlanoDasEtapas = {
  painelId: string;
  atuais: LinhaDaEtapa[];
  porId: Map<string, LinhaDaEtapa>;
  /** a lista final, na ordem: as novas já com o id que vão ter */
  novas: Array<{ id: string; nova: boolean; ordem: number; nome: string; tipo: TipoEtapa; nivel: Nivel | null; obrigatorios: Obrigatorio[]; avisar: string[]; resultado: ResultadoDaVenda | null; abreImplantacao: string | null; ligaNoCadastro: boolean; recebeImplantacao: boolean; abreFaturamento: string | null }>;
  saem: LinhaDaEtapa[];
  destino: Record<string, string>;
};

/**
 * Confere a lista de etapas contra o banco, sem gravar nada: as que vêm com id são deste painel (uma
 * vez só), as pessoas avisadas existem, e a etapa que sai com chamados tem destino (senão, 400 com
 * as etapas e quantos chamados cada uma tem — a tela pergunta para onde vão). Num painel novo não há
 * etapa nenhuma: toda etapa com id é recusada.
 */
export async function planejarEtapas(db: Db, painelId: string, etapas: EtapaGravar[], destino: Record<string, string>, validos: Obrigatorio[], tipo: TipoDePainel): Promise<PlanoDasEtapas> {
  // o painel de Vendas acaba em Ganho e Perdido (uma de cada, as duas fechando); o de Gestão não tem resultado
  const problema = problemaNasEtapasDoTipo(tipo, etapas);
  if (problema) throw new BadRequest(problema);
  const atuais = await db.select().from(ticketStages)
    .where(and(eq(ticketStages.panelId, painelId), isNull(ticketStages.deletedAt))).orderBy(asc(ticketStages.sortOrder));
  const porId = new Map(atuais.map((e) => [e.id, e]));

  // as que vêm com id são deste painel, uma vez só
  const ficam = new Set<string>();
  for (const e of etapas) {
    if (!e.id) continue;
    if (!porId.has(e.id)) throw new BadRequest(`A etapa ${e.nome} não é deste painel (ou já saiu). Recarregue a tela e tente de novo.`);
    if (ficam.has(e.id)) throw new BadRequest(`A etapa ${e.nome} apareceu duas vezes na lista.`);
    ficam.add(e.id);
  }
  // as novas ganham o id já aqui (para a resposta e para o destino dos chamados da lixeira)
  // o que a etapa pede, só o que vale no painel (o campo desligado ou desativado não trava ninguém)
  const novas = etapas.map((e, ordem) => ({
    id: e.id ?? newId(), nova: !e.id, ordem, nome: e.nome, tipo: e.tipo, nivel: e.nivel,
    obrigatorios: limparObrigatorios(e.obrigatorios, validos), avisar: unicos(e.avisar), resultado: e.resultado ?? null,
    // a implantação (2.3): abrir é da negociação (o painel de Vendas), numa etapa que não fecha; ligar no cadastro é do
    // chamado (o painel de Gestão)
    abreImplantacao: tipo === 'vendas' && !e.resultado ? e.abreImplantacao ?? null : null,
    ligaNoCadastro: tipo === 'gestao' && !!e.ligaNoCadastro,
    // e a de Vendas, fora do Ganho e do Perdido, que recebe a negociação quando a implantação termina
    recebeImplantacao: tipo === 'vendas' && !e.resultado && !!e.recebeImplantacao,
    // 2.4.11: a de Gestão que abre o card de faturamento (no administrativo)
    abreFaturamento: tipo === 'gestao' ? e.abreFaturamento ?? null : null,
  }));
  if (novas.filter((e) => e.recebeImplantacao).length > 1) throw new BadRequest('Só uma etapa recebe a negociação quando a implantação termina: escolha uma.');
  await conferirPessoas(db, novas.flatMap((e) => e.avisar));
  const destinos = [...new Set(novas.map((e) => e.abreImplantacao).filter((x): x is string => !!x))];
  if (destinos.length) {
    const achados = await db.select({ id: ticketPanels.id, nome: ticketPanels.name, kind: ticketPanels.kind }).from(ticketPanels)
      .where(and(inArray(ticketPanels.id, destinos), isNull(ticketPanels.deletedAt)));
    for (const id of destinos) {
      const p = achados.find((x) => x.id === id);
      if (!p || id === painelId) throw new BadRequest('O painel da implantação escolhido numa etapa não existe mais. Recarregue a tela e escolha de novo.');
      if (p.kind === 'vendas') throw new BadRequest(`A implantação abre num painel de chamados (Gestão): o ${p.nome} é de Vendas.`);
    }
  }
  // 2.4.11: o card de faturamento abre noutro painel de Gestão (o administrativo), que existe
  const doFaturamento = [...new Set(novas.map((e) => e.abreFaturamento).filter((x): x is string => !!x))];
  if (doFaturamento.length) {
    const achados = await db.select({ id: ticketPanels.id, nome: ticketPanels.name, kind: ticketPanels.kind, dono: ticketPanels.ownerId }).from(ticketPanels)
      .where(and(inArray(ticketPanels.id, doFaturamento), isNull(ticketPanels.deletedAt)));
    for (const id of doFaturamento) {
      const p = achados.find((x) => x.id === id);
      if (!p) throw new BadRequest('O painel do faturamento escolhido numa etapa não existe mais. Recarregue a tela e escolha de novo.');
      if (id === painelId) throw new BadRequest('O card de faturamento abre noutro painel (o administrativo), não neste.');
      if (p.kind === 'vendas') throw new BadRequest(`O card de faturamento abre num painel de chamados (Gestão): o ${p.nome} é de Vendas.`);
      if (p.dono) throw new BadRequest(`O card de faturamento abre num painel da equipe: o ${p.nome} é um painel pessoal.`);
    }
  }

  // as que saem: com chamados (fora da lixeira, que é o que a equipe vê), precisam de destino
  const saem = atuais.filter((e) => !ficam.has(e.id));
  const contagem = saem.length
    ? await db.select({ stageId: tickets.stageId, n: sql<number>`count(*)::int` }).from(tickets)
      .where(and(inArray(tickets.stageId, saem.map((e) => e.id)), isNull(tickets.deletedAt))).groupBy(tickets.stageId)
    : [];
  const chamadosEm = new Map(contagem.map((c) => [c.stageId, Number(c.n)]));
  const semDestino = saem
    .map((e) => ({ id: e.id, nome: e.name, chamados: chamadosEm.get(e.id) ?? 0 }))
    .filter((e) => e.chamados > 0 && !ficam.has(destino[e.id] ?? ''));
  if (semDestino.length) {
    throw new BadRequest(
      semDestino.map((e) => `A etapa ${e.nome} tem ${plural(e.chamados, 'chamado', 'chamados')}: escolha para onde ${e.chamados === 1 ? 'ele vai' : 'eles vão'}.`).join(' '),
      { etapas: semDestino },
    );
  }
  return { painelId, atuais, porId, novas, saem, destino };
}

/** Grava o plano dentro da transação de quem chamou e devolve os chamados que mudaram de etapa. */
export async function aplicarEtapas(tx: Tx, ator: Ator, plano: PlanoDasEtapas, agora: Date): Promise<Movido[]> {
  const { painelId, porId, novas, saem, destino } = plano;
  const finais = new Map(novas.map((e) => [e.id, e]));
  /** Sem destino escolhido (a etapa só tinha chamados na lixeira): uma do mesmo tipo, senão a de entrada. */
  const destinoDe = (e: LinhaDaEtapa) =>
    finais.get(destino[e.id] ?? '') ?? novas.find((x) => x.tipo === e.kind) ?? novas.find((x) => x.tipo === 'entrada') ?? novas[0]!;
  const movidos: Movido[] = [];

  for (const e of novas) {
    const campos = {
      name: e.nome, kind: e.tipo, level: e.nivel, sortOrder: e.ordem, requiredFields: e.obrigatorios, notifyUserIds: e.avisar, outcome: e.resultado,
      opensPanelId: e.abreImplantacao, activatesProducts: e.ligaNoCadastro, receivesImplementation: e.recebeImplantacao,
      opensBillingPanelId: e.abreFaturamento,
    };
    if (e.nova) await tx.insert(ticketStages).values({ id: e.id, panelId: painelId, ...campos });
    else await tx.update(ticketStages).set(campos).where(eq(ticketStages.id, e.id));
  }
  // a etapa que mudou de tipo muda o que os chamados dela são (aberto, resolvido, fechado): as datas acompanham
  for (const e of novas) {
    const antes = porId.get(e.id);
    if (antes && situacaoDaEtapa(antes.kind as TipoEtapa) !== situacaoDaEtapa(e.tipo)) {
      await tx.update(tickets).set({ ...datasDaSituacao(e.tipo, agora), updatedAt: agora }).where(eq(tickets.stageId, e.id));
    }
  }
  // os chamados das que saem vão para o destino (os da lixeira também: restaurados, voltam para uma etapa que existe)
  for (const e of saem) {
    const para = destinoDe(e);
    const linhas = await tx.select({ id: tickets.id, deletedAt: tickets.deletedAt }).from(tickets).where(eq(tickets.stageId, e.id));
    if (linhas.length) {
      const mudaSituacao = situacaoDaEtapa(e.kind as TipoEtapa) !== situacaoDaEtapa(para.tipo);
      // chegam no destino sem lugar escolhido (2.1: mudar de etapa apaga o lugar no quadro)
      await tx.update(tickets).set({ stageId: para.id, boardPosition: null, updatedAt: agora, ...(mudaSituacao ? datasDaSituacao(para.tipo, agora) : {}) })
        .where(eq(tickets.stageId, e.id));
      for (const t of linhas) {
        await registrarEvento(tx, t.id, 'etapa', ator, {
          de: { id: e.id, nome: e.name, nivel: e.level }, para: { id: para.id, nome: para.nome, nivel: para.nivel },
          motivo: `a etapa ${e.name} saiu do painel`, sentido: null,
        }, agora);
      }
      const vivos = linhas.filter((t) => !t.deletedAt).length;
      if (vivos) movidos.push({ de: e.name, para: para.nome, n: vivos });
    }
    await tx.update(ticketStages).set({ deletedAt: agora }).where(eq(ticketStages.id, e.id));
  }
  return movidos;
}

/**
 * O que mudou nas etapas, em frase ("entrou X; saiu Y; renomeou A → B; mudou a ordem; ajustou N2"), e
 * o antes/depois da auditoria (onde está o detalhe de cada etapa).
 */
export function resumoDasEtapas(plano: PlanoDasEtapas, movidos: Movido[]) {
  const { atuais, porId, novas, saem } = plano;
  const entraram = novas.filter((e) => e.nova).map((e) => e.nome);
  const ficaram = novas.filter((e) => !e.nova);
  const renomeadas = ficaram.filter((e) => porId.get(e.id)!.name !== e.nome).map((e) => `${porId.get(e.id)!.name} → ${e.nome}`);
  const mesmaLista = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
  const ajustadas = ficaram.filter((e) => {
    const a = porId.get(e.id)!;
    return a.kind !== e.tipo || (a.level ?? null) !== e.nivel || (a.outcome ?? null) !== e.resultado || !mesmaLista(a.requiredFields, e.obrigatorios) || !mesmaLista(a.notifyUserIds, e.avisar)
      || (a.opensPanelId ?? null) !== e.abreImplantacao || a.activatesProducts !== e.ligaNoCadastro || a.receivesImplementation !== e.recebeImplantacao
      || (a.opensBillingPanelId ?? null) !== e.abreFaturamento;
  }).map((e) => e.nome);
  const ordemAntes = atuais.filter((e) => ficaram.some((x) => x.id === e.id)).map((e) => e.id).join();
  const partes = [
    entraram.length ? `entrou ${lista(entraram)}` : '',
    saem.length ? `saiu ${lista(saem.map((e) => e.name))}` : '',
    renomeadas.length ? `renomeou ${lista(renomeadas)}` : '',
    ...movidos.map((m) => `${plural(m.n, 'chamado foi', 'chamados foram')} de ${m.de} para ${m.para}`),
    ordemAntes !== ficaram.map((e) => e.id).join() ? 'mudou a ordem' : '',
    ajustadas.length ? `ajustou ${lista(ajustadas)}` : '',
  ].filter(Boolean);
  return {
    partes,
    antes: atuais.map((e) => etapaParaAuditoria({ nome: e.name, tipo: e.kind, nivel: e.level, obrigatorios: e.requiredFields, avisar: e.notifyUserIds, resultado: e.outcome, abreImplantacao: e.opensPanelId, ligaNoCadastro: e.activatesProducts, recebeImplantacao: e.receivesImplementation, abreFaturamento: e.opensBillingPanelId })),
    depois: novas.map(etapaParaAuditoria),
  };
}

// =====================================================================
//  OS ASSUNTOS (a árvore de até 3 níveis)
// =====================================================================

async function assuntosDoPainel(db: Db, painelId: string): Promise<Assunto[]> {
  return (await db.select().from(ticketSubjects).where(eq(ticketSubjects.panelId, painelId))).map(assuntoDaLinha);
}

/** Quantos níveis a árvore de um assunto ocupa (1 = ele sozinho). */
function alturaDoAssunto(id: string, todos: Assunto[], n = 0): number {
  if (n > 10) return 1;
  const filhos = todos.filter((a) => a.paiId === id);
  return 1 + Math.max(0, ...filhos.map((f) => alturaDoAssunto(f.id, todos, n + 1)));
}

/** O caminho do assunto em pedaços ("Ramal", "Configuração"), do de cima para baixo. */
function partesDoCaminho(id: string, porId: Map<string, Assunto>): string[] {
  const partes: string[] = [];
  for (let a = porId.get(id), n = 0; a && n < 10; n++) { partes.unshift(a.nome); a = a.paiId ? porId.get(a.paiId) : undefined; }
  return partes;
}

/**
 * Confere o lugar do assunto na árvore: o de cima é do mesmo painel, não faz círculo, a árvore não
 * passa de 3 níveis (contando os que já estão embaixo dele) e não há irmão com o mesmo nome (sem
 * ligar para maiúscula e acento: "Configuracao" e "Configuração" são o mesmo assunto).
 */
function conferirLugar(todos: Assunto[], id: string | null, d: AssuntoGravar) {
  if (d.paiId) {
    if (d.paiId === id) throw new BadRequest('Um assunto não pode ficar dentro dele mesmo.');
    if (!todos.some((a) => a.id === d.paiId)) throw new BadRequest('O assunto de cima precisa ser deste mesmo painel.');
    if (id && assuntoEDescendentes(id, todos).has(d.paiId)) {
      throw new BadRequest(`Isso faria um círculo: ${caminhoDoAssunto(d.paiId, todos)} está dentro deste assunto.`);
    }
  }
  const altura = id ? alturaDoAssunto(id, todos) : 1;
  if (nivelDoAssunto(d.paiId, todos) + altura > MAX_NIVEL_ASSUNTO) {
    throw new BadRequest(`Os assuntos vão até ${MAX_NIVEL_ASSUNTO} níveis (como Ramal › Configuração › Identidade)${altura > 1 ? `, e ${d.nome} tem assuntos embaixo dele` : ''}.`);
  }
  const igual = todos.find((a) => a.id !== id && a.paiId === d.paiId && paraBusca(a.nome) === paraBusca(d.nome));
  if (igual) throw new Conflict(`Já existe o assunto ${caminhoDoAssunto(igual.id, todos)} neste painel.`);
}

const proximaOrdem = (irmaos: Assunto[]) => Math.max(-1, ...irmaos.map((a) => a.ordem)) + 1;
const assuntoParaAuditoria = (a: Assunto) => ({ nome: a.nome, paiId: a.paiId, descricao: a.descricao, ativo: a.ativo, checklist: a.checklist, dePara: a.dePara, prazoSolucao: a.prazoSolucao });

export async function criarAssunto(app: FastifyInstance, painelId: string, d: AssuntoGravar): Promise<Gravado<Assunto>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  const todos = await assuntosDoPainel(db, painelId);
  conferirLugar(todos, null, d);
  const [linha] = await db.insert(ticketSubjects).values({
    id: newId(), panelId: painelId, parentId: d.paiId, name: d.nome, description: d.descricao, active: d.ativo,
    sortOrder: proximaOrdem(todos.filter((a) => a.paiId === d.paiId)), checklist: unicos(d.checklist), aliases: unicos(d.dePara),
    resolutionMinutes: d.prazoSolucao ?? null,
  }).returning();
  const a = assuntoDaLinha(linha!);
  return { valor: a, resumo: `Criou o assunto ${caminhoDoAssunto(a.id, [...todos, a])} no painel ${p.name}`, depois: assuntoParaAuditoria(a) };
}

export async function alterarAssunto(app: FastifyInstance, id: string, d: AssuntoGravar): Promise<Gravado<Assunto>> {
  const db = app.db;
  const [linha] = await db.select().from(ticketSubjects).where(eq(ticketSubjects.id, id)).limit(1);
  if (!linha) throw new NotFound('Assunto');
  // o assunto de um painel que saiu saiu junto
  const p = await linhaDoPainel(db, linha.panelId).catch(() => { throw new NotFound('Assunto'); });
  const todos = await assuntosDoPainel(db, linha.panelId);
  conferirLugar(todos, id, d);
  const antes = assuntoDaLinha(linha);
  const mudouDeLugar = antes.paiId !== d.paiId;
  const [nova] = await db.update(ticketSubjects).set({
    parentId: d.paiId, name: d.nome, description: d.descricao, active: d.ativo, checklist: unicos(d.checklist), aliases: unicos(d.dePara),
    // sem a chave do prazo, o prazo fica (2.4.8)
    ...(d.prazoSolucao !== undefined ? { resolutionMinutes: d.prazoSolucao } : {}),
    // mudou de lugar na árvore: vai para o fim da lista dos irmãos novos
    ...(mudouDeLugar ? { sortOrder: proximaOrdem(todos.filter((a) => a.paiId === d.paiId && a.id !== id)) } : {}),
    updatedAt: new Date(),
  }).where(eq(ticketSubjects.id, id)).returning();
  const a = assuntoDaLinha(nova!);
  const depoisDaArvore = todos.map((x) => (x.id === id ? a : x));
  const caminhoAntes = caminhoDoAssunto(id, todos);
  const caminhoDepois = caminhoDoAssunto(id, depoisDaArvore);
  const como = antes.ativo !== a.ativo ? (a.ativo ? 'Reativou' : 'Desativou') : 'Alterou';
  return {
    valor: a,
    resumo: `${como} o assunto ${caminhoDepois} no painel ${p.name}${caminhoAntes !== caminhoDepois ? ` (antes: ${caminhoAntes})` : ''}`,
    antes: assuntoParaAuditoria(antes), depois: assuntoParaAuditoria(a),
  };
}

/**
 * A lista colada vira a árvore de uma vez (quando a lista nova da equipe fechar): `lerListaDeAssuntos`
 * lê o texto ("Ramal - Configuração - Identidade", um por linha); aqui cada assunto é achado pelo
 * caminho (sem ligar para maiúscula e acento) e só o que falta é criado. Os que já existem não mudam.
 */
export async function colarAssuntos(app: FastifyInstance, painelId: string, texto: string): Promise<Gravado<{ criados: number; jaExistiam: number }>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  // um nome do caminho longo demais (mais de 80 letras) não vira assunto: a linha inteira fica de fora
  const itens = lerListaDeAssuntos(texto).filter((i) => i.caminho.every((x) => x.length <= 80));
  if (!itens.length) throw new BadRequest('Não achei nenhum assunto no texto. Cole um por linha, como "Ramal - Configuração - Identidade".');
  let criados = 0;
  let jaExistiam = 0;
  const novos: string[] = [];
  await db.transaction(async (tx) => {
    const todos = (await tx.select().from(ticketSubjects).where(eq(ticketSubjects.panelId, painelId))).map(assuntoDaLinha);
    const porId = new Map(todos.map((a) => [a.id, a]));
    const chave = (partes: string[]) => partes.map((x) => paraBusca(x)).join('\n');
    const porCaminho = new Map<string, string>();
    for (const a of todos) {
      const c = chave(partesDoCaminho(a.id, porId));
      if (!porCaminho.has(c)) porCaminho.set(c, a.id);
    }
    const ordens = new Map<string | null, number>();
    const proxima = (pai: string | null) => {
      const n = ordens.get(pai) ?? proximaOrdem(todos.filter((a) => a.paiId === pai));
      ordens.set(pai, n + 1);
      return n;
    };
    const criar = async (partes: string[], paiId: string | null, descricao: string | null) => {
      const id = newId();
      await tx.insert(ticketSubjects).values({ id, panelId: painelId, parentId: paiId, name: partes[partes.length - 1]!, description: descricao, sortOrder: proxima(paiId) });
      porCaminho.set(chave(partes), id);
      novos.push(partes.join(' › '));
      criados++;
      return id;
    };
    for (const item of itens) {
      // os pais vêm antes dos filhos na lista; se algum faltar, é criado aqui (nada se perde)
      let paiId: string | null = null;
      for (let i = 1; i <= item.caminho.length; i++) {
        const partes = item.caminho.slice(0, i);
        paiId = porCaminho.get(chave(partes)) ?? await criar(partes, paiId, null);
      }
      const partes = [...item.caminho, item.nome];
      if (porCaminho.has(chave(partes))) { jaExistiam++; continue; }
      await criar(partes, paiId, item.descricao);
    }
  });
  return {
    valor: { criados, jaExistiam },
    resumo: `Colou a lista de assuntos no painel ${p.name}: ${plural(criados, 'criado', 'criados')}, ${plural(jaExistiam, 'já existia', 'já existiam')}`,
    depois: { criados: novos },
  };
}

// =====================================================================
//  OS CAMPOS DE CADA PAINEL (o pedido do Luan na prévia: o painel sem assuntos, com outros campos)
// =====================================================================

const campoParaAuditoria = (c: CampoPersonalizado) => ({
  nome: c.nome, tipo: c.tipo, dica: c.dica, opcoes: c.tipo === 'modulos' ? [] : c.opcoes, ativo: c.ativo, incluirNaHora: c.incluirNaHora,
  ...(c.parte ? { parte: c.parte } : {}), ...(c.produtoId ? { produtoId: c.produtoId } : {}), ...(c.escolhidosEm ? { escolhidosEm: c.escolhidosEm } : {}), ...(c.anexos ? { anexos: true } : {}),
  ...(c.largura ? { largura: c.largura } : {}), ...(c.origens?.length ? { origens: c.origens } : {}), ...(c.modoNoPortal ? { modoNoPortal: c.modoNoPortal } : {}),
});

/**
 * Liga e desliga os campos do sistema no painel (o Assunto, o Tipo, a Gravidade, o Alcance, os
 * Produtos, as Operadoras) e grava as opções do Tipo. O que deixa de existir no painel sai das regras
 * (para abrir e de cada etapa) na mesma transação: um campo desligado nunca trava um chamado. O valor
 * que os chamados já tinham fica guardado (volta se o campo for ligado de novo).
 */
export async function salvarCamposDoSistema(app: FastifyInstance, painelId: string, d: CamposDoSistemaGravar): Promise<Gravado<Painel>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  const antes = ajustesDoPainelCompletos(p.settings as Partial<AjustesDoPainel>);
  const desligados = CAMPOS_DO_SISTEMA.filter((c) => d.desligados.includes(c));
  const campos = await carregarCampos(db, painelId);
  // ligar de novo um campo do sistema com o mesmo nome de um campo do painel daria dois "Assunto" na ficha
  const igual = campos.find((x) => x.ativo && nomeDoSistemaIgual(x.nome, { camposDesligados: desligados }) && !nomeDoSistemaIgual(x.nome, antes));
  if (igual) {
    throw new Conflict(`O painel ${p.name} tem o campo ${igual.nome}: renomeie ou desative esse campo antes de ligar o ${nomeDoSistemaIgual(igual.nome, { camposDesligados: desligados })} do sistema.`);
  }
  const validos = obrigatoriosDoPainel({ camposDesligados: desligados }, campos);
  const depois: AjustesDoPainel = {
    ...antes, camposDesligados: desligados, tipos: etiquetasUnicas(d.tipos),
    obrigatoriosAoAbrir: limparObrigatorios(antes.obrigatoriosAoAbrir, validos),
  };
  const agora = new Date();
  let etapasLimpas: string[] = [];
  await db.transaction(async (tx) => {
    await tx.update(ticketPanels).set({ settings: depois, updatedAt: agora }).where(eq(ticketPanels.id, painelId));
    etapasLimpas = await limparRegrasDasEtapas(tx, painelId, validos);
  });
  const nomes = (xs: CampoDoSistema[]) => lista(xs.map((c) => NOME_CAMPO_DO_SISTEMA[c]));
  const desligou = desligados.filter((c) => !antes.camposDesligados.includes(c));
  const ligou = antes.camposDesligados.filter((c) => !desligados.includes(c));
  const saiuDe = [...(depois.obrigatoriosAoAbrir.length !== antes.obrigatoriosAoAbrir.length ? ['para abrir'] : []), ...etapasLimpas];
  const partes = [
    desligou.length ? `desligou ${nomes(desligou)}${saiuDe.length ? ` (deixou de ser pedido em: ${lista(saiuDe)})` : ''}` : '',
    ligou.length ? `ligou ${nomes(ligou)}` : '',
    antes.tipos.join('\n') !== depois.tipos.join('\n') ? `as opções do Tipo ficaram ${depois.tipos.join(', ') || '(nenhuma)'}` : '',
  ].filter(Boolean);
  return {
    valor: await painelPronto(db, painelId),
    resumo: `Mudou os campos do painel ${p.name}${partes.length ? `: ${partes.join('; ')}` : ' (nada mudou)'}`,
    antes: { camposDesligados: antes.camposDesligados, tipos: antes.tipos, obrigatoriosAoAbrir: antes.obrigatoriosAoAbrir },
    depois: { camposDesligados: depois.camposDesligados, tipos: depois.tipos, obrigatoriosAoAbrir: depois.obrigatoriosAoAbrir },
  };
}

/**
 * Confere o campo contra os outros do painel (o nome não repete, nem o de um campo que o chamado já
 * tem) e monta as opções: a que vem com id é do campo; a sem id é nova; a que não veio fica desativada
 * (o chamado que já a tem continua com ela).
 */
function conferirCampo(p: typeof ticketPanels.$inferSelect, outros: CampoPersonalizado[], d: CampoGravar, atual: CampoPersonalizado | null): OpcaoDoCampo[] {
  const ajustes = ajustesDoPainelCompletos(p.settings as Partial<AjustesDoPainel>);
  const doSistema = nomeDoSistemaIgual(d.nome, ajustes);
  if (doSistema) throw new Conflict(`Todo chamado do painel ${p.name} já tem o campo ${doSistema}: escolha outro nome.`);
  // os módulos são os do produto: trocar o produto trocaria as opções do que já foi marcado
  if (atual?.tipo === 'modulos' && atual.produtoId !== d.produtoId) throw new BadRequest(`O produto dos módulos não muda depois de criado (${atual.nome}). Crie outro campo e desative este.`);
  conferirEscolhidosEm(outros, d, atual?.id ?? null);
  conferirOrigens(outros, d, atual?.id ?? null);
  // o mesmo nome pode estar em produtos diferentes (2.3: o Horário de atendimento do LineChat e o do LinePBX)
  const igual = outros.find((c) => c.id !== atual?.id && paraBusca(c.nome) === paraBusca(d.nome) && (c.produtoId ?? null) === (d.produtoId ?? null));
  if (igual) throw new Conflict(`O painel ${p.name} já tem o campo ${igual.nome}${igual.produtoId ? ' neste produto' : ''}${igual.ativo ? '' : ' (desativado: reative em vez de criar outro)'}.`);
  // o texto curto, o longo e o documento trocam entre si (2.4: "aqui tem q ter o tipo, documento"); os outros não
  if (atual && !tipoTroca(atual.tipo, d.tipo)) throw new BadRequest(`O tipo do campo ${atual.nome} (${NOME_TIPO_CAMPO[atual.tipo]}) não muda para ${NOME_TIPO_CAMPO[d.tipo]}. Crie outro campo e exclua este.`);
  // a caixinha única (2.4.11): uma só, a "Feito", com o mesmo id de antes
  if (d.tipo === 'feito') return opcoesDaCaixinhaUnica(atual?.opcoes ?? [], newId);
  if (!temOpcoesEscritas(d.tipo)) return [];
  return opcoesConferidas(d.tipo, d.opcoes, atual?.opcoes ?? []);
}

/**
 * O checklist dos módulos (2.3): segue um campo de módulos deste painel e do mesmo produto, que seja a escolha (não
 * outro checklist); e o campo que alguém segue continua sendo a escolha.
 */
function conferirEscolhidosEm(outros: CampoPersonalizado[], d: CampoGravar, atualId: string | null) {
  if (!d.escolhidosEm) return;
  if (d.tipo !== 'modulos') throw new BadRequest('Só os módulos do produto seguem outro campo.');
  const fonte = outros.find((c) => c.id === d.escolhidosEm);
  if (!fonte || fonte.id === atualId || fonte.tipo !== 'modulos' || (fonte.produtoId ?? null) !== (d.produtoId ?? null) || fonte.escolhidosEm) {
    throw new BadRequest('O checklist dos módulos segue um campo de módulos deste painel, do mesmo produto, em que os módulos são escolhidos.');
  }
  if (atualId && outros.some((c) => c.escolhidosEm === atualId)) throw new BadRequest(`Outro campo segue ${d.nome}: ele continua sendo a escolha dos módulos.`);
}

/**
 * De onde vêm os itens do checklist do card (2.4.8): campos deste painel, de um tipo que gera itens (o texto, o texto longo, a
 * lista de uma opção e a de várias), e não ele mesmo.
 */
function conferirOrigens(outros: CampoPersonalizado[], d: CampoGravar, atualId: string | null) {
  for (const id of d.origens) {
    const o = outros.find((c) => c.id === id);
    if (!o || o.id === atualId) throw new BadRequest('Os itens do checklist vêm de outros campos deste painel.');
    if (!TIPOS_QUE_GERAM_ITENS.includes(o.tipo)) throw new BadRequest(`${o.nome} (${NOME_TIPO_CAMPO[o.tipo]}) não gera itens: escolha um texto, um texto longo ou uma lista.`);
  }
}

/**
 * As opções gravadas: a que vem com id é do campo; a sem id é nova; a que não veio fica desativada (o chamado que já a tem
 * continua com ela). A pasta (2.3) só nas caixinhas. O nome não repete (a desativada conta).
 *
 * As caixinhas (2.4, o Luan: "aqui eu quero excluir de fato e n desativar"): a que não veio é excluída — some do campo e dos
 * cards que a marcaram (a auditoria guarda a lista de antes); não há caixinha desativada.
 */
function opcoesConferidas(tipo: CampoPersonalizado['tipo'], vindas: CampoGravar['opcoes'], existentes: OpcaoDoCampo[]): OpcaoDoCampo[] {
  const pasta = (p: string | null | undefined) => (tipo === 'caixinhas' && p ? { pasta: p } : {});
  const caixinhas = tipo === 'caixinhas';
  const opcoes: OpcaoDoCampo[] = vindas.filter((o) => !caixinhas || o.ativa).map((o) => {
    if (!o.id) return { id: newId(), nome: o.nome, ativa: caixinhas || o.ativa, ...pasta(o.pasta) };
    if (!existentes.some((x) => x.id === o.id)) throw new BadRequest(`A opção ${o.nome} não é deste campo. Recarregue a tela e tente de novo.`);
    return { id: o.id, nome: o.nome, ativa: caixinhas || o.ativa, ...pasta(o.pasta) };
  });
  if (!caixinhas) for (const x of existentes) if (!opcoes.some((o) => o.id === x.id)) opcoes.push({ ...x, ativa: false });
  const vistas = new Set<string>();
  for (const o of opcoes) {
    if (vistas.has(paraBusca(o.nome))) throw new BadRequest(`Duas opções com o nome ${o.nome} (uma delas pode estar desativada).`);
    vistas.add(paraBusca(o.nome));
  }
  return opcoes;
}

/**
 * Onde o campo é obrigatório: para abrir (as regras do painel) e para entrar nas etapas escolhidas. O
 * campo desativado não é pedido em lugar nenhum. Grava dentro da transação de quem chamou e devolve os
 * nomes de onde ele passou a ser pedido.
 */
async function gravarOndeEPedido(tx: Tx, p: typeof ticketPanels.$inferSelect, campoId: string, ativo: boolean, d: Pick<CampoGravar, 'obrigatorioAoAbrir' | 'etapas'>): Promise<string[]> {
  const chave = chaveDoCampo(campoId);
  const etapas = await tx.select().from(ticketStages).where(and(eq(ticketStages.panelId, p.id), isNull(ticketStages.deletedAt))).orderBy(asc(ticketStages.sortOrder));
  const pedidas = new Set(ativo ? d.etapas : []);
  for (const id of pedidas) if (!etapas.some((e) => e.id === id)) throw new BadRequest('Uma das etapas escolhidas não é deste painel. Recarregue a tela e tente de novo.');
  // os ajustes relidos na transação: excluir vários campos de uma vez (2.4, um grupo) chama aqui uma vez por campo
  const [fresco] = await tx.select({ settings: ticketPanels.settings }).from(ticketPanels).where(eq(ticketPanels.id, p.id)).limit(1);
  const ajustes = ajustesDoPainelCompletos((fresco?.settings ?? p.settings) as Partial<AjustesDoPainel>);
  const abrir = ativo && d.obrigatorioAoAbrir;
  const obrigatoriosAoAbrir = [...ajustes.obrigatoriosAoAbrir.filter((k) => k !== chave), ...(abrir ? [chave] : [])];
  await tx.update(ticketPanels).set({ settings: { ...ajustes, obrigatoriosAoAbrir } }).where(eq(ticketPanels.id, p.id));
  for (const e of etapas) {
    const tem = e.requiredFields.includes(chave);
    if (tem === pedidas.has(e.id)) continue;
    await tx.update(ticketStages).set({ requiredFields: tem ? e.requiredFields.filter((k) => k !== chave) : [...e.requiredFields, chave] }).where(eq(ticketStages.id, e.id));
  }
  return [...(abrir ? ['para abrir'] : []), ...etapas.filter((e) => pedidas.has(e.id)).map((e) => e.name)];
}

/** O produto do campo (2.3) existe no catálogo (fora da lixeira)? */
async function conferirProdutoDoCampo(db: Db, produtoId: string | null) {
  if (!produtoId) return;
  const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.id, produtoId), isNull(products.deletedAt))).limit(1);
  if (!p) throw new BadRequest('O produto escolhido para o campo não existe mais. Recarregue a tela e escolha de novo.');
}

export async function criarCampo(app: FastifyInstance, painelId: string, d: CampoGravar): Promise<Gravado<CampoPersonalizado>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  await conferirProdutoDoCampo(db, d.produtoId);
  const outros = await carregarCampos(db, painelId);
  if (outros.length >= MAX_CAMPOS_DO_PAINEL) throw new BadRequest(`Um painel vai até ${MAX_CAMPOS_DO_PAINEL} campos (os desativados contam).`);
  const opcoes = conferirCampo(p, outros, d, null);
  const id = newId();
  let pedido: string[] = [];
  await db.transaction(async (tx) => {
    await tx.insert(ticketFields).values({
      id, panelId: painelId, name: d.nome, kind: d.tipo, help: d.dica, options: opcoes, active: d.ativo, inlineOptions: d.tipo === 'lista' && d.incluirNaHora,
      sortOrder: Math.max(-1, ...outros.map((c) => c.ordem)) + 1, section: d.parte, productId: d.produtoId, followsFieldId: d.tipo === 'modulos' ? d.escolhidosEm : null, acceptsAttachments: d.anexos, width: d.largura,
      sourceFieldIds: d.tipo === 'checklist' ? d.origens : [], ...colunasDoPortal(d.tipo, d),
    });
    pedido = await gravarOndeEPedido(tx, p, id, d.ativo, d);
  });
  const c = (await carregarCampos(db, painelId)).find((x) => x.id === id)!;
  return {
    valor: c,
    resumo: `Criou o campo ${c.nome} (${NOME_TIPO_CAMPO[c.tipo]}) no painel ${p.name}${pedido.length ? `, obrigatório ${lista(pedido.map((x) => (x === 'para abrir' ? x : `em ${x}`)))}` : ''}`,
    depois: { ...campoParaAuditoria(c), obrigatorio: pedido },
  };
}

/** A escolha do portal nas colunas (2.6.3): sem escolha, o 'feito' de sempre. O tipo é o do campo: ele não muda depois de criado. */
const colunasDoPortal = (tipo: CampoPersonalizado['tipo'], d: Pick<CampoGravar, 'modoNoPortal'>) => {
  const { modoNoPortal, noPortal } = escolhaDoPortal(tipo, d);
  return { portalMode: modoNoPortal ?? 'feito', portal: noPortal };
};
export async function alterarCampo(app: FastifyInstance, id: string, d: CampoGravar): Promise<Gravado<CampoPersonalizado>> {
  const db = app.db;
  const [linha] = await db.select().from(ticketFields).where(eq(ticketFields.id, id)).limit(1);
  if (!linha) throw new NotFound('Campo');
  // o campo de um painel que saiu saiu junto
  const p = await linhaDoPainel(db, linha.panelId).catch(() => { throw new NotFound('Campo'); });
  const antes = (await carregarCampos(db, p.id)).find((x) => x.id === id) ?? campoDaLinha(linha);
  await conferirProdutoDoCampo(db, d.produtoId);
  const opcoes = conferirCampo(p, await carregarCampos(db, p.id), d, antes);
  let pedido: string[] = [];
  await db.transaction(async (tx) => {
    await tx.update(ticketFields).set({
      name: d.nome, kind: d.tipo, help: d.dica, options: opcoes, active: d.ativo, inlineOptions: antes.tipo === 'lista' && d.incluirNaHora, updatedAt: new Date(),
      section: d.parte, productId: d.produtoId, followsFieldId: antes.tipo === 'modulos' ? d.escolhidosEm : null, acceptsAttachments: d.anexos, width: d.largura,
      // o tipo não muda: o modo no portal (2.5; 2.6.3) vale pelo tipo que o campo já tem
      sourceFieldIds: antes.tipo === 'checklist' ? d.origens : [], ...colunasDoPortal(antes.tipo, d),
    }).where(eq(ticketFields.id, id));
    pedido = await gravarOndeEPedido(tx, p, id, d.ativo, d);
  });
  const c = (await carregarCampos(db, p.id)).find((x) => x.id === id)!;
  const como = antes.ativo !== c.ativo ? (c.ativo ? 'Reativou' : 'Desativou') : 'Alterou';
  return {
    valor: c,
    resumo: `${como} o campo ${c.nome} no painel ${p.name}${antes.nome !== c.nome ? ` (antes: ${antes.nome})` : ''}${antes.tipo !== c.tipo ? ` (era ${NOME_TIPO_CAMPO[antes.tipo]}; agora ${NOME_TIPO_CAMPO[c.tipo]})` : ''}`,
    antes: campoParaAuditoria(antes), depois: { ...campoParaAuditoria(c), obrigatorio: pedido },
  };
}

/**
 * Só as caixinhas de um campo (2.3, o "Editar as caixinhas" do card: "eu tenho que poder criar e editar facilmente"): criar,
 * renomear, tirar, mudar a ordem e as pastas, sem mexer no resto do campo (o nome, a parte, onde é obrigatório). Vale para
 * todos os cards do painel; a que sai fica desativada (o card que já a marcou continua com ela). Quem cuida dos chamados.
 */
export async function alterarCaixinhas(db: Db, campoId: string, d: CaixinhasGravar): Promise<Gravado<CampoPersonalizado>> {
  const r = await db.transaction(async (tx) => {
    // a linha do campo fica travada: duas pessoas editando ao mesmo tempo não perdem uma a mudança da outra
    const [linha] = await tx.select().from(ticketFields).where(eq(ticketFields.id, campoId)).for('update').limit(1);
    if (!linha) throw new NotFound('Campo');
    const [p] = await tx.select().from(ticketPanels).where(and(eq(ticketPanels.id, linha.panelId), isNull(ticketPanels.deletedAt))).limit(1);
    if (!p) throw new NotFound('Campo');
    const antes = campoDaLinha(linha);
    if (antes.tipo !== 'caixinhas') throw new BadRequest(`${antes.nome} não é de caixinhas: as opções dele se mudam em Painéis › Ajustes › Campos.`);
    if (!antes.ativo) throw new BadRequest(`O campo ${antes.nome} está desativado.`);
    const opcoes = opcoesConferidas('caixinhas', d.opcoes, antes.opcoes);
    await tx.update(ticketFields).set({ options: opcoes, updatedAt: new Date() }).where(eq(ticketFields.id, campoId));
    return { p, antes, opcoes };
  });
  const c = (await carregarCampos(db, r.p.id)).find((x) => x.id === campoId)!;
  const doCatalogo = await db.select({ id: products.id, nome: products.name }).from(products);
  const mudou = mudancasDasCaixinhas(r.antes.opcoes, r.opcoes);
  return {
    valor: c,
    resumo: `Mudou as caixinhas de ${nomeCompletoDoCampo(c, doCatalogo)} no painel ${r.p.name}${mudou.length ? `: ${mudou.join('; ')}` : ' (nada mudou)'}`,
    antes: { opcoes: r.antes.opcoes }, depois: { opcoes: c.opcoes },
  };
}

/**
 * Incluir uma opção numa lista do painel ali mesmo, no Abrir chamado e na ficha (2.0.3, a Indicação do Comercial:
 * "a indicação tem q ser predefinido e eu tenho que conseguir criar por aqui mesmo se quiser"): quem trabalha no
 * painel, só nas listas marcadas para isso. A opção que já existe (sem ligar para maiúscula e acento) volta, e a
 * desativada é reativada — não se cria outra igual. Sem `podeVer`, é o próprio Gestor quem inclui (a opção
 * escrita que chega pela API, pelo n8n ou pelo robô).
 */
export async function incluirOpcao(db: Db, campoId: string, nome: string, podeVer: (painelId: string) => boolean = () => true): Promise<Gravado<OpcaoDoCampo>> {
  return db.transaction(async (tx) => {
    // a linha do campo fica travada: duas pessoas incluindo ao mesmo tempo não perdem uma a opção da outra
    const [linha] = await tx.select().from(ticketFields).where(eq(ticketFields.id, campoId)).for('update').limit(1);
    if (!linha || !podeVer(linha.panelId)) throw new NotFound('Campo');
    const c = campoDaLinha(linha);
    if (!c.ativo) throw new BadRequest(`O campo ${c.nome} está desativado.`);
    if (!c.incluirNaHora) throw new BadRequest(`As opções de ${c.nome} se mudam em Painéis › Ajustes › Campos.`);
    const igual = c.opcoes.find((o) => paraBusca(o.nome) === paraBusca(nome));
    if (igual?.ativa) return { valor: igual, resumo: `Escolheu ${igual.nome} em ${c.nome} (já existia)` };
    if (!igual && c.opcoes.length >= MAX_OPCOES_DO_CAMPO) throw new BadRequest(`${c.nome} já tem ${MAX_OPCOES_DO_CAMPO} opções: desative as que não servem em Painéis › Ajustes › Campos.`);
    const nova: OpcaoDoCampo = igual ? { ...igual, ativa: true } : { id: newId(), nome, ativa: true };
    const opcoes = igual ? c.opcoes.map((o) => (o.id === igual.id ? nova : o)) : [...c.opcoes, nova];
    await tx.update(ticketFields).set({ options: opcoes, updatedAt: new Date() }).where(eq(ticketFields.id, campoId));
    return {
      valor: nova,
      resumo: `${igual ? 'Reativou' : 'Incluiu'} a opção ${nova.nome} em ${c.nome}`,
      depois: { campo: c.nome, opcao: nova.nome },
    };
  });
}

/** A ordem dos campos do painel (na ficha e no Abrir chamado): todos os ids, na ordem nova. */
export async function ordenarCampos(app: FastifyInstance, painelId: string, ids: string[]): Promise<Gravado<CampoPersonalizado[]>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  const campos = await carregarCampos(db, painelId);
  if (ids.length !== campos.length || new Set(ids).size !== ids.length || ids.some((x) => !campos.some((c) => c.id === x))) {
    throw new BadRequest('A lista de campos mudou enquanto você mexia. Recarregue a tela e tente de novo.');
  }
  await db.transaction(async (tx) => {
    for (const [ordem, id] of ids.entries()) await tx.update(ticketFields).set({ sortOrder: ordem }).where(eq(ticketFields.id, id));
  });
  const depois = await carregarCampos(db, painelId);
  return { valor: depois, resumo: `Mudou a ordem dos campos do painel ${p.name}: ${depois.map((c) => c.nome).join(', ')}` };
}

// =====================================================================
//  EXCLUIR UM CAMPO E OS GRUPOS DE CAMPOS (2.4)
// =====================================================================

/** Os nomes dos campos com o produto ("Testes realizados (LinePBX)"), para o resumo da auditoria. */
async function nomesDosCampos(db: Db, campos: readonly CampoPersonalizado[]): Promise<string[]> {
  const doCatalogo = await db.select({ id: products.id, nome: products.name }).from(products);
  return campos.map((c) => nomeCompletoDoCampo(c, doCatalogo));
}

/**
 * Exclui campos do painel, dentro da transação de quem chamou (2.4, o Luan: "eu quero poder excluir os campos e n só
 * desativar"): saem dos Ajustes, da ficha, do Abrir chamado e das regras (para abrir e de cada etapa), e o nome fica livre. O
 * que os chamados preencheram fica guardado e volta com o Restaurar. O campo que outro segue (a escolha dos módulos de um
 * checklist) só sai junto com quem o segue.
 */
async function excluirCamposNaTransacao(tx: Tx, p: typeof ticketPanels.$inferSelect, todos: readonly CampoPersonalizado[], ids: readonly string[], agora: Date) {
  const sai = new Set(ids);
  const seguidor = todos.find((c) => c.escolhidosEm && sai.has(c.escolhidosEm) && !sai.has(c.id));
  if (seguidor) throw new BadRequest(`O campo ${seguidor.nome} segue ${todos.find((c) => c.id === seguidor.escolhidosEm)?.nome ?? 'este campo'}: exclua os dois, ou mude ${seguidor.nome} antes.`);
  for (const id of sai) await gravarOndeEPedido(tx, p, id, false, { obrigatorioAoAbrir: false, etapas: [] });
  if (sai.size) await tx.update(ticketFields).set({ deletedAt: agora, updatedAt: agora }).where(inArray(ticketFields.id, [...sai]));
}

export async function excluirCampo(app: FastifyInstance, id: string): Promise<Gravado<{ ok: true }>> {
  const db = app.db;
  const [linha] = await db.select().from(ticketFields).where(and(eq(ticketFields.id, id), isNull(ticketFields.deletedAt))).limit(1);
  if (!linha) throw new NotFound('Campo');
  const p = await linhaDoPainel(db, linha.panelId).catch(() => { throw new NotFound('Campo'); });
  const todos = await carregarCampos(db, p.id);
  const c = todos.find((x) => x.id === id) ?? campoDaLinha(linha);
  await db.transaction((tx) => excluirCamposNaTransacao(tx, p, todos, [id], new Date()));
  const [nome] = await nomesDosCampos(db, [c]);
  return {
    valor: { ok: true },
    resumo: `Excluiu o campo ${nome} (${NOME_TIPO_CAMPO[c.tipo]}) do painel ${p.name}${c.parte ? `, do grupo ${c.parte}` : ''}`,
    antes: campoParaAuditoria(c),
  };
}

/** Os campos excluídos do painel (a lista dos Excluídos, com o Restaurar), do mais recente para o mais antigo. */
export async function camposExcluidos(db: Db, painelId: string): Promise<Array<CampoPersonalizado & { excluidoEm: string }>> {
  await linhaDoPainel(db, painelId);
  const linhas = await db.select({ id: ticketFields.id, em: ticketFields.deletedAt }).from(ticketFields).where(and(eq(ticketFields.panelId, painelId), isNotNull(ticketFields.deletedAt)));
  const quando = new Map(linhas.map((l) => [l.id, l.em!]));
  return (await carregarCampos(db, painelId, true)).map((c) => ({ ...c, excluidoEm: quando.get(c.id)!.toISOString() }))
    .sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm));
}

/**
 * Restaura o campo excluído: volta como estava (ativo ou não, no grupo dele), no fim da lista do painel, e o que os chamados
 * tinham volta a aparecer. Não é pedido em lugar nenhum (as regras se marcam de novo). O nome não pode estar em uso.
 */
export async function restaurarCampo(app: FastifyInstance, id: string): Promise<Gravado<CampoPersonalizado>> {
  const db = app.db;
  const [linha] = await db.select().from(ticketFields).where(and(eq(ticketFields.id, id), isNotNull(ticketFields.deletedAt))).limit(1);
  if (!linha) throw new NotFound('Campo');
  const p = await linhaDoPainel(db, linha.panelId).catch(() => { throw new NotFound('Campo'); });
  const c0 = campoDaLinha(linha);
  const outros = await carregarCampos(db, p.id);
  const igual = outros.find((c) => paraBusca(c.nome) === paraBusca(c0.nome) && (c.produtoId ?? null) === (c0.produtoId ?? null));
  if (igual) throw new Conflict(`O painel ${p.name} já tem um campo ${igual.nome}${igual.produtoId ? ' neste produto' : ''}: renomeie ou exclua esse antes de restaurar.`);
  if (outros.length >= MAX_CAMPOS_DO_PAINEL) throw new BadRequest(`Um painel vai até ${MAX_CAMPOS_DO_PAINEL} campos: exclua um antes de restaurar.`);
  // a escolha dos módulos que ele seguia pode ter saído: volta sem seguir ninguém
  const segue = c0.escolhidosEm && outros.some((c) => c.id === c0.escolhidosEm) ? c0.escolhidosEm : null;
  // as origens do checklist do card (2.4.8) que saíram também
  const origens = (c0.origens ?? []).filter((o) => outros.some((c) => c.id === o));
  await db.update(ticketFields).set({ deletedAt: null, updatedAt: new Date(), sortOrder: Math.max(-1, ...outros.map((c) => c.ordem)) + 1, followsFieldId: segue, sourceFieldIds: origens })
    .where(eq(ticketFields.id, id));
  const c = (await carregarCampos(db, p.id)).find((x) => x.id === id)!;
  const [nome] = await nomesDosCampos(db, [c]);
  return { valor: c, resumo: `Restaurou o campo ${nome} no painel ${p.name}`, depois: campoParaAuditoria(c) };
}

/**
 * A caixinha "Checklist na Implantação" ao lado do campo (2.4.8, o Luan: "quero que crie sozinho, quero que tenha um checkbox
 * … ao lado de um campo de configuração que quando eu clicar automaticamente ele já abra um campo na parte de implantação"):
 *  - ligar: cria, no grupo Implantação (que nasce no meio da ficha, se não existe), o Checklist do card "<campo> (implantação)",
 *    do mesmo produto, com os itens vindos do campo. O que já tinha sido ligado e foi para os Excluídos volta (com as marcas
 *    dos cards). Se já está ligado, nada muda;
 *  - desligar: o checklist que só tira os itens dele vai para os Excluídos (volta pelo Restaurar, ou ligando de novo); o que
 *    tira de outros campos também só deixa de tirar deste.
 */
export async function checklistNaImplantacao(app: FastifyInstance, id: string, ligar: boolean): Promise<Gravado<CampoPersonalizado | null>> {
  const db = app.db;
  const [linha] = await db.select().from(ticketFields).where(and(eq(ticketFields.id, id), isNull(ticketFields.deletedAt))).limit(1);
  if (!linha) throw new NotFound('Campo');
  const p = await linhaDoPainel(db, linha.panelId).catch(() => { throw new NotFound('Campo'); });
  const campos = await carregarCampos(db, p.id);
  const c = campos.find((x) => x.id === id)!;
  const [nomeDoCampo] = await nomesDosCampos(db, [c]);
  const ja = checklistLigadoNaImplantacao(c, campos);
  if (!ligar) {
    if (!ja) return { valor: null, resumo: `O campo ${nomeDoCampo} não tinha checklist na Implantação (nada mudou)` };
    const resto = (ja.origens ?? []).filter((o) => o !== c.id);
    if (resto.length) {
      // o checklist também tira de outros campos: só deixa de tirar deste
      await db.update(ticketFields).set({ sourceFieldIds: resto, updatedAt: new Date() }).where(eq(ticketFields.id, ja.id));
      return { valor: null, resumo: `O checklist ${ja.nome} da Implantação deixou de tirar os itens de ${nomeDoCampo}`, antes: { origens: ja.origens }, depois: { origens: resto } };
    }
    const r = await excluirCampo(app, ja.id);
    return { valor: null, resumo: `Desligou o checklist na Implantação de ${nomeDoCampo}: ${r.resumo.charAt(0).toLowerCase()}${r.resumo.slice(1)}`, antes: r.antes };
  }
  if (!podeLigarNaImplantacao(c)) {
    throw new BadRequest(mesmoGrupo(c.parte, GRUPO_DA_IMPLANTACAO)
      ? `${c.nome} já está na Implantação.`
      : `${c.nome} (${NOME_TIPO_CAMPO[c.tipo]}) não gera itens: o checklist vem de um texto, um texto longo ou uma lista.`);
  }
  if (ja) return { valor: ja, resumo: `O checklist ${ja.nome} já estava na Implantação (nada mudou)` };
  // o grupo Implantação no meio da ficha, se ainda não está nos grupos do painel
  const ajustes = ajustesDoPainelCompletos(p.settings as Partial<AjustesDoPainel>);
  const garantirGrupo = async () => {
    if (ajustes.partes.some((g) => mesmoGrupo(g.nome, GRUPO_DA_IMPLANTACAO))) return false;
    await db.update(ticketPanels).set({ settings: { ...ajustes, partes: [...ajustes.partes, { nome: GRUPO_DA_IMPLANTACAO, lugar: 'meio' }] }, updatedAt: new Date() })
      .where(eq(ticketPanels.id, p.id));
    return true;
  };
  // o que já tinha sido ligado e foi excluído volta, com as marcas dos cards (se o nome dele ainda está livre)
  const excluido = checklistLigadoNaImplantacao(c, await carregarCampos(db, p.id, true));
  if (excluido && !campos.some((x) => paraBusca(x.nome) === paraBusca(excluido.nome) && (x.produtoId ?? null) === (excluido.produtoId ?? null))) {
    const r = await restaurarCampo(app, excluido.id);
    const novoGrupo = await garantirGrupo();
    return { valor: r.valor, resumo: `Ligou o checklist na Implantação de ${nomeDoCampo}: restaurou ${r.valor.nome}${novoGrupo ? ' (e criou o grupo Implantação)' : ''}`, depois: r.depois };
  }
  const r = await criarCampo(app, p.id, CampoGravarSchema.parse({
    nome: nomeDoChecklistDaImplantacao(c, campos), tipo: 'checklist', parte: GRUPO_DA_IMPLANTACAO, produtoId: c.produtoId ?? null, origens: [c.id],
    dica: `Os itens vêm de ${c.nome}${c.parte ? ` (${c.parte})` : ''}: marque conforme fizer na implantação.`,
  }));
  const novoGrupo = await garantirGrupo();
  return { valor: r.valor, resumo: `Ligou o checklist na Implantação de ${nomeDoCampo}: ${r.resumo.charAt(0).toLowerCase()}${r.resumo.slice(1)}${novoGrupo ? ' (e criou o grupo Implantação)' : ''}`, depois: r.depois };
}

/**
 * Os grupos de campos do painel (2.4, o Luan: "tem q ter um conjunto para eu alterar as abas laterais, desativar ou ativar,
 * incluir novos grupo de campos, ou excluir/desativar"). Vem a lista inteira, na ordem da ficha:
 *  - o grupo novo entra vazio (os campos chegam pelo Novo campo, ou mudando a parte de um campo);
 *  - renomear (`antes`) leva os campos junto;
 *  - o lugar diz se o grupo fica no meio da ficha ou na lateral;
 *  - desativar desliga todos os campos do grupo de uma vez (deixam de ser pedidos); ativar liga todos de novo;
 *  - o grupo que existia e não veio é excluído com os campos dele (o que os chamados preencheram fica guardado; cada campo
 *    volta pelo Restaurar).
 */
export async function gravarGrupos(app: FastifyInstance, painelId: string, d: GruposGravar): Promise<Gravado<GrupoDeCampos[]>> {
  const db = app.db;
  const p = await linhaDoPainel(db, painelId);
  const ajustes = ajustesDoPainelCompletos(p.settings as Partial<AjustesDoPainel>);
  const campos = await carregarCampos(db, painelId);
  const antes = gruposDoPainel(ajustes.partes, campos);
  // cada grupo que veio aponta para um que existia (pelo `antes`, ou pelo próprio nome) ou é novo
  const usados = new Set<string>();
  const planos = d.grupos.map((g) => {
    const velho = antes.find((x) => mesmoGrupo(x.nome, g.antes ?? g.nome) && !usados.has(x.nome)) ?? null;
    if (g.antes && !velho) throw new BadRequest(`O grupo ${g.antes} não existe mais. Recarregue a tela e tente de novo.`);
    if (velho) usados.add(velho.nome);
    return { g, velho };
  });
  const saem = antes.filter((x) => !usados.has(x.nome));
  // o nome novo não pode ser o de um grupo que fica com outro nome (dois grupos virando um)
  for (const { g, velho } of planos) {
    const outro = antes.find((x) => x !== velho && mesmoGrupo(x.nome, g.nome) && usados.has(x.nome));
    if (outro) throw new BadRequest(`Já existe o grupo ${outro.nome}.`);
  }
  const agora = new Date();
  const mudou: string[] = [];
  await db.transaction(async (tx) => {
    for (const { g, velho } of planos) {
      if (!velho) { mudou.push(`criou ${g.nome} (${NOME_LUGAR_DO_GRUPO[g.lugar].toLowerCase()})`); continue; }
      if (velho.nome !== g.nome) {
        if (velho.campos.length) await tx.update(ticketFields).set({ section: g.nome, updatedAt: agora }).where(inArray(ticketFields.id, velho.campos.map((c) => c.id)));
        mudou.push(`renomeou ${velho.nome} para ${g.nome}`);
      }
      if (velho.lugar !== g.lugar) mudou.push(`${g.nome} foi para ${g.lugar === 'lateral' ? 'a lateral' : 'o meio da ficha'}`);
      if (velho.campos.length && velho.ativo !== g.ativo) {
        await tx.update(ticketFields).set({ active: g.ativo, updatedAt: agora }).where(inArray(ticketFields.id, velho.campos.map((c) => c.id)));
        // desligado, nenhum campo do grupo é pedido (para abrir ou nas etapas)
        if (!g.ativo) for (const c of velho.campos) await gravarOndeEPedido(tx, p, c.id, false, { obrigatorioAoAbrir: false, etapas: [] });
        mudou.push(`${g.ativo ? 'ativou' : 'desativou'} ${g.nome} (${velho.campos.length === 1 ? '1 campo' : `${velho.campos.length} campos`})`);
      }
    }
    for (const x of saem) {
      await excluirCamposNaTransacao(tx, p, campos, x.campos.map((c) => c.id), agora);
      mudou.push(`excluiu ${x.nome}${x.campos.length ? ` com ${x.campos.length === 1 ? 'o campo' : 'os campos'} ${lista(x.campos.map((c) => c.nome))}` : ''}`);
    }
    // os ajustes relidos dentro da transação: a regra "para abrir" pode ter mudado acima
    const [agoraP] = await tx.select({ settings: ticketPanels.settings }).from(ticketPanels).where(eq(ticketPanels.id, p.id)).limit(1);
    const atuais = ajustesDoPainelCompletos(agoraP?.settings as Partial<AjustesDoPainel>);
    await tx.update(ticketPanels).set({ settings: { ...atuais, partes: d.grupos.map((g) => ({ nome: g.nome, lugar: g.lugar })) }, updatedAt: agora }).where(eq(ticketPanels.id, p.id));
  });
  const ordemMudou = antes.filter((x) => usados.has(x.nome)).map((x) => x.nome).join('|') !== planos.filter((x) => x.velho).map((x) => x.velho!.nome).join('|');
  if (ordemMudou) mudou.push('mudou a ordem');
  const depois = d.grupos.map((g) => ({ nome: g.nome, lugar: g.lugar }));
  return {
    valor: depois,
    resumo: `Mudou os grupos de campos do painel ${p.name}${mudou.length ? `: ${mudou.join('; ')}` : ' (nada mudou)'}`,
    antes: antes.map((x) => ({ nome: x.nome, lugar: x.lugar, ativo: x.ativo, campos: x.campos.map((c) => c.nome) })),
    depois: d.grupos,
  };
}

// =====================================================================
//  OS PRAZOS
// =====================================================================

export { lerPrazos };

/** Grava o horário, os feriados (em ordem de data), os prazos por prioridade e a prioridade sugerida (a matriz e a coluna "só a gravidade"). */
export async function gravarPrazos(app: FastifyInstance, d: AjustesPrazos, userId: string): Promise<Gravado<AjustesPrazos>> {
  const antes = await lerPrazos(app.db);
  const novo: AjustesPrazos = { ...d, calendario: { ...d.calendario, feriados: [...d.calendario.feriados].sort((a, b) => a.data.localeCompare(b.data)) } };
  await integ.gravar(app.db, 'atendimento-prazos', novo, { userId });
  const depois = await lerPrazos(app.db);
  const mudou = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  const partes = [
    mudou(antes.calendario.horario, depois.calendario.horario) ? 'o horário de atendimento' : '',
    mudou(antes.calendario.feriados, depois.calendario.feriados) ? 'os feriados' : '',
    mudou(antes.prazos, depois.prazos) ? 'os prazos por prioridade' : '',
    mudou(antes.matriz, depois.matriz) || mudou(antes.semAlcance, depois.semAlcance) ? 'a prioridade sugerida' : '',
    antes.alertaPercentual !== depois.alertaPercentual ? `o aviso de prazo (${depois.alertaPercentual}%)` : '',
    antes.semDonoMinutos !== depois.semDonoMinutos ? `o aviso de sem responsável (${depois.semDonoMinutos} min)` : '',
  ].filter(Boolean);
  return {
    valor: depois,
    resumo: partes.length ? `Mudou os prazos dos chamados: ${lista(partes)}` : 'Salvou os prazos dos chamados sem mudanças',
    antes, depois,
  };
}

// =====================================================================
//  OS AVISOS (o WhatsApp dos chamados)
// =====================================================================

/**
 * Os ajustes do WhatsApp para a tela. As pessoas são todos os usuários ativos, com o WhatsApp de cada um
 * (ou vazio), só para a tela contar quem recebe e o teste escolher: o número se muda em Administração ›
 * Usuários (2.0.1).
 */
export async function avisosParaTela(app: FastifyInstance): Promise<AvisosChamadosTela> {
  const db = app.db;
  const [{ valor: v, temChavePropria }, linechat, ativos] = await Promise.all([
    lerAvisos(db),
    integ.ler(db, 'linechat'),
    db.select({ id: users.id, nome: users.name, whatsapp: users.whatsapp, recebe: users.whatsappAvisos }).from(users)
      .where(eq(users.active, true)).orderBy(asc(users.name)),
  ]);
  // campo a campo, de propósito: o que estiver guardado a mais nunca chega à tela
  return {
    ativo: v.ativo, url: v.url, usarChaveDoLineChat: v.usarChaveDoLineChat, numeroCliente: v.numeroCliente, numeroEquipe: v.numeroEquipe,
    envioCliente: v.envioCliente, modeloCliente: v.modeloCliente, template: v.template, equipeLineChat: v.equipeLineChat, atribuirAQuemManda: v.atribuirAQuemManda,
    eventos: v.eventos, modelos: v.modelos, temChavePropria, temChaveLineChat: linechat.temSegredo,
    pessoas: ativos.map((u) => ({ userId: u.id, nome: u.nome, numero: u.whatsapp ?? '', ativo: u.recebe })),
    ultimoTesteEm: v.ultimoTesteEm, ultimoTesteOk: v.ultimoTesteOk, ultimoTesteMsg: v.ultimoTesteMsg,
  };
}

/** O que vai para a auditoria: tudo, menos a chave (que nem fica guardada aqui: está no cofre). */
const avisosParaAuditoria = (v: Omit<AvisosGuardados, 'ultimoTesteEm' | 'ultimoTesteOk' | 'ultimoTesteMsg'>) => ({
  ativo: v.ativo, url: v.url, usarChaveDoLineChat: v.usarChaveDoLineChat, numeroCliente: v.numeroCliente, numeroEquipe: v.numeroEquipe,
  envioCliente: v.envioCliente, modeloCliente: v.modeloCliente, template: v.template, equipeLineChat: v.equipeLineChat, atribuirAQuemManda: v.atribuirAQuemManda,
  eventos: v.eventos, modelos: v.modelos,
});

/**
 * Grava os ajustes do WhatsApp. A chave própria, quando vem, vai para o cofre (na linha
 * `atendimento-avisos`); sem chave, fica a que já estava guardada.
 */
export async function gravarAvisos(app: FastifyInstance, d: AvisosChamadosGravar, userId: string): Promise<Gravado<AvisosChamadosTela>> {
  const db = app.db;
  const { valor } = await lerAvisos(db);
  let secretId: string | undefined;
  if (d.chave) {
    const { secretId: atual } = await integ.ler(db, 'atendimento-avisos');
    secretId = await app.vault.save(db, { existingId: atual, label: 'Chave da API do WhatsApp dos chamados', plain: d.chave, userId });
  }
  const novo: AvisosGuardados = {
    ...valor,
    ativo: d.ativo, url: d.url, usarChaveDoLineChat: d.usarChaveDoLineChat, numeroCliente: d.numeroCliente, numeroEquipe: d.numeroEquipe,
    envioCliente: d.envioCliente, modeloCliente: d.modeloCliente, template: d.template?.id ? d.template : null,
    equipeLineChat: d.equipeLineChat, atribuirAQuemManda: d.atribuirAQuemManda, eventos: d.eventos,
    // só as que mudaram da padrão (a igual à padrão, ou vazia, volta a seguir a padrão)
    modelos: modelosParaGuardar(d.modelos),
  };
  await integ.gravar(db, 'atendimento-avisos', novo, { secretId, userId });
  // as mensagens que mudaram, pelo nome do aviso (a auditoria guarda o antes e o depois)
  const mensagens = EVENTOS_AVISO.filter((e) => modeloDoAviso(valor.modelos, e) !== modeloDoAviso(novo.modelos, e))
    .map((e) => (novo.modelos[e] ? NOME_EVENTO_AVISO[e].titulo : `${NOME_EVENTO_AVISO[e].titulo} (voltou à padrão)`));
  return {
    valor: await avisosParaTela(app),
    resumo: `${d.ativo ? 'Ligou' : 'Desligou'} o WhatsApp dos chamados${d.chave ? ' e trocou a chave da API' : ''}`
      + (mensagens.length ? `; mudou a mensagem ${mensagens.length === 1 ? 'do aviso' : 'dos avisos'}: ${mensagens.join(' · ')}` : ''),
    antes: avisosParaAuditoria(valor), depois: avisosParaAuditoria(novo),
  };
}

/**
 * Manda a mensagem de teste: para o número digitado, ou para o WhatsApp de uma pessoa (o de
 * Administração › Usuários; sem ninguém escolhido, o de quem pediu). `de`: o número da equipe (padrão) ou o oficial, do cliente. O
 * resultado fica guardado para a tela mostrar ("último teste").
 */
export async function testarAvisos(
  app: FastifyInstance, d: { de?: 'cliente' | 'equipe'; userId?: string; numero?: string; evento?: EventoAviso; modelo?: string }, quem: { id: string },
): Promise<{ ok: boolean; mensagem: string; para: string }> {
  // o exemplo de um aviso (2.0.2): a mensagem como está na tela (salva ou não), com os valores de exemplo
  let texto = TEXTO_DO_TESTE;
  if (d.evento) {
    const { valor } = await lerAvisos(app.db);
    // vazia, vale a salva (ou a padrão), como no aviso de verdade
    const modelo = d.modelo?.trim() ? d.modelo : modeloDoAviso(valor.modelos, d.evento);
    const fora = variaveisDesconhecidas(d.evento, modelo);
    if (fora.length) throw new BadRequest(`${fora.join(', ')} não ${fora.length === 1 ? 'é variável' : 'são variáveis'} do aviso "${NOME_EVENTO_AVISO[d.evento].titulo}": confira o nome (os botões põem certo).`);
    texto = `${TESTE_DO_AVISO}\n\n${preencherAviso(d.evento, modelo, EXEMPLOS_DOS_AVISOS[d.evento])}`;
  }
  let para = d.numero?.trim() ?? '';
  if (!para) {
    // pausada também testa: o teste é para conferir o número
    const [u] = await app.db.select({ whatsapp: users.whatsapp }).from(users).where(eq(users.id, d.userId || quem.id)).limit(1);
    if (!u?.whatsapp) {
      throw new BadRequest(d.userId
        ? 'Essa pessoa não tem WhatsApp. Ponha o número dela em Administração › Usuários antes de testar.'
        : 'Escolha uma pessoa com WhatsApp (em Administração › Usuários), ou digite um número, para o teste.');
    }
    para = u.whatsapp;
  }
  // pelo número oficial, o teste sai como uma mensagem ao cliente (pelo modelo aprovado, com valores de exemplo)
  const r = await mandarWhatsApp(app.db, app.vault, {
    de: d.evento ? 'equipe' : d.de ?? 'equipe', para, texto,
    valores: { contato: 'Teste', codigo: 'SUP-0', titulo: 'Mensagem de teste', cliente: 'Ingline', texto: TEXTO_DO_TESTE },
  });
  await gravarTeste(app.db, r.ok, r.mensagem);
  return { ok: r.ok, mensagem: r.mensagem, para };
}

// =====================================================================
//  O PAINEL PESSOAL (2.4.7)
// =====================================================================

/**
 * Garante o painel pessoal de quem entra nos Painéis (2.4.7, o Luan: "quero que nativamente todos os usuários tenham um painel
 * pessoal de atividades"): quem vê chamados e ainda não tem um ganha o seu — "seco" (os campos do sistema desligados, sem prazo),
 * com as etapas Stand By, Novos, Em andamento, Concluído e Validado, só ele vê. Roda a cada leitura das opções e dos Painéis: na
 * segunda vez, já não faz nada (uma consulta).
 *
 * O painel que a pessoa já usava como pessoal fica sendo o dela, sem mudar nada (o Luan: "eu já tenho um pessoal e n quero que
 * altere nada nele, ele só vai virar já meu pessoal"): um painel ativo de Gestão, com "Pessoal" no nome, que só ela vê.
 */
export async function garantirPainelPessoal(app: FastifyInstance, ator: Ator): Promise<void> {
  // quem só lê (o Leitor) não abre chamado: não ganha painel
  if (ator.tipo !== 'pessoa' || !podeVerChamados(ator) || !podeTrabalhar(ator)) return;
  const db = app.db;
  const [ja] = await db.select({ id: ticketPanels.id }).from(ticketPanels)
    .where(and(eq(ticketPanels.ownerId, ator.id), isNull(ticketPanels.deletedAt))).limit(1);
  if (ja) return;
  const todos = await db.select({ id: ticketPanels.id, nome: ticketPanels.name, sigla: ticketPanels.key, kind: ticketPanels.kind, access: ticketPanels.access,
    memberIds: ticketPanels.memberIds, ownerId: ticketPanels.ownerId, deletedAt: ticketPanels.deletedAt }).from(ticketPanels);
  const queJaUsava = todos.filter((p) => !p.deletedAt && !p.ownerId && p.kind === 'gestao' && p.access === 'escolhidos'
    && p.memberIds.length === 1 && p.memberIds[0] === ator.id && paraBusca(p.nome).includes('pessoal'));
  try {
    if (queJaUsava.length === 1) {
      // só passa a ser o pessoal: o nome, as etapas, os campos e os chamados ficam como estão
      await db.update(ticketPanels).set({ ownerId: ator.id }).where(and(eq(ticketPanels.id, queJaUsava[0]!.id), isNull(ticketPanels.ownerId)));
      return;
    }
    const [pessoa] = await db.select({ nome: users.name }).from(users).where(eq(users.id, ator.id)).limit(1);
    const nome = pessoa?.nome ?? ator.nome;
    const usadas = new Set(todos.map((p) => p.sigla));
    let sigla = siglasDoPainelPessoal(nome).find((x) => !usadas.has(x));
    // todas em uso: as iniciais (ou PE) com mais uma letra, de A a Z
    for (let i = 0; !sigla && i < 26 * 26; i++) {
      const base = (siglasDoPainelPessoal(nome)[0] ?? 'PE').slice(0, 3);
      const x = `${base}${String.fromCharCode(65 + (i % 26))}${i >= 26 ? String.fromCharCode(65 + Math.floor(i / 26) - 1) : ''}`;
      if (!usadas.has(x)) sigla = x;
    }
    if (!sigla) return;
    await gravarPainel(app, ator, null, {
      nome: nomeDoPainelPessoal(nome), sigla, descricao: `As atividades de ${nome}`, cor: 'accent', tipo: 'gestao', acesso: 'escolhidos', pessoas: [ator.id], ativo: true,
      ajustes: { ...AJUSTES_DO_PAINEL_PESSOAL, camposDesligados: [...AJUSTES_DO_PAINEL_PESSOAL.camposDesligados] },
      etapas: ETAPAS_DO_PAINEL_PESSOAL.map((e) => ({ ...e, avisar: [], resultado: null, abreImplantacao: null, ligaNoCadastro: false, recebeImplantacao: false, abreFaturamento: null })),
      destino: {}, modelo: null,
    }, { dono: ator.id });
  } catch (e) {
    // duas leituras ao mesmo tempo: a outra já criou (o índice único da pessoa, ou a sigla) — fica o dela
    if ((e as { code?: string }).code === '23505' || e instanceof Conflict) return;
    throw e;
  }
}
