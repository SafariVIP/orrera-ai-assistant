import { NextResponse, type NextRequest } from "next/server";
import { tryPublicEnv } from "@/lib/env/public";
import { createClient } from "@/lib/supabase/server";

/** Signs the user out and returns to the login page. POST only, same-origin only. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  if (tryPublicEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  // 303 turns the POST into a GET on the login page.
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
