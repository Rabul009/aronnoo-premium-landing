const MAX_IMAGE_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 12_000;
const MAX_IMAGE_PIXELS = 40_000_000;
const ACCEPTED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);
const ACCEPTED_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export const IMAGE_UPLOAD_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif";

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

export const optimizeImage = async (file: File, maxWidth = 2000, quality = 0.82): Promise<File> =>
  new Promise((resolve) => {
    if (
      !file.type.startsWith("image/") ||
      file.type === "image/gif" ||
      file.type === "image/svg+xml"
    ) {
      resolve(file);
      return;
    }

    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxWidth / image.width, maxWidth / image.height);
      const width = Math.round(image.width * scale);
      const height = Math.round(image.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext("2d", { alpha: false });
      if (!context) {
        resolve(file);
        return;
      }

      context.drawImage(image, 0, 0, width, height);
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

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    image.src = objectUrl;
  });
