"use client";

import { CloudOff, RotateCw } from "lucide-react";
import { useEffect } from "react";

export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="grid min-h-[70svh] place-items-center px-4 text-center">
      <div>
        <CloudOff className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 font-medium">Data gagal dimuat</p>
        <button type="button" onClick={() => retry()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
          <RotateCw className="size-4" aria-hidden="true" /> Coba lagi
        </button>
      </div>
    </div>
  );
}
