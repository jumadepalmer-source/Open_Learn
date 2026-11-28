import Link from "next/link";
import Logo from "./Logo";
import { InstallAppButton } from "./PwaProvider";

export default function PublicFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner page-gutter">
        <div>
          <Link href="/" aria-label="OpenLearn home">
            <Logo size={30} />
          </Link>
          <p>A little learning, every day.</p>
        </div>
        <nav aria-label="Footer navigation">
          <Link href="/about">About us</Link>
          <Link href="/contact">Contact us</Link>
          <Link href="/terms">Terms & conditions</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
        <div className="site-footer-actions">
          <InstallAppButton
            className="footer-install-button"
            label="Install the app"
          />
          <Link href="/admin/login">Administrator sign-in</Link>
        </div>
      </div>
      <div className="site-footer-bottom page-gutter">
        <span>© {new Date().getFullYear()} OpenLearn</span>
        <span>Your resources. Your next discovery.</span>
      </div>
    </footer>
  );
}
