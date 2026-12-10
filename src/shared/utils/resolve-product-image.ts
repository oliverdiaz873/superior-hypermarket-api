import { getStorageProvider } from "../storage/storage.factory";
import { logger } from "../logger/logger";
import type { Product } from "../../types";

/**
 * Única fuente de verdad para transformar imageKey/image en URL servible.
 * Orden de prioridad: imageKey -> URL de lectura del provider; fallback legacy
 * image ya pública (/uploads/ o http). El cache-bust `?v=` solo aplica a URLs
 * públicas estáticas: las URLs SigV4 se devuelven intactas (query firmado).
 *
 * Providers remotos (s3/Tigris) implementan getPresignedGetUrl: la URL es una
 * firma GET con ventana determinista de 6h y vigencia máxima SigV4 (7 días). El provider
 * local sigue devolviendo su URL pública estática.
 * No devuelve "products/..." crudo — siempre URL servible o null.
 */
const cacheBust = (url: string, version?: Date): string => {
  if (!version) return url;
  const prefix = url.includes("?") ? "&" : "?";
  return `${url}${prefix}v=${encodeURIComponent(version.toISOString())}`;
};

export const resolveImageKeyUrl = async (
  imageKey: string,
  version?: Date,
): Promise<string | null> => {
  const provider = getStorageProvider();
  if (provider.getPresignedGetUrl) {
    // URL SigV4: se devuelve intacta. El query string está firmado; añadir
    // parámetros no firmados (`?v=`) no está garantizado por la spec y el
    // cache-bust ya es innecesario: cada imageKey es un UUID único por upload
    // y la firma rota cada ventana de 6h.
    return provider.getPresignedGetUrl(imageKey);
  }
  return cacheBust(provider.getPublicUrl(imageKey), version);
};

export const resolveProductImageUrl = async (
  product: Pick<Product, "image" | "imageKey" | "updatedAt">,
): Promise<string | null> => {
  if (product.imageKey) {
    try {
      return await resolveImageKeyUrl(product.imageKey, product.updatedAt);
    } catch {
      logger.warn("Failed to resolve public image URL", { imageKey: product.imageKey });
      return null;
    }
  }
  // Compat legacy: producto con image ya es URL pública (https://... o /uploads/...)
  if (
    product.image &&
    (product.image.startsWith("/uploads/") || product.image.startsWith("http"))
  ) {
    try {
      return cacheBust(product.image, product.updatedAt);
    } catch {
      return product.image;
    }
  }
  return null;
};
