import { describe, expect, test } from "bun:test";
import { createUser } from "../factories/user.factory";
import { createSite } from "../factories/site.factory";
import { createTestApp } from "../helpers";

Bun.env.JWT_SECRET ??= "test-secret";

async function loginAs(
  fastify: Awaited<ReturnType<typeof createTestApp>>,
  tag: string,
): Promise<string> {
  const res = await fastify.inject({
    method: "POST",
    url: "/login",
    payload: { tag },
  });
  return (res.json() as { token: string }).token;
}

// ---------------------------------------------------------------------------
// GET /api/site/:name  (no auth required)
// ---------------------------------------------------------------------------

describe("GET /api/site/:name", () => {
  test("returns 200 and site name for an existing site", async () => {
    const fastify = await createTestApp();
    const site = await createSite({ name: "exists-alpha" });

    const response = await fastify.inject({
      method: "GET",
      url: `/api/site/${site.name}`,
    });

    expect(response.statusCode).toBe(200);
    expect((response.json() as { name: string }).name).toBe(site.name);

    await fastify.close();
  });

  test("returns 404 for a non-existent site", async () => {
    const fastify = await createTestApp();

    const response = await fastify.inject({
      method: "GET",
      url: "/api/site/definitely-does-not-exist-xyz",
    });

    expect(response.statusCode).toBe(404);

    await fastify.close();
  });

  test("does not require authentication", async () => {
    const fastify = await createTestApp();
    const site = await createSite({ name: "exists-no-auth" });

    const response = await fastify.inject({
      method: "GET",
      url: `/api/site/${site.name}`,
      // no Authorization header
    });

    expect(response.statusCode).toBe(200);

    await fastify.close();
  });
});

// ---------------------------------------------------------------------------
// GET /api/sites  (auth required)
// ---------------------------------------------------------------------------

describe("GET /api/sites", () => {
  test("returns 401 without a token", async () => {
    const fastify = await createTestApp();

    const response = await fastify.inject({ method: "GET", url: "/api/sites" });

    expect(response.statusCode).toBe(401);

    await fastify.close();
  });

  test("returns an array for authenticated user", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    if (!user) throw new Error("Failed to create user");

    const token = await loginAs(fastify, user.tag);

    const response = await fastify.inject({
      method: "GET",
      url: "/api/sites",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    expect(Array.isArray(response.json())).toBe(true);

    await fastify.close();
  });

  test("only returns sites owned by the authenticated user", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    const other = await createUser();
    if (!user || !other) throw new Error("Failed to create users");

    await createSite({ name: "list-mine", owner_id: user.id });
    await createSite({ name: "list-theirs", owner_id: other.id });

    const token = await loginAs(fastify, user.tag);

    const response = await fastify.inject({
      method: "GET",
      url: "/api/sites",
      headers: { authorization: `Bearer ${token}` },
    });

    const names = (response.json() as { name: string }[]).map((s) => s.name);
    expect(names).toContain("list-mine");
    expect(names).not.toContain("list-theirs");

    await fastify.close();
  });

  test("each site has the expected shape", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    if (!user) throw new Error("Failed to create user");

    await createSite({ name: "list-shape", owner_id: user.id });
    const token = await loginAs(fastify, user.tag);

    const response = await fastify.inject({
      method: "GET",
      url: "/api/sites",
      headers: { authorization: `Bearer ${token}` },
    });

    const sites = response.json() as {
      name: string;
      status: string;
      url: string;
      lastPushed: string;
    }[];
    const site = sites.find((s) => s.name === "list-shape");

    expect(site).toBeDefined();
    expect(site!.status).toBe("offline"); // no files → not live
    expect(site!.url).toBe("https://list-shape.wio.onl");
    expect(typeof site!.lastPushed).toBe("string");

    await fastify.close();
  });
});

// ---------------------------------------------------------------------------
// GET /api/site/:name/manifest  (auth required, owner only)
// ---------------------------------------------------------------------------

describe("GET /api/site/:name/manifest", () => {
  test("returns 401 without a token", async () => {
    const fastify = await createTestApp();
    const site = await createSite({ name: "manifest-no-auth" });

    const response = await fastify.inject({
      method: "GET",
      url: `/api/site/${site.name}/manifest`,
    });

    expect(response.statusCode).toBe(401);

    await fastify.close();
  });

  test("returns 404 for a non-existent site", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    if (!user) throw new Error("Failed to create user");

    const token = await loginAs(fastify, user.tag);

    const response = await fastify.inject({
      method: "GET",
      url: "/api/site/definitely-does-not-exist-manifest/manifest",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(404);

    await fastify.close();
  });

  test("returns 403 when user does not own the site", async () => {
    const fastify = await createTestApp();
    const owner = await createUser();
    const other = await createUser();
    if (!owner || !other) throw new Error("Failed to create users");

    const site = await createSite({
      name: "manifest-forbidden",
      owner_id: owner.id,
    });
    const token = await loginAs(fastify, other.tag);

    const response = await fastify.inject({
      method: "GET",
      url: `/api/site/${site.name}/manifest`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(403);

    await fastify.close();
  });

  test("returns 200 with a files object for the site owner", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    if (!user) throw new Error("Failed to create user");

    const site = await createSite({
      name: "manifest-owner",
      owner_id: user.id,
    });
    const token = await loginAs(fastify, user.tag);

    const response = await fastify.inject({
      method: "GET",
      url: `/api/site/${site.name}/manifest`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { files: Record<string, string> };
    expect(typeof body.files).toBe("object");

    await fastify.close();
  });
});

// ---------------------------------------------------------------------------
// Removed endpoint: GET /api/site/:name/env
// ---------------------------------------------------------------------------

describe("removed endpoints", () => {
  test("GET /api/site/:name/env returns 404", async () => {
    const fastify = await createTestApp();
    const user = await createUser();
    if (!user) throw new Error("Failed to create user");

    const site = await createSite({ name: "env-removed", owner_id: user.id });
    const token = await loginAs(fastify, user.tag);

    const response = await fastify.inject({
      method: "GET",
      url: `/api/site/${site.name}/env`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(404);

    await fastify.close();
  });
});
