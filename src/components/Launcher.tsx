// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useStore } from "../os/store";
import { launcherOpenAtom } from "../os/wm";
import {
  CATALOG_APPS,
  installedMapAtom,
  launchCatalogApp,
  refreshInstalledApps,
  type AppCategory,
} from "../os/apps";
import { distroIdAtom } from "../os/kernel";
import { AppKindIcon } from "./Icons";

const CATEGORIES: Array<{ id: "all" | AppCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "system", label: "System" },
  { id: "tools", label: "CLI Tools" },
  { id: "runtimes", label: "Runtimes" },
  { id: "servers", label: "Servers" },
  { id: "graphics", label: "Graphics & Wayland" },
];

export function Launcher() {
  const open = useStore(launcherOpenAtom);
  const installed = useStore(installedMapAtom);
  const distro = useStore(distroIdAtom);

  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"all" | AppCategory>("all");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
      void refreshInstalledApps();
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOG_APPS.filter((a) => {
      if (cat !== "all" && a.category !== cat) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
      );
    });
  }, [query, cat]);

  useEffect(() => {
    if (selected >= filtered.length) setSelected(Math.max(0, filtered.length - 1));
  }, [filtered.length, selected]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      launcherOpenAtom.set(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      setSelected((s) => Math.min(filtered.length - 1, s + 1));
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter" && filtered[selected]) {
      e.preventDefault();
      const target = filtered[selected];
      launcherOpenAtom.set(false);
      void launchCatalogApp(target);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[960] flex flex-col items-center justify-start bg-black/55 px-4 pt-16 backdrop-blur-xl"
      onClick={() => launcherOpenAtom.set(false)}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-[var(--bb-border-strong)] bb-glass p-5 text-[var(--bb-fg)] bb-window-shadow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--bb-border)] pb-3">
          <Search className="h-4 w-4 text-[var(--bb-fg-muted)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            placeholder="Search apps, Linux tools, Wayland GUI packages…"
            className="flex-1 bg-transparent text-sm text-[var(--bb-fg)] placeholder-[var(--bb-fg-dim)] outline-none"
          />
          <button
            onClick={() => launcherOpenAtom.set(false)}
            className="rounded-lg p-1 text-[var(--bb-fg-muted)] hover:bg-white/[0.08] hover:text-[var(--bb-fg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setCat(c.id);
                setSelected(0);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                cat === c.id
                  ? "bg-[var(--bb-accent-soft)] text-blue-400"
                  : "text-[var(--bb-fg-muted)] hover:bg-white/[0.06] hover:text-[var(--bb-fg)]"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid max-h-[60vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-3">
          {filtered.map((app, idx) => {
            const isBuiltin = Boolean(app.builtin);
            const hasBinary = app.binary ? installed[app.binary] === true : isBuiltin;
            const pkg = distro === "alpine" ? app.alpinePkg : app.debianPkg;

            return (
              <button
                key={app.id}
                onClick={() => {
                  launcherOpenAtom.set(false);
                  void launchCatalogApp(app);
                }}
                onMouseEnter={() => setSelected(idx)}
                className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                  idx === selected
                    ? "border-blue-500/40 bg-[var(--bb-accent-soft)]"
                    : "border-[var(--bb-border)] bg-white/[0.02] hover:bg-white/[0.05]"
                }`}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bb-border)] bg-white/[0.05] text-blue-400">
                  <AppKindIcon kind={app.builtin} appId={app.id} className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-[var(--bb-fg)]">
                      {app.name}
                    </span>
                    {!isBuiltin && (
                      <span className="shrink-0 font-mono text-[10px] text-[var(--bb-fg-dim)]">
                        {hasBinary ? "Ready" : pkg ? (distro === "alpine" ? "apk" : "apt") : ""}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--bb-fg-muted)]">
                    {app.summary}
                  </div>
                </div>
              </button>
            );
          })}

          {filtered.length === 0 && (
            <div className="col-span-full py-10 text-center text-xs text-[var(--bb-fg-muted)]">
              No matching apps found. Open Terminal to install any Debian 13 or Alpine package directly.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
