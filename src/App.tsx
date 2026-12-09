// SPDX-License-Identifier: GPL-2.0-only
import { useEffect } from "react";
import { ensureInitialBoot } from "./os/kernel";
import { ensurePreviewServiceWorker } from "./os/preview";
import { launcherOpenAtom, openOrFocusWindow } from "./os/wm";
import { createTerminalTab } from "./os/wterms";
import { Wallpaper } from "./components/Wallpaper";
import { TopBar } from "./components/TopBar";
import { DesktopWidget } from "./components/Widget";
import { Workspace } from "./components/Workspace";
import { Dock } from "./components/Dock";
import { Launcher } from "./components/Launcher";
import { Overlays } from "./components/Overlays";
import { BootScreen } from "./components/BootScreen";

export function App() {
  useEffect(() => {
    openOrFocusWindow({
      kind: "terminal",
      title: "Terminal",
      singleton: true,
    });
    void ensurePreviewServiceWorker();
    ensureInitialBoot();

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey || e.altKey) && e.code === "Space") {
        e.preventDefault();
        launcherOpenAtom.update((v) => !v);
      } else if (e.altKey && e.key === "Enter") {
        e.preventDefault();
        openOrFocusWindow({ kind: "terminal", title: "Terminal", singleton: true });
        void createTerminalTab({ label: "user@unkernel" });
      } else if (e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openOrFocusWindow({ kind: "system-info", title: "System Monitor", singleton: true });
      } else if (e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        openOrFocusWindow({ kind: "display", title: "Display", singleton: true });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <Wallpaper />
      <TopBar />
      <DesktopWidget />
      <Workspace />
      <Dock />
      <Launcher />
      <BootScreen />
      <Overlays />
    </div>
  );
}

export default App;
