"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { CircleAlert, CircleCheck, Download, Info, Layers, LogIn, LogOut, Monitor, Moon, SlidersHorizontal, Sun, Trash2, User, type IconComponent } from "@/components/icons";
import { signOut } from "@/components/shell/user-menu";
import { useShellData, useShellUi } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { BRAND } from "@/config/brand";
import { chatStore } from "@/lib/chat/store";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { instructionsPref, modelPref, motionPref, type ThemePreference } from "@/lib/prefs";
import { useTheme } from "@/lib/theme/use-theme";
import { downloadText, safeFilename } from "@/lib/ui/download";
import { usePref } from "@/lib/use-pref";
import { cn } from "@/lib/utils";
import { PageShell } from "./page-shell";

const INSTRUCTIONS_MAX = 3000;

type SectionId = "appearance" | "personalization" | "data" | "account" | "about";
const SECTIONS: { id: SectionId; label: string; icon: IconComponent }[] = [
  { id: "appearance", label: "Appearance", icon: Sun },
  { id: "personalization", label: "Personalization", icon: SlidersHorizontal },
  { id: "data", label: "Data", icon: Layers },
  { id: "account", label: "Account", icon: User },
  { id: "about", label: "About", icon: Info },
];

function Row({ title, description, children, stacked }: { title: string; description?: string; children: ReactNode; stacked?: boolean }) {
  return (
    <div className={cn("flex gap-4 py-5", stacked ? "flex-col" : "flex-col sm:flex-row sm:items-center sm:justify-between")}>
      <div className="min-w-0 sm:max-w-sm">
        <h3 className="text-sm font-medium">{title}</h3>
        {description ? <p className="mt-1 text-pretty text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className={cn("shrink-0", stacked && "w-full")}>{children}</div>
    </div>
  );
}

function AppearancePanel() {
  const { theme, setTheme } = useTheme();
  const motion = usePref(motionPref);
  const switchId = useId();
  return (
    <div className="divide-y">
      <Row title="Theme" description="Light is warm paper, dark is deep charcoal. System follows your device.">
        <Segmented<ThemePreference>
          label="Theme"
          value={theme}
          onChange={(next) => setTheme(next)}
          options={[
            { value: "light", label: "Light", icon: Sun },
            { value: "dark", label: "Dark", icon: Moon },
            { value: "system", label: "System", icon: Monitor },
          ]}
        />
      </Row>
      <Row title="Reduce motion" description="Stops the drifting background and shortens transitions. Your device's reduced-motion setting is always respected.">
        <Switch id={switchId} aria-label="Reduce motion" checked={motion === "reduced"} onCheckedChange={(on) => motionPref.set(on ? "reduced" : "system")} />
      </Row>
    </div>
  );
}

function PersonalizationPanel() {
  const { models } = useShellData();
  const savedModel = usePref(modelPref);
  const saved = usePref(instructionsPref);
  const [draft, setDraft] = useState<string | null>(null);
  const textId = useId();
  const text = draft ?? saved;
  const dirty = draft !== null && draft !== saved;
  const currentModel = models.some((m) => m.id === savedModel) ? savedModel : (models[0]?.id ?? "");

  return (
    <div className="divide-y">
      <Row title="Default model" description="Used for new chats. You can still switch models from the composer at any time.">
        {models.length > 0 ? (
          <Segmented<string>
            label="Default model"
            value={currentModel}
            onChange={(id) => modelPref.set(id)}
            options={models.map((m) => ({ value: m.id, label: m.label }))}
          />
        ) : null}
      </Row>
      <Row
        stacked
        title="Custom instructions"
        description="Tell the assistant about yourself and how you like answers. This is sent with every message as part of the system instruction."
      >
        <label htmlFor={textId} className="sr-only">
          Custom instructions
        </label>
        <Textarea
          id={textId}
          rows={6}
          value={text}
          maxLength={INSTRUCTIONS_MAX}
          placeholder="e.g. I'm a product designer. Keep answers concise and use plain language."
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-xs tabular-nums text-muted-foreground">
            {text.length.toLocaleString("en-US")} / {INSTRUCTIONS_MAX.toLocaleString("en-US")}
          </span>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!text}
              onClick={() => {
                instructionsPref.set("");
                setDraft(null);
                toast("Custom instructions cleared");
              }}
            >
              Clear
            </Button>
            <Button
              size="sm"
              disabled={!dirty}
              onClick={() => {
                instructionsPref.set(text.trim());
                setDraft(null);
                toast("Custom instructions saved", "success");
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Row>
    </div>
  );
}

function DataPanel() {
  const conversations = useChatStore((s) => s.conversations.length);
  const projects = useChatStore((s) => s.projects.length);
  const saved = useChatStore((s) => s.saved.length);
  const hasSamples = useChatStore((s) => s.conversations.some((c) => c.sample) || s.projects.some((p) => p.sample) || s.saved.some((i) => i.sample));
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="divide-y">
      <Row title="Where your data lives" description="During this development phase conversations, projects and saved items are stored in this browser only. Clearing site data removes them.">
        <p className="text-sm tabular-nums text-muted-foreground">
          {conversations} chats · {projects} projects · {saved} saved
        </p>
      </Row>
      <Row title="Export" description="Download everything as a JSON file.">
        <Button variant="outline" onClick={() => downloadText(`${safeFilename(BRAND.name)}-export.json`, chatStore.exportJson(), "application/json")}>
          <Download /> Export data
        </Button>
      </Row>
      {hasSamples ? (
        <Row title="Sample data" description="Hand-written conversations, projects and saved items used to review the interface.">
          <Button
            variant="outline"
            onClick={() => {
              chatStore.clearSamples();
              toast("Sample data removed", "success");
            }}
          >
            Remove samples
          </Button>
        </Row>
      ) : null}
      <Row title="Delete everything" description="Permanently removes all conversations, projects and saved items from this browser.">
        <Button variant="destructive" onClick={() => setConfirming(true)}>
          <Trash2 /> Delete all data
        </Button>
      </Row>
      <Modal
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete all data?"
        description="This removes every conversation, project and saved item from this browser. It can't be undone."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                chatStore.deleteAll();
                setConfirming(false);
                toast("All data deleted");
              }}
            >
              Delete all
            </Button>
          </>
        }
      />
    </div>
  );
}

function StatusLine({ ok, label, okText, badText }: { ok: boolean; label: string; okText: string; badText: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <span>{label}</span>
      <span className={cn("inline-flex items-center gap-1.5", ok ? "text-success" : "text-amber")}>
        {ok ? <CircleCheck className="size-4" /> : <CircleAlert className="size-4" />}
        {ok ? okText : badText}
      </span>
    </li>
  );
}

function AccountPanel() {
  const { user, status } = useShellData();
  const router = useRouter();
  return (
    <div className="divide-y">
      <Row title={user.name} description={user.preview ? "UI preview mode: you are not signed in." : (user.email ?? undefined)}>
        {user.preview ? (
          <Button variant="outline" onClick={() => router.push("/login")}>
            <LogIn /> Sign in
          </Button>
        ) : (
          <Button variant="outline" onClick={signOut}>
            <LogOut /> Sign out
          </Button>
        )}
      </Row>
      <div className="py-5">
        <h3 className="text-sm font-medium">Services</h3>
        <ul className="mt-2 divide-y rounded-2xl border bg-card/60 px-4">
          <StatusLine ok={status.supabase} label="Supabase (sign-in and data)" okText="Configured" badText="Not configured" />
          <StatusLine ok={status.gemini} label="Gemini (replies)" okText="Configured" badText="Not configured" />
          <StatusLine ok={!status.preview} label="UI preview mode" okText="Off" badText="On (development only)" />
        </ul>
      </div>
    </div>
  );
}

function AboutPanel() {
  const ui = useShellUi();
  return (
    <div className="divide-y">
      <div className="flex items-center gap-4 py-5">
        <BrandMark size={52} state="idle" interactive title={BRAND.name} />
        <div className="min-w-0">
          <p className="font-display text-3xl leading-none tracking-tight">{BRAND.name}</p>
          <p className="mt-1.5 text-sm text-muted-foreground">{BRAND.tagline}</p>
        </div>
      </div>
      <Row title="Product name" description="The name is a placeholder. Change it in src/config/brand.ts and the whole interface follows.">
        <span className="rounded-lg bg-muted px-2.5 py-1 font-mono text-xs text-muted-foreground">BRAND.name</span>
      </Row>
      <Row title="Keyboard shortcuts" description="Search, new chat and sidebar shortcuts.">
        <Button variant="outline" onClick={() => ui.setShortcutsOpen(true)}>
          View shortcuts
        </Button>
      </Row>
    </div>
  );
}

export function SettingsPage() {
  const [section, setSection] = useState<SectionId>("appearance");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const baseId = useId();

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = SECTIONS.findIndex((s) => s.id === section);
    let next = index;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % SECTIONS.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + SECTIONS.length) % SECTIONS.length;
    else if (event.key === "Home") next = 0;
    else next = SECTIONS.length - 1;
    const target = SECTIONS[next];
    if (!target) return;
    setSection(target.id);
    tabs.current[next]?.focus();
  };

  return (
    <PageShell title="Settings" description="Make the workspace yours." width="medium">
      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        <div
          role="tablist"
          aria-label="Settings sections"
          aria-orientation="vertical"
          onKeyDown={onKeyDown}
          className="scrollbar-none -mx-4 flex shrink-0 gap-1 overflow-x-auto px-4 md:mx-0 md:w-48 md:flex-col md:overflow-visible md:px-0"
        >
          {SECTIONS.map((s, i) => {
            const Icon = s.icon;
            const selected = s.id === section;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={`${baseId}-tab-${s.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`${baseId}-panel-${s.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setSection(s.id)}
                className={cn(
                  "flex h-11 shrink-0 items-center gap-2.5 rounded-xl px-3.5 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40 md:h-10",
                  selected ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <Icon className="size-[18px]" />
                {s.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel-${section}`}
          aria-labelledby={`${baseId}-tab-${section}`}
          tabIndex={0}
          className="min-w-0 flex-1 rounded-3xl border bg-card/70 px-5 shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:px-6"
        >
          {section === "appearance" ? <AppearancePanel /> : null}
          {section === "personalization" ? <PersonalizationPanel /> : null}
          {section === "data" ? <DataPanel /> : null}
          {section === "account" ? <AccountPanel /> : null}
          {section === "about" ? <AboutPanel /> : null}
        </div>
      </div>
    </PageShell>
  );
}
