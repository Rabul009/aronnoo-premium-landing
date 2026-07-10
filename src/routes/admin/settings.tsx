import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../../lib/insforge";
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
} from "lucide-react";
import { saveMetaSettings, sendCapiEvent } from "../../lib/capi.server";
import { getErrorMessage } from "../../lib/utils";

export const Route = createFileRoute("/admin/settings")({
  component: AdminSettings,
});

const TOKEN_MASK = "********";

type StoreSettings = {
  id?: string;
  store_name: string;
  contact_email: string;
  contact_phone: string;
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

// ── PERFORMANCE: Global cache for admin settings ──
let _cachedAdminSettings: StoreSettings | null = null;
let _cachedCapiTokenInput: string = "";

function AdminSettings() {
  const [loading, setLoading] = useState(!_cachedAdminSettings);
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [settings, setSettings] = useState<StoreSettings | null>(_cachedAdminSettings);
  const [hasChanges, setHasChanges] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [capiTokenInput, setCapiTokenInput] = useState(_cachedCapiTokenInput);
  const [isTokenModified, setIsTokenModified] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings(isBackground = false) {
    if (!isBackground && !_cachedAdminSettings) setLoading(true);
    const { data, error } = await insforge.database
      .from("store_settings")
      .select(
        "id,store_name,contact_email,contact_phone,currency,maintenance_mode,theme,meta_pixel_enabled,meta_pixel_id,meta_capi_enabled,meta_capi_token,meta_test_event_code,meta_advanced_matching,meta_debug_logging,tracking_header_code,tracking_footer_code,tracking_body_code,tracking_enabled",
      )
      .limit(1)
      .single();

    if (!error && data) {
      const adjustedData = {
        ...data,
        meta_capi_token: data.meta_capi_token ? TOKEN_MASK : "",
      };
      _cachedAdminSettings = adjustedData;
      setSettings(adjustedData);
      const tokenInput = data.meta_capi_token ? TOKEN_MASK : "";
      _cachedCapiTokenInput = tokenInput;
      setCapiTokenInput(tokenInput);
      setIsTokenModified(false);
    } else if (!data) {
      setSettings({
        store_name: "",
        contact_email: "",
        contact_phone: "",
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
      });
      setCapiTokenInput("");
      setIsTokenModified(true);
    }
    if (!isBackground) setLoading(false);
  }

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
        alert("Test Connection Successful! Event sent to Meta.");
      } else {
        alert(
          "Test Connection Failed: " +
            (res && res.reason) +
            (res && res.error ? " - " + (res && res.error) : ""),
        );
      }
    } catch (err: unknown) {
      alert("Error: " + (err instanceof Error ? err.message : String(err)));
    }
    setTestingConnection(false);
  }

  const handleChange = (field: string, value: string | boolean | number) => {
    setSettings({ ...settings, [field]: value } as StoreSettings);
    setHasChanges(true);
  };

  const handleCapiTokenChange = (val: string) => {
    let newValue = val;
    if (!isTokenModified) {
      if (val === TOKEN_MASK) {
        return;
      }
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

  async function handleSave(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      if (settings.id) {
        await insforge.database
          .from("store_settings")
          .update({
            store_name: settings.store_name,
            contact_email: settings.contact_email,
            contact_phone: settings.contact_phone,
            currency: settings.currency,
            maintenance_mode: settings.maintenance_mode,
            theme: settings.theme,
          })
          .eq("id", settings.id);
      } else {
        const { data } = await insforge.database
          .from("store_settings")
          .insert([settings])
          .select()
          .single();
        if (data) setSettings(data);
      }

      // Save Meta Settings via Server Function
      await saveMetaSettings({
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

      if (isTokenModified) {
        if (settings.meta_capi_token) {
          setCapiTokenInput(TOKEN_MASK);
          setIsTokenModified(false);
          setSettings((prev) => (prev ? { ...prev, meta_capi_token: TOKEN_MASK } : null));
        } else {
          setCapiTokenInput("");
          setIsTokenModified(false);
          setSettings((prev) => (prev ? { ...prev, meta_capi_token: "" } : null));
        }
      }

      setHasChanges(false);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } catch (err) {
      console.error("Failed to save settings", err);
      alert("Failed to save settings. Please try again.");
    }
    setSaving(false);
  }

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <p className="text-sm font-medium text-mute animate-pulse">Loading settings...</p>
        </div>
      </div>
    );
  }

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
                    <option value="USD">US Dollar ($)</option>
                    <option value="EUR">Euro (€)</option>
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
              <div className="relative shrink-0 mt-2 sm:mt-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={settings?.maintenance_mode || false}
                  onChange={(e) => handleChange("maintenance_mode", e.target.checked)}
                />
                <div className="w-12 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
              </div>
            </label>
          </div>
        </section>

        {/* Meta Pixel & Marketing Tracking Card */}
        <section className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
          <div className="p-6 border-b border-border/50 bg-slate-50/50 flex items-center justify-between gap-3">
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
              className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-ink rounded-lg font-medium hover:bg-slate-200 transition-colors disabled:opacity-50 text-sm"
            >
              {testingConnection ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              Test Connection
            </button>
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            {/* Browser Pixel Settings */}
            <div className="space-y-6">
              <h3 className="font-semibold text-ink text-sm border-b pb-2">
                Browser Pixel Tracking
              </h3>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-ink">Enable Meta Pixel</div>
                  <div className="text-xs text-mute mt-1">
                    Injects base script and tracks standard events (PageView, AddToCart, etc).
                  </div>
                </div>
                <div className="relative shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={settings?.meta_pixel_enabled || false}
                    onChange={(e) => handleChange("meta_pixel_enabled", e.target.checked)}
                  />
                  <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </div>
              </label>

              {settings?.meta_pixel_enabled && (
                <div>
                  <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                    Meta Pixel IDs (Comma separated for multiple)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 1234567, 8901234"
                    value={settings?.meta_pixel_id || ""}
                    onChange={(e) => handleChange("meta_pixel_id", e.target.value)}
                    className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                  />
                </div>
              )}
            </div>

            {/* Conversions API Settings */}
            <div className="space-y-6 pt-6 border-t border-border/50">
              <h3 className="font-semibold text-ink text-sm border-b pb-2">
                Conversions API (Server-Side)
              </h3>
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-ink">Enable Conversions API</div>
                  <div className="text-xs text-mute mt-1">
                    Sends deduplicated server-side events directly to Meta Graph API for bypass
                    ad-blockers.
                  </div>
                </div>
                <div className="relative shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={settings?.meta_capi_enabled || false}
                    onChange={(e) => handleChange("meta_capi_enabled", e.target.checked)}
                  />
                  <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </div>
              </label>

              {settings?.meta_capi_enabled && (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      CAPI Access Tokens (Comma separated if using multiple pixels with different
                      tokens)
                    </label>
                    <input
                      type="password"
                      placeholder="e.g. EAAB123..., EAAB456..."
                      value={capiTokenInput}
                      onChange={(e) => handleCapiTokenChange(e.target.value)}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all font-medium text-ink bg-white shadow-sm"
                    />
                    <p className="text-xs text-mute mt-1">
                      Token is encrypted in the database. Never exposed in frontend source.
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
                    <p className="text-xs text-mute mt-1">
                      Only use for testing. Remove this in production!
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
                    <div className="relative shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={settings?.meta_advanced_matching ?? true}
                        onChange={(e) => handleChange("meta_advanced_matching", e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                    </div>
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-ink">Debug Logging</div>
                      <div className="text-xs text-mute mt-1">
                        Log CAPI requests to server console for troubleshooting.
                      </div>
                    </div>
                    <div className="relative shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={settings?.meta_debug_logging || false}
                        onChange={(e) => handleChange("meta_debug_logging", e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                    </div>
                  </label>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Tracking / Custom CSS JS Section */}
      <div className="max-w-4xl mx-auto space-y-6 mb-24 mt-12">
        <section className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-border/50">
          <div className="flex items-center gap-3 mb-6 pb-6 border-b border-border/50">
            <div className="h-12 w-12 rounded-2xl bg-slate-100 flex items-center justify-center">
              <Globe className="h-6 w-6 text-slate-600" />
            </div>
            <div>
              <h2 className="text-xl font-display font-semibold text-ink">Tracking / Custom JS</h2>
              <p className="text-sm text-mute">
                Manage tracking scripts globally for your storefront.
              </p>
            </div>
          </div>

          <div className="space-y-8">
            {/* Enable/Disable Toggle */}
            <label className="flex items-center justify-between cursor-pointer p-4 bg-slate-50 rounded-2xl border border-slate-100 hover:bg-slate-100 transition-colors">
              <div>
                <div className="font-semibold text-ink">Enable Custom Tracking</div>
                <div className="text-sm text-mute mt-1">
                  When enabled, these scripts will automatically inject into the storefront pages.
                </div>
              </div>
              <div className="relative shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={settings?.tracking_enabled || false}
                  onChange={(e) => handleChange("tracking_enabled", e.target.checked)}
                />
                <div className="w-12 h-6 bg-slate-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </div>
            </label>

            {/* Header Code */}
            <div>
              <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                Header Code {`<head>`}
              </label>
              <textarea
                value={settings?.tracking_header_code || ""}
                onChange={(e) => handleChange("tracking_header_code", e.target.value)}
                placeholder="<!-- Paste Meta Pixel, Google Analytics, or TikTok Pixel here -->"
                rows={6}
                className="w-full rounded-xl border border-border p-4 text-sm font-mono focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all text-ink bg-slate-50 shadow-inner"
                spellCheck="false"
              />
              <p className="text-xs text-mute mt-2">
                Code placed here will be injected right before the closing {`</head>`} tag. Ideal
                for base pixel code (Meta, Google Tag Manager).
              </p>
            </div>

            {/* Body Start Code */}
            <div>
              <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                Body Start Code {`<body>`}
              </label>
              <textarea
                value={settings?.tracking_body_code || ""}
                onChange={(e) => handleChange("tracking_body_code", e.target.value)}
                placeholder="<!-- Paste Google Tag Manager noscript here -->"
                rows={4}
                className="w-full rounded-xl border border-border p-4 text-sm font-mono focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all text-ink bg-slate-50 shadow-inner"
                spellCheck="false"
              />
              <p className="text-xs text-mute mt-2">
                Code placed here will be injected immediately after the opening {`<body>`} tag.
                Usually required for Google Tag Manager {`<noscript>`} tags.
              </p>
            </div>

            {/* Footer Code */}
            <div>
              <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                Footer Code {`</body>`}
              </label>
              <textarea
                value={settings?.tracking_footer_code || ""}
                onChange={(e) => handleChange("tracking_footer_code", e.target.value)}
                placeholder="<!-- Paste custom scripts to run after page load -->"
                rows={4}
                className="w-full rounded-xl border border-border p-4 text-sm font-mono focus:border-blue-500 focus:ring-4 focus:ring-blue-100 outline-none transition-all text-ink bg-slate-50 shadow-inner"
                spellCheck="false"
              />
              <p className="text-xs text-mute mt-2">
                Code placed here will be injected before the closing {`</body>`} tag.
              </p>
            </div>

            <div className="bg-yellow-50/50 p-4 rounded-xl border border-yellow-200">
              <h4 className="text-sm font-semibold text-yellow-800 mb-1">Important Note</h4>
              <p className="text-xs text-yellow-700">
                Only add trusted tracking scripts. These scripts will execute on the public website
                and have access to the page environment. Test with tools like Meta Pixel Helper
                after saving.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Sticky Save Bar */}
      <div
        className={`sticky bottom-6 z-50 mt-8 p-4 bg-white/90 backdrop-blur-lg border border-border/50 rounded-2xl shadow-xl transform transition-all duration-300 ${hasChanges ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0 pointer-events-none"}`}
      >
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-sm font-medium text-ink text-center sm:text-left">
            You have unsaved changes. Don't forget to save before leaving.
          </div>
          <button
            onClick={() => handleSave()}
            disabled={saving}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-cocoa-deep text-cream px-8 py-3 rounded-xl font-bold hover:bg-cocoa transition-all shadow-md active:scale-95 disabled:opacity-50 disabled:active:scale-100"
          >
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>

      {/* Success Toast Overlay (Simple Implementation) */}
      {showSuccess && (
        <div className="fixed top-4 right-4 z-[100] flex items-center gap-3 bg-green-50 border border-green-200 text-green-800 px-6 py-4 rounded-2xl shadow-lg animate-in slide-in-from-top-10 fade-in duration-300">
          <CheckCircle2 className="w-6 h-6 text-green-500" />
          <div>
            <div className="font-bold">Success</div>
            <div className="text-sm">Settings saved successfully.</div>
          </div>
        </div>
      )}
    </div>
  );
}
