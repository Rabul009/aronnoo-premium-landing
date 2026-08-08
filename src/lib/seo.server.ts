import { databasePool } from "./database.server";
import { getOptionalServerEnv } from "./env.server";
import { logServerError } from "./validation.server";

function xmlEscape(value: string) {
  return value.replace(/[<>&'"]/g, (character) => {
    const entities: Record<string, string> = {
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;",
      "'": "&apos;",
      '"': "&quot;",
    };
    return entities[character];
  });
}

async function canonicalOrigin(requestUrl: string) {
  const configured = (await getOptionalServerEnv("APP_ORIGIN"))?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:") return url.origin;
    } catch {
      // Fall through to the safe local-development origin.
    }
  }
  const requested = new URL(requestUrl);
  if (requested.hostname === "localhost" || requested.hostname === "127.0.0.1") {
    return requested.origin;
  }
  return "";
}

export async function renderSitemap(requestUrl: string) {
  const origin = await canonicalOrigin(requestUrl);
  if (!origin) return null;
  const staticPaths = ["/", "/shop", "/categories", "/about", "/contact", "/faq", "/privacy"];
  let products: Array<{ id: string; updated_at: string | null }> = [];
  try {
    const result = await databasePool.query<{ id: string; updated_at: string | null }>(
      `SELECT id::text, updated_at::text
       FROM public.products
       WHERE is_active = true
       ORDER BY updated_at DESC NULLS LAST, id
       LIMIT 50000`,
    );
    products = result.rows;
  } catch (error) {
    logServerError("Dynamic sitemap product query failed", error);
  }

  const urls = [
    ...staticPaths.map((path) => ({ location: `${origin}${path}`, modified: null })),
    ...products.map((product) => ({
      location: `${origin}/product/${encodeURIComponent(product.id)}`,
      modified: product.updated_at ? new Date(product.updated_at).toISOString() : null,
    })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(
      ({ location, modified }) =>
        `  <url><loc>${xmlEscape(location)}</loc>${modified ? `<lastmod>${xmlEscape(modified)}</lastmod>` : ""}</url>`,
    )
    .join("\n")}\n</urlset>`;
}

export async function renderRobots(requestUrl: string) {
  const origin = await canonicalOrigin(requestUrl);
  const sitemap = origin ? `\nSitemap: ${origin}/sitemap.xml` : "";
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /auth\nDisallow: /cart\nDisallow: /checkout\nDisallow: /wishlist\nDisallow: /account\nDisallow: /track-order\nDisallow: /unsubscribe${sitemap}\n`;
}
