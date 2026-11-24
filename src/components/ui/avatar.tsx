import { cn, initials } from "@/lib/utils";

const PALETTES = [
  "bg-[linear-gradient(135deg,var(--jade-fill),var(--amber-fill))] text-on-fill",
  "bg-[linear-gradient(135deg,var(--amber-fill),oklch(0.78_0.14_20))] text-on-fill",
  "bg-[linear-gradient(135deg,oklch(0.82_0.08_250),var(--jade-fill))] text-on-fill",
];

function paletteFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return PALETTES[Math.abs(h) % PALETTES.length] ?? PALETTES[0]!;
}

/** Initials on a deterministic gradient, or the user's photo when one exists. */
export function Avatar({
  name,
  src,
  size = 32,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- provider avatar URLs are arbitrary hosts
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className={cn("shrink-0 rounded-full object-cover", className)}
        style={style}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold", paletteFor(name), className)}
      style={style}
    >
      {initials(name)}
    </span>
  );
}
