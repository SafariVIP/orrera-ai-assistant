import type { Metadata } from "next";

export const metadata: Metadata = { title: "Chat" };

/** Placeholder for the chat workspace (Part 2). */
export default function ChatPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-xl font-semibold">Chat</h1>
      <p className="mt-2 text-sm text-muted-foreground">The chat workspace is built in Part 2.</p>
    </main>
  );
}
