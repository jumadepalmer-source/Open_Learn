import Link from "next/link";
import PublicPage from "@/components/PublicPage";
export const metadata = { title: "Privacy notice" };
export default function PrivacyPage() {
  return (
    <PublicPage
      eyebrow="Your information"
      title="Privacy, in plain language."
      description="This notice explains the information OpenLearn uses to provide your account, learning library, and platform assistance."
    >
      <article className="policy-content panel">
        <p className="policy-date">Last updated: 28 November 2026</p>
        <section>
          <h2>Account information</h2>
          <p>
            Student sign-in uses Google. We receive your Google account
            identifier, name, verified email address, and profile image when you
            choose to sign in. Staff accounts use an email address and a
            securely hashed password. Your profile may also contain learning
            preferences that you choose to provide.
          </p>
          <p>
            Staff may optionally upload a profile photo when accepting an
            invitation or updating their profile. We resize the image, remove
            its original metadata, and store it in private
            application-controlled storage. The photo is available to its owner
            and authorized staff who review that profile.
          </p>
        </section>
        <section>
          <h2>Using the learning platform</h2>
          <p>
            We store saved resources, recently opened materials, downloads, and
            feedback to support the platform’s features. Authorized staff can
            review relevant feedback and administrative activity. Super
            administrators manage accounts and public contact requests.
          </p>
          <p>
            Cyiper conversations are temporary. They stay in server memory for
            your current sign-in session, expire after 30 minutes of inactivity,
            and are cleared when you sign out. They are not stored as permanent
            database transcripts. Educational documents and their search index
            remain stored so the library can keep working.
          </p>
        </section>
        <section>
          <h2>Cyiper and AI processing</h2>
          <p>
            Your questions, conversation context, and a limited selection of
            resources you are permitted to access are sent to the configured
            Gemini service to produce assistant replies. Do not include
            passwords, payment information, or other sensitive account details
            in your messages. Google’s handling of its services is described in
            its{" "}
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
            >
              Privacy Policy
            </a>{" "}
            and the{" "}
            <a
              href="https://ai.google.dev/gemini-api/terms"
              target="_blank"
              rel="noopener noreferrer"
            >
              Gemini API terms
            </a>
            .
          </p>
        </section>
        <section>
          <h2>Contact messages and email updates</h2>
          <p>
            The contact form collects your name, email address, subject, and
            message. Messages are stored in the platform so a super
            administrator can review and respond to your request. Please include
            only information needed to explain the issue.
          </p>
          <p>
            When email delivery is configured, contact requests can generate a
            receipt and an administrator notification. New-resource emails are
            optional and disabled by default. Students can enable or disable
            them in their profile. Delivery records are kept to retry failed
            messages and show administrators the delivery status.
          </p>
        </section>
        <section>
          <h2>Cookies and device storage</h2>
          <p>
            OpenLearn uses session and sign-in cookies to authenticate accounts
            and verify Google sign-in attempts. Your theme preference and
            dismissal of the installation suggestion are stored on your device.
            Google may use its own sign-in settings during authentication.
          </p>
          <p>
            The PWA caches public app assets and an offline page. Authenticated
            pages, API responses, and resource attachments are excluded from the
            service worker’s offline cache.
          </p>
        </section>
        <section>
          <h2>Hosting and access</h2>
          <p>
            Account and platform records are stored in PostgreSQL. Uploaded
            resource attachments use private application-controlled storage.
            Access to account and administrative features is checked on the
            server. Third-party hosting and authentication services process the
            information needed to deliver their services.
          </p>
        </section>
        <section>
          <h2>Your choices and requests</h2>
          <p>
            You can update your profile, remove saved resources, delete your
            assistant conversations, and sign out from the platform. For
            questions about information held about you, or to request access,
            correction, or deletion, <Link href="/contact">contact us</Link> and
            choose Privacy request. Administrators review these requests;
            signing out or uninstalling the app does not itself delete your
            account records.
          </p>
          <p>
            You can delete your own feedback from the feedback page. This also
            removes the response attached to that feedback. Authorized staff may
            moderate feedback within their assigned permissions. Administrative
            audit records identify the removal without retaining a copy of the
            deleted feedback message.
          </p>
        </section>
        <section>
          <h2>Supporting OpenLearn</h2>
          <p>
            The Buy Me a Coffee link opens an external website in a new tab.
            That provider handles information you choose to share there under
            its own privacy notice. Opening the link does not create a payment
            record in OpenLearn. The current default link opens the provider’s
            main website until our personal support page is added.
          </p>
        </section>
        <section>
          <h2>Updates to this notice</h2>
          <p>
            This page will be updated when the platform’s information practices
            change. The date above identifies the current version. You can ask
            about this notice through the{" "}
            <Link href="/contact">contact page</Link>.
          </p>
        </section>
      </article>
    </PublicPage>
  );
}
