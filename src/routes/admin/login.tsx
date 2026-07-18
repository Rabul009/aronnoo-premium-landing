import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { getClientAccessToken, insforge } from "../../lib/insforge";
import { useAuth } from "../../lib/auth";
import { Shield } from "lucide-react";
import { checkAdminLoginRateLimit, establishAdminSession } from "../../lib/admin-auth.server";

export const Route = createFileRoute("/admin/login")({
  component: AdminLogin,
});

function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user && user.role === "admin") {
      void establishAdminSession({ data: { authToken: getClientAccessToken() } })
        .then((result) => {
          if (result.success) navigate({ to: "/admin" });
        })
        .catch(() => setError("Admin access could not be verified. Please sign in again."));
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const rateLimit = await checkAdminLoginRateLimit({ data: { email } });
      if (!rateLimit.success) throw new Error(rateLimit.error);
      const { data, error: signInError } = await insforge.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) throw signInError;

      if (!data?.user || !data.accessToken) throw new Error("Authentication failed.");
      const session = await establishAdminSession({
        data: { authToken: data.accessToken },
      });
      if (!session.success) {
        await insforge.auth.signOut();
        throw new Error("Access denied. Admin privileges required.");
      }

      await refreshUser();
      navigate({ to: "/admin" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setError(
        /too many|rate limit|try again in/i.test(message)
          ? "Too many sign-in attempts. Please wait and try again."
          : "Sign-in failed. Check your credentials and admin access.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-cocoa-deep p-4">
      <div className="w-full max-w-md rounded-2xl bg-cream p-8 shadow-2xl">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gold/20 text-gold">
            <Shield className="h-8 w-8" />
          </div>
          <h1 className="font-display text-3xl font-bold text-ink">Admin Portal</h1>
          <p className="mt-2 text-sm text-mute">Sign in to access the management dashboard.</p>
        </div>

        {error && (
          <div
            id="admin-login-error"
            role="alert"
            aria-live="polite"
            className="mb-6 rounded-lg border border-red-200 bg-red-100 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5" aria-busy={loading}>
          <div>
            <label htmlFor="admin-email" className="mb-1.5 block text-sm font-medium text-ink">
              Admin Email
            </label>
            <input
              id="admin-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              aria-describedby={error ? "admin-login-error" : undefined}
              className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="mb-1.5 block text-sm font-medium text-ink">
              Password
            </label>
            <input
              id="admin-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              aria-describedby={error ? "admin-login-error" : undefined}
              className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
              placeholder="Enter your password"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-4 min-h-12 w-full rounded-full bg-cocoa-deep px-6 py-3.5 text-sm font-semibold text-cream transition hover:bg-cocoa focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Authenticating..." : "Sign In to Admin"}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link to="/" className="text-sm text-mute hover:text-ink underline transition">
            Return to Storefront
          </Link>
        </div>
      </div>
    </div>
  );
}
