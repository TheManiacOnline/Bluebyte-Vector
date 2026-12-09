// SPDX-License-Identifier: GPL-2.0-only
import { useState } from "react";
import { LayoutGrid } from "lucide-react";
import { useStore } from "../os/store";
import {
  activeWindowIdAtom,
  focusWindow,
  launcherOpenAtom,
  minimizeWindow,
  openOrFocusWindow,
  pinnedDockIdsAtom,
  setDockPinned,
  windowsAtom,
  type WindowKind,
} from "../os/wm";
import { CATALOG_APPS } from "../os/apps";
import { AppKindIcon } from "./Icons";

export function Dock() {
  const pinnedIds = useStore(pinnedDockIdsAtom);
  const windows = useStore(windowsAtom);
  const activeId = useStore(activeWindowIdAtom);
  const launcherOpen = useStore(launcherOpenAtom);
  const [ctxMenu, setCtxMenu] = useState<{ id: string; x: number } | null>(null);

  const openNonPinned = windows.filter((w) => !pinnedIds.includes(w.kind) && !pinnedIds.includes(w.appId));

  const handleDockClick = (id: string) => {
    setCtxMenu(null);
    const matching = windows.filter((w) => w.kind === id || w.appId === id);
    if (matching.length === 0) {
      const app = CATALOG_APPS.find((a) => a.id === id || a.builtin === id);
      openOrFocusWindow({
        kind: (app?.builtin || (id as WindowKind)) ?? "terminal",
        title: app?.name || id,
        appId: app?.id || id,
        singleton: true,
      });
      return;
    }

    const topVisible = matching.find((w) => w.id === activeId && !w.minimized);
    if (topVisible) {
      minimizeWindow(topVisible.id);
    } else {
      const target = matching.sort((a, b) => b.z - a.z)[0];
      focusWindow(target.id);
    }
  };

  return (
    <>
      {ctxMenu && (
        <div
          className="fixed inset-0 z-[940]"
          onClick={() => setCtxMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setCtxMenu(null);
          }}
        >
          <div
            className="fixed bottom-18 z-[950] w-44 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-1 text-xs text-[var(--bb-fg)] bb-window-shadow"
            style={{ left: Math.max(12, Math.min(ctxMenu.x - 88, window.innerWidth - 190)) }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => {
                setDockPinned(ctxMenu.id, !pinnedIds.includes(ctxMenu.id));
                setCtxMenu(null);
              }}
              className="flex w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-white/[0.08]"
            >
              {pinnedIds.includes(ctxMenu.id) ? "Remove from Dock" : "Keep in Dock"}
            </button>
          </div>
        </div>
      )}

      <nav
        aria-label="Dock"
        className="fixed bottom-3 left-1/2 z-[880] flex -translate-x-1/2 items-center gap-1.5 rounded-2xl border border-[var(--bb-border-strong)] bb-glass px-2.5 py-1.5 bb-window-shadow"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => launcherOpenAtom.set(!launcherOpen)}
          className={`group relative flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 ${
            launcherOpen
              ? "bg-[var(--bb-accent-soft)] text-blue-400"
              : "text-[var(--bb-fg)] hover:bg-white/[0.08]"
          }`}
          title="App Launcher (⌘ / Ctrl+Space)"
        >
          <LayoutGrid className="h-5 w-5" />
        </button>

        <div className="mx-0.5 h-7 w-px bg-[var(--bb-border)]" />

        {pinnedIds.map((id) => {
          const app = CATALOG_APPS.find((a) => a.id === id || a.builtin === id);
          const running = windows.filter((w) => w.kind === id || w.appId === id);
          const isActive = running.some((w) => w.id === activeId && !w.minimized);
          const label = app?.name || id;

          return (
            <button
              key={id}
              onClick={() => handleDockClick(id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({ id, x: e.clientX });
              }}
              className={`group relative flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 ${
                isActive
                  ? "bg-white/[0.12] text-blue-400"
                  : "text-[var(--bb-fg)] hover:bg-white/[0.08]"
              }`}
              title={label}
            >
              <AppKindIcon kind={app?.builtin} appId={id} className="h-5 w-5" />
              {running.length > 0 && (
                <span
                  className={`absolute bottom-1 h-1 w-1 rounded-full ${
                    isActive ? "bg-blue-400 w-3" : "bg-[var(--bb-fg-muted)]"
                  } transition-all`}
                />
              )}
            </button>
          );
        })}

        {openNonPinned.map((win) => {
          const isActive = win.id === activeId && !win.minimized;
          return (
            <button
              key={win.id}
              onClick={() => (isActive ? minimizeWindow(win.id) : focusWindow(win.id))}
              className={`group relative flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 ${
                isActive
                  ? "bg-white/[0.12] text-blue-400"
                  : "text-[var(--bb-fg)] hover:bg-white/[0.08]"
              }`}
              title={win.title}
            >
              <AppKindIcon kind={win.kind} appId={win.appId} className="h-5 w-5" />
              <span
                className={`absolute bottom-1 h-1 rounded-full ${
                  isActive ? "w-3 bg-blue-400" : "w-1 bg-[var(--bb-fg-muted)]"
                }`}
              />
            </button>
          );
        })}
      </nav>
    </>
  );
}
