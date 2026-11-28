export default function BrandMark({ size = 34, className = "", label }) {
  return (
    <span
      className={`openlearn-brand-mark ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        background: "#ffffff",
      }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <img
        src="/brand/openlearn-logo.png"
        width={size}
        height={size}
        alt=""
        draggable={false}
      />
    </span>
  );
}
