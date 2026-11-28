import BrandMark from "./BrandMark";
export default function Logo({ compact = false, size = 34 }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <BrandMark size={size} />
      {!compact && (
        <span className="openlearn-wordmark text-lg font-bold tracking-tight text-fg">
          OpenLearn<span className="text-brand">.</span>
        </span>
      )}
    </span>
  );
}
