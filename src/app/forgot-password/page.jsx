import { Suspense } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import PasswordRecovery from "@/components/PasswordRecovery";
export const metadata = { title: "Password recovery" };
export default function ForgotPasswordPage() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12"
    >
      <Link href="/" className="mb-10">
        <Logo />
      </Link>
      <Suspense fallback={<p>Loading…</p>}>
        <PasswordRecovery />
      </Suspense>
    </main>
  );
}
