import * as fs from "node:fs/promises";
import * as net from "node:net";
import * as path from "node:path";
import type { EngineError } from "@nodircuts/schema";
import {
  encodeNdjson,
  getDefaultSocketPath,
  SOCKET_DIR_MODE,
  SOCKET_FILE_MODE,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from "./socket-protocol.js";

export type StudioRpcResult =
  | { ok: true; result: unknown }
  | { ok: false; error: EngineError };

export type StudioRpcHandler = (
  method: string,
  params: Record<string, unknown>,
) => Promise<StudioRpcResult>;

export interface StudioSocketHostHandle {
  socketPath: string;
  close(): Promise<void>;
}

/**
 * Create a local Unix domain socket server (directory 0700, socket 0600)
 * handling newline-delimited JSON-RPC 2.0 requests.
 */
export async function createStudioSocketHost(
  handler: StudioRpcHandler,
  options?: { socketPath?: string },
): Promise<StudioSocketHostHandle> {
  const socketPath = options?.socketPath ?? getDefaultSocketPath();
  const dir = path.dirname(socketPath);

  await fs.mkdir(dir, { recursive: true, mode: SOCKET_DIR_MODE });
  await fs.chmod(dir, SOCKET_DIR_MODE).catch(() => undefined);
  await fs.unlink(socketPath).catch(() => undefined);

  const server = net.createServer((socket) => {
    let buffer = "";

    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");

      while (true) {
        const newlineIdx = buffer.indexOf("\n");
        if (newlineIdx === -1) break;
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (!line) continue;

        void (async () => {
          let req: JsonRpcRequest;
          try {
            req = JSON.parse(line) as JsonRpcRequest;
          } catch {
            const errResp: JsonRpcResponse = {
              jsonrpc: "2.0",
              id: "unknown",
              error: {
                code: "VALIDATION_ERROR",
                message: "Invalid JSON-RPC request payload.",
                fixHint: "Send valid newline-delimited JSON-RPC 2.0 messages.",
              },
            };
            if (!socket.destroyed) socket.write(encodeNdjson(errResp));
            return;
          }

          try {
            const outcome = await handler(req.method, req.params ?? {});
            const resp: JsonRpcResponse = outcome.ok
              ? { jsonrpc: "2.0", id: req.id, result: outcome.result }
              : { jsonrpc: "2.0", id: req.id, error: outcome.error };
            if (!socket.destroyed) socket.write(encodeNdjson(resp));
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const errResp: JsonRpcResponse = {
              jsonrpc: "2.0",
              id: req.id,
              error: {
                code: "INVALID_COMMAND",
                message: `Unhandled host error while executing '${req.method}': ${msg}`,
                fixHint: "Check Nodircuts Studio logs and retry.",
              },
            };
            if (!socket.destroyed) socket.write(encodeNdjson(errResp));
          }
        })();
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  await fs.chmod(socketPath, SOCKET_FILE_MODE);

  let closed = false;
  return {
    socketPath,
    async close() {
      if (closed) return;
      closed = true;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      await fs.unlink(socketPath).catch(() => undefined);
    },
  };
}
