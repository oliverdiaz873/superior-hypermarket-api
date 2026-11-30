import request from "supertest";
import app from "../../src/app";

describe("rate limiting por endpoint", () => {
  it("mantiene health disponible y no bloquea auth cuando search alcanza su límite", async () => {
    let lastResponse;
    for (let index = 0; index < 61; index += 1) {
      lastResponse = await request(app).get(`/api/search?q=rate-limit-${index}`);
    }

    expect(lastResponse?.status).toBe(429);
    expect(lastResponse?.headers["retry-after"]).toMatch(/^\d+$/);

    await request(app).get("/health").expect(200);
    await request(app).get("/ready").expect(200);
    await request(app).get("/api/health").expect(200);

    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({ email: "rate-limit@example.test", password: "invalid" });
    expect(loginResponse.status).not.toBe(429);
  });
});
