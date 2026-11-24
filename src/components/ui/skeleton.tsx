import { cn } from "@/lib/utils";

/** Shimmering placeholder. Give it the size of the content it stands in for. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton", className)} />;
}
