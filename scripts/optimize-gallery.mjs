import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const outputDirectory = resolve("public/gallery");
const images = [
  {
    id: "woven-style",
    local: resolve("assets/gallery-sources/woven-style.jpg"),
    widths: [480, 765],
  },
  {
    id: "tamlois-salon-care-wide",
    local: resolve("assets/gallery-sources/tamlois-salon-care-wide.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
  {
    id: "tamlois-salon-care",
    local: resolve("assets/gallery-sources/tamlois-salon-care.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
  {
    id: "tamlois-care-products-display",
    local: resolve("assets/gallery-sources/tamlois-care-products-display.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
  {
    id: "tamlois-reception-wide",
    local: resolve("assets/gallery-sources/tamlois-reception-wide.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
  {
    id: "tamlois-waiting-area",
    local: resolve("assets/gallery-sources/tamlois-waiting-area.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
  {
    id: "tamlois-reception-open-view",
    local: resolve("assets/gallery-sources/tamlois-reception-open-view.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
  {
    id: "tamlois-trichology-area",
    local: resolve("assets/gallery-sources/tamlois-trichology-area.jpeg"),
    widths: [480, 960, 1440],
    quality: 78,
  },
];

async function sourceBuffer(image) {
  if (image.local) return readFile(image.local);
  const response = await fetch(image.url, {
    headers: { "User-Agent": "Tamlois static gallery optimizer" },
  });
  if (!response.ok)
    throw new Error(`Could not download ${image.id}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

await mkdir(outputDirectory, { recursive: true });
for (const image of images) {
  const input = await sourceBuffer(image);
  for (const width of image.widths) {
    const output = resolve(outputDirectory, `${image.id}-${width}.webp`);
    const result = await sharp(input)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: image.quality ?? 82, effort: 6, smartSubsample: true })
      .toFile(output);
    process.stdout.write(
      `${image.id}-${width}.webp ${result.width}x${result.height} ${Math.round(result.size / 1024)}KB\n`,
    );
  }
}
