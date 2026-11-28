import Link from "next/link";
import {
  BookOpen,
  Bookmark,
  GraduationCap,
  Search,
  ShieldCheck,
  Sparkles,
  Check,
  LibraryBig,
  MessageCircle,
  Smartphone,
  Monitor,
  Wifi,
} from "lucide-react";
import Logo from "@/components/Logo";
import PublicNav from "@/components/PublicNav";
import PublicFooter from "@/components/PublicFooter";
import LearningStories from "@/components/LearningStories";
import LandingHero from "@/components/LandingHero";
import PlatformPreview from "@/components/PlatformPreview";
import { MotionSection } from "@/components/MotionPrimitives";
import { CyiperAvatar } from "@/components/CyiperAvatar";
import { InstallAppButton } from "@/components/PwaProvider";

export default function LandingPage() {
  return (
    <div className="landing-page multiplayer-inspired">
      <PublicNav />
      <main id="main-content">
        <LandingHero />
        <MotionSection
          id="platform-preview"
          className="page-gutter platform-showcase"
        >
          <div className="landing-section-intro text-center">
            <span className="eyebrow">Your learning, together</span>
            <h2>
              Good material.
              <br />
              <span className="text-brand">A place that makes sense.</span>
            </h2>
            <p className="mx-auto">
              A focused library for the resources you need now and the ideas you
              want to come back to.
            </p>
          </div>
          <PlatformPreview />
        </MotionSection>
        <LearningStories />
        <MotionSection id="resources" className="page-gutter learning-features">
          <div className="landing-section-intro text-center">
            <span className="eyebrow">A clearer path to understanding</span>
            <h2>
              Everything you need.
              <br />
              Room for your next question.
            </h2>
            <p className="mx-auto">
              Less searching through scattered files. More time with the ideas
              that matter.
            </p>
          </div>
          <div className="learning-feature-rows">
            {[
              [
                LibraryBig,
                "A library with a little structure",
                "Find notes, revision papers, assignments, documents, images, and learning links. Browse by subject, academic level, curriculum, grade, course, or topic.",
                "For learners",
              ],
              [
                Bookmark,
                "Make the useful things easy to find again",
                "Save resources for later, return to recently opened materials, and see notices from the people who support your learning.",
                "Your own space",
              ],
              [
                Search,
                "From a question to the right resource",
                "Search the catalogue or ask Cyiper to help you find material you can access. Open the relevant material and continue from there.",
                "With Cyiper",
              ],
              [
                ShieldCheck,
                "Thoughtful content, carefully shared",
                "Administrators prepare and organize resources before publishing them. Students get approved learning materials, while your team keeps control of content and access.",
                "For your institution",
              ],
            ].map(([Icon, title, copy, chip]) => (
              <article key={title}>
                <span className="learning-feature-icon">
                  <Icon size={23} strokeWidth={1.5} />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3>{title}</h3>
                    <span className="learning-feature-chip">{chip}</span>
                  </div>
                  <p>{copy}</p>
                </div>
              </article>
            ))}
          </div>
        </MotionSection>
        <MotionSection id="cyiper" className="page-gutter landing-ai">
          <div className="landing-ai-demo panel">
            <div className="flex items-center gap-2 border-b border-edge pb-4">
              <CyiperAvatar small />
              <span className="text-sm font-semibold">Cyiper</span>
              <span className="ml-auto text-xs text-muted">
                Platform assistant
              </span>
            </div>
            <p className="landing-demo-question">
              Where can I find the resources I saved?
            </p>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <CyiperAvatar small />
              Cyiper
            </div>
            <p className="landing-demo-answer">
              Open Saved resources in the top navigation. You will find the
              materials you have bookmarked there. To save something new, use
              the bookmark button on a resource card or its detail page.
            </p>
            <span className="landing-demo-source">
              <Bookmark size={13} />
              Saved resources
            </span>
            <p className="mt-4 text-xs text-muted">
              Illustrative platform support conversation
            </p>
          </div>
          <div className="landing-section-intro">
            <span className="eyebrow inline-flex items-center gap-2">
              <Sparkles size={15} />
              Your platform assistant
            </span>
            <h2>
              A little help.
              <br />A clearer way forward.
            </h2>
            <p>
              Need a hand with the platform? Cyiper helps you find resources,
              use the page you are on, and understand what you can do.
              Administrators can also get guidance on managing and publishing
              content.
            </p>
            <ul className="landing-checks">
              <li>
                <Check size={17} />
                Find resources available to your account
              </li>
              <li>
                <Check size={17} />
                Resource links you can open and explore
              </li>
              <li>
                <Check size={17} />
                Help that respects your access permissions
              </li>
            </ul>
            <Link href="/dashboard" className="btn btn-primary">
              Explore the platform with Cyiper
            </Link>
          </div>
        </MotionSection>
        <MotionSection id="how-it-works" className="page-gutter landing-how">
          <div className="landing-section-intro text-center">
            <span className="eyebrow">Keep learning simple</span>
            <h2>
              Come curious.
              <br />
              Find your next step.
            </h2>
          </div>
          <div className="landing-steps">
            {[
              [
                GraduationCap,
                "Make yourself at home",
                "Sign in with Google and choose the learning preferences that suit you.",
              ],
              [
                BookOpen,
                "Explore something useful",
                "Open a resource, follow an idea, and save the things you’ll want to revisit.",
              ],
              [
                MessageCircle,
                "Ask the next question",
                "Let Cyiper help you find your way around the platform and open the resource you need.",
              ],
            ].map(([Icon, title, copy]) => (
              <div key={title}>
                <Icon size={24} className="text-brand" strokeWidth={1.6} />
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
            ))}
          </div>
        </MotionSection>
        <MotionSection id="install" className="page-gutter learning-pwa">
          <div className="pwa-product-art" aria-hidden="true">
            <div className="pwa-desktop">
              <span>
                <Logo size={25} />
              </span>
              <div>
                <span />
                <span />
                <span />
              </div>
              <BookOpen size={36} strokeWidth={1.3} />
            </div>
            <div className="pwa-phone">
              <div />
              <Logo compact size={34} />
              <span>OpenLearn</span>
              <small>
                Your learning,
                <br />a little closer.
              </small>
            </div>
          </div>
          <div className="landing-section-intro">
            <span className="eyebrow">A space you can take with you</span>
            <h2>
              Make learning
              <br />
              feel at home.
            </h2>
            <p>
              Install OpenLearn on your phone or desktop. Open it from your home
              screen in its own focused window, and pick up your learning
              wherever you are.
            </p>
            <div className="pwa-benefits">
              <span>
                <Smartphone size={17} />
                Home screen access
              </span>
              <span>
                <Monitor size={17} />A focused app window
              </span>
              <span>
                <Wifi size={17} />
                Clear connection status
              </span>
            </div>
            <InstallAppButton
              className="btn btn-primary"
              label="Install OpenLearn"
            />
            <p className="pwa-connection-note">
              A connection keeps resources, saved changes, and Cyiper up to
              date.
            </p>
          </div>
        </MotionSection>
        <MotionSection className="page-gutter pb-20">
          <div className="learning-final">
            <span className="eyebrow">Ready when you are</span>
            <h2>
              Your next discovery
              <br />
              starts with a little curiosity.
            </h2>
            <p>
              A thoughtful space for learning materials, useful resources, and
              clearer understanding.
            </p>
            <Link href="/dashboard" className="btn btn-primary">
              Access E-Learning Platform
            </Link>
          </div>
        </MotionSection>
      </main>
      <PublicFooter />
    </div>
  );
}
