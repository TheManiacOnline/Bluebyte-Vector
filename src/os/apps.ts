// SPDX-License-Identifier: GPL-2.0-only
import { distroIdAtom, getVm, notifyToast } from "./kernel";
import { createTerminalTab } from "./wterms";
import { openOrFocusWindow, type WindowKind } from "./wm";
import { atom } from "./store";

export type AppCategory = "system" | "tools" | "runtimes" | "servers" | "graphics";

export interface CatalogApp {
  id: string;
  name: string;
  summary: string;
  category: AppCategory;
  builtin?: WindowKind;
  binary?: string;
  debianPkg?: string;
  alpinePkg?: string;
  launchCmd?: string;
  gui?: "display" | "wayland" | "browser";
  port?: number;
}

export const CATALOG_APPS: CatalogApp[] = [
  // Built-in Workstation Apps
  {
    id: "terminal",
    name: "Terminal",
    summary: "Multi-tab Linux shell & console (@wterm/dom)",
    category: "system",
    builtin: "terminal",
  },
  {
    id: "display",
    name: "Display",
    summary: "virtio-gpu 3D virgl WebGL2 & /dev/fb0 output",
    category: "system",
    builtin: "display",
  },
  {
    id: "browser",
    name: "Guest Browser",
    summary: "Preview servers running on guest 127.0.0.1",
    category: "system",
    builtin: "browser",
  },
  {
    id: "files",
    name: "Files",
    summary: "Browse /mnt/bluebyte (9p) & live Linux rootfs",
    category: "system",
    builtin: "files",
  },
  {
    id: "system-info",
    name: "System Monitor",
    summary: "CPU, memory, processes, kernel log & GPU stats",
    category: "system",
    builtin: "system-info",
  },
  {
    id: "settings",
    name: "Settings",
    summary: "Distro, vCPU, RAM, OPFS, Tailscale & appearance",
    category: "system",
    builtin: "settings",
  },
  {
    id: "about",
    name: "About BlueByte",
    summary: "Vector release info, kernel & license credits",
    category: "system",
    builtin: "about",
  },

  // Curated CLI & Developer Tools (apt / apk backed)
  {
    id: "fetch",
    name: "Vector Fetch",
    summary: "areofyl/fetch system summary with Blue V banner",
    category: "tools",
    binary: "fetch",
    launchCmd: "fetch; echo ''; echo 'Press Enter to exit...'; read _",
  },
  {
    id: "neovim",
    name: "Neovim",
    summary: "Hyperextensible Vim-based terminal editor",
    category: "tools",
    binary: "nvim",
    debianPkg: "neovim",
    alpinePkg: "neovim",
    launchCmd: "nvim",
  },
  {
    id: "btop",
    name: "btop++",
    summary: "Resource & process monitor in the terminal",
    category: "tools",
    binary: "btop",
    debianPkg: "btop",
    alpinePkg: "btop",
    launchCmd: "btop",
  },
  {
    id: "git",
    name: "Git + Tig",
    summary: "Version control & ncurses repository browser",
    category: "tools",
    binary: "tig",
    debianPkg: "git tig",
    alpinePkg: "git tig",
    launchCmd: "tig || git --version",
  },
  {
    id: "tmux",
    name: "tmux",
    summary: "Terminal multiplexer & persistent sessions",
    category: "tools",
    binary: "tmux",
    debianPkg: "tmux",
    alpinePkg: "tmux",
    launchCmd: "tmux",
  },

  // Runtimes & Servers
  {
    id: "python3",
    name: "Python 3",
    summary: "Interactive Python REPL & built-in HTTP server",
    category: "runtimes",
    binary: "python3",
    debianPkg: "python3",
    alpinePkg: "python3",
    launchCmd: "python3",
  },
  {
    id: "nodejs",
    name: "Node.js",
    summary: "JavaScript server runtime inside Linux guest",
    category: "runtimes",
    binary: "node",
    debianPkg: "nodejs npm",
    alpinePkg: "nodejs npm",
    launchCmd: "node",
  },
  {
    id: "nginx",
    name: "nginx",
    summary: "Start HTTP server on port 80 & preview in Browser",
    category: "servers",
    binary: "nginx",
    debianPkg: "nginx",
    alpinePkg: "nginx",
    launchCmd: "nginx && echo 'nginx started on port 80' && bb-open 80",
    gui: "browser",
    port: 80,
  },
  {
    id: "sqlite3",
    name: "SQLite",
    summary: "Embedded SQL database engine CLI",
    category: "servers",
    binary: "sqlite3",
    debianPkg: "sqlite3",
    alpinePkg: "sqlite",
    launchCmd: "sqlite3",
  },

  // Graphics, KMS & Wayland Desktop Apps
  {
    id: "kmscube",
    name: "KMS Cube",
    summary: "OpenGL ES rotating cube over virtio-gpu virgl",
    category: "graphics",
    binary: "kmscube",
    debianPkg: "kmscube",
    alpinePkg: "kmscube",
    launchCmd: "kmscube",
    gui: "display",
  },
  {
    id: "vkcube",
    name: "Vulkan Cube",
    summary: "WebGPU-backed Vulkan swapchain validation cube",
    category: "graphics",
    binary: "vkcube",
    debianPkg: "vulkan-tools",
    alpinePkg: "vulkan-tools",
    launchCmd: "vkcube",
    gui: "display",
  },
  {
    id: "l3afpad",
    name: "L3afpad",
    summary: "Lightweight GTK text editor over Wayland",
    category: "graphics",
    binary: "l3afpad",
    debianPkg: "l3afpad",
    alpinePkg: "l3afpad",
    launchCmd: "WAYLAND_DISPLAY=wayland-0 l3afpad",
    gui: "wayland",
  },
  {
    id: "galculator",
    name: "Galculator",
    summary: "GTK scientific calculator over Wayland",
    category: "graphics",
    binary: "galculator",
    debianPkg: "galculator",
    alpinePkg: "galculator",
    launchCmd: "WAYLAND_DISPLAY=wayland-0 galculator",
    gui: "wayland",
  },
];

export const installedMapAtom = atom<Record<string, boolean>>({});

export async function refreshInstalledApps(): Promise<void> {
  const vm = getVm();
  if (!vm) return;
  const bins = CATALOG_APPS.map((a) => a.binary).filter((b): b is string => Boolean(b));
  if (!bins.length) return;
  const cmd = bins
    .map(
      (b) =>
        `p=$(command -v ${b} 2>/dev/null) && [ -n "$p" ] && ! grep -q "bb-auto-shim" "$p" 2>/dev/null && echo "${b}:1" || echo "${b}:0"`,
    )
    .join("; ");
  const res = await vm.exec("/bin/sh", ["-c", cmd], { timeout: 3000 }).catch(() => null);
  if (!res?.stdout) return;
  const next: Record<string, boolean> = {};
  for (const line of res.stdout.split("\n")) {
    const [bin, flag] = line.trim().split(":");
    if (bin) next[bin] = flag === "1";
  }
  installedMapAtom.set(next);
}

export async function launchCatalogApp(app: CatalogApp): Promise<void> {
  if (app.builtin) {
    openOrFocusWindow({
      kind: app.builtin,
      title: app.name,
      appId: app.id,
      singleton: true,
    });
    return;
  }

  const vm = getVm();
  if (!vm) {
    notifyToast("Kernel Not Ready", "Wait for Linux to finish booting first.", "warn");
    return;
  }

  if (app.binary) {
    const check = await vm
      .exec(
        "/bin/sh",
        [
          "-c",
          `p=$(command -v ${app.binary} 2>/dev/null) && [ -n "$p" ] && ! grep -q "bb-auto-shim" "$p" 2>/dev/null && echo OK`,
        ],
        { timeout: 2500 },
      )
      .catch(() => null);

    if (!check?.stdout?.includes("OK")) {
      const pkg = distroIdAtom.get() === "alpine" ? app.alpinePkg : app.debianPkg;
      if (pkg) {
        openOrFocusWindow({
          id: `install-${app.id}`,
          kind: "installer",
          title: `Install ${app.name}`,
          appId: "installer",
          props: {
            pkgName: pkg,
            pkgTitle: app.name,
            pkgDesc: app.summary,
            pkgBin: app.binary,
          },
        });
        return;
      }
    }
  }

  if (app.gui === "display") {
    openOrFocusWindow({ kind: "display", title: "Display", singleton: true });
    await createTerminalTab({
      command: "/bin/sh",
      args: ["-lc", `${app.launchCmd || app.binary}; exec "\${SHELL:-/bin/sh}"`],
      label: app.name,
    });
    return;
  }

  if (app.gui === "wayland") {
    notifyToast(`Launching ${app.name}`, "Starting Wayland surface via wland…");
    void vm.exec("/bin/sh", ["-lc", `${app.launchCmd || app.binary} >/dev/null 2>&1 &`], {
      timeout: 3000,
    });
    return;
  }

  openOrFocusWindow({ kind: "terminal", title: "Terminal", singleton: true });
  await createTerminalTab({
    command: "/bin/sh",
    args: ["-lc", `${app.launchCmd || app.binary}; exec "\${SHELL:-/bin/sh}"`],
    label: app.name,
  });
}
