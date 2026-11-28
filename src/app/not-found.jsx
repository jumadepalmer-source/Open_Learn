import Link from "next/link";
import { BookOpen } from "lucide-react";
export default function NotFound() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-6 py-10 text-center"
    >
      <BookOpen size={40} className="mb-6 text-brand" />
      <h1 className="text-3xl">A little off the learning path.</h1>
      <p className="mt-4 text-base leading-8 text-muted">
        This page could not be found. Your learning library is a good place to
        start again.
      </p>
      <Link href="/dashboard" className="btn btn-primary mt-7">
        Back to your dashboard
      </Link>
    </main>
  );
}
