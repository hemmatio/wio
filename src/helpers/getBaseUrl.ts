import type { FastifyRequest } from "fastify";
import { getDomain } from "tldts";

export function getBaseUrl(request: FastifyRequest): string {
  const hostname = request.hostname;
  const port = request.headers.host?.split(":")[1];
  const domain = getDomain(hostname, { validHosts: ["localhost"] });

  if (!domain || domain === hostname) return "";

  const portSuffix = port ? `:${port}` : "";
  return `${request.protocol}://${domain}${portSuffix}`;
}
