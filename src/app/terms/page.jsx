import Link from "next/link";
import PublicPage from "@/components/PublicPage";
export const metadata = { title: "Terms & conditions" };
export default function TermsPage() {
  return (
    <PublicPage
      eyebrow="Using OpenLearn"
      title="A shared space. A little consideration."
      description="These terms describe how to use the learning platform, its resources, and Cyiper responsibly."
    >
      <article className="policy-content panel">
        <p className="policy-date">Last updated: 27 November 2026</p>
        <section>
          <h2>Your account</h2>
          <p>
            Use your own Google account for student access. Administrators
            receive dedicated staff accounts. Keep account credentials private,
            provide accurate profile information, and tell an administrator if
            you suspect that someone else is using your account.
          </p>
        </section>
        <section>
          <h2>Learning materials</h2>
          <p>
            Resources are provided for educational use. Access and download
            options depend on their publication settings and your account
            permissions. Respect the rights of authors and any instructions
            included with a resource. Upload only material that you have
            permission to share.
          </p>
        </section>
        <section>
          <h2>Responsible use</h2>
          <p>
            Use the platform respectfully. Do not attempt to access another
            person’s private information, bypass permissions, distribute harmful
            files, impersonate others, or disrupt the service. Staff are
            responsible for reviewing content and choosing its publication
            settings before making it available to learners.
          </p>
        </section>
        <section>
          <h2>Cyiper assistance</h2>
          <p>
            Cyiper helps with resource discovery, navigation, and platform
            workflows. AI responses can contain mistakes. Check the linked
            resources and relevant administrator guidance before relying on an
            answer. Cyiper does not award grades or replace an educator, and it
            cannot grant permissions or make administrative changes for you.
          </p>
        </section>
        <section>
          <h2>Feedback and contact</h2>
          <p>
            Report problems with learning materials through the resource’s
            feedback action. For account issues, privacy requests, or other
            questions, use the <Link href="/contact">Contact us</Link> page.
            Keep messages relevant and avoid including passwords or unnecessary
            sensitive details.
          </p>
        </section>
        <section>
          <h2>Availability and account access</h2>
          <p>
            Access may be interrupted by maintenance, connectivity, or
            third-party service availability. A network connection is needed for
            private resources and assistant conversations. Administrators may
            restrict accounts or remove resources when necessary to manage the
            platform or address misuse.
          </p>
        </section>
        <section>
          <h2>Your information</h2>
          <p>
            Read the <Link href="/privacy">Privacy notice</Link> to understand
            how account information, resource activity, contact messages, and
            assistant conversations are handled.
          </p>
        </section>
        <section>
          <h2>Questions and updates</h2>
          <p>
            The current terms are available on this page. If you have a question
            about these terms or a change to the platform,{" "}
            <Link href="/contact">get in touch</Link>.
          </p>
        </section>
      </article>
    </PublicPage>
  );
}
