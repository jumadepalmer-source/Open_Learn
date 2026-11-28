import Link from "next/link";
import { BookOpen, MessageSquare, ShieldCheck } from "lucide-react";
import PublicPage from "@/components/PublicPage";
import ContactForm from "@/components/ContactForm";
export const metadata = {
  title: "Contact us",
  description: "Get help with OpenLearn, your account, or a learning resource.",
};
export default function ContactPage() {
  return (
    <PublicPage
      eyebrow="We’re here to help"
      title="Let’s make things a little clearer."
      description="A question about your account, a resource, or the platform? Send a message to the people behind your learning space."
    >
      <div className="contact-page-grid">
        <ContactForm />
        <aside className="contact-help">
          <h2>A good place to start</h2>
          {[
            [
              BookOpen,
              "A learning resource",
              "For an issue with a particular resource, use Share feedback on its page so your administrator has the right context.",
              "/dashboard/library",
              "Open the library",
            ],
            [
              MessageSquare,
              "Finding your way",
              "Cyiper can help you find resources, use saved items, and understand the page you’re on.",
              "/dashboard",
              "Open your learning space",
            ],
            [
              ShieldCheck,
              "Your information",
              "Use the form to ask about your information or request a correction. Choose Privacy request as your subject.",
              "/privacy",
              "Read the privacy notice",
            ],
          ].map(([Icon, title, copy, href, label]) => (
            <section key={title}>
              <span>
                <Icon size={21} strokeWidth={1.6} />
              </span>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
                <Link href={href}>{label}</Link>
              </div>
            </section>
          ))}
        </aside>
      </div>
    </PublicPage>
  );
}
