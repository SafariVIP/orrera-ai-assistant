export const FOCUS_COMPOSER_EVENT = "app:focus-composer";

/** Asks the composer (if mounted) to take focus, e.g. after "New chat". */
export function focusComposer() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FOCUS_COMPOSER_EVENT));
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
