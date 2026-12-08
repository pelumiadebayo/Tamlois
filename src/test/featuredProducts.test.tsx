import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../lib/firebase", () => ({ db: null, firebaseEnabled: false }));
import { ProductCard } from "../components/Cards";
import {
  featuredProductRepository,
  MAX_FEATURED_PRODUCTS,
} from "../repositories/featuredProductRepository";
import type { FeaturedProduct } from "../types";

const product: FeaturedProduct = {
  id: "slot-1",
  name: "Botanical scalp oil",
  price: 10000,
  imageUrl: "/media/product-fallback.svg",
  productUrl: "https://app.invenie.com/store/tamlois",
  displayOrder: 1,
  createdAt: "2026-12-07T09:00:00.000Z",
  updatedAt: "2026-12-07T09:00:00.000Z",
};

describe("featured products", () => {
  beforeEach(() => localStorage.clear());

  it("caps the owner-managed catalogue at four products", async () => {
    expect((await featuredProductRepository.list()).length).toBe(3);
    await featuredProductRepository.createAsAdmin({
      name: "Fourth product",
      price: 12000,
      imageUrl: "/media/product-fallback.svg",
      productUrl: "https://app.invenie.com/store/tamlois",
    });
    expect((await featuredProductRepository.list()).length).toBe(
      MAX_FEATURED_PRODUCTS,
    );
    await expect(
      featuredProductRepository.createAsAdmin({
        name: "Fifth product",
        price: 14000,
        imageUrl: "/media/product-fallback.svg",
        productUrl: "https://app.invenie.com/store/tamlois",
      }),
    ).rejects.toThrow(/Only four featured products/);
  });

  it("persists the global price visibility control", async () => {
    await featuredProductRepository.setShowPricesAsAdmin(false);
    expect(await featuredProductRepository.getSettings()).toMatchObject({
      showPrices: false,
    });
  });

  it("hides or displays the price without removing the product link", () => {
    const { rerender } = render(
      <MemoryRouter>
        <ProductCard product={product} showPrice={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/10,000/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Shop Botanical scalp oil on Invenie/ }),
    ).toHaveAttribute("href", product.productUrl);

    rerender(
      <MemoryRouter>
        <ProductCard product={product} showPrice />
      </MemoryRouter>,
    );
    expect(screen.getByText(/10,000/)).toBeInTheDocument();
  });
});
