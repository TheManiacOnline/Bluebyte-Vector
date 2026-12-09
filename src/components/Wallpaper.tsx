// SPDX-License-Identifier: GPL-2.0-only
import { useStore } from "../os/store";
import {
  customWallpapersAtom,
  resolveWallpaper,
  wallpaperBlurAtom,
  wallpaperDimAtom,
  wallpaperIdAtom,
} from "../os/wallpapers";

export function Wallpaper() {
  const id = useStore(wallpaperIdAtom);
  const custom = useStore(customWallpapersAtom);
  const dim = useStore(wallpaperDimAtom);
  const blur = useStore(wallpaperBlurAtom);

  const wp = resolveWallpaper(id, custom);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none">
      {wp.kind === "image" && wp.src ? (
        <img
          src={wp.src}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover transition-[filter] duration-300"
          style={{
            filter: blur > 0 ? `blur(${blur}px)` : undefined,
            transform: blur > 0 ? "scale(1.04)" : undefined,
          }}
        />
      ) : (
        <div
          className="h-full w-full"
          style={{
            background: wp.gradient,
            filter: blur > 0 ? `blur(${blur}px)` : undefined,
          }}
        />
      )}
      {dim > 0 && (
        <div
          className="absolute inset-0 bg-black transition-opacity duration-300"
          style={{ opacity: dim }}
        />
      )}
    </div>
  );
}
