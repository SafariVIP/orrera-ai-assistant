import { NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/env/server";
import { tryPublicEnv } from "@/lib/env/public";

export const dynamic = "force-dynamic";

/** Liveness and configuration check. Reports booleans only, never values. */
export function GET() {
  return NextResponse.json({
    status: "ok",
    time: new Date().toISOString(),
    checks: {
      geminiConfigured: isGeminiConfigured(),
      supabaseConfigured: tryPublicEnv() !== null,
    },
  });
}
