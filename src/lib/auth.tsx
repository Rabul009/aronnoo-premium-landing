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
import { insforge } from "./insforge";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/cartStore";
import { clearAdminSession } from "./admin-auth.server";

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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string) {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshPromiseRef = useRef<Promise<void> | null>(null);

  const resolveUser = useCallback(async () => {
    const { data, error } = await withTimeout(
      insforge.auth.getCurrentUser(),
      8_000,
      "Auth session lookup",
    );
    if (error || !data?.user) {
      setUser(null);
      return;
    }

    const [adminResult, userResult] = await Promise.allSettled([
      withTimeout(
        insforge.database
          .from("admins")
          .select("user_id")
          .eq("user_id", data.user.id)
          .single() as unknown as Promise<{ data: { user_id: string } | null; error: unknown }>,
        5_000,
        "Admin role lookup",
      ),
      withTimeout(
        insforge.database
          .from("users")
          .select("name")
          .eq("id", data.user.id)
          .single() as unknown as Promise<{ data: { name: string } | null; error: unknown }>,
        5_000,
        "User profile lookup",
      ),
    ]);

    const adminData = adminResult.status === "fulfilled" ? adminResult.value.data : null;
    let userData = userResult.status === "fulfilled" ? userResult.value.data : null;
    const profileName = data.user.profile?.name?.trim() || "";

    if (!userData) {
      const { error: profileError } = await insforge.database.from("users").insert([
        {
          id: data.user.id,
          email: data.user.email,
          name: profileName,
          role: "customer",
        },
      ]);
      if (!profileError) userData = { name: profileName };
    }

    setUser({
      id: data.user.id,
      email: data.user.email,
      name: userData?.name || profileName,
      role: adminData ? "admin" : "customer",
    });
  }, []);

  const refreshUser = useCallback(async () => {
    const activeRefresh = refreshPromiseRef.current;
    if (activeRefresh) await activeRefresh.catch(() => undefined);

    const refresh = (async () => {
      setLoading(true);
      try {
        await resolveUser();
      } catch {
        console.error("Failed to refresh the authenticated session.");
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
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (user) void useWishlistStore.getState().fetchWishlist(user.id);
  }, [user]);

  const signOut = useCallback(async () => {
    await clearAdminSession().catch(() => undefined);
    await insforge.auth.signOut();
    setUser(null);
    useWishlistStore.getState().setWishlist([]);
    useCartStore.getState().clearCart();
  }, []);

  const value = useMemo(
    () => ({ user, loading, signOut, refreshUser }),
    [loading, refreshUser, signOut, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
