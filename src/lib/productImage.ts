export const PRODUCT_IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/avif";
export const MAX_PRODUCT_IMAGE_SOURCE_BYTES = 10 * 1024 * 1024;
export const MAX_PRODUCT_IMAGE_DATA_URL_LENGTH = 300_000;

const ACCEPTED_TYPES = new Set(PRODUCT_IMAGE_ACCEPT.split(","));
const MAX_OUTPUT_BYTES = 210_000;
const MAX_EDGE = 1_200;

export function validateProductImageFile(
  file: Pick<File, "type" | "size">,
) {
  if (!ACCEPTED_TYPES.has(file.type))
    return "Choose a JPEG, PNG, WebP or AVIF image.";
  if (file.size <= 0) return "Choose a non-empty image file.";
  if (file.size > MAX_PRODUCT_IMAGE_SOURCE_BYTES)
    return "The source image must be 10 MB or smaller.";
  return "";
}

export function validStoredProductImage(value: string) {
  if (value.startsWith("/")) return value.length <= 2_048;
  if (
    value.startsWith("data:image/webp;base64,") &&
    value.length <= MAX_PRODUCT_IMAGE_DATA_URL_LENGTH
  )
    return /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(value);
  try {
    return value.length <= 2_048 && new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function canvasBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("The browser could not process this image.")),
      "image/webp",
      quality,
    );
  });
}

function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("The image could not be read."));
    reader.readAsDataURL(blob);
  });
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("The selected image could not be opened."));
    };
    image.src = objectUrl;
  });
}

export async function prepareProductImage(file: File) {
  const validationError = validateProductImageFile(file);
  if (validationError) throw new Error(validationError);

  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight)
    throw new Error("The selected image has invalid dimensions.");

  const initialScale = Math.min(
    1,
    MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image processing is unavailable in this browser.");

  let width = Math.max(1, Math.round(image.naturalWidth * initialScale));
  let height = Math.max(1, Math.round(image.naturalHeight * initialScale));
  let output: Blob | null = null;

  for (let resizeAttempt = 0; resizeAttempt < 4; resizeAttempt += 1) {
    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    for (const quality of [0.82, 0.72, 0.62, 0.52]) {
      const candidate = await canvasBlob(canvas, quality);
      output = candidate;
      if (candidate.size <= MAX_OUTPUT_BYTES) break;
    }
    if (output && output.size <= MAX_OUTPUT_BYTES) break;
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
  }

  if (!output || output.size > MAX_OUTPUT_BYTES)
    throw new Error(
      "This image could not be reduced enough. Choose a simpler or smaller image.",
    );

  const dataUrl = await blobDataUrl(output);
  if (!validStoredProductImage(dataUrl))
    throw new Error("The optimized image is still too large. Choose another image.");
  return dataUrl;
}
