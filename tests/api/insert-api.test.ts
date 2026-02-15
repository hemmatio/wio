import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { sql } from "bun";
import Fastify from "fastify";
import { apiRoutes } from "../../src/api/relations";

const fastify = Fastify();
let testSiteId: number;

beforeAll(async () => {
  await fastify.register(apiRoutes, { prefix: "/sites/:site" });
  await fastify.ready();

  // Create test user + site (tables already exist via setup.ts)
  const [user] = await sql`
    INSERT INTO users (unique_id)
    VALUES ('test-user-insert-api')
    ON CONFLICT (unique_id) DO UPDATE SET unique_id = EXCLUDED.unique_id
    RETURNING id
  `;

  const [site] = await sql`
    INSERT INTO sites (name, owner_id)
    VALUES ('test-site', ${user.id})
    ON CONFLICT DO NOTHING
    RETURNING id
  `;

  testSiteId = site
    ? site.id
    : (await sql`SELECT id FROM sites WHERE name = 'test-site'`)[0].id;
});

afterAll(async () => {
  await sql`DELETE FROM relations WHERE site_id = ${testSiteId}`;
  await sql`DELETE FROM sites WHERE name = 'test-site'`;
  await sql`DELETE FROM users WHERE unique_id = 'test-user-insert-api'`;
  await fastify.close();
});

describe("POST /sites/:site/api/:relation", () => {
  it("inserts a single record", async () => {
    const res = await fastify.inject({
      method: "POST",
      url: "/sites/test-site/api/courses",
      payload: { data: { name: "CSC301" } },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.record.table_name).toBe("courses");
    const data =
      typeof body.record.data === "string"
        ? JSON.parse(body.record.data)
        : body.record.data;
    expect(data.name).toBe("CSC301");
  });

  it("inserts multiple records", async () => {
    const res = await fastify.inject({
      method: "POST",
      url: "/sites/test-site/api/courses",
      payload: { data: [{ name: "CSC209" }, { name: "CSC263" }] },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.records).toHaveLength(2);
  });

  it("returns 404 for non-existent site", async () => {
    const res = await fastify.inject({
      method: "POST",
      url: "/sites/fake-site/api/courses",
      payload: { data: { name: "test" } },
    });
    expect(res.statusCode).toBe(404);
  });

  it("returns 400 for empty data", async () => {
    const res = await fastify.inject({
      method: "POST",
      url: "/sites/test-site/api/courses",
      payload: { data: [] },
    });
    expect(res.statusCode).toBe(400);
  });
});
