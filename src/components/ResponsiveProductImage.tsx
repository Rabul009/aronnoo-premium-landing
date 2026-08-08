import { useState, type ImgHTMLAttributes } from "react";

const DEFAULT_WIDTHS = [320, 480, 640, 960, 1280];

type ImageProvider = "insforge" | "unsplash" | "external";

function optimizedLocalSource(source: string) {
  if (/^(?:\/assets\/|\/images\/(?:about|categories)\/).+\.(?:jpe?g|png)$/i.test(source)) {
    return source.replace(/\.(?:jpe?g|png)$/i, ".webp");
  }
  return source;
}

function getImageProvider(value: string): ImageProvider {
  try {
    const url = new URL(value);
    if (
      /(^|\.)insforge\.(app|site)$/i.test(url.hostname) &&
      /\/(storage|object|files?)\//i.test(url.pathname)
    ) {
      return "insforge";
    }
    if (url.hostname === "images.unsplash.com") return "unsplash";
    return "external";
  } catch {
    return "external";
  }
}

function transformedUrl(source: string, width: number) {
  const provider = getImageProvider(source);
  if (provider === "external") return source;
  const url = new URL(source);
  if (provider === "unsplash") {
    url.searchParams.set("auto", "format");
    url.searchParams.set("fit", "max");
    url.searchParams.set("w", String(width));
    url.searchParams.set("q", "82");
  } else {
    url.searchParams.set("width", String(width));
    url.searchParams.set("quality", "82");
    url.searchParams.set("format", "webp");
  }
  return url.toString();
}

type ResponsiveProductImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet"> & {
  src: string;
  fallbackSrc?: string;
  widths?: number[];
};

export function ResponsiveProductImage({
  src,
  fallbackSrc,
  widths = DEFAULT_WIDTHS,
  sizes = "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw",
  loading = "lazy",
  decoding = "async",
  onError,
  ...props
}: ResponsiveProductImageProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const effectiveSource = failedSource === src && fallbackSrc ? fallbackSrc : src;
  const optimizedSource = optimizedLocalSource(effectiveSource);
  const supportsTransforms = getImageProvider(optimizedSource) !== "external";
  const responsiveWidths = [...new Set(widths)]
    .filter((width) => Number.isInteger(width) && width >= 160 && width <= 2_000)
    .sort((left, right) => left - right);
  const largestWidth = responsiveWidths.at(-1) || 1280;

  return (
    <img
      {...props}
      src={transformedUrl(optimizedSource, largestWidth)}
      srcSet={
        supportsTransforms
          ? responsiveWidths
              .map((width) => `${transformedUrl(optimizedSource, width)} ${width}w`)
              .join(", ")
          : undefined
      }
      sizes={supportsTransforms ? sizes : undefined}
      loading={loading}
      decoding={decoding}
      onError={(event) => {
        if (fallbackSrc && effectiveSource !== fallbackSrc) setFailedSource(src);
        onError?.(event);
      }}
    />
  );
}
