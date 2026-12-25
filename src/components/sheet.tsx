"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { sheetButton } from "@/lib/control-styles";

/** A native dialog that sits at the bottom on phones and in the centre on larger screens. */
export function Sheet({ title, closeLabel, onClose, children }: {
  title: string;
  closeLabel: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onPointerDown={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      className="m-0 mt-auto max-h-[92svh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/45 sm:m-auto sm:max-w-lg sm:rounded-2xl"
    >
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">{title}</h2>
          <button type="button" onClick={() => dialog.current?.close()} className={`${sheetButton} border border-border hover:bg-muted`}>{closeLabel}</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
