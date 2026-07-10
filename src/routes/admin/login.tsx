import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { insforge } from "../../lib/insforge";
import { useAuth } from "../../lib/auth";
import { Shield } from "lucide-react";
import { getErrorMessage } from "../../lib/utils";

export const Route = createFileRoute("/admin/login")({
  component: AdminLogin,
});

function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { user, refreshUser, signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user && user.role === "admin") {
      navigate({ to: "/admin" });
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { data, error: signInError } = await insforge.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;

      if (data?.user) {
        const { data: adminData, error: adminError } = await insforge.database
          .from("admins")
          .select("user_id")
          .eq("user_id", data.user.id)
          .single();

        if (adminError || !adminData) {
          await insforge.auth.signOut();
          throw new Error("Access denied. Admin privileges required.");
        }
      }

      await refreshUser();
      navigate({ to: "/admin" });
    } catch (err) {
      setError(getErrorMessage(err, "Authentication failed."));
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
          <div className="mb-6 rounded-lg bg-red-100 p-4 text-sm text-red-600 border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink">Admin Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm text-ink focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
              placeholder="admin@aronnoo.com"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm text-ink focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-4 w-full rounded-full bg-cocoa-deep py-3.5 text-sm font-semibold text-cream transition hover:bg-cocoa disabled:opacity-50"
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
