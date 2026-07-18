import { createClient } from "@insforge/sdk";

const insforgeUrl = import.meta.env.VITE_INSFORGE_URL;
const insforgeAnonKey = import.meta.env.VITE_INSFORGE_ANON_KEY;

export const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

export function getClientAccessToken() {
  if (typeof window === "undefined") return undefined;
  const authHeader = insforge.getHttpClient().getHeaders().Authorization;
  return authHeader?.replace(/^Bearer\s+/i, "");
}
