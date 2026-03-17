import { describe, expect, test } from "bun:test";
import { createTestApp } from "../helpers";

describe("Frontend Rendering", () => {
  test("GET / renders the landing page with nav links", async () => {
    const fastify = await createTestApp();

    const response = await fastify.inject({
      method: "GET",
      url: "/",
      headers: { accept: "text/html" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("wio");
    expect(response.body).toContain("/#features");
    expect(response.body).toContain("/#how-it-works");
    expect(response.body).toContain("/docs");
    expect(response.body).toContain("/marketplace");
    expect(response.body).toContain("/login");
    expect(response.body).toContain("/register");

    await fastify.close();
  });

  test("GET /login renders the login page", async () => {
    const fastify = await createTestApp();

    const response = await fastify.inject({
      method: "GET",
      url: "/login",
      headers: { accept: "text/html" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Login");

    await fastify.close();
  });

  test("GET /register renders the register page", async () => {
    const fastify = await createTestApp();

    const response = await fastify.inject({
      method: "GET",
      url: "/register",
      headers: { accept: "text/html" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Register");

    await fastify.close();
  });

  test("GET /marketplace renders the marketplace page", async () => {
    const fastify = await createTestApp();

    const response = await fastify.inject({
      method: "GET",
      url: "/marketplace",
      headers: { accept: "text/html" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Marketplace");

    await fastify.close();
  });
});
