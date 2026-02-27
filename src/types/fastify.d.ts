import { Server } from "socket.io";
import { LLMSource } from "../llm";

declare module "fastify" {
  interface FastifyInstance {
    io: Server<
      ClientToServerEvents,
      ServerToClientEvents,
      InterServerEvents,
      SocketData
    >;
    llm: LLMSource;
  }
}
