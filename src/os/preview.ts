// SPDX-License-Identifier: GPL-2.0-only
import type { KernelHandle } from "unkernel/web";
import { atom } from "./store";

export const VM_PREVIEW_ID = "bluebyte";

export const swReadyAtom = atom<boolean>(false);

let swRegistered = false;
let swChannelPort: MessagePort | null = null;
let currentVm: KernelHandle | null = null;
const guestSockets = new Map<number, { sock: Awaited<ReturnType<KernelHandle["connect"]>>; writer: WritableStreamDefaultWriter<Uint8Array>; closed: boolean }>();

export function setPreviewKernel(vm: KernelHandle | null): void {
  currentVm = vm;
  for (const [, entry] of guestSockets) {
    entry.closed = true;
    try {
      entry.sock.close();
    } catch {
      // ignore
    }
  }
  guestSockets.clear();
}

export function previewUrl(port: number, path = "/"): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `/vm/${VM_PREVIEW_ID}/${port}${cleanPath}`;
}

export async function ensurePreviewServiceWorker(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }
  if (swRegistered && swChannelPort) return true;

  try {
    const reg = await navigator.serviceWorker.register("/vm-sw.js", { scope: "/vm/" });
    const target = reg.active || reg.waiting || reg.installing;
    if (!target) return false;

    if (target.state !== "activated") {
      await new Promise<void>((resolve) => {
        const done = () => {
          target.removeEventListener("statechange", onChange);
          resolve();
        };
        const onChange = () => {
          if (target.state === "activated") done();
        };
        target.addEventListener("statechange", onChange);
        window.setTimeout(done, 2500);
      });
    }

    const active = reg.active || navigator.serviceWorker.controller;
    if (!active) return false;

    const chan = new MessageChannel();
    swChannelPort = chan.port1;
    chan.port1.onmessage = (ev) => {
      void handleSwRequest(ev.data);
    };
    chan.port1.start();

    active.postMessage(
      { type: "vm-register", vmId: VM_PREVIEW_ID, ack: 1 },
      [chan.port2],
    );

    swRegistered = true;
    swReadyAtom.set(true);
    return true;
  } catch {
    return false;
  }
}

async function handleSwRequest(d: {
  type: string;
  id: number;
  port: number;
  method: string;
  path: string;
  headers: Array<[string, string]>;
  body: Uint8Array | null;
}): Promise<void> {
  if (!d || d.type !== "vm-req" || !swChannelPort) return;
  if (!currentVm) {
    swChannelPort.postMessage({ type: "vm-res", id: d.id, error: "Guest kernel offline" });
    return;
  }

  try {
    const url = `http://127.0.0.1:${d.port}${d.path || "/"}`;
    const headers = new Headers(d.headers || []);
    const init: RequestInit = { method: d.method, headers };
    if (d.body && d.method !== "GET" && d.method !== "HEAD") {
      init.body = d.body.slice().buffer;
    }

    const res = await currentVm.fetch(url, init);
    const outHeaders: Array<[string, string]> = [];
    res.headers.forEach((v, k) => outHeaders.push([k, v]));
    const ab = await res.arrayBuffer();
    const body = ab.byteLength ? new Uint8Array(ab) : new Uint8Array(0);
    swChannelPort.postMessage(
      {
        type: "vm-res",
        id: d.id,
        status: res.status,
        statusText: res.statusText,
        headers: outHeaders,
        body,
      },
      [body.buffer],
    );
  } catch (err) {
    swChannelPort.postMessage({
      type: "vm-res",
      id: d.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

if (typeof window !== "undefined") {
  const MAX_WS_MSG_BYTES = 8 * 1024 * 1024;
  window.addEventListener("message", (ev) => {
    if (ev.origin !== window.location.origin) return;
    const d = ev.data;
    if (!d || typeof d !== "object" || d.vmId !== VM_PREVIEW_ID) return;
    const source = ev.source as Window | null;
    if (!source) return;
    const targetOrigin = window.location.origin;

    if (d.type === "vm-ws-connect") {
      const port = Number(d.port);
      if (!currentVm || !Number.isInteger(port) || port < 1 || port > 65535) {
        source.postMessage({ type: "vm-ws-err", id: d.id }, targetOrigin);
        return;
      }
      void (async () => {
        try {
          const sock = await currentVm!.connect(port);
          const writer = sock.writable.getWriter();
          const entry = { sock, writer, closed: false };
          guestSockets.set(d.id, entry);
          source.postMessage({ type: "vm-ws-open", id: d.id, protocol: "" }, targetOrigin);

          const reader = sock.readable.getReader();
          while (!entry.closed) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) {
              source.postMessage({ type: "vm-ws-msg", id: d.id, data: value }, targetOrigin);
            }
          }
          if (!entry.closed) {
            entry.closed = true;
            guestSockets.delete(d.id);
            source.postMessage({ type: "vm-ws-close", id: d.id, code: 1000, wasClean: true }, targetOrigin);
          }
        } catch {
          guestSockets.delete(d.id);
          source.postMessage({ type: "vm-ws-err", id: d.id }, targetOrigin);
        }
      })();
    } else if (d.type === "vm-ws-send") {
      const entry = guestSockets.get(d.id);
      if (!entry || entry.closed) return;
      let bytes: Uint8Array | null = null;
      if (d.data instanceof Uint8Array) {
        bytes = d.data;
      } else if (typeof d.data === "string") {
        bytes = new TextEncoder().encode(d.data);
      } else if (d.data instanceof ArrayBuffer) {
        bytes = new Uint8Array(d.data);
      }
      if (!bytes || bytes.byteLength > MAX_WS_MSG_BYTES) return;
      void entry.writer.write(bytes).catch(() => {});
    } else if (d.type === "vm-ws-close") {
      const entry = guestSockets.get(d.id);
      if (!entry) return;
      entry.closed = true;
      guestSockets.delete(d.id);
      try {
        entry.sock.close();
      } catch {
        // ignore
      }
    }
  });
}
