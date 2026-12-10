/**
 * PORTAL DO CLIENTE — a página Equipamentos (Patch 2.6, decisão 0071): os aparelhos da Ingline com a empresa, por modelo, com a
 * foto do modelo e os recibos de entrega. As contas estão em `@gestor/shared/portal-equipamentos.ts` (as mesmas da prévia).
 *
 * Daqui só sai o que o cliente pode ver: a leitura pede campo a campo, sem o valor, o IP, a anotação nem o login do aparelho. A
 * foto e o recibo conferem que são da empresa da sessão: o modelo que ela não tem e o recibo de outra empresa respondem 404.
 */
import type { FastifyInstance } from 'fastify';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  deviceCategories, deviceModelImages, deviceModels, deviceMovementItems, deviceMovementReceipts, deviceMovements, devices,
} from '@gestor/db';
import { equipamentosDoPortal, type AparelhoParaOPortal, type EquipamentosNoPortal, type ReciboNoPortal } from '@gestor/shared';
import { NotFound } from '../plugins/errors.js';
import type { SessaoPortal } from './portal.js';
import { exigir } from './portalChamados.js';

type App = FastifyInstance;

const fotoDoModelo = (modeloId: string, em: Date | null) => (em ? `portal/equipamentos/modelos/${modeloId}/foto?v=${em.getTime()}` : null);
const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/** A página Equipamentos: os aparelhos da empresa por modelo e os recibos das entregas para ela. */
export async function equipamentos(app: App, s: SessaoPortal): Promise<EquipamentosNoPortal> {
  const db = app.db;
  await exigir(db, s, 'equipamentos');
  const id = s.cliente.id;
  const [linhas, recibos] = await Promise.all([
    db.select({
      id: devices.id, modeloId: devices.modelId, modelo: deviceModels.name, categoria: deviceCategories.name, fotoEm: deviceModelImages.updatedAt,
      mac: devices.mac, macSecundario: devices.macSecondary, serie: devices.serialNumber, unidade: devices.unit, modalidade: devices.currentModality, condicao: devices.condition,
    }).from(devices)
      .innerJoin(deviceModels, eq(deviceModels.id, devices.modelId))
      .leftJoin(deviceCategories, eq(deviceCategories.id, deviceModels.categoryId))
      .leftJoin(deviceModelImages, eq(deviceModelImages.modelId, deviceModels.id))
      .where(and(eq(devices.clientId, id), isNull(devices.deletedAt))),
    db.select({
      id: deviceMovementReceipts.id, nome: deviceMovementReceipts.fileName, mimeType: deviceMovementReceipts.mimeType,
      movimentacao: deviceMovements.id, em: deviceMovements.createdAt, unidade: deviceMovements.unit, modalidade: deviceMovements.modality,
    }).from(deviceMovementReceipts)
      .innerJoin(deviceMovements, eq(deviceMovements.id, deviceMovementReceipts.movementId))
      .where(and(eq(deviceMovements.toClientId, id), isNull(deviceMovementReceipts.deletedAt))),
  ]);
  // o "desde" de cada aparelho: a última entrega dele para a empresa (o que voltou e foi de novo conta da volta)
  const entregas = linhas.length
    ? await db.select({ deviceId: deviceMovementItems.deviceId, em: deviceMovements.createdAt }).from(deviceMovementItems)
      .innerJoin(deviceMovements, eq(deviceMovements.id, deviceMovementItems.movementId))
      .where(and(eq(deviceMovements.toClientId, id), inArray(deviceMovementItems.deviceId, linhas.map((l) => l.id))))
    : [];
  const desde = new Map<string, Date>();
  for (const e of entregas) if (!desde.has(e.deviceId) || desde.get(e.deviceId)! < e.em) desde.set(e.deviceId, e.em);
  // quantos aparelhos cada entrega com recibo levou
  const movs = [...new Set(recibos.map((r) => r.movimentacao))];
  const itens = movs.length
    ? await db.select({ movimentacao: deviceMovementItems.movementId, n: sql<number>`count(*)::int` }).from(deviceMovementItems)
      .where(inArray(deviceMovementItems.movementId, movs)).groupBy(deviceMovementItems.movementId)
    : [];
  const quantos = new Map(itens.map((x) => [x.movimentacao, Number(x.n)]));

  const aparelhos: AparelhoParaOPortal[] = linhas.map((l) => ({
    id: l.id, modeloId: l.modeloId, modelo: l.modelo, categoria: l.categoria ?? null, foto: fotoDoModelo(l.modeloId, l.fotoEm),
    mac: l.mac, macSecundario: l.macSecundario, serie: l.serie, unidade: l.unidade, modalidade: l.modalidade, condicao: l.condicao,
    desde: iso(desde.get(l.id)),
  }));
  const paraOCliente: ReciboNoPortal[] = recibos.map((r) => ({
    id: r.id, nome: r.nome, imagem: r.mimeType.startsWith('image/'), em: iso(r.em)!, unidade: r.unidade?.trim() || null,
    aparelhos: quantos.get(r.movimentacao) ?? 0,
    modalidade: (['comodato', 'locacao', 'venda'] as const).find((m) => m === r.modalidade) ?? null,
    arquivo: `portal/equipamentos/recibos/${r.id}`,
  }));
  return equipamentosDoPortal(aparelhos, paraOCliente);
}

/** A foto de um modelo que a empresa tem (com um aparelho dele, fora da lixeira). */
export async function fotoDoModeloParaCliente(app: App, s: SessaoPortal, modeloId: string) {
  const db = app.db;
  await exigir(db, s, 'equipamentos');
  const [tem] = await db.select({ id: devices.id }).from(devices)
    .where(and(eq(devices.clientId, s.cliente.id), eq(devices.modelId, modeloId), isNull(devices.deletedAt))).limit(1);
  const [foto] = tem ? await db.select().from(deviceModelImages).where(eq(deviceModelImages.modelId, modeloId)) : [];
  if (!foto) throw new NotFound('Foto');
  return { mimeType: foto.mimeType, buffer: Buffer.from(foto.dataBase64, 'base64'), updatedAt: foto.updatedAt };
}

/** Um recibo de entrega de uma movimentação para a empresa (fora os tirados). */
export async function reciboParaCliente(app: App, s: SessaoPortal, reciboId: string) {
  const db = app.db;
  await exigir(db, s, 'equipamentos');
  const [r] = await db.select({ fileName: deviceMovementReceipts.fileName, mimeType: deviceMovementReceipts.mimeType, dataBase64: deviceMovementReceipts.dataBase64 })
    .from(deviceMovementReceipts).innerJoin(deviceMovements, eq(deviceMovements.id, deviceMovementReceipts.movementId))
    .where(and(eq(deviceMovementReceipts.id, reciboId), isNull(deviceMovementReceipts.deletedAt), eq(deviceMovements.toClientId, s.cliente.id)));
  if (!r) throw new NotFound('Recibo');
  return { fileName: r.fileName, mimeType: r.mimeType, buffer: Buffer.from(r.dataBase64, 'base64'), imagem: r.mimeType.startsWith('image/') };
}
