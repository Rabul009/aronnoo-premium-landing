import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Wrench } from "lucide-react";
import { useAuth } from "../lib/auth";
import type { PublicStoreSettings } from "../lib/settings.server";

export function MaintenanceGate({
  children,
  settings,
}: {
  children: ReactNode;
  settings: PublicStoreSettings;
}) {
  const { user, loading } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isAccessRoute = pathname.startsWith("/admin") || pathname === "/auth";
  if (!settings?.maintenance_mode || isAccessRoute || loading || user?.role === "admin") {
    return children;
  }

  return (
    <section className="grid min-h-[70vh] place-items-center bg-cream px-4 py-16 text-center">
      <div className="max-w-xl rounded-3xl border border-border bg-white p-8 shadow-sm sm:p-12">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gold/15 text-cocoa-deep">
          <Wrench className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-4xl font-bold text-ink">Store maintenance</h1>
        <p className="mt-3 leading-relaxed text-mute">
          {settings.store_name || "The store"} is temporarily unavailable while updates are in
          progress. Please check back shortly.
        </p>
        <Link
          to="/auth"
          className="mt-6 inline-flex min-h-11 items-center rounded-xl border border-cocoa-deep px-5 text-sm font-bold text-cocoa-deep"
        >
          Staff sign in
        </Link>
      </div>
    </section>
  );
}
