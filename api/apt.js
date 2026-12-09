// SPDX-License-Identifier: GPL-2.0-only
export const config = {
  runtime: "edge",
};

const ALLOWED_APT_HOSTS = new Map([
  ["deb.debian.org", "https://deb.debian.org"],
  ["security.debian.org", "https://security.debian.org"],
  ["dl-cdn.alpinelinux.org", "https://dl-cdn.alpinelinux.org"],
]);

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

function isAllowedAptRedirect(urlStr) {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".localhost")) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return false;
    return ALLOWED_APT_REDIRECT_SUFFIXES.some((s) =>
      s.startsWith(".") ? host.endsWith(s) : host === s,
    );
  } catch {
    return false;
  }
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, If-None-Match, If-Modified-Since",
    "Access-Control-Expose-Headers":
      "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified",
    "X-Content-Type-Options": "nosniff",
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
  const queryPath = url.searchParams.get("__path");
  const rel = (queryPath || url.pathname.replace(/^\/api\/apt\/+/, "")).replace(/^\/+/, "");
  const slashIdx = rel.indexOf("/");
  if (slashIdx <= 0) {
    return new Response("Bad APT Proxy Path", {
      status: 400,
      headers: corsHeaders(),
    });
  }

  const host = rel.slice(0, slashIdx);
  const upstreamBase = ALLOWED_APT_HOSTS.get(host);
  if (!upstreamBase) {
    return new Response("Forbidden APT Mirror", {
      status: 403,
      headers: corsHeaders(),
    });
  }

  const subPath = rel.slice(slashIdx);
  let decodedSubPath = subPath;
  try {
    decodedSubPath = decodeURIComponent(subPath);
  } catch {
    return new Response("Invalid Path", { status: 400, headers: corsHeaders() });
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
    return new Response("Invalid Path", { status: 400, headers: corsHeaders() });
  }

  const forwardParams = new URLSearchParams(url.searchParams);
  forwardParams.delete("__path");
  const forwardSearch = forwardParams.toString();

  let targetUrl;
  try {
    const parsed = new URL(`${subPath}${forwardSearch ? `?${forwardSearch}` : ""}`, upstreamBase);
    if (parsed.origin !== upstreamBase) {
      return new Response("Invalid Path", { status: 400, headers: corsHeaders() });
    }
    targetUrl = parsed.toString();
  } catch {
    return new Response("Invalid Path", { status: 400, headers: corsHeaders() });
  }

  const upstreamHeaders = new Headers();
  const range = req.headers.get("range");
  if (range && /^bytes=\d*-\d*$/i.test(range.trim())) {
    upstreamHeaders.set("Range", range.trim());
  }
  const ifNoneMatch = req.headers.get("if-none-match");
  if (ifNoneMatch) upstreamHeaders.set("If-None-Match", ifNoneMatch);
  const ifModifiedSince = req.headers.get("if-modified-since");
  if (ifModifiedSince) upstreamHeaders.set("If-Modified-Since", ifModifiedSince);

  let upstream;
  try {
    let target = targetUrl;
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
        if (!loc) {
          upstream = resp;
          break;
        }
        const nextUrl = new URL(loc, target).toString();
        if (!isAllowedAptRedirect(nextUrl)) {
          return new Response("Blocked APT redirect", { status: 502, headers: corsHeaders() });
        }
        target = nextUrl;
        continue;
      }
      upstream = resp;
      break;
    }
    if (!upstream) {
      throw new Error("Too many redirects");
    }
  } catch {
    return new Response("Upstream APT proxy error", {
      status: 502,
      headers: corsHeaders(),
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
    "cache-control",
  ]) {
    const val = upstream.headers.get(key);
    if (val) respHeaders.set(key, val);
  }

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
