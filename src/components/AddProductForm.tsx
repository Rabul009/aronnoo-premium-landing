import React, { useState } from "react";
import { Upload, X, Loader2 } from "lucide-react";
import { insforge } from "../lib/insforge";
import { ImageGalleryUploader } from "./ui/ImageGalleryUploader";
import { ProductImage } from "../types";
import { prepareProductImagesForSave } from "../lib/imageUtils";

export function AddProductForm({ onProductAdded }: { onProductAdded: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [images, setImages] = useState<ProductImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedImages = prepareProductImagesForSave(images, name || "Product image");
    const primaryUrl =
      normalizedImages.find((image) => image.isPrimary)?.url || normalizedImages[0]?.url;

    if (!name || !price || normalizedImages.length === 0 || !primaryUrl) {
      setError("Please fill out all fields and upload at least one image.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { data: userData, error: userError } = await insforge.auth.getCurrentUser();
      if (userError || !userData?.user) throw new Error("Not authenticated");

      const { error: dbError } = await insforge.database.from("products").insert([
        {
          name,
          price: parseFloat(price),
          images: normalizedImages,
          image_url: primaryUrl,
          user_id: userData.user.id,
          category: "Custom",
        },
      ]);

      if (dbError) throw dbError;

      setIsOpen(false);
      setName("");
      setPrice("");
      setImages([]);
      onProductAdded();
    } catch (err: Error | unknown) {
      setError(err instanceof Error ? err.message : "Failed to add product.");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="flex justify-center py-8">
        <button
          onClick={() => setIsOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-gold px-6 py-3 font-semibold text-cocoa-deep shadow-lg transition hover:scale-105"
        >
          <Upload className="h-4 w-4" /> Add Your Product
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-6 shadow-xl mb-12">
      <div className="mb-6 flex items-center justify-between">
        <h3 className="font-display text-2xl font-semibold">New Product</h3>
        <button onClick={() => setIsOpen(false)} className="rounded-full p-2 hover:bg-muted">
          <X className="h-5 w-5" />
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-600">{error}</div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className="mb-1 block text-sm font-medium">Product Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-4 py-2 text-sm focus:border-gold focus:outline-none"
            placeholder="e.g. Handmade Leather Wallet"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Price (৳)</label>
          <input
            type="number"
            step="0.01"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-4 py-2 text-sm focus:border-gold focus:outline-none"
            placeholder="49.99"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Product Images</label>
          <ImageGalleryUploader
            images={images}
            onChange={setImages}
            maxImages={5}
            productName={name || "Product image"}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-cocoa-deep py-3 text-sm font-semibold text-cream transition hover:bg-cocoa disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Product"}
        </button>
      </form>
    </div>
  );
}
