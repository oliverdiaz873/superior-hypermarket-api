import request from "supertest";
import fs from "fs";
import app from "../../../src/app";
import config from "../../../src/config";
import {
  getStorageProvider,
  resetStorageProvider,
} from "../../../src/shared/storage/storage.factory";
import { LocalStorageProvider } from "../../../src/shared/storage/local.provider";
import { createAuthHeaders, createAuthToken } from "../helpers/auth.helper";
import { createTestAdmin } from "../helpers/user.helper";
import { createTestBanner, writeBannerImage } from "../helpers/banner.helper";
import type { User } from "../../../src/types";

const DESKTOP_KEY = "banners/pending/test-desktop.webp";
const MOBILE_KEY = "banners/pending/test-mobile.webp";

describe("E2E: /api/banners público y /api/admin/banners", () => {
  const storageDir = config.storageLocalDir;
  let admin: User;
  let adminHeaders: { Authorization: string };

  beforeAll(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
    fs.mkdirSync(storageDir, { recursive: true });
    writeBannerImage(storageDir, DESKTOP_KEY);
    writeBannerImage(storageDir, MOBILE_KEY);
  });

  beforeEach(async () => {
    admin = await createTestAdmin();
    adminHeaders = createAuthHeaders(createAuthToken(admin));
    resetStorageProvider();
    expect(getStorageProvider()).toBeInstanceOf(LocalStorageProvider);
    // Algunos tests borran estos objetos al eliminar banners; se regeneran.
    writeBannerImage(storageDir, DESKTOP_KEY);
    writeBannerImage(storageDir, MOBILE_KEY);
  });

  afterAll(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
    resetStorageProvider();
  });

  describe("GET /api/banners (público)", () => {
    it("devuelve data vacío cuando no hay banners", async () => {
      const res = await request(app).get("/api/banners");
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, data: [] });
    });

    it("solo devuelve banners activos y dentro de la ventana de publicación", async () => {
      const now = Date.now();
      await createTestBanner({ name: "vigente", position: 0 });
      await createTestBanner({ name: "inactivo", isActive: false, position: 1 });
      await createTestBanner({
        name: "futuro",
        startDate: new Date(now + 86_400_000),
        position: 2,
      });
      await createTestBanner({
        name: "expirado",
        endDate: new Date(now - 86_400_000),
        position: 3,
      });
      await createTestBanner({
        name: "sin-fechas",
        startDate: undefined,
        endDate: undefined,
        position: 4,
      });

      const res = await request(app).get("/api/banners");

      expect(res.status).toBe(200);
      const names_interno = res.body.data.map((b: { id: string }) => b.id);
      expect(names_interno).toHaveLength(2);
    });

    it("ordena por position y no expone metadatos internos", async () => {
      const second = await createTestBanner({ name: "segundo", position: 2, linkUrl: "/ofertas" });
      const first = await createTestBanner({
        name: "primero",
        position: 1,
        imageMobileKey: MOBILE_KEY,
        translations: { en: { altText: "First banner" } },
      });

      const res = await request(app).get("/api/banners");

      expect(res.body.data.map((b: { id: string }) => b.id)).toEqual([first.id, second.id]);
      const banner = res.body.data[0];
      expect(Object.keys(banner).sort()).toEqual(
        ["altText", "id", "imageDesktopUrl", "imageMobileUrl"].sort(),
      );
      expect(Object.keys(res.body.data[1]).sort()).toEqual(
        ["altText", "id", "imageDesktopUrl", "imageMobileUrl", "linkUrl"].sort(),
      );
      expect(res.body.data[1].linkUrl).toBe("/ofertas");
      expect(banner.imageDesktopUrl).toContain("/uploads/banners/pending/test-desktop.webp");
      expect(banner.imageMobileUrl).toContain("/uploads/banners/pending/test-mobile.webp");
      expect(res.body.data[1].imageMobileUrl).toBeNull();
      expect(banner).not.toHaveProperty("name");
      expect(banner).not.toHaveProperty("position");
    });

    it("?lang=en usa translations.en.altText con fallback", async () => {
      await createTestBanner({
        altText: "Ofertas",
        translations: { en: { altText: "Deals" } },
      });
      await createTestBanner({ altText: "Sin traducción", position: 1 });

      const en = await request(app).get("/api/banners?lang=en");
      expect(en.body.data[0].altText).toBe("Deals");
      expect(en.body.data[1].altText).toBe("Sin traducción");

      const es = await request(app).get("/api/banners?lang=es");
      expect(es.body.data[0].altText).toBe("Ofertas");
    });
  });

  describe("endpoints admin", () => {
    it("exige autenticación", async () => {
      await request(app).get("/api/admin/banners").expect(401);
      await request(app).post("/api/admin/banners").send({}).expect(401);
      await request(app)
        .delete(`/api/admin/banners/${"0".repeat(24)}`)
        .expect(401);
    });

    it("crea un banner vía flujo presign + upload local + POST", async () => {
      const presign = await request(app)
        .post("/api/admin/uploads/presigned")
        .set(adminHeaders)
        .send({ purpose: "banner", fileName: "desktop.webp", contentType: "image/webp" });
      expect(presign.status).toBe(200);
      const { key, uploadUrl } = presign.body.data as { key: string; uploadUrl: string };
      expect(key).toMatch(/^banners\/pending\/.+\.webp$/);

      const url = new URL(uploadUrl);
      const put = await request(app)
        .put(`/api/uploads/local${url.search}`)
        .set("Content-Type", url.searchParams.get("contentType") as string)
        .send(
          Buffer.concat([
            Buffer.from("RIFF"),
            Buffer.from([0, 0, 0, 0]),
            Buffer.from("WEBP"),
            Buffer.alloc(8),
          ]),
        );
      expect(put.status).toBe(200);

      const res = await request(app)
        .post("/api/admin/banners")
        .set(adminHeaders)
        .send({ name: "Principal", imageDesktopKey: key, altText: "Alt", position: 0 });

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ name: "Principal", imageDesktopKey: key });
      expect(res.body.data.imageDesktopUrl).toContain("/uploads/");
    });

    it("rechaza crear con key de otro módulo o inexistente", async () => {
      const foreign = await request(app)
        .post("/api/admin/banners")
        .set(adminHeaders)
        .send({ name: "X", imageDesktopKey: "products/abc/x.webp", altText: "Y" });
      expect(foreign.status).toBe(400);

      const missing = await request(app)
        .post("/api/admin/banners")
        .set(adminHeaders)
        .send({ name: "X", imageDesktopKey: "banners/pending/no-existe.webp", altText: "Y" });
      expect(missing.status).toBe(404);
    });

    it("lista, detalla, actualiza y elimina con auditoría", async () => {
      const created = await request(app)
        .post("/api/admin/banners")
        .set(adminHeaders)
        .send({ name: "CRUD", imageDesktopKey: DESKTOP_KEY, altText: "Alt", position: 0 });
      const id = created.body.data.id as string;

      const list = await request(app).get("/api/admin/banners").set(adminHeaders);
      expect(list.status).toBe(200);
      expect(list.body.data).toHaveLength(1);

      const detail = await request(app).get(`/api/admin/banners/${id}`).set(adminHeaders);
      expect(detail.status).toBe(200);
      expect(detail.body.data.id).toBe(id);

      const patched = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ altText: "Nuevo alt", isActive: false });
      expect(patched.status).toBe(200);
      expect(patched.body.data).toMatchObject({ altText: "Nuevo alt", isActive: false });

      // Inactivo ya no aparece en el endpoint público
      const pub = await request(app).get("/api/banners");
      expect(pub.body.data).toHaveLength(0);

      const del = await request(app).delete(`/api/admin/banners/${id}`).set(adminHeaders);
      expect(del.status).toBe(204);

      const after = await request(app).get("/api/admin/banners").set(adminHeaders);
      expect(after.body.data).toHaveLength(0);
    });

    it("PUT /order reordena y valida el conjunto completo", async () => {
      const a = await createTestBanner({ name: "a", position: 0 });
      const b = await createTestBanner({ name: "b", position: 1 });

      const bad = await request(app)
        .put("/api/admin/banners/order")
        .set(adminHeaders)
        .send({ ids: [a.id] });
      expect(bad.status).toBe(400);

      const dup = await request(app)
        .put("/api/admin/banners/order")
        .set(adminHeaders)
        .send({ ids: [a.id, a.id] });
      expect(dup.status).toBe(400);

      const ok = await request(app)
        .put("/api/admin/banners/order")
        .set(adminHeaders)
        .send({ ids: [b.id, a.id] });
      expect(ok.status).toBe(200);
      expect(ok.body.data).toEqual({ updated: 2 });

      const pub = await request(app).get("/api/banners");
      expect(pub.body.data.map((x: { id: string }) => x.id)).toEqual([b.id, a.id]);
    });

    it("rechaza isActive no booleano en create y PATCH", async () => {
      for (const isActive of [0, "false", null]) {
        const res = await request(app)
          .post("/api/admin/banners")
          .set(adminHeaders)
          .send({ name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y", isActive });
        expect(res.status).toBe(400);
      }

      const created = await request(app)
        .post("/api/admin/banners")
        .set(adminHeaders)
        .send({ name: "X", imageDesktopKey: DESKTOP_KEY, altText: "Y" });
      expect(created.status).toBe(201);
      expect(created.body.data.isActive).toBe(true);

      const badPatch = await request(app)
        .patch(`/api/admin/banners/${created.body.data.id}`)
        .set(adminHeaders)
        .send({ isActive: "yes" });
      expect(badPatch.status).toBe(400);
    });

    it("PATCH startDate/endDate null limpia límites y valida el estado final", async () => {
      const created = await request(app).post("/api/admin/banners").set(adminHeaders).send({
        name: "Fechas",
        imageDesktopKey: DESKTOP_KEY,
        altText: "Y",
        startDate: "2026-06-01T00:00:00.000Z",
        endDate: "2026-12-31T00:00:00.000Z",
      });
      const id = created.body.data.id as string;

      // endDate anterior al startDate antiguo pero válido sin startDate:
      // startDate:null + endDate 2026-01-01 debe aceptarse (estado final sin inicio).
      const ok = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ startDate: null, endDate: "2026-01-01T00:00:00.000Z" });
      expect(ok.status).toBe(200);

      // endDate null elimina el límite.
      const cleared = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ endDate: null });
      expect(cleared.status).toBe(200);
      expect(cleared.body.data.endDate).toBeNull();

      // Rango inválido: endDate anterior al startDate conservado → 400.
      const bad = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ startDate: "2026-06-01T00:00:00.000Z", endDate: "2026-01-01T00:00:00.000Z" });
      expect(bad.status).toBe(400);
    });

    it("no borra la imagen compartida entre desktop y mobile del mismo banner", async () => {
      const key = "banners/pending/shared-img.webp";
      writeBannerImage(storageDir, key);

      const created = await request(app).post("/api/admin/banners").set(adminHeaders).send({
        name: "Compartida",
        imageDesktopKey: key,
        imageMobileKey: key,
        altText: "Y",
      });
      expect(created.status).toBe(201);
      const id = created.body.data.id as string;

      const other = "banners/pending/other-img.webp";
      writeBannerImage(storageDir, other);
      const patched = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ imageDesktopKey: other });
      expect(patched.status).toBe(200);

      // La key original sigue siendo imageMobileKey → el objeto debe existir.
      expect(fs.existsSync(`${storageDir}/${key}`)).toBe(true);

      // Quitar mobile tampoco debe borrarla (desktop ya no la usa, pero...
      // tras el PATCH desktop=other, mobile=key; al quitar mobile la key queda
      // sin referencias → SÍ debe borrarse). Verificamos el caso conservador:
      const patched2 = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ imageDesktopKey: key });
      expect(patched2.status).toBe(200);
      // desktop=key otra vez, mobile=key → key sigue referenciada dos veces.
      const patched3 = await request(app)
        .patch(`/api/admin/banners/${id}`)
        .set(adminHeaders)
        .send({ imageMobileKey: null });
      expect(patched3.status).toBe(200);
      expect(fs.existsSync(`${storageDir}/${key}`)).toBe(true);
    });

    it("DELETE elimina las imágenes del storage local", async () => {
      const banner = await createTestBanner({
        imageDesktopKey: "banners/pending/solo-este.webp",
        imageMobileKey: "banners/pending/solo-este-m.webp",
      });
      writeBannerImage(storageDir, "banners/pending/solo-este.webp");
      writeBannerImage(storageDir, "banners/pending/solo-este-m.webp");

      const res = await request(app).delete(`/api/admin/banners/${banner.id}`).set(adminHeaders);
      expect(res.status).toBe(204);

      expect(fs.existsSync(`${storageDir}/banners/pending/solo-este.webp`)).toBe(false);
      expect(fs.existsSync(`${storageDir}/banners/pending/solo-este-m.webp`)).toBe(false);
    });
  });
});
