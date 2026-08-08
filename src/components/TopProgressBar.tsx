import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";

export function TopProgressBar() {
  const isLoading = useRouterState({ select: (s) => s.status === "pending" });
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    let timeout: ReturnType<typeof setTimeout>;
    let frame: number;

    if (isLoading) {
      frame = window.requestAnimationFrame(() => {
        setProgress(10);
        interval = setInterval(() => {
          setProgress((p) => (p < 85 ? p + 5 : p));
        }, 200);
      });
    } else {
      frame = window.requestAnimationFrame(() => {
        setProgress(100);
        timeout = setTimeout(() => {
          setProgress(0);
        }, 300);
      });
    }

    return () => {
      window.cancelAnimationFrame(frame);
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [isLoading]);

  if (progress === 0) return null;

  return (
    <div
      className="fixed left-0 top-0 z-[10000] h-1 bg-gold transition-all duration-200 ease-out shadow-[0_0_10px_var(--color-gold)]"
      style={{ width: `${progress}%`, opacity: progress === 100 ? 0 : 1 }}
    />
  );
}
