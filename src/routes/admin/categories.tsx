import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { insforge } from "../../lib/insforge";
import { getErrorMessage } from "../../lib/utils";
import {
  Plus,
  Edit2,
  Trash2,
  Loader2,
  X,
  Upload,
  Search,
  LayoutGrid,
  Image as ImageIcon,
} from "lucide-react";
import { Pagination } from "../../components/ui/pagination";
import { EmptyState } from "../../components/ui/EmptyState";
import { toast } from "sonner";
import {
  IMAGE_UPLOAD_ACCEPT,
  optimizeImage,
  readSafeImageDimensions,
  sanitizeImageUrl,
  validateImageUploadFile,
} from "../../lib/imageUtils";

export const Route = createFileRoute("/admin/categories")({
  component: AdminCategories,
});

type Category = {
  id?: string;
  name: string;
  slug: string;
  image_url: string;
  is_active: boolean;
};

// ── PERFORMANCE: Global cache for admin categories ──
let _cachedAdminCategoriesList: Category[] | null = null;

function AdminCategories() {
  const [categories, setCategories] = useState<Category[]>(_cachedAdminCategoriesList || []);
  const [loading, setLoading] = useState(!_cachedAdminCategoriesList);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Filtering States
  const [searchQuery, setSearchQuery] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  const [form, setForm] = useState<Category>({
    name: "",
    slug: "",
    image_url: "",
    is_active: true,
  });
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, []);

  async function fetchCategories(isBackground = false) {
    if (!isBackground && !_cachedAdminCategoriesList) setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("categories")
        .select("id,name,slug,image_url,is_active,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (data) {
        _cachedAdminCategoriesList = data;
        setCategories(data);
      }
    } catch (err) {
      console.error("Failed to fetch categories");
    } finally {
      if (!isBackground) setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this category?")) return;
    try {
      const { error } = await insforge.database.from("categories").delete().eq("id", id);
      if (error) throw error;
      fetchCategories();
    } catch (err) {
      console.error("Category deletion failed");
      toast.error(
        getErrorMessage(err, "Failed to delete category. It may have products linked to it."),
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    let finalImageUrl = sanitizeImageUrl(form.image_url) || "";
    if (form.image_url && !finalImageUrl) {
      toast.error("Enter a valid image URL.");
      setSaving(false);
      return;
    }

    if (file) {
      try {
        const validationError = validateImageUploadFile(file);
        if (validationError) throw new Error(validationError);
        if (!(await readSafeImageDimensions(file))) {
          throw new Error("The file is not a valid image or its dimensions are too large.");
        }
        const optimizedFile = await optimizeImage(file);
        const fileExt = optimizedFile.name.split(".").pop()?.toLowerCase() || "webp";
        const fileName = `categories/category_${crypto.randomUUID()}.${fileExt}`;
        const { data, error } = await insforge.storage
          .from("uploads")
          .upload(fileName, optimizedFile);
        if (error) throw error;
        if (data) {
          const publicUrl = insforge.storage.from("uploads").getPublicUrl(data.key).data?.publicUrl;
          finalImageUrl = sanitizeImageUrl(publicUrl) || "";
          if (!finalImageUrl) throw new Error("The uploaded image URL could not be read.");
        }
      } catch (err) {
        console.error("Category upload failed");
        toast.error(getErrorMessage(err, "Image upload failed."));
        setSaving(false);
        return;
      }
    }

    try {
      const finalForm = { ...form, image_url: finalImageUrl };

      let error;
      if (finalForm.id) {
        const res = await insforge.database
          .from("categories")
          .update(finalForm)
          .eq("id", finalForm.id);
        error = res.error;
      } else {
        const res = await insforge.database.from("categories").insert([finalForm]);
        error = res.error;
      }

      if (error) throw error;

      setIsModalOpen(false);
      fetchCategories();
    } catch (err) {
      console.error("Category save failed");
      toast.error(getErrorMessage(err, "Failed to save category."));
    } finally {
      setSaving(false);
    }
  }

  function openEdit(c: Category) {
    setForm(c);
    setFile(null);
    setIsModalOpen(true);
  }

  function openNew() {
    setForm({ name: "", slug: "", image_url: "", is_active: true });
    setFile(null);
    setIsModalOpen(true);
  }

  function handleNameChange(name: string) {
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    setForm({ ...form, name, slug });
  }

  async function handleFileChange(selectedFile?: File) {
    if (!selectedFile) {
      setFile(null);
      return;
    }
    const validationError = validateImageUploadFile(selectedFile);
    if (validationError) {
      toast.error(validationError);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (!(await readSafeImageDimensions(selectedFile))) {
      toast.error("The file is not a valid image or its dimensions are too large.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setFile(selectedFile);
  }

  // Derived state for filtering
  const filteredCategories = categories.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.slug.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  // Pagination logic
  const totalPages = Math.ceil(filteredCategories.length / itemsPerPage);
  const paginatedCategories = filteredCategories.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <p className="text-sm font-medium text-mute animate-pulse">Loading categories...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header & Toolbar */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-ink">Categories</h1>
          <p className="text-mute mt-1">Organize your products into collections.</p>
        </div>
        <button
          onClick={openNew}
          className="flex items-center justify-center gap-2 bg-cocoa-deep text-cream px-6 py-3 rounded-xl font-medium hover:bg-cocoa hover:shadow-lg hover:-translate-y-0.5 transition-all w-full md:w-auto"
        >
          <Plus className="h-5 w-5" /> Add New Category
        </button>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
        {/* Filters Bar */}
        <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50 flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
            <input
              type="text"
              placeholder="Search categories by name or slug..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 w-full pl-10 pr-4 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm max-w-md"
            />
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block md:hidden">
          <div className="divide-y divide-border/50">
            {paginatedCategories.map((c) => (
              <div
                key={c.id}
                className="p-4 sm:p-6 hover:bg-slate-50/50 transition-colors flex gap-4 items-center"
              >
                <div className="w-16 h-16 rounded-xl bg-slate-100 border border-border/50 overflow-hidden shrink-0 flex items-center justify-center">
                  {c.image_url ? (
                    <img
                      src={c.image_url}
                      alt={c.name}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.src = "/images/categories/accessories.webp";
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-mute/50" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-ink truncate text-base">{c.name}</h3>
                  <p className="text-xs text-mute truncate mb-1">/{c.slug}</p>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] uppercase font-bold tracking-wider border ${c.is_active ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200"}`}
                  >
                    {c.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    onClick={() => openEdit(c)}
                    className="grid h-11 w-11 place-items-center text-mute hover:text-gold transition-colors rounded-lg hover:bg-gold/10"
                    aria-label={`Edit ${c.name}`}
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => c.id && handleDelete(c.id)}
                    className="grid h-11 w-11 place-items-center text-mute hover:text-red-500 transition-colors rounded-lg hover:bg-red-50"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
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
                <th className="px-6 py-4 whitespace-nowrap">Category</th>
                <th className="px-6 py-4 whitespace-nowrap">Slug</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedCategories.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4 flex items-center gap-4 whitespace-nowrap">
                    <div className="h-12 w-12 rounded-lg bg-slate-100 border border-border/50 overflow-hidden shrink-0 flex items-center justify-center">
                      {c.image_url ? (
                        <img
                          src={c.image_url}
                          alt={c.name}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.src = "/images/categories/accessories.webp";
                          }}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-mute/50" />
                      )}
                    </div>
                    <span className="font-semibold text-ink text-base">{c.name}</span>
                  </td>
                  <td className="px-6 py-4 text-mute whitespace-nowrap font-mono text-xs">
                    /{c.slug}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-1.5 rounded-full text-[10px] uppercase font-bold tracking-wider border ${c.is_active ? "bg-green-50 text-green-700 border-green-200" : "bg-red-50 text-red-700 border-red-200"}`}
                    >
                      {c.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-6 py-4 flex justify-end gap-2 whitespace-nowrap">
                    <button
                      onClick={() => openEdit(c)}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-gold transition-colors rounded-lg hover:bg-gold/10 opacity-0 group-hover:opacity-100 focus:opacity-100"
                      aria-label={`Edit ${c.name}`}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => c.id && handleDelete(c.id)}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-red-500 transition-colors rounded-lg hover:bg-red-50 opacity-0 group-hover:opacity-100 focus:opacity-100"
                      aria-label={`Delete ${c.name}`}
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
        {filteredCategories.length === 0 ? (
          <EmptyState
            icon={LayoutGrid}
            title="No categories found"
            description={
              searchQuery
                ? "We couldn't find any categories matching your search. Try adjusting your query."
                : "You haven't added any categories yet. Create your first category to start organizing!"
            }
            action={
              searchQuery ? (
                <button
                  onClick={() => setSearchQuery("")}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Clear search
                </button>
              ) : (
                <button
                  onClick={openNew}
                  className="bg-gold text-white px-6 py-2.5 rounded-xl font-medium hover:bg-yellow-600 transition-colors shadow-lg shadow-gold/20"
                >
                  Add First Category
                </button>
              )
            }
          />
        ) : (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredCategories.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        )}
      </div>

      {/* Enhanced Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full h-full sm:h-auto sm:max-w-2xl max-h-full sm:max-h-[90vh] rounded-none sm:rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-6 sm:px-8 py-5 border-b border-border/50 shrink-0 bg-slate-50/50">
              <h2 className="text-xl font-display font-bold text-ink">
                {form.id ? "Edit Category" : "Add New Category"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="grid h-11 w-11 place-items-center text-mute hover:text-ink hover:bg-border/50 rounded-full transition-colors"
                aria-label="Close category form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 sm:px-8 py-6 overscroll-contain pb-24 sm:pb-6">
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 gap-6">
                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Category Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="e.g. Fresh Vegetables"
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      URL Slug <span className="text-red-500">*</span>
                    </label>
                    <div className="flex">
                      <span className="inline-flex items-center px-3 text-sm text-mute bg-slate-50 border border-r-0 border-border rounded-l-xl font-mono">
                        /
                      </span>
                      <input
                        type="text"
                        required
                        value={form.slug}
                        onChange={(e) => setForm({ ...form, slug: e.target.value })}
                        placeholder="fresh-vegetables"
                        className="w-full rounded-r-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all font-mono"
                      />
                    </div>
                    <p className="text-[10px] text-mute mt-1.5 ml-1">
                      The URL-friendly version of the name. It is usually all lowercase and contains
                      only letters, numbers, and hyphens.
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-mute uppercase tracking-wider mb-1.5 block">
                      Category Image
                    </label>
                    <div
                      className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border/80 bg-slate-50 py-8 hover:bg-slate-100 hover:border-gold/50 transition-all mb-3 text-center group"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {file ? (
                        <div className="text-sm font-medium text-gold truncate px-4 w-full">
                          {file.name}
                        </div>
                      ) : (
                        <>
                          <div className="w-12 h-12 bg-white rounded-full shadow-sm flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                            <Upload className="h-5 w-5 text-mute" />
                          </div>
                          <span className="text-sm font-medium text-ink block mb-1">
                            Click to upload image
                          </span>
                          <span className="text-xs text-mute">
                            JPG, PNG, WEBP or AVIF, up to 10 MB
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        ref={fileInputRef}
                        className="hidden"
                        accept={IMAGE_UPLOAD_ACCEPT}
                        onChange={(e) => void handleFileChange(e.target.files?.[0])}
                      />
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="h-px bg-border/50 flex-1"></div>
                      <span className="text-xs text-mute font-medium uppercase tracking-wider">
                        OR
                      </span>
                      <div className="h-px bg-border/50 flex-1"></div>
                    </div>

                    <input
                      type="url"
                      value={form.image_url || ""}
                      onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                      placeholder="Paste existing image URL here"
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm focus:border-gold outline-none focus:ring-4 focus:ring-gold/10 transition-all mt-3"
                    />
                  </div>

                  <div className="bg-slate-50 rounded-xl p-4 border border-border/50 flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold text-ink text-sm mb-0.5">Active Status</h4>
                      <p className="text-xs text-mute">
                        If disabled, this category will not be shown on the storefront.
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
                    {saving ? "Saving..." : form.id ? "Update Category" : "Create Category"}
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
