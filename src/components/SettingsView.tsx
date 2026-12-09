// SPDX-License-Identifier: GPL-2.0-only
import { useRef, useState } from "react";
import {
  Bluetooth,
  Cpu,
  Download,
  HardDrive,
  ImagePlus,
  Monitor,
  Network,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Terminal,
  Upload,
  Usb,
  X,
} from "lucide-react";
import { opfsBlocker, webBluetoothBlocker, webCpuBlocker, webSerialBlocker, webUsbBlocker } from "unkernel/web";
import { useStore } from "../os/store";
import {
  attachHostBluetooth,
  attachHostSerialPort,
  attachHostUsb,
  bleDevicesAtom,
  bootPhaseAtom,
  confirmPromptAtom,
  cpusConfigAtom,
  dataDiskStatsAtom,
  diskSizeMiBAtom,
  distroIdAtom,
  exportSnapshotFile,
  glEnabledAtom,
  importSnapshotFile,
  jitEnabledAtom,
  memoryMiBAtom,
  migrateIdbToOpfs,
  rebootKernel,
  resetPersistentDataDisk,
  serialDevicesAtom,
  setCpusConfig,
  setDiskSizeMiB,
  setDistroId,
  setGpuOptions,
  setJitEnabled,
  setMemoryMiB,
  setStorageBackend,
  setTailscaleConfig,
  setWispUrl,
  snapshotSummaryAtom,
  storageBackendAtom,
  suspendAndSaveSnapshot,
  tailscaleAuthKeyAtom,
  tailscaleEnabledAtom,
  tailscaleExitNodeAtom,
  tailscaleHostnameAtom,
  tailscaleStateAtom,
  usbDevicesAtom,
  vaEnabledAtom,
  vkEnabledAtom,
  wispConnectedUrlAtom,
  wispUrlAtom,
  notifyToast,
} from "../os/kernel";
import {
  WALLPAPERS,
  addCustomWallpaper,
  customWallpapersAtom,
  removeCustomWallpaper,
  setThemeMode,
  setWallpaper,
  setWallpaperBlur,
  setWallpaperDim,
  showDesktopWidgetAtom,
  themeModeAtom,
  toggleDesktopWidget,
  wallpaperBlurAtom,
  wallpaperDimAtom,
  wallpaperIdAtom,
} from "../os/wallpapers";
import { setTerminalFontSize, terminalFontSizeAtom } from "../os/wterms";

type SettingsSection =
  | "machine"
  | "storage"
  | "network"
  | "graphics"
  | "devices"
  | "desktop"
  | "session";

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "machine", label: "Machine", icon: Cpu },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "network", label: "Network & Tailscale", icon: Network },
  { id: "graphics", label: "Graphics & Audio", icon: Monitor },
  { id: "devices", label: "USB, Serial & BLE", icon: Usb },
  { id: "desktop", label: "Desktop & Appearance", icon: Palette },
  { id: "session", label: "Snapshots & Reset", icon: Save },
];

export function SettingsView({ initialTab }: { initialTab?: string }) {
  const [section, setSection] = useState<SettingsSection>(
    (SECTIONS.some((s) => s.id === initialTab) ? initialTab : "machine") as SettingsSection,
  );
  const fileRef = useRef<HTMLInputElement | null>(null);
  const wpFileRef = useRef<HTMLInputElement | null>(null);
  const [wpUrlInput, setWpUrlInput] = useState("");

  const distro = useStore(distroIdAtom);
  const memMiB = useStore(memoryMiBAtom);
  const cpus = useStore(cpusConfigAtom);
  const jit = useStore(jitEnabledAtom);
  const backend = useStore(storageBackendAtom);
  const diskMiB = useStore(diskSizeMiBAtom);
  const diskStats = useStore(dataDiskStatsAtom);
  const wispUrl = useStore(wispUrlAtom);
  const wispActive = useStore(wispConnectedUrlAtom);
  const tsEnabled = useStore(tailscaleEnabledAtom);
  const tsKey = useStore(tailscaleAuthKeyAtom);
  const tsHost = useStore(tailscaleHostnameAtom);
  const tsExitNode = useStore(tailscaleExitNodeAtom);
  const tsState = useStore(tailscaleStateAtom);
  const gl = useStore(glEnabledAtom);
  const vk = useStore(vkEnabledAtom);
  const va = useStore(vaEnabledAtom);
  const wpId = useStore(wallpaperIdAtom);
  const customWps = useStore(customWallpapersAtom);
  const wpDim = useStore(wallpaperDimAtom);
  const wpBlur = useStore(wallpaperBlurAtom);
  const theme = useStore(themeModeAtom);
  const showWidget = useStore(showDesktopWidgetAtom);
  const termFont = useStore(terminalFontSizeAtom);
  const snap = useStore(snapshotSummaryAtom);
  const phase = useStore(bootPhaseAtom);
  const serialDevs = useStore(serialDevicesAtom);
  const bleDevs = useStore(bleDevicesAtom);
  const usbDevs = useStore(usbDevicesAtom);

  const cpuBlocker = webCpuBlocker({ worker: true });
  const opfsBlock = opfsBlocker();

  return (
    <div className="flex h-full w-full flex-col bg-[var(--bb-surface-solid)] text-[var(--bb-fg)] sm:flex-row">
      {/* Sidebar */}
      <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--bb-border)] bg-black/15 p-2 sm:w-52 sm:flex-col sm:border-r sm:border-b-0">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          const active = section === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className={`flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                active
                  ? "bg-[var(--bb-accent-soft)] font-medium text-blue-400"
                  : "text-[var(--bb-fg-muted)] hover:bg-white/[0.06] hover:text-[var(--bb-fg)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{s.label}</span>
            </button>
          );
        })}
      </aside>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-y-auto p-5 text-xs">
        {section === "machine" && (
          <div className="max-w-lg space-y-5">
            <div>
              <h2 className="text-sm font-semibold">Virtual Machine</h2>
              <p className="mt-1 text-[11px] text-[var(--bb-fg-muted)]">
                Changes to distribution, memory, or vCPU count take effect on the next VM restart.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block font-medium">Root Distribution Image</label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["alpine", "Alpine 3.24", "APK repository · musl · default"],
                    ["debian", "Debian 13 (Trixie)", "APT repository · glibc"],
                  ] as const
                ).map(([id, title, sub]) => (
                  <button
                    key={id}
                    onClick={() => setDistroId(id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      distro === id
                        ? "border-blue-500/50 bg-[var(--bb-accent-soft)]"
                        : "border-[var(--bb-border)] bg-black/15 hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="font-semibold">{title}</div>
                    <div className="mt-0.5 text-[10px] text-[var(--bb-fg-muted)]">{sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label className="font-medium">Guest Memory</label>
                <span className="font-mono tabular-nums">{memMiB} MiB</span>
              </div>
              <input
                type="range"
                min={256}
                max={4096}
                step={128}
                value={memMiB}
                onChange={(e) => setMemoryMiB(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label className="font-medium">SMP vCPU Cores</label>
                <span className="font-mono tabular-nums">{cpuBlocker ? "1 (locked)" : cpus}</span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                disabled={Boolean(cpuBlocker)}
                value={cpuBlocker ? 1 : cpus}
                onChange={(e) => setCpusConfig(Number(e.target.value))}
                className="w-full accent-blue-500 disabled:opacity-40"
              />
              {cpuBlocker && (
                <div className="text-[11px] text-amber-400">SMP unavailable: {cpuBlocker}</div>
              )}
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
              <div>
                <div className="font-medium">kwemu Dynamic JIT</div>
                <div className="text-[10px] text-[var(--bb-fg-muted)]">
                  Compiles hot aarch64 blocks directly to WebAssembly
                </div>
              </div>
              <input
                type="checkbox"
                checked={jit}
                onChange={(e) => setJitEnabled(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <button
              onClick={() => void rebootKernel()}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 font-medium text-white hover:bg-blue-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Apply &amp; Restart Linux VM</span>
            </button>
          </div>
        )}

        {section === "storage" && (
          <div className="max-w-lg space-y-5">
            <div>
              <h2 className="text-sm font-semibold">Persistent /data Storage</h2>
              <p className="mt-1 text-[11px] text-[var(--bb-fg-muted)]">
                Stores installed packages, user files, and overlays across reloads.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setStorageBackend("idb")}
                className={`rounded-xl border p-3 text-left ${
                  backend === "idb"
                    ? "border-blue-500/50 bg-[var(--bb-accent-soft)]"
                    : "border-[var(--bb-border)] bg-black/15"
                }`}
              >
                <div className="font-semibold">IndexedDB</div>
                <div className="mt-0.5 text-[10px] text-[var(--bb-fg-muted)]">
                  {diskStats.idb?.blocks ? `${diskStats.idb.blocks} blocks saved` : "Universal fallback"}
                </div>
              </button>
              <button
                disabled={Boolean(opfsBlock)}
                onClick={() => setStorageBackend("opfs")}
                className={`rounded-xl border p-3 text-left disabled:opacity-40 ${
                  backend === "opfs"
                    ? "border-blue-500/50 bg-[var(--bb-accent-soft)]"
                    : "border-[var(--bb-border)] bg-black/15"
                }`}
              >
                <div className="font-semibold">OPFS Extents</div>
                <div className="mt-0.5 text-[10px] text-[var(--bb-fg-muted)]">
                  {opfsBlock || (diskStats.opfs?.files ? `${diskStats.opfs.files} extents` : "High-speed worker I/O")}
                </div>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between">
                <label className="font-medium">Virtual /data Capacity</label>
                <span className="font-mono tabular-nums">{diskMiB} MiB</span>
              </div>
              <input
                type="range"
                min={512}
                max={8192}
                step={512}
                value={diskMiB}
                onChange={(e) => setDiskSizeMiB(Number(e.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {!opfsBlock && backend === "idb" && diskStats.idb?.exists && (
                <button
                  onClick={() => void migrateIdbToOpfs()}
                  className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 hover:bg-white/[0.06]"
                >
                  Migrate IDB → OPFS
                </button>
              )}
              <button
                onClick={() =>
                  confirmPromptAtom.set({
                    title: "Erase Persistent /data Disk?",
                    body: "This removes all APT packages and Linux root filesystem changes. Your /mnt/bluebyte files remain safe.",
                    confirmLabel: "Erase Disk",
                    danger: true,
                    onConfirm: async () => {
                      await resetPersistentDataDisk();
                    },
                  })
                }
                className="rounded-lg border border-red-500/30 px-3 py-1.5 text-red-400 hover:bg-red-500/10"
              >
                Reset /data Disk
              </button>
            </div>
          </div>
        )}

        {section === "network" && (
          <div className="max-w-lg space-y-5">
            <div>
              <h2 className="text-sm font-semibold">Network, Wisp Relay &amp; Tailscale</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--bb-fg-muted)]">
                Debian APT and Alpine APK work over same-origin{" "}
                <code className="font-mono">/api/apt/*</code> on both Bun and Vercel. General outbound
                TCP/UDP (<code className="font-mono">curl</code>,{" "}
                <code className="font-mono">git</code>, <code className="font-mono">bun</code>) uses
                the WebSocket <code className="font-mono">/wisp/</code> relay when running Bun (
                <code className="font-mono">bun run dev</code> /{" "}
                <code className="font-mono">bun run start</code>) or a custom <code className="font-mono">wss://</code>{" "}
                Wisp URL, or a Tailscale Exit Node. (ICMP <code className="font-mono">ping</code> is
                unsupported over browser WebSockets—test with{" "}
                <code className="font-mono">curl -I https://example.com</code>.)
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block font-medium">Custom Wisp WebSocket Relay (Optional)</label>
              <input
                value={wispUrl}
                onChange={(e) => setWispUrl(e.target.value)}
                placeholder="wss://your-wisp-server/wisp/"
                className="w-full rounded-lg border border-[var(--bb-border)] bg-black/25 px-3 py-2 font-mono text-xs outline-none"
              />
              <div className="text-[10px] text-[var(--bb-fg-muted)]">
                Active relay: {wispActive || "None (using /api/apt fetchRoutes only)"}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--bb-border)] bg-black/15 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-medium">
                  <ShieldCheck className="h-4 w-4 text-blue-400" />
                  <span>Tailscale Overlay Node</span>
                </div>
                <input
                  type="checkbox"
                  checked={tsEnabled}
                  onChange={(e) => setTailscaleConfig({ enabled: e.target.checked })}
                  className="h-4 w-4 accent-blue-500"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={tsHost}
                  onChange={(e) => setTailscaleConfig({ hostname: e.target.value })}
                  placeholder="Hostname (bluebyte-vector)"
                  className="rounded-lg border border-[var(--bb-border)] bg-black/25 px-2.5 py-1.5 font-mono text-[11px] outline-none"
                />
                <input
                  type="password"
                  value={tsKey}
                  onChange={(e) => setTailscaleConfig({ authKey: e.target.value })}
                  placeholder="Pre-auth key (optional)"
                  className="rounded-lg border border-[var(--bb-border)] bg-black/25 px-2.5 py-1.5 font-mono text-[11px] outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-[var(--bb-fg-muted)]">
                  Exit Node (optional — routes public internet through a Tailnet exit node)
                </label>
                {tsState.status?.exitNodes?.length ? (
                  <select
                    value={tsExitNode}
                    onChange={(e) => setTailscaleConfig({ exitNode: e.target.value })}
                    className="w-full rounded-lg border border-[var(--bb-border)] bg-black/40 px-2.5 py-1.5 font-mono text-[11px] outline-none"
                  >
                    <option value="">None (direct Wisp / Tailnet peers only)</option>
                    {tsState.status.exitNodes.map((n) => (
                      <option key={n.id} value={n.name}>
                        {n.name} {n.online === false ? "(offline)" : "(online)"}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={tsExitNode}
                    onChange={(e) => setTailscaleConfig({ exitNode: e.target.value })}
                    placeholder="Exit node name or Tailscale IP (optional)"
                    className="w-full rounded-lg border border-[var(--bb-border)] bg-black/25 px-2.5 py-1.5 font-mono text-[11px] outline-none"
                  />
                )}
              </div>
              {tsState.ip && (
                <div className="font-mono text-[11px] text-blue-400">
                  Assigned IP: {tsState.ip}
                  {tsState.status?.exitNode?.selected
                    ? ` · Exit: ${tsState.status.exitNode.selected} (${
                        tsState.status.exitNode.usable ? "active" : tsState.status.exitNode.reason || "pending"
                      })`
                    : ""}
                </div>
              )}
              {tsState.authUrl && (
                <a
                  href={tsState.authUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-[11px] text-blue-400 underline"
                >
                  Open Tailscale Login Page →
                </a>
              )}
            </div>

            <button
              onClick={() => void rebootKernel()}
              className="rounded-lg bg-blue-600 px-3.5 py-2 font-medium text-white hover:bg-blue-500"
            >
              Reconnect Network &amp; Restart VM
            </button>
          </div>
        )}

        {section === "graphics" && (
          <div className="max-w-lg space-y-3">
            <h2 className="text-sm font-semibold">Graphics &amp; Acceleration</h2>
            {(
              [
                ["virgl OpenGL (WebGL2)", "Renders OpenGL / Wayland apps over virpipe", gl, (v: boolean) => setGpuOptions({ gl: v })],
                ["Vulkan ICD (WebGPU)", "Translates SPIR-V shaders via kwvk-naga to WGSL", vk, (v: boolean) => setGpuOptions({ vk: v })],
                ["VA-API Decode (WebCodecs)", "Hardware-accelerated H.264 / VP9 / AV1 decoding", va, (v: boolean) => setGpuOptions({ va: v })],
              ] as const
            ).map(([title, sub, val, setter]) => (
              <label
                key={title}
                className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3"
              >
                <div>
                  <div className="font-medium">{title}</div>
                  <div className="text-[10px] text-[var(--bb-fg-muted)]">{sub}</div>
                </div>
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => setter(e.target.checked)}
                  className="h-4 w-4 accent-blue-500"
                />
              </label>
            ))}
          </div>
        )}

        {section === "devices" && (
          <div className="max-w-lg space-y-4">
            <h2 className="text-sm font-semibold">Host Hardware Passthrough</h2>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
                <div>
                  <div className="font-medium">Web Serial (/dev/ttyACM*)</div>
                  <div className="text-[10px] text-[var(--bb-fg-muted)]">
                    {webSerialBlocker() || `${serialDevs.length} port(s) attached`}
                  </div>
                </div>
                <button
                  disabled={Boolean(webSerialBlocker()) || phase !== "ready"}
                  onClick={() => void attachHostSerialPort()}
                  className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-[11px] hover:bg-white/[0.08] disabled:opacity-40"
                >
                  Attach Serial
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
                <div className="flex items-center gap-2.5">
                  <Bluetooth className="h-4 w-4 text-blue-400" />
                  <div>
                    <div className="font-medium">Web Bluetooth LE (hci0)</div>
                    <div className="text-[10px] text-[var(--bb-fg-muted)]">
                      {webBluetoothBlocker() || `${bleDevs.length} GATT peripheral(s) granted`}
                    </div>
                  </div>
                </div>
                <button
                  disabled={Boolean(webBluetoothBlocker()) || phase !== "ready"}
                  onClick={() => void attachHostBluetooth()}
                  className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-[11px] hover:bg-white/[0.08] disabled:opacity-40"
                >
                  Pair Device
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
                <div>
                  <div className="font-medium">WebUSB (uhci/kwusb)</div>
                  <div className="text-[10px] text-[var(--bb-fg-muted)]">
                    {webUsbBlocker() || `${usbDevs.length} USB device(s) attached`}
                  </div>
                </div>
                <button
                  disabled={Boolean(webUsbBlocker()) || phase !== "ready"}
                  onClick={() => void attachHostUsb()}
                  className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-[11px] hover:bg-white/[0.08] disabled:opacity-40"
                >
                  Attach USB
                </button>
              </div>
            </div>
          </div>
        )}

        {section === "desktop" && (
          <div className="max-w-lg space-y-5">
            <h2 className="text-sm font-semibold">Desktop, Theme &amp; Terminal</h2>

            <div className="grid grid-cols-3 gap-2">
              {[...WALLPAPERS, ...customWps].map((wp) => (
                <div
                  key={wp.id}
                  onClick={() => setWallpaper(wp.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setWallpaper(wp.id);
                    }
                  }}
                  className={`group relative cursor-pointer overflow-hidden rounded-xl border text-left transition-all ${
                    wpId === wp.id
                      ? "border-blue-400 ring-1 ring-blue-400"
                      : "border-[var(--bb-border)] opacity-85 hover:opacity-100"
                  }`}
                >
                  {wp.kind === "image" && wp.src ? (
                    <img
                      src={wp.src}
                      alt={wp.label}
                      referrerPolicy="no-referrer"
                      className="h-16 w-full object-cover"
                    />
                  ) : (
                    <div className="h-16 w-full" style={{ background: wp.gradient }} />
                  )}
                  {wp.custom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeCustomWallpaper(wp.id);
                      }}
                      title="Remove custom wallpaper"
                      className="absolute top-1 right-1 rounded-md bg-black/70 p-0.5 text-white/80 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-600 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  <div className="truncate px-2 py-1 text-[10px] font-medium">{wp.label}</div>
                </div>
              ))}
            </div>

            {/* Custom Desktop Wallpaper Upload / URL */}
            <div className="space-y-2.5 rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
              <div className="flex items-center justify-between">
                <div className="font-medium">Add Custom Desktop Wallpaper</div>
                <button
                  type="button"
                  onClick={() => wpFileRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Image…</span>
                </button>
                <input
                  ref={wpFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      const rawDataUrl = await new Promise<string>((resolve, reject) => {
                        const r = new FileReader();
                        r.onload = () => resolve(String(r.result || ""));
                        r.onerror = () => reject(r.error || new Error("Read failed"));
                        r.readAsDataURL(file);
                      });
                      // Compress large images onto a 1920px canvas so localStorage stays lightweight
                      let finalSrc = rawDataUrl;
                      if (rawDataUrl.length > 750_000) {
                        finalSrc = await new Promise<string>((resolve) => {
                          const img = new Image();
                          img.onload = () => {
                            const maxDim = 1920;
                            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                            const canvas = document.createElement("canvas");
                            canvas.width = Math.max(1, Math.round(img.width * scale));
                            canvas.height = Math.max(1, Math.round(img.height * scale));
                            const ctx = canvas.getContext("2d");
                            if (!ctx) return resolve(rawDataUrl);
                            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                            resolve(canvas.toDataURL("image/jpeg", 0.85));
                          };
                          img.onerror = () => resolve(rawDataUrl);
                          img.src = rawDataUrl;
                        });
                      }
                      const res = addCustomWallpaper({
                        label: file.name.replace(/\.[^.]+$/, ""),
                        src: finalSrc,
                      });
                      if (!res.ok) {
                        notifyToast("Wallpaper Failed", res.error, "error");
                      } else {
                        notifyToast("Wallpaper Added", res.wallpaper?.label, "success");
                      }
                    } catch {
                      notifyToast("Wallpaper Failed", "Could not read selected image.", "error");
                    }
                  }}
                />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const url = wpUrlInput.trim();
                  if (!url) return;
                  const res = addCustomWallpaper({
                    label: url.split("/").pop()?.split("?")[0] || "Custom URL",
                    src: url,
                  });
                  if (!res.ok) {
                    notifyToast("Wallpaper Failed", res.error, "error");
                  } else {
                    setWpUrlInput("");
                    notifyToast("Wallpaper Applied", res.wallpaper?.label, "success");
                  }
                }}
                className="flex gap-2"
              >
                <input
                  value={wpUrlInput}
                  onChange={(e) => setWpUrlInput(e.target.value)}
                  placeholder="Or paste an image URL (https://...)"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--bb-border)] bg-black/25 px-2.5 py-1.5 font-mono text-[11px] outline-none"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-[11px] hover:bg-white/[0.08]"
                >
                  Apply URL
                </button>
              </form>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span>Backdrop Dim</span>
                  <span className="font-mono tabular-nums">{Math.round(wpDim * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.05}
                  value={wpDim}
                  onChange={(e) => setWallpaperDim(Number(e.target.value))}
                  className="w-full accent-blue-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span>Backdrop Blur</span>
                  <span className="font-mono tabular-nums">{wpBlur}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={2}
                  value={wpBlur}
                  onChange={(e) => setWallpaperBlur(Number(e.target.value))}
                  className="w-full accent-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
              <span>Window Appearance</span>
              <div className="flex gap-1">
                {(["dark", "light"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setThemeMode(m)}
                    className={`rounded-md px-3 py-1 text-[11px] capitalize ${
                      theme === m
                        ? "bg-blue-600 text-white"
                        : "border border-[var(--bb-border)] text-[var(--bb-fg-muted)]"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
              <span>Show Corner Resources Widget</span>
              <input
                type="checkbox"
                checked={showWidget}
                onChange={(e) => toggleDesktopWidget(e.target.checked)}
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <div className="flex items-center justify-between rounded-xl border border-[var(--bb-border)] bg-black/15 p-3">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-blue-400" />
                <span>Terminal Font Size</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={11}
                  max={18}
                  value={termFont}
                  onChange={(e) => setTerminalFontSize(Number(e.target.value))}
                  className="w-28 accent-blue-500"
                />
                <span className="font-mono tabular-nums">{termFont}px</span>
              </div>
            </div>
          </div>
        )}

        {section === "session" && (
          <div className="max-w-lg space-y-4">
            <div>
              <h2 className="text-sm font-semibold">Machine Snapshots (.kwsnap)</h2>
              <p className="mt-1 text-[11px] text-[var(--bb-fg-muted)]">
                Freeze live kernel memory, open processes, and TTYs to resume instantaneously later.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--bb-border)] bg-black/15 p-3.5 text-[11px]">
              {snap ? (
                <div className="space-y-1">
                  <div className="font-medium text-[var(--bb-fg)]">Saved Browser Snapshot Ready</div>
                  <div className="font-mono text-[var(--bb-fg-muted)]">
                    {snap.distro} · {(snap.sizeBytes / 1048576).toFixed(1)} MiB ·{" "}
                    {new Date(snap.savedAt).toLocaleString()}
                  </div>
                </div>
              ) : (
                <div className="text-[var(--bb-fg-muted)]">No snapshot saved in browser storage yet.</div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                disabled={phase !== "ready"}
                onClick={() => void suspendAndSaveSnapshot()}
                className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                Suspend &amp; Save Snapshot
              </button>
              <button
                disabled={phase !== "ready"}
                onClick={() => void exportSnapshotFile()}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 hover:bg-white/[0.06] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .kwsnap</span>
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 hover:bg-white/[0.06]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Restore .kwsnap File</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".kwsnap"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importSnapshotFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
