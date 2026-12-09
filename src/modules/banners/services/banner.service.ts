import { isValidObjectId } from "../../../shared/utils/mongo";
import * as bannerRepository from "../repositories/banner.repository";
import * as auditService from "../../../modules/audit/services/audit.service";
import { getStorageProvider } from "../../../shared/storage/storage.factory";
import { isSafeStorageKey } from "../../../shared/storage/uploads.constants";
import { resolveImageKeyUrl } from "../../../shared/utils/resolve-product-image";
import { normalizeLang, type Lang } from "../../products/presenters/product.presenter";
import { NotFoundError } from "../../../shared/errors/not-found.error";
import { InvalidDataError } from "../../../shared/errors/invalid-data.error";
import { logger } from "../../../shared/logger/logger";
import type { AdminBanner, BannerData, BannerResponse, BannerTranslations } from "../../../types";

const BANNERS_KEY_PREFIX = "banners/";

interface BannerInput {
  name?: string;
  imageDesktopKey?: string;
  imageMobileKey?: string | null;
  altText?: string;
  linkUrl?: string | null;
  position?: number;
  isActive?: boolean;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  translations?: BannerTranslations;
}

const requireNonEmptyString = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !value.trim()) {
    throw new InvalidDataError(`${field} is required`);
  }
  return value.trim();
};

/**
 * linkUrl admite rutas internas (`/...`, nunca `//` protocol-relative) y URLs
 * absolutas http/https. Se rechazan javascript:, data:, file: y cualquier otro
 * esquema.
 */
const validateLinkUrl = (value: unknown): string | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new InvalidDataError("linkUrl must be a string");
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      throw new InvalidDataError("linkUrl must not be a protocol-relative URL");
    }
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InvalidDataError("linkUrl must be an internal path or an http(s) URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new InvalidDataError("linkUrl must use http or https");
  }
  return trimmed;
};

const parseOptionalDate = (value: unknown, field: string): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value as string);
  if (Number.isNaN(date.getTime())) {
    throw new InvalidDataError(`${field} must be a valid date`);
  }
  return date;
};

const validateDateRange = (
  startDate: Date | null | undefined,
  endDate: Date | null | undefined,
): void => {
  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    throw new InvalidDataError("startDate must not be after endDate");
  }
};

const validatePosition = (value: unknown): number | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new InvalidDataError("position must be a non-negative integer");
  }
  return value;
};

const validateTranslations = (value: unknown): BannerTranslations | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new InvalidDataError("translations must be an object");
  }
  const input = value as Record<string, unknown>;
  const en = input.en as Record<string, unknown> | undefined;
  if (en !== undefined) {
    if (typeof en !== "object" || en === null || Array.isArray(en)) {
      throw new InvalidDataError("translations.en must be an object");
    }
    if (en.altText !== undefined && typeof en.altText !== "string") {
      throw new InvalidDataError("translations.en.altText must be a string");
    }
  }
  return value as BannerTranslations;
};

/**
 * Valida que la key pertenezca al espacio de banners y que el objeto exista y
 * sea una imagen real (inspectImage: HEAD Content-Type en providers remotos,
 * magic bytes en local). No se confía en el MIME declarado por el cliente.
 */
const resolveBannerImageKey = async (key: unknown, field: string): Promise<string> => {
  if (typeof key !== "string" || !isSafeStorageKey(key) || !key.startsWith(BANNERS_KEY_PREFIX)) {
    throw new InvalidDataError(`${field} is not a valid banner image key`);
  }
  const provider = getStorageProvider();
  const inspection = await provider.inspectImage(key);
  if (!inspection.exists) {
    throw new NotFoundError(`Banner image not found in storage (${field})`);
  }
  if (!inspection.validContentType) {
    throw new InvalidDataError(`Uploaded file for ${field} is not a supported image`);
  }
  return key;
};

const resolveBannerImageUrl = async (key: string | undefined): Promise<string | null> => {
  if (!key) return null;
  try {
    return await resolveImageKeyUrl(key);
  } catch {
    logger.warn("Failed to resolve banner image URL", { imageKey: key });
    return null;
  }
};

const toAdminBanner = async (banner: BannerData): Promise<AdminBanner> => ({
  ...banner,
  imageDesktopUrl: await resolveBannerImageUrl(banner.imageDesktopKey),
  imageMobileUrl: await resolveBannerImageUrl(banner.imageMobileKey),
});

/**
 * Borra keys obsoletas solo si ningún banner no eliminado las referencia
 * (`countKeyReferences` excluye el propio documento) y ninguna de ellas sigue
 * asignada a `retainedKeys` (los campos de imagen del documento ya actualizado:
 * la misma key puede estar en imageDesktopKey e imageMobileKey del mismo banner).
 */
const deleteStaleImageKeys = async (
  keys: Array<string | undefined>,
  bannerId: string,
  retainedKeys: ReadonlySet<string> = new Set(),
): Promise<void> => {
  const uniqueKeys = [...new Set(keys.filter((key): key is string => Boolean(key)))];
  for (const key of uniqueKeys) {
    try {
      if (retainedKeys.has(key)) continue;
      const references = await bannerRepository.countKeyReferences(key, bannerId);
      if (references > 0) continue;
      await getStorageProvider().deleteObject(key);
    } catch (error) {
      logger.warn("Failed to delete banner image", {
        imageKey: key,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
};

export const getPublished = async (rawLang?: unknown): Promise<BannerResponse[]> => {
  const lang: Lang = normalizeLang(rawLang);
  const banners = await bannerRepository.findPublished(new Date());
  return Promise.all(
    banners.map(async (banner) => ({
      id: banner.id,
      altText:
        lang === "en" && banner.translations?.en?.altText
          ? banner.translations.en.altText
          : banner.altText,
      linkUrl: banner.linkUrl,
      imageDesktopUrl: await resolveBannerImageUrl(banner.imageDesktopKey),
      imageMobileUrl: await resolveBannerImageUrl(banner.imageMobileKey),
    })),
  );
};

export const getAll = async (): Promise<AdminBanner[]> => {
  const banners = await bannerRepository.findAll();
  return Promise.all(banners.map(toAdminBanner));
};

export const getById = async (id: string): Promise<AdminBanner> => {
  if (!isValidObjectId(id)) {
    throw new NotFoundError("Banner not found");
  }
  const banner = await bannerRepository.findById(id);
  if (!banner) {
    throw new NotFoundError("Banner not found");
  }
  return toAdminBanner(banner);
};

export const create = async (data: BannerInput, actorId?: string): Promise<AdminBanner> => {
  return auditService.runAudited(
    { userId: actorId, action: "CREATE_BANNER", resource: "banner" },
    async () => {
      const name = requireNonEmptyString(data.name, "name");
      const altText = requireNonEmptyString(data.altText, "altText");
      if (data.isActive !== undefined && typeof data.isActive !== "boolean") {
        throw new InvalidDataError("isActive must be a boolean");
      }
      const imageDesktopKey = await resolveBannerImageKey(data.imageDesktopKey, "imageDesktopKey");
      const imageMobileKey =
        data.imageMobileKey === undefined || data.imageMobileKey === null
          ? undefined
          : await resolveBannerImageKey(data.imageMobileKey, "imageMobileKey");
      const linkUrl = validateLinkUrl(data.linkUrl);
      const position =
        validatePosition(data.position) ?? (await bannerRepository.maxPosition()) + 1;
      const startDate = parseOptionalDate(data.startDate, "startDate");
      const endDate = parseOptionalDate(data.endDate, "endDate");
      if (startDate === null || endDate === null) {
        throw new InvalidDataError("startDate/endDate cannot be null on create");
      }
      validateDateRange(startDate ?? undefined, endDate ?? undefined);
      const translations = validateTranslations(data.translations);

      const created = await bannerRepository.create({
        name,
        imageDesktopKey,
        imageMobileKey,
        altText,
        linkUrl,
        position,
        isActive: data.isActive ?? true,
        startDate: startDate ?? undefined,
        endDate: endDate ?? undefined,
        translations,
      });
      return toAdminBanner(created);
    },
  );
};

export const update = async (
  id: string,
  data: BannerInput,
  actorId?: string,
): Promise<AdminBanner> => {
  if (!isValidObjectId(id)) {
    throw new NotFoundError("Banner not found");
  }
  return auditService.runAudited(
    { userId: actorId, action: "UPDATE_BANNER", resource: "banner", resourceId: id },
    async () => {
      const banner = await bannerRepository.findById(id);
      if (!banner) {
        throw new NotFoundError("Banner not found");
      }

      const updates: Record<string, unknown> = {};
      const unsetFields: string[] = [];
      const staleKeys: Array<string | undefined> = [];
      // Estado final de las fechas tras aplicar el PATCH: campo omitido conserva
      // el valor actual; null limpia el límite; fecha la reemplaza.
      let nextStart: Date | null | undefined = banner.startDate;
      let nextEnd: Date | null | undefined = banner.endDate ?? null;

      if (data.name !== undefined) {
        updates.name = requireNonEmptyString(data.name, "name");
      }
      if (data.altText !== undefined) {
        updates.altText = requireNonEmptyString(data.altText, "altText");
      }
      if (data.linkUrl !== undefined) {
        const linkUrl = validateLinkUrl(data.linkUrl);
        if (linkUrl === undefined) {
          unsetFields.push("linkUrl");
        } else {
          updates.linkUrl = linkUrl;
        }
      }
      if (data.position !== undefined) {
        updates.position = validatePosition(data.position);
      }
      if (data.isActive !== undefined) {
        if (typeof data.isActive !== "boolean") {
          throw new InvalidDataError("isActive must be a boolean");
        }
        updates.isActive = data.isActive;
      }
      if (data.startDate !== undefined) {
        const startDate = parseOptionalDate(data.startDate, "startDate");
        if (startDate === null) {
          unsetFields.push("startDate");
          nextStart = undefined;
        } else {
          updates.startDate = startDate;
          nextStart = startDate;
        }
      }
      if (data.endDate !== undefined) {
        const endDate = parseOptionalDate(data.endDate, "endDate");
        updates.endDate = endDate === null ? null : endDate;
        nextEnd = endDate;
      }
      if (data.translations !== undefined) {
        const translations = validateTranslations(data.translations);
        if (translations === undefined) {
          unsetFields.push("translations");
        } else {
          updates.translations = {
            en: {
              altText: translations.en?.altText ?? banner.translations?.en?.altText,
            },
          };
        }
      }

      // Imágenes: validar la nueva key (prefijo + objeto real) ANTES de tocar
      // Mongo. Las keys antiguas se borran solo tras confirmar la persistencia.
      if (data.imageDesktopKey !== undefined && data.imageDesktopKey !== null) {
        const key = await resolveBannerImageKey(data.imageDesktopKey, "imageDesktopKey");
        if (key !== banner.imageDesktopKey) {
          updates.imageDesktopKey = key;
          staleKeys.push(banner.imageDesktopKey);
        }
      }
      if (data.imageMobileKey !== undefined) {
        if (data.imageMobileKey === null) {
          unsetFields.push("imageMobileKey");
          staleKeys.push(banner.imageMobileKey);
        } else {
          const key = await resolveBannerImageKey(data.imageMobileKey, "imageMobileKey");
          if (key !== banner.imageMobileKey) {
            updates.imageMobileKey = key;
            staleKeys.push(banner.imageMobileKey);
          }
        }
      }

      validateDateRange(nextStart, nextEnd);

      const updated = await bannerRepository.updateById(id, updates, unsetFields);
      if (!updated) {
        throw new NotFoundError("Banner not found");
      }
      const retainedKeys = new Set(
        [updated.imageDesktopKey, updated.imageMobileKey].filter(
          (key): key is string => typeof key === "string" && key.length > 0,
        ),
      );
      await deleteStaleImageKeys(staleKeys, id, retainedKeys);
      return toAdminBanner(updated);
    },
  );
};

/**
 * Reordenamiento completo: `ids` debe contener exactamente el conjunto de
 * banners no eliminados. Las posiciones se reescriben como 0..n-1 en el orden
 * recibido. No es atómico (bulkWrite secuencial); un fallo parcial deja
 * posiciones enteras y no negativas, y reintentar la misma llamada converge.
 */
export const reorder = async (ids: unknown, actorId?: string): Promise<{ updated: number }> => {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new InvalidDataError("ids must be a non-empty array");
  }
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || !isValidObjectId(id)) {
      throw new InvalidDataError("ids must contain only valid banner ids");
    }
    if (seen.has(id)) {
      throw new InvalidDataError("ids must not contain duplicates");
    }
    seen.add(id);
  }

  return auditService.runAudited(
    { userId: actorId, action: "REORDER_BANNERS", resource: "banner" },
    async () => {
      const existingIds = await bannerRepository.findIds();
      const existingSet = new Set(existingIds);
      if (ids.length !== existingSet.size || ![...seen].every((id) => existingSet.has(id))) {
        throw new InvalidDataError("ids must match exactly the set of existing banners");
      }
      await bannerRepository.setPositions(ids as string[]);
      return { updated: ids.length };
    },
  );
};

export const remove = async (id: string, actorId?: string): Promise<{ message: string }> => {
  if (!isValidObjectId(id)) {
    throw new NotFoundError("Banner not found");
  }
  return auditService.runAudited(
    { userId: actorId, action: "DELETE_BANNER", resource: "banner", resourceId: id },
    async () => {
      const banner = await bannerRepository.findById(id);
      if (!banner) {
        throw new NotFoundError("Banner not found");
      }
      await bannerRepository.softDeleteById(id);
      // Las imágenes se borran solo si ningún otro banner no eliminado las usa.
      await deleteStaleImageKeys([banner.imageDesktopKey, banner.imageMobileKey], id);
      return { message: "Banner deleted successfully" };
    },
  );
};
