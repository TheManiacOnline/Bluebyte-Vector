// SPDX-License-Identifier: GPL-2.0-only
import voidWavesImg from "../assets/images/hyprland_void_waves_1796532009707.jpg";
import cyberAuroraImg from "../assets/images/hyprland_cyber_aurora_1796532009912.jpg";
import arcticPrismImg from "../assets/images/hyprland_arctic_prism_1796532009745.jpg";
import { atom, lsBool, lsGet, lsJson, lsNum, lsSet } from "./store";

export interface WallpaperDef {
  id: string;
  label: string;
  kind: "image" | "gradient";
  src?: string;
  gradient?: string;
  theme: "dark" | "light";
  custom?: boolean;
}

export const DEFAULT_WALLPAPER_ID = "void-waves";

export const WALLPAPERS: WallpaperDef[] = [
  {
    id: "void-waves",
    label: "Void Waves",
    kind: "image",
    src: voidWavesImg,
    theme: "dark",
  },
  {
    id: "cyber-aurora",
    label: "Cyber Aurora",
    kind: "image",
    src: cyberAuroraImg,
    theme: "dark",
  },
  {
    id: "arctic-prism",
    label: "Arctic Prism",
    kind: "image",
    src: arcticPrismImg,
    theme: "light",
  },
  {
    id: "obsidian-mesh",
    label: "Obsidian Studio",
    kind: "gradient",
    gradient:
      "radial-gradient(120% 90% at 15% 10%, #162238 0%, #0b111c 48%, #05070b 100%)",
    theme: "dark",
  },
  {
    id: "graphite-dusk",
    label: "Graphite Indigo",
    kind: "gradient",
    gradient:
      "radial-gradient(110% 85% at 80% 15%, #1d2740 0%, #101521 55%, #090b10 100%)",
    theme: "dark",
  },
  {
    id: "slate-morning",
    label: "Paper Mist",
    kind: "gradient",
    gradient:
      "radial-gradient(110% 90% at 25% 15%, #eef2f7 0%, #dce3ed 55%, #ccd5e3 100%)",
    theme: "light",
  },
];

const CUSTOM_WP_KEY = "bb.wallpapers.custom";

export function isSafeWallpaperSrc(src: string): boolean {
  const s = src.trim();
  if (/^data:image\/(png|jpe?g|webp|gif|bmp|avif);base64,[a-z0-9+/=]+$/i.test(s)) {
    return true;
  }
  try {
    const parsed = new URL(s);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export const customWallpapersAtom = atom<WallpaperDef[]>(
  lsJson<WallpaperDef[]>(CUSTOM_WP_KEY, []).filter(
    (w) => w && typeof w.id === "string" && typeof w.src === "string" && isSafeWallpaperSrc(w.src),
  ),
);

function resolveInitialWallpaperId(): string {
  const saved = lsGet("bb.wallpaper");
  if (!saved) return DEFAULT_WALLPAPER_ID;
  const exists =
    WALLPAPERS.some((w) => w.id === saved) ||
    customWallpapersAtom.get().some((w) => w.id === saved);
  return exists ? saved : DEFAULT_WALLPAPER_ID;
}

export const wallpaperIdAtom = atom<string>(resolveInitialWallpaperId());
export const wallpaperDimAtom = atom<number>(lsNum("bb.wallpaper.dim", 0.22));
export const wallpaperBlurAtom = atom<number>(lsNum("bb.wallpaper.blur", 0));
export const themeModeAtom = atom<"dark" | "light">(
  (lsGet("bb.theme") as "dark" | "light") || "dark",
);
export const showDesktopWidgetAtom = atom<boolean>(lsBool("bb.desktop.widget", true));

export function resolveWallpaper(
  id: string,
  customList: WallpaperDef[] = customWallpapersAtom.get(),
): WallpaperDef {
  return (
    customList.find((w) => w.id === id) ??
    WALLPAPERS.find((w) => w.id === id) ??
    WALLPAPERS[0]
  );
}

export function setWallpaper(id: string): void {
  wallpaperIdAtom.set(id);
  lsSet("bb.wallpaper", id);
}

export function addCustomWallpaper(opts: {
  label: string;
  src: string;
  theme?: "dark" | "light";
}): { ok: boolean; error?: string; wallpaper?: WallpaperDef } {
  const cleanSrc = opts.src.trim();
  if (!cleanSrc || !isSafeWallpaperSrc(cleanSrc)) {
    return {
      ok: false,
      error: "Use an https://, http://, or standard raster image file.",
    };
  }
  const wp: WallpaperDef = {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: opts.label.trim().slice(0, 32) || "Custom Wallpaper",
    kind: "image",
    src: cleanSrc,
    theme: opts.theme ?? "dark",
    custom: true,
  };
  const next = [...customWallpapersAtom.get(), wp];
  try {
    window.localStorage.setItem(CUSTOM_WP_KEY, JSON.stringify(next));
  } catch {
    return {
      ok: false,
      error: "Image is too large for browser storage. Try a smaller image or URL.",
    };
  }
  customWallpapersAtom.set(next);
  setWallpaper(wp.id);
  return { ok: true, wallpaper: wp };
}

export function removeCustomWallpaper(id: string): void {
  const next = customWallpapersAtom.get().filter((w) => w.id !== id);
  customWallpapersAtom.set(next);
  try {
    window.localStorage.setItem(CUSTOM_WP_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (wallpaperIdAtom.get() === id) {
    setWallpaper(DEFAULT_WALLPAPER_ID);
  }
}

export function setWallpaperDim(dim: number): void {
  const clamped = Math.max(0, Math.min(0.7, dim));
  wallpaperDimAtom.set(clamped);
  lsSet("bb.wallpaper.dim", String(clamped));
}

export function setWallpaperBlur(px: number): void {
  const clamped = Math.max(0, Math.min(24, Math.round(px)));
  wallpaperBlurAtom.set(clamped);
  lsSet("bb.wallpaper.blur", String(clamped));
}

export function setThemeMode(mode: "dark" | "light"): void {
  themeModeAtom.set(mode);
  lsSet("bb.theme", mode);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = mode;
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.classList.toggle("light", mode === "light");
  }
}

export function toggleDesktopWidget(next?: boolean): void {
  const v = typeof next === "boolean" ? next : !showDesktopWidgetAtom.get();
  showDesktopWidgetAtom.set(v);
  lsSet("bb.desktop.widget", String(v));
}

// Initialize document theme attribute immediately
if (typeof document !== "undefined") {
  const mode = themeModeAtom.get();
  document.documentElement.dataset.theme = mode;
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.documentElement.classList.toggle("light", mode === "light");
}
