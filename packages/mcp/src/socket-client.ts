import { randomUUID } from "node:crypto";
import * as net from "node:net";
import type { EngineError } from "@nodircuts/schema";
import {
  DEFAULT_SOCKET_TIMEOUT_MS,
  encodeNdjson,
  getDefaultSocketPath,
  isEngineError,
  type JsonRpcResponse,
} from "./socket-protocol.js";

export type RpcCallResult<T = unknown> =
  | { ok: true; result: T }
  | { ok: false; error: EngineError };

export interface StudioSocketClientOptions {
  socketPath?: string;
  timeoutMs?: number;
}

export class StudioSocketClient {
  public readonly socketPath: string;
  public readonly timeoutMs: number;

  constructor(options?: StudioSocketClientOptions) {
    this.socketPath = options?.socketPath ?? getDefaultSocketPath();
    this.timeoutMs = Math.min(
      Math.max(100, options?.timeoutMs ?? DEFAULT_SOCKET_TIMEOUT_MS),
      DEFAULT_SOCKET_TIMEOUT_MS,
    );
  }

  async call<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<RpcCallResult<T>> {
    const id = randomUUID();

    return new Promise<RpcCallResult<T>>((resolve) => {
      let settled = false;
      let buffer = "";

      const finish = (outcome: RpcCallResult<T>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(outcome);
      };

      const socket = net.createConnection({ path: this.socketPath });

      const timer = setTimeout(() => {
        finish({
          ok: false,
          error: {
            code: "TIMEOUT",
            message: `Nodircuts Studio did not respond to '${method}' within ${this.timeoutMs} ms.`,
            fixHint:
              "Retry after checking studio_status, or inspect the running job with get_job if a heavy render is in progress.",
          },
        });
      }, this.timeoutMs);

      socket.on("connect", () => {
        socket.write(
          encodeNdjson({
            jsonrpc: "2.0",
            id,
            method,
            params,
          }),
        );
      });

      socket.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        const newlineIdx = buffer.indexOf("\n");
        if (newlineIdx === -1) return;
        const line = buffer.slice(0, newlineIdx).trim();
        if (!line) return;

        try {
          const parsed = JSON.parse(line) as JsonRpcResponse;
          if ("error" in parsed && isEngineError(parsed.error)) {
            finish({ ok: false, error: parsed.error });
            return;
          }
          if ("result" in parsed) {
            finish({ ok: true, result: parsed.result as T });
            return;
          }
          finish({
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: `Malformed JSON-RPC response from Nodircuts Studio for '${method}'.`,
              fixHint: "Restart Nodircuts Studio and retry the command.",
            },
          });
        } catch {
          finish({
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: `Invalid JSON received from Nodircuts Studio socket for '${method}'.`,
              fixHint: "Ensure both Studio and MCP server run matching versions.",
            },
          });
        }
      });

      socket.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT" || err.code === "ECONNREFUSED") {
          finish({
            ok: false,
            error: {
              code: "STUDIO_CLOSED",
              message: `Nodircuts Studio is not running (socket not reachable at ${this.socketPath}). Would you like to open Nodircuts Studio?`,
              fixHint:
                'Open Nodircuts Studio (macOS: `open -a "Nodircuts Studio"`), wait until it is ready, then retry this tool call.',
            },
          });
          return;
        }
        finish({
          ok: false,
          error: {
            code: "STUDIO_CLOSED",
            message: `Failed to communicate with Nodircuts Studio socket: ${err.message}`,
            fixHint: "Restart Nodircuts Studio and check socket permissions (mode 0600).",
          },
        });
      });

      socket.on("close", () => {
        if (!settled) {
          finish({
            ok: false,
            error: {
              code: "STUDIO_CLOSED",
              message: `Connection to Nodircuts Studio closed before receiving a response for '${method}'.`,
              fixHint: "Check if Nodircuts Studio is still open and retry.",
            },
          });
        }
      });
    });
  }
}
