import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { clientLogger, installGlobalErrorReporting } from "../lib/logger";
import { AuthProvider } from "../lib/auth";
import { useCartStore } from "../store/cartStore";
import { Header } from "../components/Header";
import { Footer } from "../components/Footer";
import { TopProgressBar } from "../components/TopProgressBar";
import { OfflineBanner } from "../components/OfflineBanner";
import { MaintenanceGate } from "../components/MaintenanceGate";
import { ConsentProvider, useMarketingConsent } from "../lib/consent";
import { getPublicBootstrap } from "../lib/bootstrap.server";
import type { PublicStoreSettings } from "../lib/settings.server";

const MetaPixel = lazy(() =>
  import("../components/MetaPixel").then((module) => ({ default: module.MetaPixel })),
);
const CustomTracking = lazy(() =>
  import("../components/CustomTracking").then((module) => ({ default: module.CustomTracking })),
);
const Toaster = lazy(() => import("sonner").then((module) => ({ default: module.Toaster })));
const WebVitalsReporter = lazy(() =>
  import("../components/WebVitalsReporter").then((module) => ({
    default: module.WebVitalsReporter,
  })),
);

function MarketingTracking({ settings }: { settings: PublicStoreSettings }) {
  const { choice } = useMarketingConsent();
  if (choice !== "granted") return null;

  return (
    <Suspense fallback={null}>
      <MetaPixel settings={settings} />
      <CustomTracking settings={settings} />
    </Suspense>
  );
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    clientLogger.error("route.error_boundary", error, {
      boundary: "tanstack_root_error_component",
    });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: () => getPublicBootstrap(),
  head: ({ loaderData }) => {
    const storeName = loaderData?.settings.store_name?.trim() || "Online Store";
    const origin = loaderData?.settings.site_origin || "";
    const title = `${storeName} | Online Store`;
    const description = `Browse ${storeName}'s live product catalog and place cash-on-delivery orders in BDT.`;
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        ...(origin ? [{ property: "og:url", content: `${origin}/` }] : []),
        ...(origin
          ? [{ property: "og:image", content: `${origin}/assets/hero-bg-custom.webp` }]
          : []),
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
        { rel: "icon", href: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
        { rel: "icon", href: "/favicon-16x16.png", type: "image/png", sizes: "16x16" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
        { rel: "manifest", href: "/site.webmanifest" },
        {
          rel: "preload",
          href: "/fonts/inter-latin.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        {
          rel: "preload",
          href: "/fonts/cormorant-garamond-latin.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        ...(origin ? [{ rel: "canonical", href: `${origin}/` }] : []),
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const bootstrap = Route.useLoaderData();
  const publicSettings = bootstrap.settings;
  const router = useRouter();
  const isAdminRoute = router.state.location.pathname.startsWith("/admin");

  useEffect(() => {
    void useCartStore.persist.rehydrate();
  }, []);

  useEffect(() => installGlobalErrorReporting(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <ConsentProvider initialChoice={bootstrap.consent}>
        <AuthProvider initialUser={bootstrap.sessionUser}>
          <div className="flex min-h-screen flex-col bg-cream">
            <OfflineBanner />
            <TopProgressBar />
            {isAdminRoute ? (
              <Outlet />
            ) : (
              <>
                <Header />
                <main className="flex-1">
                  <MarketingTracking settings={publicSettings} />
                  <MaintenanceGate settings={publicSettings}>
                    <Outlet />
                  </MaintenanceGate>
                </main>
                <Footer settings={publicSettings} />
              </>
            )}
          </div>
          <Suspense fallback={null}>
            <WebVitalsReporter />
            <Toaster
              position="bottom-right"
              richColors
              toastOptions={{
                style: {
                  background: "var(--color-cream)",
                  color: "var(--color-ink)",
                  border: "1px solid var(--color-border)",
                },
                className: "font-sans",
              }}
            />
          </Suspense>
        </AuthProvider>
      </ConsentProvider>
    </QueryClientProvider>
  );
}
