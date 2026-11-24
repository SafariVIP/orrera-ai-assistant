"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactElement, type ReactNode } from "react";
import { Check, type IconComponent } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Kbd } from "./kbd";

type MenuProps = {
  trigger: ReactElement;
  children: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Dropdown menu (Radix: roving focus, typeahead, Esc) with a Motion scale-in from the trigger. */
export function Menu({ trigger, children, align = "end", side = "bottom", className, open: controlled, onOpenChange }: MenuProps) {
  const [inner, setInner] = useState(false);
  const open = controlled ?? inner;
  const setOpen = (next: boolean) => {
    setInner(next);
    onOpenChange?.(next);
  };
  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <AnimatePresence>
        {open ? (
          <DropdownMenu.Portal forceMount>
            <DropdownMenu.Content asChild forceMount align={align} side={side} sideOffset={8} collisionPadding={12}>
              <motion.div
                className={cn(
                  "z-[65] max-h-[min(70dvh,32rem)] min-w-52 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-pop outline-none",
                  className,
                )}
                style={{ transformOrigin: "var(--radix-dropdown-menu-content-transform-origin)" }}
                initial={{ opacity: 0, scale: 0.96, y: side === "top" ? 4 : -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {children}
              </motion.div>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        ) : null}
      </AnimatePresence>
    </DropdownMenu.Root>
  );
}

const itemBase =
  "group/item relative flex min-h-11 cursor-default select-none items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent sm:min-h-9";

export function MenuItem({
  icon: Icon,
  children,
  onSelect,
  destructive,
  disabled,
  shortcut,
  className,
}: {
  icon?: IconComponent;
  children: ReactNode;
  onSelect?: (event: Event) => void;
  destructive?: boolean;
  disabled?: boolean;
  shortcut?: string;
  className?: string;
}) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(itemBase, destructive && "text-destructive data-[highlighted]:bg-destructive/10", className)}
    >
      {Icon ? (
        <Icon
          className={cn(
            "size-4 shrink-0",
            destructive ? "text-destructive" : "text-muted-foreground group-data-[highlighted]/item:text-foreground",
          )}
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? <Kbd>{shortcut}</Kbd> : null}
    </DropdownMenu.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenu.Label className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{children}</DropdownMenu.Label>;
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="-mx-1.5 my-1.5 h-px bg-border" />;
}

export function MenuRadioGroup({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) {
  return (
    <DropdownMenu.RadioGroup value={value} onValueChange={onValueChange}>
      {children}
    </DropdownMenu.RadioGroup>
  );
}

export function MenuRadioItem({
  value,
  icon: Icon,
  children,
  description,
}: {
  value: string;
  icon?: IconComponent;
  children: ReactNode;
  description?: string;
}) {
  return (
    <DropdownMenu.RadioItem value={value} className={cn(itemBase, "items-start py-2.5")}>
      {Icon ? <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{children}</span>
        {description ? <span className="mt-0.5 block text-pretty text-xs leading-snug text-muted-foreground">{description}</span> : null}
      </span>
      <DropdownMenu.ItemIndicator className="mt-0.5 shrink-0">
        <Check className="size-4 text-jade" strokeWidth={2.2} />
      </DropdownMenu.ItemIndicator>
    </DropdownMenu.RadioItem>
  );
}
