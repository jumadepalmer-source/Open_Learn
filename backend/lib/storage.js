import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { resolve, join, basename, extname, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { httpError } from "./errors.js";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MIME_TYPES = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/plain",
  ".csv": "text/csv",
  ".vtt": "text/vtt",
  ".srt": "application/x-subrip",
  ".pptx":
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};
const root = () => resolve(process.env.STORAGE_DIR || "storage/resources");
let client;
export function resourceStorageClient() {
  if (
    !process.env.S3_BUCKET ||
    !process.env.S3_ACCESS_KEY_ID ||
    !process.env.S3_SECRET_ACCESS_KEY ||
    !process.env.S3_ENDPOINT
  )
    throw httpError(503, "Resource storage is not configured.");
  if (!client)
    client = new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || "auto",
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  return client;
}
const s3 = resourceStorageClient;
function objectKey(key) {
  if (!/^s3:resources\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(key))
    throw httpError(400, "Invalid file.");
  return key.slice(3);
}
function filePath(key) {
  if (!/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(key))
    throw httpError(400, "Invalid file.");
  const path = resolve(root(), key);
  if (!path.startsWith(root() + sep)) throw httpError(400, "Invalid file.");
  return path;
}

export function fileMetadata(name, size) {
  if (typeof name !== "string" || !Number.isSafeInteger(size))
    throw httpError(400, "Choose a supported file.");
  const extension = extname(name).toLowerCase();
  const mimeType = MIME_TYPES[extension];
  if (!mimeType)
    throw httpError(
      400,
      "Upload a PDF, Office document, text, captions, image, MP4, or WebM video.",
    );
  const max = mimeType.startsWith("video/") ? MAX_FILE_SIZE : 20 * 1024 * 1024;
  if (size <= 0 || size > max)
    throw httpError(
      413,
      mimeType.startsWith("video/")
        ? "Video files must be no larger than 100 MB."
        : "Documents and images must be no larger than 20 MB.",
    );
  return {
    mimeType,
    extension,
    fileName: basename(name.replaceAll("\\", "/"))
      .replace(/[\x00-\x1f\x7f]/g, "")
      .slice(0, 180),
  };
}
export function validateFile(name, buffer) {
  const { mimeType, extension } = fileMetadata(name, buffer.length);
  const matches =
    extension === ".mp4"
      ? buffer.length >= 12 && buffer.subarray(4, 8).toString() === "ftyp"
      : extension === ".webm"
        ? buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
        : extension === ".pdf"
          ? buffer.subarray(0, 5).toString() === "%PDF-"
          : [".docx", ".pptx", ".xlsx"].includes(extension)
            ? buffer[0] === 0x50 && buffer[1] === 0x4b
            : extension === ".png"
              ? buffer
                  .subarray(0, 8)
                  .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
              : [".jpg", ".jpeg"].includes(extension)
                ? buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
                : extension === ".webp"
                  ? buffer.subarray(0, 4).toString() === "RIFF" &&
                    buffer.subarray(8, 12).toString() === "WEBP"
                  : !buffer.includes(0);
  if (!matches)
    throw httpError(400, "The file content does not match its file type.");
  return { mimeType, extension };
}

function storedMetadata(name, buffer, fileKey) {
  const { mimeType, fileName } = fileMetadata(name, buffer.length);
  return {
    fileKey,
    fileName,
    mimeType,
    fileSize: buffer.length,
    extractedText:
      mimeType === "text/plain"
        ? buffer.toString("utf8").slice(0, 100000)
        : null,
    extractionStatus:
      mimeType === "text/plain"
        ? "ready"
        : /^(image|video)\//.test(mimeType)
          ? "unsupported"
          : "pending",
  };
}

export async function storeFile(file) {
  const buffer = Buffer.from(await file.arrayBuffer());
  const { mimeType, extension } = validateFile(file.name, buffer);
  const localKey = `${randomUUID()}${extension}`;
  const fileKey =
    process.env.STORAGE_DRIVER === "s3" ? `s3:resources/${localKey}` : localKey;
  if (fileKey.startsWith("s3:"))
    await s3().send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: objectKey(fileKey),
        Body: buffer,
        ContentType: mimeType,
      }),
      { abortSignal: AbortSignal.timeout(30000) },
    );
  else {
    await mkdir(root(), { recursive: true });
    await writeFile(join(root(), fileKey), buffer, { flag: "wx" });
  }
  return storedMetadata(file.name, buffer, fileKey);
}

const pendingObjectKey = (key) => {
  if (!/^pending\/resources\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(key))
    throw httpError(400, "Invalid upload.");
  return key;
};
export async function prepareDirectUpload(name, size) {
  const { mimeType, extension, fileName } = fileMetadata(name, size);
  const key = `pending/resources/${randomUUID()}${extension}`;
  const uploadUrl = await getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key,
      ContentType: mimeType,
      ContentLength: size,
    }),
    {
      expiresIn: 600,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
  return { key, uploadUrl, mimeType, fileName, size };
}
export async function removePendingUpload(key) {
  await s3().send(
    new DeleteObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: pendingObjectKey(key),
    }),
    { abortSignal: AbortSignal.timeout(15000) },
  );
}
export async function completeDirectUpload({ key, fileName, size }) {
  const response = await s3().send(
    new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: pendingObjectKey(key),
    }),
    { abortSignal: AbortSignal.timeout(60000) },
  );
  const chunks = [];
  let total = 0;
  try {
    if (response.ContentLength !== size)
      throw httpError(
        400,
        "The uploaded file size changed. Choose the file again.",
      );
    for await (const chunk of response.Body) {
      total += chunk.length;
      if (total > size || total > MAX_FILE_SIZE)
        throw httpError(413, "The uploaded file is too large.");
      chunks.push(Buffer.from(chunk));
    }
  } finally {
    response.Body?.destroy?.();
  }
  if (total !== size || !response.ETag)
    throw httpError(400, "The upload is incomplete. Please try again.");
  const buffer = Buffer.concat(chunks, total);
  const { mimeType, extension } = validateFile(fileName, buffer);
  // The browser can only overwrite its staging key. A conditional server-side
  // copy creates an immutable final object after validating the actual bytes.
  const fileKey = `s3:resources/${randomUUID()}${extension}`;
  await s3().send(
    new CopyObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: objectKey(fileKey),
      CopySource: `${encodeURIComponent(process.env.S3_BUCKET)}/${key.split("/").map(encodeURIComponent).join("/")}`,
      CopySourceIfMatch: response.ETag,
      MetadataDirective: "REPLACE",
      ContentType: mimeType,
    }),
    { abortSignal: AbortSignal.timeout(60000) },
  );
  return storedMetadata(fileName, buffer, fileKey);
}

export async function signedResourceDownload(key, { mimeType, disposition }) {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: objectKey(key),
      ResponseContentType: mimeType,
      ResponseContentDisposition: disposition,
      ResponseCacheControl: "private, no-store",
    }),
    { expiresIn: 120 },
  );
}
export async function readStoredFile(key, range) {
  try {
    if (key.startsWith("s3:")) {
      const response = await s3().send(
        new GetObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: objectKey(key),
          ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
        }),
        { abortSignal: AbortSignal.timeout(30000) },
      );
      return Buffer.from(await response.Body.transformToByteArray());
    }
    const buffer = await readFile(filePath(key));
    return range ? buffer.subarray(range.start, range.end + 1) : buffer;
  } catch (error) {
    if (error.code === "ENOENT" || error.name === "NoSuchKey")
      throw httpError(
        404,
        "The file could not be found. Please report this resource.",
      );
    throw error;
  }
}
export async function removeStoredFile(key) {
  if (key) {
    if (key.startsWith("s3:")) {
      await s3().send(
        new DeleteObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: objectKey(key),
        }),
        { abortSignal: AbortSignal.timeout(30000) },
      );
      return;
    }
    try {
      await unlink(filePath(key));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

export async function extractResourceText(resource) {
  if (resource.extractionStatus !== "pending" || !resource.fileKey)
    return resource.extractedText;
  if (!process.env.AI_SERVICE_TOKEN) return null;
  const response = await fetch(
    `${process.env.AI_ENGINE_URL || "http://127.0.0.1:8001"}/v1/extract`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.AI_SERVICE_TOKEN}`,
        "Content-Type": resource.mimeType,
      },
      body: await readStoredFile(resource.fileKey),
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!response.ok) return null;
  const data = await response.json();
  return typeof data.text === "string" ? data.text.slice(0, 100000) : null;
}
