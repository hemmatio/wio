import type { FastifyInstance } from "fastify";
import type { LLMSourceConstructor } from "./index";
import fp from "fastify-plugin";

function pluginImpl(
  fastify: FastifyInstance,
  options: {
    llmSourceType: LLMSourceConstructor;
    model: string;
    envVarName: string;
  },
  done: (err?: Error) => void,
) {
  const apiKey = process.env[options.envVarName];

  if (!apiKey) {
    return done(
      new Error(`Missing ${options.envVarName} environment variable.`),
    );
  }

  fastify.decorate("llm", new options.llmSourceType(options.model, apiKey));

  done();
}

// Need to wrap the plugin in fp to make it be applied to all fastify instances
export const llmSource = fp(pluginImpl);
