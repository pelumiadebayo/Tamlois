import { describe, expect, it } from "vitest";
import {
  MAX_PRODUCT_IMAGE_DATA_URL_LENGTH,
  validateProductImageFile,
  validStoredProductImage,
} from "../lib/productImage";

describe("featured product image uploads", () => {
  it("accepts supported source images within the upload limit", () => {
    expect(
      validateProductImageFile({ type: "image/jpeg", size: 2_000_000 }),
    ).toBe("");
    expect(
      validateProductImageFile({ type: "image/avif", size: 2_000_000 }),
    ).toBe("");
  });

  it("rejects unsupported or oversized source files", () => {
    expect(
      validateProductImageFile({ type: "image/svg+xml", size: 1_000 }),
    ).toMatch(/JPEG, PNG, WebP or AVIF/);
    expect(
      validateProductImageFile({ type: "image/png", size: 11 * 1024 * 1024 }),
    ).toMatch(/10 MB/);
  });

  it("accepts optimized WebP data and rejects unsafe data URLs", () => {
    expect(validStoredProductImage("data:image/webp;base64,AAAA")).toBe(true);
    expect(validStoredProductImage("data:text/html;base64,AAAA")).toBe(false);
    expect(
      validStoredProductImage(
        `data:image/webp;base64,${"A".repeat(MAX_PRODUCT_IMAGE_DATA_URL_LENGTH)}`,
      ),
    ).toBe(false);
  });

  it("keeps legacy product paths readable during migration", () => {
    expect(validStoredProductImage("/media/product.webp")).toBe(true);
    expect(validStoredProductImage("https://example.com/product.webp")).toBe(
      true,
    );
  });
});
