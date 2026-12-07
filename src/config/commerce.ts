export const DEFAULT_INVENIE_STOREFRONT_URL =
  "https://app.invenie.com/store/tamlois";

const INVENIE_STOREFRONT_HOST = "app.invenie.com";
const INVENIE_STOREFRONT_PATH = "/store/tamlois";

export function resolveStorefrontUrl(value?: string): string | null {
  const candidate =
    value === undefined ? DEFAULT_INVENIE_STOREFRONT_URL : value.trim();
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (
      url.protocol !== "https:" ||
      url.hostname !== INVENIE_STOREFRONT_HOST ||
      url.pathname.replace(/\/$/, "") !== INVENIE_STOREFRONT_PATH
    )
      return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export const commerceConfig = {
  provider: import.meta.env.VITE_COMMERCE_PROVIDER === "disabled" ? "disabled" : "paystack",
  storefrontUrl: resolveStorefrontUrl(
    import.meta.env.VITE_INVENIE_STOREFRONT_URL,
  ),
  storefrontSlug: "tamls",
} as const;
