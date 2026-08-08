import { Product, ProductImage } from "../types";

export const FALLBACK_PRODUCT_IMAGE = "/assets/p-handbag.webp";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

type RawProductImage = ProductImage | string | null | undefined;

function stableId(value: string, index = 0) {
  let hash = 0;
  const source = `${value}:${index}`;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash << 5) - hash + source.charCodeAt(i);
    hash |= 0;
  }
  return `img_${Math.abs(hash).toString(36)}`;
}

export function sanitizeImageUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function sortProductImages(images: ProductImage[]) {
  return [...images].sort((a, b) => {
    const left = Number.isFinite(a.order) ? a.order : 0;
    const right = Number.isFinite(b.order) ? b.order : 0;
    return left - right;
  });
}

export function ensurePrimaryImage(images: ProductImage[]) {
  const ordered = sortProductImages(images).map((image, index) => ({
    ...image,
    order: index,
  }));

  if (ordered.length === 0) return ordered;

  const firstPrimaryIndex = ordered.findIndex((image) => image.isPrimary);
  const primaryIndex = firstPrimaryIndex === -1 ? 0 : firstPrimaryIndex;

  return ordered.map((image, index) => ({
    ...image,
    isPrimary: index === primaryIndex,
  }));
}

export function dedupeProductImages(images: ProductImage[]) {
  const seen = new Set<string>();
  const deduped: ProductImage[] = [];

  for (const image of images) {
    const normalizedUrl = sanitizeImageUrl(image.url);
    if (!normalizedUrl) continue;
    const key = normalizedUrl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({ ...image, url: normalizedUrl });
  }

  return ensurePrimaryImage(deduped);
}

function imageFromRaw(
  raw: RawProductImage,
  index: number,
  fallbackAlt: string,
): ProductImage | null {
  if (typeof raw === "string") {
    const url = sanitizeImageUrl(raw);
    if (!url) return null;
    return {
      id: stableId(url, index),
      url,
      alt: fallbackAlt,
      isPrimary: index === 0,
      order: index,
    };
  }

  if (!raw || typeof raw !== "object") return null;

  const url = sanitizeImageUrl(raw.url);
  if (!url) return null;

  return {
    id: raw.id || stableId(url, index),
    url,
    alt: typeof raw.alt === "string" && raw.alt.trim() ? raw.alt.trim() : fallbackAlt,
    isPrimary: Boolean(raw.isPrimary),
    order: Number.isFinite(raw.order) ? raw.order : index,
    key: typeof raw.key === "string" ? raw.key : undefined,
    width: Number.isFinite(raw.width) ? raw.width : undefined,
    height: Number.isFinite(raw.height) ? raw.height : undefined,
    size: Number.isFinite(raw.size) ? raw.size : undefined,
    mimeType: typeof raw.mimeType === "string" ? raw.mimeType : undefined,
  };
}

export function normalizeProductImages(
  productOrImages: Product | RawProductImage[] | null | undefined,
  fallbackAlt = "Product image",
) {
  const product = Array.isArray(productOrImages) ? undefined : productOrImages;
  const rawImages = Array.isArray(productOrImages) ? productOrImages : product?.images || [];
  const name = product?.name || fallbackAlt;
  const normalized = rawImages
    .map((raw, index) => imageFromRaw(raw, index, name))
    .filter((image): image is ProductImage => Boolean(image));

  if (normalized.length === 0) {
    const legacyUrl = sanitizeImageUrl(product?.image_url || product?.img);
    if (legacyUrl) {
      normalized.push({
        id: stableId(legacyUrl),
        url: legacyUrl,
        alt: name,
        isPrimary: true,
        order: 0,
      });
    }
  }

  return dedupeProductImages(normalized);
}

export function getPrimaryImage(product: Product | null | undefined): string {
  const images = normalizeProductImages(product);
  return images.find((image) => image.isPrimary)?.url || images[0]?.url || FALLBACK_PRODUCT_IMAGE;
}

export function getProductImageUrls(product: Product | null | undefined): string[] {
  const urls = normalizeProductImages(product).map((image) => image.url);
  return urls.length > 0 ? urls : [FALLBACK_PRODUCT_IMAGE];
}

export const getAllImages = getProductImageUrls;

export function getPrimaryProductImage(product: Product | null | undefined) {
  const images = normalizeProductImages(product);
  return images.find((image) => image.isPrimary) || images[0];
}

export function prepareProductImagesForSave(images: RawProductImage[], fallbackAlt: string) {
  return normalizeProductImages(images, fallbackAlt).slice(0, 15);
}

export function getImageSrcSet(url: string) {
  const sanitized = sanitizeImageUrl(url);
  if (!sanitized) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(sanitized);
  } catch {
    return undefined;
  }
  if (
    !/(^|\.)insforge\.(app|site)$/i.test(parsed.hostname) ||
    !/\/(storage|object|files?)\//i.test(parsed.pathname)
  ) {
    return undefined;
  }
  return [480, 768, 1024, 1400]
    .map((width) => {
      const candidate = new URL(parsed);
      candidate.searchParams.set("width", String(width));
      candidate.searchParams.set("quality", "82");
      candidate.searchParams.set("format", "webp");
      return `${candidate.toString()} ${width}w`;
    })
    .join(", ");
}
