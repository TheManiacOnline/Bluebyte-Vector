// SPDX-License-Identifier: GPL-2.0-only
import { useRef } from "react";
import {
  closeWindow,
  compactModeAtom,
  detectSnapZone,
  focusWindow,
  getWorkArea,
  minimizeWindow,
  snapPreviewAtom,
  snapWindow,
  snapZoneRect,
  toggleMaximizeWindow,
  updateWindowBounds,
  type ManagedWindow,
} from "../os/wm";
import { useStore } from "../os/store";
import {
  closeWaylandToplevel,
  notifyWaylandWindowMoved,
} from "../os/wayland";
import { TerminalView } from "./TerminalView";
import { DisplayView } from "./DisplayView";
import { BrowserView } from "./BrowserView";
import { FilesView } from "./FilesView";
import { SystemInfoView } from "./SystemInfoView";
import { SettingsView } from "./SettingsView";
import { InstallerView } from "./InstallerView";
import { WaylandView } from "./WaylandView";
import { AboutView } from "./AboutView";

const RESIZE_EDGES: Array<{ edge: string; cls: string }> = [
  { edge: "n", cls: "top-0 left-2 right-2 h-1.5 cursor-ns-resize" },
  { edge: "s", cls: "bottom-0 left-2 right-2 h-1.5 cursor-ns-resize" },
  { edge: "w", cls: "left-0 top-2 bottom-2 w-1.5 cursor-ew-resize" },
  { edge: "e", cls: "right-0 top-2 bottom-2 w-1.5 cursor-ew-resize" },
  { edge: "nw", cls: "top-0 left-0 h-3 w-3 cursor-nwse-resize" },
  { edge: "ne", cls: "top-0 right-0 h-3 w-3 cursor-nesw-resize" },
  { edge: "sw", cls: "bottom-0 left-0 h-3 w-3 cursor-nesw-resize" },
  { edge: "se", cls: "bottom-0 right-0 h-3 w-3 cursor-nwse-resize" },
];

export function WindowFrame({
  win,
  active,
}: {
  win: ManagedWindow;
  active: boolean;
}) {
  const compact = useStore(compactModeAtom);
  const frameRef = useRef<HTMLDivElement | null>(null);

  if (win.minimized) return null;

  const area = getWorkArea();
  const rect = compact ? area : { x: win.x, y: win.y, w: win.w, h: win.h };

  const startDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (compact || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    focusWindow(win.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = win.x;
    const origY = win.y;
    const origW = win.w;
    const origH = win.h;

    const onMove = (mv: PointerEvent) => {
      const dx = mv.clientX - startX;
      const dy = mv.clientY - startY;
      updateWindowBounds(win.id, {
        x: origX + dx,
        y: origY + dy,
        w: origW,
        h: origH,
      });
      if (win.kind === "wayland" && win.props?.waylandKey) {
        notifyWaylandWindowMoved(win.props.waylandKey, origX + dx, origY + dy + 34);
      }
      const zone = detectSnapZone(mv.clientX, mv.clientY);
      snapPreviewAtom.set(zone ? { ...snapZoneRect(zone), zone } : null);
    };

    const onUp = (up: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const zone = detectSnapZone(up.clientX, up.clientY);
      snapPreviewAtom.set(null);
      if (zone) {
        snapWindow(win.id, zone);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResize = (edge: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (compact || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    focusWindow(win.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: win.x, y: win.y, w: win.w, h: win.h };

    const onMove = (mv: PointerEvent) => {
      const dx = mv.clientX - startX;
      const dy = mv.clientY - startY;
      let { x, y, w, h } = orig;

      if (edge.includes("e")) w = Math.max(win.minW, orig.w + dx);
      if (edge.includes("s")) h = Math.max(win.minH, orig.h + dy);
      if (edge.includes("w")) {
        const nextW = Math.max(win.minW, orig.w - dx);
        x = orig.x + (orig.w - nextW);
        w = nextW;
      }
      if (edge.includes("n")) {
        const nextH = Math.max(win.minH, orig.h - dy);
        y = orig.y + (orig.h - nextH);
        h = nextH;
      }

      updateWindowBounds(win.id, { x, y, w, h });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleClose = () => {
    if (win.kind === "wayland" && win.props?.waylandKey) {
      closeWaylandToplevel(win.props.waylandKey);
    }
    closeWindow(win.id);
  };

  return (
    <section
      ref={frameRef}
      onMouseDown={() => focusWindow(win.id)}
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`,
        zIndex: win.z,
      }}
      className={`pointer-events-auto fixed flex flex-col overflow-hidden bb-window-shadow transition-[border-color] duration-150 ${
        compact ? "rounded-none border-0" : "rounded-xl border"
      } ${
        active
          ? "border-[var(--bb-border-strong)]"
          : "border-[var(--bb-border)] opacity-[0.97]"
      } bb-glass`}
    >
      {/* Window Titlebar */}
      <header
        onPointerDown={startDragMove}
        onDoubleClick={() => toggleMaximizeWindow(win.id)}
        className="flex h-[34px] shrink-0 select-none items-center justify-between border-b border-[var(--bb-border)] bg-[var(--bb-surface-solid)] px-3"
      >
        <div className="flex items-center gap-2">
          <button
            onClick={handleClose}
            className="h-3 w-3 rounded-full bg-[#ff5f57] transition-opacity hover:opacity-85"
            title="Close Window"
            aria-label="Close"
          />
          <button
            onClick={() => minimizeWindow(win.id)}
            className="h-3 w-3 rounded-full bg-[#febc2e] transition-opacity hover:opacity-85"
            title="Minimize Window"
            aria-label="Minimize"
          />
          <button
            onClick={() => toggleMaximizeWindow(win.id)}
            className="h-3 w-3 rounded-full bg-[#28c840] transition-opacity hover:opacity-85"
            title={win.maximized ? "Restore" : "Maximize"}
            aria-label="Maximize"
          />
        </div>

        <div className="truncate px-3 text-xs font-medium text-[var(--bb-fg)]">{win.title}</div>

        <div className="w-12" />
      </header>

      {/* Window Content */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {win.kind === "terminal" && <TerminalView />}
        {win.kind === "display" && <DisplayView />}
        {win.kind === "browser" && <BrowserView initialPort={win.props?.port ?? 8080} />}
        {win.kind === "files" && <FilesView />}
        {win.kind === "system-info" && <SystemInfoView />}
        {win.kind === "settings" && <SettingsView initialTab={win.props?.initialTab} />}
        {win.kind === "installer" && (
          <InstallerView
            winId={win.id}
            pkgName={win.props?.pkgName}
            pkgTitle={win.props?.pkgTitle}
            pkgDesc={win.props?.pkgDesc}
          />
        )}
        {win.kind === "wayland" && win.props?.waylandKey && (
          <WaylandView
            waylandKey={win.props.waylandKey}
            width={rect.w}
            height={rect.h}
          />
        )}
        {win.kind === "about" && <AboutView />}
      </div>

      {/* 8-edge resize handles */}
      {!compact &&
        !win.maximized &&
        RESIZE_EDGES.map((r) => (
          <div
            key={r.edge}
            onPointerDown={(e) => startResize(r.edge, e)}
            className={`absolute z-20 ${r.cls}`}
          />
        ))}
    </section>
  );
}
