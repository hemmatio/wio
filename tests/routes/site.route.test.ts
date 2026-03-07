import { describe, expect, test } from "bun:test";
import { createUser } from "../factories/user.factory";
import { createSite } from "../factories/site.factory";
import { createTestApp } from "../helpers";

Bun.env.JWT_SECRET ??= "test-secret";

async function loginAs(fastify: Awaited<ReturnType<typeof createTestApp>>, tag: string) {
  const res = await fastify.inject({ method: "POST", url: "/login", payload: { tag } });
  return (res.json() as { token: string }).token;
}

describe("GET /api/sites", () => {
  test("returns 401 without token", async () => {
    const fastify = await createTestApp();
    const res = await fastify.inject({ method: "GET", url: "/api/sites" });
    expect(res.statusCode).toBe(401);
    await fastify.close();
  });

  test("returns empty list when user has no sites", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    const token = await loginAs(fastify, user.tag);

    const res = await fastify.inject({
      method: "GET",
      url: "/api/sites",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().sites).toEqual([]);
    await fastify.close();
  });

  test("returns only sites owned by the authenticated user", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    const other = await createUser();
    await createSite({ owner_id: user.id });
    await createSite({ owner_id: user.id });
    await createSite({ owner_id: other.id });

    const token = await loginAs(fastify, user.tag);
    const res = await fastify.inject({
      method: "GET",
      url: "/api/sites",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().sites).toHaveLength(2);
    await fastify.close();
  });
});

describe("DELETE /api/site/:name", () => {
  test("returns 401 without token", async () => {
    const fastify = await createTestApp();
    const site = await createSite();
    const res = await fastify.inject({ method: "DELETE", url: `/api/site/${site.name}` });
    expect(res.statusCode).toBe(401);
    await fastify.close();
  });

  test("returns 404 for non-existent site", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    const token = await loginAs(fastify, user.tag);

    const res = await fastify.inject({
      method: "DELETE",
      url: "/api/site/does-not-exist",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(404);
    await fastify.close();
  });

  test("returns 401 when deleting a site you don't own", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    const other = await createUser();
    const site = await createSite({ owner_id: other.id });
    const token = await loginAs(fastify, user.tag);

    const res = await fastify.inject({
      method: "DELETE",
      url: `/api/site/${site.name}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(401);
    await fastify.close();
  });

  test("deletes a site you own and removes it from the list", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    const site = await createSite({ owner_id: user.id });
    const token = await loginAs(fastify, user.tag);

    const deleteRes = await fastify.inject({
      method: "DELETE",
      url: `/api/site/${site.name}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(deleteRes.statusCode).toBe(200);

    const listRes = await fastify.inject({
      method: "GET",
      url: "/api/sites",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(listRes.json().sites).toHaveLength(0);
    await fastify.close();
  });
});
