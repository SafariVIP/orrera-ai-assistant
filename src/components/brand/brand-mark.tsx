"use client";

import { animate, useAnimationFrame, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, type Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * The brand mark: a large ring (the context) with a smaller satellite ring (the voice)
 * centred on its circumference. Where they overlap, a warm lens of light.
 * The rings are interlaced: the satellite passes over the ring on one side and under on the other.
 *
 * States
 *  - "idle":     slow orbit, breathing glow
 *  - "thinking": spins up smoothly (spring), glow quickens
 *  - "static":   no animation (use for repeated instances such as message avatars)
 *
 * Colours come from CSS variables (--mark-*) so the mark adapts to light and dark.
 */
export type MarkState = "idle" | "thinking" | "static";

const C = 32; // centre of the 64×64 viewBox
const R = 19.5; // big ring radius
const SAT_R = 11; // satellite radius
const SW_BIG = 3.4;
const SW_SAT = 2.7;
export const MARK_BASE_ANGLE = -40;

// Lower crossing of the two rings: the big ring is redrawn on top there to create the weave.
const CROSS_X = C + (R - (SAT_R * SAT_R) / (2 * R));
const CROSS_Y = C + Math.sqrt(R * R - (R - (SAT_R * SAT_R) / (2 * R)) ** 2);
const CROSS_CLIP_R = Math.max(SW_BIG, SW_SAT) * 0.95 + 0.9;
const SAT_X = C + R;

type MarkSvgProps = {
  size: number;
  state: MarkState;
  className?: string;
  title?: string;
  groupRef?: Ref<SVGGElement>;
};

function MarkSvg({ size, state, className, title, groupRef }: MarkSvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name: string) => `${uid}-${name}`;
  const ref = (name: string) => `url(#${id(name)})`;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={cn("brand-mark shrink-0", className)}
      data-state={state}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={id("ring")} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: "var(--mark-jade-a)" }} />
          <stop offset="1" style={{ stopColor: "var(--mark-jade-b)" }} />
        </linearGradient>
        <linearGradient id={id("sat")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--mark-amber-a)" }} />
          <stop offset="1" style={{ stopColor: "var(--mark-amber-b)" }} />
        </linearGradient>
        <radialGradient id={id("tint")} cx="50%" cy="50%" r="50%">
          <stop offset="0.55" style={{ stopColor: "var(--mark-jade-b)", stopOpacity: 0 }} />
          <stop offset="1" style={{ stopColor: "var(--mark-jade-b)", stopOpacity: "var(--mark-tint)" }} />
        </radialGradient>
        <radialGradient id={id("lens")} gradientUnits="userSpaceOnUse" cx={SAT_X - SAT_R * 0.42} cy={C} r={SAT_R * 1.2}>
          <stop offset="0" style={{ stopColor: "var(--mark-glow-core)", stopOpacity: 0.98 }} />
          <stop offset="0.38" style={{ stopColor: "var(--mark-glow-mid)", stopOpacity: 0.7 }} />
          <stop offset="1" style={{ stopColor: "var(--mark-amber-a)", stopOpacity: 0 }} />
        </radialGradient>
        <clipPath id={id("inside")}>
          <circle cx={C} cy={C} r={R} />
        </clipPath>
        <clipPath id={id("cross")}>
          <circle cx={CROSS_X} cy={CROSS_Y} r={CROSS_CLIP_R} />
        </clipPath>
      </defs>
      <g ref={groupRef} transform={`rotate(${MARK_BASE_ANGLE} ${C} ${C})`}>
        <circle cx={C} cy={C} r={R} fill={ref("tint")} />
        <circle cx={C} cy={C} r={R} fill="none" stroke={ref("ring")} strokeWidth={SW_BIG} />
        <g clipPath={ref("inside")}>
          <circle className="mark-glow" cx={SAT_X} cy={C} r={SAT_R} fill={ref("lens")} />
        </g>
        <circle cx={SAT_X} cy={C} r={SAT_R} fill="none" stroke={ref("sat")} strokeWidth={SW_SAT} />
        <g clipPath={ref("cross")}>
          <circle cx={C} cy={C} r={R} fill="none" stroke={ref("ring")} strokeWidth={SW_BIG} />
        </g>
      </g>
    </svg>
  );
}

type AnimatedMarkProps = Omit<MarkSvgProps, "groupRef"> & { interactive?: boolean };

function AnimatedMark({ interactive, state, ...rest }: AnimatedMarkProps) {
  const reduced = useReducedMotion();
  const groupRef = useRef<SVGGElement>(null);
  const hovering = useRef(false);
  const angle = useMotionValue(MARK_BASE_ANGLE);
  const speed = useMotionValue(0); // degrees per second

  const retarget = (hover: boolean) => {
    if (reduced) {
      speed.set(0);
      return;
    }
    const target = state === "thinking" ? 230 : hover ? 80 : 7;
    animate(speed, target, { type: "spring", stiffness: 38, damping: 13 });
  };

  useEffect(() => {
    retarget(hovering.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retarget only depends on the values listed
  }, [state, reduced]);

  useAnimationFrame((_, delta) => {
    const s = speed.get();
    if (Math.abs(s) < 0.01) return;
    angle.set(angle.get() + (s * delta) / 1000);
    groupRef.current?.setAttribute("transform", `rotate(${angle.get().toFixed(2)} ${C} ${C})`);
  });

  return (
    <span
      className="inline-flex"
      onPointerEnter={interactive ? () => { hovering.current = true; retarget(true); } : undefined}
      onPointerLeave={interactive ? () => { hovering.current = false; retarget(false); } : undefined}
    >
      <MarkSvg {...rest} state={state} groupRef={groupRef} />
    </span>
  );
}

export function BrandMark({
  size = 32,
  state = "idle",
  className,
  title,
  interactive = false,
}: {
  size?: number;
  state?: MarkState;
  className?: string;
  /** Accessible name. Omit when the mark is decorative (next to the product name). */
  title?: string;
  interactive?: boolean;
}) {
  if (state === "static") return <MarkSvg size={size} state="static" className={className} title={title} />;
  return <AnimatedMark size={size} state={state} className={className} title={title} interactive={interactive} />;
}
