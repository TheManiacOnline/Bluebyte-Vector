// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useState } from "react";
import { CheckCircle2, Package, Play } from "lucide-react";
import { distroIdAtom, getVm } from "../os/kernel";
import { CATALOG_APPS, launchCatalogApp, refreshInstalledApps } from "../os/apps";
import { closeWindow } from "../os/wm";

export function InstallerView({
  winId,
  pkgName,
  pkgTitle,
  pkgDesc,
}: {
  winId: string;
  pkgName?: string;
  pkgTitle?: string;
  pkgDesc?: string;
}) {
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [log, setLog] = useState<string>("");

  const startInstall = async () => {
    const vm = getVm();
    if (!vm || !pkgName) return;
    setStatus("running");
    setLog("");

    const isAlpine = distroIdAtom.get() === "alpine";
    const rawInstall = isAlpine
      ? `apk update && apk add ${pkgName}`
      : `apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ${pkgName}`;
    const cmd = `
LOCK="/tmp/.bb-pkg.lock"
TRIES=0
while ! mkdir "$LOCK" 2>/dev/null; do
  if [ "$TRIES" -eq 0 ]; then
    echo "Waiting for background package manager lock..."
  fi
  sleep 0.3
  TRIES=$((TRIES + 1))
  if [ "$TRIES" -ge 300 ]; then
    echo "Timed out waiting for /tmp/.bb-pkg.lock" >&2
    exit 1
  fi
done
trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT INT TERM
${rawInstall}
if [ -x /usr/bin/python3 ] && [ -f /usr/local/bin/python3 ] && grep -q "bb-auto-shim" /usr/local/bin/python3 2>/dev/null; then
  rm -f /usr/local/bin/python3
fi
`;

    try {
      const proc = await vm.spawn("/bin/sh", ["-c", cmd], {
        user: "root",
        cols: 84,
        rows: 22,
      });
      const dec = new TextDecoder();
      const reader = proc.output.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            const s = dec.decode(value, { stream: true });
            setLog((prev) => prev + s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ""));
          }
        }
      } finally {
        reader.releaseLock();
      }
      const end = await proc.ended;
      if (end.type === "exit" && end.code === 0) {
        setStatus("done");
        void refreshInstalledApps();
      } else {
        setStatus("error");
      }
    } catch (err) {
      setStatus("error");
      setLog((prev) => `${prev}\n${err instanceof Error ? err.message : String(err)}`);
    }
  };

  useEffect(() => {
    void startInstall();
  }, [pkgName]);

  const app = CATALOG_APPS.find((a) => a.name === pkgTitle);

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bb-surface-solid)] p-4 text-xs text-[var(--bb-fg)]">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--bb-border)] pb-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--bb-border)] bg-white/[0.05] text-blue-400">
            {status === "done" ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : <Package className="h-5 w-5" />}
          </div>
          <div>
            <div className="text-sm font-semibold">{pkgTitle || pkgName}</div>
            <div className="text-[11px] text-[var(--bb-fg-muted)]">{pkgDesc || `Package: ${pkgName}`}</div>
          </div>
        </div>

        {status === "done" && app && (
          <button
            onClick={() => {
              closeWindow(winId);
              void launchCatalogApp(app);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Launch</span>
          </button>
        )}
        {status === "error" && (
          <button
            onClick={() => void startInstall()}
            className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 hover:bg-white/[0.08]"
          >
            Retry
          </button>
        )}
      </div>

      <pre className="mt-3 min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--bb-border)] bg-black/35 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[var(--bb-fg-muted)]">
        {log || `Preparing installation of ${pkgName}…`}
      </pre>
    </div>
  );
}
