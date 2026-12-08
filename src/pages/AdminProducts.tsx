import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ProductCard } from "../components/Cards";
import {
  PRODUCT_IMAGE_ACCEPT,
  prepareProductImage,
  validStoredProductImage,
} from "../lib/productImage";
import {
  featuredProductRepository,
  MAX_FEATURED_PRODUCTS,
} from "../repositories/featuredProductRepository";
import type { FeaturedProduct, FeaturedProductInput } from "../types";

type ProductFormState = {
  name: string;
  price: string;
  imageUrl: string;
  productUrl: string;
};

const emptyForm: ProductFormState = {
  name: "",
  price: "",
  imageUrl: "",
  productUrl: "https://app.invenie.com/store/tamlois",
};

function friendlyError(error: unknown) {
  const message =
    error instanceof Error ? error.message : "The product operation failed.";
  if (
    message.includes("permission-denied") ||
    message.includes("Missing or insufficient permissions")
  )
    return "Firestore did not authorize this product change. Confirm the owner UID and deploy the updated Firestore Rules.";
  return message;
}

function validInvenieUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "app.invenie.com";
  } catch {
    return false;
  }
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<FeaturedProduct[]>([]);
  const [showPrices, setShowPrices] = useState(true);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<FeaturedProduct | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageFileName, setImageFileName] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const [nextProducts, settings] = await Promise.all([
        featuredProductRepository.list(),
        featuredProductRepository.getSettings(),
      ]);
      setProducts(nextProducts);
      setShowPrices(settings.showPrices);
      setState("ready");
    } catch (nextError) {
      setError(friendlyError(nextError));
      setState("error");
    }
  }, []);

  useEffect(() => void load(), [load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setImageFileName("");
    setError("");
    setFormOpen(true);
  }

  function openEdit(product: FeaturedProduct) {
    setEditing(product);
    setForm({
      name: product.name,
      price: String(product.price),
      imageUrl: product.imageUrl,
      productUrl: product.productUrl,
    });
    setImageFileName("");
    setError("");
    setFormOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = form.name.trim();
    const price = Number(form.price);
    const imageUrl = form.imageUrl.trim();
    const productUrl = form.productUrl.trim();
    if (!name) return setError("Product name is required.");
    if (form.price.trim() === "" || !Number.isFinite(price) || price < 0)
      return setError("Enter a valid product price in naira.");
    if (!validStoredProductImage(imageUrl))
      return setError("Choose a valid product image to upload.");
    if (!validInvenieUrl(productUrl))
      return setError("Enter an HTTPS product link from app.invenie.com.");

    const input: FeaturedProductInput = { name, price, imageUrl, productUrl };
    const wasEditing = Boolean(editing);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (editing)
        await featuredProductRepository.updateAsAdmin(editing.id, input);
      else await featuredProductRepository.createAsAdmin(input);
      setFormOpen(false);
      setEditing(null);
      setNotice(wasEditing ? "Featured product updated." : "Featured product added.");
      await load();
    } catch (nextError) {
      setError(friendlyError(nextError));
    } finally {
      setBusy(false);
    }
  }

  async function selectImage(file: File | undefined) {
    if (!file) return;
    setImageProcessing(true);
    setError("");
    try {
      const imageUrl = await prepareProductImage(file);
      setForm((current) => ({ ...current, imageUrl }));
      setImageFileName(file.name);
    } catch (nextError) {
      setError(friendlyError(nextError));
      setImageFileName("");
    } finally {
      setImageProcessing(false);
    }
  }

  async function remove(product: FeaturedProduct) {
    if (!window.confirm(`Permanently remove “${product.name}” from featured products?`))
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await featuredProductRepository.deleteAsAdmin(product.id);
      setNotice(`${product.name} was removed.`);
      await load();
    } catch (nextError) {
      setError(friendlyError(nextError));
    } finally {
      setBusy(false);
    }
  }

  async function changePriceVisibility(nextValue: boolean) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await featuredProductRepository.setShowPricesAsAdmin(nextValue);
      setShowPrices(nextValue);
      setNotice(nextValue ? "Product prices are now visible." : "Product prices are now hidden.");
    } catch (nextError) {
      setError(friendlyError(nextError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-[var(--forest-700)]">
            Homepage catalogue
          </p>
          <h1 className="mt-2 font-display text-4xl text-[var(--forest-950)]">
            Featured products
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Manage the four products displayed on the homepage. Each product
            opens its Invenie link in a new tab.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={openCreate}
          disabled={busy || products.length >= MAX_FEATURED_PRODUCTS}
        >
          <Plus size={17} /> Add product
        </button>
      </div>

      {featuredProductRepository.isDemo && (
        <p className="mb-5 rounded-[12px] bg-[var(--color-state-warning-surface)] p-4 text-sm text-[var(--color-state-warning)]">
          <strong>Demo mode:</strong> changes are stored only in this browser.
          Firebase mode stores them in Firestore.
        </p>
      )}

      <section className="surface mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-bold text-[var(--forest-950)]">Homepage prices</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            One control applies to every featured product card.
          </p>
        </div>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-[var(--forest-800)]"
            checked={showPrices}
            disabled={busy || state !== "ready"}
            onChange={(event) => void changePriceVisibility(event.target.checked)}
          />
          Show all product prices
        </label>
      </section>

      {notice && (
        <p className="mb-5 rounded-[12px] bg-[var(--forest-50)] p-4 text-sm font-semibold text-[var(--forest-800)]" role="status">
          {notice}
        </p>
      )}
      {error && !formOpen && (
        <p className="mb-5 rounded-[12px] bg-[var(--color-state-error-surface)] p-4 text-sm text-[var(--color-state-error)]" role="alert">
          {error}
        </p>
      )}
      {state === "loading" && <p className="surface p-6" role="status">Loading featured products…</p>}
      {state === "error" && <button className="btn btn-secondary" onClick={() => void load()}>Retry</button>}
      {state === "ready" && products.length === 0 && (
        <section className="surface p-8 text-center">
          <h2 className="font-display text-3xl">No featured products yet</h2>
          <p className="mt-3 text-sm text-[var(--muted)]">Add the first product to populate the homepage section.</p>
        </section>
      )}
      {state === "ready" && products.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {products.map((product) => (
            <article key={product.id} className="surface overflow-hidden p-3">
              <ProductCard product={product} sourcePage="admin" showPrice={showPrices} />
              <div className="mt-3 flex flex-wrap gap-2 px-1 pb-1">
                <button className="btn btn-secondary" onClick={() => openEdit(product)} disabled={busy}>
                  <Pencil size={16} /> Edit
                </button>
                <button className="btn btn-secondary" onClick={() => void remove(product)} disabled={busy}>
                  <Trash2 size={16} /> Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {formOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[rgba(9,35,26,.58)] p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFormOpen(false);
          }}
        >
          <section className="surface my-8 w-full max-w-3xl p-5 sm:p-7" role="dialog" aria-modal="true" aria-labelledby="product-form-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[.12em] text-[var(--forest-700)]">Featured product</p>
                <h2 id="product-form-title" className="mt-2 font-display text-3xl text-[var(--forest-950)]">{editing ? "Edit product" : "Add product"}</h2>
              </div>
              <button type="button" className="icon-button" aria-label="Close product form" onClick={() => setFormOpen(false)}><X size={20} /></button>
            </div>
            {error && <p className="mt-5 rounded-[12px] bg-[var(--color-state-error-surface)] p-4 text-sm text-[var(--color-state-error)]" role="alert">{error}</p>}
            <form className="mt-6 grid gap-5 md:grid-cols-2" onSubmit={submit}>
              <label className="field md:col-span-2">
                <span>Product name (required)</span>
                <input className="control" value={form.name} maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
              </label>
              <label className="field">
                <span>Price in naira (required)</span>
                <input className="control" type="number" min="0" max="50000000" step="1" inputMode="numeric" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required />
              </label>
              <label className="field">
                <span>
                  Product image {editing ? "(upload to replace)" : "(required)"}
                </span>
                <span className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[10px] border border-[var(--line)] bg-white px-4 text-sm font-semibold text-[var(--forest-800)] focus-within:ring-2 focus-within:ring-[var(--forest-600)]">
                  <ImagePlus size={18} aria-hidden="true" />
                  <span>
                    {imageProcessing
                      ? "Optimizing image…"
                      : imageFileName ||
                        (editing ? "Choose replacement image" : "Choose image")}
                  </span>
                  <input
                    className="sr-only"
                    type="file"
                    accept={PRODUCT_IMAGE_ACCEPT}
                    required={!editing && !form.imageUrl}
                    disabled={busy || imageProcessing}
                    onChange={(event) =>
                      void selectImage(event.target.files?.[0])
                    }
                  />
                </span>
                <small className="text-xs leading-5 text-[var(--muted)]">
                  JPEG, PNG, WebP or AVIF, up to 10 MB. The image is resized and
                  converted to WebP automatically.
                </small>
              </label>
              <label className="field md:col-span-2">
                <span>Invenie product URL (required)</span>
                <input className="control" type="url" value={form.productUrl} maxLength={500} onChange={(event) => setForm({ ...form, productUrl: event.target.value })} required />
              </label>
              {form.imageUrl && validStoredProductImage(form.imageUrl) && (
                <div className="md:col-span-2">
                  <p className="mb-2 text-xs font-bold uppercase tracking-[.12em] text-[var(--forest-700)]">Image preview</p>
                  <img src={form.imageUrl} alt="Product preview" className="aspect-[4/3] max-h-64 w-full rounded-[14px] bg-[var(--forest-50)] object-contain" />
                </div>
              )}
              <div className="flex flex-wrap gap-3 md:col-span-2">
                <button type="submit" className="btn btn-primary" disabled={busy || imageProcessing}>{busy ? "Saving…" : imageProcessing ? "Preparing image…" : editing ? "Save changes" : "Add product"}</button>
                <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
                {editing && <a href={editing.productUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">Open product <ExternalLink size={16} /></a>}
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
