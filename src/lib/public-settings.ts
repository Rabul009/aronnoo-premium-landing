import { useEffect, useState } from "react";
import { getPublicStoreSettings } from "./settings.server";

export type PublicStoreSettings = Awaited<ReturnType<typeof getPublicStoreSettings>>;

let settingsRequest: Promise<PublicStoreSettings> | null = null;

export function loadPublicStoreSettings() {
  if (!settingsRequest) settingsRequest = getPublicStoreSettings();
  return settingsRequest;
}

export function invalidatePublicStoreSettings() {
  settingsRequest = null;
}

export function usePublicStoreSettings() {
  const [settings, setSettings] = useState<PublicStoreSettings | null>(null);

  useEffect(() => {
    let active = true;
    void loadPublicStoreSettings().then((value) => {
      if (active) setSettings(value);
    });
    return () => {
      active = false;
    };
  }, []);

  return settings;
}
