import { BrandMark } from "@/components/brand/brand-mark";
import { AmbientBackground } from "@/components/shell/ambient-background";
import { BRAND } from "@/config/brand";

/** Shown instead of the app when Supabase is not configured (production, or preview switched off). */
export function SetupRequired() {
  const steps = [
    ["Copy the template", "cp .env.example .env.local"],
    ["Add your Supabase URL and publishable key", "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
    ["Add an AI provider key", "GROQ_API_KEY, OPENROUTER_API_KEY, or OPENCODE_API_KEY"],
  ] as const;
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6 py-16">
      <AmbientBackground intensity="high" />
      <div className="relative z-10 w-full max-w-lg">
        <BrandMark size={44} state="static" />
        <h1 className="mt-6 text-balance font-display text-4xl tracking-tight">Finish setting up {BRAND.name}</h1>
        <p className="mt-3 text-pretty text-muted-foreground">
          The interface needs Supabase for sign-in and at least one AI provider key for replies. Add the values below, then restart the server.
        </p>
        <ol className="mt-6 space-y-3">
          {steps.map(([title, code], i) => (
            <li key={title} className="flex gap-3 rounded-2xl border bg-card/80 p-4 shadow-surface">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{title}</p>
                <p className="mt-1 break-words font-mono text-xs text-muted-foreground">{code}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm text-muted-foreground">
          Reviewing the interface only? In development, run <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">npm run dev</code> with{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">UI_PREVIEW=1</code> in <code className="font-mono text-xs">.env.local</code>.
        </p>
      </div>
    </main>
  );
}
