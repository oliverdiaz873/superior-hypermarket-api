import { R2StorageProvider } from "../../../src/shared/storage/r2.provider";
import { InvalidDataError } from "../../../src/shared/errors/invalid-data.error";

const mockGetSignedUrl = jest.fn();
const mockSend = jest.fn();

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: (...args: unknown[]) => mockGetSignedUrl(...args),
}));

jest.mock("@aws-sdk/client-s3", () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send: (...args: unknown[]) => mockSend(...args) })),
  PutObjectCommand: jest.fn().mockImplementation((input: unknown) => input),
  GetObjectCommand: jest.fn().mockImplementation((input: unknown) => input),
  HeadObjectCommand: jest.fn().mockImplementation((input: unknown) => input),
  DeleteObjectCommand: jest.fn().mockImplementation((input: unknown) => input),
  ListObjectsV2Command: jest.fn().mockImplementation((input: unknown) => input),
  DeleteObjectsCommand: jest.fn().mockImplementation((input: unknown) => input),
}));

describe("R2StorageProvider", () => {
  const provider = new R2StorageProvider({
    bucket: "images",
    publicUrl: "https://cdn.example.com/",
    accountId: "acct-123",
    accessKeyId: "key",
    secretAccessKey: "secret",
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("genera una presigned upload URL con la key definitiva", async () => {
    mockGetSignedUrl.mockResolvedValue("https://signed.example.com/upload");

    const res = await provider.getPresignedUploadUrl({
      key: "products/abc/original.webp",
      contentType: "image/webp",
      expiresInSeconds: 600,
    });

    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
    expect(res.uploadUrl).toBe("https://signed.example.com/upload");
    expect(res.publicUrl).toBe("https://cdn.example.com/products/abc/original.webp");
    expect(res.expiresInSeconds).toBe(600);
  });

  it("getPublicUrl normaliza la base pública", () => {
    expect(provider.getPublicUrl("products/abc/original.webp")).toBe(
      "https://cdn.example.com/products/abc/original.webp"
    );
  });

  it("objectExists devuelve true si HEAD responde", async () => {
    mockSend.mockResolvedValue({});

    expect(await provider.objectExists("products/abc/original.webp")).toBe(true);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("objectExists devuelve false si HEAD falla", async () => {
    mockSend.mockRejectedValue(new Error("not found"));

    expect(await provider.objectExists("products/abc/original.webp")).toBe(false);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("deleteObject envía DeleteObjectCommand", async () => {
    mockSend.mockResolvedValue({});

    await provider.deleteObject("products/abc/original.webp");
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("getPublicUrl rechaza keys inseguras", () => {
    expect(() => provider.getPublicUrl("../escape.png")).toThrow(InvalidDataError);
  });

  it("objectExists devuelve false sin llamar a S3 para keys inseguras", async () => {
    expect(await provider.objectExists("../escape.png")).toBe(false);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("deleteObject rechaza keys inseguras", async () => {
    await expect(provider.deleteObject("../escape.png")).rejects.toBeInstanceOf(InvalidDataError);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("listObjects pagina hasta el final", async () => {
    mockSend
      .mockResolvedValueOnce({
        Contents: [{ Key: "products/abc/a.webp", LastModified: new Date() }],
        IsTruncated: true,
        NextContinuationToken: "next-token",
      })
      .mockResolvedValueOnce({ Contents: [{ Key: "products/abc/b.webp", LastModified: new Date() }], IsTruncated: false });

    const objects = await provider.listObjects("products/abc/");

    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(objects.map((o) => o.key)).toEqual(["products/abc/a.webp", "products/abc/b.webp"]);
  });

  it("listObjects rechaza prefijos inseguros", async () => {
    await expect(provider.listObjects("../products")).rejects.toBeInstanceOf(InvalidDataError);
    expect(mockSend).not.toHaveBeenCalled();
  });

it("deletePrefix rechaza prefijos inseguros", async () => {
    await expect(provider.deletePrefix("../products")).rejects.toBeInstanceOf(InvalidDataError);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("deletePrefix borra en lotes de 1000", async () => {
    const contents = Array.from({ length: 1001 }, (_, i) => ({
      Key: `products/abc/img-${i}.webp`,
      LastModified: new Date(),
    }));
    mockSend.mockResolvedValueOnce({ Contents: contents, IsTruncated: false }).mockResolvedValueOnce({}).mockResolvedValueOnce({});

    await provider.deletePrefix("products/abc");

    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  describe("getPresignedGetUrl", () => {
    const WINDOW = 6 * 60 * 60;
    const TTL = 7 * 24 * 60 * 60;

    it("firma con signingDate anclado al inicio de la ventana y expiresIn = TTL SigV4 (7d)", async () => {
      mockGetSignedUrl.mockResolvedValue("https://signed.example.com/get");
      const now = new Date("2026-06-15T13:37:00.000Z"); // dentro de la ventana 12:00-18:00 UTC

      const url = await provider.getPresignedGetUrl("products/abc/original.webp", now);

      expect(url).toBe("https://signed.example.com/get");
      expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
      const options = mockGetSignedUrl.mock.calls[0][2] as { expiresIn: number; signingDate: Date };
      expect(options.expiresIn).toBe(TTL);
      expect(WINDOW + TTL).toBeGreaterThan(7 * 24 * 60 * 60); // el SDK rechaza >7d: por eso expiresIn=TTL
      expect(options.signingDate.toISOString()).toBe("2026-06-15T12:00:00.000Z");
    });

    it("dos instantes de la misma ventana producen idénticos argumentos de firma", async () => {
      mockGetSignedUrl.mockResolvedValue("https://signed.example.com/get");

      await provider.getPresignedGetUrl("products/abc/a.webp", new Date("2026-06-15T12:00:01.000Z"));
      await provider.getPresignedGetUrl("products/abc/a.webp", new Date("2026-06-15T17:59:59.000Z"));

      const [first, second] = mockGetSignedUrl.mock.calls.map((c) => c[2]);
      expect(first).toEqual(second);
    });

    it("una ventana nueva produce signingDate distinto", async () => {
      mockGetSignedUrl.mockResolvedValue("https://signed.example.com/get");

      await provider.getPresignedGetUrl("products/abc/a.webp", new Date("2026-06-15T11:59:59.000Z"));
      await provider.getPresignedGetUrl("products/abc/a.webp", new Date("2026-06-15T12:00:00.000Z"));

      const [first, second] = mockGetSignedUrl.mock.calls.map((c) => (c[2] as { signingDate: Date }).signingDate);
      expect(first.toISOString()).toBe("2026-06-15T06:00:00.000Z");
      expect(second.toISOString()).toBe("2026-06-15T12:00:00.000Z");
    });

    it("rechaza keys inseguras sin firmar", async () => {
      await expect(provider.getPresignedGetUrl("../escape.png")).rejects.toBeInstanceOf(InvalidDataError);
      expect(mockGetSignedUrl).not.toHaveBeenCalled();
    });
  });
});
