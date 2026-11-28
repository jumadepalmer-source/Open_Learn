import { loadEnvironment } from "../backend/lib/environment.mjs";
import { S3Client, HeadBucketCommand } from "@aws-sdk/client-s3";
loadEnvironment();
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION || "auto",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  },
});
try {
  await s3.send(new HeadBucketCommand({ Bucket: process.env.S3_BUCKET }), {
    abortSignal: AbortSignal.timeout(15000),
  });
  console.log("S3 bucket connection verified.");
} catch (error) {
  console.log(
    "S3 bucket check:",
    error.name,
    error.$metadata?.httpStatusCode || "connection unavailable",
  );
}
try {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"}`,
    {
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY },
      signal: AbortSignal.timeout(15000),
    },
  );
  const data = await response.json();
  console.log(
    "Gemini configuration check:",
    response.status,
    data.name || data.error?.status || "unavailable",
  );
} catch (error) {
  console.log("Gemini configuration check:", error.name);
}
