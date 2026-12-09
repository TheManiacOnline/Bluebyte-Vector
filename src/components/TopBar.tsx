// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useState } from "react";
import {
  Cpu,
  Globe,
  HardDrive,
  Network,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useStore } from "../os/store";
import {
  activeWindowIdAtom,
  closeWindow,
  launcherOpenAtom,
  minimizeWindow,
  openOrFocusWindow,
  snapWindow,
  toggleMaximizeWindow,
  windowsAtom,
} from "../os/wm";
import {
  bootLabelAtom,
  bootPhaseAtom,
  confirmPromptAtom,
  distroIdAtom,
  rebootKernel,
  resetPersistentDataDisk,
  setAudioMuted,
  soundOutStateAtom,
  suspendAndSaveSnapshot,
  tailscaleStateAtom,
  wispConnectedUrlAtom,
} from "../os/kernel";
import { metricsAtom } from "../os/stats";
import { ControlCenter } from "./ControlCenter";
import { VectorMark } from "./Icons";

type OpenMenu = null | "brand" | "cpu" | "mem" | "ports" | "net" | "control";

function fmtRate(bps: number): string {
  if (bps < 1024) return `${bps}B/s`;
  if (bps < 1048576) return `${(bps / 1024).toFixed(0)}K/s`;
  return `${(bps / 1048576).toFixed(1)}M/s`;
}

export function TopBar() {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [clock, setClock] = useState(() => new Date());

  const windows = useStore(windowsAtom);
  const activeId = useStore(activeWindowIdAtom);
  const activeWin = windows.find((w) => w.id === activeId) || null;
  const phase = useStore(bootPhaseAtom);
  const bootLabel = useStore(bootLabelAtom);
  const distro = useStore(distroIdAtom);
  const metrics = useStore(metricsAtom);
  const sound = useStore(soundOutStateAtom);
  const wispUrl = useStore(wispConnectedUrlAtom);
  const ts = useStore(tailscaleStateAtom);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 10000);
    const closeOnClick = () => setOpenMenu(null);
    window.addEventListener("mousedown", closeOnClick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("mousedown", closeOnClick);
    };
  }, []);

  const toggle = (name: Exclude<OpenMenu, null>, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenMenu((prev) => (prev === name ? null : name));
  };

  const memPct =
    metrics.memTotalMiB > 0
      ? Math.round((metrics.memUsedMiB / metrics.memTotalMiB) * 100)
      : 0;

  const timeStr = clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dateStr = clock.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

  return (
    <>
      <header
        className="fixed top-0 right-0 left-0 z-[900] flex h-[30px] select-none items-center justify-between border-b border-[var(--bb-border)] bb-bar-glass px-2 text-[12px] text-[var(--bb-fg)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Left: Brand menu + Active App & Window controls */}
        <div className="flex min-w-0 items-center gap-1">
          <button
            onClick={(e) => toggle("brand", e)}
            className={`flex items-center gap-1.5 rounded px-2 py-0.5 font-semibold tracking-tight transition-colors hover:bg-white/[0.08] ${
              openMenu === "brand" ? "bg-white/[0.12]" : ""
            }`}
            title="BlueByte V (Vector) Menu"
          >
            <VectorMark className="h-3.5 w-3.5 text-blue-400" />
            <span className="hidden sm:inline">BlueByte V</span>
          </button>

          {activeWin && (
            <div className="flex items-center gap-1 border-l border-[var(--bb-border)] pl-2">
              <span className="max-w-[140px] truncate font-medium text-[var(--bb-fg)]">
                {activeWin.title}
              </span>
              <div className="hidden items-center gap-0.5 text-[11px] text-[var(--bb-fg-muted)] md:flex">
                <button
                  onClick={() => snapWindow(activeWin.id, "left")}
                  className="rounded px-1.5 py-0.5 hover:bg-white/[0.08] hover:text-[var(--bb-fg)]"
                >
                  Tile L
                </button>
                <button
                  onClick={() => snapWindow(activeWin.id, "right")}
                  className="rounded px-1.5 py-0.5 hover:bg-white/[0.08] hover:text-[var(--bb-fg)]"
                >
                  Tile R
                </button>
                <button
                  onClick={() => toggleMaximizeWindow(activeWin.id)}
                  className="rounded px-1.5 py-0.5 hover:bg-white/[0.08] hover:text-[var(--bb-fg)]"
                >
                  {activeWin.maximized ? "Restore" : "Fill"}
                </button>
                <button
                  onClick={() => minimizeWindow(activeWin.id)}
                  className="rounded px-1.5 py-0.5 hover:bg-white/[0.08] hover:text-[var(--bb-fg)]"
                >
                  Min
                </button>
              </div>
            </div>
          )}

          {phase !== "ready" && (
            <span className="ml-2 hidden truncate font-mono text-[11px] text-[var(--bb-fg-muted)] lg:inline">
              {bootLabel}
            </span>
          )}
        </div>

        {/* Right: Applets + Control Center + Clock */}
        <div className="flex items-center gap-0.5 font-mono text-[11px] tabular-nums">
          <button
            onClick={(e) => toggle("cpu", e)}
            className={`hidden items-center gap-1 rounded px-2 py-0.5 hover:bg-white/[0.08] sm:flex ${
              openMenu === "cpu" ? "bg-white/[0.12]" : ""
            }`}
            title="CPU Utilization"
          >
            <Cpu className="h-3.5 w-3.5 text-blue-400" />
            <span>{metrics.cpuPct.toFixed(0)}%</span>
          </button>

          <button
            onClick={(e) => toggle("mem", e)}
            className={`hidden items-center gap-1 rounded px-2 py-0.5 hover:bg-white/[0.08] md:flex ${
              openMenu === "mem" ? "bg-white/[0.12]" : ""
            }`}
            title="Guest Memory"
          >
            <HardDrive className="h-3.5 w-3.5 text-sky-400" />
            <span>{memPct}%</span>
          </button>

          <button
            onClick={(e) => toggle("ports", e)}
            className={`flex items-center gap-1 rounded px-2 py-0.5 hover:bg-white/[0.08] ${
              openMenu === "ports" ? "bg-white/[0.12]" : ""
            }`}
            title="Listening Guest Ports"
          >
            <Globe className="h-3.5 w-3.5 text-[var(--bb-fg-muted)]" />
            <span>{metrics.ports.length}</span>
          </button>

          <button
            onClick={(e) => toggle("net", e)}
            className={`hidden items-center gap-1 rounded px-2 py-0.5 hover:bg-white/[0.08] sm:flex ${
              openMenu === "net" ? "bg-white/[0.12]" : ""
            }`}
            title="Network & Tailscale"
          >
            <Network className="h-3.5 w-3.5 text-[var(--bb-fg-muted)]" />
            <span>{fmtRate(metrics.rxRateBps + metrics.txRateBps)}</span>
          </button>

          <button
            onClick={() => setAudioMuted(!sound.muted)}
            className="rounded px-1.5 py-0.5 hover:bg-white/[0.08]"
            title={sound.muted ? "Unmute Audio" : "Mute Audio"}
          >
            {sound.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[var(--bb-fg-dim)]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[var(--bb-fg-muted)]" />
            )}
          </button>

          <button
            onClick={(e) => toggle("control", e)}
            className={`rounded px-2 py-0.5 hover:bg-white/[0.08] ${
              openMenu === "control" ? "bg-white/[0.12]" : ""
            }`}
            title="Control Center"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center gap-1.5 px-2 font-sans text-[11px] font-medium text-[var(--bb-fg)]">
            <span className="hidden text-[var(--bb-fg-muted)] md:inline">{dateStr}</span>
            <span className="tabular-nums">{timeStr}</span>
          </div>
        </div>
      </header>

      {/* Dropdowns */}
      {openMenu === "brand" && (
        <div
          className="fixed top-9 left-2 z-[950] w-56 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-1.5 text-xs text-[var(--bb-fg)] bb-window-shadow"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              setOpenMenu(null);
              openOrFocusWindow({ kind: "about", title: "About BlueByte V", singleton: true });
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
          >
            <span>About BlueByte V</span>
            <span className="text-[10px] text-[var(--bb-fg-dim)]">{distro}</span>
          </button>
          <button
            onClick={() => {
              setOpenMenu(null);
              launcherOpenAtom.set(true);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
          >
            <span>App Launcher…</span>
            <span className="font-mono text-[10px] text-[var(--bb-fg-dim)]">⌘ Space</span>
          </button>
          <div className="my-1 border-t border-[var(--bb-border)]" />
          <button
            onClick={() => {
              setOpenMenu(null);
              openOrFocusWindow({ kind: "system-info", title: "System Monitor", singleton: true });
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
          >
            System Monitor
          </button>
          <button
            onClick={() => {
              setOpenMenu(null);
              openOrFocusWindow({ kind: "settings", title: "Settings", singleton: true });
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
          >
            Settings…
          </button>
          {activeWin && (
            <>
              <div className="my-1 border-t border-[var(--bb-border)]" />
              <button
                onClick={() => {
                  setOpenMenu(null);
                  closeWindow(activeWin.id);
                }}
                className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
              >
                Close “{activeWin.title}”
              </button>
            </>
          )}
          <div className="my-1 border-t border-[var(--bb-border)]" />
          <button
            disabled={phase !== "ready"}
            onClick={() => {
              setOpenMenu(null);
              void suspendAndSaveSnapshot();
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08] disabled:opacity-40"
          >
            Suspend &amp; Save Snapshot
          </button>
          <button
            onClick={() => {
              setOpenMenu(null);
              void rebootKernel();
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
          >
            Restart Linux VM
          </button>
          <button
            onClick={() => {
              setOpenMenu(null);
              confirmPromptAtom.set({
                title: "Reset /data Disk?",
                body: "Erase saved packages and guest root changes? /mnt/bluebyte files stay preserved.",
                confirmLabel: "Reset Disk",
                danger: true,
                onConfirm: async () => {
                  await resetPersistentDataDisk();
                },
              });
            }}
            className="flex w-full rounded-lg px-2.5 py-1.5 text-left text-red-400 hover:bg-red-500/10"
          >
            Reset Data Disk…
          </button>
        </div>
      )}

      {openMenu === "cpu" && (
        <div
          className="fixed top-9 right-24 z-[950] w-64 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-3 text-xs text-[var(--bb-fg)] bb-window-shadow"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between font-medium">
            <span>Processor ({metrics.cpus} vCPU)</span>
            <span className="font-mono tabular-nums text-blue-400">{metrics.cpuPct.toFixed(1)}%</span>
          </div>
          <div className="mt-2 space-y-1 text-[11px] text-[var(--bb-fg-muted)]">
            <div className="flex justify-between">
              <span>Load Average</span>
              <span className="font-mono tabular-nums text-[var(--bb-fg)]">
                {metrics.load1.toFixed(2)} {metrics.load5.toFixed(2)} {metrics.load15.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>JIT Blocks</span>
              <span className="font-mono tabular-nums text-[var(--bb-fg)]">
                {metrics.jitBlocks.toLocaleString()}
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              setOpenMenu(null);
              openOrFocusWindow({ kind: "system-info", title: "System Monitor", singleton: true });
            }}
            className="mt-2.5 w-full rounded-lg border border-[var(--bb-border)] py-1 text-[11px] hover:bg-white/[0.06]"
          >
            Open System Monitor
          </button>
        </div>
      )}

      {openMenu === "mem" && (
        <div
          className="fixed top-9 right-20 z-[950] w-64 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-3 text-xs text-[var(--bb-fg)] bb-window-shadow"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between font-medium">
            <span>Memory</span>
            <span className="font-mono tabular-nums text-sky-400">{memPct}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-sky-400 transition-all" style={{ width: `${memPct}%` }} />
          </div>
          <div className="mt-2 space-y-1 text-[11px] text-[var(--bb-fg-muted)]">
            <div className="flex justify-between">
              <span>Used</span>
              <span className="font-mono tabular-nums text-[var(--bb-fg)]">{metrics.memUsedMiB} MiB</span>
            </div>
            <div className="flex justify-between">
              <span>Cached / Buffers</span>
              <span className="font-mono tabular-nums text-[var(--bb-fg)]">{metrics.memCachedMiB} MiB</span>
            </div>
            <div className="flex justify-between">
              <span>Total</span>
              <span className="font-mono tabular-nums text-[var(--bb-fg)]">{metrics.memTotalMiB} MiB</span>
            </div>
          </div>
        </div>
      )}

      {openMenu === "ports" && (
        <div
          className="fixed top-9 right-16 z-[950] w-64 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-3 text-xs text-[var(--bb-fg)] bb-window-shadow"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="font-medium">Listening Ports</div>
          {metrics.ports.length === 0 ? (
            <div className="mt-2 text-[11px] text-[var(--bb-fg-muted)]">
              No TCP services listening on guest loopback.
            </div>
          ) : (
            <div className="mt-2 space-y-1">
              {metrics.ports.map((p) => (
                <button
                  key={`${p.proto}-${p.port}`}
                  onClick={() => {
                    setOpenMenu(null);
                    openOrFocusWindow({
                      kind: "browser",
                      title: "Guest Browser",
                      singleton: true,
                      props: { port: p.port },
                    });
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-[var(--bb-border)] px-2.5 py-1.5 text-left hover:bg-white/[0.06]"
                >
                  <span className="font-mono tabular-nums">:{p.port}</span>
                  <span className="text-[10px] text-blue-400">Open Preview →</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {openMenu === "net" && (
        <div
          className="fixed top-9 right-12 z-[950] w-68 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-3 text-xs text-[var(--bb-fg)] bb-window-shadow"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="font-medium">Network Stack</div>
          <div className="mt-2 space-y-1 text-[11px] text-[var(--bb-fg-muted)]">
            <div className="flex justify-between">
              <span>APT / APK Proxy</span>
              <span className="text-[var(--bb-fg)]">Active (/api/apt)</span>
            </div>
            <div className="flex justify-between">
              <span>Wisp Relay</span>
              <span className="max-w-[140px] truncate font-mono text-[var(--bb-fg)]">
                {wispUrl ? "Connected" : "Off (fetch-only)"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Tailscale</span>
              <span className="font-mono text-[var(--bb-fg)]">
                {ts.ip ? ts.ip : ts.status ? String(ts.status) : "Disabled"}
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              setOpenMenu(null);
              openOrFocusWindow({
                kind: "settings",
                title: "Settings",
                singleton: true,
                props: { initialTab: "network" },
              });
            }}
            className="mt-2.5 w-full rounded-lg border border-[var(--bb-border)] py-1 text-[11px] hover:bg-white/[0.06]"
          >
            Configure Network
          </button>
        </div>
      )}

      {openMenu === "control" && <ControlCenter onClose={() => setOpenMenu(null)} />}
    </>
  );
}
