import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { insforge } from "../lib/insforge";
import { useAuth } from "../lib/auth";
import { getErrorMessage } from "../lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function AuthPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      if (user.role === "admin") {
        navigate({ to: "/admin" });
      } else {
        const urlParams = new URLSearchParams(window.location.search);
        const redirectTo = urlParams.get("redirectTo");
        if (redirectTo) {
          navigate({ to: (redirectTo as never) || "/shop", search: {} as never });
        } else {
          navigate({ to: "/shop", search: { category: "All", q: "" } });
        }
      }
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (mode === "signup") {
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        if (password.length < 8) {
          throw new Error("Password must be at least 8 characters.");
        }
        if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
          throw new Error(
            "Password must contain at least one uppercase letter, one lowercase letter, and one number.",
          );
        }

        const { data, error: signUpError } = await insforge.auth.signUp({
          email,
          password,
          name,
        });
        if (signUpError) throw signUpError;

        // Ensure user is created in the database
        if (data?.user) {
          const isSpecialAdmin = email.toLowerCase() === "admin@aronnoo.com";
          const { error: insertError } = await insforge.database.from("users").insert([
            {
              id: data.user.id,
              email: email,
              name: name,
              role: isSpecialAdmin ? "admin" : "customer",
            },
          ]);

          if (insertError) {
            console.error("Failed to insert user profile:", insertError);
          }
        }

        if (data?.requireEmailVerification) {
          setError("Account created successfully. Please verify your email before signing in.");
          setMode("signin");
          return;
        }

        toast.success("Account created successfully!");
        await refreshUser();
      } else {
        const { error: signInError } = await insforge.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;

        toast.success("Welcome back!");
        await refreshUser();
      }
    } catch (err) {
      setError(getErrorMessage(err, "An error occurred during authentication."));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    try {
      await insforge.auth.signInWithOAuth("google", {
        redirectTo: window.location.origin,
      });
    } catch (err: Error | unknown) {
      setError(err instanceof Error ? err.message : "OAuth error");
    }
  };

  return (
    <div className="flex min-h-screen bg-cream">
      {/* Left side Image */}
      <div className="hidden lg:block lg:w-1/2 relative bg-cocoa-deep">
        <div className="absolute inset-0 bg-black/20 z-10" />
        <img
          src="/assets/hero-products.webp"
          alt="Premium lifestyle"
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 z-20 flex flex-col justify-end p-12 text-cream">
          <h1 className="font-display text-5xl mb-4">Elevate your everyday.</h1>
          <p className="max-w-md text-lg text-cream/80">
            Join Aronnoo Store for exclusive access to premium lifestyle products, curated just for
            you.
          </p>
        </div>
      </div>

      {/* Right side Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 lg:p-16">
        <div className="w-full max-w-md">
          <h2 className="mb-2 font-display text-3xl font-semibold text-ink">
            {mode === "signin" ? "Welcome Back" : "Create an Account"}
          </h2>
          <p className="mb-8 text-sm text-mute">
            {mode === "signin"
              ? "Sign in to access your orders, wishlists, and personalized recommendations."
              : "Sign up for a premium shopping experience."}
          </p>

          {error && (
            <div className="mb-6 rounded-lg bg-red-500/10 p-4 text-sm text-red-600 border border-red-500/20">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            {mode === "signup" && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium text-ink">Full Name</label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-12 rounded-xl border border-border bg-cream/30 px-4 py-3 text-sm text-ink focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                  placeholder="John Doe"
/>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-ink">Email Address</label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm text-ink focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold transition"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium text-ink">Password</label>
              <input
                id="auth-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm text-ink focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold transition"
                placeholder="••••••••"
              />
            </div>

            {mode === "signup" && (
              <div>
                <label htmlFor="auth-confirm-password" className="mb-1.5 block text-sm font-medium text-ink">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-12 rounded-xl border border-border bg-cream/30 px-4 py-3 text-sm text-ink focus:border-gold focus:bg-white focus:outline-none focus:ring-4 focus:ring-gold/10 transition-all"
                  placeholder="••••••••"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 w-full rounded-full bg-cocoa-deep py-3.5 text-sm font-semibold text-cream transition hover:bg-cocoa shadow-md disabled:opacity-50"
            >
              {loading ? "Please wait..." : mode === "signin" ? "Sign In" : "Sign Up"}
            </button>
          </form>

          <div className="my-8 flex items-center gap-4">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs font-medium text-mute uppercase tracking-widest">OR</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <button
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-3 rounded-full border border-border bg-white py-3.5 text-sm font-medium text-ink transition hover:border-gold hover:text-gold shadow-sm"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
            Continue with Google
          </button>

          <p className="mt-8 text-center text-sm text-mute">
            {mode === "signin" ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError("");
              }}
              className="font-semibold text-cocoa-deep hover:text-gold transition"
            >
              {mode === "signin" ? "Sign up" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
