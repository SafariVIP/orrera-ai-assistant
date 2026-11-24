import { BRAND } from "@/config/brand";
import { cn } from "@/lib/utils";
import { BrandMark, type MarkState } from "./brand-mark";

/** Mark + wordmark. The wordmark is set in the display serif and follows BRAND.name. */
export function BrandLogo({
  size = 28,
  state = "static",
  showName = true,
  className,
  nameClassName,
}: {
  size?: number;
  state?: MarkState;
  showName?: boolean;
  className?: string;
  nameClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark size={size} state={state} title={showName ? undefined : BRAND.name} />
      {showName ? (
        <span className={cn("font-display text-[1.45rem] leading-none tracking-tight", nameClassName)}>{BRAND.name}</span>
      ) : null}
    </span>
  );
}
