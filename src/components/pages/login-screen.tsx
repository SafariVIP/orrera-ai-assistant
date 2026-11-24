"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle } from "@/components/icons";
import { AmbientBackground } from "@/components/shell/ambient-background";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/brand";
import { createClient } from "@/lib/supabase/client";

type Props = { configured: boolean; preview: boolean; next: string; callbackFailed: boolean };
type Phase = "idle" | "sending" | "sent" | "error";

export function LoginScreen({ configured, preview, next, callbackFailed }: Props) {
  const [email, setEmail] = useState("");
  const [phase, setPhase] = useState<Phase>(callbackFailed ? "error" : "idle");
  const [message, setMessage] = useState<string | null>(
    callbackFailed ? "That sign-in link didn't work or has expired. Request a new one." : null,
  );
  const supabase = useMemo(() => (configured ? createClient() : null), [configured]);
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const sendLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !email.trim()) return;
    setPhase("sending");
    setMessage(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo() } });
    if (error) {
      setPhase("error");
      setMessage("We couldn't send the link. Check the address and try again.");
    } else {
      setPhase("sent");
    }
  };

  const withGoogle = async () => {
    if (!supabase) return;
    setPhase("sending");
    setMessage(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) {
      setPhase("error");
      setMessage("Google sign-in isn't available right now. Try the email link instead.");
    }
  };

  const busy = phase === "sending";
  const disabled = !supabase || busy;

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5 py-12">
      <AmbientBackground intensity="high" />
      <div className="relative z-10 w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark size={56} state="idle" interactive title={BRAND.name} />
          <h1 className="mt-6 text-balance font-display text-[2.6rem] leading-[1.05] tracking-tight">
            Welcome to <span className="text-gradient italic">{BRAND.name}</span>
          </h1>
          <p className="mt-2.5 text-pretty text-[15px] text-muted-foreground">{BRAND.tagline}</p>
        </div>

        <div className="rounded-[1.75rem] border bg-card/85 p-5 shadow-pop sm:p-6">
          {preview ? (
            <div className="mb-5 flex items-start gap-3 rounded-2xl border bg-surface p-3.5 text-sm">
              <Badge variant="amber" className="mt-0.5">
                Preview
              </Badge>
              <p className="min-w-0 flex-1 text-pretty text-muted-foreground">
                UI preview is on, so no sign-in is needed.{" "}
                <Link href="/" className="font-medium text-foreground underline underline-offset-4">
                  Open the workspace
                </Link>
              </p>
            </div>
          ) : null}

          {!configured ? (
            <p className="mb-5 flex items-start gap-2.5 rounded-2xl border bg-surface p-3.5 text-sm text-muted-foreground">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber" />
              <span className="text-pretty">Sign-in needs Supabase. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local.</span>
            </p>
          ) : null}

          {phase === "sent" ? (
            <div className="space-y-4 py-2 text-center" role="status">
              <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-jade-fill/20 text-jade">
                <CircleCheck className="size-5" />
              </span>
              <div className="space-y-1">
                <h2 className="text-base font-medium">Check your inbox</h2>
                <p className="text-pretty text-sm text-muted-foreground">
                  We sent a sign-in link to <span className="font-medium text-foreground">{email}</span>. It expires in an hour.
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setPhase("idle")}>
                Use a different email
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <Button variant="outline" size="lg" className="w-full" disabled={disabled} onClick={withGoogle}>
                Continue with Google
              </Button>
              <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                or
                <span className="h-px flex-1 bg-border" />
              </div>
              <form onSubmit={sendLink} className="space-y-3">
                <label htmlFor="login-email" className="sr-only">
                  Email address
                </label>
                <Input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  required
                  value={email}
                  disabled={disabled}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button type="submit" variant="brand" size="lg" className="w-full" disabled={disabled || !email.trim()}>
                  {busy ? <LoaderCircle className="animate-spin" /> : null}
                  Email me a sign-in link
                  {busy ? null : <ArrowRight />}
                </Button>
              </form>
              {message ? (
                <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" />
                  <span className="text-pretty">{message}</span>
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
