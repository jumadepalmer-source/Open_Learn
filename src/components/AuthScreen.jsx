import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { currentUser } from "@backend/lib/auth";
import { googleConfigured } from "@backend/lib/google-auth";
import { safeNext } from "@backend/lib/validation";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import LoginForm from "@/components/LoginForm";
import { MotionSection } from "@/components/MotionPrimitives";
import AuthFooter from "./AuthFooter";
export default async function AuthScreen({ mode = "student", next }) {
  if (await currentUser()) redirect(safeNext(next));
  return (
    <div className="auth-page auth-modern auth-simple">
      <header className="page-gutter flex items-center justify-end py-5">
        <ThemeToggle />
      </header>
      <main id="main-content" className="auth-main page-gutter">
        <MotionSection className="auth-form">
          <Link
            href="/"
            className="auth-form-brand"
            aria-label="OpenLearn home"
          >
            <Logo size={40} />
          </Link>
          <Link
            href="/login"
            className="mb-7 inline-block text-sm font-semibold text-brand"
          >
            Back to account selection
          </Link>
          <Suspense fallback={<p>Loading sign in…</p>}>
            <LoginForm mode={mode} googleConfigured={googleConfigured()} />
          </Suspense>
        </MotionSection>
      </main>
      <AuthFooter />
    </div>
  );
}
