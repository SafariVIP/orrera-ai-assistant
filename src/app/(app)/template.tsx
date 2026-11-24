import type { ReactNode } from "react";

/**
 * Re-mounts on every navigation, which gives non-chat pages a soft enter
 * transition. CSS keeps it independent of hydration, and the global
 * reduced-motion rules switch it off when requested.
 */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both min-h-full duration-500 ease-out">{children}</div>;
}
