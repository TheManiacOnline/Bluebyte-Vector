// SPDX-License-Identifier: GPL-2.0-only
import { atom, lsJson, lsSet } from "./store";

export type WindowKind =
  | "terminal"
  | "display"
  | "browser"
  | "files"
  | "system-info"
  | "settings"
  | "installer"
  | "wayland"
  | "about";

export type SnapZone =
  | "left"
  | "right"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "maximize";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WindowProps {
  tabId?: string;
  port?: number;
  url?: string;
  pkgName?: string;
  pkgTitle?: string;
  pkgDesc?: string;
  pkgBin?: string;
  waylandKey?: string;
  waylandAppId?: string;
  waylandMinW?: number;
  waylandMinH?: number;
  waylandMaxW?: number;
  waylandMaxH?: number;
  initialTab?: string;
  initialPath?: string;
}

export interface ManagedWindow {
  id: string;
  kind: WindowKind;
  title: string;
  appId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW: number;
  minH: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  snap?: SnapZone | null;
  restoreRect?: Rect;
  props?: WindowProps;
}

export const TOPBAR_H = 30;
export const DOCK_RESERVED_H = 74;
export const WORKSPACE_PAD = 8;

const DEFAULT_PINNED = ["terminal", "display", "browser", "files", "system-info", "settings"];

export const windowsAtom = atom<ManagedWindow[]>([]);
export const activeWindowIdAtom = atom<string | null>(null);
export const snapPreviewAtom = atom<Rect & { zone: SnapZone } | null>(null);
export const launcherOpenAtom = atom<boolean>(false);
export const pinnedDockIdsAtom = atom<string[]>(lsJson<string[]>("bb.dock.pins", DEFAULT_PINNED));
export const compactModeAtom = atom<boolean>(
  typeof window !== "undefined" ? window.innerWidth < 720 : false,
);

let nextWinNum = 1;
let topZ = 20;

export function getWorkArea(): { x: number; y: number; w: number; h: number } {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const compact = vw < 720;
  const pad = compact ? 0 : WORKSPACE_PAD;
  return {
    x: pad,
    y: TOPBAR_H + (compact ? 0 : 6),
    w: Math.max(320, vw - pad * 2),
    h: Math.max(240, vh - TOPBAR_H - DOCK_RESERVED_H - (compact ? 0 : 8)),
  };
}

export function snapZoneRect(zone: SnapZone): Rect {
  const area = getWorkArea();
  const halfW = Math.floor(area.w / 2);
  const halfH = Math.floor(area.h / 2);
  switch (zone) {
    case "left":
      return { x: area.x, y: area.y, w: halfW - 3, h: area.h };
    case "right":
      return { x: area.x + halfW + 3, y: area.y, w: area.w - halfW - 3, h: area.h };
    case "top-left":
      return { x: area.x, y: area.y, w: halfW - 3, h: halfH - 3 };
    case "top-right":
      return { x: area.x + halfW + 3, y: area.y, w: area.w - halfW - 3, h: halfH - 3 };
    case "bottom-left":
      return { x: area.x, y: area.y + halfH + 3, w: halfW - 3, h: area.h - halfH - 3 };
    case "bottom-right":
      return {
        x: area.x + halfW + 3,
        y: area.y + halfH + 3,
        w: area.w - halfW - 3,
        h: area.h - halfH - 3,
      };
    case "maximize":
    default:
      return { ...area };
  }
}

export function clampRect(rect: Rect, minW = 320, minH = 220): Rect {
  const area = getWorkArea();
  const w = Math.max(minW, Math.min(rect.w, area.w));
  const h = Math.max(minH, Math.min(rect.h, area.h));
  const x = Math.max(0, Math.min(rect.x, Math.max(0, (window.innerWidth || 1280) - 96)));
  const y = Math.max(TOPBAR_H, Math.min(rect.y, Math.max(TOPBAR_H, (window.innerHeight || 800) - 96)));
  return { x, y, w, h };
}

export function detectSnapZone(clientX: number, clientY: number): SnapZone | null {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  if (vw < 720) return null;
  const edge = 20;
  const atLeft = clientX <= edge;
  const atRight = clientX >= vw - edge;
  const atTop = clientY <= TOPBAR_H + 14;
  const atBottom = clientY >= vh - 34;

  if (atLeft && atTop) return "top-left";
  if (atRight && atTop) return "top-right";
  if (atLeft && atBottom) return "bottom-left";
  if (atRight && atBottom) return "bottom-right";
  if (atLeft) return "left";
  if (atRight) return "right";
  if (atTop) return "maximize";
  return null;
}

const DEFAULT_DIMS: Record<WindowKind, { w: number; h: number; minW: number; minH: number }> = {
  terminal: { w: 760, h: 480, minW: 400, minH: 260 },
  display: { w: 720, h: 510, minW: 380, minH: 280 },
  browser: { w: 860, h: 560, minW: 420, minH: 300 },
  files: { w: 780, h: 500, minW: 440, minH: 300 },
  "system-info": { w: 820, h: 540, minW: 460, minH: 320 },
  settings: { w: 780, h: 540, minW: 480, minH: 340 },
  installer: { w: 620, h: 440, minW: 420, minH: 300 },
  wayland: { w: 640, h: 460, minW: 220, minH: 160 },
  about: { w: 440, h: 360, minW: 340, minH: 280 },
};

export interface OpenWindowOptions {
  id?: string;
  kind: WindowKind;
  title: string;
  appId?: string;
  w?: number;
  h?: number;
  minW?: number;
  minH?: number;
  props?: WindowProps;
  singleton?: boolean;
}

export function openOrFocusWindow(opts: OpenWindowOptions): ManagedWindow {
  const existing = windowsAtom.get();
  if (opts.id) {
    const byId = existing.find((w) => w.id === opts.id);
    if (byId) {
      if (opts.props) {
        windowsAtom.update((list) =>
          list.map((w) => (w.id === byId.id ? { ...w, title: opts.title || w.title, props: { ...w.props, ...opts.props } } : w)),
        );
      }
      focusWindow(byId.id);
      return byId;
    }
  }
  if (opts.singleton) {
    const match = existing.find((w) => w.kind === opts.kind);
    if (match) {
      if (opts.props) {
        windowsAtom.update((list) =>
          list.map((w) => (w.id === match.id ? { ...w, props: { ...w.props, ...opts.props } } : w)),
        );
      }
      focusWindow(match.id);
      return match;
    }
  }

  const area = getWorkArea();
  const d = DEFAULT_DIMS[opts.kind];
  const w = Math.min(opts.w ?? d.w, area.w);
  const h = Math.min(opts.h ?? d.h, area.h);
  const cascade = (existing.length % 7) * 26;
  const x = Math.min(
    Math.max(area.x, area.x + Math.floor((area.w - w) * 0.45) + cascade),
    area.x + Math.max(0, area.w - w),
  );
  const y = Math.min(
    Math.max(area.y, area.y + Math.floor((area.h - h) * 0.28) + cascade),
    area.y + Math.max(0, area.h - h),
  );

  const z = ++topZ;
  const win: ManagedWindow = {
    id: opts.id || `${opts.kind}-${nextWinNum++}`,
    kind: opts.kind,
    title: opts.title,
    appId: opts.appId || opts.kind,
    x,
    y,
    w,
    h,
    minW: opts.minW ?? d.minW,
    minH: opts.minH ?? d.minH,
    z,
    minimized: false,
    maximized: false,
    snap: null,
    props: opts.props,
  };

  windowsAtom.update((list) => [...list, win]);
  activeWindowIdAtom.set(win.id);
  return win;
}

export function focusWindow(id: string): void {
  const list = windowsAtom.get();
  const target = list.find((w) => w.id === id);
  if (!target) return;
  const z = ++topZ;
  windowsAtom.update((prev) =>
    prev.map((w) => (w.id === id ? { ...w, z, minimized: false } : w)),
  );
  activeWindowIdAtom.set(id);
}

export function minimizeWindow(id: string): void {
  windowsAtom.update((prev) =>
    prev.map((w) => (w.id === id ? { ...w, minimized: true } : w)),
  );
  if (activeWindowIdAtom.get() === id) {
    const visible = windowsAtom
      .get()
      .filter((w) => w.id !== id && !w.minimized)
      .sort((a, b) => b.z - a.z);
    activeWindowIdAtom.set(visible[0]?.id ?? null);
  }
}

export function closeWindow(id: string): void {
  windowsAtom.update((prev) => prev.filter((w) => w.id !== id));
  if (activeWindowIdAtom.get() === id) {
    const remaining = windowsAtom
      .get()
      .filter((w) => !w.minimized)
      .sort((a, b) => b.z - a.z);
    activeWindowIdAtom.set(remaining[0]?.id ?? null);
  }
}

export function toggleMaximizeWindow(id: string): void {
  windowsAtom.update((prev) =>
    prev.map((w) => {
      if (w.id !== id) return w;
      if (w.maximized) {
        const back = w.restoreRect || { x: w.x, y: w.y, w: w.w, h: w.h };
        return {
          ...w,
          ...clampRect(back, w.minW, w.minH),
          maximized: false,
          snap: null,
          restoreRect: undefined,
        };
      }
      const maxRect = getWorkArea();
      return {
        ...w,
        restoreRect: { x: w.x, y: w.y, w: w.w, h: w.h },
        ...maxRect,
        maximized: true,
        snap: "maximize",
      };
    }),
  );
  focusWindow(id);
}

export function snapWindow(id: string, zone: SnapZone): void {
  const rect = snapZoneRect(zone);
  windowsAtom.update((prev) =>
    prev.map((w) => {
      if (w.id !== id) return w;
      return {
        ...w,
        restoreRect: w.restoreRect || { x: w.x, y: w.y, w: w.w, h: w.h },
        x: rect.x,
        y: rect.y,
        w: Math.max(w.minW, rect.w),
        h: Math.max(w.minH, rect.h),
        maximized: zone === "maximize",
        snap: zone,
      };
    }),
  );
  focusWindow(id);
}

export function updateWindowBounds(id: string, rect: Rect): void {
  windowsAtom.update((prev) =>
    prev.map((w) => {
      if (w.id !== id) return w;
      const clamped = clampRect(rect, w.minW, w.minH);
      return {
        ...w,
        ...clamped,
        maximized: false,
        snap: null,
        restoreRect: undefined,
      };
    }),
  );
}

export function setWindowTitle(id: string, title: string): void {
  windowsAtom.update((prev) =>
    prev.map((w) => (w.id === id ? { ...w, title } : w)),
  );
}

export function setWindowProps(id: string, patch: Partial<WindowProps>): void {
  windowsAtom.update((prev) =>
    prev.map((w) => (w.id === id ? { ...w, props: { ...w.props, ...patch } } : w)),
  );
}

export function setDockPinned(id: string, pinned: boolean): void {
  pinnedDockIdsAtom.update((prev) => {
    const next = pinned ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((p) => p !== id);
    lsSet("bb.dock.pins", JSON.stringify(next));
    return next;
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("resize", () => {
    compactModeAtom.set(window.innerWidth < 720);
    const area = getWorkArea();
    windowsAtom.update((list) =>
      list.map((w) => {
        if (w.maximized) {
          return { ...w, ...area };
        }
        return { ...w, ...clampRect(w, w.minW, w.minH) };
      }),
    );
  });
}
