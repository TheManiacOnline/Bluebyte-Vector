// SPDX-License-Identifier: GPL-2.0-only
/* Service worker for guest localhost HTTP previews under /vm/<id>/<port>/ */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const PREFIX = "/vm/";
const CONTROL = "/__vm/";
const MAX_PREVIEW_BYTES = 16 << 20;

const STRIP_REQ = new Set([
  "host",
  "connection",
  "keep-alive",
  "upgrade",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
]);

const clients = new Map();
const pending = new Map();
let nextId = 1;

self.addEventListener("message", (ev) => {
  const d = ev.data;
  if (!d) return;
  if (d.type === "vm-register" && d.vmId && ev.ports[0]) {
    const port = ev.ports[0];
    clients.set(d.vmId, port);
    port.onmessage = onReply;
    port.start();
    if (d.ack) {
      ev.source?.postMessage({ type: "vm-registered", vmId: d.vmId, ack: d.ack });
    }
  } else if (d.type === "vm-res" && pending.has(d.id)) {
    onReply(ev);
  }
});

function onReply(ev) {
  const d = ev.data;
  if (!d || d.type !== "vm-res") return;
  const p = pending.get(d.id);
  if (!p) return;
  pending.delete(d.id);
  clearTimeout(p.timer);
  if (d.error) p.reject(new Error(d.error));
  else p.resolve(d);
}

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin) return;
  if (u.pathname.startsWith(CONTROL)) {
    e.respondWith(handleControl(u, e.request));
    return;
  }
  if (!u.pathname.startsWith(PREFIX)) return;

  const rest = u.pathname.slice(PREFIX.length);
  const slash = rest.indexOf("/");
  const vmId = slash < 0 ? rest : rest.slice(0, slash);
  const tail = slash < 0 ? "" : rest.slice(slash + 1);
  const slash2 = tail.indexOf("/");
  const portStr = slash2 < 0 ? tail : tail.slice(0, slash2);
  const port = Number(portStr);
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(vmId) || !Number.isInteger(port) || port < 1 || port > 65535) return;

  if (slash2 < 0) {
    e.respondWith(Response.redirect(`${PREFIX}${vmId}/${port}/${u.search}`, 302));
    return;
  }

  const targetPath = "/" + tail.slice(slash2 + 1) + u.search;
  e.respondWith(forward(vmId, port, targetPath, e.request));
});

async function handleControl(u, req) {
  const rest = u.pathname.slice(CONTROL.length);
  const slash = rest.indexOf("/");
  const kind = slash < 0 ? rest : rest.slice(0, slash);
  const tail = slash < 0 ? "" : rest.slice(slash + 1);
  if (kind === "probe") {
    return Response.json({ ok: true, clients: [...clients.keys()] });
  }
  if (kind === "probe-vm") {
    return Response.json({ registered: clients.has(tail) });
  }
  if (kind === "fetch") {
    const s = tail.indexOf("/");
    const vmId = s < 0 ? "" : tail.slice(0, s);
    const port = Number(s < 0 ? "" : tail.slice(s + 1).split("/")[0]);
    const path = u.searchParams.get("path") || "/";
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(vmId) || !Number.isInteger(port) || port < 1 || port > 65535) {
      return new Response("bad fetch", { status: 400 });
    }
    return forward(vmId, port, path, req);
  }
  return new Response("unknown", { status: 404 });
}

async function forward(vmId, port, targetPath, req) {
  const client = clients.get(vmId);
  if (!client) {
    return new Response("BlueByte VM offline", {
      status: 503,
      headers: { "content-type": "text/plain" },
    });
  }

  const id = nextId++;
  const headers = [];
  for (const [k, v] of req.headers) {
    const lk = k.toLowerCase();
    if (STRIP_REQ.has(lk) || lk.startsWith("sec-")) continue;
    headers.push([k, v]);
  }
  if (req.method === "GET" || req.method === "HEAD") {
    headers.push(["accept-encoding", "identity"]);
  }

  let body = null;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const ab = await req.arrayBuffer();
    if (ab.byteLength > MAX_PREVIEW_BYTES) {
      return new Response("request too large", { status: 413 });
    }
    if (ab.byteLength) body = new Uint8Array(ab);
  }

  let res;
  try {
    res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("timeout"));
      }, 30_000);
      pending.set(id, { resolve, reject, timer });
      const msg = {
        type: "vm-req",
        id,
        vmId,
        port,
        method: req.method,
        path: targetPath,
        headers,
        body,
      };
      if (body) client.postMessage(msg, [body.buffer]);
      else client.postMessage(msg);
    });
  } catch (err) {
    return new Response(`Guest request failed: ${err?.message ?? err}`, {
      status: 502,
      headers: { "content-type": "text/plain" },
    });
  }

  const outHeaders = new Headers();
  for (const [k, v] of res.headers || []) {
    try {
      const lk = String(k).toLowerCase();
      if (lk === "content-length" || lk === "transfer-encoding" || lk === "connection") {
        continue;
      }
      outHeaders.append(k, v);
    } catch {
      // ignore invalid header
    }
  }

  if (req.destination === "document" || req.mode === "navigate") {
    const ct = (outHeaders.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html") && res.body) {
      let html = new TextDecoder().decode(res.body);
      const inject = `<script src="/vm-ws.js" data-vm="${vmId}" data-port="${port}"></script>`;
      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${inject}`);
      } else {
        html = `${inject}\n${html}`;
      }
      outHeaders.set("cross-origin-embedder-policy", "credentialless");
      outHeaders.set("cross-origin-opener-policy", "same-origin");
      return new Response(html, {
        status: res.status || 200,
        statusText: res.statusText || "",
        headers: outHeaders,
      });
    }
  }

  const noBody = res.status === 204 || res.status === 205 || res.status === 304 || req.method === "HEAD";
  return new Response(noBody ? null : res.body, {
    status: res.status || 200,
    statusText: res.statusText || "",
    headers: outHeaders,
  });
}
