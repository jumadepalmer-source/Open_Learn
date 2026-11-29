"use client";
import { useId } from "react";
import { Bot } from "lucide-react";
export function CyiperMark({ size = 22 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M24 8.5a10.5 10.5 0 1 0 0 15"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M20.5 12a5.7 5.7 0 1 0 0 8"
        stroke="currentColor"
        strokeOpacity=".58"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M17 16h10M24 8.5l3-3M24 23.5l3 3"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="27" cy="16" r="2.1" fill="currentColor" />
      <circle cx="28" cy="4.5" r="1.6" fill="currentColor" />
      <circle cx="28" cy="27.5" r="1.6" fill="currentColor" />
    </svg>
  );
}
export function CyiperAvatar({ small = false }) {
  return (
    <span
      aria-hidden="true"
      className={`cyiper-avatar ${small ? "cyiper-avatar-small" : ""}`}
    >
      <CyiperMark size={small ? 17 : 24} />
    </span>
  );
}
export function AtlasAvatar({ small = false }) {
  return (
    <span
      aria-hidden="true"
      className={`atlas-avatar ${small ? "atlas-avatar-small" : ""}`}
    >
      <Bot size={small ? 15 : 21} strokeWidth={1.8} />
    </span>
  );
}
export function AskAiMark() {
  const gradientId = `ask-ai-sparkle-${useId().replace(/:/g, "")}`;
  return (
    <span
      className="ask-ai-mark app-sparkle-mark app-ask-ai-sparkle"
      aria-hidden="true"
    >
      <svg viewBox="0 0 44 40" className="app-sparkle-icon">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="85%" x2="100%" y2="10%">
            <stop offset="0%" stopColor="#1e3a8a" />
            <stop offset="42%" stopColor="#1d4ed8" />
            <stop offset="72%" stopColor="#1e40af" />
            <stop offset="100%" stopColor="#1e3a8a" />
          </linearGradient>
        </defs>
        <path
          d="M27 6c1.8 7.1 4.2 9.5 11 11.5-6.8 1.9-9.2 4.3-11 11.5-1.8-7.2-4.2-9.6-11-11.5C22.8 15.5 25.2 13.1 27 6Z"
          fill={`url(#${gradientId})`}
        />
        <path
          d="M8 1c1.1 4.1 2.4 5.4 6.5 6.5C10.4 8.6 9.1 9.9 8 14c-1.1-4.1-2.4-5.4-6.5-6.5C5.6 6.4 6.9 5.1 8 1Z"
          fill={`url(#${gradientId})`}
        />
      </svg>
      <span className="app-sparkle-particle app-sparkle-particle-one" />
      <span className="app-sparkle-particle app-sparkle-particle-two" />
      <span className="app-sparkle-tiny app-sparkle-tiny-one" />
    </span>
  );
}
