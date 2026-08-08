import { useEffect } from "react";
import { reportWebVitals } from "../lib/web-vitals.server";

export function WebVitalsReporter() {
  useEffect(() => {
    if (Math.random() > 0.1) return;
    let active = true;

    void import("web-vitals").then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
      if (!active) return;
      const report = (metric: {
        name: "CLS" | "FCP" | "INP" | "LCP" | "TTFB";
        value: number;
        rating: "good" | "needs-improvement" | "poor";
        navigationType: string;
      }) => {
        void reportWebVitals({
          data: {
            name: metric.name,
            value: metric.value,
            rating: metric.rating,
            route: window.location.pathname.slice(0, 300),
            navigationType: metric.navigationType,
          },
        }).catch(() => undefined);
      };

      onCLS(report);
      onFCP(report);
      onINP(report);
      onLCP(report);
      onTTFB(report);
    });

    return () => {
      active = false;
    };
  }, []);

  return null;
}
