export function deploymentIssues(env) {
  const issues = [];
  const required = [
    "APP_URL",
    "AUTH_SECRET",
    "DATABASE_URL",
    "REDIS_URL",
    "MFA_ENCRYPTION_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "AI_ENGINE_URL",
    "AI_SERVICE_TOKEN",
    "S3_ENDPOINT",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
  ];
  for (const name of required)
    if (!env[name]?.trim()) issues.push(`${name} is required.`);
  for (const name of ["AUTH_SECRET", "AI_SERVICE_TOKEN"])
    if (env[name] && env[name].length < 32)
      issues.push(`${name} must contain at least 32 characters.`);
  if (
    env.MFA_ENCRYPTION_KEY &&
    Buffer.from(env.MFA_ENCRYPTION_KEY, "base64").length !== 32
  )
    issues.push("MFA_ENCRYPTION_KEY must encode exactly 32 bytes.");
  for (const [name, protocols] of [
    ["APP_URL", ["https:"]],
    ["AI_ENGINE_URL", ["https:"]],
    ["DATABASE_URL", ["postgres:", "postgresql:"]],
    ["REDIS_URL", ["redis:", "rediss:"]],
    ["S3_ENDPOINT", ["https:"]],
  ]) {
    if (!env[name]) continue;
    try {
      const url = new URL(env[name]);
      if (!protocols.includes(url.protocol))
        issues.push(`${name} uses an unsupported protocol.`);
      if (
        ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname) ||
        url.hostname.endsWith(".railway.internal")
      )
        issues.push(
          `${name} must be reachable from Vercel using a public service address.`,
        );
      if (
        ["APP_URL", "AI_ENGINE_URL", "S3_ENDPOINT"].includes(name) &&
        (url.username || url.password)
      )
        issues.push(`${name} must not contain embedded credentials.`);
      if (
        name === "APP_URL" &&
        (url.pathname !== "/" || url.search || url.hash)
      )
        issues.push(
          "APP_URL must be the exact HTTPS origin without a page path.",
        );
    } catch {
      issues.push(`${name} must be a valid URL.`);
    }
  }
  if (env.STORAGE_DRIVER !== "s3")
    issues.push(
      "STORAGE_DRIVER must be s3; a Vercel function cannot retain local uploaded files.",
    );
  if (env.CHAT_SESSION_STORE && env.CHAT_SESSION_STORE !== "redis")
    issues.push(
      "CHAT_SESSION_STORE must be redis for shared temporary conversations.",
    );
  return issues;
}
