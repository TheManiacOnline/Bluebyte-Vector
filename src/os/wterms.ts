// SPDX-License-Identifier: GPL-2.0-only
import { WTerm } from "@wterm/dom";
import type { KernelHandle, Pty } from "unkernel/web";
import { atom, lsNum, lsSet } from "./store";

export interface TerminalTabState {
  id: string;
  label: string;
  isConsole: boolean;
  cwd: string;
  title: string;
  alive: boolean;
}

export const terminalTabsAtom = atom<TerminalTabState[]>([]);
export const activeTerminalTabAtom = atom<string>("");
export const terminalFontSizeAtom = atom<number>(lsNum("bb.term.fontSize", 13));

interface TabRuntime {
  id: string;
  term: WTerm | null;
  host: HTMLElement | null;
  pty: Pty | null;
  pendingBytes: string[];
  disposables: Array<() => void>;
}

const runtimes = new Map<string, TabRuntime>();
let nextTabSeq = 1;
let consoleBuffer = "";
const MAX_CONSOLE_BUF = 256 * 1024;
let activeKernel: KernelHandle | null = null;

export function setTerminalFontSize(px: number): void {
  const clamped = Math.max(11, Math.min(18, Math.round(px)));
  terminalFontSizeAtom.set(clamped);
  lsSet("bb.term.fontSize", String(clamped));
  for (const rt of runtimes.values()) {
    if (rt.host && rt.term) {
      rt.host.style.fontSize = `${clamped}px`;
      requestAnimationFrame(() => rt.term?.fit());
    }
  }
}

export function appendConsoleText(text: string): void {
  if (!text) return;
  consoleBuffer += text;
  if (consoleBuffer.length > MAX_CONSOLE_BUF) {
    consoleBuffer = consoleBuffer.slice(consoleBuffer.length - MAX_CONSOLE_BUF);
  }
}

export function clearConsoleHistory(): void {
  consoleBuffer = "";
}

export function clearActiveTerminal(): void {
  const id = activeTerminalTabAtom.get();
  if (!id) return;
  const rt = runtimes.get(id);
  if (!rt) return;
  rt.term?.write("\x1b[2J\x1b[H");
  rt.pty?.write("\x0c");
}

export function bindKernelToTerminals(vm: KernelHandle | null): void {
  activeKernel = vm;
}

export async function attachTerminalElement(tabId: string, host: HTMLElement): Promise<void> {
  let rt = runtimes.get(tabId);
  if (!rt) {
    rt = { id: tabId, term: null, host: null, pty: null, pendingBytes: [], disposables: [] };
    runtimes.set(tabId, rt);
  }
  if (rt.host === host && rt.term) {
    requestAnimationFrame(() => {
      rt?.term?.fit();
      rt?.term?.focus();
    });
    return;
  }

  // Tear down previous WTerm instance cleanly if container changed
  if (rt.term) {
    rt.term.destroy();
    rt.term = null;
  }
  for (const d of rt.disposables) d();
  rt.disposables = [];

  rt.host = host;
  host.innerHTML = "";
  host.style.fontFamily = "var(--font-mono)";
  host.style.fontSize = `${terminalFontSizeAtom.get()}px`;

  const term = new WTerm(host, {
    autoResize: true,
    scrollbackLines: 4000,
    cursorBlink: true,
    renderer: "dom",
    onData: (data) => {
      if (tabId === "tty-0") {
        activeKernel?.write(data);
      } else {
        rt?.pty?.write(data);
      }
    },
    onBinary: (data) => {
      if (tabId === "tty-0") {
        activeKernel?.write(data);
      } else {
        rt?.pty?.write(data);
      }
    },
    onTitle: (title) => {
      terminalTabsAtom.update((list) =>
        list.map((t) => (t.id === tabId ? { ...t, title: title || t.label } : t)),
      );
    },
    onWorkingDirectory: (uri) => {
      let cwd = uri.replace(/^file:\/\/[^/]*/, "");
      if (cwd.startsWith("/root")) cwd = "~" + cwd.slice(5);
      terminalTabsAtom.update((list) =>
        list.map((t) => (t.id === tabId ? { ...t, cwd: cwd || "~" } : t)),
      );
    },
    onResize: (cols, rows) => {
      if (tabId === "tty-0") {
        try {
          activeKernel?.resize(cols, rows);
        } catch {
          // ignore
        }
      } else {
        try {
          rt?.pty?.resize(cols, rows);
        } catch {
          // ignore
        }
      }
    },
    onClipboardWrite: (text) => {
      navigator.clipboard?.writeText(text).catch(() => {});
    },
  });

  rt.term = term;
  await term.init();

  // Re-apply font & fit after init (wterm row height CSS measurement fix)
  requestAnimationFrame(() => {
    host.style.fontSize = `${terminalFontSizeAtom.get()}px`;
    term.fit();
    term.focus();
  });

  if (typeof document !== "undefined" && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (rt?.term === term && host.isConnected) {
        term.fit();
      }
    });
  }

  const ro = new ResizeObserver(() => {
    term.fit();
  });
  ro.observe(host);
  rt.disposables.push(() => ro.disconnect());

  if (rt.pendingBytes.length > 0) {
    for (const chunk of rt.pendingBytes.splice(0)) {
      term.write(chunk);
    }
  }
}

export async function ensureStartupShellTab(): Promise<void> {
  if (!activeKernel) return;
  if (terminalTabsAtom.get().length > 0) return;
  await createTerminalTab({
    label: "user@unkernel",
  });
}

export async function createTerminalTab(opts?: {
  command?: string;
  args?: string[];
  label?: string;
  env?: Record<string, string>;
}): Promise<string> {
  const id = `tty-${nextTabSeq++}`;
  const label = opts?.label || (opts?.command ? opts.command.split("/").pop() || "user@unkernel" : "user@unkernel");
  const isDefaultInteractive = opts?.command === undefined && opts?.args === undefined;
  const spawnCommand = isDefaultInteractive ? "/bin/sh" : opts?.command;
  const spawnArgs = isDefaultInteractive
    ? ["-c", "fetch || true; if [ -x /bin/bash ]; then exec /bin/bash -l; else exec /bin/sh -l; fi"]
    : opts?.args;

  const tab: TerminalTabState = {
    id,
    label,
    isConsole: false,
    cwd: "~",
    title: label,
    alive: true,
  };
  const rt: TabRuntime = {
    id,
    term: null,
    host: null,
    pty: null,
    pendingBytes: [],
    disposables: [],
  };
  runtimes.set(id, rt);
  terminalTabsAtom.update((list) => [...list, tab]);
  activeTerminalTabAtom.set(id);

  if (!activeKernel) {
    rt.pendingBytes.push("\r\n\x1b[33m[BlueByte] Kernel is still booting — please wait a moment.\x1b[0m\r\n");
    return id;
  }

  try {
    const pty = await activeKernel.spawn(spawnCommand, spawnArgs, {
      cols: rt.term?.cols || 96,
      rows: rt.term?.rows || 28,
      detachable: true,
      env: opts?.env,
    });
    rt.pty = pty;

    const dec = new TextDecoder();
    const reader = pty.output.getReader();
    let cancelled = false;
    rt.disposables.push(() => {
      cancelled = true;
      void reader.cancel().catch(() => {});
    });

    void (async () => {
      try {
        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            const str = dec.decode(value, { stream: true });
            if (rt.term) rt.term.write(str);
            else rt.pendingBytes.push(str);
          }
        }
      } catch {
        // stream ended
      } finally {
        reader.releaseLock();
      }
    })();

    void pty.ended
      .then((end) => {
        if (cancelled) return;
        const detail =
          end.type === "exit"
            ? `code ${end.code}`
            : end.type === "signal"
              ? `signal ${end.signal}`
              : end.type;
        const msg = `\r\n\x1b[2m[process exited (${detail})]\x1b[0m\r\n`;
        if (rt.term) rt.term.write(msg);
        else rt.pendingBytes.push(msg);
        terminalTabsAtom.update((list) =>
          list.map((t) => (t.id === id ? { ...t, alive: false } : t)),
        );
      })
      .catch(() => {
        if (cancelled) return;
        terminalTabsAtom.update((list) =>
          list.map((t) => (t.id === id ? { ...t, alive: false } : t)),
        );
      });

    if (rt.term && rt.term.cols > 0 && rt.term.rows > 0) {
      pty.resize(rt.term.cols, rt.term.rows);
    }
  } catch (err) {
    const msg = `\r\n\x1b[31mFailed to spawn shell: ${err instanceof Error ? err.message : String(err)}\x1b[0m\r\n`;
    if (rt.term) rt.term.write(msg);
    else rt.pendingBytes.push(msg);
  }

  return id;
}

export function closeTerminalTab(tabId: string): void {
  const rt = runtimes.get(tabId);
  if (rt) {
    try {
      rt.pty?.kill();
    } catch {
      // ignore
    }
    for (const d of rt.disposables) d();
    rt.term?.destroy();
    runtimes.delete(tabId);
  }
  terminalTabsAtom.update((list) => list.filter((t) => t.id !== tabId));
  if (activeTerminalTabAtom.get() === tabId) {
    const remaining = terminalTabsAtom.get();
    activeTerminalTabAtom.set(remaining[remaining.length - 1]?.id || "");
  }
}

export function focusActiveTerminal(): void {
  const id = activeTerminalTabAtom.get();
  if (!id) return;
  runtimes.get(id)?.term?.focus();
}

export function resetAllTerminals(): void {
  for (const [id, rt] of [...runtimes.entries()]) {
    try {
      rt.pty?.kill();
    } catch {
      // ignore
    }
    for (const d of rt.disposables) d();
    rt.term?.destroy();
    runtimes.delete(id);
  }
  consoleBuffer = "";
  nextTabSeq = 1;
  terminalTabsAtom.set([]);
  activeTerminalTabAtom.set("");
}
