import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../../lib/insforge";
import { Product } from "../../types";
import { useAuth } from "../../lib/auth";
import { getErrorMessage } from "../../lib/utils";
import {
  Plus,
  Edit2,
  Trash2,
  Loader2,
  X,
  Search,
  Filter,
  Image as ImageIcon,
  Package,
} from "lucide-react";
import { Pagination } from "../../components/ui/pagination";
import { EmptyState } from "../../components/ui/EmptyState";
import { ImageGalleryUploader } from "../../components/ui/ImageGalleryUploader";
import {
  getPrimaryImage,
  normalizeProductImages,
  prepareProductImagesForSave,
} from "../../lib/imageUtils";
import { toast } from "sonner";
export const Route = createFileRoute("/admin/products")({
  component: AdminProducts,
});

// ── PERFORMANCE: Global cache for admin products ──
let _cachedAdminProducts: Product[] | null = null;
let _cachedAdminCategories: { name: string }[] | null = null;

function AdminProducts() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>(_cachedAdminProducts || []);
  const [loading, setLoading] = useState(!_cachedAdminProducts);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Filtering States
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  const [form, setForm] = useState<Partial<Product>>({
    name: "",
    category: "",
    price: 0,
    stock: 10,
    images: [],
    badge: "",
    description: "",
    is_active: true,
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [categories, setCategories] = useState<{ name: string }[]>(_cachedAdminCategories || []);

  useEffect(() => {
    fetchProducts();
    fetchCategories();

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchProducts(true);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  async function fetchCategories() {
    // Return early if we already have them cached
    if (_cachedAdminCategories) return;
    try {
      const { data, error } = await insforge.database
        .from("categories")
        .select("name")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      if (data) {
        _cachedAdminCategories = data;
        setCategories(data);
      }
    } catch (err) {
      console.error("Failed to fetch product categories");
    }
  }

  async function fetchProducts(isBackground = false) {
    if (!isBackground && !_cachedAdminProducts) setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("products")
        .select(
          "id,name,description,price,category,image_url,images,badge,stock,is_active,created_at",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (data) {
        _cachedAdminProducts = data;
        setProducts(data);
      }
    } catch (err) {
      console.error("Failed to fetch products");
    } finally {
      if (!isBackground) setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this product?")) return;
    try {
      const { error } = await insforge.database.from("products").delete().eq("id", id);
      if (error) throw error;
      fetchProducts(true);
    } catch (err) {
      console.error("Product deletion failed");
      toast.error(
        getErrorMessage(err, "Failed to delete product. It may be linked to existing orders."),
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    const normalizedImages = prepareProductImagesForSave(
      form.images || [],
      form.name || "Product image",
    );
    const primaryUrl =
      normalizedImages.find((image) => image.isPrimary)?.url || normalizedImages[0]?.url;

    if (normalizedImages.length === 0 || !primaryUrl) {
      setFormError("Add at least one product image before saving.");
      return;
    }

    setSaving(true);

    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        category: form.category,
        price: Number(form.price || 0),
        stock: Number(form.stock || 0),
        images: normalizedImages,
        image_url: primaryUrl,
        badge: form.badge || null,
        description: form.description || null,
        is_active: form.is_active ?? true,
      };

      if (!form.id) {
        payload.user_id = user?.id;
      }

      let error;
      if (form.id) {
        const res = await insforge.database.from("products").update(payload).eq("id", form.id);
        error = res.error;
      } else {
        const res = await insforge.database.from("products").insert([payload]);
        error = res.error;
      }

      if (error) throw error;

      setIsModalOpen(false);
      toast.success(form.id ? "Product updated" : "Product created");
      fetchProducts(true);
    } catch (err) {
      console.error("Product save failed");
      setFormError(getErrorMessage(err, "Failed to save product."));
    } finally {
      setSaving(false);
    }
  }

  function openEdit(p: Product) {
    setForm({
      ...p,
      images: normalizeProductImages(p),
      image_url: getPrimaryImage(p),
      is_active: p.is_active ?? true,
    });
    setFormError("");
    setIsModalOpen(true);
  }

  function openNew() {
    setForm({
      name: "",
      category: categories.length > 0 ? categories[0].name : "",
      price: 0,
      stock: 10,
      images: [],
      badge: "",
      description: "",
      is_active: true,
    });
    setFormError("");
    setIsModalOpen(true);
  }

  // Derived state for filtering
  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.category && p.category.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesCategory = filterCategory === "All" || p.category === filterCategory;
    return matchesSearch && matchesCategory;
  });

  // Pagination logic
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage);
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterCategory]);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <p className="text-sm font-medium text-mute animate-pulse">Loading products...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header & Toolbar */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-ink">Products</h1>
          <p className="text-mute mt-1">Manage your inventory, pricing, and product details.</p>
        </div>
        <button
          onClick={openNew}
          className="flex items-center justify-center gap-2 bg-cocoa-deep text-cream px-6 py-3 rounded-xl font-medium hover:bg-cocoa hover:shadow-lg hover:-translate-y-0.5 transition-all w-full md:w-auto"
        >
          <Plus className="h-5 w-5" /> Add New Product
        </button>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
        {/* Filters Bar */}
        <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50 flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
            <input
              type="text"
              placeholder="Search products by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full pl-10 pr-4 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm"
            />
          </div>
          <div className="relative sm:w-64">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="min-h-11 w-full pl-10 pr-10 bg-white border border-border rounded-xl text-sm appearance-none focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="absolute inset-y-0 right-0 flex items-center px-3 pointer-events-none">
              <svg
                className="w-4 h-4 text-mute"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M19 9l-7 7-7-7"
                ></path>
              </svg>
            </div>
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block md:hidden">
          <div className="divide-y divide-border/50">
            {paginatedProducts.map((p) => (
              <div
                key={p.id}
                className="p-4 sm:p-6 hover:bg-slate-50/50 transition-colors flex gap-4"
              >
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-100 border border-border/50 overflow-hidden shrink-0 flex items-center justify-center">
                  {getPrimaryImage(p) !== "/assets/p-handbag.webp" ? (
                    <img
                      src={getPrimaryImage(p)}
                      alt={p.name}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.src = "/assets/p-handbag.webp";
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-8 h-8 text-mute/50" />
                  )}
                </div>
                <div className="flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex justify-between items-start mb-1">
                      <h3 className="font-semibold text-ink truncate pr-2">{p.name}</h3>
                      <span className="font-bold text-ink shrink-0">
                        ৳{Number(p.price).toFixed(2)}
                      </span>
                    </div>
                    <span className="text-xs text-mute block mb-2">{p.category}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2 py-1 rounded-md text-[10px] uppercase font-bold tracking-wider border ${p.stock && p.stock > 0 ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200"}`}
                    >
                      {p.stock && p.stock > 0 ? `${p.stock} In Stock` : "Out of Stock"}
                    </span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => openEdit(p)}
                        className="grid h-11 w-11 place-items-center text-mute hover:text-gold transition-colors rounded-lg hover:bg-gold/10"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(p.id)}
                        className="grid h-11 w-11 place-items-center text-mute hover:text-red-500 transition-colors rounded-lg hover:bg-red-50"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs font-semibold text-mute uppercase bg-slate-50/80 border-b border-border/50">
              <tr>
                <th className="px-6 py-4 whitespace-nowrap">Product</th>
                <th className="px-6 py-4 whitespace-nowrap">Category</th>
                <th className="px-6 py-4 whitespace-nowrap">Price</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedProducts.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4 flex items-center gap-4 whitespace-nowrap">
                    <div className="h-12 w-12 rounded-lg bg-slate-100 border border-border/50 overflow-hidden shrink-0 flex items-center justify-center">
                      {getPrimaryImage(p) !== "/assets/p-handbag.webp" ? (
                        <img
                          src={getPrimaryImage(p)}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.src = "/assets/p-handbag.webp";
                          }}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-mute/50" />
                      )}
                    </div>
                    <div>
                      <span className="font-semibold text-ink block">{p.name}</span>
                      {!p.is_active && (
                        <span className="text-[10px] font-bold uppercase text-red-500 mt-0.5 block">
                          Inactive
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-mute whitespace-nowrap">{p.category}</td>
                  <td className="px-6 py-4 font-bold text-ink whitespace-nowrap">
                    ৳{Number(p.price).toFixed(2)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-1.5 rounded-full text-[10px] uppercase font-bold tracking-wider border ${p.stock && p.stock > 0 ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200"}`}
                    >
                      {p.stock && p.stock > 0 ? `${p.stock} In Stock` : "Out of Stock"}
                    </span>
                  </td>
                  <td className="px-6 py-4 flex justify-end gap-2 whitespace-nowrap">
                    <button
                      onClick={() => openEdit(p)}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-gold transition-colors rounded-lg hover:bg-gold/10 opacity-0 group-hover:opacity-100 focus:opacity-100"
                      aria-label={`Edit ${p.name}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(p.id)}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-red-500 transition-colors rounded-lg hover:bg-red-50 opacity-0 group-hover:opacity-100 focus:opacity-100"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No products found"
            description={
              searchQuery || filterCategory !== "All"
                ? "We couldn't find any products matching your current filters. Try adjusting your search."
                : "You haven't added any products to your store yet. Get started by adding your first product!"
            }
            action={
              searchQuery || filterCategory !== "All" ? (
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setFilterCategory("All");
                  }}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Clear all filters
                </button>
              ) : (
                <button
                  onClick={openNew}
                  className="bg-gold text-white px-6 py-2.5 rounded-xl font-medium hover:bg-yellow-600 transition-colors shadow-lg shadow-gold/20"
                >
                  Add First Product
                </button>
              )
            }
          />
        ) : (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredProducts.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        )}
      </div>

      {/* Enhanced Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full h-full sm:h-auto sm:max-w-3xl max-h-full sm:max-h-[90vh] rounded-none sm:rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-6 sm:px-8 py-5 border-b border-border/50 shrink-0 bg-slate-50/50">
              <h2 className="text-xl font-display font-bold text-ink">
                {form.id ? "Edit Product" : "Add New Product"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="grid h-11 w-11 place-items-center text-mute hover:text-ink hover:bg-border/50 rounded-full transition-colors"
                aria-label="Close product form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 sm:px-8 py-6 overscroll-contain pb-24 sm:pb-6">
              <form onSubmit={handleSubmit} className="space-y-6">
                {formError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                    {formError}
                  </div>
                )}
                <div className="grid sm:grid-cols-2 gap-6">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Product Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="e.g. Organic Bananas"
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Category <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={form.category}
                      required
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all appearance-none"
                    >
                      <option value="">Select a category</option>
                      {categories.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Badge (Optional)
                    </label>
                    <input
                      type="text"
                      value={form.badge || ""}
                      onChange={(e) => setForm({ ...form, badge: e.target.value })}
                      placeholder="e.g. SALE, NEW"
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Price (৳) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={form.price}
                      onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                      placeholder="0.00"
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Stock Quantity <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={form.stock}
                      onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })}
                      placeholder="10"
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Product Images
                    </label>
                    <ImageGalleryUploader
                      images={form.images || []}
                      onChange={(images) => setForm({ ...form, images })}
                      productName={form.name || "Product image"}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Description
                    </label>
                    <textarea
                      rows={4}
                      value={form.description || ""}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="Describe the product..."
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all resize-none"
                    />
                  </div>

                  <div className="sm:col-span-2 bg-slate-50 rounded-xl p-4 border border-border/50 flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold text-ink text-sm mb-0.5">Active Status</h4>
                      <p className="text-xs text-mute">
                        If disabled, product will be hidden from the storefront.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={form.is_active}
                        onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gold"></div>
                    </label>
                  </div>
                </div>

                <div className="mt-8 flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-6 border-t border-border/50">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="min-h-11 px-5 text-sm font-semibold text-mute hover:text-ink hover:bg-slate-50 rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-11 px-6 bg-cocoa-deep text-cream text-sm font-semibold rounded-xl hover:bg-cocoa disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-lg shadow-cocoa/20"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    {saving ? "Saving..." : form.id ? "Update Product" : "Create Product"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
