import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-6">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link href="/" className="text-sm underline underline-offset-4">Go home</Link>
    </main>
  );
}
