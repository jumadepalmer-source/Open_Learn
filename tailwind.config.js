/**
 * Colours are CSS variables so one token set serves both themes.
 * Semantic names only - a component should never need to know which theme
 * is active.
 */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: token("ink"), // page background
        panel: token("panel"), // cards, panels
        subtle: token("subtle"), // inset fills, hover states
        edge: token("edge"), // borders
        fg: token("fg"), // primary text
        muted: token("muted"), // secondary text
        faint: token("faint"), // tertiary text, hints
        brand: token("brand"),
        "brand-soft": token("brand-soft"),
        accent: token("accent"),
      },
      fontSize: {
        // One extra step below xs for dense meta text. Everything else keeps
        // Tailwind defaults - the desktop scale was right as it was.
        "2xs": ["0.6875rem", { lineHeight: "1rem" }],
      },
      letterSpacing: {
        tighter: "-0.02em",
        tight: "-0.012em",
      },
      keyframes: {
        // An indeterminate bar: work is happening, but we cannot say how much
        // is left. Sliding beats a fake percentage that stalls at 90%.
        "loading-slide": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(400%)" },
        },
        // Skeletons breathe rather than blink, so a slow connection does not
        // turn the page into a strobe.
        "skeleton-pulse": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
      },
      animation: {
        "loading-slide": "loading-slide 1.15s ease-in-out infinite",
        "skeleton-pulse": "skeleton-pulse 1.6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
