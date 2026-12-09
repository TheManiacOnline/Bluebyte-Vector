// SPDX-License-Identifier: GPL-2.0-only
/* Injected into guest HTML previews so WebSockets route back through postMessage -> vm.connect() */
(() => {
  if (window.__vmWsPatched) return;
  window.__vmWsPatched = true;

  const script = document.currentScript;
  const vmId = script?.getAttribute("data-vm") || "";
  const defaultPort = Number(script?.getAttribute("data-port") || "80");
  const NativeWS = window.WebSocket;
  const sockets = new Map();
  let nextWsId = 1;

  window.addEventListener("message", (ev) => {
    if (ev.origin !== window.location.origin || ev.source !== window.parent) return;
    const d = ev.data;
    if (!d || typeof d !== "object") return;
    const ws = sockets.get(d.id);
    if (!ws) return;
    if (d.type === "vm-ws-open") {
      ws._onOpen(d.protocol || "");
    } else if (d.type === "vm-ws-msg") {
      ws._onMessage(d.data);
    } else if (d.type === "vm-ws-close") {
      ws._onClose(d.code || 1000, d.reason || "", !!d.wasClean);
      sockets.delete(d.id);
    } else if (d.type === "vm-ws-err") {
      ws._onError();
    }
  });

  class GuestWebSocket extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    CONNECTING = 0;
    OPEN = 1;
    CLOSING = 2;
    CLOSED = 3;

    constructor(url, protocols) {
      super();
      let parsed;
      try {
        parsed = new URL(String(url), window.location.href);
      } catch {
        throw new DOMException("Failed to construct 'WebSocket': The URL is invalid.", "SyntaxError");
      }

      const isSameGuest = parsed.origin === window.location.origin;
      if (!isSameGuest && parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
        return new NativeWS(url, protocols);
      }

      this.url = parsed.href;
      this.readyState = 0;
      this.bufferedAmount = 0;
      this.extensions = "";
      this.protocol = "";
      this.binaryType = "blob";
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;

      let port = defaultPort;
      let path = parsed.pathname + parsed.search;
      const prefix = `/vm/${vmId}/`;
      if (parsed.pathname.startsWith(prefix)) {
        const rest = parsed.pathname.slice(prefix.length);
        const s = rest.indexOf("/");
        const p = Number(s < 0 ? rest : rest.slice(0, s));
        if (p > 0) port = p;
        path = (s < 0 ? "/" : "/" + rest.slice(s + 1)) + parsed.search;
      } else if (parsed.port) {
        port = Number(parsed.port);
      }

      this._id = nextWsId++;
      sockets.set(this._id, this);
      window.parent.postMessage(
        {
          type: "vm-ws-connect",
          id: this._id,
          vmId,
          port,
          path,
          protocols: Array.isArray(protocols) ? protocols : protocols ? [protocols] : [],
        },
        window.location.origin,
      );
    }

    send(data) {
      if (this.readyState !== 1) throw new DOMException("WebSocket is not open", "InvalidStateError");
      window.parent.postMessage({ type: "vm-ws-send", id: this._id, data }, window.location.origin);
    }

    close(code = 1000, reason = "") {
      if (this.readyState >= 2) return;
      this.readyState = 2;
      window.parent.postMessage({ type: "vm-ws-close", id: this._id, code, reason }, window.location.origin);
    }

    _onOpen(proto) {
      this.readyState = 1;
      this.protocol = proto;
      const ev = new Event("open");
      this.onopen?.(ev);
      this.dispatchEvent(ev);
    }

    _onMessage(data) {
      let out = data;
      if (data instanceof Uint8Array || data instanceof ArrayBuffer) {
        const ab = data instanceof Uint8Array ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data;
        out = this.binaryType === "arraybuffer" ? ab : new Blob([ab]);
      }
      const ev = new MessageEvent("message", { data: out });
      this.onmessage?.(ev);
      this.dispatchEvent(ev);
    }

    _onError() {
      const ev = new Event("error");
      this.onerror?.(ev);
      this.dispatchEvent(ev);
    }

    _onClose(code, reason, wasClean) {
      this.readyState = 3;
      const ev = new CloseEvent("close", { code, reason, wasClean });
      this.onclose?.(ev);
      this.dispatchEvent(ev);
    }
  }

  window.WebSocket = GuestWebSocket;
})();
