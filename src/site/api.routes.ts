import type { FastifyInstance } from "fastify";
import {
  findSiteIdByName,
  deleteRelationRecords,
} from "../repositories/relation.repository";

export async function apiRoutes(fastify: FastifyInstance) {
  fastify.delete("/api/:relation", async (request, reply) => {
    const { site, relation } = request.params as {
      site: string;
      relation: string;
    };
    const body = request.body as { ids?: unknown } | null;

    if (!body || !Array.isArray(body.ids)) {
      return reply.status(400).send({
        success: false,
        error: "Request body must contain an 'ids' array",
      });
    }

    if (body.ids.length === 0) {
      return reply
        .status(400)
        .send({ success: false, error: "ids array must not be empty" });
    }

    if (
      !body.ids.every(
        (id): id is number => typeof id === "number" && Number.isInteger(id),
      )
    ) {
      return reply
        .status(400)
        .send({ success: false, error: "All ids must be integers" });
    }

    const siteId = await findSiteIdByName(site);
    if (siteId === null) {
      return reply
        .status(404)
        .send({ success: false, error: `Site '${site}' not found` });
    }

    const deleted = await deleteRelationRecords(siteId, relation, body.ids);
    return reply
      .status(200)
      .send({ success: true, deleted: deleted.length, records: deleted });
  });
}
