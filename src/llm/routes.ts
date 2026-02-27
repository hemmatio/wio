import type { FastifyInstance } from "fastify";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import { Type } from "@sinclair/typebox";

export async function llmRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<TypeBoxTypeProvider>();

  app.post(
    "/llm/prompt",
    {
      schema: {
        body: Type.Object({
          prompt: Type.String(),
        }),
      },
    },
    async (request, reply) => {
      const result = await fastify.llm.generateText(request.body.prompt);

      if (!result.success)
        return reply.status(500).send({ error: result.error });

      return reply.send({ response: result.response });
    },
  );
}
