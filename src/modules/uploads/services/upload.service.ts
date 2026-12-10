import config from "../../../config";
import { InvalidDataError } from "../../../shared/errors/invalid-data.error";
import { getStorageProvider } from "../../../shared/storage/storage.factory";
import {
  isAllowedImageMime,
  extensionMatchesContentType,
  isSafeProductId,
  buildProductImageKey,
  buildPendingKey,
  buildBannerImageKey,
} from "../../../shared/storage/uploads.constants";

export type UploadPurpose = "product" | "pending" | "banner";

export interface CreatePresignedUploadParams {
  productId?: string;
  bannerId?: string;
  fileName: string;
  contentType: string;
  purpose?: string;
}

export interface CreatePresignedUploadResult {
  uploadUrl: string;
  publicUrl: string;
  expiresInSeconds: number;
  key: string;
  productId?: string;
  bannerId?: string;
  purpose: UploadPurpose;
}

const resolvePurpose = (value: unknown): UploadPurpose =>
  value === "pending" ? "pending" : value === "banner" ? "banner" : "product";

const validateAndGetExtension = (fileName: string, contentType: string): string => {
  if (typeof contentType !== "string" || !isAllowedImageMime(contentType)) {
    throw new InvalidDataError(`Unsupported content type: ${contentType}`);
  }
  if (typeof fileName !== "string" || !fileName.trim()) {
    throw new InvalidDataError("fileName is required");
  }
  const extension = (fileName.split(".").pop() ?? "").toLowerCase();
  if (!extensionMatchesContentType(contentType, extension)) {
    throw new InvalidDataError(`Invalid file extension for content type ${contentType}`);
  }
  return extension;
};

export const createPresignedUpload = async (
  params: CreatePresignedUploadParams
): Promise<CreatePresignedUploadResult> => {
  const purpose = resolvePurpose(params.purpose);
  const extension = validateAndGetExtension(params.fileName, params.contentType);
  const provider = getStorageProvider();

  const productId = purpose === "product" ? params.productId : undefined;
  const bannerId = purpose === "banner" ? params.bannerId : undefined;

  if (purpose === "product") {
    if (typeof productId !== "string" || !isSafeProductId(productId)) {
      throw new InvalidDataError("productId is required for product uploads");
    }
  }

  if (purpose === "banner" && bannerId !== undefined && !isSafeProductId(bannerId)) {
    throw new InvalidDataError("bannerId is invalid");
  }

  const key =
    purpose === "banner"
      ? buildBannerImageKey(bannerId ?? "pending", extension)
      : productId
        ? buildProductImageKey(productId, extension)
        : buildPendingKey(extension);

  const { uploadUrl, publicUrl, expiresInSeconds } = await provider.getPresignedUploadUrl({
    key,
    contentType: params.contentType,
    expiresInSeconds: config.uploadPresignExpiresSeconds,
  });

  return { uploadUrl, publicUrl, expiresInSeconds, key, productId, bannerId, purpose };
};
