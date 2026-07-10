import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import { insforge } from "./insforge";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/cartStore";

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

// ── PERFORMANCE: Global session cache ──
// Prevents re-querying auth on every navigation
let cachedUser: User | null = null;
let sessionResolved = false;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string) {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(cachedUser);
  const [loading, setLoading] = useState(!sessionResolved);
  const fetchingRef = useRef(false);

  const fetchUser = async () => {
    // Prevent duplicate fetches
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setLoading(true);
    try {
      const { data, error } = await withTimeout(
        insforge.auth.getCurrentUser(),
        8000,
        "Auth session lookup",
      );
      if (data && data.user) {
        // ── PERFORMANCE: Run admin + profile lookups in PARALLEL ──
        const [adminResult, userResult] = await Promise.allSettled([
          withTimeout(
            insforge.database
              .from("admins")
              .select("user_id")
              .eq("user_id", data.user.id)
              .single() as unknown as Promise<{ data: { user_id: string } | null; error: unknown }>,
            5000,
            "Admin role lookup",
          ),
          withTimeout(
            insforge.database
              .from("users")
              .select("name")
              .eq("id", data.user.id)
              .single() as unknown as Promise<{ data: { name: string } | null; error: unknown }>,
            5000,
            "User profile lookup",
          ),
        ]);

        const adminData = adminResult.status === "fulfilled" ? adminResult.value.data : null;
        const userData = userResult.status === "fulfilled" ? userResult.value.data : null;
        const role = adminData ? "admin" : "customer";

        const resolvedUser: User = {
          id: data.user.id,
          email: data.user.email || "",
          name: userData?.name || "",
          role,
        };

        cachedUser = resolvedUser;
        sessionResolved = true;
        setUser(resolvedUser);
      } else {
        cachedUser = null;
        sessionResolved = true;
        setUser(null);
      }
    } catch (err) {
      console.error("Failed to fetch user", err);
      cachedUser = null;
      sessionResolved = true;
      setUser(null);
    } finally {
      setLoading(false);
      fetchingRef.current = false;
    }
  };

  useEffect(() => {
    // If we already have a cached session, skip the fetch on navigation
    if (sessionResolved && cachedUser !== undefined) {
      setUser(cachedUser);
      setLoading(false);
      return;
    }
    fetchUser();
  }, []);

  useEffect(() => {
    if (user) {
      useWishlistStore.getState().fetchWishlist(user.id);
    }
  }, [user]);

  const signOut = async () => {
    await insforge.auth.signOut();
    cachedUser = null;
    sessionResolved = false;
    setUser(null);
    useWishlistStore.getState().setWishlist([]);
    useCartStore.getState().clearCart();
  };

  return (
    <AuthContext.Provider value={{ user, loading, signOut, refreshUser: fetchUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
