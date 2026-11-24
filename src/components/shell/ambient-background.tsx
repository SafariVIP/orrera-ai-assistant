import type { CSSProperties } from "react";

type BlobStyle = CSSProperties & { "--blob": string };

const blobs: { className: string; style: BlobStyle }[] = [
  { className: "animate-aurora-a", style: { "--blob": "var(--aurora-a)", left: "6%", top: "-14%", width: "46rem", height: "46rem" } },
  { className: "animate-aurora-b", style: { "--blob": "var(--aurora-b)", right: "-8%", top: "4%", width: "40rem", height: "40rem" } },
  { className: "animate-aurora-c", style: { "--blob": "var(--aurora-c)", left: "32%", bottom: "-26%", width: "44rem", height: "44rem" } },
];

/**
 * Slow aurora, dotted grid and fine grain behind the content. Decorative only:
 * pointer-events are off, it is aria-hidden, and motion stops for reduced-motion users.
 */
export function AmbientBackground({ intensity }: { intensity: "high" | "low" }) {
  return (
    <div aria-hidden="true" className="ambient" style={{ "--ambient-opacity": intensity === "high" ? 1 : 0.4 } as CSSProperties}>
      {blobs.map((blob, i) => (
        <div key={i} className={`ambient-blob ${blob.className}`} style={blob.style} />
      ))}
      <div className="ambient-grid" />
      <div className="ambient-grain" />
    </div>
  );
}
