import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { tryPublicEnv } from "@/lib/env/public";
import { isUiPreview } from "@/lib/preview";
import { createContentSecurityPolicy } from "@/lib/security/csp";

/** Pages that require a signed-in user. API routes enforce auth themselves. */
const PROTECTED_PREFIXES = ["/chat", "/projects", "/library", "/explore", "/settings", "/files"];

function isProtected(pathname: string) {
  // "/" is the workspace home and is protected too.
  return pathname === "/" || PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Refreshes the Supabase session cookie on every request and redirects
 * signed-out users away from protected pages (and signed-in users away from the
 * login page). If Supabase is not configured yet, requests pass through so the
 * dev server still runs.
 */
export async function updateSession(request: NextRequest) {
  const env = tryPublicEnv();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = createContentSecurityPolicy({
    nonce,
    development: process.env.NODE_ENV === "development",
    supabaseUrl: env?.NEXT_PUBLIC_SUPABASE_URL,
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const next = () => {
    const result = NextResponse.next({ request: { headers: requestHeaders } });
    result.headers.set("Content-Security-Policy", policy);
    return result;
  };
  let response = next();
  // UI preview (development only, see src/lib/preview.ts) skips the auth redirect so the interface can be reviewed.
  if (isUiPreview()) return response;
  if (!env) return response;

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          const updatedCookies = request.headers.get("cookie");
          if (updatedCookies) requestHeaders.set("cookie", updatedCookies);
          response = next();
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not run code between client creation and getClaims(): it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (!signedIn && isProtected(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Content-Security-Policy", policy);
    return redirect;
  }

  if (signedIn && request.nextUrl.pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    redirect.headers.set("Content-Security-Policy", policy);
    return redirect;
  }

  return response;
}
