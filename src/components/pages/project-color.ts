import type { ProjectColor } from "@/lib/chat/types";

export const PROJECT_COLOR_CLASS: Record<ProjectColor, string> = {
  jade: "bg-jade-fill",
  amber: "bg-amber-fill",
  sky: "bg-[oklch(0.8_0.1_240)]",
  rose: "bg-[oklch(0.78_0.13_10)]",
  violet: "bg-[oklch(0.76_0.13_295)]",
  slate: "bg-[oklch(0.7_0.02_260)]",
};

export const PROJECT_COLOR_LABEL: Record<ProjectColor, string> = {
  jade: "Jade",
  amber: "Amber",
  sky: "Sky",
  rose: "Rose",
  violet: "Violet",
  slate: "Slate",
};
