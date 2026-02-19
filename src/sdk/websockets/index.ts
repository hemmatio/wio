/**
 * Wio WebSocket Client
 * Provides real-time communication for wio sites
 */

interface SocketIOManagerEvents {
  on(event: "reconnect", callback: (attempt: number) => void): void;
}

interface SocketIOSocket {
  id: string | undefined;
  connected: boolean;
  io: SocketIOManagerEvents;
  on(event: string, callback: (...args: unknown[]) => void): void;
  onAny(callback: (event: string, ...args: unknown[]) => void): void;
  emit(event: string, data?: unknown): void;
  disconnect(): void;
}

interface SocketIOOptions {
  reconnection: boolean;
  reconnectionDelay: number;
  reconnectionDelayMax: number;
  randomizationFactor: number;
  path: string;
  auth: Record<string, unknown>;
}

declare function io(options: SocketIOOptions): SocketIOSocket;

declare const window: {
  location: {
    hostname: string;
  };
};

type EventHandler = (data: unknown) => void;

type ConnectionEventType = "connect" | "disconnect" | "reconnect" | "error";

interface WioOptions {
  reconnectionDelayMax?: number;
  reconnectionDelay?: number;
}

interface ResolvedWioOptions {
  reconnectionDelayMax: number;
  reconnectionDelay: number;
}

interface ConnectionHandlers {
  connect: EventHandler[];
  disconnect: EventHandler[];
  reconnect: EventHandler[];
  error: EventHandler[];
}

export class WebSocketClient {
  private options: ResolvedWioOptions;
  private handlers: Map<string, EventHandler[]>;
  private connectionHandlers: ConnectionHandlers;
  private socket!: SocketIOSocket;
  public siteId: string | undefined;

  constructor(options: WioOptions = {}) {
    this.options = {
      reconnectionDelayMax: 60000, // 60 seconds max
      reconnectionDelay: 1000, // Start at 1 second
      ...options,
    };

    this.handlers = new Map();
    this.connectionHandlers = {
      connect: [],
      disconnect: [],
      reconnect: [],
      error: [],
    };

    this.siteId = this._extractSiteId(window.location.hostname);
    this._initSocket(this.siteId);
  }

  private _initSocket(siteId: string | undefined): void {
    this.socket = io({
      reconnection: true,
      reconnectionDelay: this.options.reconnectionDelay,
      reconnectionDelayMax: this.options.reconnectionDelayMax,
      randomizationFactor: 0.5, // Add jitter
      path: "/wio-socket/",
      auth: {
        siteId: siteId,
      },
    });

    this.socket.on("connect", () => {
      this._trigger("connect", { socketId: this.socket.id });
    });

    this.socket.on("disconnect", (reason: unknown) => {
      this._trigger("disconnect", { reason });
    });

    this.socket.io.on("reconnect", (attempt: number) => {
      this._trigger("reconnect", { attempt });
    });

    this.socket.on("connect_error", (error: unknown) => {
      const message = error instanceof Error ? error.message : "Unknown error";
      this._trigger("error", { message });
    });

    // Forward all events to registered handlers
    this.socket.onAny((event: string, data: unknown) => {
      this._triggerEvent(event, data);
    });
  }

  on(event: string, callback: EventHandler): this {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, []);
    }
    this.handlers.get(event)!.push(callback);
    return this;
  }

  off(event: string, callback: EventHandler): this {
    const handlers = this.handlers.get(event);
    if (handlers) {
      const index = handlers.indexOf(callback);
      if (index > -1) handlers.splice(index, 1);
    }
    return this;
  }

  onConnect(callback: EventHandler): this {
    this.connectionHandlers.connect.push(callback);
    return this;
  }

  onDisconnect(callback: EventHandler): this {
    this.connectionHandlers.disconnect.push(callback);
    return this;
  }

  onReconnect(callback: EventHandler): this {
    this.connectionHandlers.reconnect.push(callback);
    return this;
  }

  onError(callback: EventHandler): this {
    this.connectionHandlers.error.push(callback);
    return this;
  }
  emit(event: string, data?: unknown): this {
    this.socket.emit(event, data);
    return this;
  }

  disconnect(): void {
    this.socket.disconnect();
  }

  get id(): string | undefined {
    return this.socket.id;
  }

  get connected(): boolean {
    return this.socket.connected;
  }

  private _triggerEvent(event: string, data: unknown): void {
    const handlers = this.handlers.get(event) || [];
    handlers.forEach((h) => h(data));
  }

  private _trigger(type: ConnectionEventType, data: unknown): void {
    this.connectionHandlers[type].forEach((h) => h(data));
  }

  private _extractSiteId(host: string): string | undefined {
    if (!host) {
      return undefined;
    }

    if (
      host.startsWith("127.0.0.1") ||
      host.startsWith("0.0.0.0") ||
      host.startsWith("wio.dev")
    ) {
      return undefined;
    }

    const parts = host.split(".");

    if (parts.length === 1 || parts[0] === "www") {
      return undefined;
    }

    return parts[0];
  }
}
