"use client";

import { BrandMark } from "@/components/brand/brand-mark";
import { AmbientBackground } from "@/components/shell/ambient-background";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6">
      <AmbientBackground intensity="high" />
      <div className="relative z-10 flex max-w-md flex-col items-center gap-5 text-center">
        <BrandMark size={48} state="static" />
        <div className="space-y-2">
          <h1 className="text-balance font-display text-4xl tracking-tight">Something went wrong</h1>
          <p className="text-pretty text-muted-foreground">
            Please try again. If it keeps happening, share the reference below with whoever runs this app.
          </p>
          {error.digest ? <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
        </div>
        <Button onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
