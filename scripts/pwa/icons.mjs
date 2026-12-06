// Draws the installable-app icons from the logo mark in
// src/components/logo.tsx, so they stay in step with the logo:
//
//   node scripts/pwa/icons.mjs
//
// Writes, into public/:
// - icons/icon-192.png, icons/icon-512.png  manifest icons ("any")
// - icons/maskable-512.png                  manifest icon ("maskable"): the
//   mark sits inside the central 80% circle Android may crop to
// - apple-touch-icon.png (180)              iOS home screen; iOS rounds the
//   corners itself, and expects an opaque square
//
// Colors are the light-mode tokens from src/app/tokens.css: the book is
// --foreground, the bookmark --primary, on --background. An icon can't follow
// the device's dark mode, and the light artwork is the approved one.
import { readFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const PUBLIC = join(ROOT, "public");

const COLORS = {
  background: "#ffffff",
  foreground: "#171717",
  primary: "#3d6b4f",
};

// The mark's paths, in the order LogoMark draws them: book, bookmark fold,
// the fold's shading, bookmark.
const logo = await readFile(join(ROOT, "src", "components", "logo.tsx"), "utf8");
const markSource = logo.slice(logo.indexOf("function LogoMark"), logo.indexOf("function Wordmark"));
const viewBox = markSource.match(/viewBox="([^"]+)"/)?.[1];
const paths = [...markSource.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]);
if (!viewBox || paths.length !== 4) {
  throw new Error(
    `Expected LogoMark to have a viewBox and 4 paths, found ${paths.length}. Update scripts/pwa/icons.mjs to match logo.tsx.`,
  );
}
const [book, fold, foldShade, bookmark] = paths;
const [vx, vy, vw, vh] = viewBox.split(/\s+/).map(Number);

// markHeight is the mark's height as a share of the square icon.
function iconSvg(size, markHeight) {
  const height = size * markHeight;
  const scale = height / vh;
  const width = vw * scale;
  const x = (size - width) / 2 - vx * scale;
  const y = (size - height) / 2 - vy * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${COLORS.background}"/>
  <g transform="translate(${x} ${y}) scale(${scale})">
    <path fill="${COLORS.foreground}" fill-rule="evenodd" d="${book}"/>
    <path fill="${COLORS.primary}" d="${fold}"/>
    <path fill="#000000" fill-opacity="0.35" d="${foldShade}"/>
    <path fill="${COLORS.primary}" d="${bookmark}"/>
  </g>
</svg>`;
}

// The mark is 0.8 times as wide as it is tall. For the maskable icon its
// corners must stay inside a circle 80% of the icon wide:
// 0.52 * sqrt(1 + 0.8^2) = 0.67 < 0.8.
const ICONS = [
  { file: "icons/icon-192.png", size: 192, markHeight: 0.7 },
  { file: "icons/icon-512.png", size: 512, markHeight: 0.7 },
  { file: "icons/maskable-512.png", size: 512, markHeight: 0.52 },
  { file: "apple-touch-icon.png", size: 180, markHeight: 0.62 },
];

for (const { file, size, markHeight } of ICONS) {
  const out = join(PUBLIC, file);
  await mkdir(dirname(out), { recursive: true });
  await sharp(Buffer.from(iconSvg(size, markHeight)))
    .flatten({ background: COLORS.background })
    .png({ compressionLevel: 9 })
    .toFile(out);
  console.log(`wrote public/${file} (${size}x${size})`);
}
