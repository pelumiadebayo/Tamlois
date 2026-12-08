import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { products as placeholderProducts } from "../data/content";
import { DEFAULT_INVENIE_STOREFRONT_URL } from "../config/commerce";
import { db, firebaseEnabled } from "../lib/firebase";
import type {
  FeaturedProduct,
  FeaturedProductInput,
  ProductSettings,
} from "../types";

const PRODUCTS_COLLECTION = "products";
const SETTINGS_DOCUMENT = "productSettings/homepage";
const DEMO_PRODUCTS_KEY = "tamlois-featured-products-demo-v1";
const DEMO_SETTINGS_KEY = "tamlois-product-settings-demo-v1";
const PRODUCT_SLOTS = ["slot-1", "slot-2", "slot-3", "slot-4"] as const;

export const MAX_FEATURED_PRODUCTS = PRODUCT_SLOTS.length;

const demoProducts: FeaturedProduct[] = placeholderProducts
  .slice(0, MAX_FEATURED_PRODUCTS)
  .map((product, index) => ({
    id: PRODUCT_SLOTS[index],
    name: product.title,
    price: product.price,
    imageUrl: product.image,
    productUrl: DEFAULT_INVENIE_STOREFRONT_URL,
    displayOrder: index + 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));

function ordered(products: FeaturedProduct[]) {
  return [...products]
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name))
    .slice(0, MAX_FEATURED_PRODUCTS);
}

function readDemoProducts() {
  try {
    const saved = localStorage.getItem(DEMO_PRODUCTS_KEY);
    return saved ? ordered(JSON.parse(saved) as FeaturedProduct[]) : demoProducts;
  } catch {
    return demoProducts;
  }
}

function writeDemoProducts(products: FeaturedProduct[]) {
  localStorage.setItem(DEMO_PRODUCTS_KEY, JSON.stringify(ordered(products)));
}

function requireFirestore() {
  if (!db) throw new Error("Firebase products are not configured.");
  return db;
}

export const featuredProductRepository = {
  isDemo: !firebaseEnabled,

  async list(): Promise<FeaturedProduct[]> {
    if (!firebaseEnabled) return readDemoProducts();
    const firestore = requireFirestore();
    const snapshot = await getDocs(
      query(
        collection(firestore, PRODUCTS_COLLECTION),
        orderBy("displayOrder", "asc"),
      ),
    );
    return ordered(
      snapshot.docs.map((item) => item.data() as FeaturedProduct),
    );
  },

  async getSettings(): Promise<ProductSettings> {
    if (!firebaseEnabled) {
      try {
        const saved = localStorage.getItem(DEMO_SETTINGS_KEY);
        return saved ? (JSON.parse(saved) as ProductSettings) : { showPrices: true };
      } catch {
        return { showPrices: true };
      }
    }
    const snapshot = await getDoc(doc(requireFirestore(), SETTINGS_DOCUMENT));
    return snapshot.exists()
      ? (snapshot.data() as ProductSettings)
      : { showPrices: true };
  },

  async createAsAdmin(input: FeaturedProductInput): Promise<void> {
    const products = await this.list();
    const slot = PRODUCT_SLOTS.find(
      (candidate) => !products.some((product) => product.id === candidate),
    );
    if (!slot)
      throw new Error("Only four featured products can be added. Remove one before adding another.");
    const displayOrder = PRODUCT_SLOTS.indexOf(slot) + 1;
    if (!firebaseEnabled) {
      const now = new Date().toISOString();
      writeDemoProducts([
        ...products,
        { ...input, id: slot, displayOrder, createdAt: now, updatedAt: now },
      ]);
      return;
    }
    await setDoc(doc(requireFirestore(), PRODUCTS_COLLECTION, slot), {
      ...input,
      id: slot,
      displayOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  },

  async updateAsAdmin(id: string, input: FeaturedProductInput): Promise<void> {
    if (!PRODUCT_SLOTS.includes(id as (typeof PRODUCT_SLOTS)[number]))
      throw new Error("That product slot is invalid.");
    if (!firebaseEnabled) {
      const products = readDemoProducts();
      writeDemoProducts(
        products.map((product) =>
          product.id === id
            ? { ...product, ...input, updatedAt: new Date().toISOString() }
            : product,
        ),
      );
      return;
    }
    await updateDoc(doc(requireFirestore(), PRODUCTS_COLLECTION, id), {
      ...input,
      updatedAt: serverTimestamp(),
    });
  },

  async deleteAsAdmin(id: string): Promise<void> {
    if (!firebaseEnabled) {
      const remaining = readDemoProducts().filter((product) => product.id !== id);
      writeDemoProducts(
        remaining.map((product, index) => ({
          ...product,
          displayOrder: index + 1,
          updatedAt: new Date().toISOString(),
        })),
      );
      return;
    }
    await deleteDoc(doc(requireFirestore(), PRODUCTS_COLLECTION, id));
  },

  async setShowPricesAsAdmin(showPrices: boolean): Promise<void> {
    if (!firebaseEnabled) {
      localStorage.setItem(
        DEMO_SETTINGS_KEY,
        JSON.stringify({ showPrices, updatedAt: new Date().toISOString() }),
      );
      return;
    }
    await setDoc(doc(requireFirestore(), SETTINGS_DOCUMENT), {
      showPrices,
      updatedAt: serverTimestamp(),
    });
  },
};
