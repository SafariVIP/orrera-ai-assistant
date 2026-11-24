import type { Metadata } from "next";
import { ExplorePage } from "@/components/pages/explore-page";

export const metadata: Metadata = { title: "Explore" };

export default function Page() {
  return <ExplorePage />;
}
