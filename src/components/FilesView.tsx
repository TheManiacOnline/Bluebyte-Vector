// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useState } from "react";
import {
  ChevronRight,
  Download,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { useStore } from "../os/store";
import {
  createDirInVFS,
  deleteItemInVFS,
  resolveVfsPath,
  vfsVersionAtom,
  writeFileToVFS,
} from "../os/vfs";
import { bootPhaseAtom, getVm, notifyToast } from "../os/kernel";

type SourceMode = "host9p" | "guestfs";

interface GuestEntry {
  name: string;
  isDir: boolean;
  size: string;
}

export function FilesView() {
  const vfsVer = useStore(vfsVersionAtom);
  const phase = useStore(bootPhaseAtom);

  const [mode, setMode] = useState<SourceMode>("host9p");
  const [hostPath, setHostPath] = useState<string[]>([]);
  const [guestPath, setGuestPath] = useState<string>("/root");
  const [guestEntries, setGuestEntries] = useState<GuestEntry[]>([]);
  const [guestLoading, setGuestLoading] = useState(false);

  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    fullPath: string;
    content: string;
    dirty: boolean;
  } | null>(null);
  const [newName, setNewName] = useState("");
  const [creatingKind, setCreatingKind] = useState<null | "file" | "folder">(null);

  const hostNode = resolveVfsPath(hostPath);
  const hostItems =
    hostNode && hostNode.type === "folder"
      ? Object.entries(hostNode.children).sort(([aName, a], [bName, b]) => {
          if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
          return aName.localeCompare(bName);
        })
      : [];

  const loadGuestDir = async (dirPath: string) => {
    const vm = getVm();
    if (!vm) return;
    setGuestLoading(true);
    try {
      const safe = dirPath.replace(/\0/g, "").replace(/'/g, "'\\''");
      const res = await vm.exec(
        "/bin/sh",
        [
          "-c",
          `cd '${safe}' 2>/dev/null && ls -1ApL --group-directories-first 2>/dev/null || ls -1Ap '${safe}' 2>/dev/null`,
        ],
        { user: "root", timeout: 4000 },
      );
      const list: GuestEntry[] = [];
      for (const raw of (res.stdout || "").split("\n")) {
        const line = raw.trim();
        if (!line) continue;
        const isDir = line.endsWith("/");
        const name = isDir ? line.slice(0, -1) : line;
        if (!name || name === "." || name === "..") continue;
        list.push({ name, isDir, size: "" });
      }
      setGuestEntries(list);
    } finally {
      setGuestLoading(false);
    }
  };

  useEffect(() => {
    if (mode === "guestfs" && phase === "ready") {
      void loadGuestDir(guestPath);
    }
  }, [mode, guestPath, phase, vfsVer]);

  const openHostFile = (name: string, content: string) => {
    setSelectedFile({
      name,
      fullPath: "/" + [...hostPath, name].join("/"),
      content,
      dirty: false,
    });
  };

  const openGuestFile = async (name: string) => {
    const vm = getVm();
    if (!vm) return;
    const full = `${guestPath === "/" ? "" : guestPath}/${name}`.replace(/\0/g, "");
    const safe = full.replace(/'/g, "'\\''");
    const res = await vm.exec("/bin/sh", ["-c", `head -c 65536 '${safe}' 2>/dev/null`], {
      user: "root",
      timeout: 3000,
    });
    setSelectedFile({
      name,
      fullPath: full,
      content: res.stdout || "",
      dirty: false,
    });
  };

  const saveSelectedFile = async () => {
    if (!selectedFile) return;
    if (mode === "host9p") {
      writeFileToVFS(hostPath, selectedFile.name, selectedFile.content);
      setSelectedFile({ ...selectedFile, dirty: false });
      notifyToast("Saved", `/mnt/bluebyte${selectedFile.fullPath}`, "success");
      return;
    }
    const vm = getVm();
    if (!vm) return;
    const safe = selectedFile.fullPath.replace(/\0/g, "").replace(/'/g, "'\\''");
    await vm.exec("/bin/sh", ["-c", `cat > '${safe}'`], {
      user: "root",
      input: new TextEncoder().encode(selectedFile.content),
      timeout: 4000,
    });
    setSelectedFile({ ...selectedFile, dirty: false });
    notifyToast("Saved", selectedFile.fullPath, "success");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim().replace(/[/\\]/g, "");
    if (!trimmed || !creatingKind) return;
    if (mode === "host9p") {
      if (creatingKind === "folder") createDirInVFS(hostPath, trimmed);
      else writeFileToVFS(hostPath, trimmed, "");
    } else {
      const vm = getVm();
      if (vm) {
        const target = `${guestPath === "/" ? "" : guestPath}/${trimmed}`
          .replace(/\0/g, "")
          .replace(/'/g, "'\\''");
        await vm.exec(
          "/bin/sh",
          ["-c", creatingKind === "folder" ? `mkdir -p '${target}'` : `touch '${target}'`],
          { user: "root", timeout: 3000 },
        );
        void loadGuestDir(guestPath);
      }
    }
    setNewName("");
    setCreatingKind(null);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bb-surface-solid)] text-[var(--bb-fg)]">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bb-border)] px-3 py-2 text-xs">
        <div className="flex items-center gap-1 rounded-lg border border-[var(--bb-border)] bg-black/20 p-0.5">
          <button
            onClick={() => {
              setMode("host9p");
              setSelectedFile(null);
            }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              mode === "host9p"
                ? "bg-[var(--bb-accent-soft)] text-blue-400"
                : "text-[var(--bb-fg-muted)] hover:text-[var(--bb-fg)]"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>/mnt/bluebyte (9p)</span>
          </button>
          <button
            onClick={() => {
              setMode("guestfs");
              setSelectedFile(null);
            }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              mode === "guestfs"
                ? "bg-[var(--bb-accent-soft)] text-blue-400"
                : "text-[var(--bb-fg-muted)] hover:text-[var(--bb-fg)]"
            }`}
          >
            <Folder className="h-3.5 w-3.5" />
            <span>Linux Rootfs (/)</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setCreatingKind("file")}
            className="flex items-center gap-1 rounded-md border border-[var(--bb-border)] px-2 py-1 text-[11px] hover:bg-white/[0.06]"
          >
            <FilePlus className="h-3.5 w-3.5" />
            <span>New File</span>
          </button>
          <button
            onClick={() => setCreatingKind("folder")}
            className="flex items-center gap-1 rounded-md border border-[var(--bb-border)] px-2 py-1 text-[11px] hover:bg-white/[0.06]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Folder</span>
          </button>
          {mode === "guestfs" && (
            <button
              onClick={() => void loadGuestDir(guestPath)}
              className="rounded-md border border-[var(--bb-border)] p-1 hover:bg-white/[0.06]"
              title="Refresh directory"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${guestLoading ? "animate-spin" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {/* Breadcrumbs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--bb-border)] bg-black/15 px-3 py-1.5 font-mono text-[11px] text-[var(--bb-fg-muted)]">
        {mode === "host9p" ? (
          <>
            <button onClick={() => setHostPath([])} className="hover:text-[var(--bb-fg)]">
              /mnt/bluebyte
            </button>
            {hostPath.map((seg, i) => (
              <span key={`${seg}-${i}`} className="flex items-center gap-1">
                <ChevronRight className="h-3 w-3 opacity-50" />
                <button
                  onClick={() => setHostPath(hostPath.slice(0, i + 1))}
                  className="hover:text-[var(--bb-fg)]"
                >
                  {seg}
                </button>
              </span>
            ))}
          </>
        ) : (
          <>
            <button onClick={() => setGuestPath("/")} className="hover:text-[var(--bb-fg)]">
              /
            </button>
            {guestPath
              .split("/")
              .filter(Boolean)
              .map((seg, i, arr) => (
                <span key={`${seg}-${i}`} className="flex items-center gap-1">
                  <ChevronRight className="h-3 w-3 opacity-50" />
                  <button
                    onClick={() => setGuestPath("/" + arr.slice(0, i + 1).join("/"))}
                    className="hover:text-[var(--bb-fg)]"
                  >
                    {seg}
                  </button>
                </span>
              ))}
          </>
        )}
      </div>

      {creatingKind && (
        <form
          onSubmit={handleCreate}
          className="flex items-center gap-2 border-b border-[var(--bb-border)] bg-[var(--bb-accent-soft)] px-3 py-1.5 text-xs"
        >
          <span className="text-[11px] font-medium">
            New {creatingKind === "folder" ? "Folder" : "File"}:
          </span>
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="name…"
            className="flex-1 rounded border border-[var(--bb-border-strong)] bg-black/30 px-2 py-0.5 font-mono text-xs outline-none"
          />
          <button
            type="submit"
            className="rounded bg-blue-600 px-2.5 py-0.5 text-[11px] font-medium text-white"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setCreatingKind(null)}
            className="rounded px-2 py-0.5 text-[11px] text-[var(--bb-fg-muted)] hover:bg-white/10"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Split Directory List + File Inspector */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <div className="min-h-0 flex-1 overflow-y-auto border-b border-[var(--bb-border)] p-2 sm:max-w-[300px] sm:border-r sm:border-b-0">
          {mode === "host9p" ? (
            <div className="space-y-0.5">
              {hostPath.length > 0 && (
                <button
                  onClick={() => setHostPath((p) => p.slice(0, -1))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
                >
                  <Folder className="h-4 w-4" />
                  <span>..</span>
                </button>
              )}
              {hostItems.map(([name, node]) => (
                <div
                  key={name}
                  className="group flex items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-white/[0.06]"
                >
                  <button
                    onClick={() => {
                      if (node.type === "folder") {
                        setHostPath((p) => [...p, name]);
                        setSelectedFile(null);
                      } else {
                        openHostFile(name, node.content);
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {node.type === "folder" ? (
                      <Folder className="h-4 w-4 shrink-0 text-blue-400" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-[var(--bb-fg-muted)]" />
                    )}
                    <span className="truncate font-mono text-[11px]">{name}</span>
                  </button>
                  <button
                    onClick={() => {
                      deleteItemInVFS(hostPath, name);
                      if (selectedFile?.name === name) setSelectedFile(null);
                    }}
                    className="hidden rounded p-1 text-[var(--bb-fg-dim)] hover:text-red-400 group-hover:block"
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : phase !== "ready" ? (
            <div className="p-4 text-xs text-[var(--bb-fg-muted)]">
              Waiting for Linux kernel to mount rootfs…
            </div>
          ) : (
            <div className="space-y-0.5">
              {guestPath !== "/" && (
                <button
                  onClick={() => {
                    const parts = guestPath.split("/").filter(Boolean);
                    parts.pop();
                    setGuestPath("/" + parts.join("/"));
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
                >
                  <Folder className="h-4 w-4" />
                  <span>..</span>
                </button>
              )}
              {guestEntries.map((entry) => (
                <button
                  key={entry.name}
                  onClick={() => {
                    if (entry.isDir) {
                      setGuestPath(
                        `${guestPath === "/" ? "" : guestPath}/${entry.name}`,
                      );
                      setSelectedFile(null);
                    } else {
                      void openGuestFile(entry.name);
                    }
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.06]"
                >
                  {entry.isDir ? (
                    <Folder className="h-4 w-4 shrink-0 text-blue-400" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-[var(--bb-fg-muted)]" />
                  )}
                  <span className="truncate font-mono text-[11px]">{entry.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Editor / Preview */}
        <div className="flex min-h-0 flex-1 flex-col">
          {selectedFile ? (
            <>
              <div className="flex items-center justify-between border-b border-[var(--bb-border)] px-3 py-1.5 text-[11px]">
                <span className="truncate font-mono text-[var(--bb-fg-muted)]">
                  {selectedFile.fullPath}
                  {selectedFile.dirty ? " *" : ""}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      const blob = new Blob([selectedFile.content], { type: "text/plain" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = selectedFile.name;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="rounded border border-[var(--bb-border)] p-1 hover:bg-white/[0.08]"
                    title="Download file"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => void saveSelectedFile()}
                    disabled={!selectedFile.dirty}
                    className="flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-500 disabled:opacity-40"
                  >
                    <Save className="h-3 w-3" />
                    <span>Save</span>
                  </button>
                </div>
              </div>
              <textarea
                value={selectedFile.content}
                onChange={(e) =>
                  setSelectedFile({
                    ...selectedFile,
                    content: e.target.value,
                    dirty: true,
                  })
                }
                spellCheck={false}
                className="min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-xs leading-relaxed text-[var(--bb-fg)] outline-none"
              />
            </>
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-xs text-[var(--bb-fg-dim)]">
              Select a file to inspect or edit
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
