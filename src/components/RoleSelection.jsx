import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import Logo from "./Logo";
import ThemeToggle from "./ThemeToggle";
import { MotionSection } from "./MotionPrimitives";
import AuthFooter from "./AuthFooter";
export default function RoleSelection({ next = "/dashboard" }) {
  return (
    <div className="auth-page account-choice-page">
      <header className="page-gutter flex items-center justify-between py-5">
        <Link href="/" aria-label="OpenLearn home">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main id="main-content" className="account-choice-main">
        <Link href="/" className="account-choice-back">
          <ArrowLeft size={15} />
          Back to home
        </Link>
        <MotionSection
          className="account-choice-panel"
          aria-labelledby="account-choice-title"
        >
          <header className="account-choice-heading">
            <span className="eyebrow">Choose your account</span>
            <h1 id="account-choice-title">Welcome to OpenLearn.</h1>
            <p>
              A place to learn, share, and find your next step.
              <br className="account-choice-break" /> Choose how you’d like to
              sign in.
            </p>
          </header>
          <div className="account-choice-options">
            {[
              [
                "Student",
                GraduationCap,
                "Your learning space",
                "Find notes, prepare for exams, and keep your useful resources together.",
                "/student/login",
                "Continue as a student",
                "Sign in with your Google account",
              ],
              [
                "Administrator",
                ShieldCheck,
                "Your administration space",
                "Publish learning materials, support students, and manage your library.",
                "/admin/login",
                "Continue as an administrator",
                "For invited and approved staff",
              ],
            ].map(([role, Icon, title, description, href, action, note]) => (
              <Link
                key={role}
                className={`account-choice-option ${role === "Student" ? "account-choice-student" : ""}`}
                href={`${href}?next=${encodeURIComponent(next)}`}
                aria-label={action}
              >
                <span className="account-choice-icon">
                  <Icon size={25} strokeWidth={1.6} />
                </span>
                <div>
                  <h2>{role}</h2>
                  <p>{description}</p>
                  <span className="account-choice-continue">
                    {action}
                    <ArrowRight size={16} />
                  </span>
                  <small>{note}</small>
                </div>
              </Link>
            ))}
          </div>
          <p className="account-choice-support">
            New to the staff team? Use the link in your invitation email to
            create your profile. <Link href="/contact">Need a hand?</Link>
          </p>
        </MotionSection>
      </main>
      <AuthFooter />
    </div>
  );
}
