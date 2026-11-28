import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { httpError } from "./errors.js";
import { storeFile, removeStoredFile } from "./storage.js";
export const MAX_PROFILE_PHOTO = 3 * 1024 * 1024;
export async function normalizeProfilePhoto(file) {
  if (!file || typeof file.arrayBuffer !== "function" || !file.size)
    throw httpError(400, "Choose a profile photo to upload.");
  if (file.size > MAX_PROFILE_PHOTO)
    throw httpError(413, "Choose a profile photo smaller than 3 MB.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw httpError(400, "Choose a JPEG, PNG, or WebP profile photo.");
  let image;
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const options = { limitInputPixels: 16000000, animated: false };
    const metadata = await sharp(input, options).metadata();
    if (
      !["jpeg", "png", "webp"].includes(metadata.format) ||
      !metadata.width ||
      !metadata.height
    )
      throw new Error("Unsupported image");
    image = await sharp(input, options)
      .rotate()
      .resize(256, 256, { fit: "cover" })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw httpError(
      400,
      "This photo could not be opened. Choose a valid JPEG, PNG, or WebP image.",
    );
  }
  return image;
}
export async function storeProfilePhoto(file) {
  const image = await normalizeProfilePhoto(file);
  return storeFile(new File([image], "profile.webp", { type: "image/webp" }));
}
export const profilePhotoUrl = (id) =>
  `/api/profile/photo/${encodeURIComponent(id)}?v=${randomUUID()}`;
export async function discardProfilePhoto(key) {
  if (key)
    await removeStoredFile(key).catch((error) =>
      console.error(
        "Profile photo cleanup failed:",
        error.name || "storage_error",
      ),
    );
}
