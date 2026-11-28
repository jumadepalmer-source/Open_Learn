import { UNIVERSITY_RESOURCES } from "@shared/university-catalog.mjs";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  FolderOpen,
  Mail,
  Search,
} from "lucide-react";
import { MotionSection } from "./MotionPrimitives";
import FileTypeIcon from "./FileTypeIcon";

export default function LearningStories() {
  return (
    <div className="learning-stories page-gutter">
      <MotionSection className="learning-story-row">
        <div className="learning-story-copy">
          <span className="eyebrow">Less searching. More discovering.</span>
          <h2>
            A little organization.
            <br />
            <span>A lot more possibility.</span>
          </h2>
          <p>
            Start with a subject. Narrow it down to the right level or topic.
            Your notes, revision materials, and practice resources finally have
            a place that makes sense.
          </p>
          <div className="story-topic-chips">
            <span>
              <FolderOpen size={14} />
              Subjects
            </span>
            <span>
              <BookOpen size={14} />
              Academic levels
            </span>
            <span>
              <Search size={14} />
              Topics
            </span>
          </div>
          <Link href="/dashboard/library" className="story-link">
            Explore the resource library
            <ArrowRight size={17} />
          </Link>
        </div>
        <div
          className="library-story-art"
          aria-label="Illustration of an organized learning library"
        >
          <div className="library-folder-back" />
          <div className="library-folder-front">
            <div className="library-folder-heading">
              <span>
                <FolderOpen size={17} />
                Your learning library
              </span>
              <span>Organized, at last.</span>
            </div>
            <div className="library-folder-tabs">
              <span>All subjects</span>
              <span>Notes</span>
              <span>Revision</span>
            </div>
            <div className="library-book-stack">
              {[
                UNIVERSITY_RESOURCES.find(
                  (item) => item.id === "uni-bsc-linear-algebra-practice",
                ),
                UNIVERSITY_RESOURCES.find(
                  (item) => item.id === "uni-msc-ridge-workbook",
                ),
                UNIVERSITY_RESOURCES.find(
                  (item) => item.id === "uni-bsc-engineering-slides",
                ),
              ]
                .map((resource) => [
                  resource.subject.name,
                  resource.course,
                  resource.subject.color,
                  resource.fileName,
                ])
                .map(([subject, title, color, fileName]) => (
                  <Link
                    href={`/dashboard/library?q=${encodeURIComponent(subject)}`}
                    className={`library-book subject-${color}`}
                    key={subject}
                  >
                    <div className="library-book-spine" />
                    <span className="library-book-subject">{subject}</span>
                    <strong>{title}</strong>
                    <FileTypeIcon file={{ fileName }} size={37} />
                    <span className="library-book-footer">
                      Learning collection
                      <ChevronRight size={13} />
                    </span>
                  </Link>
                ))}
            </div>
            <div className="library-folder-note">
              <Check size={13} />A place for the things worth learning.
            </div>
          </div>
          <span className="story-art-caption">
            Illustrative library collection
          </span>
        </div>
      </MotionSection>
      <MotionSection className="learning-story-row learning-story-reverse">
        <div
          className="collection-story-art"
          aria-label="Illustration of saved resources and optional email updates"
        >
          <div className="saved-collection-card">
            <div>
              <Bookmark size={18} />
              <strong>Saved for your next session</strong>
            </div>
            {[
              UNIVERSITY_RESOURCES[0],
              UNIVERSITY_RESOURCES[9],
              UNIVERSITY_RESOURCES[5],
            ]
              .map((resource) => [
                resource.title,
                resource.subject.name,
                resource.fileName,
              ])
              .map(([title, subject, fileName]) => (
                <span key={title}>
                  <span>
                    <FileTypeIcon file={{ fileName }} size={27} />
                  </span>
                  <span>
                    <strong>{title}</strong>
                    <small>{subject}</small>
                  </span>
                  <Bookmark size={13} fill="currentColor" />
                </span>
              ))}
          </div>
          <div className="resource-email-card">
            <div>
              <span>
                <Mail size={18} />
              </span>
              <p>
                <strong>OpenLearn</strong>
                <small>Resource updates · Preview</small>
              </p>
              <span className="email-status-dot" />
            </div>
            <h3>Your next read is ready.</h3>
            <p>
              A new resource has joined the library. Open it when the time feels
              right.
            </p>
            <span className="email-preview-button">
              Open the resource
              <ArrowRight size={13} />
            </span>
          </div>
          <div className="email-choice-pill">
            <Check size={13} />
            Updates you choose.
          </div>
          <span className="story-art-caption">
            Illustrative saved library and email
          </span>
        </div>
        <div className="learning-story-copy">
          <span className="eyebrow">Keep the good discoveries close</span>
          <h2>
            Useful today.
            <br />
            <span>Easy to find tomorrow.</span>
          </h2>
          <p>
            Save the materials you want to revisit. Pick up where you left off,
            and choose an email update when something new arrives in the
            library.
          </p>
          <ul className="story-checks">
            <li>
              <Check size={16} />
              Your own collection of saved resources
            </li>
            <li>
              <Check size={16} />A simple route back to recent materials
            </li>
            <li>
              <Check size={16} />
              Optional new-resource emails, on your terms
            </li>
          </ul>
          <Link href="/dashboard/saved" className="story-link">
            Make room for your next discovery
            <ArrowRight size={17} />
          </Link>
        </div>
      </MotionSection>
    </div>
  );
}
