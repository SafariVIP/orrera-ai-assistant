import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">Gemini Assistant</h1>
      <p className="text-muted-foreground text-pretty">
        Foundation build. Chat, files, code and analytics arrive in later phases.
      </p>
      <div className="flex gap-3">
        <Button asChild>
          <Link href="/chat">Open chat</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/api/health">Health check</Link>
        </Button>
      </div>
    </main>
  );
}
