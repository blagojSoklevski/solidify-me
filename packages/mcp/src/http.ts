import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import express from "express";
import { createSolidifyMcpServer } from "./server.js";

export interface HttpServerOptions {
  host?: string;
  port?: number;
  /** When true, use stateful sessions with mcp-session-id. Default: false (stateless). */
  stateful?: boolean;
  path?: string;
}

type SessionRecord = {
  transport: StreamableHTTPServerTransport;
  lastActive: number;
};

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return undefined;
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return undefined;
  return JSON.parse(raw) as unknown;
}

/**
 * Start Streamable HTTP MCP transport.
 * - Stateless (default): one server+transport per POST — ideal for tool calls.
 * - Stateful: sessions keyed by `mcp-session-id` for resumable clients.
 */
export async function startHttpServer(
  options: HttpServerOptions = {},
): Promise<{ close: () => Promise<void>; url: string; port: number }> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 3847;
  const mcpPath = options.path ?? "/mcp";
  const stateful = options.stateful ?? false;

  const app = express();
  app.use(express.json({ limit: "4mb" }));

  const sessions = new Map<string, SessionRecord>();

  app.post(mcpPath, async (req, res) => {
    try {
      if (!stateful) {
        const server = createSolidifyMcpServer();
        // Omit sessionIdGenerator for stateless Streamable HTTP
        const transport = new StreamableHTTPServerTransport({});
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        res.on("close", () => {
          void transport.close();
          void server.close();
        });
        return;
      }

      const sessionIdHeader = req.header("mcp-session-id");
      const session = sessionIdHeader
        ? sessions.get(sessionIdHeader)
        : undefined;

      if (session) {
        session.lastActive = Date.now();
        await session.transport.handleRequest(req, res, req.body);
        return;
      }

      if (!sessionIdHeader && isInitializeRequest(req.body)) {
        const server = createSolidifyMcpServer();
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sessionId) => {
            sessions.set(sessionId, { transport, lastActive: Date.now() });
          },
        });
        transport.onclose = () => {
          const sid = transport.sessionId;
          if (sid) sessions.delete(sid);
        };
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      if (sessionIdHeader) {
        res.status(404).json({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Session not found" },
          id: null,
        });
        return;
      }

      res.status(400).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Bad Request: No valid session ID provided",
        },
        id: null,
      });
    } catch (error) {
      console.error("MCP HTTP error:", error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    }
  });

  app.get(mcpPath, async (req, res) => {
    if (!stateful) {
      methodNotAllowed(res);
      return;
    }
    const sessionId = req.header("mcp-session-id");
    const session = sessionId ? sessions.get(sessionId) : undefined;
    if (!session) {
      res.status(404).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "Session not found" },
        id: null,
      });
      return;
    }
    session.lastActive = Date.now();
    await session.transport.handleRequest(req, res);
  });

  app.delete(mcpPath, async (req, res) => {
    if (!stateful) {
      methodNotAllowed(res);
      return;
    }
    const sessionId = req.header("mcp-session-id");
    const session = sessionId ? sessions.get(sessionId) : undefined;
    if (!session) {
      res.status(404).end();
      return;
    }
    await session.transport.handleRequest(req, res);
    sessions.delete(sessionId!);
  });

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      server: "solidify-me",
      transport: "streamable-http",
      stateful,
      sessions: sessions.size,
    });
  });

  const httpServer = createServer(app);

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, host, () => resolve());
  });

  const address = httpServer.address();
  const boundPort =
    address && typeof address === "object" ? address.port : port;
  const url = `http://${host}:${boundPort}${mcpPath}`;
  console.error(`solidify-me MCP Streamable HTTP listening on ${url}`);

  return {
    url,
    port: boundPort,
    close: async () => {
      for (const session of sessions.values()) {
        await session.transport.close();
      }
      sessions.clear();
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

function methodNotAllowed(res: ServerResponse): void {
  res.writeHead(405, { "content-type": "application/json" }).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    }),
  );
}

/** Low-level helper for tests that need raw body parsing without express. */
export async function handleRawMcpPost(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const body = await readJsonBody(req);
  const server = createSolidifyMcpServer();
  const transport = new StreamableHTTPServerTransport({});
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
}
