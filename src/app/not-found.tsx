import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";
import { AmbientBackground } from "@/components/shell/ambient-background";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6">
      <AmbientBackground intensity="high" />
      <div className="relative z-10 flex max-w-md flex-col items-center gap-5 text-center">
        <BrandMark size={48} state="idle" />
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">404</p>
          <h1 className="text-balance font-display text-4xl tracking-tight">This page drifted out of orbit</h1>
          <p className="text-pretty text-muted-foreground">The address may be mistyped, or the page has moved.</p>
        </div>
        <Button asChild>
          <Link href="/">Back to the workspace</Link>
        </Button>
      </div>
    </main>
  );
}
