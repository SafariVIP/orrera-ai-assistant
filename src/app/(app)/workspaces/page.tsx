import Link from "next/link";
import { AudioLines, Code, FileSpreadsheet, GraduationCap, Lightbulb, PenLine, Sigma, Sparkles } from "@/components/icons";
import { PageShell } from "@/components/pages/page-shell";

const workspaces = [
  { id: "voice", title: "Voice studio", icon: AudioLines, color: "text-jade", description: "Speak live with Orrera, or edit a browser transcript before sending it to chat." },
  { id: "code", title: "Coding", icon: Code, color: "text-sky-600", description: "Write, explain, debug, refactor, and preview code in a sandbox." },
  { id: "data", title: "Data analysis", icon: FileSpreadsheet, color: "text-emerald-600", description: "Inspect CSV and Excel files, clean rows, calculate summaries, and chart results." },
  { id: "writing", title: "Writing", icon: PenLine, color: "text-amber-600", description: "Draft and polish essays, articles, reports, emails, and translations." },
  { id: "learning", title: "Learning", icon: GraduationCap, color: "text-violet-600", description: "Get step-by-step tutoring, practice questions, and interactive quizzes." },
  { id: "math", title: "Mathematics", icon: Sigma, color: "text-rose-600", description: "Work through problems, verify calculations, and graph functions." },
  { id: "creative", title: "Creative", icon: Lightbulb, color: "text-orange-600", description: "Brainstorm, develop stories, shape outlines, and refine ideas." },
] as const;

export default function WorkspacesIndexPage() {
  return (
    <PageShell title="AI workspaces" description="Focused tools for making, learning, analyzing, and creating with Orrera." actions={<Sparkles className="mb-1 size-5 text-jade" />}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {workspaces.map(({ id, title, icon: Icon, color, description }) => (
          <Link key={id} href={id === "voice" ? "/voice" : `/workspaces/${id}`} className="group rounded-3xl border bg-card/70 p-5 transition hover:-translate-y-0.5 hover:border-jade-fill/35 hover:bg-card hover:shadow-pop focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
            <span className="flex size-11 items-center justify-center rounded-2xl border bg-background shadow-sm"><Icon className={`size-5 ${color}`} /></span>
            <h2 className="mt-5 text-lg font-medium tracking-tight group-hover:text-jade">{title}</h2>
            <p className="mt-1.5 min-h-12 text-sm leading-relaxed text-muted-foreground">{description}</p>
            <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground group-hover:text-foreground">Open workspace <span aria-hidden="true">↗</span></span>
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
