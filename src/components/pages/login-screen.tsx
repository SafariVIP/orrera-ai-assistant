"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { ArrowRight, CircleAlert, CircleCheck, LoaderCircle } from "@/components/icons";
import { AmbientBackground } from "@/components/shell/ambient-background";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/brand";
import { createClient } from "@/lib/supabase/client";

type Props = { configured: boolean; preview: boolean; next: string; callbackFailed: boolean };
type Mode = "signin" | "signup" | "recover";
type Phase = "idle" | "sending" | "sent" | "error";

export function LoginScreen({ configured, preview, next, callbackFailed }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode>("signin");
  const [phase, setPhase] = useState<Phase>(callbackFailed ? "error" : "idle");
  const [message, setMessage] = useState<string | null>(
    callbackFailed ? "That sign-in link didn't work or has expired. Request a new one." : null,
  );
  const supabase = useMemo(() => (configured ? createClient() : null), [configured]);
  const callbackUrl = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !email.trim()) return;
    setPhase("sending");
    setMessage(null);
    if (mode === "recover") {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/update-password")}`,
      });
      if (error) {
        setPhase("error");
        setMessage("We couldn't send a reset link. Check the email address and try again.");
      } else {
        setPhase("sent");
        setMessage("If an account exists for that address, a password reset link is on its way.");
      }
      return;
    }
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: callbackUrl(),
          data: name.trim() ? { full_name: name.trim() } : {},
        },
      });
      if (error) {
        setPhase("error");
        setMessage("We couldn't create the account. Check your details and try again.");
      } else if (!data.session) {
        setPhase("sent");
        setMessage("Check your inbox to verify your email. Your account becomes active after verification.");
      } else {
        router.replace(next);
        router.refresh();
      }
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setPhase("error");
      setMessage("Email or password was not accepted. Check both and try again.");
    } else {
      router.replace(next);
      router.refresh();
    }
  };

  const withGoogle = async () => {
    if (!supabase) return;
    setPhase("sending");
    setMessage(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callbackUrl() } });
    if (error) {
      setPhase("error");
      setMessage("Google sign-in isn't available right now. Try email and password instead.");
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
              <Badge variant="amber" className="mt-0.5">Preview</Badge>
              <p className="min-w-0 flex-1 text-pretty text-muted-foreground">
                UI preview is on, so no sign-in is needed. <Link href="/" className="font-medium text-foreground underline underline-offset-4">Open the workspace</Link>
              </p>
            </div>
          ) : null}

          {!configured ? (
            <p className="mb-5 flex items-start gap-2.5 rounded-2xl border bg-surface p-3.5 text-sm text-muted-foreground">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber" />
              <span>Sign-in needs Supabase. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local.</span>
            </p>
          ) : null}

          {phase === "sent" ? (
            <div className="space-y-4 py-2 text-center" role="status">
              <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-jade-fill/20 text-jade"><CircleCheck className="size-5" /></span>
              <div className="space-y-1">
                <h2 className="text-base font-medium">{mode === "recover" ? "Check your inbox" : mode === "signup" ? "Verify your email" : "Request sent"}</h2>
                <p className="text-pretty text-sm text-muted-foreground">{message}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { setPhase("idle"); setMode("signin"); setMessage(null); }}>Back to sign in</Button>
            </div>
          ) : (
            <div className="space-y-4">
              {mode === "signin" ? (
                <>
                  <Button variant="outline" size="lg" className="w-full" disabled={disabled} onClick={withGoogle}>Continue with Google</Button>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
                </>
              ) : null}
              <form onSubmit={submit} className="space-y-3">
                {mode === "signup" ? (
                  <Input autoComplete="name" placeholder="Name (optional)" value={name} onChange={(event) => setName(event.target.value)} disabled={disabled} />
                ) : null}
                <label htmlFor="auth-email" className="sr-only">Email address</label>
                <Input id="auth-email" type="email" inputMode="email" autoComplete="email" placeholder="you@company.com" required value={email} disabled={disabled} onChange={(event) => setEmail(event.target.value)} />
                {mode !== "recover" ? (
                  <>
                    <label htmlFor="auth-password" className="sr-only">Password</label>
                    <Input id="auth-password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="Password" minLength={8} required value={password} disabled={disabled} onChange={(event) => setPassword(event.target.value)} />
                  </>
                ) : null}
                <Button type="submit" variant="brand" size="lg" className="w-full" disabled={disabled || !email.trim() || (mode !== "recover" && password.length < 8)}>
                  {busy ? <LoaderCircle className="animate-spin" /> : null}
                  {mode === "signup" ? "Create account" : mode === "recover" ? "Send reset link" : "Sign in with email"}
                  {busy ? null : <ArrowRight />}
                </Button>
              </form>
              {mode === "signin" ? (
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-2 text-sm">
                  <button type="button" className="text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => { setMode("recover"); setMessage(null); setPhase("idle"); }}>Forgot password?</button>
                  <button type="button" className="font-medium underline underline-offset-4" onClick={() => { setMode("signup"); setMessage(null); setPhase("idle"); }}>Create an account</button>
                </div>
              ) : (
                <button type="button" className="w-full text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => { setMode("signin"); setMessage(null); setPhase("idle"); }}>Back to sign in</button>
              )}
              {message ? (
                <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /><span className="text-pretty">{message}</span></p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
