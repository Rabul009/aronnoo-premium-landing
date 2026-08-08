/* eslint-disable react-refresh/only-export-components -- Provider, hook, and consent gate share one private state boundary. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setMarketingConsent, type MarketingConsent } from "./consent.server";

let clientConsentGranted = false;

export function hasClientMarketingConsent() {
  return clientConsentGranted;
}

type ConsentContextValue = {
  choice: MarketingConsent;
  loading: boolean;
  saving: boolean;
  choose: (choice: Exclude<MarketingConsent, null>) => Promise<void>;
};

const ConsentContext = createContext<ConsentContextValue>({
  choice: null,
  loading: true,
  saving: false,
  choose: async () => undefined,
});

export function ConsentProvider({
  children,
  initialChoice = null,
}: {
  children: ReactNode;
  initialChoice?: MarketingConsent;
}) {
  const [choice, setChoice] = useState<MarketingConsent>(initialChoice);
  const loading = false;
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    clientConsentGranted = choice === "granted";
  }, [choice]);

  const value = useMemo<ConsentContextValue>(
    () => ({
      choice,
      loading,
      saving,
      choose: async (nextChoice) => {
        setSaving(true);
        try {
          const result = await setMarketingConsent({ data: { choice: nextChoice } });
          if (!result.success) throw new Error(result.error);
          clientConsentGranted = nextChoice === "granted";
          setChoice(nextChoice);
        } finally {
          setSaving(false);
        }
      },
    }),
    [choice, loading, saving],
  );

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useMarketingConsent() {
  return useContext(ConsentContext);
}
