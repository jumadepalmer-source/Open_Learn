import sharp from "sharp";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const master = "public/brand/openlearn-logo-master.png";
await mkdir("public/brand", { recursive: true });
await mkdir("public/icons", { recursive: true });
const metadata = await sharp(master).metadata();
const trimmed = await sharp(master)
  .trim({
    background: metadata.hasAlpha ? "#00000000" : "#ffffff",
    threshold: metadata.hasAlpha ? 1 : 10,
  })
  .ensureAlpha()
  .png()
  .toBuffer();
await sharp(trimmed)
  .resize({ width: 800, withoutEnlargement: true })
  .png()
  .toFile("public/brand/openlearn-logo.png");
// Preserve old email/image URLs while replacing their artwork as well.
await writeFile(
  "public/brand/openlearn-mark.png",
  await readFile("public/brand/openlearn-logo.png"),
);
async function icon(size, padding = 0.11) {
  const logo = await sharp(trimmed)
    .resize({
      width: Math.round(size * (1 - 2 * padding)),
      height: Math.round(size * (1 - 2 * padding)),
      fit: "inside",
    })
    .png()
    .toBuffer();
  const info = await sharp(logo).metadata();
  return sharp({
    create: { width: size, height: size, channels: 4, background: "#ffffff" },
  })
    .composite([
      {
        input: logo,
        left: Math.round((size - info.width) / 2),
        top: Math.round((size - info.height) / 2),
      },
    ])
    .png()
    .toBuffer();
}
for (const size of [192, 512])
  await writeFile(`public/icons/icon-${size}.png`, await icon(size));
await writeFile("public/icons/apple-touch-icon.png", await icon(180));
await writeFile("public/icons/maskable-512.png", await icon(512, 0.18));
await writeFile("public/icons/favicon-32.png", await icon(32, 0.05));
await writeFile("src/app/icon.png", await icon(64, 0.05));
console.log(
  "Supplied OpenLearn logo prepared for the site, favicon, Apple, PWA, and maskable icons.",
);
