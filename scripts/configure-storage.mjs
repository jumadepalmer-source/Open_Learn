import {
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  GetBucketLifecycleConfigurationCommand,
  PutBucketLifecycleConfigurationCommand,
} from "@aws-sdk/client-s3";
import { loadEnvironment } from "../backend/lib/environment.mjs";
import { resourceStorageClient } from "../backend/lib/storage.js";

loadEnvironment();
const apply = process.argv.includes("--apply");
const originArgument = process.argv
  .find((value) => value.startsWith("--origin="))
  ?.slice(9);
const url = new URL(originArgument || process.env.APP_URL);
if (!/^https?:$/.test(url.protocol) || url.username || url.password)
  throw new Error("Choose a valid application origin.");
const origin = url.origin;
const client = resourceStorageClient(),
  Bucket = process.env.S3_BUCKET;
let current = [];
try {
  current =
    (await client.send(new GetBucketCorsCommand({ Bucket }))).CORSRules || [];
} catch (error) {
  if (!["NoSuchCORSConfiguration", "NoSuchCORS"].includes(error.name))
    throw new Error(
      "The storage service could not read its CORS configuration.",
    );
}
const covered = current.some(
  (rule) =>
    [origin, "*"].some((value) => rule.AllowedOrigins?.includes(value)) &&
    ["GET", "PUT", "HEAD"].every((method) =>
      rule.AllowedMethods?.includes(method),
    ) &&
    ["content-type", "range"].every((header) =>
      rule.AllowedHeaders?.some((value) =>
        ["*", header].includes(value.toLowerCase()),
      ),
    ),
);
if (!covered && apply) {
  await client.send(
    new PutBucketCorsCommand({
      Bucket,
      CORSConfiguration: {
        CORSRules: [
          ...current,
          {
            AllowedOrigins: [origin],
            AllowedMethods: ["GET", "PUT", "HEAD"],
            AllowedHeaders: ["Content-Type", "Range"],
            ExposeHeaders: ["Content-Length", "Content-Range", "ETag"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
}
console.log(
  `${covered || apply ? "Ready" : "Missing"}: browser file transfers for ${origin}. Existing CORS rules are preserved.`,
);
// Abandoned grants expire after ten minutes; remove their private staging
// objects after a day without touching committed resource or profile objects.
try {
  let rules = [];
  try {
    rules =
      (
        await client.send(
          new GetBucketLifecycleConfigurationCommand({ Bucket }),
        )
      ).Rules || [];
  } catch (error) {
    if (error.name !== "NoSuchLifecycleConfiguration") throw error;
  }
  const present = rules.some(
    (rule) => rule.ID === "openlearn-expire-staged-resources",
  );
  if (!present && apply)
    await client.send(
      new PutBucketLifecycleConfigurationCommand({
        Bucket,
        LifecycleConfiguration: {
          Rules: [
            ...rules,
            {
              ID: "openlearn-expire-staged-resources",
              Status: "Enabled",
              Filter: { Prefix: "pending/resources/" },
              Expiration: { Days: 1 },
            },
          ],
        },
      }),
    );
  console.log(
    `${present || apply ? "Ready" : "Missing"}: cleanup for abandoned private staging objects.`,
  );
} catch {
  console.log(
    "The provider does not expose staging lifecycle configuration to this credential. Configure a one-day expiry for pending/resources/ in the storage dashboard.",
  );
}
if (!covered && !apply) process.exitCode = 1;
