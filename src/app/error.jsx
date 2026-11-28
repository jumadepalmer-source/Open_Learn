"use client";
import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
export default function ErrorPage({ reset }) {
  const toast = useToast();
  useEffect(() => {
    toast.error("This page couldn’t load. Please try again.");
  }, [toast]);
  return (
    <main
      id="main-content"
      className="flex min-h-[65dvh] flex-col items-center justify-center px-6 text-center"
    >
      <RefreshCw size={34} className="mb-5 text-brand" />
      <h1 className="text-2xl">Something interrupted this page.</h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-muted">
        Please try again. Your saved learning resources are still associated
        with your account.
      </p>
      <button className="btn btn-primary mt-6" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
