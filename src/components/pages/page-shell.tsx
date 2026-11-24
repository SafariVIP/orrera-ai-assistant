import type { ReactNode } from "react";
import type { IconComponent } from "@/components/icons";
import { cn } from "@/lib/utils";

/** Shared frame for secondary pages: display-serif title, optional description and actions. */
export function PageShell({
  title,
  description,
  actions,
  children,
  width = "default",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  /** "medium" suits form-like pages (settings); "default" suits card grids. */
  width?: "default" | "medium";
}) {
  return (
    <div className={cn("mx-auto w-full px-4 pb-16 pt-3 sm:px-6 sm:pt-8", width === "medium" ? "max-w-4xl" : "max-w-5xl")}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
        <div className="min-w-0">
          <h1 className="text-balance font-display text-[2.4rem] leading-[1.05] tracking-tight sm:text-5xl">{title}</h1>
          {description ? <p className="mt-2.5 max-w-xl text-pretty text-[15px] text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: IconComponent;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed bg-card/40 px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl border bg-card text-muted-foreground shadow-sm">
        <Icon className="size-5" />
      </span>
      <div className="space-y-1">
        <h2 className="text-base font-medium">{title}</h2>
        <p className="mx-auto max-w-sm text-pretty text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}
