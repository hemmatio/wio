import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import Fastify from "fastify";
import { apiRoutes } from "../../src/site/api.routes";
import { createSite } from "../factories/site.factory";
import { insertRelationRecords } from "../../src/repositories/relation.repository";

const fastify = Fastify();
let testSite: { id: number; name: string };

beforeAll(async () => {
  await fastify.register(apiRoutes, { prefix: "/sites/:site" });
  await fastify.ready();
  testSite = await createSite();
});

afterAll(async () => {
  await fastify.close();
});

describe("DELETE /sites/:site/api/:relation", () => {
  it("deletes records by ids", async () => {
    const inserted = await insertRelationRecords(testSite.id, "courses", [
      { name: "CSC301" },
      { name: "CSC209" },
    ]);

    const res = await fastify.inject({
      method: "DELETE",
      url: `/sites/${testSite.name}/api/courses`,
      payload: { ids: [inserted[0]!.id, inserted[1]!.id] },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.deleted).toBe(2);
    expect(body.records).toHaveLength(2);
  });

  it("returns 404 for non-existent site", async () => {
    const res = await fastify.inject({
      method: "DELETE",
      url: "/sites/nonexistent-site/api/courses",
      payload: { ids: [1] },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().success).toBe(false);
  });

  it("returns 400 when ids is missing", async () => {
    const res = await fastify.inject({
      method: "DELETE",
      url: `/sites/${testSite.name}/api/courses`,
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });

  it("returns 400 when ids is empty", async () => {
    const res = await fastify.inject({
      method: "DELETE",
      url: `/sites/${testSite.name}/api/courses`,
      payload: { ids: [] },
    });

    expect(res.statusCode).toBe(400);
  });

  it("returns 400 when ids contains non-integers", async () => {
    const res = await fastify.inject({
      method: "DELETE",
      url: `/sites/${testSite.name}/api/courses`,
      payload: { ids: ["abc", 1.5] },
    });

    expect(res.statusCode).toBe(400);
  });

  it("returns success with 0 deleted for non-existent ids", async () => {
    const res = await fastify.inject({
      method: "DELETE",
      url: `/sites/${testSite.name}/api/courses`,
      payload: { ids: [999999] },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.deleted).toBe(0);
    expect(body.records).toHaveLength(0);
  });

  it("does not delete records from a different relation", async () => {
    const [inserted] = await insertRelationRecords(testSite.id, "students", [
      { name: "Alice" },
    ]);

    const res = await fastify.inject({
      method: "DELETE",
      url: `/sites/${testSite.name}/api/labs`,
      payload: { ids: [inserted!.id] },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().deleted).toBe(0);
  });
});
