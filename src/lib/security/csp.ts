export type ContentSecurityPolicyOptions = {
  nonce: string;
  development: boolean;
  supabaseUrl?: string;
};

function supabaseOrigins(value?: string) {
  if (!value) return [];
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return [];
    const socketProtocol = url.protocol === "https:" ? "wss:" : "ws:";
    return [url.origin, `${socketProtocol}//${url.host}`];
  } catch {
    return [];
  }
}

export function createContentSecurityPolicy(options: ContentSecurityPolicyOptions): string {
  const nonce = options.nonce.replace(/[^a-zA-Z0-9+/_=-]/g, "");
  const [supabaseHttp, supabaseSocket] = supabaseOrigins(options.supabaseUrl);
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${options.development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' data: blob:${supabaseHttp ? ` ${supabaseHttp}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com${supabaseHttp ? ` ${supabaseHttp}` : ""}${supabaseSocket ? ` ${supabaseSocket}` : ""}`,
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
  ];
  if (!options.development) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}
