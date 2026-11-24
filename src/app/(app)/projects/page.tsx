import type { Metadata } from "next";
import { ProjectsIndex } from "@/components/pages/projects-index";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage() {
  return <ProjectsIndex />;
}
