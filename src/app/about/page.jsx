import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  GraduationCap,
  Heart,
  Library,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import PublicPage from "@/components/PublicPage";
import { MotionSection } from "@/components/MotionPrimitives";
import { CyiperAvatar } from "@/components/CyiperAvatar";
import BrandMark from "@/components/BrandMark";
export const metadata = {
  title: "About us",
  description:
    "Meet OpenLearn’s founder, John Kamwele Mutinda, and discover why we’re building a more thoughtful home for learning resources.",
};
const scholar = "https://scholar.google.com/citations?user=-p96WdkAAAAJ&hl=en";
const linkedin =
  "https://www.linkedin.com/in/john-mutinda-phd-candidate-7b8a2b137/";
const research = [
  {
    title:
      "Enhancing financial market prediction through multi-stage signal decomposition and hybrid machine learning",
    journal: "Expert Systems with Applications · 2026",
    href: "https://doi.org/10.1016/j.eswa.2026.132670",
    copy: "Research with Li Yong on combining statistical methods and machine learning to study complex financial time series.",
  },
  {
    title:
      "Stock Market Index Prediction Using CEEMDAN-LSTM-BPNN-Decomposition Ensemble Model",
    journal: "Journal of Applied Mathematics · 2025",
    href: "https://doi.org/10.1155/jama/7706431",
    copy: "Research with Abebe Geletu exploring how a combination of models can help forecast stock-market movements.",
  },
];
export default function AboutPage() {
  return (
    <PublicPage
      eyebrow="The story behind OpenLearn"
      title="Everyone deserves that moment when it makes sense."
      description="A clear explanation. The right set of notes. A little encouragement to try again. Sometimes, the next step in learning begins with something small. We’re building a place that makes those things easier to find."
    >
      <div className="about-story">
        <MotionSection
          className="about-opening panel"
          aria-labelledby="about-purpose"
        >
          <div className="about-opening-mark">
            <BrandMark size={74} />
            <span>Made for the way you learn.</span>
          </div>
          <div className="about-prose">
            <span className="eyebrow">Why we’re here</span>
            <h2 id="about-purpose">Your energy belongs in learning.</h2>
            <p>
              You sit down to study, but the notes are in one place, the
              practice paper is in another, and the file you saved last week has
              disappeared into a long conversation. Before you’ve begun, you’re
              already searching. OpenLearn starts with a simple question: could
              that part be a little easier?
            </p>
            <p>
              Our aim is to give useful educational material a dependable home.
              Notes, revision papers, presentations, videos, and worked examples
              belong in a library you can understand and return to. Choose your
              subject and level, find something relevant, and give it your
              attention. The platform should help you get there with less
              effort.
            </p>
          </div>
        </MotionSection>

        <MotionSection
          className="about-founder"
          aria-labelledby="about-founder-name"
        >
          <aside className="about-founder-card panel">
            <span className="about-founder-emblem" aria-hidden="true">
              <GraduationCap size={33} strokeWidth={1.4} />
            </span>
            <span className="eyebrow">Meet our founder</span>
            <h2 id="about-founder-name">John Kamwele Mutinda</h2>
            <p className="about-founder-role">
              Founder, OpenLearn
              <br />
              Doctoral candidate in Statistics
            </p>
            <p>
              University of Science and Technology of China
              <br />
              <span>Department of Statistics and Finance</span>
            </p>
            <div className="about-profile-links">
              <a href={scholar} target="_blank" rel="noopener noreferrer">
                Google Scholar <ArrowUpRight size={16} />
              </a>
              <a href={linkedin} target="_blank" rel="noopener noreferrer">
                LinkedIn <ArrowUpRight size={16} />
              </a>
            </div>
          </aside>
          <div className="about-prose about-founder-story">
            <span className="eyebrow">The person behind the idea</span>
            <h2>A researcher’s curiosity. A shared purpose.</h2>
            <p>
              John’s academic path connects Kenya, Rwanda, Senegal, and China.
              He studied Statistics at South Eastern Kenya University,
              graduating with First Class Honours, before completing master’s
              studies in Mathematical Sciences at AIMS Rwanda and Machine
              Intelligence at AIMS Senegal.
            </p>
            <p>
              He is now a doctoral candidate in Statistics at the University of
              Science and Technology of China. His research brings together
              statistics, machine learning, and deep learning, with a focus on
              understanding patterns in data over time. His published work
              includes studies in financial forecasting and applied modelling.
            </p>
            <p>
              OpenLearn brings that interest in knowledge into an everyday
              setting: a student trying to understand a topic, an educator
              preparing a useful explanation, and a resource that helps the two
              connect. Our purpose is practical—to make good material easier to
              discover, easier to revisit, and easier to put to use.
            </p>
            <a
              className="about-source-link"
              href="https://sicss.io/2026/kenya/people"
              target="_blank"
              rel="noopener noreferrer"
            >
              Read John’s academic bio at SICSS Kenya <ArrowUpRight size={14} />
            </a>
          </div>
        </MotionSection>

        <MotionSection
          className="about-letter panel"
          aria-labelledby="about-founder-message"
        >
          <div className="about-letter-heading">
            <span className="eyebrow">A message from our founder</span>
            <Heart size={20} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="about-prose">
            <h2 id="about-founder-message">
              There is room here for your next question.
            </h2>
            <p>Dear learner,</p>
            <p>
              You don’t need to understand everything on the first attempt.
              Learning often means reading a paragraph twice, asking a question
              you nearly kept to yourself, or trying a problem again after
              getting it wrong. Those moments are part of the work. You deserve
              resources that help you through them.
            </p>
            <p>
              My hope for OpenLearn is simple: that it becomes a useful part of
              your day. Somewhere you can find a clear explanation, prepare for
              an exam with a little more confidence, or return to an idea that
              has stayed with you. We want the technology to make those steps
              easier, while leaving room for your own thinking, your teachers,
              and the people learning alongside you.
            </p>
            <p>
              To the educators sharing their knowledge, thank you. A carefully
              prepared set of notes or a thoughtful practice question can help a
              student you may never meet. To every student using this space:
              stay curious, ask for help when you need it, and give yourself
              time. Progress can be quiet. It still counts.
            </p>
            <div className="about-signature">
              <strong>John Kamwele Mutinda</strong>
              <span>Founder, OpenLearn</span>
            </div>
          </div>
        </MotionSection>

        <section
          className="about-highlights"
          aria-labelledby="about-highlights-heading"
        >
          <div className="about-section-heading">
            <span className="eyebrow">A useful place to begin</span>
            <h2 id="about-highlights-heading">
              Small tools for steady progress.
            </h2>
            <p>
              Keep the resources, study habits, and help you need in one
              welcoming space.
            </p>
          </div>
          <div className="about-highlights-grid">
            {[
              [
                BookOpen,
                "Browse learning resources",
                "Explore notes, revision materials, assignments, and more, organized to help you find a useful starting point.",
              ],
              [
                Bookmark,
                "Keep useful material close",
                "Save resources for later and return to recently opened materials when you are ready to pick up where you left off.",
              ],
              [
                MessageCircle,
                "Ask Cyiper along the way",
                "Get help finding available resources or using the platform. Check important learning details against original sources and your teacher’s guidance.",
              ],
            ].map(([Icon, title, copy]) => (
              <article className="panel" key={title}>
                <span className="about-highlight-icon">
                  <Icon size={20} strokeWidth={1.5} />
                </span>
                <h3>{title}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>

        <div className="about-section-heading">
          <span className="eyebrow">What matters to us</span>
          <h2>A useful platform begins with care.</h2>
          <p>
            These are the choices we want you to feel in the everyday
            experience.
          </p>
        </div>
        <div className="about-values">
          {[
            [
              BookOpen,
              "Clarity before clutter",
              "A title should tell you what a resource covers. A subject, grade, or course should help you decide whether it fits. We want finding the right material to feel straightforward, even on a small screen.",
            ],
            [
              Bookmark,
              "Space for your own pace",
              "Some topics click quickly; others need another visit. Save what helps, return to material you’ve opened, and build a collection that supports the way you study. There is no single timetable for understanding.",
            ],
            [
              ShieldCheck,
              "Shared with care",
              "Administrators organize and publish the library, with permissions that define what each person can manage. When something needs correcting, student feedback gives the team a way to hear about it and respond.",
            ],
            [
              MessageCircle,
              "A conversation that helps",
              "Questions belong here. Whether you’re looking for a particular document or sharing an idea for the platform, we want it to be easy to ask. What you tell us helps shape a more useful library.",
            ],
          ].map(([Icon, title, copy]) => (
            <MotionSection className="panel" key={title}>
              <span className="about-value-icon">
                <Icon size={23} strokeWidth={1.5} />
              </span>
              <h3>{title}</h3>
              <p>{copy}</p>
            </MotionSection>
          ))}
        </div>

        <MotionSection
          className="about-research"
          aria-labelledby="about-research-heading"
        >
          <div className="about-section-heading">
            <span className="eyebrow">Research & published work</span>
            <h2 id="about-research-heading">
              A closer look at John’s research.
            </h2>
            <p>
              These papers offer a glimpse of his academic work. His full
              publication profile is available on Google Scholar.
            </p>
          </div>
          <div className="about-research-grid">
            {research.map((paper) => (
              <article className="panel" key={paper.href}>
                <span>{paper.journal}</span>
                <h3>
                  <a
                    href={paper.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {paper.title}
                    <ArrowUpRight size={17} aria-hidden="true" />
                  </a>
                </h3>
                <p>{paper.copy}</p>
                <a
                  href={paper.href}
                  className="about-source-link"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View publication <ArrowUpRight size={14} />
                </a>
              </article>
            ))}
          </div>
          <p className="about-research-note">
            Research publications and learning notes serve different purposes.
            The student library contains the materials our administrators have
            chosen to publish for learning and revision.
          </p>
        </MotionSection>

        <MotionSection className="about-guide panel">
          <CyiperAvatar />
          <div className="about-prose">
            <span className="eyebrow">A little help along the way</span>
            <h2>Meet Cyiper, your library companion.</h2>
            <p>
              Sometimes you know what you need but not where to look. Ask Cyiper
              to find a resource, guide you around OpenLearn, or summarize the
              readable content of a published document. When it uses library
              material, it can point you back to the source so you can explore
              it yourself.
            </p>
            <p>
              Cyiper is an assistant. Your own reasoning, the original material,
              and guidance from your teachers remain part of learning well.
              Check important details and keep asking questions.
            </p>
          </div>
        </MotionSection>

        <MotionSection
          className="about-closing"
          aria-labelledby="about-next-step"
        >
          <Library size={28} strokeWidth={1.4} aria-hidden="true" />
          <h2 id="about-next-step">
            Help us make this a place worth coming back to.
          </h2>
          <p>
            Explore the library, tell us when something could be clearer, or get
            in touch if you’d like to contribute. OpenLearn grows more useful
            when the people using it have a voice.
          </p>
          <div>
            <Link href="/login" className="btn btn-primary">
              Find your next resource <ArrowUpRight size={16} />
            </Link>
            <Link href="/contact" className="btn btn-secondary">
              Talk to us
            </Link>
          </div>
        </MotionSection>
      </div>
    </PublicPage>
  );
}
