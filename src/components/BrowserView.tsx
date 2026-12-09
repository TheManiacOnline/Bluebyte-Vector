// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, Globe, RefreshCw, Server } from "lucide-react";
import { useStore } from "../os/store";
import { ensurePreviewServiceWorker, previewUrl, swReadyAtom } from "../os/preview";
import { metricsAtom } from "../os/stats";
import { bootPhaseAtom, runInGuestTerminal } from "../os/kernel";

export function BrowserView({ initialPort = 8080 }: { initialPort?: number }) {
  const swReady = useStore(swReadyAtom);
  const metrics = useStore(metricsAtom);
  const phase = useStore(bootPhaseAtom);

  const [port, setPort] = useState<number>(initialPort);
  const [path, setPath] = useState<string>("/");
  const [inputUrl, setInputUrl] = useState<string>(`127.0.0.1:${initialPort}/`);
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    void ensurePreviewServiceWorker();
  }, []);

  useEffect(() => {
    setPort(initialPort);
    setPath("/");
    setInputUrl(`127.0.0.1:${initialPort}/`);
    setReloadSeq((n) => n + 1);
  }, [initialPort]);

  const navigate = (nextPort: number, nextPath = "/") => {
    const cleanPath = nextPath.startsWith("/") ? nextPath : `/${nextPath}`;
    setPort(nextPort);
    setPath(cleanPath);
    setInputUrl(`127.0.0.1:${nextPort}${cleanPath}`);
    setReloadSeq((n) => n + 1);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputUrl.trim().replace(/^https?:\/\//i, "").replace(/^(localhost|127\.0\.0\.1)/i, "");
    const m = raw.match(/^:?(\d+)(\/.*)?$/);
    if (m) {
      navigate(Number(m[1]), m[2] || "/");
    } else if (/^\d+$/.test(raw)) {
      navigate(Number(raw), "/");
    } else {
      navigate(port, raw.startsWith("/") ? raw : `/${raw}`);
    }
  };

  const targetSrc = `${previewUrl(port, path)}${path.includes("?") ? "&" : "?"}_bb=${reloadSeq}`;
  const isListening = metrics.ports.some((p) => p.port === port);

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bb-surface-solid)] text-[var(--bb-fg)]">
      {/* Toolbar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-b border-[var(--bb-border)] px-2.5 py-2"
      >
        <button
          type="button"
          onClick={() => setReloadSeq((n) => n + 1)}
          className="rounded-md p-1.5 text-[var(--bb-fg-muted)] hover:bg-white/[0.08] hover:text-[var(--bb-fg)]"
          title="Reload"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>

        <div className="flex flex-1 items-center gap-2 rounded-lg border border-[var(--bb-border)] bg-black/25 px-2.5 py-1 text-xs">
          <Globe className="h-3.5 w-3.5 text-blue-400" />
          <input
            value={inputUrl}
            onChange={(e) => setInputUrl(e.target.value)}
            className="w-full bg-transparent font-mono text-xs text-[var(--bb-fg)] outline-none"
            placeholder="127.0.0.1:8080/"
          />
          <button
            type="submit"
            className="rounded p-0.5 text-[var(--bb-fg-muted)] hover:text-[var(--bb-fg)]"
            title="Go"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate(port, path)}
          disabled={!swReady}
          className="rounded-md p-1.5 text-[var(--bb-fg-muted)] hover:bg-white/[0.08] hover:text-[var(--bb-fg)] disabled:opacity-40"
          title="Service Worker route active"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </form>

      {/* Active Guest Ports Bar */}
      {metrics.ports.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--bb-border)] bg-black/15 px-3 py-1 text-[11px]">
          <span className="text-[var(--bb-fg-dim)]">Active:</span>
          {metrics.ports.map((p) => (
            <button
              key={p.port}
              onClick={() => navigate(p.port, "/")}
              className={`rounded-md border px-2 py-0.5 font-mono tabular-nums transition-colors ${
                p.port === port
                  ? "border-blue-500/40 bg-[var(--bb-accent-soft)] text-blue-400"
                  : "border-[var(--bb-border)] text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
              }`}
            >
              :{p.port}
            </button>
          ))}
        </div>
      )}

      {/* Viewport */}
      <div className="relative min-h-0 flex-1 bg-white">
        {!swReady ? (
          <div className="flex h-full items-center justify-center bg-[var(--bb-surface-solid)] text-xs text-[var(--bb-fg-muted)]">
            Registering /vm/ service worker bridge…
          </div>
        ) : !isListening ? (
          <div className="flex h-full flex-col items-center justify-center bg-[var(--bb-surface-solid)] px-6 text-center text-[var(--bb-fg)]">
            <Server className="h-9 w-9 text-blue-400/80" />
            <div className="mt-3 text-sm font-semibold">Nothing listening on 127.0.0.1:{port}</div>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--bb-fg-muted)]">
              Start any HTTP or WebSocket server inside Linux on port {port} and refresh to preview
              it natively through <code className="font-mono">vm.fetch()</code>.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                disabled={phase !== "ready"}
                onClick={() =>
                  void runInGuestTerminal(
                    "python3 -m http.server 8080 --directory /mnt/bluebyte || (command -v busybox >/dev/null 2>&1 && busybox httpd -f -v -p 8080 -h /mnt/bluebyte)",
                    "http:8080",
                  )
                }
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                Serve /mnt/bluebyte on :8080
              </button>
              <button
                onClick={() => setReloadSeq((n) => n + 1)}
                className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-xs hover:bg-white/[0.08]"
              >
                Retry Connection
              </button>
            </div>
          </div>
        ) : (
          <iframe
            key={`${port}-${path}-${reloadSeq}`}
            src={targetSrc}
            title={`Guest 127.0.0.1:${port}`}
            className="h-full w-full border-0 bg-white"
          />
        )}
      </div>
    </div>
  );
}
