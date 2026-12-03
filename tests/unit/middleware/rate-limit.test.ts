import request from "supertest";
import express from "express";
import { getUserAndIpKeys, rateLimit } from "../../../src/shared/middleware/rate-limit.middleware";
import {
  isGeneralRateLimitEnabled,
  isGeneralRateLimitExcluded,
  applyGeneralRateLimit,
} from "../../../src/shared/middleware/general-rate-limit";

const buildApp = (windowMs: number, max: number) => {
  const app = express();
  app.use(rateLimit({ windowMs, max }));
  app.get("/ping", (_req, res) => res.json({ ok: true }));
  return app;
};

describe("rate-limit middleware", () => {
  it("deja pasar mientras no se supera el máximo por IP", async () => {
    const app = buildApp(60_000, 2);
    await request(app).get("/ping").expect(200);
    await request(app).get("/ping").expect(200);
  });

  it("responde 429 con RATE_LIMITED al superar el máximo", async () => {
    const app = buildApp(60_000, 2);
    await request(app).get("/ping");
    await request(app).get("/ping");
    const res = await request(app).get("/ping");

    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 429,
      code: "RATE_LIMITED",
      message: "Too many requests, please try again later",
    });
  });

  it("incluye el header Retry-After en la respuesta 429", async () => {
    const app = buildApp(60_000, 1);
    await request(app).get("/ping");
    const res = await request(app).get("/ping");

    expect(res.status).toBe(429);
    expect(res.headers["retry-after"]).toMatch(/^\d+$/);
  });

  it("registra solo metadatos seguros en un 429", async () => {
    const app = express();
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    app.use((req, _res, next) => {
      req.requestId = "req-safe-1";
      next();
    });
    app.use(rateLimit({ windowMs: 60_000, max: 1, limiterName: "search" }));
    app.get("/search", (_req, res) => res.json({ ok: true }));

    await request(app).get("/search?q=private-value").set("Cookie", "token=secret").expect(200);
    await request(app).get("/search?q=private-value").set("Cookie", "token=secret").expect(429);

    const log = String(warn.mock.calls.at(-1)?.[0]);
    expect(log).toContain('"limiter":"search"');
    expect(log).toContain('"requestId":"req-safe-1"');
    expect(log).not.toContain("private-value");
    expect(log).not.toContain("secret");
    expect(log).not.toContain("/search?q=");
    warn.mockRestore();
  });

  it("Retry-After es un número de segundos >= 1 acotado por la ventana", async () => {
    const app = buildApp(2_000, 1);
    await request(app).get("/ping");
    const res = await request(app).get("/ping").expect(429);

    const seconds = Number(res.headers["retry-after"]);
    expect(seconds).toBeGreaterThanOrEqual(1);
    expect(seconds).toBeLessThanOrEqual(Math.ceil(2_000 / 1000));
  });

  it("no incluye Retry-After en respuestas que no son 429", async () => {
    const app = buildApp(60_000, 5);
    await request(app).get("/ping").expect(200);
    const res = await request(app).get("/ping").expect(200);

    expect(res.headers["retry-after"]).toBeUndefined();
  });

  it("aplica el límite por IP de forma independiente con trust proxy", async () => {
    const app = express();
    app.set("trust proxy", 1);
    const limiter = rateLimit({ windowMs: 60_000, max: 1 });
    app.use((req, res, next) => limiter(req, res, next));
    app.get("/ping", (_req, res) => res.json({ ok: true }));

    await request(app).get("/ping").expect(200);
    await request(app).get("/ping").set("X-Forwarded-For", "10.0.0.5").expect(200);
  });

  it("aplica simultáneamente los buckets de usuario e IP cuando existe req.user", async () => {
    const app = express();
    app.set("trust proxy", 1);
    const limiter = rateLimit({ windowMs: 60_000, max: 1, keyGenerator: getUserAndIpKeys });
    app.use((req, _res, next) => {
      req.user = { id: req.header("X-Test-User") ?? "anonymous", email: "test@example.com", role: "customer" };
      next();
    });
    app.use(limiter);
    app.get("/ping", (_req, res) => res.json({ ok: true }));

    await request(app).get("/ping").set("X-Test-User", "user-1").set("X-Forwarded-For", "10.0.0.1").expect(200);
    await request(app).get("/ping").set("X-Test-User", "user-1").set("X-Forwarded-For", "10.0.0.2").expect(429);
    await request(app).get("/ping").set("X-Test-User", "user-2").set("X-Forwarded-For", "10.0.0.2").expect(200);
  });
});

describe("isGeneralRateLimitEnabled", () => {
  it("se desactiva en entorno test", () => {
    expect(isGeneralRateLimitEnabled("test")).toBe(false);
  });

  it("se activa en producción y desarrollo", () => {
    expect(isGeneralRateLimitEnabled("production")).toBe(true);
    expect(isGeneralRateLimitEnabled("development")).toBe(true);
    expect(isGeneralRateLimitEnabled(undefined)).toBe(true);
  });
});

describe("isGeneralRateLimitExcluded", () => {
  it("excluye health y readiness del límite general", () => {
    expect(isGeneralRateLimitExcluded({ method: "GET", path: "/health" })).toBe(true);
    expect(isGeneralRateLimitExcluded({ method: "GET", path: "/ready" })).toBe(true);
    expect(isGeneralRateLimitExcluded({ method: "GET", path: "/api/health" })).toBe(true);
    expect(isGeneralRateLimitExcluded({ method: "GET", path: "/api/search" })).toBe(true);
  });

  it("excluye preflight OPTIONS y mantiene limitadas las rutas normales", () => {
    expect(isGeneralRateLimitExcluded({ method: "OPTIONS", path: "/api/search" })).toBe(true);
    expect(isGeneralRateLimitExcluded({ method: "GET", path: "/api/products" })).toBe(false);
  });
});

describe("applyGeneralRateLimit", () => {
  it("repite sin limitar cuando el entorno es dev/test", async () => {
    const app = express();
    app.use(applyGeneralRateLimit);
    app.get("/ping", (_req, res) => res.json({ ok: true }));

    await request(app).get("/ping").expect(200);
  });
});
