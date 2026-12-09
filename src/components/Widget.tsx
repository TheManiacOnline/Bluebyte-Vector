// SPDX-License-Identifier: GPL-2.0-only
import { useStore } from "../os/store";
import { bootLabelAtom, bootPhaseAtom, distroIdAtom } from "../os/kernel";
import { cpuHistoryAtom, memHistoryAtom, metricsAtom } from "../os/stats";
import { showDesktopWidgetAtom } from "../os/wallpapers";
import { openOrFocusWindow } from "../os/wm";

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (!data.length) return null;
  const max = Math.max(100, ...data);
  const pts = data
    .map((v, i) => {
      const x = (i / Math.max(1, data.length - 1)) * 100;
      const y = 100 - Math.min(100, Math.max(0, (v / max) * 100));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-7 w-full overflow-visible">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function fmtRate(bps: number): string {
  if (bps < 1024) return `${bps} B/s`;
  if (bps < 1048576) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / 1048576).toFixed(2)} MB/s`;
}

function fmtUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function DesktopWidget() {
  const show = useStore(showDesktopWidgetAtom);
  const phase = useStore(bootPhaseAtom);
  const bootLabel = useStore(bootLabelAtom);
  const distro = useStore(distroIdAtom);
  const metrics = useStore(metricsAtom);
  const cpuHist = useStore(cpuHistoryAtom);
  const memHist = useStore(memHistoryAtom);

  if (!show) return null;

  const memPct =
    metrics.memTotalMiB > 0
      ? Math.round((metrics.memUsedMiB / metrics.memTotalMiB) * 100)
      : 0;

  return (
    <aside
      onClick={() =>
        openOrFocusWindow({ kind: "system-info", title: "System Monitor", singleton: true })
      }
      className="pointer-events-auto fixed top-11 right-4 z-[5] hidden w-64 cursor-pointer rounded-xl border border-[var(--bb-border)] bb-glass p-3.5 text-[var(--bb-fg)] transition-colors hover:border-[var(--bb-border-strong)] sm:block"
      title="Open System Monitor"
    >
      <div className="flex items-center justify-between border-b border-[var(--bb-border)] pb-2">
        <div className="text-[11px] font-semibold tracking-wide text-[var(--bb-fg)]">
          BlueByte V · {distro === "alpine" ? "Alpine 3.24" : "Debian 13"}
        </div>
        <span className="font-mono text-[10px] tabular-nums text-[var(--bb-fg-muted)]">
          {phase === "ready" ? fmtUptime(metrics.uptimeSec) : phase}
        </span>
      </div>

      {phase !== "ready" ? (
        <div className="pt-2.5 text-[11px] text-[var(--bb-fg-muted)]">{bootLabel}</div>
      ) : (
        <div className="mt-2.5 space-y-2.5">
          <div>
            <div className="flex items-baseline justify-between text-[11px]">
              <span className="text-[var(--bb-fg-muted)]">CPU ({metrics.cpus} vCPU)</span>
              <span className="font-mono font-medium tabular-nums">
                {metrics.cpuPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1">
              <Sparkline data={cpuHist} color="#3b82f6" />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-[11px]">
              <span className="text-[var(--bb-fg-muted)]">Memory</span>
              <span className="font-mono font-medium tabular-nums">
                {metrics.memUsedMiB} / {metrics.memTotalMiB} MiB ({memPct}%)
              </span>
            </div>
            <div className="mt-1">
              <Sparkline data={memHist} color="#38bdf8" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-[var(--bb-border)] pt-2 text-[10px]">
            <div>
              <div className="text-[var(--bb-fg-dim)]">Net I/O</div>
              <div className="font-mono tabular-nums text-[var(--bb-fg)]">
                {fmtRate(metrics.rxRateBps + metrics.txRateBps)}
              </div>
            </div>
            <div>
              <div className="text-[var(--bb-fg-dim)]">/data Disk</div>
              <div className="font-mono tabular-nums text-[var(--bb-fg)]">
                {metrics.diskUsedLabel} / {metrics.diskTotalLabel}
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
