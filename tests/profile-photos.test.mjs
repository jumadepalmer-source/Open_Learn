import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  normalizeProfilePhoto,
  MAX_PROFILE_PHOTO,
} from "../backend/lib/profile-photos.js";
test("profile photos become a small metadata-free WebP image rather than retaining original upload bytes", async () => {
  for (const format of ["png", "jpeg", "webp"]) {
    const bytes = await sharp({
      create: { width: 700, height: 450, channels: 3, background: "#1e3a8a" },
    })
      .toFormat(format)
      .toBuffer();
    const file = new File([bytes], `profile.${format}`, {
      type: `image/${format}`,
    });
    const normalized = await normalizeProfilePhoto(file),
      metadata = await sharp(normalized).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(metadata.width, 256);
    assert.equal(metadata.height, 256);
    assert.equal(metadata.exif, undefined);
    assert.ok(normalized.length < MAX_PROFILE_PHOTO);
  }
});
test("profile uploads reject executable formats, corrupt images, empty files and oversized input", async () => {
  for (const file of [
    new File(["<svg><script>alert(1)</script></svg>"], "photo.svg", {
      type: "image/svg+xml",
    }),
    new File(["not an image"], "photo.png", { type: "image/png" }),
    new File([], "empty.png", { type: "image/png" }),
    new File([new Uint8Array(MAX_PROFILE_PHOTO + 1)], "large.png", {
      type: "image/png",
    }),
  ])
    await assert.rejects(normalizeProfilePhoto(file), (error) =>
      [400, 413].includes(error.status),
    );
});
