import { BRAND } from "@/config/brand";

/**
 * Small persisted preference store (localStorage), readable with
 * useSyncExternalStore. The first three keys are also read by the inline script
 * in src/lib/theme/theme-script.tsx so the page paints correctly before hydration.
 */
export type Pref<T> = {
  readonly key: string;
  get(): T;
  getServer(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
};

function createPref<T>(name: string, fallback: T, decode: (raw: string) => T | undefined, encode: (value: T) => string): Pref<T> {
  const key = `${BRAND.storageNamespace}:${name}`;
  let cache: T = fallback;
  let loaded = false;
  let listeningToStorage = false;
  const listeners = new Set<() => void>();

  const read = (): T => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        const value = decode(raw);
        if (value !== undefined) return value;
      }
    } catch {
      // storage unavailable
    }
    return fallback;
  };
  const emit = () => {
    for (const l of listeners) l();
  };

  return {
    key,
    getServer: () => fallback,
    get() {
      if (!loaded && typeof window !== "undefined") {
        cache = read();
        loaded = true;
      }
      return cache;
    },
    set(value) {
      cache = value;
      loaded = true;
      try {
        window.localStorage.setItem(key, encode(value));
      } catch {
        // keep the in-memory value
      }
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      if (!listeningToStorage && typeof window !== "undefined") {
        listeningToStorage = true;
        window.addEventListener("storage", (event) => {
          if (event.key !== key) return;
          cache = read();
          loaded = true;
          emit();
        });
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const oneOf =
  <V extends string>(allowed: readonly V[]) =>
  (raw: string): V | undefined =>
    allowed.find((a) => a === raw);
const identity = (v: string) => v;

export type ThemePreference = "light" | "dark" | "system";

export const themePref = createPref<ThemePreference>("theme", "system", oneOf(["light", "dark", "system"] as const), identity);
export const sidebarPref = createPref<"expanded" | "collapsed">("sidebar", "expanded", oneOf(["expanded", "collapsed"] as const), identity);
export const motionPref = createPref<"system" | "reduced">("motion", "system", oneOf(["system", "reduced"] as const), identity);

export const webSearchPref = createPref<boolean>(
  "websearch",
  false,
  (raw) => (raw === "1" ? true : raw === "0" ? false : undefined),
  (v) => (v ? "1" : "0"),
);
/** Empty string means "use the server default". */
export const modelPref = createPref<string>("model", "", (raw) => raw, identity);
export const instructionsPref = createPref<string>("instructions", "", (raw) => raw, identity);
