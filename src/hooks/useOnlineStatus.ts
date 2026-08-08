import { onlineManager } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

function readOnlineStatus() {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function subscribeToOnlineStatus(onStoreChange: () => void) {
  const update = () => {
    onlineManager.setOnline(readOnlineStatus());
    onStoreChange();
  };

  window.addEventListener("online", update, { passive: true });
  window.addEventListener("offline", update, { passive: true });
  return () => {
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
  };
}

export function useOnlineStatus() {
  const isOnline = useSyncExternalStore(subscribeToOnlineStatus, readOnlineStatus, () => true);

  useEffect(() => {
    onlineManager.setOnline(isOnline);
  }, [isOnline]);

  return isOnline;
}
