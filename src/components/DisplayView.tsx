// SPDX-License-Identifier: GPL-2.0-only
import { useEffect, useRef, useState } from "react";
import { domButtonToLinux, domCodeToLinux } from "unkernel/web";
import { Maximize2, MonitorPlay, MousePointerClick } from "lucide-react";
import { useStore } from "../os/store";
import {
  bootPhaseAtom,
  displayActiveAtom,
  displaySizeAtom,
  getVm,
  runInGuestTerminal,
} from "../os/kernel";

export function DisplayView() {
  const phase = useStore(bootPhaseAtom);
  const active = useStore(displayActiveAtom);
  const size = useStore(displaySizeAtom);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [pointerLocked, setPointerLocked] = useState(false);

  useEffect(() => {
    let raf = 0;
    let imgData: ImageData | null = null;

    const tick = () => {
      const vm = getVm();
      const canvas = canvasRef.current;
      if (vm && canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          let drewGl = false;
          if (vm.gl?.gpu?.scanout) {
            const s = vm.gl.gpu.scanout;
            if (s.width > 0 && s.height > 0) {
              if (canvas.width !== s.width || canvas.height !== s.height) {
                canvas.width = s.width;
                canvas.height = s.height;
              }
              const ok = vm.gl.gpu.drawFrame(ctx);
              if (ok !== null) drewGl = true;
            }
          }
          if (!drewGl) {
            const frame = vm.frame();
            if (frame && frame.width > 0 && frame.height > 0) {
              if (canvas.width !== frame.width || canvas.height !== frame.height) {
                canvas.width = frame.width;
                canvas.height = frame.height;
                imgData = null;
              }
              if (!imgData || imgData.width !== frame.width || imgData.height !== frame.height) {
                imgData = ctx.createImageData(frame.width, frame.height);
              }
              imgData.data.set(frame.data);
              ctx.putImageData(imgData, 0, 0);
            }
          }
        }
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const onLockChange = () => {
      setPointerLocked(document.pointerLockElement === canvasRef.current);
    };
    document.addEventListener("pointerlockchange", onLockChange);
    return () => document.removeEventListener("pointerlockchange", onLockChange);
  }, []);

  const forwardMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const vm = getVm();
    const canvas = canvasRef.current;
    if (!vm?.evdev || !canvas) return;
    if (document.pointerLockElement === canvas) {
      vm.evdev.move(e.movementX, e.movementY);
    } else {
      const rect = canvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
      vm.evdev.moveTo(nx, ny);
    }
  };

  const forwardKey = (e: React.KeyboardEvent<HTMLCanvasElement>, down: boolean) => {
    const vm = getVm();
    if (!vm?.evdev) return;
    const code = domCodeToLinux(e.code);
    if (code !== undefined) {
      e.preventDefault();
      vm.evdev.key(code, down);
    }
  };

  return (
    <div ref={boxRef} className="flex h-full w-full flex-col bg-[#080a0f] text-[var(--bb-fg)]">
      {/* Display toolbar */}
      <div className="flex items-center justify-between border-b border-[var(--bb-border)] bg-[var(--bb-surface-solid)] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-3 text-[var(--bb-fg-muted)]">
          <span className="font-mono tabular-nums">
            {size.width} × {size.height}
          </span>
          <span>{active ? "virtio-gpu / fb0 active" : "Idle scanout"}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => canvasRef.current?.requestPointerLock?.()}
            className="flex items-center gap-1 rounded-md border border-[var(--bb-border)] px-2 py-0.5 text-[11px] hover:bg-white/[0.08]"
            title="Lock cursor for relative mouse input (Esc to release)"
          >
            <MousePointerClick className="h-3 w-3" />
            <span>{pointerLocked ? "Locked" : "Pointer Lock"}</span>
          </button>
          <button
            onClick={() => boxRef.current?.requestFullscreen?.()}
            className="rounded-md border border-[var(--bb-border)] p-1 hover:bg-white/[0.08]"
            title="Fullscreen display"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Canvas or Idle Launcher */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
        <canvas
          ref={canvasRef}
          width={size.width}
          height={size.height}
          tabIndex={0}
          onMouseMove={forwardMouseMove}
          onMouseDown={(e) => {
            canvasRef.current?.focus();
            const btn = domButtonToLinux(e.button);
            if (btn !== undefined) getVm()?.evdev?.button(btn, true);
          }}
          onMouseUp={(e) => {
            const btn = domButtonToLinux(e.button);
            if (btn !== undefined) getVm()?.evdev?.button(btn, false);
          }}
          onWheel={(e) => {
            getVm()?.evdev?.wheel(e.deltaY > 0 ? -1 : 1);
          }}
          onKeyDown={(e) => forwardKey(e, true)}
          onKeyUp={(e) => forwardKey(e, false)}
          onContextMenu={(e) => e.preventDefault()}
          className={`max-h-full max-w-full object-contain outline-none ${
            active || getVm()?.gl?.gpu?.scanout ? "block" : "hidden"
          }`}
        />

        {!active && !getVm()?.gl?.gpu?.scanout && (
          <div className="flex max-w-sm flex-col items-center px-6 text-center">
            <MonitorPlay className="h-9 w-9 text-blue-400/80" />
            <div className="mt-3 text-sm font-semibold">No Active KMS / Framebuffer Client</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--bb-fg-muted)]">
              Programs using <code className="font-mono">/dev/fb0</code> or{" "}
              <code className="font-mono">virtio-gpu</code> render directly here over WebGL2 virgl.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                disabled={phase !== "ready"}
                onClick={() =>
                  void runInGuestTerminal(
                    "if ! command -v kmscube >/dev/null 2>&1; then sudo apt-get update -qq && sudo apt-get install -y kmscube; fi && kmscube",
                    "kmscube",
                  )
                }
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                Launch kmscube
              </button>
              <button
                disabled={phase !== "ready"}
                onClick={() =>
                  void runInGuestTerminal(
                    "if ! command -v vkcube >/dev/null 2>&1; then sudo apt-get update -qq && sudo apt-get install -y vulkan-tools; fi && vkcube",
                    "vkcube",
                  )
                }
                className="rounded-lg border border-[var(--bb-border-strong)] px-3 py-1.5 text-xs font-medium hover:bg-white/[0.08] disabled:opacity-40"
              >
                Launch vkcube
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
