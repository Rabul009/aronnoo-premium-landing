import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-[1000] flex min-h-11 items-center justify-center gap-2 bg-cocoa-deep px-4 py-2 text-center text-sm font-semibold text-cream"
    >
      <WifiOff className="h-4 w-4" aria-hidden="true" />
      No internet connection. Browsing may use saved data; online actions are paused.
    </div>
  );
}
