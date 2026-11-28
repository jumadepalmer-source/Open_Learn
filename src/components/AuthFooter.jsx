import Link from "next/link";
export default function AuthFooter() {
  return (
    <footer className="auth-footer">
      <p>OpenLearn · A little learning, every day.</p>
      <nav aria-label="Platform information">
        <Link href="/about">About us</Link>
        <Link href="/contact">Contact us</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
      </nav>
    </footer>
  );
}
