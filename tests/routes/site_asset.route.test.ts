import { describe, expect, test } from "bun:test";
import { createTestSiteApp } from "../helpers";
import { createSite } from "../factories/site.factory";
import { insertSiteFile } from "../../src/repositories/file.repository";
import { writeS3File } from "../../src/repositories/s3.repository";
import { getS3Path } from "../../src/helpers/storage";

describe("Site Asset Routes — nested path serving", () => {
  test("serves a flat (single-segment) asset", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();
    const fileName = "flat.js";
    const content = 'console.log("flat");';
    const s3Path = getS3Path(site.name, fileName);

    await writeS3File(s3Path, new TextEncoder().encode(content).buffer);
    await insertSiteFile(site.id, s3Path, fileName);

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/${fileName}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(content);

    await fastify.close();
  });

  test("serves a nested (multi-segment) asset", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();
    const fileName = "assets/app.js";
    const content = 'console.log("nested");';
    const s3Path = getS3Path(site.name, fileName);

    await writeS3File(s3Path, new TextEncoder().encode(content).buffer);
    await insertSiteFile(site.id, s3Path, fileName);

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/${fileName}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(content);

    await fastify.close();
  });

  test("serves a deeply nested asset", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();
    const fileName = "a/b/c/deep.css";
    const content = "body { color: red; }";
    const s3Path = getS3Path(site.name, fileName);

    await writeS3File(s3Path, new TextEncoder().encode(content).buffer);
    await insertSiteFile(site.id, s3Path, fileName);

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/${fileName}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(content);

    await fastify.close();
  });
});

describe("Site Asset Routes — error handling", () => {
  test("returns 404 for unknown flat asset", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/nonexistent.js`,
    });

    expect(response.statusCode).toBe(404);

    await fastify.close();
  });

  test("returns 404 for unknown nested asset", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/assets/nonexistent.js`,
    });

    expect(response.statusCode).toBe(404);

    await fastify.close();
  });

  test("returns 404 for unknown site", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/no-such-site/index.html`,
    });

    expect(response.statusCode).toBe(404);

    await fastify.close();
  });
});

describe("Site Asset Routes — wildcard does not shadow other routes", () => {
  test("/wio.js static route takes priority over /*", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();

    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/wio.js`,
    });

    // If /* captured this, it would try a DB lookup and return 500 (asset not found).
    // The dedicated /wio.js route should return 200 with JS content instead.
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "application/javascript",
    );

    await fastify.close();
  });

  test("/db sub-plugin route takes priority over /* for API paths", async () => {
    const fastify = await createTestSiteApp();
    await fastify.ready();

    const site = await createSite();

    // /db/:relation requires a ?payload= querystring. Without it, the db route
    // returns 400 (TypeBox schema validation). If /* captured the request instead,
    // it would attempt an S3 asset lookup and return 500 (asset not found).
    const response = await fastify.inject({
      method: "GET",
      url: `/sites/${site.name}/db/somerelation`,
    });

    expect(response.statusCode).toBe(400);

    await fastify.close();
  });
});
