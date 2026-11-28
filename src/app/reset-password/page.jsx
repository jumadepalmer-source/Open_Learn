import { Suspense } from "react";
import Link from "next/link";
import Logo from "@/components/Logo";
import PasswordRecovery from "@/components/PasswordRecovery";
export const metadata = { title: "Choose a new password" };
export default function ResetPasswordPage() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12"
    >
      <Link href="/" className="mb-10">
        <Logo />
      </Link>
      <Suspense fallback={<p>Loading…</p>}>
        <PasswordRecovery reset />
      </Suspense>
    </main>
  );
}
