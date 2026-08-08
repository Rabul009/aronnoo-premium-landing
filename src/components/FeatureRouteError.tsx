import { Link, useRouter } from "@tanstack/react-router";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { clientLogger } from "../lib/logger";
import { Button } from "./ui/button";

export function FeatureRouteError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();

  useEffect(() => {
    clientLogger.error("feature.error_boundary", error);
  }, [error]);

  return (
    <section className="mx-auto flex min-h-[55vh] max-w-2xl items-center px-4 py-16 sm:px-6">
      <div className="w-full rounded-3xl border border-border bg-white p-7 text-center shadow-sm sm:p-10">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-red-50 text-red-700">
          <AlertTriangle aria-hidden="true" className="h-6 w-6" />
        </div>
        <h1 className="mt-5 font-display text-3xl text-ink">This section didn’t load</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-mute">
          Your information is still safe. Check your connection and try this section again.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Button
            onClick={() => {
              void router.invalidate();
              reset();
            }}
          >
            <RefreshCw aria-hidden="true" />
            Try again
          </Button>
          <Button variant="outline" asChild>
            <Link to="/">Return home</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
