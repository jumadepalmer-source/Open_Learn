import PublicNav from "./PublicNav";
import PublicFooter from "./PublicFooter";
import MotionPage from "./MotionPage";
export default function PublicPage({ eyebrow, title, description, children }) {
  return (
    <div className="public-document-page">
      <PublicNav />
      <main id="main-content" className="public-page-main page-gutter">
        <MotionPage>
          <header className="public-page-heading">
            <span className="eyebrow">{eyebrow}</span>
            <h1>{title}</h1>
            <p>{description}</p>
          </header>
          {children}
        </MotionPage>
      </main>
      <PublicFooter />
    </div>
  );
}
