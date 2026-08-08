/* eslint-disable react-refresh/only-export-components -- The auth provider and its hook intentionally share a private context. */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/cartStore";
import { clearAdminSession } from "./admin-auth.server";
import { clientLogger } from "./logger";
import { getSessionUser } from "./session.server";

export type UserRole = "admin" | "customer";

export interface User {
  id: string;
  email: string;
  name?: string;
  role: UserRole;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signOut: async () => {},
  refreshUser: async () => {},
});

const AUTH_SYNC_KEY = "aronnoo-auth-sync";

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string) {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

export function AuthProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: User | null;
}) {
  const [user, setUser] = useState<User | null>(initialUser);
  const [loading, setLoading] = useState(false);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);
  const lastSilentRefreshRef = useRef(0);

  const resolveUser = useCallback(async () => {
    const result = await withTimeout(getSessionUser(), 8_000, "Session lookup");
    setUser(result.success ? result.user : null);
  }, []);

  const refreshUser = useCallback(async () => {
    const activeRefresh = refreshPromiseRef.current;
    if (activeRefresh) {
      await activeRefresh.catch(() => undefined);
      return;
    }

    const refresh = (async () => {
      setLoading(true);
      try {
        await resolveUser();
      } catch {
        clientLogger.error("auth.session_refresh_failed");
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();

    refreshPromiseRef.current = refresh;
    try {
      await refresh;
    } finally {
      if (refreshPromiseRef.current === refresh) refreshPromiseRef.current = null;
    }
  }, [resolveUser]);

  useEffect(() => {
    const refreshSilently = () => {
      const now = Date.now();
      if (
        document.visibilityState === "visible" &&
        user &&
        now - lastSilentRefreshRef.current >= 30_000
      ) {
        lastSilentRefreshRef.current = now;
        void resolveUser().catch(() => setUser(null));
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === AUTH_SYNC_KEY) refreshSilently();
    };
    const channel =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(AUTH_SYNC_KEY);
    channel?.addEventListener("message", refreshSilently);
    window.addEventListener("focus", refreshSilently, { passive: true });
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", refreshSilently, { passive: true });
    return () => {
      channel?.removeEventListener("message", refreshSilently);
      channel?.close();
      window.removeEventListener("focus", refreshSilently);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", refreshSilently);
    };
  }, [resolveUser, user]);

  useEffect(() => {
    if (user?.role === "customer") void useWishlistStore.getState().fetchWishlist(user.id);
  }, [user]);

  const signOut = useCallback(async () => {
    await clearAdminSession().catch(() => undefined);
    setUser(null);
    useWishlistStore.getState().setWishlist([]);
    useCartStore.getState().clearCart();
    const timestamp = String(Date.now());
    localStorage.setItem(AUTH_SYNC_KEY, timestamp);
    const channel =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(AUTH_SYNC_KEY);
    channel?.postMessage({ type: "signed-out", timestamp });
    channel?.close();
  }, []);

  const value = useMemo(
    () => ({ user, loading, signOut, refreshUser }),
    [loading, refreshUser, signOut, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
