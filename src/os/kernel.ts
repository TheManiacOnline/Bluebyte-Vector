// SPDX-License-Identifier: GPL-2.0-only
import {
  autoMemoryMiB,
  checkSupport,
  ConsoleRouter,
  createAudioIn,
  createAudioOut,
  createCamera,
  createKernel,
  dataDiskInfo,
  decodeSnapshot,
  encodeSnapshot,
  MemoryFs,
  migrateDataDisk,
  opfsAvailable,
  opfsBlocker,
  openDistroDisk,
  resetDataDisk,
  serialPortLabel,
  snapshotDiskMismatch,
  usbDeviceLabel,
  VirtualLeController,
  webBluetooth,
  webBluetoothBlocker,
  WebBluetoothCentral,
  webCpuBlocker,
  webSerial,
  webSerialBackend,
  webSerialBlocker,
  webUsb,
  webUsbBackend,
  webUsbBlocker,
  type AudioIn,
  type AudioInState,
  type AudioOut,
  type AudioOutState,
  type BootProgress,
  type Camera,
  type CameraState,
  type DataDiskInfo,
  type DistroInfo,
  type KernelHandle,
  type KernelSnapshot,
  type TailscaleStatus,
} from "unkernel/web";
import { atom, lsBool, lsGet, lsNum, lsSet } from "./store";
import {
  createDirInVFS,
  deleteItemInVFS,
  ensureDirPathInVFS,
  initVFS,
  onHostVfsMutate,
  vfsToFsTree,
  writeFileToVFS,
} from "./vfs";
import {
  appendConsoleText,
  bindKernelToTerminals,
  createTerminalTab,
  ensureStartupShellTab,
  resetAllTerminals,
} from "./wterms";
import { startStatsPolling, stopStatsPolling } from "./stats";
import { setPreviewKernel } from "./preview";
import { startWaylandCompositor, stopWaylandCompositor } from "./wayland";
import { openOrFocusWindow } from "./wm";

export type DistroId = "debian" | "alpine";
export type BootPhase =
  | "idle"
  | "checking"
  | "downloading"
  | "compiling"
  | "booting"
  | "provisioning"
  | "ready"
  | "stopped"
  | "error";

export interface ToastMessage {
  id: number;
  title: string;
  detail?: string;
  tone?: "neutral" | "success" | "warn" | "error";
}

export interface ConfirmPrompt {
  title: string;
  body: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

export interface SnapshotSummary {
  savedAt: number;
  distro: DistroId;
  sizeBytes: number;
  memoryMiB: number;
}

export const distroIdAtom = atom<DistroId>(
  (lsGet("bb.distro") as DistroId) === "debian" ? "debian" : "alpine",
);
export const memoryMiBAtom = atom<number>(
  lsNum("bb.memMiB", typeof window !== "undefined" ? autoMemoryMiB().mib : 1024),
);
export const cpusConfigAtom = atom<number>(
  lsNum("bb.cpus", typeof navigator !== "undefined" ? Math.min(4, navigator.hardwareConcurrency || 2) : 2),
);
export const jitEnabledAtom = atom<boolean>(lsBool("bb.jit", true));
export const storageBackendAtom = atom<"opfs" | "idb">(
  lsGet("bb.disk.backend") === "opfs" ? "opfs" : "idb",
);
export const diskSizeMiBAtom = atom<number>(lsNum("bb.disk.sizeMiB", 2048));
export const wispUrlAtom = atom<string>(
  lsGet("bb.net.wisp") ?? (import.meta.env.VITE_WISP_URL as string | undefined) ?? "",
);
export const tailscaleEnabledAtom = atom<boolean>(lsBool("bb.ts.enabled", false));
export const tailscaleAuthKeyAtom = atom<string>(lsGet("bb.ts.authKey") || "");
export const tailscaleHostnameAtom = atom<string>(lsGet("bb.ts.hostname") || "bluebyte-vector");
export const tailscaleExitNodeAtom = atom<string>(lsGet("bb.ts.exitNode") || "");

export const glEnabledAtom = atom<boolean>(lsBool("bb.gpu.gl", true));
export const vkEnabledAtom = atom<boolean>(lsBool("bb.gpu.vk", true));
export const vaEnabledAtom = atom<boolean>(lsBool("bb.gpu.va", true));
export const audioEnabledAtom = atom<boolean>(lsBool("bb.audio.out", true));

export const bootPhaseAtom = atom<BootPhase>("idle");
export const bootLabelAtom = atom<string>("Standing by");
export const bootPercentAtom = atom<number>(0);
export const bootErrorAtom = atom<string | null>(null);
export const bootScreenDismissedAtom = atom<boolean>(false);
export const kernelLogsAtom = atom<string[]>([]);
export const kernelErrorsAtom = atom<string[]>([]);
export const distroInfoAtom = atom<DistroInfo | null>(null);
export const wispConnectedUrlAtom = atom<string | null>(null);

export const tailscaleStateAtom = atom<{
  status: TailscaleStatus | null;
  authUrl: string | null;
  ip: string | null;
}>({ status: null, authUrl: null, ip: null });

export const displayActiveAtom = atom<boolean>(false);
export const displaySizeAtom = atom<{ width: number; height: number }>({
  width: 800,
  height: 540,
});
export const soundOutStateAtom = atom<{ state: AudioOutState; playing: boolean; muted: boolean }>({
  state: "idle",
  playing: false,
  muted: false,
});
export const soundInStateAtom = atom<AudioInState>("idle");
export const cameraStateAtom = atom<CameraState>("idle");

export const dataDiskStatsAtom = atom<{ idb: DataDiskInfo | null; opfs: DataDiskInfo | null }>({
  idb: null,
  opfs: null,
});
export const snapshotSummaryAtom = atom<SnapshotSummary | null>(null);
export const snapshotResumeOfferAtom = atom<SnapshotSummary | null>(null);

export const serialDevicesAtom = atom<Array<{ port: number; label: string }>>([]);
export const bleDevicesAtom = atom<Array<{ id: string; name: string; connected: boolean }>>([]);
export const usbDevicesAtom = atom<Array<{ port: number; label: string }>>([]);

export const toastsAtom = atom<ToastMessage[]>([]);
export const confirmPromptAtom = atom<ConfirmPrompt | null>(null);

const DISTRO_RELEASE_TAG = "v0.3.0-261202-b033dc7";

function getDistroUrl(distro: DistroId): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const file = distro === "alpine" ? "alpine.erofs" : "debian.erofs";
  return `${origin}/api/distro/${file}?v=${DISTRO_RELEASE_TAG}`;
}

let vmInstance: KernelHandle | null = null;
let bootSeq = 0;
let initialBootStarted = false;
let activeAbort: AbortController | null = null;
let sharedAudioOut: AudioOut | null = null;
let sharedAudioIn: AudioIn | null = null;
let sharedCamera: Camera | null = null;
let hostVfsFs: MemoryFs | null = null;
let unsubHostVfsMutate: (() => void) | null = null;
let unsubGuestFsChange: (() => void) | null = null;
let nextToastId = 1;
let bleCentral: WebBluetoothCentral | null = null;

export function getVm(): KernelHandle | null {
  return vmInstance;
}

export function notifyToast(
  title: string,
  detail?: string,
  tone: ToastMessage["tone"] = "neutral",
): void {
  const id = nextToastId++;
  toastsAtom.update((list) => [...list.slice(-3), { id, title, detail, tone }]);
  window.setTimeout(() => {
    toastsAtom.update((list) => list.filter((t) => t.id !== id));
  }, 4600);
}

export function dismissToast(id: number): void {
  toastsAtom.update((list) => list.filter((t) => t.id !== id));
}

export function pushKernelLog(line: string): void {
  if (!line) return;
  kernelLogsAtom.update((prev) => {
    const next = prev.length >= 600 ? prev.slice(prev.length - 599) : prev.slice();
    next.push(line);
    return next;
  });
}

export function pushKernelError(line: string): void {
  if (!line) return;
  kernelErrorsAtom.update((prev) => {
    const next = prev.length >= 200 ? prev.slice(prev.length - 199) : prev.slice();
    next.push(line);
    return next;
  });
}

export function setDistroId(id: DistroId): void {
  distroIdAtom.set(id);
  lsSet("bb.distro", id);
}

export function setMemoryMiB(mib: number): void {
  const clamped = Math.max(256, Math.min(4096, Math.round(mib)));
  memoryMiBAtom.set(clamped);
  lsSet("bb.memMiB", String(clamped));
}

export function setCpusConfig(n: number): void {
  const clamped = Math.max(1, Math.min(4, Math.round(n)));
  cpusConfigAtom.set(clamped);
  lsSet("bb.cpus", String(clamped));
}

export function setJitEnabled(enabled: boolean): void {
  jitEnabledAtom.set(enabled);
  lsSet("bb.jit", String(enabled));
}

export function setStorageBackend(backend: "opfs" | "idb"): void {
  storageBackendAtom.set(backend);
  lsSet("bb.disk.backend", backend);
}

export function setDiskSizeMiB(mib: number): void {
  const clamped = Math.max(256, Math.min(8192, Math.round(mib)));
  diskSizeMiBAtom.set(clamped);
  lsSet("bb.disk.sizeMiB", String(clamped));
}

export function setWispUrl(url: string): void {
  wispUrlAtom.set(url);
  lsSet("bb.net.wisp", url);
}

export function setTailscaleConfig(opts: {
  enabled?: boolean;
  authKey?: string;
  hostname?: string;
  exitNode?: string;
}): void {
  if (typeof opts.enabled === "boolean") {
    tailscaleEnabledAtom.set(opts.enabled);
    lsSet("bb.ts.enabled", String(opts.enabled));
  }
  if (typeof opts.authKey === "string") {
    tailscaleAuthKeyAtom.set(opts.authKey);
    lsSet("bb.ts.authKey", opts.authKey);
  }
  if (typeof opts.hostname === "string") {
    tailscaleHostnameAtom.set(opts.hostname);
    lsSet("bb.ts.hostname", opts.hostname);
  }
  if (typeof opts.exitNode === "string") {
    tailscaleExitNodeAtom.set(opts.exitNode);
    lsSet("bb.ts.exitNode", opts.exitNode);
    try {
      vmInstance?.tailscale?.setExitNode(opts.exitNode || null);
    } catch {
      // ignore if not connected yet
    }
  }
}

export function setGpuOptions(opts: { gl?: boolean; vk?: boolean; va?: boolean }): void {
  if (typeof opts.gl === "boolean") {
    glEnabledAtom.set(opts.gl);
    lsSet("bb.gpu.gl", String(opts.gl));
  }
  if (typeof opts.vk === "boolean") {
    vkEnabledAtom.set(opts.vk);
    lsSet("bb.gpu.vk", String(opts.vk));
  }
  if (typeof opts.va === "boolean") {
    vaEnabledAtom.set(opts.va);
    lsSet("bb.gpu.va", String(opts.va));
  }
}

export function setAudioMuted(muted: boolean): void {
  if (sharedAudioOut) {
    sharedAudioOut.muted = muted;
  }
  soundOutStateAtom.update((s) => ({ ...s, muted }));
}

export function resumeAudioOutput(): void {
  sharedAudioOut?.resume();
}

export function updateTargetDisplaySize(w: number, h: number): void {
  const width = Math.max(320, Math.min(1920, Math.round(w)));
  const height = Math.max(240, Math.min(1200, Math.round(h)));
  displaySizeAtom.set({ width, height });
  try {
    vmInstance?.updateDisplaySize({ width, height });
  } catch {
    // ignore
  }
}

/* ── IndexedDB Snapshot Storage ───────────────────────────────────── */

const SNAP_DB = "bluebyte_snapshots";
const SNAP_STORE = "snaps";

function openSnapDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SNAP_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SNAP_STORE)) {
        req.result.createObjectStore(SNAP_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSnapshotBytes(bytes: Uint8Array, summary: SnapshotSummary): Promise<void> {
  const db = await openSnapDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAP_STORE, "readwrite");
      tx.objectStore(SNAP_STORE).put({ bytes, summary }, "latest");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    snapshotSummaryAtom.set(summary);
  } finally {
    db.close();
  }
}

async function loadSavedSnapshot(): Promise<{ bytes: Uint8Array; summary: SnapshotSummary } | null> {
  try {
    const db = await openSnapDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(SNAP_STORE, "readonly");
        const req = tx.objectStore(SNAP_STORE).get("latest");
        req.onsuccess = () => resolve((req.result as { bytes: Uint8Array; summary: SnapshotSummary }) || null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearSavedSnapshot(): Promise<void> {
  try {
    const db = await openSnapDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(SNAP_STORE, "readwrite");
        tx.objectStore(SNAP_STORE).delete("latest");
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } finally {
    snapshotSummaryAtom.set(null);
    snapshotResumeOfferAtom.set(null);
  }
}

export async function refreshStorageInfo(): Promise<void> {
  try {
    const [idb, opfs] = await Promise.all([
      dataDiskInfo({ backend: "idb" }).catch(() => null),
      opfsBlocker() === null
        ? dataDiskInfo({ backend: "opfs", bytes: true }).catch(() => null)
        : Promise.resolve(null),
    ]);
    dataDiskStatsAtom.set({ idb, opfs });
  } catch {
    // ignore
  }
  const snap = await loadSavedSnapshot();
  if (snap?.summary) {
    snapshotSummaryAtom.set(snap.summary);
  }
}

/* ── Wisp Server Auto-Probing ─────────────────────────────────────── */

async function probeWispEndpoint(url: string, timeoutMs = 2500): Promise<boolean> {
  if (!url) return false;
  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    try {
      ws = new WebSocket(url);
      ws.onopen = () => finish(true);
      ws.onerror = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

async function checkLocalWispHealth(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    const res = await fetch(`${window.location.origin}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { wisp?: boolean };
    return data?.wisp === true;
  } catch {
    return false;
  }
}

async function resolveWispServers(): Promise<string[]> {
  const configured = wispUrlAtom.get().trim();
  const localWisp =
    typeof window !== "undefined"
      ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/wisp/`
      : "";

  const candidates: string[] = [];
  if (configured) candidates.push(configured);
  if (localWisp && !candidates.includes(localWisp)) candidates.push(localWisp);

  const [healthHasWisp, probeResults] = await Promise.all([
    checkLocalWispHealth(),
    Promise.all(candidates.map(async (url) => ({ url, ok: await probeWispEndpoint(url, 2500) }))),
  ]);

  const activeUrls = probeResults.filter((r) => r.ok).map((r) => r.url);
  if (healthHasWisp && localWisp && !activeUrls.includes(localWisp)) {
    activeUrls.push(localWisp);
  }

  if (activeUrls.length > 0) {
    wispConnectedUrlAtom.set(activeUrls[0]);
    pushKernelLog(`[net] Wisp relay connected: ${activeUrls.join(", ")}`);
    return activeUrls;
  }

  wispConnectedUrlAtom.set(null);
  pushKernelLog("[net] Running with same-origin HTTP fetchRoutes (/api/apt/*); no Wisp WebSocket relay");
  return [];
}

/* ── Guest Readiness Hooks (APT / APK / areofyl/fetch / sshd) ─────── */

async function ensureAlpineApkReady(vm: KernelHandle): Promise<void> {
  if (distroIdAtom.get() !== "alpine") return;
  const checkCmd = `
if [ -f /etc/apk/repositories ] && grep -q "https://dl-cdn.alpinelinux.org" /etc/apk/repositories 2>/dev/null; then
  sed -i 's|https://dl-cdn.alpinelinux.org|http://dl-cdn.alpinelinux.org|g' /etc/apk/repositories 2>/dev/null || true
fi
if [ ! -s /etc/resolv.conf ]; then
  printf 'nameserver 1.1.1.1\\nnameserver 8.8.8.8\\n' > /etc/resolv.conf 2>/dev/null || true
fi
`;
  await vm.exec("/bin/sh", ["-c", checkCmd], { user: "root", timeout: 5000 }).catch(() => {});
}

async function ensureDebianAptReady(vm: KernelHandle): Promise<void> {
  if (distroIdAtom.get() !== "debian") return;
  // Carefully inspect debian.sources WITHOUT touching mtime if already valid (preserves srcpkgcache.bin)
  const checkCmd = `
if [ ! -s /etc/apt/sources.list.d/debian.sources ] || grep -q "https://" /etc/apt/sources.list.d/debian.sources 2>/dev/null || grep -q "deb.debian.org/debian-security" /etc/apt/sources.list.d/debian.sources 2>/dev/null; then
  cat <<'EOF' > /etc/apt/sources.list.d/debian.sources
Types: deb
URIs: http://deb.debian.org/debian
Suites: trixie trixie-updates
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp

Types: deb
URIs: http://security.debian.org/debian-security
Suites: trixie-security
Components: main
Signed-By: /usr/share/keyrings/debian-archive-keyring.pgp
EOF
  rm -f /var/cache/apt/pkgcache.bin /var/cache/apt/srcpkgcache.bin 2>/dev/null || true
fi
if [ ! -s /etc/resolv.conf ]; then
  printf 'nameserver 1.1.1.1\\nnameserver 8.8.8.8\\n' > /etc/resolv.conf 2>/dev/null || true
fi
`;
  await vm.exec("/bin/sh", ["-c", checkCmd], { user: "root", timeout: 6000 }).catch(() => {});
}

async function installFetchWrapper(vm: KernelHandle): Promise<void> {
  try {
    const res = await fetch("/fetch/fetch.c");
    if (!res.ok) return;
    const sourceText = await res.text();
    const bytes = new TextEncoder().encode(sourceText);

    await vm.exec(
      "/bin/sh",
      ["-c", "mkdir -p /opt/areofyl-fetch /usr/local/bin"],
      { user: "root", timeout: 5000 },
    );

    await vm.exec("/bin/sh", ["-c", "cat > /opt/areofyl-fetch/fetch.c"], {
      user: "root",
      input: bytes,
      timeout: 5000,
    });

    const isAlpine = distroIdAtom.get() === "alpine";
    const wrapper = `#!/bin/sh
BIN="/usr/local/bin/fetch-bin"
SRC="/opt/areofyl-fetch/fetch.c"
LOCK="/tmp/.bb-pkg.lock"
SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi
if [ ! -x "$BIN" ] || [ "$SRC" -nt "$BIN" ]; then
  TRIES=0
  while ! mkdir "$LOCK" 2>/dev/null; do
    if [ "$TRIES" -eq 0 ]; then
      echo "Waiting for package setup to finish..."
    fi
    sleep 0.25
    TRIES=$((TRIES + 1))
    if [ "$TRIES" -ge 360 ]; then
      echo "[fetch] Timed out waiting for package lock."
      exit 0
    fi
    if [ -x "$BIN" ] && [ ! "$SRC" -nt "$BIN" ]; then
      exec "$BIN" "$@"
    fi
  done
  trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT INT TERM
  if [ ! -x "$BIN" ] || [ "$SRC" -nt "$BIN" ]; then
    if ! command -v gcc >/dev/null 2>&1 || [ ! -f /usr/include/stdio.h ]; then
      echo "Installing gcc and C headers to build areofyl/fetch..."
      ${
        isAlpine
          ? `if ! $SUDO apk add --no-cache gcc musl-dev; then
        echo "[fetch] Failed to install gcc/musl-dev (offline or APK mirror unreachable). Run 'fetch' once online."
        exit 0
      fi`
          : `if ! apt-cache show gcc >/dev/null 2>&1 || ! apt-cache show libc6-dev >/dev/null 2>&1; then
        $SUDO apt-get update -qq -o Acquire::Retries=1 -o Acquire::http::Timeout=8 || true
      fi
      if ! $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends -o Acquire::Retries=1 -o Acquire::http::Timeout=8 gcc libc6-dev; then
        echo "[fetch] Failed to install gcc/libc6-dev (offline or APT mirror unreachable). Run 'fetch' once online."
        exit 0
      fi`
      }
    fi
    ARCH="$(uname -m 2>/dev/null || echo aarch64)"
    OS="$(uname -s 2>/dev/null || echo Linux)"
    echo "Building areofyl/fetch v2.3.0 (BlueByte V / $ARCH)..."
    if $SUDO gcc -O2 -w \\
      -DFETCH_VERSION='"2.3.0"' \\
      -DFETCH_CODENAME='"Vector"' \\
      -DFETCH_ARCH="\\"$ARCH\\"" \\
      -DFETCH_OS="\\"$OS\\"" \\
      "$SRC" -lm -o "$BIN"; then
      $SUDO chmod 755 "$BIN"
    else
      echo "[fetch] Build failed — run 'fetch' manually to retry."
      exit 0
    fi
  fi
  rmdir "$LOCK" 2>/dev/null || true
  trap - EXIT INT TERM
fi
exec "$BIN" "$@"
`;
    await vm.exec(
      "/bin/sh",
      ["-c", "cat > /usr/local/bin/fetch && chmod 755 /usr/local/bin/fetch"],
      { user: "root", input: new TextEncoder().encode(wrapper), timeout: 5000 },
    );
  } catch {
    // non-fatal
  }
}

async function installPythonShim(vm: KernelHandle): Promise<void> {
  const isAlpine = distroIdAtom.get() === "alpine";
  const shim = `#!/bin/sh
# bb-auto-shim
REAL="/usr/bin/python3"
LOCK="/tmp/.bb-pkg.lock"
SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi
if [ -x "$REAL" ]; then
  $SUDO rm -f /usr/local/bin/python3 2>/dev/null || true
  exec "$REAL" "$@"
fi
TRIES=0
while ! mkdir "$LOCK" 2>/dev/null; do
  if [ "$TRIES" -eq 0 ]; then
    echo "Waiting for background Python 3 setup..."
  fi
  sleep 0.25
  TRIES=$((TRIES + 1))
  if [ "$TRIES" -ge 480 ]; then
    echo "python3: timed out waiting for package lock" >&2
    exit 127
  fi
  if [ -x "$REAL" ]; then
    $SUDO rm -f /usr/local/bin/python3 2>/dev/null || true
    exec "$REAL" "$@"
  fi
done
trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT INT TERM
if [ ! -x "$REAL" ]; then
  echo "Installing python3..."
  ${
    isAlpine
      ? `if ! $SUDO apk add --no-cache python3; then
    echo "python3: failed to install (offline or APK mirror unreachable)." >&2
    exit 127
  fi`
      : `if ! apt-cache show python3 >/dev/null 2>&1; then
    $SUDO apt-get update -qq -o Acquire::Retries=1 -o Acquire::http::Timeout=10 || true
  fi
  if ! $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends -o Acquire::Retries=1 -o Acquire::http::Timeout=10 python3; then
    echo "python3: failed to install (offline or APT mirror unreachable)." >&2
    exit 127
  fi`
  }
fi
if [ -x "$REAL" ]; then
  $SUDO rm -f /usr/local/bin/python3 2>/dev/null || true
  rmdir "$LOCK" 2>/dev/null || true
  trap - EXIT INT TERM
  exec "$REAL" "$@"
fi
echo "python3: not found" >&2
exit 127
`;
  const setupCmd = `
if [ -x /usr/bin/python3 ]; then
  if [ -f /usr/local/bin/python3 ] && grep -q "bb-auto-shim" /usr/local/bin/python3 2>/dev/null; then
    rm -f /usr/local/bin/python3
  fi
else
  mkdir -p /usr/local/bin
  cat > /usr/local/bin/python3 && chmod 755 /usr/local/bin/python3
fi
`;
  await vm
    .exec("/bin/sh", ["-c", setupCmd], {
      user: "root",
      input: new TextEncoder().encode(shim),
      timeout: 5000,
    })
    .catch(() => {});
}

async function ensureBaseToolchain(vm: KernelHandle): Promise<void> {
  const isAlpine = distroIdAtom.get() === "alpine";
  const script = `
if command -v gcc >/dev/null 2>&1 && [ -f /usr/include/stdio.h ] && [ -x /usr/bin/python3 ] && [ -x /usr/local/bin/fetch-bin ] && [ ! /opt/areofyl-fetch/fetch.c -nt /usr/local/bin/fetch-bin ]; then
  exit 0
fi

LOCK="/tmp/.bb-pkg.lock"
NEED_PKGS=""
command -v gcc >/dev/null 2>&1 || NEED_PKGS="$NEED_PKGS gcc"
if [ ! -f /usr/include/stdio.h ]; then
  NEED_PKGS="$NEED_PKGS ${isAlpine ? "musl-dev" : "libc6-dev"}"
fi
[ -x /usr/bin/python3 ] || NEED_PKGS="$NEED_PKGS python3"

if [ -n "$NEED_PKGS" ]; then
  if mkdir "$LOCK" 2>/dev/null; then
    trap 'rmdir "$LOCK" 2>/dev/null || true' EXIT INT TERM
    ${
      isAlpine
        ? `apk add --no-cache $NEED_PKGS >/dev/null 2>&1 || true`
        : `if ! apt-cache show gcc >/dev/null 2>&1 || ! apt-cache show python3 >/dev/null 2>&1; then
      apt-get update -qq -o Acquire::Retries=1 -o Acquire::http::Timeout=8 >/dev/null 2>&1 || true
    fi
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends -o Acquire::Retries=1 -o Acquire::http::Timeout=8 $NEED_PKGS >/dev/null 2>&1 || true`
    }
    if [ -x /usr/bin/python3 ] && [ -f /usr/local/bin/python3 ] && grep -q "bb-auto-shim" /usr/local/bin/python3 2>/dev/null; then
      rm -f /usr/local/bin/python3
    fi
    rmdir "$LOCK" 2>/dev/null || true
    trap - EXIT INT TERM
  fi
fi

if command -v gcc >/dev/null 2>&1 && [ -f /usr/include/stdio.h ]; then
  if [ ! -x /usr/local/bin/fetch-bin ] || [ /opt/areofyl-fetch/fetch.c -nt /usr/local/bin/fetch-bin ]; then
    ARCH="$(uname -m 2>/dev/null || echo aarch64)"
    OS="$(uname -s 2>/dev/null || echo Linux)"
    gcc -O2 -w -DFETCH_VERSION='"2.3.0"' -DFETCH_CODENAME='"Vector"' -DFETCH_ARCH="\\"$ARCH\\"" -DFETCH_OS="\\"$OS\\"" /opt/areofyl-fetch/fetch.c -lm -o /usr/local/bin/fetch-bin && chmod 755 /usr/local/bin/fetch-bin
  fi
fi
`;
  await vm.exec("/bin/sh", ["-c", script], { user: "root", timeout: 60000 }).catch(() => {});
}

async function ensureSshdAndHostCmds(vm: KernelHandle): Promise<void> {
  const script = `
mkdir -p /usr/local/bin /run/sshd
if [ -f /etc/shadow ]; then
  chown root:shadow /etc/shadow 2>/dev/null || true
  chmod 640 /etc/shadow 2>/dev/null || true
fi
cat <<'EOF' > /usr/local/bin/bb-sshd
#!/bin/sh
set -e
SUDO=""
if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then
  SUDO="sudo"
fi
case "\${1:-status}" in
  start)
    if ! command -v sshd >/dev/null 2>&1; then
      if command -v apt-get >/dev/null 2>&1; then
        $SUDO apt-get update -qq && $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends openssh-server
      elif command -v apk >/dev/null 2>&1; then
        $SUDO apk add --no-cache openssh
      fi
    fi
    $SUDO ssh-keygen -A >/dev/null 2>&1 || true
    $SUDO sed -i 's/^#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config 2>/dev/null || true
    $SUDO /usr/sbin/sshd
    echo "OpenSSH server started on port 22."
    ;;
  status|*)
    if pgrep -x sshd >/dev/null 2>&1; then
      echo "sshd is running (PID: $(pgrep -x sshd | tr '\\n' ' '))"
    else
      echo "sshd is stopped. Run: bb-sshd start"
    fi
    ;;
esac
EOF
chmod 755 /usr/local/bin/bb-sshd
`;
  await vm.exec("/bin/sh", ["-c", script], { user: "root", timeout: 6000 }).catch(() => {});
}

/* ── Boot / Stop / Restore Lifecycle ─────────────────────────────── */

function ensureMediaDevices(): { audioOut: AudioOut; audioIn: AudioIn; camera: Camera } {
  if (!sharedAudioOut) {
    sharedAudioOut = createAudioOut({
      holdSeconds: 8,
      onChange: (state) => soundOutStateAtom.update((s) => ({ ...s, state })),
      onPlaying: (playing) => soundOutStateAtom.update((s) => ({ ...s, playing })),
    });
  }
  if (!sharedAudioIn) {
    sharedAudioIn = createAudioIn({
      onChange: (state) => soundInStateAtom.set(state),
    });
  }
  if (!sharedCamera) {
    sharedCamera = createCamera({
      onChange: (state) => cameraStateAtom.set(state),
    });
  }
  return { audioOut: sharedAudioOut, audioIn: sharedAudioIn, camera: sharedCamera };
}

function setupHostVfsBridge(vm: KernelHandle): void {
  unsubHostVfsMutate?.();
  unsubGuestFsChange?.();
  initVFS();

  const fs = hostVfsFs;
  if (fs) {
    unsubGuestFsChange = fs.onChange((ev) => {
      const clean = ev.path.replace(/^\/+/, "");
      if (!clean) return;
      const parts = clean.split("/");
      const name = parts.pop();
      if (!name) return;

      if (ev.type === "remove") {
        deleteItemInVFS(parts, name, { fromGuest: true });
      } else if (ev.type === "mkdir") {
        ensureDirPathInVFS(parts);
        createDirInVFS(parts, name, { fromGuest: true });
      } else if (
        ev.type === "write" ||
        ev.type === "create" ||
        ev.type === "rename" ||
        ev.type === "truncate"
      ) {
        try {
          ensureDirPathInVFS(parts);
          const text = fs.readText(ev.path);
          writeFileToVFS(parts, name, text, { fromGuest: true });
        } catch {
          // binary or removed
        }
      }
    });
  }

  unsubHostVfsMutate = onHostVfsMutate(({ op, pathArr, name, content }) => {
    if (!fs) return;
    const guestPath = "/" + [...pathArr, name].filter(Boolean).join("/");
    try {
      if (op === "write") {
        fs.writeFile(guestPath, content ?? "");
      } else if (op === "mkdir") {
        fs.mkdirp(guestPath);
      } else if (op === "delete") {
        fs.rm(guestPath, { recursive: true, force: true });
      }
    } catch {
      // ignore
    }
  });
}

export async function bootKernel(opts?: { restore?: KernelSnapshot }): Promise<void> {
  const mySeq = ++bootSeq;
  activeAbort?.abort();
  const ac = new AbortController();
  activeAbort = ac;

  stopStatsPolling();
  stopWaylandCompositor();
  setPreviewKernel(null);
  bindKernelToTerminals(null);
  if (vmInstance) {
    try {
      await vmInstance.stop();
    } catch {
      // ignore
    }
    vmInstance = null;
  }

  bootErrorAtom.set(null);
  bootScreenDismissedAtom.set(false);
  bootPhaseAtom.set("checking");
  bootLabelAtom.set("Checking WebAssembly & JSPI support…");
  bootPercentAtom.set(4);
  tailscaleStateAtom.set({ status: null, authUrl: null, ip: null });
  snapshotResumeOfferAtom.set(null);

  const support = await checkSupport();
  if (mySeq !== bootSeq) return;
  if (!support.ok) {
    bootPhaseAtom.set("error");
    const msg = support.problems.join("; ") || "Browser lacks WebAssembly JSPI support.";
    bootErrorAtom.set(msg);
    bootLabelAtom.set("Unsupported browser runtime");
    pushKernelError(msg);
    return;
  }

  const origin = window.location.origin;
  const distro = distroIdAtom.get();
  const distroUrl = getDistroUrl(distro);

  const wispServers = await resolveWispServers();
  if (mySeq !== bootSeq) return;

  const cpuBlocker = webCpuBlocker({ worker: true });
  const wantCpus = cpuBlocker ? 1 : cpusConfigAtom.get();
  const canOpfs = (await opfsAvailable().catch(() => false)) && opfsBlocker() === null;
  const diskBackend = storageBackendAtom.get() === "opfs" && canOpfs ? "opfs" : "idb";

  const { audioOut, audioIn, camera } = ensureMediaDevices();
  initVFS();
  hostVfsFs = new MemoryFs(vfsToFsTree());

  const router = new ConsoleRouter({
    onKernelLine: (line) => {
      pushKernelLog(line);
      appendConsoleText(`${line}\r\n`);
    },
    onUserOutput: (text) => {
      appendConsoleText(text);
    },
  });

  const tsEnabled = tailscaleEnabledAtom.get();
  const savedTsStateStr = lsGet("bb.ts.state");
  let savedTsState: unknown = undefined;
  if (savedTsStateStr) {
    try {
      savedTsState = JSON.parse(savedTsStateStr);
    } catch {
      savedTsState = undefined;
    }
  }

  const netSpec = {
    kind: "net" as const,
    backend: {
      kind: "wisp" as const,
      servers: wispServers,
      routes: {
        "deb.debian.org": `${origin}/api/apt/deb.debian.org`,
        "security.debian.org": `${origin}/api/apt/security.debian.org`,
        "dl-cdn.alpinelinux.org": `${origin}/api/apt/dl-cdn.alpinelinux.org`,
      },
    },
    ...(tsEnabled
      ? {
          tailscale: {
            hostname: tailscaleHostnameAtom.get() || "bluebyte-vector",
            authKey: tailscaleAuthKeyAtom.get() || undefined,
            exitNode: tailscaleExitNodeAtom.get() || undefined,
            state: savedTsState as never,
          },
        }
      : {}),
  };

  const onProgress = (p: BootProgress) => {
    if (mySeq !== bootSeq) return;
    if (p.stage === "download") {
      bootPhaseAtom.set("downloading");
      const pct = p.total > 0 ? Math.min(72, Math.round((p.loaded / p.total) * 65) + 5) : 30;
      bootPercentAtom.set(pct);
      const mb = (p.loaded / 1048576).toFixed(1);
      bootLabelAtom.set(
        p.total > 0
          ? `Downloading ${p.what} (${mb} / ${(p.total / 1048576).toFixed(1)} MiB)…`
          : `Downloading ${p.what} (${mb} MiB)…`,
      );
    } else if (p.stage === "compile") {
      bootPhaseAtom.set("compiling");
      bootPercentAtom.set(76);
      bootLabelAtom.set("Compiling Linux 7.x WebAssembly kernel…");
    } else if (p.stage === "compiled") {
      bootPercentAtom.set(84);
      bootLabelAtom.set(`Compiled in ${Math.round(p.ms)} ms`);
    } else if (p.stage === "memory") {
      bootPhaseAtom.set("booting");
      bootPercentAtom.set(88);
      bootLabelAtom.set("Allocating guest memory…");
    } else if (p.stage === "start") {
      bootPhaseAtom.set("booting");
      bootPercentAtom.set(94);
      bootLabelAtom.set(`Booting ${distro === "alpine" ? "Alpine 3.24" : "Debian 13"}…`);
    }
  };

  try {
    const vm = await createKernel({
      worker: true,
      restore: opts?.restore,
      distro: distroUrl,
      memoryMiB: memoryMiBAtom.get(),
      cpus: wantCpus,
      jit: jitEnabledAtom.get(),
      disks: [
        {
          kind: "data",
          template: "bundled",
          backend: diskBackend,
          size: diskSizeMiBAtom.get() * 1024 * 1024,
        },
      ],
      net: netSpec,
      onTailscale: (ev) => {
        if (ev.type === "state") {
          try {
            lsSet("bb.ts.state", JSON.stringify(ev.state));
          } catch {
            // ignore
          }
        } else if (ev.type === "authurl") {
          tailscaleStateAtom.update((s) => ({ ...s, authUrl: ev.url }));
          notifyToast("Tailscale Auth Required", "Open Settings → Network to sign in.");
        } else if (ev.type === "status") {
          const ip = (ev.status as { selfIP?: string; ip?: string })?.selfIP ||
            (ev.status as { ip?: string })?.ip ||
            null;
          tailscaleStateAtom.update((s) => ({ ...s, status: ev.status, ip }));
        }
      },
      display: displaySizeAtom.get(),
      gpu: true,
      gl: glEnabledAtom.get() && typeof WebGL2RenderingContext !== "undefined",
      vk: vkEnabledAtom.get() && typeof navigator !== "undefined" && "gpu" in navigator,
      va: vaEnabledAtom.get() && typeof VideoDecoder !== "undefined",
      shm: true,
      vsock: true,
      sound: audioEnabledAtom.get() ? audioOut : false,
      soundIn: audioIn,
      camera,
      serial: true,
      bluetooth: true,
      usb: true,
      mounts: {
        "/mnt/bluebyte": hostVfsFs,
      },
      commands: {
        "bb-open": (ctx) => {
          const target = ctx.args[0] || "";
          if (target === "display" || target === "gpu") {
            openOrFocusWindow({ kind: "display", title: "Display", singleton: true });
          } else if (target === "browser" || /^\d+$/.test(target)) {
            const port = /^\d+$/.test(target) ? Number(target) : 8080;
            openOrFocusWindow({
              kind: "browser",
              title: "Guest Browser",
              singleton: true,
              props: { port },
            });
          } else if (target === "files") {
            openOrFocusWindow({ kind: "files", title: "Files", singleton: true });
          } else {
            openOrFocusWindow({ kind: "system-info", title: "System Monitor", singleton: true });
          }
          return 0;
        },
        "bb-sync": () => {
          void refreshStorageInfo();
          return 0;
        },
      },
      onDisplay: (mode) => {
        displayActiveAtom.set(Boolean(mode));
        if (mode) {
          displaySizeAtom.set({ width: mode.width, height: mode.height });
        }
      },
      onOutput: (bytes) => {
        router.write(bytes);
      },
      onDiskError: (index, error) => {
        const msg = `[disk ${index}] ${error instanceof Error ? error.message : String(error)}`;
        pushKernelLog(msg);
        pushKernelError(msg);
      },
      log: (msg) => {
        pushKernelLog(msg);
        if (
          msg.includes("[host] block:") ||
          msg.includes("short range read") ||
          msg.includes("changed since it was opened") ||
          msg.includes("kernel panic") ||
          msg.includes("wasm trap")
        ) {
          pushKernelError(msg);
        }
      },
      onProgress,
      signal: ac.signal,
    });

    if (mySeq !== bootSeq) {
      await vm.stop().catch(() => {});
      return;
    }

    vmInstance = vm;
    distroInfoAtom.set(vm.distro ?? null);
    bindKernelToTerminals(vm);
    setPreviewKernel(vm);
    setupHostVfsBridge(vm);
    startStatsPolling(() => vmInstance);
    void startWaylandCompositor(vm, pushKernelLog);

    // Watch exit
    void vm.exited.then((exit) => {
      if (vmInstance === vm) {
        stopStatsPolling();
        stopWaylandCompositor();
        setPreviewKernel(null);
        bootPhaseAtom.set("stopped");
        bootLabelAtom.set(`Kernel exited (${exit.reason || exit.code})`);
        vmInstance = null;
      }
    });

    // Provision package mirrors, gcc, C headers, python3, and fetch BEFORE revealing desktop & opening user@unkernel
    bootPhaseAtom.set("provisioning");
    bootPercentAtom.set(95);
    bootLabelAtom.set("Configuring package mirrors & shell tools…");

    await Promise.all([ensureAlpineApkReady(vm), ensureDebianAptReady(vm)]);
    if (mySeq !== bootSeq || vmInstance !== vm) return;

    await Promise.all([installFetchWrapper(vm), installPythonShim(vm), ensureSshdAndHostCmds(vm)]);
    if (mySeq !== bootSeq || vmInstance !== vm) return;

    bootPercentAtom.set(97);
    bootLabelAtom.set("Installing gcc, C headers, python3 & building fetch…");
    await ensureBaseToolchain(vm);
    if (mySeq !== bootSeq || vmInstance !== vm) return;

    bootPhaseAtom.set("ready");
    bootPercentAtom.set(100);
    bootLabelAtom.set(
      `${distro === "alpine" ? "Alpine 3.24" : "Debian 13"} · Linux 7.x (${wantCpus} vCPU)`,
    );

    await ensureStartupShellTab();
    void refreshStorageInfo();
  } catch (err) {
    if (mySeq !== bootSeq) return;
    let msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("does not support Range requests")) {
      msg =
        "Distro proxy returned a non-Range response. Run `bun run dev` or `bun run build && bun run start` (do not use `vite preview`).";
    }
    bootPhaseAtom.set("error");
    bootErrorAtom.set(msg);
    bootLabelAtom.set("Boot failed");
    pushKernelError(msg);
  }
}

export async function stopKernel(): Promise<void> {
  ++bootSeq;
  activeAbort?.abort();
  stopStatsPolling();
  stopWaylandCompositor();
  setPreviewKernel(null);
  bindKernelToTerminals(null);
  if (vmInstance) {
    const vm = vmInstance;
    vmInstance = null;
    try {
      await vm.sync({ timeout: 2500 });
    } catch {
      // ignore
    }
    try {
      await vm.stop();
    } catch {
      // ignore
    }
  }
  bootPhaseAtom.set("stopped");
  bootLabelAtom.set("Power off");
}

export async function rebootKernel(): Promise<void> {
  resetAllTerminals();
  await bootKernel();
}

export function ensureInitialBoot(): void {
  if (initialBootStarted) return;
  initialBootStarted = true;
  void checkAndOfferSavedSnapshot();
  void bootKernel();
}

export async function checkAndOfferSavedSnapshot(): Promise<void> {
  const saved = await loadSavedSnapshot();
  if (!saved) {
    await refreshStorageInfo();
    return;
  }
  let distroDisk: Awaited<ReturnType<typeof openDistroDisk>> | null = null;
  try {
    const snap = await decodeSnapshot(saved.bytes);
    const distroUrl = getDistroUrl(saved.summary.distro);
    distroDisk = await openDistroDisk(distroUrl).catch(() => null);
    const mismatch = distroDisk ? snapshotDiskMismatch(snap.disks, [distroDisk]) : null;
    if (!mismatch) {
      snapshotResumeOfferAtom.set(saved.summary);
    }
  } catch {
    // ignore invalid old snapshot
  } finally {
    distroDisk?.close();
  }
  await refreshStorageInfo();
}

export async function resumeSavedSnapshot(): Promise<void> {
  const saved = await loadSavedSnapshot();
  if (!saved) {
    notifyToast("No Snapshot Found", "Booting fresh Linux session instead.", "warn");
    await bootKernel();
    return;
  }
  try {
    const snap = await decodeSnapshot(saved.bytes);
    setDistroId(saved.summary.distro);
    await bootKernel({ restore: snap });
    notifyToast("Session Restored", "Resumed VM memory & disk state.", "success");
  } catch (err) {
    notifyToast(
      "Snapshot Incompatible",
      `${err instanceof Error ? err.message : String(err)}. Booting fresh.`,
      "warn",
    );
    await bootKernel();
  }
}

export async function suspendAndSaveSnapshot(): Promise<void> {
  if (!vmInstance) return;
  try {
    notifyToast("Suspending VM", "Flushing disks & capturing .kwsnap snapshot…");
    await vmInstance.sync({ timeout: 4000 });
    const snap = await vmInstance.snapshot();
    const bytes = await encodeSnapshot(snap);
    const summary: SnapshotSummary = {
      savedAt: Date.now(),
      distro: distroIdAtom.get(),
      sizeBytes: bytes.byteLength,
      memoryMiB: vmInstance.memoryMiB,
    };
    await saveSnapshotBytes(bytes, summary);
    await stopKernel();
    notifyToast(
      "Snapshot Saved",
      `${(bytes.byteLength / 1048576).toFixed(1)} MiB written to browser storage.`,
      "success",
    );
  } catch (err) {
    notifyToast("Snapshot Failed", err instanceof Error ? err.message : String(err), "error");
  }
}

export async function exportSnapshotFile(): Promise<void> {
  if (!vmInstance) return;
  try {
    await vmInstance.sync({ timeout: 4000 });
    const snap = await vmInstance.snapshot();
    const bytes = await encodeSnapshot(snap);
    const filename = `bluebyte-v-${distroIdAtom.get()}.kwsnap`;
    const blob = new Blob([bytes.slice().buffer], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notifyToast("Snapshot Exported", `Saved ${filename}`, "success");
  } catch (err) {
    notifyToast("Export Failed", err instanceof Error ? err.message : String(err), "error");
  }
}

export async function importSnapshotFile(file: File): Promise<void> {
  try {
    const ab = await file.arrayBuffer();
    const snap = await decodeSnapshot(new Uint8Array(ab));
    await bootKernel({ restore: snap });
    notifyToast("Snapshot Loaded", `Restored ${file.name}`, "success");
  } catch (err) {
    notifyToast("Import Failed", err instanceof Error ? err.message : String(err), "error");
  }
}

export async function resetPersistentDataDisk(): Promise<void> {
  await stopKernel();
  await Promise.all([
    resetDataDisk({ backend: "idb" }).catch(() => {}),
    opfsBlocker() === null ? resetDataDisk({ backend: "opfs" }).catch(() => {}) : Promise.resolve(),
    clearSavedSnapshot(),
  ]);
  await refreshStorageInfo();
  notifyToast("Data Disk Cleared", "Next boot starts with a clean /data disk.", "success");
}

export async function migrateIdbToOpfs(): Promise<void> {
  if (opfsBlocker() !== null) {
    notifyToast("OPFS Unavailable", opfsBlocker() || "Blocked in this context", "error");
    return;
  }
  await stopKernel();
  try {
    notifyToast("Migrating Disk", "Copying IndexedDB blocks to OPFS extents…");
    await migrateDataDisk({});
    setStorageBackend("opfs");
    await refreshStorageInfo();
    notifyToast("Migration Complete", "Persistent /data now uses OPFS.", "success");
  } catch (err) {
    notifyToast("Migration Failed", err instanceof Error ? err.message : String(err), "error");
  }
}

/* ── Web Hardware Passthrough Helpers ─────────────────────────────── */

export async function attachHostSerialPort(): Promise<void> {
  const vm = vmInstance;
  const serialApi = webSerial();
  if (!vm?.serial || !serialApi) {
    notifyToast("Web Serial Unavailable", webSerialBlocker() || "Kernel offline", "warn");
    return;
  }
  try {
    const port = await serialApi.requestPort();
    const backend = webSerialBackend(port);
    const free = vm.serial.states.find((s) => !s.attached)?.slot ?? 0;
    const attachedSlot = vm.serial.attach(backend, free);
    const label = serialPortLabel(port.getInfo());
    serialDevicesAtom.update((list) => [
      ...list.filter((d) => d.port !== attachedSlot),
      { port: attachedSlot, label },
    ]);
    notifyToast("Serial Attached", `/dev/ttyACM${attachedSlot} → ${label}`, "success");
  } catch (err) {
    if ((err as Error)?.name !== "NotFoundError") {
      notifyToast("Serial Failed", err instanceof Error ? err.message : String(err), "error");
    }
  }
}

export async function attachHostBluetooth(): Promise<void> {
  const vm = vmInstance;
  if (!vm?.bluetooth || !webBluetooth()) {
    notifyToast("Web Bluetooth Unavailable", webBluetoothBlocker() || "Kernel offline", "warn");
    return;
  }
  try {
    if (!bleCentral) {
      bleCentral = new WebBluetoothCentral();
      await bleCentral.init().catch(() => 0);
      await vm.bluetooth.attach(new VirtualLeController({ central: bleCentral }));
    }
    const dev = await bleCentral.requestDevice();
    bleDevicesAtom.update((list) => [
      ...list.filter((d) => d.id !== dev.id),
      { id: dev.id, name: dev.name || dev.id.slice(0, 8), connected: false },
    ]);
    notifyToast("Bluetooth Device Granted", `hci0 sees ${dev.name || dev.id}`, "success");
  } catch (err) {
    if ((err as Error)?.name !== "NotFoundError") {
      notifyToast("Bluetooth Failed", err instanceof Error ? err.message : String(err), "error");
    }
  }
}

export async function attachHostUsb(): Promise<void> {
  const vm = vmInstance;
  const usbApi = webUsb();
  if (!vm?.usb || !usbApi) {
    notifyToast("WebUSB Unavailable", webUsbBlocker() || "Kernel offline", "warn");
    return;
  }
  try {
    const dev = await usbApi.requestDevice({ filters: [] });
    const backend = webUsbBackend(dev);
    const free = vm.usb.states.find((p) => !p.attached)?.slot ?? 0;
    const attachedSlot = await vm.usb.attach(backend, { slot: free });
    const label = usbDeviceLabel(dev);
    usbDevicesAtom.update((list) => [
      ...list.filter((d) => d.port !== attachedSlot),
      { port: attachedSlot, label },
    ]);
    notifyToast("USB Attached", `Port ${attachedSlot} → ${label}`, "success");
  } catch (err) {
    if ((err as Error)?.name !== "NotFoundError") {
      notifyToast("USB Failed", err instanceof Error ? err.message : String(err), "error");
    }
  }
}

export async function runInGuestTerminal(cmd: string, label?: string): Promise<void> {
  openOrFocusWindow({ kind: "terminal", title: "Terminal", singleton: true });
  await createTerminalTab({
    command: "/bin/sh",
    args: ["-c", `${cmd}; if [ -x /bin/bash ]; then exec /bin/bash -l; else exec /bin/sh -l; fi`],
    label: label || "user@unkernel",
  });
}
