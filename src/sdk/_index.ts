import { useRelation } from "./db";
import { WebSocketClient } from "./websockets";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
class wio {
  static useRelation = useRelation;
  static ws = new WebSocketClient();
}
