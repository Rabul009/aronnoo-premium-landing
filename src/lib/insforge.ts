const insforgeUrl = import.meta.env.VITE_INSFORGE_URL;
const insforgeAnonKey = import.meta.env.VITE_INSFORGE_ANON_KEY;

type AuthClient = ReturnType<(typeof import("@insforge/sdk"))["createClient"]>;
let authClientPromise: Promise<AuthClient> | null = null;

export function getAuthInsforge() {
  if (!authClientPromise) {
    authClientPromise = import("@insforge/sdk").then(({ createClient: createAuthClient }) =>
      createAuthClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey }),
    );
  }
  return authClientPromise;
}

type BrowserSessionClient = ReturnType<(typeof import("@insforge/sdk/ssr"))["createBrowserClient"]>;

let sessionClientPromise: Promise<BrowserSessionClient> | null = null;

// The SSR helper is lazy so its cookie/session code stays out of the public
// storefront's initial bundle. Auth mutations remain server-side.
export function getSessionInsforge() {
  if (!sessionClientPromise) {
    sessionClientPromise = import("@insforge/sdk/ssr").then(({ createBrowserClient }) =>
      createBrowserClient({
        baseUrl: insforgeUrl,
        anonKey: insforgeAnonKey,
        refreshUrl: "/api/auth/refresh",
      }),
    );
  }
  return sessionClientPromise;
}
