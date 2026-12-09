// SPDX-License-Identifier: GPL-2.0-only
import type { FsTree } from "unkernel/web";
import { atom } from "./store";

export interface VfsFileNode {
  type: "file";
  content: string;
}

export interface VfsFolderNode {
  type: "folder";
  name?: string;
  children: Record<string, VfsNode>;
}

export type VfsNode = VfsFileNode | VfsFolderNode;

export const VFS_STORAGE_KEY = "bluebyte_v_vfs";

export const DEFAULT_VFS: VfsFolderNode = {
  type: "folder",
  name: "root",
  children: {
    "welcome.txt": {
      type: "file",
      content: `========================================================
BlueByte V (Vector) — WebAssembly Linux Workstation
========================================================

Powered by pithings/unkernel (Linux 7.x compiled to WebAssembly)
running Alpine 3.24 or Debian 13 (Trixie) with live repositories.

WORKBENCH:
 - Terminal    : Multi-tab @wterm/dom PTYs + areofyl/fetch (Blue V)
 - Display     : virtio-gpu 3D virgl WebGL2 + /dev/fb0 framebuffer
 - Wayland     : Native Linux GUI apps mapped via wland compositor
 - Browser     : Preview guest localhost servers under /vm/<id>/<port>/
 - /mnt/bluebyte: Bidirectional 9p mount backed by host storage
`,
    },
    "readme.txt": {
      type: "file",
      content: `BlueByte V (Vector) Stack
-------------------------
Distro Image   : Alpine 3.24 (default) / Debian 13 (Trixie) via /api/distro
Kernel Engine  : pithings/unkernel v0.3.0-261202-b033dc7 (Wasm + JIT)
Terminal       : @wterm/dom 0.6.1
Compositor     : wland 0.1.0 (Wayland / Xwayland over vsock 1023)
Package System : APK / APT via fetchRoutes (/api/apt)
Host Mount     : /mnt/bluebyte (9p over virtio-vsock)
Storage        : OPFS extents / IndexedDB (/data) + .kwsnap snapshots
`,
    },
    "Notes": {
      type: "folder",
      children: {
        "quickstart.txt": {
          type: "file",
          content: `Quick commands to try inside BlueByte V (Vector):
1. fetch                     # Run areofyl/fetch with Blue V banner
2. sudo apk update           # Refresh Alpine 3.24 package index
3. sudo apk add neovim       # Install packages over /api/apt
4. bb-sshd start             # Start OpenSSH server for Tailscale SSH
5. python3 -m http.server 8080  # Then open Port 8080 in Guest Browser
`,
        },
      },
    },
    "Pictures": {
      type: "folder",
      children: {
        "vector_emblem.svg": {
          type: "file",
          content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <rect width="120" height="120" rx="22" fill="#090d16"/>
  <path d="M24 28L52 92H68L96 28H79L60 73L41 28H24Z" fill="#3b82f6"/>
  <path d="M49 28L60 53L71 28H49Z" fill="#93c5fd" opacity="0.7"/>
</svg>`,
        },
      },
    },
  },
};

export interface VfsMutation {
  op: "write" | "mkdir" | "delete";
  pathArr: string[];
  name: string;
  content?: string;
}

let vfsRoot: VfsFolderNode | null = null;
const mutationListeners = new Set<(m: VfsMutation) => void>();

export const vfsVersionAtom = atom(0);

function cloneDefault(): VfsFolderNode {
  return JSON.parse(JSON.stringify(DEFAULT_VFS)) as VfsFolderNode;
}

export function initVFS(): VfsFolderNode {
  if (vfsRoot) return vfsRoot;
  try {
    const raw =
      window.localStorage.getItem(VFS_STORAGE_KEY) ||
      window.localStorage.getItem("bluebyte_quadro_vfs");
    if (raw) {
      const parsed = JSON.parse(raw) as VfsFolderNode;
      if (parsed && parsed.type === "folder" && parsed.children) {
        parsed.children["welcome.txt"] = DEFAULT_VFS.children["welcome.txt"];
        parsed.children["readme.txt"] = DEFAULT_VFS.children["readme.txt"];
        vfsRoot = parsed;
        saveVFS();
        return vfsRoot;
      }
    }
  } catch {
    // fall back to defaults
  }
  vfsRoot = cloneDefault();
  saveVFS();
  return vfsRoot;
}

export function saveVFS(): void {
  if (!vfsRoot) return;
  try {
    window.localStorage.setItem(VFS_STORAGE_KEY, JSON.stringify(vfsRoot));
  } catch {
    // ignore quota failure
  }
  vfsVersionAtom.update((n) => n + 1);
}

export function getVfsRoot(): VfsFolderNode {
  return initVFS();
}

export function resolveVfsPath(pathArr: string[]): VfsNode | null {
  let curr: VfsNode = initVFS();
  for (const seg of pathArr) {
    if (!seg) continue;
    if (curr.type !== "folder" || !curr.children[seg]) return null;
    curr = curr.children[seg];
  }
  return curr;
}

export function vfsToFsTree(node?: VfsFolderNode): FsTree {
  const root = node || initVFS();
  const tree: FsTree = {};
  for (const [name, item] of Object.entries(root.children)) {
    if (item.type === "folder") {
      tree[name] = vfsToFsTree(item);
    } else {
      tree[name] = item.content ?? "";
    }
  }
  return tree;
}

export function onHostVfsMutate(cb: (m: VfsMutation) => void): () => void {
  mutationListeners.add(cb);
  return () => {
    mutationListeners.delete(cb);
  };
}

function emitMutation(m: VfsMutation): void {
  for (const cb of [...mutationListeners]) {
    try {
      cb(m);
    } catch {
      // ignore listener errors
    }
  }
}

export function ensureDirPathInVFS(pathArr: string[]): VfsFolderNode | null {
  let curr = initVFS();
  for (const seg of pathArr) {
    if (!seg) continue;
    const next = curr.children[seg];
    if (!next) {
      const folder: VfsFolderNode = { type: "folder", children: {} };
      curr.children[seg] = folder;
      curr = folder;
    } else if (next.type === "folder") {
      curr = next;
    } else {
      return null;
    }
  }
  return curr;
}

export function writeFileToVFS(
  pathArr: string[],
  fileName: string,
  content: string,
  { fromGuest = false } = {},
): boolean {
  const dir = resolveVfsPath(pathArr);
  if (!dir || dir.type !== "folder") return false;
  dir.children[fileName] = { type: "file", content };
  saveVFS();
  if (!fromGuest) emitMutation({ op: "write", pathArr, name: fileName, content });
  return true;
}

export function createDirInVFS(
  pathArr: string[],
  folderName: string,
  { fromGuest = false } = {},
): boolean {
  const dir = resolveVfsPath(pathArr);
  if (!dir || dir.type !== "folder" || dir.children[folderName]) return false;
  dir.children[folderName] = { type: "folder", children: {} };
  saveVFS();
  if (!fromGuest) emitMutation({ op: "mkdir", pathArr, name: folderName });
  return true;
}

export function deleteItemInVFS(
  pathArr: string[],
  itemName: string,
  { fromGuest = false } = {},
): boolean {
  const dir = resolveVfsPath(pathArr);
  if (!dir || dir.type !== "folder" || !dir.children[itemName]) return false;
  delete dir.children[itemName];
  saveVFS();
  if (!fromGuest) emitMutation({ op: "delete", pathArr, name: itemName });
  return true;
}

export function resetVfsToDefaults(): void {
  vfsRoot = cloneDefault();
  saveVFS();
}
