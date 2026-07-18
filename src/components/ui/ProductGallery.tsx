import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { AnimatePresence, motion } from "../../lib/motion-lite";
import { FALLBACK_PRODUCT_IMAGE, getImageSrcSet } from "../../lib/imageUtils";

interface ProductGalleryProps {
  images: string[];
  productName: string;
  badge?: string;
}

function imageAlt(productName: string, index: number) {
  return `${productName} view ${index + 1}`;
}

function touchDistance(touches: React.TouchList) {
  if (touches.length < 2) return 0;
  const first = touches[0];
  const second = touches[1];
  return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
}

export function ProductGallery({ images, productName, badge }: ProductGalleryProps) {
  const displayImages = useMemo(
    () => (images.length > 0 ? images : [FALLBACK_PRODUCT_IMAGE]),
    [images],
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isHoverZoomed, setIsHoverZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState("50% 50%");
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const swipeStartX = useRef<number | null>(null);
  const pinchStartDistance = useRef<number | null>(null);
  const lightboxRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [emblaRef, emblaApi] = useEmblaCarousel({ align: "start", loop: false });

  const activeImage = displayImages[activeIndex] || displayImages[0];
  const hasManyImages = displayImages.length > 1;

  const goToImage = useCallback(
    (index: number) => {
      const nextIndex = Math.max(0, Math.min(index, displayImages.length - 1));
      setActiveIndex(nextIndex);
      emblaApi?.scrollTo(nextIndex);
    },
    [displayImages.length, emblaApi],
  );

  const nextImage = useCallback(() => {
    goToImage((activeIndex + 1) % displayImages.length);
  }, [activeIndex, displayImages.length, goToImage]);

  const prevImage = useCallback(() => {
    goToImage((activeIndex - 1 + displayImages.length) % displayImages.length);
  }, [activeIndex, displayImages.length, goToImage]);

  const openLightbox = useCallback(() => {
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIsLightboxOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setIsLightboxOpen(false);
  }, []);

  useEffect(() => {
    if (!emblaApi) return;

    const syncSelected = () => {
      setActiveIndex(emblaApi.selectedScrollSnap());
    };

    emblaApi.on("select", syncSelected);
    syncSelected();

    return () => {
      emblaApi.off("select", syncSelected);
    };
  }, [emblaApi]);

  useEffect(() => {
    const indexesToPreload = [activeIndex - 1, activeIndex + 1].filter(
      (index) => index >= 0 && index < displayImages.length,
    );

    indexesToPreload.forEach((index) => {
      const preloaded = new Image();
      preloaded.src = displayImages[index];
    });
  }, [activeIndex, displayImages]);

  useEffect(() => {
    if (!isLightboxOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowRight") nextImage();
      if (e.key === "ArrowLeft") prevImage();
      if (e.key === "Tab") {
        const focusable = Array.from(
          lightboxRef.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ) ?? [],
        ).filter((element) => !element.hasAttribute("hidden"));

        if (focusable.length === 0) {
          e.preventDefault();
          lightboxRef.current?.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus();
      returnFocusRef.current = null;
    };
  }, [closeLightbox, isLightboxOpen, nextImage, prevImage]);

  useEffect(() => {
    if (!isLightboxOpen) {
      setLightboxZoom(1);
    }
  }, [isLightboxOpen]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setZoomOrigin(`${x}% ${y}%`);
  };

  const handleGalleryKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      nextImage();
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      prevImage();
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openLightbox();
    }
  };

  const handleLightboxTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      swipeStartX.current = e.touches[0].clientX;
    }
    if (e.touches.length === 2) {
      pinchStartDistance.current = touchDistance(e.touches);
    }
  };

  const handleLightboxTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistance.current) {
      const nextDistance = touchDistance(e.touches);
      const scale = Math.max(1, Math.min(3, nextDistance / pinchStartDistance.current));
      setLightboxZoom(scale);
    }
  };

  const handleLightboxTouchEnd = (e: React.TouchEvent) => {
    if (e.changedTouches.length === 1 && swipeStartX.current !== null) {
      const deltaX = e.changedTouches[0].clientX - swipeStartX.current;
      if (Math.abs(deltaX) > 60) {
        if (deltaX < 0) nextImage();
        if (deltaX > 0) prevImage();
      }
    }
    swipeStartX.current = null;
    pinchStartDistance.current = null;
  };

  return (
    <>
      <div
        className="relative flex min-w-0 flex-col gap-3 md:flex-row md:gap-4"
        onKeyDown={handleGalleryKeyDown}
      >
        {hasManyImages && (
          <div className="hidden max-h-[640px] w-20 shrink-0 flex-col gap-3 overflow-y-auto pr-1 md:flex">
            {displayImages.map((img, index) => (
              <button
                key={`${img}-${index}`}
                type="button"
                onClick={() => goToImage(index)}
                className={`relative aspect-square w-full shrink-0 overflow-hidden rounded-xl border-2 bg-white transition ${
                  activeIndex === index
                    ? "border-gold shadow-md shadow-gold/20"
                    : "border-transparent opacity-70 hover:border-border hover:opacity-100"
                }`}
                aria-label={`Show ${imageAlt(productName, index)}`}
                aria-current={activeIndex === index}
              >
                <img
                  src={img}
                  alt={`${productName} thumbnail ${index + 1}`}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                  }}
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}

        <div
          tabIndex={0}
          className="relative min-w-0 flex-1 rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-gold/25"
          aria-label={`${productName} image gallery`}
        >
          <div className="relative hidden h-[560px] overflow-hidden rounded-2xl border border-border/60 bg-cream-dark shadow-sm md:block lg:h-[640px]">
            <AnimatePresence>
              <motion.div
                key={activeImage}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                className="h-full w-full"
                onMouseEnter={() => setIsHoverZoomed(true)}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setIsHoverZoomed(false)}
                onClick={openLightbox}
              >
                <img
                  src={activeImage}
                  srcSet={getImageSrcSet(activeImage)}
                  sizes="(min-width: 1024px) 560px, 100vw"
                  alt={imageAlt(productName, activeIndex)}
                  loading={activeIndex === 0 ? "eager" : "lazy"}
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                  }}
                  className="h-full w-full cursor-zoom-in object-cover transition-transform duration-300"
                  style={{
                    transformOrigin: zoomOrigin,
                    transform: isHoverZoomed ? "scale(1.75)" : "scale(1)",
                  }}
                />
              </motion.div>
            </AnimatePresence>

            <button
              type="button"
              onClick={openLightbox}
              className="absolute bottom-4 right-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/90 px-4 text-sm font-semibold text-ink shadow-lg backdrop-blur transition hover:bg-white"
            >
              <Maximize2 className="h-4 w-4" />
              View full
            </button>
          </div>

          <div className="md:hidden">
            <div
              ref={emblaRef}
              className="overflow-hidden rounded-2xl border border-border/60 bg-cream-dark shadow-sm"
            >
              <div className="flex touch-pan-y">
                {displayImages.map((img, index) => (
                  <button
                    key={`${img}-${index}`}
                    type="button"
                    onClick={openLightbox}
                    className="relative min-w-0 flex-[0_0_100%] aspect-[4/5] overflow-hidden"
                    aria-label={`Open ${imageAlt(productName, index)} fullscreen`}
                  >
                    <img
                      src={img}
                      srcSet={getImageSrcSet(img)}
                      sizes="100vw"
                      alt={imageAlt(productName, index)}
                      loading={index === 0 ? "eager" : "lazy"}
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                      }}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>

            {hasManyImages && (
              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="flex max-w-[70%] gap-2 overflow-x-auto pb-1">
                  {displayImages.map((img, index) => (
                    <button
                      key={`${img}-thumb-${index}`}
                      type="button"
                      onClick={() => goToImage(index)}
                      className={`h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                        activeIndex === index ? "border-gold" : "border-transparent opacity-60"
                      }`}
                      aria-label={`Show image ${index + 1}`}
                    >
                      <img
                        src={img}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                        }}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
                <div className="rounded-full bg-cocoa-deep px-3 py-1.5 text-xs font-bold text-cream">
                  {activeIndex + 1} / {displayImages.length}
                </div>
              </div>
            )}
          </div>

          {badge && (
            <span className="absolute left-3 top-3 z-10 rounded-full bg-gold px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-cocoa-deep shadow-sm">
              {badge}
            </span>
          )}

          {hasManyImages && (
            <div className="pointer-events-none absolute inset-x-3 top-1/2 hidden -translate-y-1/2 justify-between md:flex">
              <button
                type="button"
                onClick={prevImage}
                className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-white/90 text-ink shadow-lg transition hover:bg-white"
                aria-label="Previous product image"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={nextImage}
                className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-white/90 text-ink shadow-lg transition hover:bg-white"
                aria-label="Next product image"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {isLightboxOpen && (
          <motion.div
            ref={lightboxRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={`${productName} fullscreen gallery`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-sm"
            onTouchStart={handleLightboxTouchStart}
            onTouchMove={handleLightboxTouchMove}
            onTouchEnd={handleLightboxTouchEnd}
          >
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeLightbox}
              className="absolute right-4 top-4 z-50 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:right-8 sm:top-8"
              aria-label="Close fullscreen gallery"
            >
              <X className="h-6 w-6" />
            </button>

            <div className="absolute left-4 top-4 z-50 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white backdrop-blur sm:left-8 sm:top-8">
              {activeIndex + 1} / {displayImages.length}
            </div>

            {hasManyImages && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    prevImage();
                  }}
                  className="absolute left-3 z-50 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:left-8 sm:h-14 sm:w-14"
                  aria-label="Previous image"
                >
                  <ChevronLeft className="h-7 w-7" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    nextImage();
                  }}
                  className="absolute right-3 z-50 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:right-8 sm:h-14 sm:w-14"
                  aria-label="Next image"
                >
                  <ChevronRight className="h-7 w-7" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setLightboxZoom((zoom) => (zoom > 1 ? 1 : 2.25))}
              className="absolute bottom-5 right-4 z-50 grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:bottom-8 sm:right-8"
              aria-label={lightboxZoom > 1 ? "Zoom out" : "Zoom in"}
            >
              {lightboxZoom > 1 ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
            </button>

            <div
              className="flex h-full w-full items-center justify-center p-4 sm:p-10"
              onClick={closeLightbox}
            >
              <motion.img
                key={activeImage}
                src={activeImage}
                alt={imageAlt(productName, activeIndex)}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }}
                transition={{ duration: 0.2 }}
                onClick={(e: React.MouseEvent<HTMLImageElement>) => e.stopPropagation()}
                onDoubleClick={() => setLightboxZoom((zoom) => (zoom > 1 ? 1 : 2.25))}
                onError={(e: React.SyntheticEvent<HTMLImageElement>) => {
                  e.currentTarget.src = FALLBACK_PRODUCT_IMAGE;
                }}
                className="max-h-full max-w-full select-none rounded-xl object-contain shadow-2xl transition-transform duration-200"
                style={{ transform: `scale(${lightboxZoom})` }}
              />
            </div>

            {hasManyImages && (
              <div className="absolute bottom-5 left-1/2 hidden max-w-[70vw] -translate-x-1/2 gap-2 overflow-x-auto rounded-2xl bg-black/45 px-4 py-3 backdrop-blur md:flex">
                {displayImages.map((img, index) => (
                  <button
                    key={`${img}-lightbox-${index}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goToImage(index);
                    }}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                      activeIndex === index ? "border-gold" : "border-transparent opacity-55"
                    }`}
                    aria-label={`Show image ${index + 1}`}
                  >
                    <img src={img} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
