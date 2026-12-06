import { resolveProductImageUrl } from "../../../../src/shared/utils/resolve-product-image";
import { getStorageProvider } from "../../../../src/shared/storage/storage.factory";

jest.mock("../../../../src/shared/storage/storage.factory", () => ({
  getStorageProvider: jest.fn(),
}));

const getStorageProviderMock = getStorageProvider as jest.Mock;

const makeProvider = (
  publicUrl: (key: string) => string,
  presignedGetUrl?: (key: string) => Promise<string>,
) => ({
  name: "local" as const,
  getPresignedUploadUrl: jest.fn(),
  getPublicUrl: jest.fn(publicUrl),
  ...(presignedGetUrl ? { getPresignedGetUrl: jest.fn(presignedGetUrl) } : {}),
  objectExists: jest.fn(),
  inspectImage: jest.fn(),
  listObjects: jest.fn(),
  deleteObject: jest.fn(),
  deletePrefix: jest.fn(),
});

describe("resolveProductImageUrl", () => {
  const updatedAt = new Date("2026-01-01T00:00:00.000Z");
  const bust = `?v=${encodeURIComponent(updatedAt.toISOString())}`;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("imageKey + updatedAt -> URL pública + ?v=", async () => {
    getStorageProviderMock.mockReturnValue(makeProvider((key) => `https://cdn.test/${key}`));

    const url = await resolveProductImageUrl({
      imageKey: "products/tablets/tablet-tcl.png",
      updatedAt,
    });

    expect(getStorageProviderMock).toHaveBeenCalled();
    expect(url).toBe(`https://cdn.test/products/tablets/tablet-tcl.png${bust}`);
  });

  it("imageKey sin updatedAt -> URL sin ?v=", async () => {
    getStorageProviderMock.mockReturnValue(makeProvider((key) => `https://cdn.test/${key}`));

    const url = await resolveProductImageUrl({
      imageKey: "products/tablets/tablet-tcl.png",
      updatedAt: undefined,
    });

    expect(url).toBe("https://cdn.test/products/tablets/tablet-tcl.png");
  });

  it("provider con getPresignedGetUrl -> URL devuelta intacta, sin parámetro v", async () => {
    const signed =
      "https://bucket.t3.storage.dev/products/a/b.webp?X-Amz-Signature=abc&X-Amz-Expires=604800";
    getStorageProviderMock.mockReturnValue(
      makeProvider(
        (key) => `https://cdn.test/${key}`,
        async () => signed,
      ),
    );

    const url = await resolveProductImageUrl({ imageKey: "products/a/b.webp", updatedAt });

    expect(url).toBe(signed);
    expect(url).not.toContain("v=");
  });

  it("fallback getPublicUrl conserva el cache-bust ?v=", async () => {
    getStorageProviderMock.mockReturnValue(makeProvider((key) => `https://cdn.test/${key}`));

    const url = await resolveProductImageUrl({ imageKey: "products/a/b.webp", updatedAt });

    expect(url).toBe(`https://cdn.test/products/a/b.webp${bust}`);
  });

  it("getPresignedGetUrl falla -> null", async () => {
    getStorageProviderMock.mockReturnValue(
      makeProvider(
        (key) => `https://cdn.test/${key}`,
        async () => {
          throw new Error("sign failed");
        },
      ),
    );

    const url = await resolveProductImageUrl({ imageKey: "products/a/b.webp", updatedAt });

    expect(url).toBeNull();
  });

  it("imageKey + getPublicUrl() falla -> null", async () => {
    getStorageProviderMock.mockReturnValue(
      makeProvider(() => {
        throw new Error("Invalid storage key");
      }),
    );

    const url = await resolveProductImageUrl({ imageKey: "../escape.webp", updatedAt });

    expect(url).toBeNull();
  });

  it("https://... -> URL + ?v=", async () => {
    const url = await resolveProductImageUrl({ image: "https://example.com/arroz.png", updatedAt });

    expect(getStorageProviderMock).not.toHaveBeenCalled();
    expect(url).toBe(`https://example.com/arroz.png${bust}`);
  });

  it("https://...?foo=1 -> URL + &v=", async () => {
    const url = await resolveProductImageUrl({
      image: "https://example.com/arroz.png?foo=1",
      updatedAt,
    });

    expect(url).toBe(
      `https://example.com/arroz.png?foo=1&v=${encodeURIComponent(updatedAt.toISOString())}`,
    );
  });

  it("/uploads/... -> URL + ?v=", async () => {
    const url = await resolveProductImageUrl({ image: "/uploads/products/example.png", updatedAt });

    expect(url).toBe(`/uploads/products/example.png${bust}`);
  });

  it("null/undefined -> null", async () => {
    expect(
      await resolveProductImageUrl({ image: undefined, imageKey: undefined, updatedAt }),
    ).toBeNull();
    expect(
      await resolveProductImageUrl({ image: undefined, imageKey: undefined, updatedAt: undefined }),
    ).toBeNull();
    expect(await resolveProductImageUrl({} as never)).toBeNull();
  });

  it("products/... sin imageKey -> null (no reintroduce bug legacy)", async () => {
    const url = await resolveProductImageUrl({
      image: "products/tablets/tablet-tcl.png",
      updatedAt,
    });

    expect(getStorageProviderMock).not.toHaveBeenCalled();
    expect(url).toBeNull();
  });
});
