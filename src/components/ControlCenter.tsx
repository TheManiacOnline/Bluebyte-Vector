// SPDX-License-Identifier: GPL-2.0-only
import {
  Camera,
  HardDrive,
  LayoutPanelTop,
  Mic,
  Moon,
  PauseCircle,
  Power,
  RotateCcw,
  Settings,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useStore } from "../os/store";
import {
  bootPhaseAtom,
  confirmPromptAtom,
  rebootKernel,
  resetPersistentDataDisk,
  setAudioMuted,
  soundOutStateAtom,
  stopKernel,
  suspendAndSaveSnapshot,
} from "../os/kernel";
import {
  WALLPAPERS,
  customWallpapersAtom,
  setThemeMode,
  setWallpaper,
  showDesktopWidgetAtom,
  themeModeAtom,
  toggleDesktopWidget,
  wallpaperIdAtom,
} from "../os/wallpapers";
import { openOrFocusWindow } from "../os/wm";

export function ControlCenter({ onClose }: { onClose: () => void }) {
  const theme = useStore(themeModeAtom);
  const wpId = useStore(wallpaperIdAtom);
  const customWps = useStore(customWallpapersAtom);
  const showWidget = useStore(showDesktopWidgetAtom);
  const sound = useStore(soundOutStateAtom);
  const phase = useStore(bootPhaseAtom);
  const allWallpapers = [...WALLPAPERS, ...customWps];

  return (
    <div
      className="fixed top-9 right-2 z-[950] w-80 rounded-xl border border-[var(--bb-border-strong)] bb-glass p-3.5 text-[var(--bb-fg)] bb-window-shadow"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setThemeMode(theme === "dark" ? "light" : "dark")}
          className="flex items-center gap-2.5 rounded-lg border border-[var(--bb-border)] bg-white/[0.04] px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.08]"
        >
          {theme === "dark" ? <Moon className="h-4 w-4 text-blue-400" /> : <Sun className="h-4 w-4 text-amber-500" />}
          <div>
            <div className="font-medium">Appearance</div>
            <div className="text-[10px] text-[var(--bb-fg-muted)]">
              {theme === "dark" ? "Dark" : "Light"}
            </div>
          </div>
        </button>

        <button
          onClick={() => toggleDesktopWidget()}
          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
            showWidget
              ? "border-blue-500/40 bg-[var(--bb-accent-soft)]"
              : "border-[var(--bb-border)] bg-white/[0.04] hover:bg-white/[0.08]"
          }`}
        >
          <LayoutPanelTop className="h-4 w-4 text-blue-400" />
          <div>
            <div className="font-medium">Resources</div>
            <div className="text-[10px] text-[var(--bb-fg-muted)]">
              {showWidget ? "Shown" : "Hidden"}
            </div>
          </div>
        </button>

        <button
          onClick={() => setAudioMuted(!sound.muted)}
          className="flex items-center gap-2.5 rounded-lg border border-[var(--bb-border)] bg-white/[0.04] px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.08]"
        >
          {sound.muted ? (
            <VolumeX className="h-4 w-4 text-[var(--bb-fg-dim)]" />
          ) : (
            <Volume2 className="h-4 w-4 text-blue-400" />
          )}
          <div>
            <div className="font-medium">Audio Out</div>
            <div className="text-[10px] text-[var(--bb-fg-muted)]">
              {sound.muted ? "Muted" : sound.state}
            </div>
          </div>
        </button>

        <button
          onClick={() => {
            onClose();
            openOrFocusWindow({
              kind: "settings",
              title: "Settings",
              singleton: true,
              props: { initialTab: "devices" },
            });
          }}
          className="flex items-center gap-2.5 rounded-lg border border-[var(--bb-border)] bg-white/[0.04] px-3 py-2 text-left text-xs transition-colors hover:bg-white/[0.08]"
        >
          <div className="flex items-center gap-1 text-[var(--bb-fg-muted)]">
            <Mic className="h-3.5 w-3.5" />
            <Camera className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="font-medium">Hardware</div>
            <div className="text-[10px] text-[var(--bb-fg-muted)]">USB, Serial, BLE</div>
          </div>
        </button>
      </div>

      {/* Wallpaper quick swatches */}
      <div className="mt-3 border-t border-[var(--bb-border)] pt-3">
        <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[var(--bb-fg-muted)]">
          <span>Wallpaper</span>
          <button
            onClick={() => {
              onClose();
              openOrFocusWindow({
                kind: "settings",
                title: "Settings",
                singleton: true,
                props: { initialTab: "desktop" },
              });
            }}
            className="text-[10px] text-blue-400 hover:underline"
          >
            Customize
          </button>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {allWallpapers.map((wp) => (
            <button
              key={wp.id}
              onClick={() => setWallpaper(wp.id)}
              title={wp.label}
              className={`h-8 overflow-hidden rounded-md border transition-all ${
                wpId === wp.id
                  ? "border-blue-400 ring-1 ring-blue-400"
                  : "border-[var(--bb-border)] opacity-80 hover:opacity-100"
              }`}
            >
              {wp.kind === "image" && wp.src ? (
                <img
                  src={wp.src}
                  alt={wp.label}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full" style={{ background: wp.gradient }} />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Session / Power controls */}
      <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-[var(--bb-border)] pt-3 text-xs">
        <button
          disabled={phase !== "ready"}
          onClick={() => {
            onClose();
            void suspendAndSaveSnapshot();
          }}
          className="flex items-center gap-2 rounded-lg border border-[var(--bb-border)] px-2.5 py-1.5 hover:bg-white/[0.06] disabled:opacity-40"
        >
          <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
          <span>Suspend</span>
        </button>

        <button
          onClick={() => {
            onClose();
            void rebootKernel();
          }}
          className="flex items-center gap-2 rounded-lg border border-[var(--bb-border)] px-2.5 py-1.5 hover:bg-white/[0.06]"
        >
          <RotateCcw className="h-3.5 w-3.5 text-blue-400" />
          <span>Restart VM</span>
        </button>

        <button
          onClick={() => {
            onClose();
            void stopKernel();
          }}
          className="flex items-center gap-2 rounded-lg border border-[var(--bb-border)] px-2.5 py-1.5 hover:bg-white/[0.06]"
        >
          <Power className="h-3.5 w-3.5 text-[var(--bb-fg-muted)]" />
          <span>Power Off</span>
        </button>

        <button
          onClick={() => {
            onClose();
            confirmPromptAtom.set({
              title: "Reset /data Persistent Disk?",
              body: "All files saved inside the guest OS root overlay (/data) and saved snapshots will be erased. Your /mnt/bluebyte 9p folder stays intact.",
              confirmLabel: "Reset Disk",
              danger: true,
              onConfirm: async () => {
                await resetPersistentDataDisk();
              },
            });
          }}
          className="flex items-center gap-2 rounded-lg border border-red-500/25 px-2.5 py-1.5 text-red-400 hover:bg-red-500/10"
        >
          <HardDrive className="h-3.5 w-3.5" />
          <span>Reset Disk</span>
        </button>
      </div>

      <button
        onClick={() => {
          onClose();
          openOrFocusWindow({ kind: "settings", title: "Settings", singleton: true });
        }}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/[0.05] py-1.5 text-xs text-[var(--bb-fg-muted)] hover:bg-white/[0.1] hover:text-[var(--bb-fg)]"
      >
        <Settings className="h-3.5 w-3.5" />
        All Settings…
      </button>
    </div>
  );
}
