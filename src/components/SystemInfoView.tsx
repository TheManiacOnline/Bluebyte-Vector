// SPDX-License-Identifier: GPL-2.0-only
import { useMemo, useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { useStore } from "../os/store";
import {
  bootLabelAtom,
  bootPhaseAtom,
  distroIdAtom,
  distroInfoAtom,
  getVm,
  kernelErrorsAtom,
  kernelLogsAtom,
  notifyToast,
  wispConnectedUrlAtom,
} from "../os/kernel";
import {
  cpuHistoryAtom,
  memHistoryAtom,
  metricsAtom,
  netHistoryAtom,
  sampleKernelStats,
} from "../os/stats";

type TabId = "overview" | "processes" | "dmesg" | "errors";

function Chart({
  label,
  value,
  data,
  color,
}: {
  label: string;
  value: string;
  data: number[];
  color: string;
}) {
  const max = Math.max(100, ...data);
  const pts = data
    .map((v, i) => {
      const x = (i / Math.max(1, data.length - 1)) * 100;
      const y = 100 - Math.min(100, Math.max(0, (v / max) * 100));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="rounded-xl border border-[var(--bb-border)] bg-black/20 p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-medium text-[var(--bb-fg-muted)]">{label}</span>
        <span className="font-mono text-xs font-semibold tabular-nums text-[var(--bb-fg)]">
          {value}
        </span>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-2 h-12 w-full overflow-visible">
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pts}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

export function SystemInfoView() {
  const [tab, setTab] = useState<TabId>("overview");
  const [logFilter, setLogFilter] = useState("");

  const phase = useStore(bootPhaseAtom);
  const bootLabel = useStore(bootLabelAtom);
  const distro = useStore(distroIdAtom);
  const distroInfo = useStore(distroInfoAtom);
  const wispUrl = useStore(wispConnectedUrlAtom);
  const metrics = useStore(metricsAtom);
  const cpuHist = useStore(cpuHistoryAtom);
  const memHist = useStore(memHistoryAtom);
  const netHist = useStore(netHistoryAtom);
  const logs = useStore(kernelLogsAtom);
  const errors = useStore(kernelErrorsAtom);

  const filteredLogs = useMemo(() => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((l) => l.toLowerCase().includes(q));
  }, [logs, logFilter]);

  const vm = getVm();
  const glStatus = vm?.gl?.status;
  const vkStatus = vm?.vk?.status;
  const vaStatus = vm?.va?.status;

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bb-surface-solid)] text-[var(--bb-fg)]">
      {/* Header tabs */}
      <div className="flex items-center justify-between border-b border-[var(--bb-border)] px-3 py-2 text-xs">
        <div className="flex items-center gap-1">
          {(
            [
              ["overview", "Overview"],
              ["processes", "Processes"],
              ["dmesg", `Kernel Log (${logs.length})`],
              ["errors", `Errors (${errors.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                tab === id
                  ? "bg-[var(--bb-accent-soft)] text-blue-400"
                  : "text-[var(--bb-fg-muted)] hover:bg-white/[0.06] hover:text-[var(--bb-fg)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={() => void sampleKernelStats(getVm())}
          className="flex items-center gap-1 rounded-md border border-[var(--bb-border)] px-2 py-1 text-[11px] text-[var(--bb-fg-muted)] hover:bg-white/[0.06] hover:text-[var(--bb-fg)]"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Sample</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 text-xs">
        {tab === "overview" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Chart
                label={`CPU (${metrics.cpus} vCPU)`}
                value={`${metrics.cpuPct.toFixed(1)}%`}
                data={cpuHist}
                color="#3b82f6"
              />
              <Chart
                label="Memory"
                value={`${metrics.memUsedMiB} / ${metrics.memTotalMiB} MiB`}
                data={memHist}
                color="#38bdf8"
              />
              <Chart
                label="Network Throughput"
                value={`${Math.round((metrics.rxRateBps + metrics.txRateBps) / 1024)} KB/s`}
                data={netHist}
                color="#818cf8"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--bb-border)] bg-black/15 p-3.5">
                <div className="font-semibold">Guest Runtime</div>
                <dl className="mt-2.5 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">State</dt>
                    <dd className="font-mono">{phase === "ready" ? "Online" : bootLabel}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">Distribution</dt>
                    <dd className="font-mono">
                      {distroInfo?.name || (distro === "alpine" ? "Alpine 3.24" : "Debian 13 Trixie")}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">Load Average</dt>
                    <dd className="font-mono tabular-nums">
                      {metrics.load1.toFixed(2)} {metrics.load5.toFixed(2)} {metrics.load15.toFixed(2)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">JIT Compiled Blocks</dt>
                    <dd className="font-mono tabular-nums">
                      {metrics.jitBlocks.toLocaleString()} ({(metrics.jitBytes / 1024).toFixed(0)} KiB Wasm)
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">Block I/O</dt>
                    <dd className="font-mono tabular-nums">
                      R {metrics.diskReads} · W {metrics.diskWrites}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-[var(--bb-border)] bg-black/15 p-3.5">
                <div className="font-semibold">Acceleration &amp; Transport</div>
                <dl className="mt-2.5 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">OpenGL (virgl WebGL2)</dt>
                    <dd className="font-mono">{glStatus?.state || "Disabled"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">Vulkan (WebGPU)</dt>
                    <dd className="font-mono">
                      {vkStatus
                        ? vkStatus.adapter
                          ? `${vkStatus.state} · ${vkStatus.adapter}`
                          : vkStatus.state
                        : "Disabled"}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">VA-API (WebCodecs)</dt>
                    <dd className="font-mono">
                      {vaStatus
                        ? `${vaStatus.state}${vaStatus.profiles?.length ? ` (${vaStatus.profiles.length})` : ""}`
                        : "Disabled"}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">Package Proxy</dt>
                    <dd className="font-mono">/api/apt (fetchRoutes)</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--bb-fg-muted)]">Wisp WebSocket</dt>
                    <dd className="font-mono">{wispUrl ? "Connected" : "Off"}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        )}

        {tab === "processes" && (
          <div className="overflow-hidden rounded-xl border border-[var(--bb-border)]">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="border-b border-[var(--bb-border)] bg-black/25 text-[var(--bb-fg-muted)]">
                <tr>
                  <th className="px-3 py-2">PID</th>
                  <th className="px-3 py-2">CPU %</th>
                  <th className="px-3 py-2">MEM %</th>
                  <th className="px-3 py-2">COMMAND</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bb-border)]">
                {metrics.procs.map((p) => (
                  <tr key={p.pid} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-1.5 tabular-nums">{p.pid}</td>
                    <td className="px-3 py-1.5 tabular-nums">{p.cpu.toFixed(1)}</td>
                    <td className="px-3 py-1.5 tabular-nums">{p.mem.toFixed(1)}</td>
                    <td className="px-3 py-1.5 text-[var(--bb-fg)]">{p.comm}</td>
                  </tr>
                ))}
                {metrics.procs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-[var(--bb-fg-muted)]">
                      No process telemetry sampled yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "dmesg" && (
          <div className="flex h-full flex-col space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder="Filter kernel or host log lines…"
                className="flex-1 rounded-lg border border-[var(--bb-border)] bg-black/25 px-3 py-1.5 font-mono text-[11px] outline-none"
              />
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(filteredLogs.join("\n"));
                  notifyToast("Copied", `${filteredLogs.length} log lines copied to clipboard.`);
                }}
                className="flex items-center gap-1 rounded-lg border border-[var(--bb-border)] px-2.5 py-1.5 text-[11px] hover:bg-white/[0.06]"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--bb-border)] bg-black/30 p-3 font-mono text-[11px] leading-relaxed text-[var(--bb-fg-muted)]">
              {filteredLogs.join("\n") || "No kernel log lines recorded yet."}
            </pre>
          </div>
        )}

        {tab === "errors" && (
          <div className="space-y-2">
            {errors.length === 0 ? (
              <div className="rounded-xl border border-[var(--bb-border)] bg-black/15 p-6 text-center text-[var(--bb-fg-muted)]">
                No boot or runtime errors recorded.
              </div>
            ) : (
              errors.map((err, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 font-mono text-[11px] text-red-300"
                >
                  {err}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
