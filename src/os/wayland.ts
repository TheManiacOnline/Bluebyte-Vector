// SPDX-License-Identifier: GPL-2.0-only
import { createStreamLink, createWland, type ViewWindow, type Wland } from "wland/client";
import wlandWasmUrl from "wland/wland.wasm?url";
import type { KernelHandle, ShmFile } from "unkernel/web";
import { closeWindow, openOrFocusWindow, setWindowTitle, windowsAtom } from "./wm";
import { atom } from "./store";

export const WAYLAND_VSOCK_PORT = 1023;

export const waylandActiveAtom = atom<boolean>(false);
export const waylandWindowCountAtom = atom<number>(0);

let activeWland: Wland | null = null;
let surfaceContainer: HTMLElement | null = null;
const viewWindows = new Map<string, { vw: ViewWindow; wmId: string }>();
const hostMounts = new Map<string, HTMLElement>();

export function mountWaylandSurfaceHost(key: string, el: HTMLElement | null): void {
  if (!el) {
    hostMounts.delete(key);
    return;
  }
  hostMounts.set(key, el);
  const rec = viewWindows.get(key);
  if (rec) {
    el.innerHTML = "";
    el.appendChild(rec.vw.element);
  }
}

export function notifyWaylandWindowMoved(key: string, x: number, y: number): void {
  const rec = viewWindows.get(key);
  if (!rec || !activeWland) return;
  try {
    activeWland.engine.setWindowPosition(rec.vw.conn, rec.vw.surface, Math.round(x), Math.round(y));
  } catch {
    // ignore
  }
}

export function notifyWaylandWindowResized(key: string, w: number, h: number): void {
  const rec = viewWindows.get(key);
  if (!rec || !activeWland) return;
  try {
    activeWland.engine.requestResize(rec.vw.conn, rec.vw.surface, Math.round(w), Math.round(h));
  } catch {
    // ignore
  }
}

export function closeWaylandToplevel(key: string): void {
  const rec = viewWindows.get(key);
  if (!rec || !activeWland) return;
  try {
    activeWland.engine.close(rec.vw.conn, rec.vw.surface);
  } catch {
    // ignore
  }
}

export function stopWaylandCompositor(): void {
  if (activeWland) {
    try {
      activeWland.dispose();
    } catch {
      // ignore
    }
    activeWland = null;
  }
  for (const [, rec] of viewWindows) {
    closeWindow(rec.wmId);
  }
  viewWindows.clear();
  waylandActiveAtom.set(false);
  waylandWindowCountAtom.set(0);
}

export async function startWaylandCompositor(
  vm: KernelHandle,
  log: (line: string) => void,
): Promise<void> {
  stopWaylandCompositor();
  if (!vm.vsock) return;

  if (!surfaceContainer) {
    surfaceContainer = document.createElement("div");
    surfaceContainer.style.position = "fixed";
    surfaceContainer.style.inset = "0";
    surfaceContainer.style.pointerEvents = "none";
    surfaceContainer.style.zIndex = "-1";
    surfaceContainer.style.visibility = "hidden";
    document.body.appendChild(surfaceContainer);
  }

  const listener = vm.vsock.listen(WAYLAND_VSOCK_PORT);
  const link = createStreamLink(listener);

  const shmTokens = new Map<unknown, ShmFile>();
  const buffers = vm.shm
    ? {
        async open(handle: { kind: string; id?: number }) {
          if (handle.kind !== "kwshm" || handle.id === undefined || !vm.shm) {
            throw new Error("Unsupported buffer handle");
          }
          const file = await vm.shm.openId(handle.id);
          shmTokens.set(file, file);
          return file;
        },
        readv(file: ShmFile, reads: readonly { offset: number; dst: Uint8Array }[]) {
          return Promise.all(
            reads.map(async (r) => {
              const data = await file.read(r.offset, r.dst.length);
              r.dst.set(data);
            }),
          ).then(() => undefined);
        },
        read(file: ShmFile, offset: number, dst: Uint8Array) {
          return file.read(offset, dst.length).then((data) => {
            dst.set(data);
          });
        },
        close(file: ShmFile) {
          shmTokens.delete(file);
          try {
            file.close();
          } catch {
            // ignore
          }
        },
      }
    : undefined;

  const gpu =
    vm.gl?.gpu || vm.vk
      ? {
          resolve: vm.gl?.gpu
            ? (ref: { resource: number }) => vm.gl?.gpu?.image(ref.resource) ?? null
            : undefined,
          resolveExternal: vm.vk
            ? (ref: { width: number; height: number; format: number; flags: number; id: bigint }) =>
                vm.vk?.externalImage(ref as Parameters<NonNullable<KernelHandle["vk"]>["externalImage"]>[0]) ?? null
            : undefined,
          release(img: CanvasImageSource) {
            if (typeof ImageBitmap !== "undefined" && img instanceof ImageBitmap) {
              img.close();
            }
          },
        }
      : undefined;

  try {
    const wl = await createWland({
      container: surfaceContainer,
      link,
      wasm: wlandWasmUrl,
      decorations: "server",
      buffers,
      gpu,
      mount(vw: ViewWindow) {
        const key = `${vw.conn}:${vw.surface}`;
        const existingWin = windowsAtom.get().find((w) => w.props?.waylandKey === key);
        const wmId = existingWin?.id || `wl-${vw.conn}-${vw.surface}`;
        viewWindows.set(key, { vw, wmId });

        openOrFocusWindow({
          id: wmId,
          kind: "wayland",
          title: vw.title || vw.appId || "Wayland App",
          appId: vw.appId || "wayland",
          w: Math.max(360, vw.element.clientWidth || 640),
          h: Math.max(260, (vw.element.clientHeight || 440) + 38),
          props: {
            waylandKey: key,
            waylandAppId: vw.appId,
          },
        });

        const host = hostMounts.get(key);
        if (host) {
          host.innerHTML = "";
          host.appendChild(vw.element);
        }
        waylandWindowCountAtom.set(viewWindows.size);
      },
      unmount(vw: ViewWindow) {
        const key = `${vw.conn}:${vw.surface}`;
        const rec = viewWindows.get(key);
        vw.element.remove();
        if (rec) {
          viewWindows.delete(key);
          closeWindow(rec.wmId);
        }
        waylandWindowCountAtom.set(viewWindows.size);
      },
      onWindowsChange() {
        if (!activeWland) return;
        for (const entry of activeWland.windows()) {
          const rec = viewWindows.get(entry.key);
          if (rec) {
            setWindowTitle(rec.wmId, entry.title || entry.appId || "Wayland App");
          }
        }
      },
      onEvent(ev) {
        if (ev.type === "error") {
          log(`[wland] ${ev.detail}`);
        }
      },
    });
    activeWland = wl;
    waylandActiveAtom.set(true);
    log(`[wland] Wayland compositor active on vsock:${WAYLAND_VSOCK_PORT}`);
  } catch (err) {
    log(`[wland] Wayland compositor skipped: ${err instanceof Error ? err.message : String(err)}`);
  }
}
