import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { SetupRequired } from "@/components/shell/setup-required";
import { getModelChoices } from "@/lib/ai/model-choices";
import type { ServiceStatus, ShellUser } from "@/lib/chat/types";
import { isAIConfigured, isGeminiConfigured } from "@/lib/env/server";
import { serverEnv } from "@/lib/env/server";
import { tryPublicEnv } from "@/lib/env/public";
import { isUiPreview } from "@/lib/preview";
import { createClient, getAuthUser, type AuthUser } from "@/lib/supabase/server";

// Evaluated on every request: auth state and environment flags must never be cached.
export const dynamic = "force-dynamic";

const PREVIEW_USER: ShellUser = { id: null, name: "Preview user", email: null, avatarUrl: null, preview: true };

function toShellUser(user: AuthUser, profile?: { display_name: string | null; avatar_path: string | null }, signedAvatar?: string | null): ShellUser {
  const fromEmail = user.email?.split("@")[0]?.replace(/[._-]+/g, " ").trim();
  const name = profile?.display_name ?? user.name ?? (fromEmail ? fromEmail.replace(/\b\w/g, (c) => c.toUpperCase()) : "You");
  return { id: user.id, name, email: user.email, avatarUrl: signedAvatar ?? user.avatarUrl, preview: false };
}

/**
 * Authenticated area. The proxy already redirects signed-out users; this
 * server-side check is defense in depth. UI preview mode (development only)
 * renders the shell with a stand-in profile so the interface can be reviewed.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const preview = isUiPreview();
  const supabase = tryPublicEnv() !== null;
  const gemini = isGeminiConfigured();
  const ai = isAIConfigured();
  const status: ServiceStatus = {
    preview,
    supabase,
    ai,
    gemini,
    localChat: process.env.NODE_ENV !== "production" && preview && !supabase && ai,
    accountDeletion: Boolean(serverEnv().SUPABASE_SECRET_KEY),
  };

  let user = PREVIEW_USER;
  if (!preview) {
    if (!status.supabase) return <SetupRequired />;
    const supabase = await createClient();
    const authUser = await getAuthUser(supabase);
    if (!authUser) redirect("/login");
    const { data: profile } = await supabase.from("profiles").select("display_name,avatar_path").eq("id", authUser.id).maybeSingle();
    let signedAvatar: string | null = null;
    if (profile?.avatar_path) {
      const { data } = await supabase.storage.from("avatars").createSignedUrl(profile.avatar_path, 3600);
      signedAvatar = data?.signedUrl ?? null;
    }
    user = toShellUser(authUser, profile ?? undefined, signedAvatar);
  }

  return (
    <AppShell user={user} models={getModelChoices()} status={status}>
      {children}
    </AppShell>
  );
}
