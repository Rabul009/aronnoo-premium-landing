import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { routeTree } from "./routeTree.gen";

const getCspNonce = createIsomorphicFn()
  .server(() => getRequestHeader("x-csp-nonce"))
  .client(() => undefined);

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000, // 30s before data is considered stale
        gcTime: 5 * 60_000, // Keep unused data in cache for 5 minutes
        refetchOnWindowFocus: false, // Don't refetch when user switches tabs
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    ssr: { nonce: getCspNonce() },
    scrollRestoration: true,

    // ── PERFORMANCE: Instant Navigation ──
    // Preload routes when user shows intent (hover/touch)
    defaultPreload: "intent",
    // Keep preloaded data fresh for 30s — prevents re-fetching on click
    defaultPreloadStaleTime: 30_000,
    // Mark data as stale after 60s — enables background revalidation
    defaultStaleTime: 60_000,

    // ── NATIVE FEEL: Enable View Transitions API ──
    // Automatically animates page changes with a cross-fade/morph effect
    defaultViewTransition: true,
  });

  return router;
};
