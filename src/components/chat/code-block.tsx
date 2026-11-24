"use client";

import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { useMemo } from "react";
import { Bookmark, BookmarkCheck, Check, Copy } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { codeSaveKey } from "@/lib/chat/ids";
import { chatStore } from "@/lib/chat/store";
import { useChatStore } from "@/lib/chat/use-chat-store";
import { useCopy } from "@/lib/ui/use-copy";
import { cn } from "@/lib/utils";

// A deliberately small set keeps the bundle light; unknown languages render as plain text.
const LANGUAGES = { bash, cpp, csharp, css, diff, go, java, javascript, json, markdown, python, rust, sql, typescript, xml, yaml };
for (const [name, definition] of Object.entries(LANGUAGES)) {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, definition);
}

/** Returns highlight.js HTML (already escaped), or null for unknown languages. */
function highlight(code: string, language?: string): string | null {
  if (!language || !hljs.getLanguage(language)) return null;
  try {
    return hljs.highlight(code, { language, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
}

export function CodeBlock({
  code,
  language,
  messageId,
  conversationId,
}: {
  code: string;
  language?: string;
  messageId: string;
  conversationId?: string;
}) {
  const html = useMemo(() => highlight(code, language), [code, language]);
  const key = codeSaveKey(messageId, code);
  const saved = useChatStore((s) => s.saved.some((item) => item.key === key));
  const { copied, copy } = useCopy();

  const onCopy = async () => {
    if (!(await copy(code))) toast("Couldn't copy to the clipboard", "error");
  };
  const onSave = () => {
    const nowSaved = chatStore.toggleSaved({
      key,
      kind: "code",
      title: `${language ?? "Text"} snippet`,
      content: code,
      ...(language ? { language } : {}),
      ...(conversationId ? { conversationId } : {}),
    });
    toast(nowSaved ? "Saved to your library" : "Removed from your library", "success");
  };

  return (
    <div className="my-4 overflow-hidden rounded-2xl border bg-code text-left">
      <div className="flex items-center gap-1 border-b bg-surface/60 py-1 pl-4 pr-1.5">
        <span className="flex-1 truncate font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{language ?? "text"}</span>
        <Tooltip label={saved ? "Remove from library" : "Save to library"}>
          <Button variant="ghost" size="icon-sm" aria-label={saved ? "Remove from library" : "Save to library"} aria-pressed={saved} onClick={onSave}>
            {saved ? <BookmarkCheck className="text-jade" /> : <Bookmark />}
          </Button>
        </Tooltip>
        <Button variant="ghost" size="sm" onClick={onCopy} aria-label="Copy code">
          {copied ? <Check className="text-success" /> : <Copy />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      {/* tabIndex lets keyboard users scroll long lines */}
      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[13px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset">
        <code
          className={cn("hljs", language && `language-${language}`)}
          {...(html ? { dangerouslySetInnerHTML: { __html: html } } : { children: code })}
        />
      </pre>
    </div>
  );
}
