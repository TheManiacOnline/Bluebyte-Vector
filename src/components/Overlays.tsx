// SPDX-License-Identifier: GPL-2.0-only
import { useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { useStore } from "../os/store";
import {
  clearSavedSnapshot,
  confirmPromptAtom,
  dismissToast,
  resumeSavedSnapshot,
  snapshotResumeOfferAtom,
  toastsAtom,
} from "../os/kernel";

export function Overlays() {
  const toasts = useStore(toastsAtom);
  const confirm = useStore(confirmPromptAtom);
  const resumeOffer = useStore(snapshotResumeOfferAtom);
  const [busy, setBusy] = useState(false);

  return (
    <>
      {/* Snapshot Resume Prompt Banner */}
      {resumeOffer && (
        <div className="fixed bottom-20 left-1/2 z-[930] flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[var(--bb-border-strong)] bb-glass px-4 py-2.5 text-xs text-[var(--bb-fg)] bb-window-shadow">
          <RotateCcw className="h-4 w-4 text-blue-400" />
          <div>
            <div className="font-medium">Saved {resumeOffer.distro} snapshot available</div>
            <div className="text-[10px] text-[var(--bb-fg-muted)]">
              {(resumeOffer.sizeBytes / 1048576).toFixed(1)} MiB ·{" "}
              {new Date(resumeOffer.savedAt).toLocaleString()}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                snapshotResumeOfferAtom.set(null);
                void resumeSavedSnapshot();
              }}
              className="rounded-lg bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-500"
            >
              Resume
            </button>
            <button
              onClick={() => void clearSavedSnapshot()}
              className="rounded-lg border border-[var(--bb-border)] px-2.5 py-1 text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="pointer-events-none fixed right-4 bottom-20 z-[970] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex w-72 items-start justify-between gap-2 rounded-xl border p-3 text-xs bb-glass bb-window-shadow ${
              t.tone === "error"
                ? "border-red-500/40"
                : t.tone === "warn"
                  ? "border-amber-500/40"
                  : "border-[var(--bb-border-strong)]"
            }`}
          >
            <div>
              <div className="font-semibold text-[var(--bb-fg)]">{t.title}</div>
              {t.detail && (
                <div className="mt-0.5 text-[11px] text-[var(--bb-fg-muted)]">{t.detail}</div>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              className="rounded p-0.5 text-[var(--bb-fg-dim)] hover:text-[var(--bb-fg)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Confirmation Modal */}
      {confirm && (
        <div
          className="fixed inset-0 z-[990] flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm"
          onClick={() => !busy && confirmPromptAtom.set(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--bb-border-strong)] bb-glass p-5 text-[var(--bb-fg)] bb-window-shadow"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold">{confirm.title}</h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--bb-fg-muted)]">{confirm.body}</p>
            <div className="mt-5 flex justify-end gap-2 text-xs">
              <button
                disabled={busy}
                onClick={() => confirmPromptAtom.set(null)}
                className="rounded-lg border border-[var(--bb-border)] px-3 py-1.5 text-[var(--bb-fg-muted)] hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await confirm.onConfirm();
                  } finally {
                    setBusy(false);
                    confirmPromptAtom.set(null);
                  }
                }}
                className={`rounded-lg px-3.5 py-1.5 font-medium text-white ${
                  confirm.danger
                    ? "bg-red-600 hover:bg-red-500"
                    : "bg-blue-600 hover:bg-blue-500"
                }`}
              >
                {busy ? "Working…" : confirm.confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
