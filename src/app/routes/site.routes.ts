import type { FastifyInstance } from "fastify";
import { push, deleteSite } from "../../controllers/site.controller";
import { findSitesByOwner } from "../../repositories/site.repository";

export async function siteApiRoutes(fastify: FastifyInstance) {
  fastify.post("/api/site", { preHandler: fastify.authorize }, push);

  fastify.delete("/api/site/:name", { preHandler: fastify.authorize }, deleteSite);

  fastify.get(
    "/api/sites",
    { preHandler: fastify.authorize },
    async (request, reply) => {
      const user = request.currentUser;
      if (!user) return reply.code(401).send({ error: "Unauthorized" });
      const sites = await findSitesByOwner(user.id);
      return { sites };
    },
  );
}
