// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useRef } from "react";
import { AlertTriangle, Cpu, Minus, Plus, RotateCcw, Terminal, X } from "lucide-react";
import { useStore } from "../os/store";
import {
  activeTerminalTabAtom,
  attachTerminalElement,
  clearActiveTerminal,
  closeTerminalTab,
  createTerminalTab,
  setTerminalFontSize,
  terminalFontSizeAtom,
  terminalTabsAtom,
} from "../os/wterms";
import {
  bootErrorAtom,
  bootLabelAtom,
  bootPercentAtom,
  bootPhaseAtom,
  rebootKernel,
  runInGuestTerminal,
  setDistroId,
} from "../os/kernel";
import { openOrFocusWindow } from "../os/wm";

export function TerminalView() {
  const tabs = useStore(terminalTabsAtom);
  const activeTab = useStore(activeTerminalTabAtom);
  const fontSize = useStore(terminalFontSizeAtom);
  const phase = useStore(bootPhaseAtom);
  const bootLabel = useStore(bootLabelAtom);
  const bootPct = useStore(bootPercentAtom);
  const bootError = useStore(bootErrorAtom);

  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !activeTab) return;
    void attachTerminalElement(activeTab, el);
  }, [activeTab]);

  const isFailed = phase === "error" || phase === "stopped";

  return (
    <div className="flex h-full w-full flex-col bg-[#0a0d14] text-[var(--bb-fg)]">
      {/* Tab strip */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--bb-border)] bg-[var(--bb-surface-solid)] px-2 py-1 text-[11px]">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            const title = tab.title || tab.label || "user@unkernel";
            return (
              <div
                key={tab.id}
                onClick={() => activeTerminalTabAtom.set(tab.id)}
                className={`group flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors ${
                  active
                    ? "bg-white/[0.1] text-[var(--bb-fg)]"
                    : "text-[var(--bb-fg-muted)] hover:bg-white/[0.05] hover:text-[var(--bb-fg)]"
                }`}
              >
                <span className="max-w-[160px] truncate font-mono">
                  {`${title}${tab.cwd && tab.cwd !== "~" ? ` (${tab.cwd})` : ""}`}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTerminalTab(tab.id);
                  }}
                  className="rounded p-0.5 text-[var(--bb-fg-dim)] hover:bg-white/[0.1] hover:text-[var(--bb-fg)]"
                  title="Close tab"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
          <button
            onClick={() => void createTerminalTab({ label: "user@unkernel" })}
            disabled={phase !== "ready"}
            className="rounded-md p-1 text-[var(--bb-fg-muted)] hover:bg-white/[0.08] hover:text-[var(--bb-fg)] disabled:opacity-40"
            title="New user@unkernel Shell Tab"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Utility buttons */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => void runInGuestTerminal("fetch", "user@unkernel")}
            disabled={phase !== "ready"}
            className="hidden items-center gap-1 rounded-md border border-[var(--bb-border)] px-2 py-0.5 text-[10px] text-[var(--bb-fg-muted)] hover:bg-white/[0.08] hover:text-[var(--bb-fg)] disabled:opacity-40 sm:flex"
            title="Run areofyl/fetch"
          >
            <Cpu className="h-3 w-3 text-blue-400" />
            <span>fetch</span>
          </button>

          <div className="flex items-center rounded-md border border-[var(--bb-border)]">
            <button
              onClick={() => setTerminalFontSize(fontSize - 1)}
              className="px-1.5 py-0.5 text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
              title="Decrease font size"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="px-1 font-mono text-[10px] tabular-nums text-[var(--bb-fg-muted)]">
              {fontSize}
            </span>
            <button
              onClick={() => setTerminalFontSize(fontSize + 1)}
              className="px-1.5 py-0.5 text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
              title="Increase font size"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <button
            onClick={() => clearActiveTerminal()}
            disabled={!activeTab}
            className="rounded-md p-1 text-[var(--bb-fg-muted)] hover:bg-white/[0.08] hover:text-[var(--bb-fg)] disabled:opacity-40"
            title="Clear terminal screen"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Live non-blocking boot progress bar */}
      {phase !== "ready" && (
        <div className="border-b border-[var(--bb-border)] bg-[var(--bb-surface-elevated)] px-3 py-1.5 text-[11px]">
          <div className="flex items-center justify-between text-[var(--bb-fg-muted)]">
            <span className={isFailed ? "text-amber-300" : ""}>{bootLabel}</span>
            <span className="font-mono tabular-nums">{isFailed ? phase : `${bootPct}%`}</span>
          </div>
          {!isFailed && (
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-blue-500 transition-all duration-200"
                style={{ width: `${bootPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* @wterm/dom Mount Container or Boot/Error/Empty state */}
      {activeTab ? (
        <div ref={hostRef} className="bb-wterm-host min-h-0 flex-1" />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
              isFailed
                ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                : "border-blue-500/30 bg-blue-500/10 text-blue-400"
            }`}
          >
            {isFailed ? <AlertTriangle className="h-5 w-5" /> : <Terminal className="h-5 w-5" />}
          </div>

          {isFailed ? (
            <div className="max-w-md space-y-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-amber-300">
                  {phase === "error" ? "BlueByte V (Vector) Boot Failed" : "Linux Kernel Stopped"}
                </div>
                <div className="rounded-lg border border-[var(--bb-border)] bg-black/40 px-3 py-2 font-mono text-[11px] text-red-300 break-words">
                  {bootError || bootLabel || "Kernel exited before opening shell."}
                </div>
                <div className="text-[10px] text-[var(--bb-fg-muted)]">
                  Requires Chromium/Chrome/Edge (WebAssembly JSPI) over localhost or HTTPS (COOP/COEP).
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  onClick={() => void rebootKernel()}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-blue-500"
                >
                  Retry Boot
                </button>
                <button
                  onClick={() => {
                    setDistroId("alpine");
                    void rebootKernel();
                  }}
                  className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-[11px] hover:bg-white/[0.08]"
                >
                  Boot Alpine 3.24 (Fast)
                </button>
                <button
                  onClick={() =>
                    openOrFocusWindow({ kind: "system-info", title: "System Monitor", singleton: true })
                  }
                  className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-[11px] hover:bg-white/[0.08]"
                >
                  Open Kernel Log
                </button>
              </div>
            </div>
          ) : phase !== "ready" ? (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[var(--bb-fg)]">
                Starting BlueByte V (Vector)…
              </div>
              <div className="font-mono text-[11px] text-[var(--bb-fg-muted)]">
                {bootLabel} ({bootPct}%)
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-xs text-[var(--bb-fg-muted)]">No open shell tabs</div>
              <button
                onClick={() => void createTerminalTab({ label: "user@unkernel" })}
                className="rounded-lg border border-blue-500/40 bg-blue-500/20 px-3 py-1.5 font-mono text-[11px] text-blue-200 hover:bg-blue-500/30"
              >
                Open user@unkernel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
