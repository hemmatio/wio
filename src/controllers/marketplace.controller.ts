import type { FastifyRequest, FastifyReply } from "fastify";
import {
  getAllSites,
  incrementStarCount,
  decrementStarCount,
  type Site,
} from "../repositories/site.repository";

export async function renderMarketplace(
  _: FastifyRequest,
  reply: FastifyReply,
) {
  return reply.viewAsync("marketplace.ejs");
}

export async function listSites(_: FastifyRequest, reply: FastifyReply) {
  const sites = await getAllSites();
  return reply.code(200).send({
    sites: sites.map((s: Site) => ({
      name: s.name,
      url: `https://${s.name}.wio.onl`,
      stars: s.star_count,
      deployed_at: s.created_at.toISOString(),
    })),
  });
}

export async function starSite(
  req: FastifyRequest<{ Params: { name: string } }>,
  reply: FastifyReply,
) {
  const stars = await incrementStarCount(req.params.name);
  return reply.code(200).send({ stars });
}

export async function unstarSite(
  req: FastifyRequest<{ Params: { name: string } }>,
  reply: FastifyReply,
) {
  const stars = await decrementStarCount(req.params.name);
  return reply.code(200).send({ stars });
}
