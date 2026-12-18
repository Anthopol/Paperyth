// Generates the PWA icons in public/icons from one SVG mark. Run: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const out = path.join(process.cwd(), "public", "icons");
mkdirSync(out, { recursive: true });

const INK = "#2b2620"; // --primary (light theme)
const PAPER = "#faf7f0"; // --background
const CITE = "#b0482c"; // --cite

/** The "P" is a path (no font dependency): stem + bowl, plus a citation dot. */
function mark({ size, pad, radius }) {
  const s = 512;
  const inner = s - pad * 2;
  const k = inner / 512;
  const t = (x, y) => `${(pad + x * k).toFixed(1)},${(pad + y * k).toFixed(1)}`;
  const p = [
    `M${t(150, 104)}`,
    `L${t(300, 104)}`,
    `C${t(372, 104)} ${t(410, 150)} ${t(410, 212)}`,
    `C${t(410, 276)} ${t(370, 322)} ${t(298, 322)}`,
    `L${t(222, 322)}`,
    `L${t(222, 408)}`,
    `L${t(150, 408)}`,
    "Z",
    `M${t(222, 166)}`,
    `L${t(222, 260)}`,
    `L${t(292, 260)}`,
    `C${t(322, 260)} ${t(338, 240)} ${t(338, 212)}`,
    `C${t(338, 184)} ${t(322, 166)} ${t(292, 166)}`,
    "Z",
  ].join(" ");
  const [cx, cy] = t(372, 388).split(",");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" rx="${radius}" fill="${INK}"/>
  <path d="${p}" fill="${PAPER}" fill-rule="evenodd"/>
  <circle cx="${cx}" cy="${cy}" r="${(30 * k).toFixed(1)}" fill="${CITE}"/>
</svg>`);
}

const jobs = [
  ["icon-192.png", { size: 192, pad: 40, radius: 96 }],
  ["icon-512.png", { size: 512, pad: 40, radius: 96 }],
  ["maskable-512.png", { size: 512, pad: 110, radius: 0 }],
  ["apple-touch-icon.png", { size: 180, pad: 40, radius: 0 }],
  ["favicon-32.png", { size: 32, pad: 20, radius: 80 }],
];
for (const [name, o] of jobs) {
  await sharp(mark(o)).resize(o.size, o.size).png().toFile(path.join(out, name));
}
writeFileSync(path.join(out, "icon.svg"), mark({ size: 512, pad: 40, radius: 96 }));
console.log("icons written to", out);
