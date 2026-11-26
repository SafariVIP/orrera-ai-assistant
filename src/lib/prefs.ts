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

export type UserPreferences = {
  theme: ThemePreference;
  defaultModel: string;
  customInstructions: string;
  language: string;
  webSearch: boolean;
  saveHistory: boolean;
  privacyPreferences: Record<string, boolean>;
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: "system",
  defaultModel: "",
  customInstructions: "",
  language: "en",
  webSearch: false,
  saveHistory: true,
  privacyPreferences: {},
};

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
export const languagePref = createPref<string>("language", "en", (raw) => (raw.length <= 35 ? raw : undefined), identity);
export const saveHistoryPref = createPref<boolean>(
  "save-history",
  true,
  (raw) => (raw === "1" ? true : raw === "0" ? false : undefined),
  (value) => (value ? "1" : "0"),
);

export type VoicePreferences = { autoPlay: boolean; voice: string; rate: number };
const DEFAULT_VOICE_PREFERENCES: VoicePreferences = { autoPlay: false, voice: "", rate: 1 };
export const voicePreferencesPref = createPref<VoicePreferences>(
  "voice-preferences",
  DEFAULT_VOICE_PREFERENCES,
  (raw) => {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== "object" || value === null) return undefined;
      const candidate = value as Partial<VoicePreferences>;
      return {
        autoPlay: candidate.autoPlay === true,
        voice: typeof candidate.voice === "string" ? candidate.voice.slice(0, 200) : "",
        rate: typeof candidate.rate === "number" && Number.isFinite(candidate.rate) ? Math.min(2, Math.max(0.5, candidate.rate)) : 1,
      };
    } catch {
      return undefined;
    }
  },
  (value) => JSON.stringify(value),
);

export function readUserPreferences(): UserPreferences {
  return {
    theme: themePref.get(),
    defaultModel: modelPref.get(),
    customInstructions: instructionsPref.get(),
    language: languagePref.get(),
    webSearch: webSearchPref.get(),
    saveHistory: saveHistoryPref.get(),
    privacyPreferences: {},
  };
}

export function applyUserPreferences(value: Partial<UserPreferences>) {
  if (value.theme === "light" || value.theme === "dark" || value.theme === "system") themePref.set(value.theme);
  if (typeof value.defaultModel === "string") modelPref.set(value.defaultModel);
  if (typeof value.customInstructions === "string") instructionsPref.set(value.customInstructions);
  if (typeof value.language === "string" && value.language.length <= 35) languagePref.set(value.language);
  if (typeof value.webSearch === "boolean") webSearchPref.set(value.webSearch);
  if (typeof value.saveHistory === "boolean") saveHistoryPref.set(value.saveHistory);
}

export function subscribeUserPreferences(listener: () => void): () => void {
  const stop = [themePref, modelPref, instructionsPref, languagePref, webSearchPref, saveHistoryPref].map((pref) => pref.subscribe(listener));
  return () => stop.forEach((unsubscribe) => unsubscribe());
}
