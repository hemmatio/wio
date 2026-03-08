import type { FastifyInstance } from "fastify";
import {
  listSites,
  renderMarketplace,
  starSite,
  unstarSite,
} from "../../controllers/marketplace.controller";

export async function marketplaceRoutes(fastify: FastifyInstance) {
  fastify.get("/", renderMarketplace);
  fastify.get("/api", listSites);
  fastify.post("/api/sites/:name/star", starSite);
  fastify.delete("/api/sites/:name/star", unstarSite);
}
