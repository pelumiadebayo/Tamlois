import { useCallback, useEffect, useState } from "react";
import { featuredProductRepository } from "../repositories/featuredProductRepository";
import type { FeaturedProduct } from "../types";

export function useProducts() {
  const [products, setProducts] = useState<FeaturedProduct[]>([]);
  const [showPrices, setShowPrices] = useState(true);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const load = useCallback(async () => {
    setState("loading");
    try {
      const [nextProducts, settings] = await Promise.all([
        featuredProductRepository.list(),
        featuredProductRepository.getSettings(),
      ]);
      setProducts(nextProducts);
      setShowPrices(settings.showPrices);
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);
  useEffect(() => void load(), [load]);
  return {
    products,
    showPrices,
    state,
    retry: load,
    isDemo: featuredProductRepository.isDemo,
  };
}
