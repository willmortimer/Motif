import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect } from "vite";

const SERVICE_ORIGIN = "http://127.0.0.1:4781";

export function createMotifServiceProxy(
  targetOrigin: string = SERVICE_ORIGIN,
): Connect.NextHandleFunction {
  const target = new URL(targetOrigin);

  return (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    const url = req.url ?? "";
    if (!url.startsWith("/api/v1")) {
      next();
      return;
    }

    const proxyReq = http.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: url,
        method: req.method,
        headers: {
          ...req.headers,
          host: target.host,
        },
      },
      (proxyRes) => {
        res.statusCode = proxyRes.statusCode ?? 502;
        const headers = proxyRes.headers;
        for (const [name, value] of Object.entries(headers)) {
          if (value !== undefined) {
            res.setHeader(name, value);
          }
        }
        proxyRes.pipe(res);
      },
    );

    proxyReq.on("error", () => {
      if (!res.headersSent) {
        res.statusCode = 502;
        res.end("Motif service unreachable");
      }
    });

    req.pipe(proxyReq);
  };
}