// SPDX-License-Identifier: GPL-2.0-only
export const config = {
  runtime: "edge",
};

const UPSTREAM_BASE =
  "https://github.com/pithings/unkernel/releases/download/v0.3.0-261202-b033dc7";

const ALLOWED_FILES = new Set(["distros.json", "debian.erofs", "alpine.erofs"]);

function isAllowedDistroRedirect(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "github.com" || host.endsWith(".githubusercontent.com");
  } catch {
    return false;
  }
}

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, If-None-Match, If-Modified-Since",
    "Access-Control-Expose-Headers":
      "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  };
}

export default async function handler(req) {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: corsHeaders(),
    });
  }

  const url = new URL(req.url);
  const queryFile = url.searchParams.get("__file");
  const rawFile = (queryFile || url.pathname.replace(/^\/api\/distro\/+/, "")).split("/")[0];
  if (!ALLOWED_FILES.has(rawFile)) {
    return new Response("Not Found", { status: 404, headers: corsHeaders() });
  }

  const upstreamHeaders = new Headers();
  const range = req.headers.get("range");
  if (range && /^bytes=\d*-\d*$/i.test(range.trim())) {
    upstreamHeaders.set("Range", range.trim());
  }

  async function fetchRangePreservingRedirects(startUrl) {
    let target = startUrl;
    for (let hop = 0; hop < 5; hop++) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 20000);
      let resp;
      try {
        resp = await fetch(target, {
          method: req.method,
          headers: upstreamHeaders,
          redirect: "manual",
          signal: ac.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get("location");
        await resp.body?.cancel().catch(() => {});
        if (!loc) return resp;
        const nextUrl = new URL(loc, target).toString();
        if (!isAllowedDistroRedirect(nextUrl)) {
          throw new Error("Blocked redirect target");
        }
        target = nextUrl;
        continue;
      }
      return resp;
    }
    throw new Error("Too many redirects");
  }

  let upstream;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        upstream = await fetchRangePreservingRedirects(`${UPSTREAM_BASE}/${rawFile}`);
        if (upstream.status >= 500 && upstream.status < 600 && attempt === 0) {
          await upstream.body?.cancel().catch(() => {});
          continue;
        }
        break;
      } catch (err) {
        if (attempt === 1) throw err;
      }
    }
  } catch {
    return new Response("Upstream distro proxy error", {
      status: 502,
      headers: corsHeaders({ "Cache-Control": "no-store" }),
    });
  }

  const respHeaders = new Headers(corsHeaders());
  for (const key of [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
  ]) {
    const val = upstream.headers.get(key);
    if (val) respHeaders.set(key, val);
  }
  if (!respHeaders.has("accept-ranges") && rawFile.endsWith(".erofs")) {
    respHeaders.set("Accept-Ranges", "bytes");
  }
  respHeaders.set("Vary", "Range");
  respHeaders.set(
    "Cache-Control",
    rawFile.endsWith(".erofs") ? "public, max-age=3600" : "private, no-cache",
  );

  const isNullBody =
    req.method === "HEAD" ||
    upstream.status === 204 ||
    upstream.status === 205 ||
    upstream.status === 304;

  return new Response(isNullBody ? null : upstream.body, {
    status: upstream.status,
    headers: respHeaders,
  });
}
