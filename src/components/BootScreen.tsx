// SPDX-License-Identifier: GPL-2.0-only
import { AlertTriangle, Check, Circle, Loader2, RotateCcw } from "lucide-react";
import { useStore } from "../os/store";
import {
  bootErrorAtom,
  bootLabelAtom,
  bootPercentAtom,
  bootPhaseAtom,
  bootScreenDismissedAtom,
  distroIdAtom,
  rebootKernel,
  setDistroId,
  wispConnectedUrlAtom,
  type BootPhase,
} from "../os/kernel";
import { openOrFocusWindow } from "../os/wm";
import { VectorMark } from "./Icons";

type StepState = "done" | "active" | "pending" | "failed";

const PHASE_ORDER: Record<BootPhase, number> = {
  idle: 0,
  checking: 1,
  downloading: 2,
  compiling: 3,
  booting: 4,
  provisioning: 5,
  ready: 6,
  stopped: -1,
  error: -1,
};

export function BootScreen() {
  const phase = useStore(bootPhaseAtom);
  const label = useStore(bootLabelAtom);
  const percent = useStore(bootPercentAtom);
  const error = useStore(bootErrorAtom);
  const dismissed = useStore(bootScreenDismissedAtom);
  const distro = useStore(distroIdAtom);
  const wispUrl = useStore(wispConnectedUrlAtom);

  if (phase === "ready" || dismissed) {
    return null;
  }

  const isFailed = phase === "error" || phase === "stopped";
  const order = PHASE_ORDER[phase];
  const distroTitle = distro === "alpine" ? "Alpine 3.24" : "Debian 13 (Trixie)";

  const stepState = (minActive: number, minDone: number): StepState => {
    if (isFailed) return order >= minDone ? "done" : "failed";
    if (order >= minDone) return "done";
    if (order >= minActive) return "active";
    return "pending";
  };

  const steps: Array<{ title: string; detail: string; state: StepState }> = [
    {
      title: "Root filesystem image",
      detail: `${distroTitle} EROFS & persistent storage`,
      state: stepState(1, 3),
    },
    {
      title: "Linux 7.x WebAssembly kernel",
      detail: "Compile runtime, allocate memory & start init",
      state: stepState(3, 5),
    },
    {
      title: "Network & package mirrors",
      detail: wispUrl ? "Wisp TCP/UDP relay & HTTP mirror proxy active" : "Same-origin HTTP mirror proxy",
      state:
        isFailed && order < 2
          ? "failed"
          : order >= 2
            ? "done"
            : order >= 1
              ? "active"
              : "pending",
    },
    {
      title: "Packages & shell tools",
      detail: "gcc, C headers, python3 & areofyl/fetch",
      state: stepState(5, 6),
    },
  ];

  const renderBadge = (st: StepState) => {
    if (st === "done") {
      return (
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-emerald-400">
          <Check className="h-3.5 w-3.5" />
          <span>Done</span>
        </span>
      );
    }
    if (st === "active") {
      return (
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-blue-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Running</span>
        </span>
      );
    }
    if (st === "failed") {
      return (
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-amber-400">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>Stopped</span>
        </span>
      );
    }
    return (
      <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-[var(--bb-fg-dim)]">
        <Circle className="h-3 w-3" />
        <span>Pending</span>
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[920] flex items-center justify-center bg-[#07090e]/88 px-6 py-8 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="BlueByte V startup progress"
    >
      <div className="w-full max-w-lg rounded-xl border border-[var(--bb-border-strong)] bg-[var(--bb-surface-solid)] p-6 text-[var(--bb-fg)] bb-window-shadow">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-400">
              <VectorMark className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-[var(--bb-fg)]">
                BlueByte V (Vector)
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--bb-fg-muted)]">
                <span>{distroTitle}</span>
                <span aria-hidden="true">·</span>
                <span>Linux 7.x</span>
                <span aria-hidden="true">·</span>
                <span>GNU GPL v2</span>
              </div>
            </div>
          </div>
          <span className="shrink-0 font-mono text-sm font-medium tabular-nums text-[var(--bb-fg)]">
            {isFailed ? (phase === "error" ? "Error" : "Stopped") : `${percent}%`}
          </span>
        </div>

        {/* Progress Bar */}
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className={isFailed ? "font-medium text-amber-300" : "text-[var(--bb-fg-muted)]"}>
              {label}
            </span>
          </div>
          {!isFailed && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-blue-500 transition-[width] duration-200"
                style={{ width: `${Math.max(4, percent)}%` }}
              />
            </div>
          )}
        </div>

        {/* Milestone list */}
        <div className="mt-5 divide-y divide-[var(--bb-border)] border-y border-[var(--bb-border)]">
          {steps.map((s) => (
            <div key={s.title} className="flex items-center justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--bb-fg)]">{s.title}</div>
                <div className="truncate text-[11px] text-[var(--bb-fg-muted)]">{s.detail}</div>
              </div>
              {renderBadge(s.state)}
            </div>
          ))}
        </div>

        {/* Error Box */}
        {isFailed && (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-black/35 px-3 py-2.5 font-mono text-[11px] text-amber-200 break-words">
            {error || label || "Kernel stopped before finishing startup."}
          </div>
        )}

        {/* Footer Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-[var(--bb-fg-dim)]">
            {isFailed
              ? "Verify WebAssembly JSPI support in Chrome, Chromium, or Edge."
              : "First boot installs packages once onto persistent storage."}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isFailed ? (
              <>
                <button
                  type="button"
                  onClick={() => void rebootKernel()}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-blue-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Retry Boot</span>
                </button>
                {distro !== "alpine" && (
                  <button
                    type="button"
                    onClick={() => {
                      setDistroId("alpine");
                      void rebootKernel();
                    }}
                    className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--bb-border-strong)] px-3 py-2 text-xs text-[var(--bb-fg)] hover:bg-white/[0.06]"
                  >
                    Switch to Alpine 3.24
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    bootScreenDismissedAtom.set(true);
                    openOrFocusWindow({
                      kind: "system-info",
                      title: "System Monitor",
                      singleton: true,
                    });
                  }}
                  className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--bb-border)] px-3 py-2 text-xs text-[var(--bb-fg-muted)] hover:bg-white/[0.06] hover:text-[var(--bb-fg)]"
                >
                  View Logs
                </button>
              </>
            ) : (
              (phase === "provisioning" || phase === "booting") && (
                <button
                  type="button"
                  onClick={() => bootScreenDismissedAtom.set(true)}
                  className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--bb-border)] px-3 py-1.5 text-xs text-[var(--bb-fg-muted)] hover:bg-white/[0.06] hover:text-[var(--bb-fg)]"
                >
                  Continue in Background
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
