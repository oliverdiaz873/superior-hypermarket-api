import * as bannerService from "../../../src/modules/banners/services/banner.service";
import { NotFoundError } from "../../../src/shared/errors/not-found.error";
import { InvalidDataError } from "../../../src/shared/errors/invalid-data.error";
import type { BannerData } from "../../../src/types";

const BANNER_ID = "64b0000000000000000000b1";
const OTHER_BANNER_ID = "64b0000000000000000000b2";
const DESKTOP_KEY = "banners/pending/11111111-1111-4111-8111-111111111111.webp";
const MOBILE_KEY = "banners/pending/22222222-2222-4222-8222-222222222222.webp";
const THIRD_KEY = "banners/pending/33333333-3333-4333-8333-333333333333.webp";
const PRODUCT_KEY = "products/abc/33333333-3333-4333-8333-333333333333.webp";

const makeBanner = (overrides: Partial<BannerData> = {}): BannerData => ({
  id: BANNER_ID,
  name: "Banner principal",
  imageDesktopKey: DESKTOP_KEY,
  altText: "Ofertas de la semana",
  position: 0,
  isActive: true,
  ...overrides,
});

jest.mock("../../../src/modules/banners/repositories/banner.repository", () => ({
  findAll: jest.fn(),
  findPublished: jest.fn(),
  findById: jest.fn(),
  findIds: jest.fn(),
  maxPosition: jest.fn(),
  countKeyReferences: jest.fn(),
  create: jest.fn(),
  updateById: jest.fn(),
  softDeleteById: jest.fn(),
  setPositions: jest.fn(),
}));

jest.mock("../../../src/shared/storage/storage.factory", () => ({
  getStorageProvider: jest.fn(),
}));

import * as bannerRepository from "../../../src/modules/banners/repositories/banner.repository";
import { getStorageProvider } from "../../../src/shared/storage/storage.factory";

const mockRepo = bannerRepository as jest.Mocked<typeof bannerRepository>;

const provider = {
  inspectImage: jest.fn(),
  deleteObject: jest.fn(),
  getPresignedGetUrl: jest.fn(),
  getPublicUrl: jest.fn(),
};

const validInspection = { exists: true, validContentType: true };

beforeEach(() => {
  jest.clearAllMocks();
  (getStorageProvider as jest.Mock).mockReturnValue(provider);
  provider.inspectImage.mockResolvedValue(validInspection);
  provider.deleteObject.mockResolvedValue(undefined);
  provider.getPresignedGetUrl.mockImplementation(
    async (key: string) => `https://signed.example/${key}`,
  );
  provider.getPublicUrl.mockImplementation((key: string) => `/uploads/${key}`);
  mockRepo.countKeyReferences.mockResolvedValue(0);
});

describe("banner.service getPublished", () => {
  it("devuelve banners ordenados con URLs resueltas y altText en español", async () => {
    mockRepo.findPublished.mockResolvedValue([makeBanner()]);

    const result = await bannerService.getPublished("es");

    expect(mockRepo.findPublished).toHaveBeenCalledWith(expect.any(Date));
    expect(result).toEqual([
      {
        id: BANNER_ID,
        altText: "Ofertas de la semana",
        linkUrl: undefined,
        imageDesktopUrl: `https://signed.example/${DESKTOP_KEY}`,
        imageMobileUrl: null,
      },
    ]);
    expect(result[0]).not.toHaveProperty("name");
    expect(result[0]).not.toHaveProperty("imageDesktopKey");
  });

  it("usa translations.en.altText con fallback al español", async () => {
    mockRepo.findPublished.mockResolvedValue([
      makeBanner({
        translations: { en: { altText: "Weekly deals" } },
      }),
      makeBanner({ id: OTHER_BANNER_ID, translations: { en: {} } }),
    ]);

    const result = await bannerService.getPublished("en");

    expect(result[0].altText).toBe("Weekly deals");
    expect(result[1].altText).toBe("Ofertas de la semana");
  });

  it("cae a español cuando lang es desconocido", async () => {
    mockRepo.findPublished.mockResolvedValue([makeBanner()]);
    const result = await bannerService.getPublished("fr");
    expect(result[0].altText).toBe("Ofertas de la semana");
  });

  it("devuelve array vacío cuando no hay banners publicados", async () => {
    mockRepo.findPublished.mockResolvedValue([]);
    expect(await bannerService.getPublished()).toEqual([]);
  });
});

describe("banner.service create", () => {
  it("crea un banner válido con posición siguiente a la máxima", async () => {
    mockRepo.maxPosition.mockResolvedValue(4);
    mockRepo.create.mockImplementation(async (data) => makeBanner(data as Partial<BannerData>));

    const result = await bannerService.create(
      {
        name: "Banner principal",
        imageDesktopKey: DESKTOP_KEY,
        altText: "Ofertas de la semana",
        linkUrl: "/ofertas",
      },
      "admin-id",
    );

    expect(provider.inspectImage).toHaveBeenCalledWith(DESKTOP_KEY);
    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ position: 5, isActive: true }),
    );
    expect(result.name).toBe("Banner principal");
  });

  it("rechaza imageDesktopKey de otro módulo", async () => {
    await expect(
      bannerService.create({ name: "X", imageDesktopKey: PRODUCT_KEY, altText: "Y" }, "admin-id"),
    ).rejects.toBeInstanceOf(InvalidDataError);
    expect(provider.inspectImage).not.toHaveBeenCalled();
    expect(mockRepo.create).not.toHaveBeenCalled();
  });

  it("rechaza key con path traversal", async () => {
    await expect(
      bannerService.create(
        { name: "X", imageDesktopKey: "banners/../products/x/y.webp", altText: "Y" },
        "admin-id",
      ),
    ).rejects.toBeInstanceOf(InvalidDataError);
  });

  it("rechaza imagen inexistente en storage", async () => {
    provider.inspectImage.mockResolvedValue({ exists: false, validContentType: false });
    await expect(
      bannerService.create({ name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y" }, "admin-id"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rechaza contenido que no es imagen real", async () => {
    provider.inspectImage.mockResolvedValue({ exists: true, validContentType: false });
    await expect(
      bannerService.create({ name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y" }, "admin-id"),
    ).rejects.toBeInstanceOf(InvalidDataError);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "//evil.example.com/x",
    "ftp://example.com/x",
    "no-es-url",
  ])("rechaza linkUrl inseguro: %s", async (linkUrl) => {
    await expect(
      bannerService.create(
        { name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y", linkUrl },
        "admin-id",
      ),
    ).rejects.toBeInstanceOf(InvalidDataError);
  });

  it.each(["/ofertas", "https://example.com/promo", "http://example.com/x?y=1"])(
    "acepta linkUrl válido: %s",
    async (linkUrl) => {
      mockRepo.maxPosition.mockResolvedValue(-1);
      mockRepo.create.mockImplementation(async (data) => makeBanner(data as Partial<BannerData>));
      await bannerService.create(
        { name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y", linkUrl },
        "admin-id",
      );
      expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({ linkUrl }));
    },
  );

  it("rechaza startDate posterior a endDate", async () => {
    await expect(
      bannerService.create(
        {
          name: "X",
          imageDesktopKey: DESKTOP_KEY,
          altText: "Y",
          startDate: "2026-06-01",
          endDate: "2026-01-01",
        },
        "admin-id",
      ),
    ).rejects.toBeInstanceOf(InvalidDataError);
  });

  it("rechaza position negativa o no entera", async () => {
    await expect(
      bannerService.create(
        { name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y", position: -1 },
        "admin-id",
      ),
    ).rejects.toBeInstanceOf(InvalidDataError);
    await expect(
      bannerService.create(
        { name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y", position: 1.5 },
        "admin-id",
      ),
    ).rejects.toBeInstanceOf(InvalidDataError);
  });

  describe("isActive en create", () => {
    const base = { name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y" };

    beforeEach(() => {
      mockRepo.maxPosition.mockResolvedValue(-1);
      mockRepo.create.mockImplementation(async (data) => makeBanner(data as Partial<BannerData>));
    });

    it("acepta true y false explícitos", async () => {
      await bannerService.create({ ...base, isActive: true }, "a");
      expect(mockRepo.create).toHaveBeenLastCalledWith(expect.objectContaining({ isActive: true }));
      await bannerService.create({ ...base, isActive: false }, "a");
      expect(mockRepo.create).toHaveBeenLastCalledWith(
        expect.objectContaining({ isActive: false }),
      );
    });

    it("omite isActive → true por defecto", async () => {
      await bannerService.create(base, "a");
      expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({ isActive: true }));
    });

    it.each([0, 1, "true", "false", null, [], {}])(
      "rechaza isActive no booleano: %p",
      async (isActive) => {
        await expect(
          bannerService.create({ ...base, isActive: isActive as never }, "a"),
        ).rejects.toBeInstanceOf(InvalidDataError);
        expect(mockRepo.create).not.toHaveBeenCalled();
      },
    );
  });
});

describe("banner.service update", () => {
  it("actualiza campos parciales y borra la imagen reemplazada si nadie la usa", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner());
    mockRepo.updateById.mockResolvedValue(makeBanner({ altText: "Nuevo" }));

    const result = await bannerService.update(BANNER_ID, { altText: "Nuevo" }, "admin-id");

    expect(mockRepo.updateById).toHaveBeenCalledWith(
      BANNER_ID,
      expect.objectContaining({ altText: "Nuevo" }),
      [],
    );
    expect(result.altText).toBe("Nuevo");
    expect(provider.deleteObject).not.toHaveBeenCalled();
  });

  it("al reemplazar imageDesktopKey valida la nueva y borra la anterior tras persistir", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner());
    mockRepo.updateById.mockResolvedValue(makeBanner({ imageDesktopKey: MOBILE_KEY }));

    await bannerService.update(BANNER_ID, { imageDesktopKey: MOBILE_KEY }, "admin-id");

    expect(provider.inspectImage).toHaveBeenCalledWith(MOBILE_KEY);
    expect(mockRepo.countKeyReferences).toHaveBeenCalledWith(DESKTOP_KEY, BANNER_ID);
    expect(provider.deleteObject).toHaveBeenCalledWith(DESKTOP_KEY);
  });

  it("no borra la imagen anterior si otro banner la referencia", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner());
    mockRepo.updateById.mockResolvedValue(makeBanner({ imageDesktopKey: MOBILE_KEY }));
    mockRepo.countKeyReferences.mockResolvedValue(1);

    await bannerService.update(BANNER_ID, { imageDesktopKey: MOBILE_KEY }, "admin-id");

    expect(provider.deleteObject).not.toHaveBeenCalled();
  });

  it("conserva la imagen anterior si falla la persistencia en Mongo", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner());
    mockRepo.updateById.mockRejectedValue(new Error("mongo down"));

    await expect(
      bannerService.update(BANNER_ID, { imageDesktopKey: MOBILE_KEY }, "admin-id"),
    ).rejects.toThrow("mongo down");
    expect(provider.deleteObject).not.toHaveBeenCalled();
  });

  it("permite limpiar imageMobileKey y linkUrl con null", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner({ imageMobileKey: MOBILE_KEY, linkUrl: "/x" }));
    mockRepo.updateById.mockResolvedValue(makeBanner());

    await bannerService.update(BANNER_ID, { imageMobileKey: null, linkUrl: null }, "admin-id");

    expect(mockRepo.updateById).toHaveBeenCalledWith(
      BANNER_ID,
      expect.anything(),
      expect.arrayContaining(["imageMobileKey", "linkUrl"]),
    );
    expect(provider.deleteObject).toHaveBeenCalledWith(MOBILE_KEY);
  });

  it("404 con id malformado o inexistente", async () => {
    await expect(bannerService.update("not-an-id", {}, "a")).rejects.toBeInstanceOf(NotFoundError);
    mockRepo.findById.mockResolvedValue(null);
    await expect(bannerService.update(BANNER_ID, {}, "a")).rejects.toBeInstanceOf(NotFoundError);
  });

  describe("H1: key compartida entre imageDesktopKey e imageMobileKey del mismo banner", () => {
    const shared = () => makeBanner({ imageDesktopKey: DESKTOP_KEY, imageMobileKey: DESKTOP_KEY });

    it("reemplazar imageDesktopKey no borra la key que imageMobileKey sigue usando", async () => {
      mockRepo.findById.mockResolvedValue(shared());
      mockRepo.updateById.mockResolvedValue(
        makeBanner({ imageDesktopKey: MOBILE_KEY, imageMobileKey: DESKTOP_KEY }),
      );

      await bannerService.update(BANNER_ID, { imageDesktopKey: MOBILE_KEY }, "admin-id");

      expect(provider.deleteObject).not.toHaveBeenCalledWith(DESKTOP_KEY);
      expect(mockRepo.countKeyReferences).not.toHaveBeenCalledWith(DESKTOP_KEY, BANNER_ID);
    });

    it("eliminar imageMobileKey (null) no borra la key que imageDesktopKey sigue usando", async () => {
      mockRepo.findById.mockResolvedValue(shared());
      mockRepo.updateById.mockResolvedValue(makeBanner({ imageDesktopKey: DESKTOP_KEY }));

      await bannerService.update(BANNER_ID, { imageMobileKey: null }, "admin-id");

      expect(provider.deleteObject).not.toHaveBeenCalledWith(DESKTOP_KEY);
    });

    it("borra la key cuando ningún campo del banner actualizado la conserva", async () => {
      mockRepo.findById.mockResolvedValue(shared());
      mockRepo.updateById.mockResolvedValue(
        makeBanner({ imageDesktopKey: THIRD_KEY, imageMobileKey: undefined }),
      );

      await bannerService.update(
        BANNER_ID,
        { imageDesktopKey: THIRD_KEY, imageMobileKey: null },
        "admin-id",
      );

      expect(provider.deleteObject).toHaveBeenCalledTimes(1);
      expect(provider.deleteObject).toHaveBeenCalledWith(DESKTOP_KEY);
    });

    it("mantiene la protección entre banners distintos aunque el propio banner la retenga", async () => {
      mockRepo.findById.mockResolvedValue(makeBanner());
      mockRepo.updateById.mockResolvedValue(makeBanner({ imageDesktopKey: MOBILE_KEY }));
      mockRepo.countKeyReferences.mockResolvedValue(1);

      await bannerService.update(BANNER_ID, { imageDesktopKey: MOBILE_KEY }, "admin-id");

      expect(provider.deleteObject).not.toHaveBeenCalled();
    });
  });

  describe("fechas en PATCH (estado final, no documento anterior)", () => {
    const dated = () =>
      makeBanner({
        startDate: new Date("2026-06-01T00:00:00.000Z"),
        endDate: new Date("2026-12-31T00:00:00.000Z"),
      });

    beforeEach(() => {
      mockRepo.updateById.mockImplementation(async (_id, updates) =>
        makeBanner({ ...(updates as Partial<BannerData>) }),
      );
    });

    it("startDate: null limpia el inicio y permite un endDate anterior al startDate antiguo", async () => {
      mockRepo.findById.mockResolvedValue(dated());

      // Estado final: sin startDate, endDate 2026-01-01 → rango válido.
      // Con el bug, nextStart usaba el startDate antiguo (2026-06-01) y rechazaba.
      await bannerService.update(BANNER_ID, { startDate: null, endDate: "2026-01-01" }, "admin-id");

      expect(mockRepo.updateById).toHaveBeenCalledWith(
        BANNER_ID,
        expect.objectContaining({ endDate: new Date("2026-01-01T00:00:00.000Z") }),
        expect.arrayContaining(["startDate"]),
      );
    });

    it("endDate: null elimina el límite y acepta cualquier startDate", async () => {
      mockRepo.findById.mockResolvedValue(dated());

      await bannerService.update(BANNER_ID, { endDate: null }, "admin-id");

      expect(mockRepo.updateById).toHaveBeenCalledWith(
        BANNER_ID,
        expect.objectContaining({ endDate: null }),
        [],
      );
    });

    it("actualizar una fecha conserva la otra en la validación de rango", async () => {
      mockRepo.findById.mockResolvedValue(dated());

      // endDate nuevo 2027-06-01 con startDate conservado 2026-06-01 → válido
      await bannerService.update(BANNER_ID, { endDate: "2027-06-01" }, "admin-id");
      expect(mockRepo.updateById).toHaveBeenCalled();

      jest.clearAllMocks();
      mockRepo.findById.mockResolvedValue(dated());
      mockRepo.updateById.mockImplementation(async (_id, updates) =>
        makeBanner({ ...(updates as Partial<BannerData>) }),
      );

      // endDate nuevo 2026-01-01 < startDate conservado 2026-06-01 → inválido
      await expect(
        bannerService.update(BANNER_ID, { endDate: "2026-01-01" }, "admin-id"),
      ).rejects.toBeInstanceOf(InvalidDataError);
      expect(mockRepo.updateById).not.toHaveBeenCalled();
    });

    it("campo de fecha omitido conserva el valor anterior del documento", async () => {
      mockRepo.findById.mockResolvedValue(dated());

      await bannerService.update(BANNER_ID, { name: "Renombrado" }, "admin-id");

      const [, updates] = mockRepo.updateById.mock.calls[0];
      expect(updates).not.toHaveProperty("startDate");
      expect(updates).not.toHaveProperty("endDate");
    });
  });
});

describe("banner.service reorder", () => {
  it("reordena cuando el conjunto de ids coincide exactamente", async () => {
    mockRepo.findIds.mockResolvedValue([BANNER_ID, OTHER_BANNER_ID]);

    const result = await bannerService.reorder([OTHER_BANNER_ID, BANNER_ID], "admin-id");

    expect(mockRepo.setPositions).toHaveBeenCalledWith([OTHER_BANNER_ID, BANNER_ID]);
    expect(result).toEqual({ updated: 2 });
  });

  it("rechaza ids duplicados", async () => {
    await expect(bannerService.reorder([BANNER_ID, BANNER_ID], "a")).rejects.toBeInstanceOf(
      InvalidDataError,
    );
  });

  it("rechaza ids inexistentes o conjunto incompleto", async () => {
    mockRepo.findIds.mockResolvedValue([BANNER_ID, OTHER_BANNER_ID]);
    await expect(bannerService.reorder([BANNER_ID], "a")).rejects.toBeInstanceOf(InvalidDataError);
    await expect(
      bannerService.reorder([BANNER_ID, "64b0000000000000000000ff"], "a"),
    ).rejects.toBeInstanceOf(InvalidDataError);
  });

  it("rechaza entrada no-array o vacía", async () => {
    await expect(bannerService.reorder(undefined, "a")).rejects.toBeInstanceOf(InvalidDataError);
    await expect(bannerService.reorder([], "a")).rejects.toBeInstanceOf(InvalidDataError);
  });
});

describe("banner.service remove", () => {
  it("hace soft-delete y borra las imágenes si no hay referencias", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner({ imageMobileKey: MOBILE_KEY }));
    mockRepo.softDeleteById.mockResolvedValue(true);

    const result = await bannerService.remove(BANNER_ID, "admin-id");

    expect(mockRepo.softDeleteById).toHaveBeenCalledWith(BANNER_ID);
    expect(provider.deleteObject).toHaveBeenCalledWith(DESKTOP_KEY);
    expect(provider.deleteObject).toHaveBeenCalledWith(MOBILE_KEY);
    expect(result.message).toContain("deleted");
  });

  it("no borra objetos referenciados por otros banners", async () => {
    mockRepo.findById.mockResolvedValue(makeBanner());
    mockRepo.softDeleteById.mockResolvedValue(true);
    mockRepo.countKeyReferences.mockResolvedValue(2);

    await bannerService.remove(BANNER_ID, "admin-id");

    expect(provider.deleteObject).not.toHaveBeenCalled();
  });

  it("404 si el banner no existe", async () => {
    mockRepo.findById.mockResolvedValue(null);
    await expect(bannerService.remove(BANNER_ID, "a")).rejects.toBeInstanceOf(NotFoundError);
    expect(mockRepo.softDeleteById).not.toHaveBeenCalled();
  });
});
