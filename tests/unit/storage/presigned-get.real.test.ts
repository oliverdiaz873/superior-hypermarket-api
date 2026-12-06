import {
  R2StorageProvider,
  PRESIGN_GET_TTL_SECONDS,
} from "../../../src/shared/storage/r2.provider";

/**
 * Prueba de determinismo REAL de la firma SigV4 (sin mocks): getSignedUrl es
 * cómputo local (HMAC), no requiere red ni credenciales válidas.
 */
describe("R2StorageProvider.getPresignedGetUrl - firma real", () => {
  const provider = new R2StorageProvider({
    bucket: "superior-hypermarket-storage",
    endpoint: "https://t3.storage.dev",
    region: "auto",
    accessKeyId: "tid_test",
    secretAccessKey: "tsec_test",
  });

  const key = "products/abc/original.webp";

  it("mismo objeto + misma ventana => URL idéntica", async () => {
    const a = await provider.getPresignedGetUrl(key, new Date("2026-06-15T13:00:00.000Z"));
    const b = await provider.getPresignedGetUrl(key, new Date("2026-06-15T17:59:59.999Z"));

    expect(a).toBe(b);
  });

  it("ventana distinta => URL distinta", async () => {
    const a = await provider.getPresignedGetUrl(key, new Date("2026-06-15T11:59:59.999Z"));
    const b = await provider.getPresignedGetUrl(key, new Date("2026-06-15T12:00:00.000Z"));

    expect(a).not.toBe(b);
  });

  it("la URL apunta al endpoint configurado y contiene los parámetros SigV4", async () => {
    const url = await provider.getPresignedGetUrl(key, new Date("2026-06-15T13:00:00.000Z"));

    // forcePathStyle: <endpoint>/<bucket>/<key> — requerido por Tigris para CORS
    expect(url).toContain(
      "https://t3.storage.dev/superior-hypermarket-storage/products/abc/original.webp",
    );
    expect(url).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
    expect(url).toContain(`X-Amz-Expires=${PRESIGN_GET_TTL_SECONDS}`);
    // signingDate anclado a las 12:00 UTC (inicio de la ventana de la fecha de prueba)
    expect(url).toContain("X-Amz-Date=20260615T120000Z");
  });

  it("X-Amz-Date siempre cae en un inicio de ventana de 6h", async () => {
    for (const iso of ["2026-01-01T00:00:01Z", "2026-03-10T23:59:59Z", "2026-07-04T05:00:00Z"]) {
      const url = await provider.getPresignedGetUrl(key, new Date(iso));
      const date = url.match(/X-Amz-Date=(\d{8}T\d{6})Z/)?.[1];
      expect(date).toBeDefined();
      const hour = Number(date!.slice(9, 11));
      const minute = Number(date!.slice(11, 13));
      const second = Number(date!.slice(13, 15));
      expect(hour % 6).toBe(0);
      expect(minute).toBe(0);
      expect(second).toBe(0);
    }
  });
});
