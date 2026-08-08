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
  X,
  Info,
  Zap,
  Radio,
  RefreshCw,
  Terminal,
  Check,
} from "lucide-react";
import { saveMetaSettings, sendCapiEvent } from "../../lib/capi.server";
import { saveStoreSettings } from "../../lib/settings.server";
import { adminSettingsQueryOptions } from "../../lib/adminQueryOptions";
import { getErrorMessage } from "../../lib/utils";
import { toast } from "sonner";
import {
  extractPixelIdsFromInput,
  getMetaDiagnosticLogs,
  trackMetaPageView,
  trackMetaViewContent,
  trackMetaAddToCart,
  trackMetaInitiateCheckout,
  trackMetaPurchase,
  trackMetaLead,
  trackMetaSearch,
  type DiagnosticEventLog,
} from "../../lib/metaTracking";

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

function parsePixelIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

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

  // Multi-pixel & Validation state
  const [pixelIds, setPixelIds] = useState<string[]>([]);
  const [pixelInput, setPixelInput] = useState("");
  const [pixelIdError, setPixelIdError] = useState("");
  const [customCodeInput, setCustomCodeInput] = useState("");
  const [testModeActive, setTestModeActive] = useState(false);

  // Live Event Diagnostic Logs State
  const [diagnosticLogs, setDiagnosticLogs] = useState<DiagnosticEventLog[]>([]);

  const isLocalhost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const refreshLogs = useCallback(() => {
    setDiagnosticLogs(getMetaDiagnosticLogs());
  }, []);

  useEffect(() => {
    refreshLogs();
    const handleEvent = () => refreshLogs();
    if (typeof window !== "undefined") {
      window.addEventListener("meta_diagnostic_event", handleEvent);
      return () => window.removeEventListener("meta_diagnostic_event", handleEvent);
    }
  }, [refreshLogs]);

  useEffect(() => {
    if (settings === null && data) {
      if (data.success && data.settings) {
        const adjustedData = {
          ...data.settings,
          meta_capi_token: data.settings.meta_capi_token ? TOKEN_MASK : "",
        };
        setSettings(adjustedData);
        const parsed = parsePixelIds(adjustedData.meta_pixel_id);
        setPixelIds(parsed);
        setPixelInput(adjustedData.meta_pixel_id || "");
        setCustomCodeInput((adjustedData as any).meta_pixel_custom_code || "");
        const tokenInput = data.settings.meta_capi_token ? TOKEN_MASK : "";
        setCapiTokenInput(tokenInput);
        setIsTokenModified(false);

        // Validate initial pixel input
        if (adjustedData.meta_pixel_id && /[^0-9,\s]/.test(adjustedData.meta_pixel_id)) {
          setPixelIdError(
            "Invalid Meta Pixel ID. A Pixel ID should contain numbers only (e.g. 123456789012345). Do not enter domains such as connect.facebook.net.",
          );
        }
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
          eventId: `test_${Math.random().toString(36).substring(2, 9)}`,
          eventSourceUrl: window.location.href,
          customData: { currency: settings?.currency || "BDT", value: 0 },
          isTest: true,
        },
      })) as { success?: boolean; reason?: string; error?: string };
      if (res && res.success) {
        toast.success("Test Connection Successful!", {
          description: "A CAPI PageView event was processed by Meta Graph API successfully.",
        });
      } else {
        toast.error("Test Connection Failed", {
          description: res.reason
            ? `${res.reason}${res.error ? ` — ${res.error}` : ""}`
            : res.error || "Unknown CAPI configuration error",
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

  const handlePixelInputChange = (val: string) => {
    setPixelInput(val);
    setHasChanges(true);
    const extracted = extractPixelIdsFromInput(val);
    if (val.trim() && extracted.length === 0) {
      setPixelIdError(
        "No 8-32 digit Meta Pixel ID (e.g. 1858870678421134) was found in your text. Please paste a snippet containing your Pixel ID.",
      );
      setPixelIds([]);
      handleChange("meta_pixel_id", val);
      handleChange("meta_pixel_enabled", false);
    } else {
      setPixelIdError("");
      setPixelIds(extracted);
      handleChange("meta_pixel_id", extracted.join(", "));
      handleChange("meta_pixel_enabled", extracted.length > 0);
    }
  };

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

  const mutation = useMutation({
    mutationFn: async () => {
      if (!settings) throw new Error("No settings to save");
      // Save Store Settings via Server Function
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

      // Automatically extract pixel IDs from raw pixelInput if present
      const currentPixelInput = pixelInput.trim();
      const extractedFromInput = extractPixelIdsFromInput(currentPixelInput);
      const effectivePixelId = extractedFromInput.length > 0
        ? extractedFromInput.join(", ")
        : settings.meta_pixel_id || "";
      const effectivePixelEnabled = extractedFromInput.length > 0 || settings.meta_pixel_enabled;

      // Save Meta Settings via Server Function
      const metaResult = await saveMetaSettings({
        data: {
          pixelEnabled: effectivePixelEnabled,
          pixelId: effectivePixelId || currentPixelInput,
          customCode: (settings as any).meta_pixel_custom_code || "",
          capiEnabled: settings.meta_capi_enabled || false,
          capiToken: isTokenModified ? capiTokenInput : settings.meta_capi_token || "",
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
        description: "Meta tracking configuration has been persisted.",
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
    if (!settings || mutation.isPending) return;
    mutation.mutate();
  }

  // Auto-save effect
  useEffect(() => {
    if (!hasChanges || !settings || mutation.isPending) return;

    const timeoutId = setTimeout(() => {
      mutation.mutate();
    }, 1500); // 1.5 second debounce

    return () => clearTimeout(timeoutId);
  }, [settings, hasChanges, capiTokenInput, pixelInput, isTokenModified, mutation.isPending]);

  // Interactive Test Actions
  async function triggerTestEvent(type: string) {
    switch (type) {
      case "PageView":
        await trackMetaPageView(window.location.href);
        toast.success("Dispatched Test PageView event");
        break;
      case "ViewContent":
        await trackMetaViewContent({
          productId: "test-prod-101",
          productName: "Sample Organic Food Item",
          price: 250,
          category: "Organic Food",
        });
        toast.success("Dispatched Test ViewContent event");
        break;
      case "AddToCart":
        await trackMetaAddToCart({
          productId: "test-prod-101",
          productName: "Sample Organic Food Item",
          price: 250,
          quantity: 2,
        });
        toast.success("Dispatched Test AddToCart event");
        break;
      case "InitiateCheckout":
        await trackMetaInitiateCheckout({
          items: [{ id: "test-prod-101", quantity: 2, price: 250 }],
          totalValue: 500,
        });
        toast.success("Dispatched Test InitiateCheckout event");
        break;
      case "Purchase":
        await trackMetaPurchase({
          orderId: `TEST_${Math.floor(Date.now() / 1000)}`,
          totalAmount: 500,
          items: [{ id: "test-prod-101", quantity: 2, price: 250 }],
          userData: { em: "customer@example.com", fn: "Test", ln: "User" },
        });
        toast.success("Dispatched Test Purchase event (Idempotent test order)");
        break;
      case "Lead":
        await trackMetaLead({
          email: "lead@example.com",
          firstName: "John",
          lastName: "Doe",
        });
        toast.success("Dispatched Test Lead event");
        break;
      case "Search":
        await trackMetaSearch("organic honey");
        toast.success("Dispatched Test Search event");
        break;
    }
  }

  if (isLoading || !settings) {
    return (
      <div className="max-w-4xl mx-auto pb-12 relative animate-pulse">
        <div className="mb-8 space-y-2">
          <div className="h-8 w-48 bg-slate-200 rounded-lg"></div>
          <div className="h-4 w-72 bg-slate-100 rounded-lg"></div>
        </div>
      </div>
    );
  }

  const validPixelCount = pixelIds.filter((id) => /^\d{8,32}$/.test(id)).length;
  const isPixelConfigured = settings.meta_pixel_enabled && validPixelCount > 0 && !pixelIdError;
  const isCapiConfigured =
    settings.meta_capi_enabled && (capiTokenInput.length > 0 || settings.meta_capi_token);

  return (
    <div className="max-w-4xl mx-auto pb-12 relative font-sans">
      {/* Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-ink">Store & Marketing Settings</h1>
          <p className="text-mute mt-1">Configure Meta Pixel, Conversions API (CAPI), and core store parameters.</p>
        </div>
      </div>

      <div className="space-y-8">
        {/* ════════════════════════════════════════════════════════════════════
            MARKETING & CONVERSION TRACKING SECTION (REDESIGNED)
            ════════════════════════════════════════════════════════════════════ */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          {/* Main Title Banner */}
          <div className="p-6 border-b border-border/50 bg-gradient-to-r from-slate-900 to-cocoa-deep text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-white/10 text-gold flex items-center justify-center border border-white/10 shrink-0">
                <Activity className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-display font-semibold tracking-tight text-cream">
                  Marketing & Conversion Tracking
                </h2>
                <p className="text-xs text-cream/70 mt-0.5">
                  Unified Meta Pixel + Conversions API Architecture with Event Deduplication
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTestModeActive(!testModeActive)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  testModeActive
                    ? "bg-gold text-cocoa-deep shadow-md"
                    : "bg-white/10 text-cream hover:bg-white/20"
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {testModeActive ? "Test Mode Active" : "Enable Test Mode"}
              </button>

              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConnection || (!settings.meta_capi_enabled && !settings.meta_pixel_enabled)}
                className="flex items-center gap-1.5 px-4 py-2 bg-gold/20 hover:bg-gold/30 text-gold border border-gold/30 rounded-xl font-medium transition-colors disabled:opacity-40 text-xs min-h-[38px]"
              >
                {testingConnection ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Test Connection
              </button>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            {/* ── Development Environment Warning ── */}
            {isLocalhost && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-amber-950">Local Development Environment Detected (127.0.0.1:8083)</div>
                  <p className="text-amber-800 leading-relaxed">
                    Meta's external <b>Event Setup Tool</b> cannot connect to localhost or private development servers from Meta's infrastructure.
                    To verify browser events locally, use the <b>Meta Pixel Helper</b> browser extension or DevTools Network tab.
                    Deploy to a public HTTPS domain when testing Meta Event Setup Tool.
                  </p>
                </div>
              </div>
            )}

            {/* ── Overall Architecture Status Bar ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 border border-border/50 text-xs">
              <div className="flex flex-col gap-1">
                <span className="text-mute font-bold uppercase tracking-wider text-[10px]">Browser Pixel</span>
                <span className={`font-semibold flex items-center gap-1.5 ${isPixelConfigured ? "text-emerald-700" : "text-slate-500"}`}>
                  <span className={`w-2 h-2 rounded-full ${isPixelConfigured ? "bg-emerald-500 animate-pulse" : "bg-slate-300"}`} />
                  {isPixelConfigured ? `● Active (${validPixelCount} ID${validPixelCount > 1 ? "s" : ""})` : "Not Configured"}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-mute font-bold uppercase tracking-wider text-[10px]">Conversions API</span>
                <span className={`font-semibold flex items-center gap-1.5 ${isCapiConfigured ? "text-emerald-700" : "text-slate-500"}`}>
                  <span className={`w-2 h-2 rounded-full ${isCapiConfigured ? "bg-emerald-500 animate-pulse" : "bg-slate-300"}`} />
                  {isCapiConfigured ? "● Connected (Server)" : "Not Configured"}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-mute font-bold uppercase tracking-wider text-[10px]">Deduplication</span>
                <span className={`font-semibold flex items-center gap-1.5 ${isPixelConfigured && isCapiConfigured ? "text-emerald-700" : "text-slate-500"}`}>
                  <span className={`w-2 h-2 rounded-full ${isPixelConfigured && isCapiConfigured ? "bg-emerald-500" : "bg-slate-300"}`} />
                  {isPixelConfigured && isCapiConfigured ? "● Healthy (event_id)" : "Requires Both"}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-mute font-bold uppercase tracking-wider text-[10px]">Status</span>
                <span className={`font-semibold flex items-center gap-1.5 ${hasChanges ? "text-amber-700" : "text-emerald-700"}`}>
                  {hasChanges ? "● Unsaved Changes" : "✓ Saved"}
                </span>
              </div>
            </div>

            {/* ── UNIFIED CUSTOM CSS/JS & TRACKING CONFIGURATION ── */}
            <div className="space-y-6 pt-4">
              <div className="flex items-center justify-between border-b pb-4">
                <div>
                  <h3 className="font-display font-semibold text-ink text-base">Custom CSS/JS & Tracking</h3>
                  <p className="text-xs text-mute mt-0.5">
                    Paste your official Meta Pixel Code or Google Analytics scripts here. The system automatically detects Meta Pixel IDs and sets up advanced ecommerce tracking.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                      pixelIds.length > 0
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        pixelIds.length > 0 ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                      }`}
                    />
                    {pixelIds.length > 0
                      ? `Meta Pixel Active (${pixelIds.length})`
                      : "Pixel Disabled"}
                  </span>
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 flex items-center justify-between">
                    <span>Header</span>
                  </label>
                  <textarea
                    rows={6}
                    placeholder={`<!-- Meta Pixel Code -->\n<script>\n...\n</script>\n<!-- End Meta Pixel Code -->`}
                    value={settings?.tracking_header_code || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleChange("tracking_header_code", val);
                      
                      // Auto-extract Meta Pixel IDs from any pasted code
                      const extracted = extractPixelIdsFromInput(val);
                      setPixelIds(extracted);
                      handleChange("meta_pixel_id", extracted.join(", "));
                      handleChange("meta_pixel_enabled", extracted.length > 0);
                      setHasChanges(true);
                    }}
                    className={`w-full rounded-2xl border px-4 py-3 text-xs font-mono outline-none transition-all text-ink bg-white shadow-sm ${
                      pixelIds.length > 0
                        ? "border-emerald-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                        : "border-border focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    }`}
                  />
                  <p className="text-xs text-mute mt-2 flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600" />
                    <span>
                      Scripts placed in the Header will run early before the page loads. Ideal for tracking pixels and core analytics.
                    </span>
                  </p>
                  
                  {pixelIds.length > 0 && (
                    <div className="mt-3 p-3 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex flex-col gap-1 text-emerald-950 text-xs font-bold">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>✓ Auto-detected Meta Pixel ID(s):</span>
                      </div>
                      <div className="pl-6 font-mono font-medium text-emerald-700">
                        {pixelIds.join(", ")}
                      </div>
                      <div className="pl-6 font-medium text-emerald-800 text-[10px] mt-1">
                        Standard events (PageView, AddToCart, Purchase) will automatically be tracked for these pixels.
                      </div>
                    </div>
                  )}
                </div>
                
                <div>
                  <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 flex items-center justify-between">
                    <span>Footer</span>
                  </label>
                  <textarea
                    rows={6}
                    placeholder={`<!-- Additional Scripts / Third-party Chatbots -->`}
                    value={settings?.tracking_footer_code || ""}
                    onChange={(e) => {
                      handleChange("tracking_footer_code", e.target.value);
                      setHasChanges(true);
                    }}
                    className="w-full rounded-2xl border border-border focus:border-blue-500 focus:ring-4 focus:ring-blue-100 px-4 py-3 text-xs font-mono outline-none transition-all text-ink bg-white shadow-sm"
                  />
                  <p className="text-xs text-mute mt-2 flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600" />
                    <span>
                      Scripts placed in the Footer will run after the page content has loaded. Ideal for live chat widgets and non-blocking elements.
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* ── BROWSER TRACKING STANDARD EVENTS LIST ── */}
            <div className="space-y-4 pt-6 border-t border-border/50">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-gold" />
                <h3 className="font-display font-semibold text-ink text-sm">Automatic Standard Ecommerce Events</h3>
              </div>
              <p className="text-xs text-mute">
                The system automatically generates standard Meta events from real user actions. Admin setup does not require writing custom JavaScript code.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { name: "PageView", desc: "Every page load & SPA navigation", active: true },
                  { name: "ViewContent", desc: "Product detail page view", active: true },
                  { name: "AddToCart", desc: "Successful add to cart action", active: true },
                  { name: "InitiateCheckout", desc: "Checkout page load with items", active: true },
                  { name: "Purchase", desc: "Order creation (Idempotent)", active: true },
                  { name: "Lead", desc: "Contact form submission", active: true },
                  { name: "Search", desc: "Catalog search action", active: true },
                ].map((evt) => (
                  <div key={evt.name} className="p-3 rounded-xl bg-slate-50 border border-border/50 flex flex-col justify-between gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink text-xs">{evt.name}</span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full flex items-center gap-1">
                        <Check className="w-3 h-3" /> Auto
                      </span>
                    </div>
                    <span className="text-[10px] text-mute">{evt.desc}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* ── CONVERSIONS API (CAPI) SECTION ── */}
            <div className="space-y-6 pt-6 border-t border-border/50">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h3 className="font-display font-semibold text-ink text-base">Meta Conversions API (CAPI)</h3>
                  <p className="text-xs text-mute mt-0.5">Dispatches server-side events directly to Meta Graph API to bypass ad-blockers.</p>
                </div>
                <Toggle
                  label="Enable Meta Conversions API"
                  checked={settings?.meta_capi_enabled || false}
                  onChange={(val) => handleChange("meta_capi_enabled", val)}
                  size="lg"
                />
              </div>

              {settings?.meta_capi_enabled && (
                <div className="space-y-5">
                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      CAPI Access Token
                    </label>
                    <input
                      type="password"
                      placeholder="Paste Meta CAPI System User Token"
                      value={capiTokenInput}
                      onChange={(e) => handleCapiTokenChange(e.target.value)}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-mono text-ink bg-white shadow-sm"
                    />
                    <p className="text-xs text-mute mt-1.5 flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      Tokens are encrypted in the database using PGP and never returned in cleartext to client responses.
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      Test Event Code (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. TEST12345 (From Meta Events Manager Test Events tab)"
                      value={settings?.meta_test_event_code || ""}
                      onChange={(e) => handleChange("meta_test_event_code", e.target.value)}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-mono text-ink bg-white shadow-sm"
                    />
                    <p className="text-xs text-amber-700 font-medium mt-1">
                      ⚠️ Remove Test Event Code before routing production traffic!
                    </p>
                  </div>

                  <label className="flex items-center justify-between cursor-pointer pt-2">
                    <div>
                      <div className="text-sm font-medium text-ink">Advanced Matching</div>
                      <div className="text-xs text-mute mt-1">
                        Hashes (SHA-256) customer details (email, phone, name) for improved Meta CAPI matching.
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
                      <div className="text-sm font-medium text-ink">Server Debug Logging</div>
                      <div className="text-xs text-mute mt-1">
                        Outputs CAPI Graph API response status to server console logs.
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

            {/* ── INTERACTIVE TEST MODE PANEL (If active) ── */}
            {testModeActive && (
              <div className="p-5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-gold/10 to-amber-500/10 border border-gold/40 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
                    <Radio className="w-4 h-4 text-amber-600 animate-pulse" />
                    META TRACKING TEST MODE ACTIVE
                  </div>
                  <span className="text-xs text-amber-800">Dispatch test events without placing real orders</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("PageView")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test PageView
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("ViewContent")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test ViewContent
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("AddToCart")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test AddToCart
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("InitiateCheckout")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test InitiateCheckout
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("Purchase")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test Purchase
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("Lead")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test Lead
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestEvent("Search")}
                    className="px-3 py-1.5 rounded-lg bg-white border border-gold/40 text-xs font-bold text-cocoa-deep hover:bg-gold/20"
                  >
                    Test Search
                  </button>
                </div>
              </div>
            )}

            {/* ── LIVE EVENT DIAGNOSTICS LOG PANEL ── */}
            <div className="space-y-4 pt-6 border-t border-border/50">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-slate-700" />
                  <h3 className="font-display font-semibold text-ink text-sm">Recent Meta Event Diagnostics</h3>
                </div>
                <button
                  type="button"
                  onClick={refreshLogs}
                  className="text-xs text-mute hover:text-ink flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Refresh
                </button>
              </div>

              {diagnosticLogs.length === 0 ? (
                <div className="p-6 rounded-2xl bg-slate-50 border border-border/50 text-center text-xs text-mute">
                  No recent Meta tracking events captured in this browser session yet. Visit the storefront or trigger a test event above.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {diagnosticLogs.map((log) => (
                    <div key={log.id} className="p-3 rounded-xl bg-slate-900 text-slate-200 font-mono text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-slate-800">
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-gold">{log.eventName}</span>
                        <span className="text-[10px] text-slate-400">{log.timestamp}</span>
                        <span className="text-[10px] text-slate-500 truncate max-w-[120px]">ID: {log.eventId}</span>
                      </div>

                      <div className="flex items-center gap-2 text-[10px]">
                        <span className={`px-2 py-0.5 rounded ${log.browserSent ? "bg-emerald-950 text-emerald-400 border border-emerald-800" : "bg-slate-800 text-slate-500"}`}>
                          Browser: {log.browserSent ? "✓ Sent" : "Off"}
                        </span>
                        <span className={`px-2 py-0.5 rounded ${log.serverSent ? "bg-emerald-950 text-emerald-400 border border-emerald-800" : "bg-slate-800 text-slate-500"}`}>
                          Server: {log.serverSent ? "✓ Sent" : "Off"}
                        </span>
                        {log.deduplicated && (
                          <span className="px-2 py-0.5 rounded bg-blue-950 text-blue-400 border border-blue-800">
                            ✓ Deduplicated
                          </span>
                        )}
                        {log.error && (
                          <span className="px-2 py-0.5 rounded bg-red-950 text-red-400 border border-red-800 truncate max-w-[150px]">
                            {log.error}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* ── ADVANCED CUSTOM HTML INJECTION (REMOVED: Consolidated into Custom CSS/JS section above) ── */}
          </div>
        </section>

        {/* General Store Information & Contact Cards */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          <div className="p-6 border-b border-border/50 bg-slate-50/50 flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gold/10 text-gold flex items-center justify-center border border-gold/20 shrink-0">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-display font-semibold text-ink">General Information</h2>
              <p className="text-sm text-mute">Core details representing your brand.</p>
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
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Support Contacts Card */}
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
          </div>
        </section>
      </div>

      {/* Sticky Auto-Save Status Bar */}
      <div
        className={`fixed bottom-3 sm:bottom-6 right-3 sm:right-6 z-50 p-3 sm:p-4 bg-white/90 backdrop-blur-lg border border-border/50 rounded-2xl shadow-xl transform transition-all duration-300 ${
          hasChanges || mutation.isPending ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0 pointer-events-none"
        }`}
      >
        <div className="flex items-center gap-3">
          {mutation.isPending ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin text-gold" />
              <span className="text-sm font-medium text-ink">Auto-saving...</span>
            </>
          ) : (
            <>
              <Save className="h-5 w-5 text-mute" />
              <span className="text-sm font-medium text-mute">Unsaved changes...</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
