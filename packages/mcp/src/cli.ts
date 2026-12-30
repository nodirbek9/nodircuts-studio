#!/usr/bin/env node
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createStudioMcpServer } from "./server.js";
import { MAX_STDIO_BUFFER_BYTES } from "./socket-protocol.js";

const transport = new StdioServerTransport(process.stdin, process.stdout, {
  maxBufferSize: MAX_STDIO_BUFFER_BYTES,
});

serveStdio(() => createStudioMcpServer(), {
  legacy: "serve",
  transport,
});
