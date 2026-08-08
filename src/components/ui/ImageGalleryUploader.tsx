import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  GripVertical,
  ImagePlus,
  Loader2,
  RotateCcw,
  Star,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getSessionInsforge } from "../../lib/insforge";
import {
  dedupeProductImages,
  ensurePrimaryImage,
  normalizeProductImages,
  sanitizeImageUrl,
  sortProductImages,
} from "../../lib/imageUtils";
import {
  IMAGE_UPLOAD_ACCEPT,
  optimizeImage,
  readSafeImageDimensions,
  validateImageUploadFile,
} from "../../lib/imageUpload";
import { ProductImage } from "../../types";

interface ImageGalleryUploaderProps {
  images: ProductImage[] | string[];
  onChange: (images: ProductImage[]) => void;
  maxImages?: number;
  productName?: string;
}

type UploadJob = {
  id: string;
  file?: File;
  fileName: string;
  progress: number;
  status: "uploading" | "failed";
  error?: string;
};

const ACCEPTED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);

function makeId(prefix = "img") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function fileFingerprint(file: File) {
  return `${file.name.toLowerCase()}:${file.size}:${file.lastModified}`;
}

export function ImageGalleryUploader({
  images,
  onChange,
  maxImages = 15,
  productName = "Product image",
}: ImageGalleryUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const [inlineError, setInlineError] = useState("");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const seenFileFingerprints = useRef(new Set<string>());

  const normalizedImages = useMemo(
    () => normalizeProductImages(images, productName),
    [images, productName],
  );

  const sortedImages = useMemo(() => sortProductImages(normalizedImages), [normalizedImages]);
  const hasUploading = uploadJobs.some((job) => job.status === "uploading");

  const emitChange = (nextImages: ProductImage[]) => {
    onChange(dedupeProductImages(ensurePrimaryImage(nextImages)).slice(0, maxImages));
  };

  const updateJob = (id: string, patch: Partial<UploadJob>) => {
    setUploadJobs((prev) => prev.map((job) => (job.id === id ? { ...job, ...patch } : job)));
  };

  const removeJob = (id: string) => {
    setUploadJobs((prev) => prev.filter((job) => job.id !== id));
  };

  const uploadFile = async (file: File, jobId: string): Promise<ProductImage | null> => {
    try {
      updateJob(jobId, { progress: 18, status: "uploading", error: undefined });
      const sourceDimensions = await readSafeImageDimensions(file);
      if (!sourceDimensions) {
        throw new Error("The file is not a valid image or its dimensions are too large.");
      }
      const optimizedFile = await optimizeImage(file);
      const dimensions = (await readSafeImageDimensions(optimizedFile)) || sourceDimensions;
      updateJob(jobId, { progress: 46 });

      const extension = optimizedFile.name.split(".").pop()?.toLowerCase() || "webp";
      const safeExtension = ACCEPTED_EXTENSIONS.has(extension) ? extension : "webp";
      const storageName = `${makeId("product")}.${safeExtension}`;
      const storagePath = `products/${storageName}`;

      const sessionInsforge = await getSessionInsforge();
      let uploadResult: Awaited<
        ReturnType<ReturnType<typeof sessionInsforge.storage.from>["upload"]>
      > | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        uploadResult = await sessionInsforge.storage
          .from("uploads")
          .upload(storagePath, optimizedFile);
        const statusCode = (uploadResult.error as { statusCode?: number } | null)?.statusCode;
        if (!uploadResult.error || statusCode !== 429 || attempt === 2) break;
        await new Promise((resolve) => window.setTimeout(resolve, 400 * 2 ** attempt));
      }
      const { data, error } = uploadResult || { data: null, error: new Error("Upload failed.") };

      updateJob(jobId, { progress: 84 });

      if (error) throw error;

      const key = data?.key || storagePath;
      const publicUrl = sessionInsforge.storage.from("uploads").getPublicUrl(key).data?.publicUrl;
      const url = sanitizeImageUrl(publicUrl);

      if (!url) {
        throw new Error("The uploaded image URL could not be read.");
      }

      updateJob(jobId, { progress: 100 });

      return {
        id: makeId(),
        url,
        alt: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ") || productName,
        isPrimary: false,
        order: sortedImages.length,
        key,
        width: dimensions.width,
        height: dimensions.height,
        size: optimizedFile.size,
        mimeType: optimizedFile.type,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed. Please try again.";
      updateJob(jobId, { progress: 0, status: "failed", error: message, file });
      return null;
    }
  };

  const appendUploadedImages = (uploaded: ProductImage[]) => {
    if (uploaded.length === 0) return;
    emitChange([...sortedImages, ...uploaded]);
    toast.success(uploaded.length === 1 ? "Image uploaded" : `${uploaded.length} images uploaded`);
  };

  const processFiles = async (files: File[], replaceImageId?: string) => {
    setInlineError("");

    const currentCount = replaceImageId ? sortedImages.length - 1 : sortedImages.length;
    const remainingSlots = maxImages - currentCount;

    if (remainingSlots <= 0) {
      setInlineError(`You can upload up to ${maxImages} images per product.`);
      return;
    }

    const selectedFiles = replaceImageId ? files.slice(0, 1) : files.slice(0, remainingSlots);

    if (files.length > selectedFiles.length) {
      setInlineError(
        `Only ${remainingSlots} more image${remainingSlots === 1 ? "" : "s"} can be added.`,
      );
    }

    const validFiles: { file: File; jobId: string }[] = [];

    for (const file of selectedFiles) {
      const validationError = validateImageUploadFile(file);
      const fingerprint = fileFingerprint(file);

      if (validationError) {
        setInlineError(validationError);
        continue;
      }

      if (!replaceImageId && seenFileFingerprints.current.has(fingerprint)) {
        setInlineError("That image was already selected. Duplicate uploads are skipped.");
        continue;
      }

      if (!replaceImageId) {
        seenFileFingerprints.current.add(fingerprint);
      }
      const jobId = makeId("upload");
      validFiles.push({ file, jobId });
      setUploadJobs((prev) => [
        ...prev,
        { id: jobId, file, fileName: file.name, progress: 8, status: "uploading" },
      ]);
    }

    if (validFiles.length === 0) return;

    const results: Array<{ jobId: string; image: ProductImage | null }> = [];
    let cursor = 0;
    async function uploadWorker() {
      while (cursor < validFiles.length) {
        const index = cursor;
        cursor += 1;
        const { file, jobId } = validFiles[index];
        results[index] = { jobId, image: await uploadFile(file, jobId) };
      }
    }
    await Promise.all(Array.from({ length: Math.min(2, validFiles.length) }, () => uploadWorker()));
    const uploaded = results
      .map((result) => result.image)
      .filter((image): image is ProductImage => Boolean(image));

    results.forEach((result) => {
      if (result.image) removeJob(result.jobId);
    });

    if (replaceImageId && uploaded[0]) {
      const replaced = sortedImages.map((image) =>
        image.id === replaceImageId
          ? {
              ...uploaded[0],
              id: image.id,
              order: image.order,
              isPrimary: image.isPrimary,
            }
          : image,
      );
      emitChange(replaced);
      toast.success("Image replaced");
      return;
    }

    appendUploadedImages(uploaded);
  };

  const retryUpload = async (job: UploadJob) => {
    if (!job.file) return;
    updateJob(job.id, { status: "uploading", progress: 8, error: undefined });
    const uploaded = await uploadFile(job.file, job.id);
    if (uploaded) {
      removeJob(job.id);
      appendUploadedImages([uploaded]);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      await processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    replaceImageId?: string,
  ) => {
    if (e.target.files?.length) {
      await processFiles(Array.from(e.target.files), replaceImageId);
    }
    e.target.value = "";
  };

  const removeImage = (id: string) => {
    emitChange(sortedImages.filter((image) => image.id !== id));
  };

  const makePrimary = (id: string) => {
    emitChange(sortedImages.map((image) => ({ ...image, isPrimary: image.id === id })));
  };

  const moveImage = (id: string, direction: -1 | 1) => {
    const currentIndex = sortedImages.findIndex((image) => image.id === id);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= sortedImages.length) return;

    const next = [...sortedImages];
    const [moved] = next.splice(currentIndex, 1);
    next.splice(targetIndex, 0, moved);
    emitChange(next.map((image, index) => ({ ...image, order: index })));
  };

  const handleSortDrop = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;

    const draggedIndex = sortedImages.findIndex((image) => image.id === draggedId);
    const targetIndex = sortedImages.findIndex((image) => image.id === targetId);
    if (draggedIndex < 0 || targetIndex < 0) return;

    const next = [...sortedImages];
    const [draggedItem] = next.splice(draggedIndex, 1);
    next.splice(targetIndex, 0, draggedItem);
    emitChange(next.map((image, index) => ({ ...image, order: index })));
    setDraggedId(null);
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={handleDrop}
        className={`relative overflow-hidden rounded-2xl border-2 border-dashed p-4 transition-colors sm:p-5 ${
          isDragging
            ? "border-gold bg-gold/10 shadow-inner"
            : "border-border/80 bg-cream/45 hover:border-gold/60 hover:bg-cream/70"
        }`}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3 text-left">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-cocoa shadow-sm ring-1 ring-border/60">
                <Upload className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">Upload product images</p>
                <p className="mt-1 text-xs leading-relaxed text-mute">
                  Drag images here, browse files, or use the camera. JPG, PNG, WEBP, or AVIF up to
                  10 MB each.
                </p>
              </div>
            </div>
            <div className="inline-flex w-fit items-center rounded-full border border-gold/40 bg-white px-3 py-1 text-xs font-semibold text-cocoa-deep shadow-sm">
              {sortedImages.length}/{maxImages} images
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-4 py-2.5 text-sm font-semibold text-cream shadow-sm transition hover:bg-cocoa focus-within:ring-4 focus-within:ring-gold/20">
              <ImagePlus className="h-4 w-4" />
              Browse files
              <input
                type="file"
                multiple
                accept={IMAGE_UPLOAD_ACCEPT}
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>
            <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-white px-4 py-2.5 text-sm font-semibold text-ink transition hover:border-gold hover:text-cocoa-deep focus-within:ring-4 focus-within:ring-gold/15">
              <Camera className="h-4 w-4" />
              Camera
              <input
                type="file"
                accept={IMAGE_UPLOAD_ACCEPT}
                capture="environment"
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </div>

      {(inlineError || sortedImages.length === 0) && (
        <div
          className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${
            inlineError
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
          role={inlineError ? "alert" : "status"}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{inlineError || "Add at least one product image before saving."}</span>
        </div>
      )}

      {uploadJobs.length > 0 && (
        <div className="space-y-2" aria-live="polite">
          {uploadJobs.map((job) => (
            <div key={job.id} className="rounded-xl border border-border bg-white p-3 shadow-sm">
              <div className="flex items-center gap-3">
                {job.status === "uploading" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-gold" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-red-500" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-ink">{job.fileName}</div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-cream-dark">
                    <div
                      className={`h-full rounded-full transition-all ${
                        job.status === "failed" ? "bg-red-500" : "bg-gold"
                      }`}
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>
                  {job.error && <p className="mt-1 text-xs text-red-600">{job.error}</p>}
                </div>
                {job.status === "failed" && (
                  <button
                    type="button"
                    onClick={() => retryUpload(job)}
                    className="grid h-11 w-11 place-items-center rounded-xl border border-border text-cocoa transition hover:border-gold"
                    aria-label={`Retry ${job.fileName}`}
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {sortedImages.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {sortedImages.map((image, index) => (
            <div
              key={image.id}
              draggable
              onDragStart={(e) => {
                setDraggedId(image.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleSortDrop(image.id);
              }}
              onDragEnd={() => setDraggedId(null)}
              className={`group overflow-hidden rounded-2xl border bg-white shadow-sm transition ${
                draggedId === image.id ? "opacity-60" : "opacity-100"
              } ${image.isPrimary ? "border-gold ring-2 ring-gold/20" : "border-border/70"}`}
            >
              <div className="relative aspect-square bg-cream-dark">
                <img
                  src={image.url}
                  alt={image.alt || productName}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.src = "/assets/p-handbag.webp";
                  }}
                  className="h-full w-full object-cover"
                />

                <div className="absolute left-2 top-2 flex items-center gap-1.5">
                  <span className="rounded-full bg-cocoa-deep/75 px-2 py-1 text-[10px] font-bold text-white backdrop-blur">
                    {index + 1}
                  </span>
                  {image.isPrimary && (
                    <span className="rounded-full bg-gold px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-cocoa-deep shadow-sm">
                      Primary
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-border/60 bg-white p-2">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => makePrimary(image.id)}
                    className={`grid h-11 place-items-center rounded-xl transition ${
                      image.isPrimary
                        ? "bg-gold text-cocoa-deep"
                        : "bg-cream text-cocoa hover:bg-gold/20"
                    }`}
                    aria-label={image.isPrimary ? "Primary image" : "Make image primary"}
                    title={image.isPrimary ? "Primary image" : "Make primary"}
                  >
                    <Star className="h-4 w-4" fill={image.isPrimary ? "currentColor" : "none"} />
                  </button>

                  <label
                    className="grid h-11 cursor-pointer place-items-center rounded-xl bg-cream text-cocoa transition hover:bg-gold/20"
                    title={`Replace image ${index + 1}`}
                  >
                    <Upload className="h-4 w-4" />
                    <span className="sr-only">Replace image {index + 1}</span>
                    <input
                      type="file"
                      accept={IMAGE_UPLOAD_ACCEPT}
                      onChange={(e) => handleFileSelect(e, image.id)}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => removeImage(image.id)}
                    className="grid h-11 place-items-center rounded-xl bg-cream text-cocoa transition hover:bg-red-50 hover:text-red-600"
                    aria-label={`Delete image ${index + 1}`}
                    title={`Delete image ${index + 1}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-[44px_1fr_44px] gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveImage(image.id, -1)}
                    disabled={index === 0}
                    className="grid h-11 place-items-center rounded-xl bg-cream text-cocoa transition hover:bg-gold/20 disabled:opacity-35"
                    aria-label={`Move image ${index + 1} left`}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div
                    className="flex h-11 items-center justify-center gap-1 rounded-xl bg-cocoa-deep/90 text-white"
                    aria-hidden="true"
                  >
                    <GripVertical className="h-4 w-4" />
                    <span className="text-[10px] font-semibold uppercase tracking-wider">Drag</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => moveImage(image.id, 1)}
                    disabled={index === sortedImages.length - 1}
                    className="grid h-11 place-items-center rounded-xl bg-cream text-cocoa transition hover:bg-gold/20 disabled:opacity-35"
                    aria-label={`Move image ${index + 1} right`}
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="rounded-xl bg-cream/60 px-3 py-2 text-xs text-mute">
        {hasUploading ? "Uploading images..." : "The first image becomes primary automatically."}
      </p>
    </div>
  );
}
