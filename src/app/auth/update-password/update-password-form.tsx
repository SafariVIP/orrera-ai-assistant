"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { CircleAlert, CircleCheck, LoaderCircle } from "@/components/icons";
import { AmbientBackground } from "@/components/shell/ambient-background";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/config/brand";
import { createClient } from "@/lib/supabase/client";

export function UpdatePasswordForm({ configured }: { configured: boolean }) {
  const router = useRouter();
  const supabase = useMemo(() => (configured ? createClient() : null), [configured]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || password.length < 8 || password !== confirm) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setMessage("This reset link may have expired. Request a new one and try again.");
    } else {
      setDone(true);
    }
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5 py-12">
      <AmbientBackground intensity="high" />
      <div className="relative z-10 w-full max-w-sm rounded-[1.75rem] border bg-card/90 p-6 shadow-pop">
        <div className="flex flex-col items-center text-center">
          <BrandMark size={52} state="idle" title={BRAND.name} />
          <h1 className="mt-5 font-display text-2xl tracking-tight">Choose a new password</h1>
          <p className="mt-2 text-sm text-muted-foreground">Use at least 8 characters.</p>
        </div>
        {!configured ? (
          <p role="alert" className="mt-6 flex items-start gap-2 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>Password recovery needs Supabase. Configure the public Supabase URL and publishable key first.</span>
          </p>
        ) : done ? (
          <div className="mt-6 space-y-4 text-center" role="status">
            <p className="flex items-center justify-center gap-2 text-sm text-success"><CircleCheck className="size-4" /> Password updated.</p>
            <Button className="w-full" onClick={() => { router.replace("/"); router.refresh(); }}>Continue to Orrera</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <Input type="password" autoComplete="new-password" placeholder="New password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
            <Input type="password" autoComplete="new-password" placeholder="Confirm new password" minLength={8} required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
            {message ? <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" />{message}</p> : null}
            <Button type="submit" className="w-full" disabled={busy || password.length < 8 || password !== confirm}>
              {busy ? <LoaderCircle className="animate-spin" /> : null} Update password
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
