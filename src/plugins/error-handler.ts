import type {
  FastifyError,
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
} from "fastify";
import { getBaseUrl } from "../helpers/getBaseUrl";

export function registerErrorHandler(fastify: FastifyInstance) {
  fastify.setNotFoundHandler(() => {
    throw fastify.httpErrors.notFound();
  });

  fastify.setErrorHandler(
    (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      if (!request.headers.accept?.includes("text/html"))
        return reply.send(error);

      const baseUrl = getBaseUrl(request);

      if (error.statusCode === 401) {
        return reply.redirect(baseUrl + "/login");
      } else if (error.statusCode === 404) {
        return reply.code(404).viewAsync("errors/404.ejs", { baseUrl });
      }
      return reply.send(error);
    },
  );
}
