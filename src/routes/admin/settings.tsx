import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { clientLogger } from "../../lib/logger";
import {
  Loader2,
  Save,
  Store,
  Mail,
  Phone,
  Settings2,
  Globe,
  ShieldAlert,
  CheckCircle2,
  Activity,
  Play,
  Plus,
  Trash2,
  ClipboardPaste,
  X,
  Info,
  Zap,
} from "lucide-react";
import { saveMetaSettings, sendCapiEvent } from "../../lib/capi.server";
import { saveStoreSettings } from "../../lib/settings.server";
import { adminSettingsQueryOptions } from "../../lib/adminQueryOptions";
import { getErrorMessage } from "../../lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({ meta: [{ title: "Settings | Store Admin" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(adminSettingsQueryOptions()),
  component: AdminSettings,
});

const TOKEN_MASK = "********";

type StoreSettings = {
  id?: string;
  store_name: string;
  contact_email: string;
  contact_phone: string;
  contact_address: string;
  facebook_url: string;
  instagram_url: string;
  youtube_url: string;
  return_policy_enabled: boolean;
  return_window_days: number | null;
  privacy_policy_url: string;
  terms_url: string;
  shipping_info_url: string;
  currency: string;
  maintenance_mode: boolean;
  theme: string;
  meta_pixel_enabled: boolean;
  meta_pixel_id: string | null;
  meta_capi_enabled: boolean;
  meta_capi_token: string | null | undefined;
  meta_test_event_code: string | null;
  meta_advanced_matching: boolean;
  meta_debug_logging: boolean;
  tracking_header_code: string | null;
  tracking_footer_code: string | null;
  tracking_body_code: string | null;
  tracking_enabled: boolean;
};

const defaultSettings: StoreSettings = {
  store_name: "",
  contact_email: "",
  contact_phone: "",
  contact_address: "",
  facebook_url: "",
  instagram_url: "",
  youtube_url: "",
  return_policy_enabled: false,
  return_window_days: null,
  privacy_policy_url: "",
  terms_url: "",
  shipping_info_url: "",
  currency: "BDT",
  maintenance_mode: false,
  theme: "light",
  meta_pixel_enabled: false,
  meta_pixel_id: "",
  meta_capi_enabled: false,
  meta_capi_token: "",
  meta_test_event_code: "",
  meta_advanced_matching: true,
  meta_debug_logging: false,
  tracking_header_code: "",
  tracking_footer_code: "",
  tracking_body_code: "",
  tracking_enabled: false,
};

// ── Helper: Parse comma-separated pixel IDs into array ──
function parsePixelIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

// ── Helper: Extract pixel ID from a full Meta Pixel code snippet ──
function extractPixelIdFromSnippet(snippet: string): string | null {
  // Match fbq('init', '1234567890') or fbq('init', "1234567890")
  const match = snippet.match(/fbq\s*\(\s*['"]init['"]\s*,\s*['"](\d+)['"]\s*\)/);
  return match ? match[1] : null;
}

// ── Reusable Toggle Component ──
function Toggle({
  checked,
  onChange,
  label,
  size = "sm",
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  label: string;
  size?: "sm" | "lg";
}) {
  const dims = size === "lg" ? "w-12 h-6 after:h-5 after:w-5" : "w-11 h-6 after:h-5 after:w-5";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
    >
      <span
        aria-hidden="true"
        className={`${dims} relative rounded-full transition-colors after:absolute after:left-[2px] after:top-[2px] after:rounded-full after:border after:border-gray-300 after:bg-white after:content-[''] after:transition-transform ${checked ? "bg-gold after:translate-x-full after:border-white" : "bg-slate-300"}`}
      />
    </button>
  );
}

function AdminSettings() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery(adminSettingsQueryOptions());

  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [capiTokenInput, setCapiTokenInput] = useState("");
  const [isTokenModified, setIsTokenModified] = useState(false);

  // Multi-pixel state
  const [pixelIds, setPixelIds] = useState<string[]>([]);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteSnippet, setPasteSnippet] = useState("");

  useEffect(() => {
    if (settings === null && data) {
      if (data.success && data.settings) {
        const adjustedData = {
          ...data.settings,
          meta_capi_token: data.settings.meta_capi_token ? TOKEN_MASK : "",
        };
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSettings(adjustedData);
        setPixelIds(parsePixelIds(adjustedData.meta_pixel_id));
        const tokenInput = data.settings.meta_capi_token ? TOKEN_MASK : "";
        setCapiTokenInput(tokenInput);
        setIsTokenModified(false);
      } else if (data.success) {
        setSettings(defaultSettings);
        setCapiTokenInput("");
        setIsTokenModified(true);
      } else {
        toast.error(data.error || "Settings could not be loaded.");
      }
    }
  }, [data, settings]);

  async function handleTestConnection() {
    setTestingConnection(true);
    try {
      const res = (await sendCapiEvent({
        data: {
          eventName: "PageView",
          eventId: "test_" + Math.random().toString(36).substring(7),
          eventSourceUrl: window.location.href,
          customData: { currency: settings?.currency || "BDT", value: 0 },
        },
      })) as { success?: boolean; reason?: string; error?: string };
      if (res && res.success) {
        toast.success("Test Connection Successful!", {
          description: "A PageView event was sent to Meta successfully.",
        });
      } else {
        toast.error("Test Connection Failed", {
          description: res.reason
            ? `${res.reason}${res.error ? ` — ${res.error}` : ""}`
            : res.error || "Unknown error",
        });
      }
    } catch (err: unknown) {
      toast.error("Connection Error", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
    setTestingConnection(false);
  }

  const handleChange = useCallback((field: string, value: string | boolean | number | null) => {
    setSettings((prev) => (prev ? { ...prev, [field]: value } : null));
    setHasChanges(true);
  }, []);

  const handleCapiTokenChange = (val: string) => {
    let newValue = val;
    if (!isTokenModified) {
      if (val === TOKEN_MASK) return;
      if (val.startsWith(TOKEN_MASK)) {
        newValue = val.substring(TOKEN_MASK.length);
      } else if (val.endsWith(TOKEN_MASK)) {
        newValue = val.substring(0, val.length - TOKEN_MASK.length);
      } else if (val === "") {
        newValue = "";
      } else {
        newValue = val;
      }
      setIsTokenModified(true);
    }
    setCapiTokenInput(newValue);
    handleChange("meta_capi_token", newValue);
  };

  // ── Multi-Pixel Helpers ──
  const updatePixelIdsInSettings = useCallback(
    (ids: string[]) => {
      setPixelIds(ids);
      handleChange("meta_pixel_id", ids.join(", "));
    },
    [handleChange],
  );

  const addPixelId = useCallback(
    (id?: string) => {
      const newIds = [...pixelIds, id || ""];
      updatePixelIdsInSettings(newIds);
    },
    [pixelIds, updatePixelIdsInSettings],
  );

  const removePixelId = useCallback(
    (index: number) => {
      const newIds = pixelIds.filter((_, i) => i !== index);
      updatePixelIdsInSettings(newIds);
    },
    [pixelIds, updatePixelIdsInSettings],
  );

  const updatePixelId = useCallback(
    (index: number, value: string) => {
      const newIds = [...pixelIds];
      newIds[index] = value;
      updatePixelIdsInSettings(newIds);
    },
    [pixelIds, updatePixelIdsInSettings],
  );

  const handlePasteExtract = useCallback(() => {
    const extracted = extractPixelIdFromSnippet(pasteSnippet);
    if (extracted) {
      if (pixelIds.includes(extracted)) {
        toast.info("Pixel Already Added", {
          description: `Pixel ID ${extracted} is already in your list.`,
        });
      } else {
        addPixelId(extracted);
        toast.success("Pixel ID Extracted!", {
          description: `Added Pixel ID: ${extracted}`,
        });
      }
      setPasteSnippet("");
      setShowPasteModal(false);
    } else {
      toast.error("Could not extract Pixel ID", {
        description:
          "Make sure you pasted the full Meta Pixel Code snippet containing fbq('init', '...').",
      });
    }
  }, [pasteSnippet, pixelIds, addPixelId]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!settings) throw new Error("No settings to save");
      const storeResult = await saveStoreSettings({
        data: {
          settings: {
            id: settings.id,
            store_name: settings.store_name,
            contact_email: settings.contact_email,
            contact_phone: settings.contact_phone,
            contact_address: settings.contact_address,
            facebook_url: settings.facebook_url,
            instagram_url: settings.instagram_url,
            youtube_url: settings.youtube_url,
            return_policy_enabled: settings.return_policy_enabled,
            return_window_days: settings.return_window_days,
            privacy_policy_url: settings.privacy_policy_url,
            terms_url: settings.terms_url,
            shipping_info_url: settings.shipping_info_url,
            currency: settings.currency,
            maintenance_mode: settings.maintenance_mode,
            theme: settings.theme,
            tracking_header_code: settings.tracking_header_code || null,
            tracking_footer_code: settings.tracking_footer_code || null,
            tracking_body_code: settings.tracking_body_code || null,
            tracking_enabled: settings.tracking_enabled,
          },
        },
      });

      if (!storeResult.success) {
        throw new Error(storeResult.error || "Settings could not be saved.");
      }

      // Save Meta Settings via Server Function
      const metaResult = await saveMetaSettings({
        data: {
          pixelEnabled: settings.meta_pixel_enabled || false,
          pixelId: settings.meta_pixel_id || "",
          capiEnabled: settings.meta_capi_enabled || false,
          capiToken: settings.meta_capi_token || "",
          testEventCode: settings.meta_test_event_code || "",
          advancedMatching: settings.meta_advanced_matching ?? true,
          debugLogging: settings.meta_debug_logging || false,
        },
      });
      if (!metaResult.success) {
        throw new Error(metaResult.error || "Meta settings could not be saved.");
      }

      return storeResult.settings?.id;
    },
    onSuccess: (newId) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });

      setSettings((prev) => {
        if (!prev) return prev;
        const updated = { ...prev };
        if (newId && !prev.id) {
          updated.id = newId;
        }
        if (isTokenModified) {
          if (updated.meta_capi_token) {
            setCapiTokenInput(TOKEN_MASK);
            setIsTokenModified(false);
            updated.meta_capi_token = TOKEN_MASK;
          } else {
            setCapiTokenInput("");
            setIsTokenModified(false);
            updated.meta_capi_token = "";
          }
        }
        return updated;
      });

      setHasChanges(false);
      toast.success("Settings saved successfully!", {
        description: "All changes have been applied.",
      });
    },
    onError: (err) => {
      clientLogger.error("admin.settings_save_failed", err);
      toast.error("Failed to save settings", {
        description: getErrorMessage(err, "Please try again."),
      });
    },
  });

  async function handleSave(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!settings) return;
    mutation.mutate();
  }

  if (isLoading || !settings) {
    return (
      <div className="max-w-4xl mx-auto pb-12 relative animate-pulse">
        <div className="mb-8 space-y-2">
          <div className="h-8 w-48 bg-slate-200 rounded-lg"></div>
          <div className="h-4 w-72 bg-slate-100 rounded-lg"></div>
        </div>

        <div className="space-y-8">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden"
            >
              <div className="p-6 border-b border-border/50 bg-slate-50/50 flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-slate-200 shrink-0"></div>
                <div className="space-y-2 w-full">
                  <div className="h-5 w-40 bg-slate-200 rounded"></div>
                  <div className="h-4 w-64 bg-slate-100 rounded"></div>
                </div>
              </div>
              <div className="p-6 sm:p-8 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <div className="h-3 w-24 bg-slate-200 rounded"></div>
                    <div className="h-11 w-full bg-slate-100 rounded-xl"></div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 w-32 bg-slate-200 rounded"></div>
                    <div className="h-11 w-full bg-slate-100 rounded-xl"></div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const configuredPixelCount = pixelIds.filter(Boolean).length;

  return (
    <div className="max-w-4xl mx-auto pb-12 relative">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-display font-semibold text-ink">Store Settings</h1>
        <p className="text-mute mt-1">Manage global preferences and core information.</p>
      </div>

      <div className="space-y-8">
        {/* General Info Card */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          <div className="p-6 border-b border-border/50 bg-slate-50/50 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gold/10 text-gold flex items-center justify-center border border-gold/20 shrink-0">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-display font-semibold text-ink">General Information</h2>
              <p className="text-sm text-mute">The core details representing your brand.</p>
            </div>
          </div>
          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                  Store Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Aronnoo Premium"
                  value={settings?.store_name || ""}
                  onChange={(e) => handleChange("store_name", e.target.value)}
                  className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                  Primary Currency
                </label>
                <div className="relative">
                  <Globe className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
                  <select
                    value={settings?.currency || "BDT"}
                    onChange={(e) => handleChange("currency", e.target.value)}
                    className="w-full rounded-xl border border-border pl-11 pr-10 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none appearance-none transition-all font-medium bg-white shadow-sm"
                  >
                    <option value="BDT">Bangladeshi Taka (৳)</option>
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none">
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
            </div>
          </div>
        </section>

        {/* Contact Info Card */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          <div className="p-6 border-b border-border/50 bg-slate-50/50 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-display font-semibold text-ink">Support Contacts</h2>
              <p className="text-sm text-mute">How customers can reach out to you.</p>
            </div>
          </div>
          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                  Support Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
                  <input
                    type="email"
                    placeholder="support@yourstore.com"
                    value={settings?.contact_email || ""}
                    onChange={(e) => handleChange("contact_email", e.target.value)}
                    className="w-full rounded-xl border border-border pl-11 pr-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                  Support Phone
                </label>
                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
                  <input
                    type="text"
                    placeholder="+880 1..."
                    value={settings?.contact_phone || ""}
                    onChange={(e) => handleChange("contact_phone", e.target.value)}
                    className="w-full rounded-xl border border-border pl-11 pr-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-mute">
                Public address
              </label>
              <textarea
                rows={3}
                value={settings?.contact_address || ""}
                onChange={(event) => handleChange("contact_address", event.target.value)}
                className="w-full rounded-xl border border-border px-4 py-3 text-sm outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                placeholder="Leave blank to hide the address"
              />
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {(
                [
                  ["facebook_url", "Facebook URL"],
                  ["instagram_url", "Instagram URL"],
                  ["youtube_url", "YouTube URL"],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-mute">
                    {label}
                  </label>
                  <input
                    type="url"
                    value={settings?.[field] || ""}
                    onChange={(event) => handleChange(field, event.target.value)}
                    className="min-h-11 w-full rounded-xl border border-border px-4 text-sm outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                    placeholder="https://"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-3xl border border-border/50 bg-white shadow-sm">
          <div className="border-b border-border/50 bg-slate-50/50 p-6">
            <h2 className="font-display text-lg font-semibold text-ink">
              Policies and customer actions
            </h2>
            <p className="mt-1 text-sm text-mute">
              Unset links and disabled policies stay hidden on the storefront.
            </p>
          </div>
          <div className="space-y-6 p-6 sm:p-8">
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-border p-4">
              <span>
                <span className="block font-bold text-ink">Enable return requests</span>
                <span className="mt-1 block text-sm text-mute">
                  Customers may request review of eligible delivered orders.
                </span>
              </span>
              <Toggle
                label="Enable return requests"
                checked={settings?.return_policy_enabled || false}
                onChange={(value) => handleChange("return_policy_enabled", value)}
                size="lg"
              />
            </label>
            {settings?.return_policy_enabled && (
              <div>
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-mute">
                  Return window in days
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={settings.return_window_days || ""}
                  onChange={(event) =>
                    handleChange(
                      "return_window_days",
                      event.target.value ? Number(event.target.value) : null,
                    )
                  }
                  className="min-h-11 w-full rounded-xl border border-border px-4 text-sm outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                />
              </div>
            )}
            <div className="grid gap-6 md:grid-cols-3">
              {(
                [
                  ["privacy_policy_url", "Privacy policy URL"],
                  ["terms_url", "Terms URL"],
                  ["shipping_info_url", "Shipping information URL"],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-mute">
                    {label}
                  </label>
                  <input
                    type="url"
                    value={settings?.[field] || ""}
                    onChange={(event) => handleChange(field, event.target.value)}
                    className="min-h-11 w-full rounded-xl border border-border px-4 text-sm outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                    placeholder="https://"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Advanced Preferences Card */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          <div className="p-6 border-b border-border/50 bg-slate-50/50 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center border border-border/50 shrink-0">
              <Settings2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-display font-semibold text-ink">Advanced Preferences</h2>
              <p className="text-sm text-mute">System-wide toggles and developer options.</p>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <label
              className={`flex items-start sm:items-center justify-between cursor-pointer p-5 sm:p-6 rounded-2xl border transition-all ${settings?.maintenance_mode ? "bg-orange-50/50 border-orange-200" : "bg-slate-50 border-border/50 hover:bg-slate-100"}`}
            >
              <div className="flex gap-4 items-start sm:items-center pr-4">
                <div
                  className={`mt-0.5 sm:mt-0 h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${settings?.maintenance_mode ? "bg-orange-100 text-orange-600" : "bg-white text-slate-400 border border-border/50"}`}
                >
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-base font-bold text-ink">Maintenance Mode</div>
                  <div className="text-sm text-mute mt-1">
                    When enabled, the storefront is hidden and customers will see an "Under
                    Construction" page. Admin access remains active.
                  </div>
                </div>
              </div>
              <Toggle
                label="Enable maintenance mode"
                checked={settings?.maintenance_mode || false}
                onChange={(val) => handleChange("maintenance_mode", val)}
                size="lg"
              />
            </label>
          </div>
        </section>

        {/* ════════════════════════════════════════════════════════════════════
            META PIXEL & MARKETING TRACKING CARD
            ════════════════════════════════════════════════════════════════════ */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-border/50 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-display font-semibold text-ink">Marketing Tracking</h2>
                <p className="text-sm text-mute">
                  Meta Pixel & Conversions API (CAPI) Configuration.
                </p>
              </div>
            </div>
            <button
              onClick={handleTestConnection}
              disabled={
                testingConnection || (!settings?.meta_capi_enabled && !settings?.meta_pixel_enabled)
              }
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 text-ink rounded-xl font-medium hover:bg-slate-200 transition-colors disabled:opacity-50 text-sm min-h-[44px]"
            >
              {testingConnection ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Test Connection</span>
            </button>
          </div>

          <div className="p-5 sm:p-8 space-y-8">
            {/* ── Browser Pixel Settings ── */}
            <div className="space-y-6">
              <h3 className="font-semibold text-ink text-sm border-b pb-2">
                Browser Pixel Tracking
              </h3>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-ink">Enable Meta Pixel</div>
                  <div className="text-xs text-mute mt-1">
                    Injects base script and tracks standard events (PageView, AddToCart, Purchase,
                    etc).
                  </div>
                </div>
                <Toggle
                  label="Enable Meta Pixel"
                  checked={settings?.meta_pixel_enabled || false}
                  onChange={(val) => handleChange("meta_pixel_enabled", val)}
                />
              </label>

              {settings?.meta_pixel_enabled && (
                <div className="space-y-4">
                  {/* Status Bar */}
                  <div
                    className={`flex items-center gap-3 p-3 rounded-xl border text-sm ${
                      configuredPixelCount > 0
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                    }`}
                  >
                    {configuredPixelCount > 0 ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <Info className="w-4 h-4 shrink-0" />
                    )}
                    <span className="font-medium">
                      {configuredPixelCount > 0
                        ? `${configuredPixelCount} Pixel${configuredPixelCount > 1 ? "s" : ""} configured — all events will fire to ${configuredPixelCount > 1 ? "each pixel" : "this pixel"}.`
                        : "No pixels configured yet. Add a Pixel ID below to start tracking."}
                    </span>
                  </div>

                  {/* Pixel IDs List */}
                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-3 block">
                      Meta Pixel IDs
                    </label>
                    <div className="space-y-3">
                      {pixelIds.map((pid, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <div className="flex-1 relative">
                            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-mono text-mute font-bold">
                              #{idx + 1}
                            </div>
                            <input
                              type="text"
                              placeholder="e.g. 1830475385026030"
                              value={pid}
                              onChange={(e) => {
                                // Only allow digits
                                const val = e.target.value.replace(/\D/g, "");
                                updatePixelId(idx, val);
                              }}
                              className="w-full rounded-xl border border-border pl-12 pr-4 py-3 text-sm font-mono focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all text-ink bg-white shadow-sm"
                            />
                          </div>
                          <button
                            onClick={() => removePixelId(idx)}
                            className="h-11 w-11 flex items-center justify-center rounded-xl border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors shrink-0"
                            aria-label={`Remove Pixel #${idx + 1}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}

                      {/* Action Buttons */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <button
                          onClick={() => addPixelId()}
                          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-gold/50 text-cocoa-deep text-sm font-medium hover:bg-gold/10 transition-colors min-h-[44px] w-full sm:w-auto"
                        >
                          <Plus className="w-4 h-4" />
                          Add Pixel ID
                        </button>
                        <button
                          onClick={() => setShowPasteModal(true)}
                          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-cocoa/30 text-cocoa text-sm font-medium hover:bg-cream transition-colors min-h-[44px] w-full sm:w-auto"
                        >
                          <ClipboardPaste className="w-4 h-4" />
                          Paste Pixel Code
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-mute mt-3 flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Find your Pixel ID in{" "}
                        <span className="font-semibold">
                          Meta Events Manager → Data Sources → Your Pixel → Settings
                        </span>
                        . It's a 15-16 digit number. All standard events (PageView, AddToCart,
                        Purchase, etc.) will automatically fire to every pixel listed here.
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* ── Conversions API Settings ── */}
            <div className="space-y-6 pt-6 border-t border-border/50">
              <h3 className="font-semibold text-ink text-sm border-b pb-2">
                Conversions API (Server-Side)
              </h3>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-ink">Enable Conversions API</div>
                  <div className="text-xs text-mute mt-1">
                    Sends deduplicated server-side events directly to Meta Graph API to bypass
                    ad-blockers.
                  </div>
                </div>
                <Toggle
                  label="Enable Meta Conversions API"
                  checked={settings?.meta_capi_enabled || false}
                  onChange={(val) => handleChange("meta_capi_enabled", val)}
                />
              </label>

              {settings?.meta_capi_enabled && (
                <div className="space-y-5">
                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      CAPI Access Token
                      {pixelIds.length > 1 ? "s (comma separated for multiple pixels)" : ""}
                    </label>
                    <input
                      type="password"
                      placeholder={
                        pixelIds.length > 1
                          ? "Paste one CAPI token per pixel"
                          : "Paste CAPI access token"
                      }
                      value={capiTokenInput}
                      onChange={(e) => handleCapiTokenChange(e.target.value)}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                    />
                    <p className="text-xs text-mute mt-1.5 flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      Token is encrypted in the database via PGP. Never exposed in frontend source.
                      {pixelIds.length > 1 &&
                        " Provide one token per pixel (comma-separated), or a single token if all pixels share the same one."}
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      Test Event Code (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. TEST12345"
                      value={settings?.meta_test_event_code || ""}
                      onChange={(e) => handleChange("meta_test_event_code", e.target.value)}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                    />
                    <p className="text-xs text-mute mt-1.5">
                      Only use for testing. Remove this value before going to production!
                    </p>
                  </div>

                  <label className="flex items-center justify-between cursor-pointer pt-2">
                    <div>
                      <div className="text-sm font-medium text-ink">Advanced Matching</div>
                      <div className="text-xs text-mute mt-1">
                        Automatically hash (SHA-256) and send customer details (Email, Phone) with
                        events.
                      </div>
                    </div>
                    <Toggle
                      label="Enable advanced matching"
                      checked={settings?.meta_advanced_matching ?? true}
                      onChange={(val) => handleChange("meta_advanced_matching", val)}
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-ink">Debug Logging</div>
                      <div className="text-xs text-mute mt-1">
                        Log CAPI requests to server console for troubleshooting.
                      </div>
                    </div>
                    <Toggle
                      label="Enable Meta debug logging"
                      checked={settings?.meta_debug_logging || false}
                      onChange={(val) => handleChange("meta_debug_logging", val)}
                    />
                  </label>
                </div>
              )}
            </div>

            {/* ── Tracked Events Summary ── */}
            {(settings?.meta_pixel_enabled || settings?.meta_capi_enabled) && (
              <div className="pt-6 border-t border-border/50">
                <h3 className="font-semibold text-ink text-sm mb-3 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-gold" />
                  Auto-Tracked Events
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { name: "PageView", desc: "Every page load" },
                    { name: "ViewContent", desc: "Product detail page" },
                    { name: "AddToCart", desc: "Add to cart click" },
                    { name: "InitiateCheckout", desc: "Checkout page visit" },
                    { name: "Purchase", desc: "Order placed" },
                    { name: "Lead", desc: "Contact form submit" },
                  ].map((evt) => (
                    <div
                      key={evt.name}
                      className="p-2.5 rounded-lg bg-slate-50 border border-border/50 text-center"
                    >
                      <div className="text-xs font-bold text-ink">{evt.name}</div>
                      <div className="text-[10px] text-mute mt-0.5">{evt.desc}</div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-mute mt-2">
                  All events fire to both browser pixel{configuredPixelCount > 1 ? "s" : ""} and
                  CAPI simultaneously with matching event IDs for automatic deduplication.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Sticky Save Bar */}
      <div
        className={`sticky bottom-3 sm:bottom-6 z-50 mt-8 p-3 sm:p-4 bg-white/90 backdrop-blur-lg border border-border/50 rounded-2xl shadow-xl transform transition-all duration-300 ${hasChanges ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0 pointer-events-none"}`}
      >
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm font-medium text-ink text-center sm:text-left">
            You have unsaved changes. Don't forget to save before leaving.
          </div>
          <button
            onClick={() => handleSave()}
            disabled={mutation.isPending}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-cocoa-deep text-cream px-8 py-3 rounded-xl font-bold hover:bg-cocoa transition-all shadow-md active:scale-95 disabled:opacity-50 disabled:active:scale-100 min-h-[44px]"
          >
            {mutation.isPending ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Save className="h-5 w-5" />
            )}
            {mutation.isPending ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════
          PASTE PIXEL CODE MODAL
          ════════════════════════════════════════════════════════════════════ */}
      {showPasteModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-border/50">
              <div>
                <h3 className="text-lg font-display font-semibold text-ink">
                  Paste Meta Pixel Code
                </h3>
                <p className="text-xs text-mute mt-1">
                  Paste the full snippet from Meta Events Manager. We'll auto-extract the Pixel ID.
                </p>
              </div>
              <button
                onClick={() => {
                  setShowPasteModal(false);
                  setPasteSnippet("");
                }}
                className="h-11 w-11 flex items-center justify-center rounded-lg hover:bg-slate-100 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5 text-mute" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <textarea
                value={pasteSnippet}
                onChange={(e) => setPasteSnippet(e.target.value)}
                placeholder={`<!-- Meta Pixel Code -->\n<script>\n!function(f,b,e,v,n,t,s)...\nfbq('init', '1234567890');\n...\n</script>`}
                rows={10}
                className="w-full rounded-xl border border-border p-4 text-xs font-mono focus:border-violet-500 focus:ring-4 focus:ring-violet-100 outline-none transition-all text-ink bg-slate-50 shadow-inner"
                spellCheck="false"
                autoFocus
              />
              {pasteSnippet && (
                <div className="text-sm">
                  {extractPixelIdFromSnippet(pasteSnippet) ? (
                    <div className="flex items-center gap-2 text-emerald-700 bg-emerald-50 p-3 rounded-lg border border-emerald-200">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Detected Pixel ID:{" "}
                        <span className="font-mono font-bold">
                          {extractPixelIdFromSnippet(pasteSnippet)}
                        </span>
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>
                        No Pixel ID found yet. Make sure the code contains fbq('init', '...')
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-3 p-5 border-t border-border/50 bg-slate-50/50">
              <button
                onClick={() => {
                  setShowPasteModal(false);
                  setPasteSnippet("");
                }}
                className="px-5 py-2.5 rounded-xl border border-border text-sm font-medium text-mute hover:bg-slate-100 transition-colors min-h-[44px]"
              >
                Cancel
              </button>
              <button
                onClick={handlePasteExtract}
                disabled={!pasteSnippet || !extractPixelIdFromSnippet(pasteSnippet)}
                className="px-5 py-2.5 rounded-xl bg-cocoa-deep text-cream text-sm font-bold hover:bg-cocoa transition-colors disabled:opacity-50 min-h-[44px] flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add This Pixel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
