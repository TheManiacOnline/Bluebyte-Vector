// SPDX-License-Identifier: GPL-2.0-only
import { useStore } from "../os/store";
import { activeWindowIdAtom, snapPreviewAtom, windowsAtom } from "../os/wm";
import { WindowFrame } from "./Window";

export function Workspace() {
  const windows = useStore(windowsAtom);
  const activeId = useStore(activeWindowIdAtom);
  const snapPreview = useStore(snapPreviewAtom);

  return (
    <main className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {snapPreview && (
        <div
          style={{
            left: `${snapPreview.x}px`,
            top: `${snapPreview.y}px`,
            width: `${snapPreview.w}px`,
            height: `${snapPreview.h}px`,
            zIndex: 870,
          }}
          className="pointer-events-none fixed rounded-xl border border-blue-400/50 bg-blue-500/15 transition-all duration-100"
        />
      )}

      {windows.map((win) => (
        <WindowFrame key={win.id} win={win} active={win.id === activeId} />
      ))}
    </main>
  );
}
