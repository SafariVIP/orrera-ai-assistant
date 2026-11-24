"use client";

import { motion } from "motion/react";
import { useSyncExternalStore } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { useShellData } from "@/components/shell/shell-context";

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function salutationForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  if (hour >= 18 && hour < 23) return "Good evening";
  return "Hello again";
}

const noopSubscribe = () => () => {};

/** Time-of-day greeting. The server (and hydration pass) says "Hello"; the client refines it. */
function useSalutation(): string {
  return useSyncExternalStore(noopSubscribe, () => salutationForHour(new Date().getHours()), () => "Hello");
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function HomeHero() {
  const { user } = useShellData();
  const salutation = useSalutation();
  const reveal = (i: number) => ({
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay: 0.06 + i * 0.08, ease: EASE_OUT },
  });

  return (
    <div className="flex flex-col items-center px-4 pb-7 text-center sm:pb-9">
      <motion.div {...reveal(0)} className="relative mb-5 [@media(max-height:520px)]:hidden sm:mb-6">
        <div
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 size-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,var(--aurora-a),transparent)]"
        />
        <div className="animate-float relative">
          <BrandMark size={68} state="idle" interactive />
        </div>
      </motion.div>
      <motion.h1
        {...reveal(1)}
        className="text-balance font-display text-[2.55rem] leading-[1.04] tracking-tight sm:text-[3.6rem]"
      >
        {salutation}, <span className="text-gradient italic">{firstName(user.name)}</span>
      </motion.h1>
      <motion.p
        {...reveal(2)}
        className="mt-3 max-w-md text-pretty text-[15px] text-muted-foreground sm:text-base [@media(max-height:600px)]:hidden"
      >
        What would you like to think through today?
      </motion.p>
    </div>
  );
}
