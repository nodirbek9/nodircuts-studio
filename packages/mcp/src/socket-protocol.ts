import * as os from "node:os";
import * as path from "node:path";
import type { EngineError } from "@nodircuts/schema";

export const DEFAULT_SOCKET_TIMEOUT_MS = 60_000;
export const MAX_STDIO_BUFFER_BYTES = 32 * 1024 * 1024;
export const SOCKET_FILE_MODE = 0o600;
export const SOCKET_DIR_MODE = 0o700;

export function getDefaultSocketPath(): string {
  const override = process.env.NODIRCUTS_STUDIO_SOCKET;
  if (override && override.trim().length > 0) {
    return override.trim();
  }
  return path.join(os.homedir(), ".nodircuts-studio", "studio.sock");
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: string;
  method: string;
  params: Record<string, unknown>;
}

export type JsonRpcResponse =
  | {
      jsonrpc: "2.0";
      id: string;
      result: unknown;
    }
  | {
      jsonrpc: "2.0";
      id: string;
      error: EngineError;
    };

export function encodeNdjson(payload: JsonRpcRequest | JsonRpcResponse): string {
  return `${JSON.stringify(payload)}\n`;
}

export function isEngineError(value: unknown): value is EngineError {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.code === "string" &&
    typeof v.message === "string" &&
    typeof v.fixHint === "string"
  );
}
