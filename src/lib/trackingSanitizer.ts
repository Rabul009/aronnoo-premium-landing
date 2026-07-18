const ALLOWED_TRACKING_HOSTS = [
  "connect.facebook.net",
  "facebook.com",
  "www.facebook.com",
  "graph.facebook.com",
  "www.googletagmanager.com",
  "googletagmanager.com",
  "www.google-analytics.com",
  "google-analytics.com",
  "analytics.google.com",
  "static.ads-twitter.com",
  "analytics.tiktok.com",
  "business-api.tiktok.com",
  "bat.bing.com",
  "www.clarity.ms",
  "clarity.ms",
];

const MAX_TRACKING_SNIPPET_LENGTH = 20_000;

function escapeAttr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function isAllowedTrackingUrl(raw: string) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_TRACKING_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    );
  } catch {
    return false;
  }
}

function extractAttr(tag: string, attr: string) {
  const match = tag.match(new RegExp(`${attr}\\s*=\\s*(['"])(.*?)\\1`, "i"));
  return match?.[2]?.trim();
}

function sanitizeExternalTag(tag: string) {
  const src = extractAttr(tag, "src");
  if (!src || !isAllowedTrackingUrl(src)) return "";

  const tagName = tag.match(/^<\s*([a-z0-9-]+)/i)?.[1]?.toLowerCase();
  if (tagName === "script") {
    return `<script async src="${escapeAttr(src)}"></script>`;
  }
  if (tagName === "iframe") {
    return `<iframe src="${escapeAttr(src)}" width="1" height="1" style="display:none" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  }
  if (tagName === "img") {
    return `<img src="${escapeAttr(src)}" width="1" height="1" alt="" style="display:none" referrerpolicy="no-referrer-when-downgrade" />`;
  }
  return "";
}

export function sanitizeTrackingSnippet(code: string | null | undefined) {
  if (!code) return "";
  const trimmed = code.trim().slice(0, MAX_TRACKING_SNIPPET_LENGTH);
  if (!trimmed) return "";

  const allowedParts: string[] = [];
  const tagPattern = /<(script|iframe|img)\b[^>]*>(?:<\/script>)?/gi;
  for (const match of trimmed.matchAll(tagPattern)) {
    const sanitized = sanitizeExternalTag(match[0]);
    if (sanitized) allowedParts.push(sanitized);
  }

  const noscriptPattern = /<noscript\b[^>]*>([\s\S]*?)<\/noscript>/gi;
  for (const match of trimmed.matchAll(noscriptPattern)) {
    const inner = sanitizeTrackingSnippet(match[1]);
    if (inner) allowedParts.push(`<noscript>${inner}</noscript>`);
  }

  return allowedParts.join("\n");
}

export function trackingSnippetWasChanged(original: string | null | undefined) {
  const normalizedOriginal = (original || "").trim();
  if (!normalizedOriginal) return false;
  return sanitizeTrackingSnippet(normalizedOriginal) !== normalizedOriginal;
}

export function appendSanitizedTrackingSnippet(
  code: string | null | undefined,
  target: HTMLElement,
  position: "start" | "end" = "end",
) {
  const sanitized = sanitizeTrackingSnippet(code);
  if (!sanitized) return;

  const template = document.createElement("template");
  template.innerHTML = sanitized;
  const fragment = document.createDocumentFragment();

  for (const node of Array.from(template.content.childNodes)) {
    if (node instanceof HTMLScriptElement && node.src && isAllowedTrackingUrl(node.src)) {
      const script = document.createElement("script");
      script.async = true;
      script.src = node.src;
      fragment.appendChild(script);
      continue;
    }

    if (node instanceof HTMLIFrameElement && node.src && isAllowedTrackingUrl(node.src)) {
      const iframe = document.createElement("iframe");
      iframe.src = node.src;
      iframe.width = "1";
      iframe.height = "1";
      iframe.style.display = "none";
      iframe.loading = "lazy";
      iframe.referrerPolicy = "no-referrer-when-downgrade";
      fragment.appendChild(iframe);
      continue;
    }

    if (node instanceof HTMLImageElement && node.src && isAllowedTrackingUrl(node.src)) {
      const image = document.createElement("img");
      image.src = node.src;
      image.width = 1;
      image.height = 1;
      image.alt = "";
      image.style.display = "none";
      image.referrerPolicy = "no-referrer-when-downgrade";
      fragment.appendChild(image);
    }
  }

  if (position === "start") {
    target.insertBefore(fragment, target.firstChild);
  } else {
    target.appendChild(fragment);
  }
}
