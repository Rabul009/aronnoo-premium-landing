import { Product, ProductImage } from "../types";

export const FALLBACK_PRODUCT_IMAGE = "/assets/p-handbag.webp";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const MAX_IMAGE_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 12_000;
const MAX_IMAGE_PIXELS = 40_000_000;
const ACCEPTED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);
const ACCEPTED_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export const IMAGE_UPLOAD_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif";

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

export function validateImageUploadFile(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  if (!ACCEPTED_IMAGE_EXTENSIONS.has(extension) || !ACCEPTED_IMAGE_MIME_TYPES.has(file.type)) {
    return "Only JPG, JPEG, PNG, WEBP, and AVIF images are supported.";
  }
  if (file.size <= 0 || file.size > MAX_IMAGE_FILE_SIZE) {
    return "Each image must be larger than 0 bytes and no more than 10 MB.";
  }
  return "";
}

export async function readSafeImageDimensions(file: File) {
  return new Promise<{ width: number; height: number } | null>((resolve) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    const finish = (value: { width: number; height: number } | null) => {
      URL.revokeObjectURL(objectUrl);
      resolve(value);
    };
    image.onload = () => {
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (
        width < 1 ||
        height < 1 ||
        width > MAX_IMAGE_DIMENSION ||
        height > MAX_IMAGE_DIMENSION ||
        width * height > MAX_IMAGE_PIXELS
      ) {
        finish(null);
        return;
      }
      finish({ width, height });
    };
    image.onerror = () => finish(null);
    image.src = objectUrl;
  });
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

  if (!sanitized.startsWith("http") || sanitized.includes("w=")) {
    return undefined;
  }

  const separator = sanitized.includes("?") ? "&" : "?";
  return [480, 768, 1024, 1400]
    .map((width) => `${sanitized}${separator}w=${width}&q=80 ${width}w`)
    .join(", ");
}

export const optimizeImage = async (file: File, maxWidth = 1600, quality = 0.86): Promise<File> => {
  return new Promise((resolve) => {
    if (
      !file.type.startsWith("image/") ||
      file.type === "image/gif" ||
      file.type === "image/svg+xml"
    ) {
      resolve(file);
      return;
    }

    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);

      let width = img.width;
      let height = img.height;

      const scale = Math.min(1, maxWidth / width, maxWidth / height);
      if (scale < 1) {
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }

          const baseName = file.name.replace(/\.[^.]+$/, "");
          resolve(
            new File([blob], `${baseName}.webp`, {
              type: "image/webp",
              lastModified: Date.now(),
            }),
          );
        },
        "image/webp",
        quality,
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };

    img.src = url;
  });
};
