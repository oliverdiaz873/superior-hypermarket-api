import { BannerModel } from "../models/banner.model";
import { type ISoftDeleteDocument } from "../../../shared/plugins/soft-delete.plugin";
import type { BannerData } from "../../../types";

const toData = (doc: { toJSON: () => unknown } | null): BannerData | null =>
  doc ? (doc.toJSON() as unknown as BannerData) : null;

export const findAll = async (): Promise<BannerData[]> => {
  const docs = await BannerModel.find().sort({ position: 1, createdAt: 1 });
  return docs.map((doc) => toData(doc) as BannerData);
};

/**
 * Banners publicables: no eliminados (lo filtra el plugin), activos y dentro de
 * su ventana de publicación. startDate/endDate ausentes o nulos = sin límite.
 * Orden determinista: position asc, createdAt asc.
 */
export const findPublished = async (now: Date): Promise<BannerData[]> => {
  const docs = await BannerModel.find({
    isActive: true,
    $and: [
      { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
      { $or: [{ endDate: null }, { endDate: { $gte: now } }] },
    ],
  }).sort({ position: 1, createdAt: 1 });
  return docs.map((doc) => toData(doc) as BannerData);
};

export const findById = async (id: string): Promise<BannerData | null> => {
  const doc = await BannerModel.findById(id);
  return toData(doc);
};

export const findIds = async (): Promise<string[]> => {
  const docs = await BannerModel.find({}, { _id: 1 });
  return docs.map((doc) => String(doc._id));
};

export const maxPosition = async (): Promise<number> => {
  const doc = await BannerModel.findOne({}, {}, { sort: { position: -1 } });
  return doc ? doc.position : -1;
};

/** Cuenta banners no eliminados (excluyendo excludeId) que referencian una key. */
export const countKeyReferences = async (key: string, excludeId?: string): Promise<number> => {
  const filter: Record<string, unknown> = {
    $or: [{ imageDesktopKey: key }, { imageMobileKey: key }],
  };
  if (excludeId) filter._id = { $ne: excludeId };
  return BannerModel.countDocuments(filter);
};

export const create = async (data: Omit<BannerData, "id">): Promise<BannerData> => {
  const doc = await BannerModel.create(data);
  return toData(doc) as BannerData;
};

export const updateById = async (
  id: string,
  updates: Record<string, unknown>,
  unsetFields: string[] = [],
): Promise<BannerData | null> => {
  const update: Record<string, unknown> = {
    $set: { ...updates, updatedAt: new Date() },
  };
  if (unsetFields.length > 0) {
    update.$unset = Object.fromEntries(unsetFields.map((field) => [field, ""]));
  }
  const doc = await BannerModel.findByIdAndUpdate(id, update, { returnDocument: "after" });
  return toData(doc);
};

export const softDeleteById = async (id: string): Promise<boolean> => {
  const doc = (await BannerModel.findById(id)) as unknown as ISoftDeleteDocument | null;
  if (!doc) return false;
  await doc.softDelete();
  return true;
};

/**
 * Reescritura secuencial de posiciones. No es atómica: si falla a mitad, las
 * posiciones quedan mezcladas pero siempre enteras y no negativas; reintentar
 * la misma llamada es idempotente y la deja consistente.
 */
export const setPositions = async (orderedIds: string[]): Promise<void> => {
  await BannerModel.bulkWrite(
    orderedIds.map((id, index) => ({
      updateOne: {
        filter: { _id: id },
        update: { $set: { position: index, updatedAt: new Date() } },
      },
    })),
  );
};
