export default function CoffeeIcon({ size = 24, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M10 7.5c-2-2 2-2.5.3-4.5M16 7.5c-2-2 2-2.5.3-4.5"
        stroke="#B7783F"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M24 12h2a4 4 0 0 1 0 8h-3" stroke="#C7801D" strokeWidth="2.5" />
      <path
        d="M5.5 10.5h19l-1.8 12.2a4 4 0 0 1-4 3.3h-7.4a4 4 0 0 1-4-3.3z"
        fill="#FFCE54"
        stroke="#C7801D"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M8 11.5h14l-.5 3H8.5z" fill="#FFE6A0" />
      <path d="M10 17.5h10v3H10z" fill="#BD7A35" fillOpacity=".55" />
      <path
        d="M5 28h21"
        stroke="#B7783F"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
