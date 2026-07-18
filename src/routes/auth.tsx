import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { checkCustomerAuthRateLimit } from "../lib/auth-rate-limit.server";
import { establishAdminSession } from "../lib/admin-auth.server";
import { useAuth } from "../lib/auth";
import { getClientAccessToken, insforge } from "../lib/insforge";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Account | Aronnoo Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: AuthPage,
});

type AuthMode = "signin" | "signup" | "verify" | "forgot" | "reset";

type PublicAuthConfig = {
  passwordMinLength: number;
  requireNumber: boolean;
  requireLowercase: boolean;
  requireUppercase: boolean;
  requireSpecialChar: boolean;
  verifyEmailMethod: "code" | "link";
  resetPasswordMethod: "code" | "link";
  oAuthProviders: string[];
};

const DEFAULT_AUTH_CONFIG: PublicAuthConfig = {
  passwordMinLength: 6,
  requireNumber: false,
  requireLowercase: false,
  requireUppercase: false,
  requireSpecialChar: false,
  verifyEmailMethod: "code",
  resetPasswordMethod: "code",
  oAuthProviders: ["google"],
};

function getPasswordError(password: string, config: PublicAuthConfig) {
  if (password.length < config.passwordMinLength) {
    return `Password must be at least ${config.passwordMinLength} characters.`;
  }
  if (password.length > 128) return "Password must be 128 characters or fewer.";
  if (config.requireLowercase && !/[a-z]/.test(password)) {
    return "Password must contain a lowercase letter.";
  }
  if (config.requireUppercase && !/[A-Z]/.test(password)) {
    return "Password must contain an uppercase letter.";
  }
  if (config.requireNumber && !/\d/.test(password)) {
    return "Password must contain a number.";
  }
  if (config.requireSpecialChar && !/[^A-Za-z0-9]/.test(password)) {
    return "Password must contain a special character.";
  }
  return "";
}

function getSafeRedirect() {
  const redirectTo = new URLSearchParams(window.location.search).get("redirectTo");
  return redirectTo &&
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/admin")
    ? redirectTo
    : null;
}

function AuthPage() {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [authConfig, setAuthConfig] = useState(DEFAULT_AUTH_CONFIG);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const redirectingRef = useRef(false);
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    void insforge.auth.getPublicAuthConfig().then(({ data }) => {
      if (cancelled || !data) return;
      setAuthConfig({
        passwordMinLength: data.passwordMinLength,
        requireNumber: data.requireNumber,
        requireLowercase: data.requireLowercase,
        requireUppercase: data.requireUppercase,
        requireSpecialChar: data.requireSpecialChar,
        verifyEmailMethod: data.verifyEmailMethod,
        resetPasswordMethod: data.resetPasswordMethod,
        oAuthProviders: data.oAuthProviders,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callbackType = params.get("insforge_type");
    const callbackStatus = params.get("insforge_status");
    const token = params.get("token");

    if (callbackType === "verify_email" && callbackStatus === "success") {
      setNotice("Email verified. You can now sign in.");
      setMode("signin");
    } else if (callbackType === "reset_password" && callbackStatus === "ready" && token) {
      setResetToken(token);
      setMode("reset");
      setNotice("Choose a new password for your account.");
    } else if (callbackStatus === "error") {
      setError("The authentication link is invalid or expired. Please request a new one.");
    }
  }, []);

  useEffect(() => {
    if (!user || redirectingRef.current) return;
    redirectingRef.current = true;

    if (user.role === "admin") {
      void establishAdminSession({ data: { authToken: getClientAccessToken() } })
        .then((result) => {
          if (!result.success) throw new Error("Admin session rejected.");
          return navigate({ to: "/admin" });
        })
        .catch(() => {
          redirectingRef.current = false;
          setError("Admin access could not be verified. Please use the admin sign-in page.");
        });
      return;
    }

    const redirectTo = getSafeRedirect();
    if (redirectTo) {
      void navigate({ to: redirectTo as never, search: {} as never });
    } else {
      void navigate({ to: "/shop", search: { category: "All", q: "" } });
    }
  }, [navigate, user]);

  const resetFeedback = () => {
    setError("");
    setNotice("");
  };

  const switchMode = (nextMode: AuthMode) => {
    resetFeedback();
    setMode(nextMode);
    setPassword("");
    setConfirmPassword("");
    setOtp("");
    if (nextMode !== "reset") setResetToken("");
  };

  const checkAuthRateLimit = async (
    action:
      "signin" | "signup" | "verify" | "resend-verification" | "request-reset" | "reset-password",
  ) => {
    const result = await checkCustomerAuthRateLimit({ data: { email, action } });
    if (!result.success) throw new Error(result.error);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    resetFeedback();
    setLoading(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();

      if (mode === "signup") {
        await checkAuthRateLimit("signup");
        if (name.trim().length < 2 || name.trim().length > 100) {
          throw new Error("Please enter your full name.");
        }
        if (password !== confirmPassword) throw new Error("Passwords do not match.");
        const passwordError = getPasswordError(password, authConfig);
        if (passwordError) throw new Error(passwordError);

        const { data, error: signUpError } = await insforge.auth.signUp({
          email: normalizedEmail,
          password,
          name: name.trim(),
          redirectTo: `${window.location.origin}/auth`,
        });
        if (signUpError) throw signUpError;

        if (data?.requireEmailVerification) {
          setPassword("");
          setConfirmPassword("");
          if (authConfig.verifyEmailMethod === "code") {
            setMode("verify");
            setNotice("Enter the six-digit verification code sent to your email.");
          } else {
            setMode("signin");
            setNotice("Check your email and open the verification link before signing in.");
          }
          return;
        }

        toast.success("Account created successfully.");
        await refreshUser();
        return;
      }

      if (mode === "signin") {
        await checkAuthRateLimit("signin");
        const { error: signInError } = await insforge.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (signInError) {
          if (signInError.statusCode === 403 && /verif/i.test(signInError.message || "")) {
            setMode("verify");
            setPassword("");
            setNotice("Verify your email to finish signing in.");
            return;
          }
          throw signInError;
        }

        toast.success("Welcome back.");
        await refreshUser();
        return;
      }

      if (mode === "verify") {
        await checkAuthRateLimit("verify");
        if (!/^\d{6}$/.test(otp)) throw new Error("Enter the six-digit verification code.");
        const { data, error: verifyError } = await insforge.auth.verifyEmail({
          email: normalizedEmail,
          otp,
        });
        if (verifyError || !data?.user) throw verifyError || new Error("Verification failed.");

        toast.success("Email verified.");
        await refreshUser();
        return;
      }

      if (mode === "forgot") {
        await checkAuthRateLimit("request-reset");
        const { error: resetEmailError } = await insforge.auth.sendResetPasswordEmail({
          email: normalizedEmail,
          redirectTo: `${window.location.origin}/auth`,
        });
        if (resetEmailError) throw resetEmailError;

        if (authConfig.resetPasswordMethod === "code") {
          setMode("reset");
          setNotice("Enter the six-digit reset code sent to your email.");
        } else {
          setNotice("Check your email for a password reset link.");
        }
        return;
      }

      await checkAuthRateLimit("reset-password");
      if (password !== confirmPassword) throw new Error("Passwords do not match.");
      const passwordError = getPasswordError(password, authConfig);
      if (passwordError) throw new Error(passwordError);

      let token = resetToken;
      if (!token) {
        if (!/^\d{6}$/.test(otp)) throw new Error("Enter the six-digit reset code.");
        const { data, error: exchangeError } = await insforge.auth.exchangeResetPasswordToken({
          email: normalizedEmail,
          code: otp,
        });
        if (exchangeError || !data?.token) {
          throw exchangeError || new Error("Reset code could not be verified.");
        }
        token = data.token;
      }

      const { error: resetError } = await insforge.auth.resetPassword({
        newPassword: password,
        otp: token,
      });
      if (resetError) throw resetError;

      setPassword("");
      setConfirmPassword("");
      setOtp("");
      setResetToken("");
      setMode("signin");
      setNotice("Password updated. You can now sign in.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "";
      if (/too many|rate limit|try again/i.test(message)) {
        setError("Too many attempts. Please wait and try again.");
      } else if (
        message.startsWith("Password") ||
        message === "Passwords do not match." ||
        message.startsWith("Please enter") ||
        message.startsWith("Enter the six-digit")
      ) {
        setError(message);
      } else if (mode === "verify") {
        setError("The verification code is invalid or expired.");
      } else if (mode === "forgot") {
        setError("A reset email could not be sent. Please wait and try again.");
      } else if (mode === "reset") {
        setError("The password reset could not be completed. Request a new code and try again.");
      } else if (mode === "signup") {
        setError("Account creation could not be completed.");
      } else {
        setError("Unable to sign in with those credentials.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    resetFeedback();
    setLoading(true);
    try {
      await checkAuthRateLimit("resend-verification");
      const { error: resendError } = await insforge.auth.resendVerificationEmail({
        email: email.trim().toLowerCase(),
        redirectTo: `${window.location.origin}/auth`,
      });
      if (resendError) throw resendError;
      setNotice("A new verification message has been sent.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "";
      setError(
        /too many|rate limit|try again/i.test(message)
          ? "Too many attempts. Please wait and try again."
          : "A new verification message could not be sent yet.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    resetFeedback();
    setLoading(true);
    try {
      const { error: googleError } = await insforge.auth.signInWithOAuth("google", {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (googleError) throw googleError;
    } catch {
      setError("Google sign-in could not be started. Please try again.");
      setLoading(false);
    }
  };

  const titles: Record<AuthMode, { heading: string; description: string; submit: string }> = {
    signin: {
      heading: "Welcome Back",
      description: "Sign in to access your orders, wishlist, and account.",
      submit: "Sign In",
    },
    signup: {
      heading: "Create an Account",
      description: "Join Aronnoo Store for a more personal shopping experience.",
      submit: "Sign Up",
    },
    verify: {
      heading: "Verify Your Email",
      description: "Enter the code sent to your email address.",
      submit: "Verify Email",
    },
    forgot: {
      heading: "Reset Your Password",
      description: "We will send a secure reset code to your email.",
      submit: "Send Reset Code",
    },
    reset: {
      heading: "Choose a New Password",
      description: "Enter your reset code and choose a new password.",
      submit: "Update Password",
    },
  };
  const copy = titles[mode];
  const showPassword = mode === "signin" || mode === "signup" || mode === "reset";
  const showConfirmPassword = mode === "signup" || mode === "reset";
  const showOtp =
    mode === "verify" ||
    (mode === "reset" && authConfig.resetPasswordMethod === "code" && !resetToken);
  const showGoogle =
    (mode === "signin" || mode === "signup") && authConfig.oAuthProviders.includes("google");

  return (
    <div className="flex min-h-screen bg-cream">
      <div className="relative hidden bg-cocoa-deep lg:block lg:w-1/2">
        <div className="absolute inset-0 z-10 bg-black/20" />
        <img
          src="/assets/hero-products.webp"
          alt="Premium Aronnoo products"
          loading="eager"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 z-20 flex flex-col justify-end p-12 text-cream">
          <h1 className="mb-4 font-display text-5xl">Elevate your everyday.</h1>
          <p className="max-w-md text-lg text-cream/80">
            Join Aronnoo Store for exclusive access to premium lifestyle products, curated for you.
          </p>
        </div>
      </div>

      <main className="flex w-full items-center justify-center px-4 py-10 sm:px-8 lg:w-1/2 lg:p-16">
        <div className="w-full max-w-md">
          <h2 className="mb-2 font-display text-3xl font-semibold text-ink">{copy.heading}</h2>
          <p className="mb-7 text-sm text-mute">{copy.description}</p>

          {error && (
            <div
              id="customer-auth-error"
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              id="customer-auth-notice"
              role="status"
              aria-live="polite"
              className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
            >
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={loading}>
            {mode === "signup" && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium text-ink">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  name="name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  disabled={loading}
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="Your full name"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-ink">
                Email Address
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={loading}
                aria-describedby={error ? "customer-auth-error" : undefined}
                className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                placeholder="you@example.com"
              />
            </div>

            {showOtp && (
              <div>
                <label htmlFor="auth-code" className="mb-1.5 block text-sm font-medium text-ink">
                  Six-Digit Code
                </label>
                <input
                  id="auth-code"
                  name="code"
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  disabled={loading}
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-center text-lg text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="000000"
                />
              </div>
            )}

            {showPassword && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-4">
                  <label htmlFor="auth-password" className="text-sm font-medium text-ink">
                    {mode === "reset" ? "New Password" : "Password"}
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="min-h-11 text-sm font-medium text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  name="password"
                  type="password"
                  required
                  minLength={mode === "signin" ? undefined : authConfig.passwordMinLength}
                  maxLength={128}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={loading}
                  aria-describedby={error ? "customer-auth-error" : undefined}
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder={mode === "reset" ? "Enter a new password" : "Enter your password"}
                />
                {(mode === "signup" || mode === "reset") && (
                  <p className="mt-1.5 text-xs text-mute">
                    Use at least {authConfig.passwordMinLength} characters.
                  </p>
                )}
              </div>
            )}

            {showConfirmPassword && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  name="confirmPassword"
                  type="password"
                  required
                  minLength={authConfig.passwordMinLength}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  disabled={loading}
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="Confirm your password"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 min-h-12 w-full rounded-full bg-cocoa-deep px-6 py-3.5 text-sm font-semibold text-cream shadow-md transition hover:bg-cocoa focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Please wait..." : copy.submit}
            </button>
          </form>

          {mode === "verify" && (
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={loading}
              className="mt-3 min-h-11 w-full text-sm font-semibold text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-50"
            >
              Send a new code
            </button>
          )}

          {showGoogle && (
            <>
              <div className="my-7 flex items-center gap-4">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs font-medium text-mute">OR</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-border bg-white px-6 py-3.5 text-sm font-medium text-ink shadow-sm transition hover:border-gold hover:text-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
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
            </>
          )}

          {(mode === "signin" || mode === "signup") && (
            <p className="mt-7 text-center text-sm text-mute">
              {mode === "signin" ? "Don't have an account?" : "Already have an account?"}{" "}
              <button
                type="button"
                onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
                className="min-h-11 font-semibold text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                {mode === "signin" ? "Sign up" : "Sign in"}
              </button>
            </p>
          )}

          {(mode === "verify" || mode === "forgot" || mode === "reset") && (
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="mt-5 min-h-11 w-full text-sm font-semibold text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              Back to sign in
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
