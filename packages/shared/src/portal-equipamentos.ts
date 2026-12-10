/**
 * A PÁGINA EQUIPAMENTOS DO PORTAL (Patch 2.6, decisão 0071). O Luan, 10/12, com o print da Minha empresa: "a parte de
 * equipamento aqui eu quero uma página mais bacana, mais trabalhada, e ela deve ficar no painel superior como os outros e ter
 * uma tela só pra ele".
 *
 * São os aparelhos da Ingline que estão com a empresa (o Inventário: o aparelho com o cliente, fora da lixeira), agrupados por
 * modelo. De cada aparelho o cliente vê o MAC (ou o número de série), a unidade, desde quando está lá (a última entrega para a
 * empresa) e como chegou: em comodato, em locação ou comprado. E os recibos de entrega das movimentações para a empresa.
 *
 * Nunca vai para o cliente: o valor (do aparelho, do modelo ou da movimentação), o IP, a anotação da equipe, o login e a senha
 * do aparelho, nem o nome de quem movimentou. A conta abaixo monta o que sai campo a campo — o que chegar a mais fica para trás.
 * As mesmas contas no servidor (`portalEquipamentos.ts`) e na prévia (`demo-portal.ts`).
 */
import { macFormatado, macLimpo, serieLimpa } from './formatos.js';

export const MODALIDADES_NO_PORTAL = ['comodato', 'locacao', 'venda'] as const;
export type ModalidadeNoPortal = (typeof MODALIDADES_NO_PORTAL)[number];
/** Como o cliente diz: o aparelho vendido é dele ("Comprado"). */
export const NOME_MODALIDADE_NO_PORTAL: Record<ModalidadeNoPortal, string> = { comodato: 'Comodato', locacao: 'Locação', venda: 'Comprado' };

/** Um aparelho como o servidor (e a prévia) lê do cadastro: só o que pode ir para o cliente. */
export type AparelhoParaOPortal = {
  id: string; modeloId: string; modelo: string; categoria: string | null;
  /** o endereço da foto do modelo (nulo: o modelo não tem foto) */
  foto: string | null;
  mac: string | null; macSecundario: string | null; serie: string | null; unidade: string | null;
  /** a modalidade atual, como o Inventário guarda (locacao | venda | comodato) */
  modalidade: string | null;
  /** ativo | inativo */
  condicao: string;
  /** a última entrega deste aparelho para a empresa (nulo: sem movimentação registrada) */
  desde: string | null;
};

export type AparelhoNoPortal = {
  id: string;
  /** o MAC com os dois-pontos ou o número de série; nulo no aparelho sem os dois (headset, cabo) */
  identificacao: { tipo: 'mac' | 'serie'; texto: string } | null;
  macSecundario: string | null;
  unidade: string | null;
  modalidade: ModalidadeNoPortal | null;
  ativo: boolean;
  desde: string | null;
};

export type ContaDaModalidade = { modalidade: ModalidadeNoPortal; n: number };

export type ModeloNoPortal = {
  id: string; nome: string; categoria: string | null; foto: string | null;
  quantidade: number; desativados: number;
  modalidades: ContaDaModalidade[];
  /** as unidades onde há aparelho deste modelo (sem a "sem unidade") */
  unidades: string[];
  aparelhos: AparelhoNoPortal[];
};

/** Um recibo de entrega de uma movimentação para a empresa: o arquivo abre pelo endereço. */
export type ReciboNoPortal = {
  id: string; nome: string; imagem: boolean; em: string; unidade: string | null;
  /** quantos aparelhos a movimentação levou */
  aparelhos: number;
  modalidade: ModalidadeNoPortal | null;
  arquivo: string;
};

export type EquipamentosNoPortal = {
  total: number; desativados: number;
  modalidades: ContaDaModalidade[];
  /** da unidade com mais aparelhos para a com menos; a "sem unidade" (nome nulo) por último */
  unidades: Array<{ nome: string | null; n: number }>;
  /** do modelo com mais aparelhos para o com menos (no empate, o nome) */
  modelos: ModeloNoPortal[];
  /** do mais novo para o mais antigo */
  recibos: ReciboNoPortal[];
};

const comparar = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
const unidadeDe = (u: string | null | undefined) => (u ?? '').trim() || null;
const modalidadeDe = (m: string | null | undefined): ModalidadeNoPortal | null => ((MODALIDADES_NO_PORTAL as readonly string[]).includes(m ?? '') ? (m as ModalidadeNoPortal) : null);

function contarModalidades(aparelhos: readonly AparelhoNoPortal[]): ContaDaModalidade[] {
  return MODALIDADES_NO_PORTAL.map((modalidade) => ({ modalidade, n: aparelhos.filter((a) => a.modalidade === modalidade).length })).filter((x) => x.n > 0);
}

/** Do cadastro para o cliente: campo a campo, nada além. */
function paraOCliente(a: AparelhoParaOPortal): AparelhoNoPortal {
  const mac = a.mac && macLimpo(a.mac) ? macFormatado(a.mac) : null;
  const serie = serieLimpa(a.serie) || null;
  return {
    id: a.id,
    identificacao: mac ? { tipo: 'mac', texto: mac } : serie ? { tipo: 'serie', texto: serie } : null,
    macSecundario: a.macSecundario && macLimpo(a.macSecundario) ? macFormatado(a.macSecundario) : null,
    unidade: unidadeDe(a.unidade),
    modalidade: modalidadeDe(a.modalidade),
    ativo: a.condicao !== 'inativo',
    desde: a.desde ?? null,
  };
}

/** Pela unidade (a sem unidade por último), depois pelo MAC ou pela série. */
function ordemDosAparelhos(a: AparelhoNoPortal, b: AparelhoNoPortal): number {
  if (a.unidade !== b.unidade) return a.unidade == null ? 1 : b.unidade == null ? -1 : comparar(a.unidade, b.unidade);
  return comparar(a.identificacao?.texto ?? '￿', b.identificacao?.texto ?? '￿') || comparar(a.id, b.id);
}

/** A página Equipamentos: os aparelhos da empresa por modelo, as contas do alto e os recibos de entrega. */
export function equipamentosDoPortal(aparelhos: readonly AparelhoParaOPortal[], recibos: readonly ReciboNoPortal[]): EquipamentosNoPortal {
  const porModelo = new Map<string, { base: AparelhoParaOPortal; itens: AparelhoNoPortal[] }>();
  const todos: AparelhoNoPortal[] = [];
  for (const a of aparelhos) {
    const item = paraOCliente(a);
    todos.push(item);
    const grupo = porModelo.get(a.modeloId);
    if (grupo) grupo.itens.push(item);
    else porModelo.set(a.modeloId, { base: a, itens: [item] });
  }
  const modelos: ModeloNoPortal[] = [...porModelo.values()].map(({ base, itens }) => ({
    id: base.modeloId, nome: base.modelo, categoria: base.categoria ?? null, foto: base.foto ?? null,
    quantidade: itens.length, desativados: itens.filter((x) => !x.ativo).length,
    modalidades: contarModalidades(itens),
    unidades: [...new Set(itens.map((x) => x.unidade).filter((u): u is string => !!u))].sort(comparar),
    aparelhos: itens.sort(ordemDosAparelhos),
  })).sort((a, b) => b.quantidade - a.quantidade || comparar(a.nome, b.nome));

  const porUnidade = new Map<string | null, number>();
  for (const a of todos) porUnidade.set(a.unidade, (porUnidade.get(a.unidade) ?? 0) + 1);
  const unidades = [...porUnidade].map(([nome, n]) => ({ nome, n }))
    .sort((a, b) => (a.nome == null ? 1 : b.nome == null ? -1 : b.n - a.n || comparar(a.nome, b.nome)));

  return {
    total: todos.length, desativados: todos.filter((x) => !x.ativo).length,
    modalidades: contarModalidades(todos),
    unidades,
    modelos,
    recibos: [...recibos].sort((a, b) => b.em.localeCompare(a.em)),
  };
}

// ---------- a busca e o filtro da unidade (na tela) ----------

const chave = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const soLetrasENumeros = (v: string) => chave(v).replace(/[^a-z0-9]/g, '');

/**
 * Os modelos com só os aparelhos que batem: a busca olha o modelo, a categoria, a unidade, o MAC (com ou sem os dois-pontos) e
 * o número de série; a unidade é a escolhida (nulo: os sem unidade; ausente: todas). O modelo sem nenhum aparelho sai. As contas
 * do modelo (a quantidade, as modalidades) continuam as dele inteiro: o cartão diz quantos aparecem de quantos.
 */
export function filtrarOsModelos(modelos: readonly ModeloNoPortal[], f: { texto?: string; unidade?: string | null }): ModeloNoPortal[] {
  const texto = chave(f.texto ?? '');
  const compacto = soLetrasENumeros(f.texto ?? '');
  const porUnidade = f.unidade !== undefined;
  return modelos.flatMap((m) => {
    const doModelo = !!texto && (chave(m.nome).includes(texto) || chave(m.categoria ?? '').includes(texto));
    const aparelhos = m.aparelhos.filter((a) => {
      if (porUnidade && a.unidade !== f.unidade) return false;
      if (!texto || doModelo) return true;
      if (a.unidade && chave(a.unidade).includes(texto)) return true;
      return !!compacto && !!a.identificacao && soLetrasENumeros(a.identificacao.texto).includes(compacto);
    });
    return aparelhos.length ? [{ ...m, aparelhos }] : [];
  });
}
