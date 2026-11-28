import Link from "next/link";
import InvitationProfile from "@/components/InvitationProfile";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import AuthFooter from "@/components/AuthFooter";
export const metadata = {
  title: "Your administrator invitation",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function Page({ params }) {
  const { token } = await params;
  return (
    <div className="auth-page">
      <header className="page-gutter flex items-center justify-between py-5">
        <Link href="/" aria-label="OpenLearn home">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main id="main-content" className="invitation-profile-main page-gutter">
        <InvitationProfile token={token} />
      </main>
      <AuthFooter />
    </div>
  );
}
