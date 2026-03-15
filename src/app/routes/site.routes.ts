import type { FastifyInstance } from "fastify";
import {
  push,
  listSites,
  siteExists,
  getSiteManifest,
  getSiteArchive,
} from "../../controllers/site.controller";

export async function siteApiRoutes(fastify: FastifyInstance) {
  fastify.post("/api/site", { preHandler: fastify.authorize }, push);
  fastify.get("/api/sites", { preHandler: fastify.authorize }, listSites);
  fastify.get("/api/site/:name", siteExists);
  fastify.get<{ Params: { name: string } }>(
    "/api/site/:name/manifest",
    { preHandler: fastify.authorize },
    getSiteManifest,
  );
  fastify.get<{ Params: { name: string } }>(
    "/api/site/:name/files",
    { preHandler: fastify.authorize },
    getSiteArchive,
  );
}
