import { reportBrowserError } from "./observability.server";

type SafeValue = string | number | boolean | null | undefined;
type SafeContext = Record<string, SafeValue>;

const SENSITIVE_KEY = /token|secret|password|cookie|authorization|email|phone|address/i;

function safeContext(context: SafeContext = {}) {
  return Object.fromEntries(
    Object.entries(context)
      .filter(([key, value]) => !SENSITIVE_KEY.test(key) && value !== undefined)
      .slice(0, 12)
      .map(([key, value]) => [
        key.slice(0, 60),
        typeof value === "string" ? value.replace(/[\r\n]/g, " ").slice(0, 160) : (value ?? null),
      ]),
  );
}

function correlationId() {
  return globalThis.crypto?.randomUUID?.() || "00000000-0000-4000-8000-000000000000";
}

function report(action: string, error?: unknown, context?: SafeContext) {
  const errorName = error instanceof Error ? error.name.slice(0, 80) : "ApplicationError";
  if (import.meta.env.DEV) {
    console.error(`[${action}]`, errorName, safeContext(context));
  }
  if (typeof window === "undefined" || Math.random() > 0.25) return;
  void reportBrowserError({
    data: {
      correlationId: correlationId(),
      action: action.replace(/[^a-z0-9_.:-]/gi, "_").slice(0, 100),
      route: window.location.pathname.slice(0, 300),
      severity: "error",
      errorName,
      context: safeContext(context),
    },
  }).catch(() => undefined);
}

export const clientLogger = { error: report };

export function installGlobalErrorReporting() {
  if (typeof window === "undefined") return () => undefined;
  const onError = (event: ErrorEvent) => report("window.error", event.error);
  const onRejection = (event: PromiseRejectionEvent) =>
    report("window.unhandled_rejection", event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
