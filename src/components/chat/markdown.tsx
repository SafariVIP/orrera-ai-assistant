"use client";

import {
  Children,
  createContext,
  isValidElement,
  memo,
  useContext,
  useMemo,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import type { Pluggable } from "unified";
import { cn } from "@/lib/utils";
import { CodeBlock } from "./code-block";

type MarkdownContextValue = { messageId: string; conversationId?: string };
const MarkdownContext = createContext<MarkdownContextValue>({ messageId: "" });

function nodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  return "";
}

/** react-markdown also passes the hast `node`; we ignore it. */
type NodeProp = { node?: unknown };

function Pre({ children }: ComponentPropsWithoutRef<"pre"> & NodeProp) {
  const ctx = useContext(MarkdownContext);
  const child = Children.toArray(children)[0];
  if (isValidElement<{ className?: string; children?: ReactNode }>(child)) {
    const language = /language-([\w+#-]+)/.exec(child.props.className ?? "")?.[1];
    const code = nodeText(child.props.children).replace(/\n$/, "");
    return <CodeBlock code={code} language={language} messageId={ctx.messageId} conversationId={ctx.conversationId} />;
  }
  return <pre>{children}</pre>;
}

function Anchor({ href, children }: ComponentPropsWithoutRef<"a"> & NodeProp) {
  const external = typeof href === "string" && /^https?:\/\//i.test(href);
  return (
    <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {children}
    </a>
  );
}

function Table({ children }: ComponentPropsWithoutRef<"table"> & NodeProp) {
  return (
    <div className="table-wrap">
      <table>{children}</table>
    </div>
  );
}

const components = { pre: Pre, a: Anchor, table: Table };
const remarkPlugins = [remarkGfm, remarkMath];
const rehypePlugins: Pluggable[] = [[rehypeKatex, { throwOnError: false, strict: "ignore" }]];

/**
 * Renders assistant Markdown (GitHub flavoured). react-markdown never renders raw HTML
 * and sanitises URLs by default, so model output cannot inject markup.
 */
export const MarkdownContent = memo(function MarkdownContent({
  text,
  messageId,
  conversationId,
  streaming = false,
}: {
  text: string;
  messageId: string;
  conversationId?: string;
  streaming?: boolean;
}) {
  const value = useMemo(() => ({ messageId, conversationId }), [messageId, conversationId]);
  return (
    <MarkdownContext.Provider value={value}>
      <div className={cn("prose-chat", streaming && "stream-caret")}>
        <Markdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
          {text}
        </Markdown>
      </div>
    </MarkdownContext.Provider>
  );
});
