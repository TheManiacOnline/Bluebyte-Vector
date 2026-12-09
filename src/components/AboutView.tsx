// SPDX-License-Identifier: GPL-2.0-only
import { VectorMark } from "./Icons";
import { useStore } from "../os/store";
import { distroIdAtom } from "../os/kernel";

export function AboutView() {
  const distro = useStore(distroIdAtom);

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--bb-surface-solid)] p-6 text-center text-xs text-[var(--bb-fg)]">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--bb-border-strong)] bg-[var(--bb-accent-soft)] text-blue-400">
        <VectorMark className="h-8 w-8" />
      </div>
      <h1 className="mt-4 text-base font-semibold tracking-tight">BlueByte V (Vector)</h1>
      <div className="mt-1 font-mono text-[11px] text-[var(--bb-fg-muted)]">
        unkernel v0.3.0-261202-b033dc7 · {distro === "alpine" ? "Alpine 3.24" : "Debian 13 Trixie"}
      </div>

      <p className="mt-4 max-w-xs text-[11px] leading-relaxed text-[var(--bb-fg-muted)]">
        Browser-native Linux 7.x workstation with dynamic aarch64-to-WebAssembly JIT, virtio-gpu
        3D virgl, WebGPU Vulkan, Wayland compositor, 9p storage, and live APT/APK repositories.
      </p>

      <div className="mt-5 w-full max-w-xs space-y-1.5 border-t border-[var(--bb-border)] pt-4 text-[11px] text-[var(--bb-fg-muted)]">
        <div className="flex justify-between">
          <span>Kernel Engine</span>
          <span className="font-mono text-[var(--bb-fg)]">pithings/unkernel (GPL-2.0)</span>
        </div>
        <div className="flex justify-between">
          <span>Terminal</span>
          <span className="font-mono text-[var(--bb-fg)]">@wterm/dom 0.6.1 (Apache-2.0)</span>
        </div>
        <div className="flex justify-between">
          <span>Compositor</span>
          <span className="font-mono text-[var(--bb-fg)]">wland 0.1.0 (MIT)</span>
        </div>
        <div className="flex justify-between">
          <span>System Fetch</span>
          <span className="font-mono text-[var(--bb-fg)]">areofyl/fetch (ISC)</span>
        </div>
        <div className="flex justify-between">
          <span>Typography</span>
          <span className="font-mono text-[var(--bb-fg)]">GNU FreeFont (GPL-3.0)</span>
        </div>
        <div className="flex justify-between border-t border-[var(--bb-border)] pt-1.5 text-[var(--bb-fg)]">
          <span>Distribution License</span>
          <span className="font-mono text-blue-400">GNU GPL v2 (GPL-2.0-only)</span>
        </div>
      </div>
    </div>
  );
}
