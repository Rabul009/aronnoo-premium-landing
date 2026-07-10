import React, { useState, useRef } from "react";
import { Upload, X, Loader2 } from "lucide-react";
import { insforge } from "../lib/insforge";

export function AddProductForm({ onProductAdded }: { onProductAdded: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !price || !file) {
      setError("Please fill out all fields and select an image.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      // 1. Upload image to Storage
      const bucket = insforge.storage.from("uploads");
      const { data: uploadData, error: uploadError } = await bucket.uploadAuto(file);

      if (uploadError) throw uploadError;
      if (!uploadData) throw new Error("Upload failed, no data returned.");

      // 2. Get the public URL for the uploaded file
      const imageUrl = bucket.getPublicUrl(uploadData.key);

      // 3. Insert into the database
      // The user_id is automatically constrained by RLS, but we can also rely on it defaulting to auth.uid() or pass it implicitly.
      // Wait, our migration script did: ALTER TABLE products ALTER COLUMN user_id SET DEFAULT auth.uid()
      // Let's check: actually the migration script just did `ALTER TABLE products ADD COLUMN user_id UUID NOT NULL;`
      // Wait! I forgot to add `DEFAULT auth.uid()` in the migration script. I might need to explicitly get the user and pass it, or update the schema.
      // Let's explicitly pass the user_id for safety, or we can just get current user first.

      const { data: userData, error: userError } = await insforge.auth.getCurrentUser();
      if (userError || !userData?.user) throw new Error("Not authenticated");

      const { error: dbError } = await insforge.database.from("products").insert([
        {
          name,
          price: parseFloat(price),
          image_url: imageUrl,
          user_id: userData.user.id,
          category: "Custom",
        },
      ]);

      if (dbError) throw dbError;

      // Success
      setIsOpen(false);
      setName("");
      setPrice("");
      setFile(null);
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
          <label className="mb-1 block text-sm font-medium">Product Image</label>
          <div
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border py-8 hover:bg-muted/50 transition"
            onClick={() => fileInputRef.current?.click()}
          >
            {file ? (
              <div className="text-sm font-medium text-gold">{file.name}</div>
            ) : (
              <>
                <Upload className="mb-2 h-6 w-6 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Click to upload image</span>
              </>
            )}
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </div>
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
