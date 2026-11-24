import type { Metadata } from "next";
import { LoginScreen } from "@/components/pages/login-screen";
import { tryPublicEnv } from "@/lib/env/public";
import { isUiPreview } from "@/lib/preview";
import { safeRedirectPath } from "@/lib/utils";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <LoginScreen
      configured={tryPublicEnv() !== null}
      preview={isUiPreview()}
      next={safeRedirectPath(next)}
      callbackFailed={error === "auth_callback"}
    />
  );
}
