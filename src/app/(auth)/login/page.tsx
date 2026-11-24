import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in" };

/** Placeholder. Email magic link + Google OAuth sign-in is built in Part 2. */
export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-3 px-6">
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="text-sm text-muted-foreground">
        Sign-in is set up in the next phase. Auth plumbing (session refresh, route protection,
        callback) is already in place.
      </p>
    </main>
  );
}
