"use client";
import { useState } from "react";
export default function UserAvatar({ user, size = 34, className = "" }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = user?.avatarUrl;
  const showImage =
    typeof url === "string" &&
    (url.startsWith("https://") ||
      /^\/api\/profile\/photo\/[a-zA-Z0-9-]+(?:\?v=[a-zA-Z0-9-]+)?$/.test(
        url,
      )) &&
    failedUrl !== url;
  const initials = (user?.name || "User")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      className={`profile-avatar ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.31)),
      }}
    >
      {showImage ? (
        <img
          src={url}
          alt={`${user.name || "Your"} profile photo`}
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <span aria-label={`${user?.name || "User"} profile`}>{initials}</span>
      )}
    </span>
  );
}
