// SPDX-License-Identifier: GPL-2.0-only
import dns from "dns";
import express from "express";
import fs from "fs";
import http from "http";
import net from "net";
import path from "path";
import { Readable } from "stream";
import { fileURLToPath } from "url";
import { attachWispServer, isBlockedHostOrIp } from "./server/wisp";

// Prefer IPv4 DNS results first so outbound fetches/Wisp never stall on unrouted IPv6
dns.setDefaultResultOrder("ipv4first");

const DISTRO_UPSTREAM_BASE =
  "https://github.com/pithings/unkernel/releases/download/v0.3.0-261202-b033dc7";

const ALLOWED_DISTRO_FILES = new Set(["distros.json", "debian.erofs", "alpine.erofs"]);

const ALLOWED_APT_HOSTS = new Map([
  ["deb.debian.org", "https://deb.debian.org"],
  ["security.debian.org", "https://security.debian.org"],
  ["dl-cdn.alpinelinux.org", "https://dl-cdn.alpinelinux.org"],
]);

const ALLOWED_DISTRO_REDIRECT_SUFFIXES = ["github.com", ".githubusercontent.com"];
const ALLOWED_APT_REDIRECT_SUFFIXES = [
  "deb.debian.org",
  "security.debian.org",
  "dl-cdn.alpinelinux.org",
  ".debian.org",
  ".alpinelinux.org",
  ".fastly.net",
  ".cloudfront.net",
  ".cdn.cloudflare.net",
];

function isAllowedRedirectTarget(urlStr: string, suffixes: string[]): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || net.isIP(host) !== 0 || isBlockedHostOrIp(host)) return false;
    return suffixes.some((s) => (s.startsWith(".") ? host.endsWith(s) : host === s));
  } catch {
    return false;
  }
}

function setCorsHeaders(res: express.Response) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, If-Range, If-None-Match, If-Modified-Since");
  res.setHeader(
    "Access-Control-Expose-Headers",
    "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
  );
}

async function fetchWithSafeRedirectsAndTimeout(
  startUrl: string,
  init: RequestInit,
  allowedSuffixes: string[],
  externalSignal: AbortSignal,
): Promise<Response> {
  let target = startUrl;
  for (let hop = 0; hop < 5; hop++) {
    const hopAc = new AbortController();
    const onExternalAbort = () => hopAc.abort();
    if (externalSignal.aborted) {
      throw Object.assign(new Error("Aborted"), { name: "AbortError" });
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    // Abort only if initial response headers stall (>20s); clear once headers arrive so large streams succeed
    const headersTimer = setTimeout(() => hopAc.abort(), 20_000);
    let resp: Response;
    try {
      resp = await fetch(target, {
        ...init,
        redirect: "manual",
        signal: hopAc.signal,
      });
    } finally {
      clearTimeout(headersTimer);
      externalSignal.removeEventListener("abort", onExternalAbort);
    }

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get("location");
      await resp.body?.cancel().catch(() => {});
      if (!loc) return resp;
      const nextUrl = new URL(loc, target).toString();
      if (!isAllowedRedirectTarget(nextUrl, allowedSuffixes)) {
        throw new Error("Blocked upstream redirect target");
      }
      target = nextUrl;
      continue;
    }
    return resp;
  }
  throw new Error("Too many upstream redirects");
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  allowedSuffixes: string[],
  externalSignal: AbortSignal,
  attempts = 3,
): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const resp = await fetchWithSafeRedirectsAndTimeout(url, init, allowedSuffixes, externalSignal);
      if (resp.status >= 500 && resp.status < 600 && i < attempts - 1) {
        await resp.body?.cancel().catch(() => {});
        await new Promise((r) => setTimeout(r, 150 * (i + 1)));
        continue;
      }
      return resp;
    } catch (err) {
      if (externalSignal.aborted || (err as Error)?.name === "AbortError" || i >= attempts - 1) {
        throw err;
      }
      lastErr = err;
      await new Promise((r) => setTimeout(r, 150 * (i + 1)));
    }
  }
  throw lastErr;
}

async function streamUpstreamResponse(
  req: express.Request,
  res: express.Response,
  targetUrl: string,
  allowedSuffixes: string[],
  extraHeaders: Record<string, string> = {},
  opts: { forwardConditionals?: boolean } = {},
) {
  const ac = new AbortController();
  let nodeStream: Readable | null = null;
  const cleanup = () => {
    if (!res.writableEnded) {
      ac.abort();
      nodeStream?.destroy();
    }
  };
  res.on("close", cleanup);
  res.on("error", cleanup);

  const headers = new Headers();
  const range = req.headers.range;
  if (typeof range === "string" && /^bytes=\d*-\d*$/i.test(range.trim())) {
    headers.set("Range", range.trim());
  }
  if (opts.forwardConditionals !== false) {
    if (typeof req.headers["if-none-match"] === "string") {
      headers.set("If-None-Match", req.headers["if-none-match"]);
    }
    if (typeof req.headers["if-modified-since"] === "string") {
      headers.set("If-Modified-Since", req.headers["if-modified-since"]);
    }
  }

  const upstream = await fetchWithRetry(
    targetUrl,
    {
      method: req.method,
      headers,
    },
    allowedSuffixes,
    ac.signal,
  );

  if (res.destroyed || res.writableEnded) {
    await upstream.body?.cancel().catch(() => {});
    return;
  }

  setCorsHeaders(res);
  res.status(upstream.status);

  for (const key of [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
  ]) {
    const val = upstream.headers.get(key);
    if (val) res.setHeader(key, val);
  }
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }

  if (req.method === "HEAD" || !upstream.body || upstream.status === 204 || upstream.status === 304) {
    res.end();
    return;
  }

  nodeStream = Readable.fromWeb(
    upstream.body as Parameters<typeof Readable.fromWeb>[0],
  );
  nodeStream.on("error", (err) => {
    if (!res.destroyed) res.destroy(err);
  });
  nodeStream.pipe(res);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const distPath = path.join(process.cwd(), "dist");
  let entryBase = "";
  try {
    const resolvedEntry = import.meta.url
      ? fileURLToPath(import.meta.url)
      : process.argv[1] || (typeof __filename === "string" ? __filename : "");
    entryBase = path.basename(resolvedEntry);
  } catch {
    entryBase = path.basename(process.argv[1] || "");
  }
  const envNameKey = "NODE_" + "ENV";
  const runtimeNodeEnv = process.env[envNameKey];
  const isCompiledBundle = entryBase === "server.js" || entryBase === "server.cjs";
  const isProd =
    runtimeNodeEnv === "production" ||
    (isCompiledBundle && fs.existsSync(path.join(distPath, "index.html")));

  app.disable("x-powered-by");

  // COOP / COEP for SharedArrayBuffer & SMP WebAssembly workers + baseline headers
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (!req.path.startsWith("/api/")) {
      res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      res.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
    }
    if (req.path === "/vm-sw.js" || req.path === "/vm-ws.js") {
      res.setHeader("Cache-Control", "no-cache");
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    setCorsHeaders(res);
    const runtimeName = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined" ? "bun" : "node";
    res.json({
      ok: true,
      wisp: true,
      runtime: runtimeName,
      mode: isProd ? "production" : "development",
    });
  });

  // Same-origin Range proxy for pithings/unkernel distro images
  app.options("/api/distro/:file", (_req, res) => {
    setCorsHeaders(res);
    res.status(204).end();
  });

  app.all("/api/distro/:file", async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      setCorsHeaders(res);
      res.status(405).send("Method Not Allowed");
      return;
    }
    const file = String(req.params.file || "");
    if (!ALLOWED_DISTRO_FILES.has(file)) {
      setCorsHeaders(res);
      res.status(404).send("Distro image not found");
      return;
    }
    try {
      await streamUpstreamResponse(
        req,
        res,
        `${DISTRO_UPSTREAM_BASE}/${file}`,
        ALLOWED_DISTRO_REDIRECT_SUFFIXES,
        {
          "Accept-Ranges": file.endsWith(".erofs") ? "bytes" : "none",
          "Vary": "Range",
          "Cache-Control": file.endsWith(".erofs") ? "public, max-age=3600" : "private, no-cache",
        },
        { forwardConditionals: false },
      );
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setCorsHeaders(res);
        if (!res.headersSent) res.status(502).send("Upstream distro proxy error");
        else if (!res.destroyed) res.destroy(err as Error);
      }
    }
  });

  // Same-origin HTTP proxy for Alpine & Debian repositories (unkernel fetchRoutes)
  app.use("/api/apt/:host", async (req, res) => {
    if (req.method === "OPTIONS") {
      setCorsHeaders(res);
      res.status(204).end();
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      setCorsHeaders(res);
      res.status(405).send("Method Not Allowed");
      return;
    }

    const host = String(req.params.host || "");
    const upstreamBase = ALLOWED_APT_HOSTS.get(host);
    if (!upstreamBase) {
      setCorsHeaders(res);
      res.status(403).send("Forbidden APT mirror host");
      return;
    }

    const subPath = req.url || "/";
    let decodedSubPath = subPath;
    try {
      decodedSubPath = decodeURIComponent(subPath);
    } catch {
      setCorsHeaders(res);
      res.status(400).send("Invalid APT path");
      return;
    }
    if (
      !subPath.startsWith("/") ||
      subPath.startsWith("//") ||
      /(^|\/)\.\.($|\/)/.test(subPath) ||
      /(^|\/)\.\.($|\/)/.test(decodedSubPath) ||
      subPath.includes("\\") ||
      decodedSubPath.includes("\\") ||
      /[\r\n\0]/.test(subPath) ||
      /[\r\n\0]/.test(decodedSubPath)
    ) {
      setCorsHeaders(res);
      res.status(400).send("Invalid APT path");
      return;
    }

    let targetUrl: string;
    try {
      const parsed = new URL(subPath, upstreamBase);
      if (parsed.origin !== upstreamBase) {
        setCorsHeaders(res);
        res.status(400).send("Invalid APT path");
        return;
      }
      targetUrl = parsed.toString();
    } catch {
      setCorsHeaders(res);
      res.status(400).send("Invalid APT path");
      return;
    }

    try {
      await streamUpstreamResponse(req, res, targetUrl, ALLOWED_APT_REDIRECT_SUFFIXES);
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        setCorsHeaders(res);
        if (!res.headersSent) res.status(502).send("Upstream APT proxy error");
        else if (!res.destroyed) res.destroy(err as Error);
      }
    }
  });

  const httpServer = http.createServer(app);
  attachWispServer(httpServer, "/wisp", {
    passThroughPaths: ["/__vite_hmr"],
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const hmrDisabled = process.env.DISABLE_HMR === "true";
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer, path: "/__vite_hmr" },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if ((req.method !== "GET" && req.method !== "HEAD") || req.path.startsWith("/vm/")) {
        next();
        return;
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    const runtimeLabel = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined" ? "Bun" : "Node";
    console.log(
      `BlueByte V (Vector) running on http://localhost:${PORT} [${isProd ? "production" : "development"}] (${runtimeLabel}, Wisp relay on /wisp/)`,
    );
  });
}

startServer();
