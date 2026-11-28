export default function LoadingDots({ className = "" }) {
  return (
    <span aria-hidden="true" className={`loading-dots ${className}`}>
      {[0, 1, 2].map((dot) => (
        <span className="loading-dot" key={dot} />
      ))}
    </span>
  );
}
