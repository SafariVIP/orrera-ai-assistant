"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode, RefObject } from "react";
import { X } from "@/components/icons";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-xl",
  xl: "sm:max-w-2xl",
} as const;

type ModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Keep the title for screen readers but hide it visually (e.g. command palette). */
  hideTitle?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof SIZES;
  /** "top" anchors the dialog near the top on larger screens (palette-style). */
  align?: "center" | "top";
  className?: string;
  bodyClassName?: string;
  closeLabel?: string;
  hideClose?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Accessible dialog (Radix: focus trap, Esc, scroll lock) animated with Motion.
 * Bottom sheet on small screens, centred card from `sm` up.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  hideTitle,
  children,
  footer,
  size = "md",
  align = "center",
  className,
  bodyClassName,
  closeLabel = "Close",
  hideClose,
  initialFocusRef,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open ? (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[3px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              />
            </Dialog.Overlay>
            <div
              className={cn(
                "pointer-events-none fixed inset-0 z-[61] flex justify-center sm:p-4",
                align === "top" ? "items-end sm:items-start sm:pt-[11vh]" : "items-end sm:items-center",
              )}
            >
              <Dialog.Content
                asChild
                forceMount
                {...(description ? {} : { "aria-describedby": undefined })}
                onOpenAutoFocus={(event: Event) => {
                  if (initialFocusRef?.current) {
                    event.preventDefault();
                    initialFocusRef.current.focus();
                  }
                }}
              >
                <motion.div
                  className={cn(
                    "pointer-events-auto relative flex max-h-[min(88dvh,46rem)] w-full flex-col overflow-hidden rounded-t-[1.75rem] border bg-popover text-popover-foreground shadow-pop outline-none sm:rounded-[1.75rem]",
                    SIZES[size],
                    className,
                  )}
                  initial={{ opacity: 0, y: 28, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 18, scale: 0.985 }}
                  transition={{ type: "spring", stiffness: 420, damping: 36, mass: 0.9 }}
                >
                  {hideTitle ? <Dialog.Title className="sr-only">{title}</Dialog.Title> : null}
                  {!hideTitle || !hideClose ? (
                    <div className="flex items-start gap-4 px-5 pt-5 sm:px-6">
                      <div className="min-w-0 flex-1">
                        {hideTitle ? null : (
                          <Dialog.Title className="text-balance text-lg font-semibold tracking-tight">{title}</Dialog.Title>
                        )}
                        {description ? (
                          <Dialog.Description className="mt-1 text-pretty text-sm text-muted-foreground">{description}</Dialog.Description>
                        ) : null}
                      </div>
                      {hideClose ? null : (
                        <Dialog.Close
                          aria-label={closeLabel}
                          className="-mr-1.5 -mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40"
                        >
                          <X className="size-4" />
                        </Dialog.Close>
                      )}
                    </div>
                  ) : null}
                  {children ? <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6", bodyClassName)}>{children}</div> : null}
                  {footer ? (
                    <div className="flex flex-col-reverse gap-2 border-t bg-surface/60 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6 sm:pb-4">
                      {footer}
                    </div>
                  ) : null}
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        ) : null}
      </AnimatePresence>
    </Dialog.Root>
  );
}
