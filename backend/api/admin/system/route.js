import { requireRole } from "@backend/lib/auth";
import { api, privateJson } from "@backend/lib/api";
import { googleConfigured } from "@backend/lib/google-auth";
import { mailConfigured } from "@backend/lib/mailer";
export const GET = api(async () => {
  await requireRole("super_admin");
  let ai = "offline";
  try {
    const response = await fetch(
      `${process.env.AI_ENGINE_URL || "http://127.0.0.1:8001"}/health`,
      { signal: AbortSignal.timeout(5000), cache: "no-store" },
    );
    if (response.ok) {
      const data = await response.json();
      ai =
        data.model_configured && data.service_configured
          ? "connected"
          : "setup_required";
    }
  } catch {}
  return privateJson({
    connections: {
      database: "connected",
      assistant: ai,
      studentSignIn: googleConfigured() ? "configured" : "setup_required",
      storage:
        process.env.STORAGE_DRIVER === "s3"
          ? process.env.S3_BUCKET &&
            process.env.S3_ACCESS_KEY_ID &&
            process.env.S3_SECRET_ACCESS_KEY
            ? "configured"
            : "setup_required"
          : "local",
      passwordResetEmail: mailConfigured() ? "configured" : "setup_required",
    },
  });
});
